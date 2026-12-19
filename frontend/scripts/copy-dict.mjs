// kuromoji の辞書を、画面のファイルと一緒に配れるよう、public/dict へコピーする。
// dev と build の前に、自動で動く(package.json の predev、prebuild)。
//
// - 辞書(約17.8MB)は Git に入れない(.gitignore の public/dict)。毎回ここで用意する。
// - 辞書の再配布には、著作権表示(NOTICE.md)と、無保証の条項を含める必要がある(docs/requirements/non-functional.md の6.1)。
//   そのため、NOTICE.md と LICENSE-2.0.txt も、辞書と同じ場所に出す。
// - NOTICE.md は、導入した npm パッケージに入っていない。公式のリポジトリの全文を、
//   licenses/kuromoji-NOTICE.md に置く(Git に入れる)。ないときは、build を止める(--strict)。

import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const strict = process.argv.includes("--strict");
const source = join(root, "node_modules", "@patdx", "kuromoji");
const dest = join(root, "public", "dict");
const notice = join(root, "licenses", "kuromoji-NOTICE.md");

function fail(message) {
  console.error(`copy-dict: ${message}`);
  process.exit(1);
}

if (!existsSync(join(source, "dict"))) fail("@patdx/kuromoji の辞書が見つかりません(npm ci を実行してください)");
mkdirSync(dest, { recursive: true });

// 同じ大きさのファイルは、コピーしない(毎回17.8MBを書き直さないため)
function copy(from, to) {
  if (existsSync(to) && statSync(to).size === statSync(from).size) return false;
  copyFileSync(from, to);
  return true;
}

let copied = 0;
for (const name of readdirSync(join(source, "dict"))) {
  if (name.endsWith(".dat.gz") && copy(join(source, "dict", name), join(dest, name))) copied++;
}
if (copy(join(source, "LICENSE-2.0.txt"), join(dest, "LICENSE-2.0.txt"))) copied++;

if (existsSync(notice)) {
  if (copy(notice, join(dest, "NOTICE.md"))) copied++;
} else {
  const message =
    "licenses/kuromoji-NOTICE.md がありません。公式のリポジトリの NOTICE.md の全文を、この名前で置いてください" +
    "(https://github.com/patdx/kuromoji.js/blob/main/NOTICE.md)";
  if (strict) fail(message);
  console.warn(`copy-dict: 警告: ${message}`);
}

console.log(`copy-dict: public/dict を用意しました(${copied}ファイルをコピー)`);
