// AWS の環境(EC2 など)を、短いコマンドで作る/消す/調べるスクリプトです。
//
// 使い方(リポジトリ直下で実行します):
//   node scripts/aws.mjs up        作って、準備が終わったらブラウザで開く
//   node scripts/aws.mjs down      すべて消して、残っていないことを確かめる
//   node scripts/aws.mjs status    作られているか、画面が開くかを調べる(何も変えない)
//   node scripts/aws.mjs ssh       EC2 に SSH で入る
//
// 安全のための決まり:
// - up と down は、下見(plan)をファイルに保存し、件数を調べてから、その下見のとおりにだけ実行します。
//   追加だけの up と、down は、入力なしで進みます(今の DB は空なので、消えて困るレコードがありません)。
//   変更や削除が混ざる up は、人がターミナルで yes を入力するまで、何もしません。
// - DB の管理者のパスワードは、up のたびに新しく作り、画面にもファイルにも残しません。
// - 公開 IP は表示しません(ブラウザのアドレスバーと、SSH の画面には出ます)。
// - 通信する相手は、AWS と、自分の EC2 だけです。terraform.tfvars や秘密鍵の中身は読みません。

import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { isIPv4 } from "node:net";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TF_DIR = "-chdir=infra";
const WAIT_LIMIT_MS = 10 * 60 * 1000;
const WAIT_INTERVAL_MS = 5000;

// DB の管理者のパスワード(32文字)。使われるのは、RDS を新しく作るときだけ。
// ほかの操作でも、Terraform が値を求めるので渡すが、password_wo_version が同じなので、RDS は変わらない
const dbPassword = randomBytes(24).toString("base64url");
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
    const child = spawn(command, args, { cwd: root, stdio: ["pipe", "pipe", "ignore"], env: envFor(command) });
    let stdout = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (text) => (stdout += text));
    child.on("error", (error) => fail(`${command} を実行できませんでした(${error.code})。導入されているか確かめてください。`));
    child.on("close", (code) => done({ code, stdout }));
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

async function webResponds(ip) {
  try {
    const response = await fetch(`http://${ip}/`, { signal: AbortSignal.timeout(5000) });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

// EC2 の中から RDS に接続できるかを確かめる。パスワードが分かるのは、RDS を作った直後だけ
async function checkDb(ip) {
  console.log("EC2 から DB に接続できるかを確かめています。");
  const host = await getOutput("db_host");
  // 使う部品の版は、API と同じにする
  const packages = readFileSync(join(root, "backend", "requirements.txt"), "utf8")
    .split(/\r?\n/)
    .filter((line) => /^(PyMySQL|cryptography)\b/i.test(line))
    .map((line) => `'${line.trim()}'`)
    .join(" ");
  const setup = [
    "set -e",
    "python3.13 -m venv ~/db-check </dev/null",
    `~/db-check/bin/pip install -q --only-binary=:all: ${packages} </dev/null`,
    "curl -sSf -o ~/db-check/rds.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem </dev/null",
    "~/db-check/bin/python -",
  ].join("; ");
  const config = JSON.stringify({ host, password: dbPassword, ca: "/home/ec2-user/db-check/rds.pem" });
  const code = `CONFIG = ${config}\n${readFileSync(join(root, "scripts", "check_db.py"), "utf8")}`;
  const result = await runQuiet("ssh", ["-o", "BatchMode=yes", ...sshArgs(ip), setup], code);
  if (result.code !== 0) {
    fail(`${result.stdout.trim() || "EC2 への SSH か、確認用の部品の導入に失敗しました。"}\nEC2 と RDS は動いていて、料金がかかっています。`);
  }
  console.log(result.stdout.trim());
}

async function up() {
  console.log("下見をしています(RDS を作るときは、全部で10分から15分ほどかかります)。");
  const applied = await planAndApply([], async ({ change, remove, targets }) => {
    const isNew = (type) => targets.some((target) => target.type === type && target.action !== "update");
    if (isNew("aws_instance") && !isNew("aws_db_instance")) {
      fail("EC2 だけを作り直すと、DB につなげなくなります。何も変えていません。先に `node scripts/aws.mjs down` で全部を消してください。");
    }
    if (change + remove > 0) await confirm("変更か削除が混ざっています。EC2 が作り直しになると、中のものは消えます。");
  });
  if (!applied) console.log("すでに、コードのとおりに作られています。");
  const ip = await getIp();
  if (!ip) fail("公開 IP を取得できませんでした。`node scripts/aws.mjs status` で確かめてください。");

  console.log("\nEC2 の中の準備(nginx などの導入)が終わるのを待っています。数分かかります。");
  const start = Date.now();
  while (Date.now() - start < WAIT_LIMIT_MS) {
    if (await webResponds(ip)) {
      console.log(`\n準備が終わりました(${Math.round((Date.now() - start) / 1000)}秒)。ブラウザで開きます。`);
      console.log("アドレスバーに公開 IP が出るので、画像を公開しないでください。");
      console.log("使い終わったら、`node scripts/aws.mjs down` で消してください(つけている間は、料金がかかります)。");
      if (applied?.some(({ type, action }) => type === "aws_db_instance" && action === "create")) await checkDb(ip);
      // IP は数字と点だけだと確かめてあるので、そのまま渡せる
      spawnSync("cmd", ["/c", "start", "", `http://${ip}/`]);
      return;
    }
    process.stdout.write(".");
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

async function down() {
  console.log("下見をしています。");
  // 段階3でレコードを入れるときに、ここで控えを取り、失敗したら止まるようにする
  const applied = await planAndApply(["-destroy"], async () => {});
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
  console.log(`画面: ${ip && (await webResponds(ip)) ? "開く" : "開かない"}`);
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
