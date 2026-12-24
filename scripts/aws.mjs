// AWS の環境(EC2 など)を、短いコマンドで作る/消す/調べるスクリプトです。
//
// 使い方(リポジトリ直下で実行します):
//   node scripts/aws.mjs up        作って、アプリを入れ、レコードを戻して、ブラウザで開く
//                                  (作られているときは、レコードを残したまま、アプリだけを新しくする)
//   node scripts/aws.mjs down      レコードの控えを取り、すべて消して、残っていないことを確かめる
//   node scripts/aws.mjs status    作られているか、アプリが動いているかを調べる(何も変えない)
//   node scripts/aws.mjs ssh       EC2 に SSH で入る
//
// 安全のための決まり:
// - up と down は、下見(plan)をファイルに保存し、件数を調べてから、その下見のとおりにだけ実行します。
//   追加だけの up と、控えを取れた down は、入力なしで進みます。
//   変更や削除が混ざる up と、控えを取れない down は、人がターミナルで yes を入力するまで、何も消しません。
// - DB のパスワードは、up のたびに新しく作り、画面にも PC のファイルにも残しません。
// - 公開 IP は表示しません(ブラウザのアドレスバーと、SSH の画面には出ます)。
// - 通信する相手は、AWS と、自分の EC2 だけです。terraform.tfvars や秘密鍵の中身は読みません。

import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { isIPv4 } from "node:net";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TF_DIR = "-chdir=infra";
const WAIT_LIMIT_MS = 10 * 60 * 1000;
const WAIT_INTERVAL_MS = 5000;

const BACKUP_DIR = join(root, "backups");
const BACKUP_NAME = /^recipes-\d{8}-\d{6}\.json$/;
// EC2 に送るもの。.env やテストは入れない
const RELEASE_FILES = [
  "frontend/out",
  ...["app", "alembic", "alembic.ini", "requirements.txt", "samples", "scripts"].map((name) => `backend/${name}`),
  "infra/server",
];

// DB の管理者のパスワード(32文字)。使われるのは、RDS を新しく作るときだけ。
// ほかの操作でも、Terraform が値を求めるので渡すが、password_wo_version が同じなので、RDS は変わらない
const newPassword = () => randomBytes(24).toString("base64url");
const dbPassword = newPassword();
// 引数に書くと、実行中のコマンドの一覧に出るので、環境変数で terraform にだけ渡す
const envFor = (command) => (command === "terraform" ? { ...process.env, TF_VAR_db_password: dbPassword } : process.env);

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

// 画面をそのまま引き継いで実行する(yes の入力や SSH の操作を、人が行えるようにするため)
function runInteractive(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", env: envFor(command) });
  if (result.error) fail(`${command} を実行できませんでした(${result.error.code})。導入されているか確かめてください。`);
  return result.status ?? 1;
}

// 出力を画面に出さずに受け取る。input は標準入力で渡す
function runQuiet(command, args, input = "") {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd: root, stdio: "pipe", env: envFor(command) });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (text) => (stdout += text));
    child.stderr.setEncoding("utf8").on("data", (text) => (stderr += text));
    child.on("error", (error) => fail(`${command} を実行できませんでした(${error.code})。導入されているか確かめてください。`));
    child.on("close", (code) => done({ code, stdout, stderr }));
    child.stdin.on("error", () => {}); // 相手が先に終わったときは、close の code で分かる
    child.stdin.end(input);
  });
}

async function getOutput(name) {
  const { code, stdout } = await runQuiet("terraform", [TF_DIR, "output", "-raw", name]);
  return code === 0 ? stdout.trim() : "";
}

// 公開 IP。まだ作っていないときは null
async function getIp() {
  const ip = await getOutput("public_ip");
  return isIPv4(ip) ? ip : null;
}

// 作り直すたびに新しい EC2 になるので、初めての相手は自動で登録する(登録済みの相手が変わったときは、止まる)
const sshArgs = (ip) => [
  "-i", join(homedir(), ".ssh", "recipeapp"),
  "-o", "StrictHostKeyChecking=accept-new",
  "-o", "LogLevel=ERROR",
  "-o", "ConnectTimeout=15",
  `ec2-user@${ip}`,
];

// EC2 の中でコマンドを実行する。command には秘密を書かず、input で渡す
const remote = (ip, command, input) => runQuiet("ssh", ["-o", "BatchMode=yes", ...sshArgs(ip), command], input);

