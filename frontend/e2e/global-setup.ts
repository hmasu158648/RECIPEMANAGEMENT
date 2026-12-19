// テストの前に、テスト用 DB(recipe_test)の表を、最新の形にそろえる(Alembic)。
// つなぎ先は、環境変数 MYSQL_DATABASE で recipe_test に切り替える(開発用の DB には、触れない)。

import { execFileSync } from "node:child_process";
import path from "node:path";

export default function globalSetup() {
  const backend = path.resolve(__dirname, "..", "..", "backend");
  const python =
    process.platform === "win32"
      ? path.join(backend, ".venv", "Scripts", "python.exe")
      : path.join(backend, ".venv", "bin", "python");
  execFileSync(python, ["-m", "alembic", "upgrade", "head"], {
    cwd: backend,
    env: { ...process.env, MYSQL_DATABASE: "recipe_test" },
    stdio: "inherit",
  });
}
