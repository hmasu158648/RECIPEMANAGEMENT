// 手元の開発サーバー(DB・API・画面)を、起動し直す/止めるスクリプトです。
//
// 使い方(リポジトリ直下で実行します):
//   node scripts/dev-restart.mjs [all|db|api|web]         起動し直す(省略時は all)
//   node scripts/dev-restart.mjs stop [all|db|api|web]    止める
//
// 安全のための決まり:
// - ポートの持ち主が、このアプリのプロセス(API は uvicorn app.main:app、画面は next)のときだけ止めます。
//   それ以外のプロセスが使っているときは、止めずに知らせて終了します。
// - DB は `docker compose stop db` で止めます。データ(volume)は消えません。`down -v` は使いません。
// - 外部へは通信しません(127.0.0.1 だけ)。.env は読みません。パスワードも表示しません。
// - Windows 用です(ポートの持ち主の調べ方が Windows 専用のため)。

import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const logDir = join(root, ".dev-logs");

const TARGETS = ["db", "api", "web"];

// 対象ごとの設定。port は固定値で、利用者の入力は使いません。
const apiPython = join(root, "backend", ".venv", "Scripts", "python.exe");
const services = {
  api: {
    label: "API",
    port: 8100,
    healthUrl: "http://127.0.0.1:8100/api/health",
    // このアプリの API かどうか(コマンドラインで判定します)
    isOurs: (cmd) => /uvicorn/i.test(cmd) && /app\.main:app/i.test(cmd),
    start: () =>
      spawnDetached("api", apiPython, [
        "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8100",
      ], join(root, "backend"), false),
  },
  web: {
    label: "画面",
    port: 3100,
    healthUrl: "http://127.0.0.1:3100",
    // このアプリの画面かどうか(next で、このリポジトリの中のものだけ)
    isOurs: (cmd) => /next/i.test(cmd) && cmd.toLowerCase().includes(root.toLowerCase()),
    // frontend/package.json の "dev"(predev を含む)をそのまま使います。
    start: () => spawnDetached("web", "npm run dev", [], join(root, "frontend"), true),
  },
};

function log(tag, message) {
  console.log(`[${tag}] ${message}`);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// 使用中のポートの持ち主を調べます。空いていれば null を返します。
function findPortOwner(port) {
  if (!Number.isInteger(port)) throw new Error("ポート番号が不正です");
  // 止めた直後は、持ち主のプロセスがすでに消えていることがあります。その場合は、何も出力せず「空き」と扱います。
  const script =
    `try { ` +
    `$c = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction Stop | Select-Object -First 1; ` +
    `$p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)" -ErrorAction Stop; ` +
    `if ($p) { @{ pid = [int]$c.OwningProcess; name = $p.Name; cmd = $p.CommandLine } | ConvertTo-Json -Compress } ` +
    `} catch { } ; exit 0`;
  const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
  if (!out) return null;
  const owner = JSON.parse(out);
  if (!Number.isInteger(owner.pid) || owner.pid <= 0) throw new Error("PID が不正です");
  return { pid: owner.pid, name: owner.name ?? "不明", cmd: owner.cmd ?? "" };
}

async function waitPortFree(port, seconds) {
  for (let i = 0; i < seconds * 2; i++) {
    if (!findPortOwner(port)) return true;
    await sleep(500);
  }
  return false;
}

async function waitHttp(url, seconds) {
  for (let i = 0; i < seconds * 2; i++) {
    try {
      await fetch(url, { signal: AbortSignal.timeout(1500) });
      return true; // 何かしら応答があれば、起動しているとみなします
    } catch {
      await sleep(500);
    }
  }
  return false;
}

// 止めてよい相手のときだけ止めます。止められなければ false を返します。
async function stopService(key) {
  const s = services[key];
  const owner = findPortOwner(s.port);
  if (!owner) {
    log(key, `${s.port} は空いています。`);
    return true;
  }
  if (!s.isOurs(owner.cmd)) {
    log(key, `${s.port} は、このアプリ以外(PID ${owner.pid}, ${owner.name})が使用中です。止めません。`);
    return false;
  }
  log(key, `${s.port} は ${owner.name}(PID ${owner.pid}) が使用中です。止めます...`);
  execFileSync("taskkill", ["/PID", String(owner.pid), "/T", "/F"], { stdio: "ignore" });
  if (!(await waitPortFree(s.port, 10))) {
    log(key, `${s.port} が空きませんでした。手動で確認してください。`);
    return false;
  }
  return true;
}

function spawnDetached(key, command, args, cwd, shell) {
  if (!shell && !existsSync(command)) {
    throw new Error(`${command} が見つかりません。README の手順で backend/.venv を作ってください。`);
  }
  mkdirSync(logDir, { recursive: true });
  const out = openSync(join(logDir, `${key}.log`), "a");
  const child = spawn(command, args, {
    cwd,
    shell,
    detached: true,
    stdio: ["ignore", out, out],
    windowsHide: true,
  });
  child.unref();
}

async function startService(key) {
  const s = services[key];
  if (!(await stopService(key))) return false;
  log(key, "起動します...");
  s.start();
  if (!(await waitHttp(s.healthUrl, key === "web" ? 90 : 30))) {
    log(key, `起動を確認できませんでした。ログ: .dev-logs/${key}.log`);
    return false;
  }
  log(key, `起動しました。${s.healthUrl}`);
  return true;
}

function docker(args) {
  execFileSync("docker", ["compose", ...args], { cwd: root, stdio: "inherit" });
}

async function main() {
  if (process.platform !== "win32") {
    console.error("このスクリプトは Windows 用です。");
    process.exit(1);
  }

  const argv = process.argv.slice(2);
  const stopping = argv[0] === "stop";
  const target = (stopping ? argv[1] : argv[0]) ?? "all";
  if (target !== "all" && !TARGETS.includes(target)) {
    console.error("使い方: node scripts/dev-restart.mjs [stop] [all|db|api|web]");
    process.exit(1);
  }
  const keys = target === "all" ? TARGETS : [target];
  let ok = true;

  if (stopping) {
    // 画面 → API → DB の順に止めます
    for (const key of [...keys].reverse()) {
      if (key === "db") {
        log("db", "MySQL を止めます(データは残ります)...");
        docker(["stop", "db"]);
      } else {
        ok = (await stopService(key)) && ok;
      }
    }
  } else {
    // DB → API → 画面の順に起動します
    for (const key of keys) {
      if (key === "db") {
        log("db", "MySQL(3307) を起動します...");
        docker(["up", "-d", "--wait", "db"]);
      } else {
        ok = (await startService(key)) && ok;
      }
    }
  }

  console.log(ok ? "完了しました。" : "一部、完了していません。上のメッセージを確認してください。");
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(`エラー: ${e.message}`);
  process.exit(1);
});