// 失敗の理由の最後の部分。IP、RDS の接続先、パスワードは伏せる
function reason({ stdout, stderr }, secrets = []) {
  let text = `${stdout}\n${stderr}`;
  for (const secret of secrets) text = text.replaceAll(secret, "***");
  return text
    .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, "***")
    .replace(/[\w.-]+\.amazonaws\.com/g, "***")
    .trim()
    .split("\n")
    .slice(-15)
    .join("\n");
}

// EC2 の中の進み具合。none: アプリをまだ動かしていない(レコードはない)、started: 動かした、done: レコードも入れた
async function getProgress(ip) {
  const { code, stdout } = await remote(
    ip,
    "cd /opt/recipeapp 2>/dev/null || { echo none; exit; }; if [ -e data-done ]; then echo done; elif [ -e data-started ]; then echo started; else echo none; fi",
  );
  return code === 0 ? stdout.trim() : null;
}

// 下見(plan)の件数と、対象の一覧を取り出す。AWS の実物と見比べるが、何も変えない
async function plan(extraArgs = []) {
  const { code, stdout } = await runQuiet("terraform", [TF_DIR, "plan", "-input=false", "-json", ...extraArgs]);
  let counts = null;
  const targets = [];
  for (const line of stdout.split("\n")) {
    if (!line.startsWith("{")) continue;
    const entry = JSON.parse(line);
    if (entry.type === "change_summary") counts = entry.changes;
    if (entry.type === "planned_change") {
      targets.push({ action: entry.change.action, type: entry.change.resource.resource_type, addr: entry.change.resource.addr });
    }
  }
  if (code !== 0 || !counts) {
    fail("AWS の状態を調べられませんでした。何も変えていません。`terraform -chdir=infra plan` で、エラーの内容を確かめてください。");
  }
  return { ...counts, targets };
}

// 今ある数 = 「全部消すなら、いくつ消えるか」
const countExisting = async () => (await plan(["-lock=false", "-destroy"])).remove;

// 下見を保存し、check が通ったら、その下見のとおりに実行する。実行したら対象の一覧、対象がなければ null
async function planAndApply(planArgs, check) {
  // 下見のファイルには設定値が入るので、一時フォルダに置き、終わったら必ず消す
  const dir = mkdtempSync(join(tmpdir(), "recipe-aws-"));
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "plan.tfplan");

  const result = await plan([`-out=${file}`, ...planArgs]);
  console.log(`下見: 追加 ${result.add}、変更 ${result.change}、削除 ${result.remove}`);
  if (result.add + result.change + result.remove === 0) return null;
  for (const { action, addr } of result.targets) console.log(`  ${action}: ${addr}`);
  await check(result);
  if (runInteractive("terraform", [TF_DIR, "apply", "-input=false", ...(process.stdout.isTTY ? [] : ["-no-color"]), file]) !== 0) {
    fail("途中で失敗しました。残っている分は、料金がかかることがあります。`node scripts/aws.mjs status` で確かめてください。");
  }
  return result.targets;
}

// 取り返しのつかない操作の前に、人の入力を待つ
async function confirm(reason) {
  console.log(`\n${reason}`);
  if (!process.stdin.isTTY) fail("yes の入力が必要なので、ターミナルで直接実行してください。何も変えていません。");
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await reader.question("続けるなら yes と入力してください: ");
  reader.close();
  if (answer.trim() !== "yes") fail("中止しました。何も変えていません。");
}

async function webResponds(ip, path = "/") {
  try {
    const response = await fetch(`http://${ip}${path}`, { signal: AbortSignal.timeout(5000) });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

// 画面のファイル(frontend/out)を作る。失敗したら、AWS に何かを作る前に止まる
function buildWeb() {
  console.log("画面をビルドしています。");
  // Windows の npm は .cmd なので、shell を通す(渡す文字は固定)
  const result = spawnSync("npm run build", { cwd: join(root, "frontend"), shell: true, encoding: "utf8" });
  if (result.status !== 0) {
    fail(`画面のビルドに失敗しました。AWS は何も変えていません。\n${`${result.stdout}\n${result.stderr}`.trim().split("\n").slice(-20).join("\n")}`);
  }
}

async function waitForServer(ip) {
  console.log("\nEC2 の準備(nginx などの導入)が終わるのを待っています。");
  const start = Date.now();
  while (Date.now() - start < WAIT_LIMIT_MS) {
    if (await webResponds(ip)) return;
    await sleep(WAIT_INTERVAL_MS);
  }
  fail(
    [
      "10分待ちましたが、画面が開きませんでした。EC2 は動いていて、料金がかかっています。考えられる原因:",
      "- 自分の IP が変わった → infra/terraform.tfvars の my_ip を直して、もう一度 up を実行する",
      "- 準備が途中で失敗した → `node scripts/aws.mjs ssh` で入り、`sudo tail -50 /var/log/cloud-init-output.log` を見る",
    ].join("\n"),
  );
}

// アプリを EC2 に送って動かす。isNewDb のときは、DB のユーザーとテーブルも作る
async function deploy(ip, isNewDb) {
  console.log("アプリを EC2 に送っています。");
  const archive = spawnSync("tar", ["-czf", "-", "--exclude=__pycache__", ...RELEASE_FILES], {
    cwd: root,
    maxBuffer: 200 * 1024 * 1024,
  });
  if (archive.status !== 0) fail("送るファイルをまとめられませんでした。");
  const sent = await remote(ip, "rm -rf ~/release && mkdir ~/release && tar -xzf - -C ~/release", archive.stdout);
  if (sent.code !== 0) fail(`EC2 に送れませんでした。\n${reason(sent)}`);

  console.log("EC2 の中で、アプリを準備しています。");
  const secrets = isNewDb ? [await getOutput("db_host"), dbPassword, newPassword()] : [];
  const setup = await remote(ip, "sudo bash ~/release/infra/server/setup.sh", `${isNewDb ? secrets.join("\n") : "\n\n"}\n`);
  if (setup.code !== 0) {
    fail(`アプリを動かせませんでした。EC2 と RDS は動いていて、料金がかかっています。\n${reason(setup, secrets)}`);
  }
}

const latestBackup = () => {
  mkdirSync(BACKUP_DIR, { recursive: true });
  return readdirSync(BACKUP_DIR).filter((name) => BACKUP_NAME.test(name)).sort().at(-1);
};

// 控えがあれば一番新しいものを、なければ見本のレシピを入れる
async function loadRecords(ip) {
  const name = latestBackup();
  console.log(name ? `控え(backups/${name})を戻しています。` : "控えがないので、見本のレシピを入れています。");
  const run = "sudo bash /opt/recipeapp/server/run.sh";
  const result = name
    ? await remote(ip, `${run} -m scripts.backup restore`, readFileSync(join(BACKUP_DIR, name)))
    : await remote(ip, `${run} scripts/load_samples.py --url http://127.0.0.1:8000`);
  if (result.code !== 0) {
    fail(`レコードを入れられませんでした。控えのファイルは、そのまま残っています。\n${reason(result)}`);
  }
  console.log(result.stdout.trim());
  const marked = await remote(ip, "sudo touch /opt/recipeapp/data-done");
  if (marked.code !== 0) fail(`EC2 に目印を付けられませんでした。\n${reason(marked)}`);
}

async function up() {
  buildWeb();
  console.log("下見をしています(RDS を作るときは、全部で10分から15分ほどかかります)。");
  const applied = await planAndApply([], async ({ change, remove, targets }) => {
    const isNew = (type) => targets.some((target) => target.type === type && target.action !== "update");
    if (isNew("aws_instance") !== isNew("aws_db_instance")) {
      fail("EC2 と RDS の片方だけを作り直すと、アプリが DB につなげなくなります。何も変えていません。先に `node scripts/aws.mjs down` で全部を消してください。");
    }
    if (change + remove > 0) await confirm("変更か削除が混ざっています。作り直しになるものは、中身が消えます。");
  });
  if (!applied) console.log("EC2 と RDS は作られているので、アプリだけを新しくします。");
  const ip = await getIp();
  if (!ip) fail("公開 IP を取得できませんでした。`node scripts/aws.mjs status` で確かめてください。");
  await waitForServer(ip);

  const isNewDb = applied?.some(({ type, action }) => type === "aws_db_instance" && action === "create") ?? false;
  if (!isNewDb) {
    const progress = await getProgress(ip);
    if (!progress) fail("EC2 に SSH で入れませんでした。アプリは変えていません。");
    // 管理者のパスワードは残していないので、DB の準備は続きからできない
    if (progress === "none") fail("前回の up が、DB の準備の途中で止まっています。`node scripts/aws.mjs down` で消してから、もう一度 up を実行してください。");
  }
  await deploy(ip, isNewDb);
  if ((await getProgress(ip)) !== "done") await loadRecords(ip);

  if (!(await webResponds(ip)) || !(await webResponds(ip, "/api/health"))) {
    fail("アプリを入れましたが、PC から開けませんでした。EC2 と RDS は動いていて、料金がかかっています。");
  }
  console.log("\nアプリが動きました。ブラウザで開きます。");
  console.log("アドレスバーに公開 IP が出るので、画像を公開しないでください。");
  console.log("使い終わったら、`node scripts/aws.mjs down` で消してください(つけている間は、料金がかかります)。");
  // IP は数字と点だけだと確かめてあるので、そのまま渡せる
  spawnSync("cmd", ["/c", "start", "", `http://${ip}/`]);
}

// 全レコードの控えを PC に保存する。できなかったときは、その理由を返す
async function saveBackup(ip) {
  // 控えの途中でレコードが変わらないように、先に API を止める
  const stopped = await remote(ip, "sudo systemctl stop recipeapp");
  if (stopped.code !== 0) return reason(stopped);
  const result = await remote(ip, "sudo bash /opt/recipeapp/server/run.sh -m scripts.backup dump");
  if (result.code !== 0) return reason(result);
  let file;
  try {
    const { counts, tables } = JSON.parse(result.stdout);
    for (const [table, count] of Object.entries(counts)) {
      if (tables[table]?.length !== count) return `控えの件数が、DB と違います(${table})。`;
    }
    if (counts.recipes === 0) {
      // 復元に失敗した空の DB で、前の控えの代わりにならないようにする
      console.log("レシピが0件なので、控えは作りません(前の控えは、そのまま残ります)。");
      return null;
    }
    const now = new Date();
    const two = (value) => String(value).padStart(2, "0");
    const date = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`;
    const name = `recipes-${date}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.json`;
    mkdirSync(BACKUP_DIR, { recursive: true });
    file = join(BACKUP_DIR, name);
    writeFileSync(file, result.stdout, { flag: "wx" });
    // 欠けずに保存できたかを、読み直して確かめる
    if (readFileSync(file, "utf8") !== result.stdout) throw new Error("mismatch");
    console.log(`控えを保存しました: backups/${name}(レシピ ${counts.recipes}件)`);
    return null;
  } catch (error) {
    // 壊れたファイルを、次の up で使わないように消す(今回作ったものだけ)
    if (file && error.code !== "EEXIST") rmSync(file, { force: true });
    return `控えのファイルを保存できませんでした(${error.code ?? error.name})。`;
  }
}

// DB を消してよい状態にする。控えを取れないときは、人が yes を入力しないと進まない
async function protectRecords() {
  const ip = await getIp();
  const progress = ip && (await getProgress(ip));
  if (progress === "none") {
    console.log("レコードを入れる前の環境なので、控えは要りません。");
    return;
  }
  console.log("レコードの控えを取っています。");
  const problem = progress ? await saveBackup(ip) : "EC2 に SSH で入れませんでした。";
  if (!problem) return;
  // 消さずに終わることもあるので、API を動かし直しておく
  if (progress) await remote(ip, "sudo systemctl start recipeapp");
  await confirm(`レコードの控えを取れませんでした。\n${problem}\nこのまま消すと、前の控えのあとに変えたレコードは、元に戻せません。`);
}

async function down() {
  console.log("下見をしています。");
  const applied = await planAndApply(["-destroy"], async ({ targets }) => {
    if (targets.some(({ type }) => type === "aws_db_instance")) await protectRecords();
  });
  if (!applied) {
    console.log("AWS には、何も作られていません。");
    return;
  }
  console.log("\n残っていないかを確かめています。");
  const existing = await countExisting();
  if (existing > 0) fail(`まだ ${existing} 個残っています。もう一度 down を実行してください。`);
  console.log("すべて消えました。残っているものはありません。");
}

async function status() {
  console.log("AWS の状態を調べています(何も変えません)。");
  const [existing, diff, ip] = await Promise.all([countExisting(), plan(["-lock=false"]), getIp()]);
  if (existing === 0) {
    console.log(`AWS には、何も作られていません(up を実行すると、${diff.add} 個を作ります)。`);
    return;
  }
  console.log(`作られているもの: ${existing} 個`);
  if (diff.add + diff.change + diff.remove === 0) {
    console.log("コードとの違い: なし");
  } else {
    console.log(`コードとの違い: あり(追加 ${diff.add}、変更 ${diff.change}、削除 ${diff.remove})`);
  }
  const [web, api] = ip ? await Promise.all([webResponds(ip), webResponds(ip, "/api/health")]) : [false, false];
  console.log(`画面: ${web ? "開く" : "開かない"}`);
  console.log(`API と DB: ${api ? "動いている" : "動いていない"}`);
}

async function ssh() {
  const ip = await getIp();
  if (!ip) fail("EC2 がありません。先に `node scripts/aws.mjs up` で作ってください。");
  process.exitCode = runInteractive("ssh", sshArgs(ip));
}

const commands = { up, down, status, ssh };
const name = process.argv[2];
if (process.argv.length !== 3 || !Object.hasOwn(commands, name)) {
  fail("使い方: node scripts/aws.mjs up | down | status | ssh");
}
await commands[name]();
