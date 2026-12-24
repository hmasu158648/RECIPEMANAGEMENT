#!/bin/bash
# EC2 の中で、アプリを入れて動かす。scripts/aws.mjs が、SSH で root として実行する。
#
# 標準入力の3行: RDS の接続先、管理者のパスワード、アプリ用のパスワード
# (新しい RDS のときだけ。アプリだけを新しくするときは、3行とも空)
# 秘密が記録に残らないように、set -x は使わない。
set -euo pipefail

IFS= read -r DB_HOST || true
IFS= read -r ADMIN_PASSWORD || true
IFS= read -r APP_PASSWORD || true

release=$(cd "$(dirname "$0")/../.." && pwd) # 送られてきたファイルの場所
app=/opt/recipeapp
export DB_SSL_CA=$app/rds.pem
export PYTHONDONTWRITEBYTECODE=1

echo "- 部品を入れる"
id recipeapp &>/dev/null || useradd --system --no-create-home --shell /sbin/nologin recipeapp
mkdir -p "$app"
[ -x "$app/venv/bin/python" ] || python3.13 -m venv "$app/venv"
"$app/venv/bin/pip" install -q --disable-pip-version-check --only-binary=:all: -r "$release/backend/requirements.txt"
curl -sSf --retry 3 -o "$DB_SSL_CA" https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem

echo "- ファイルを置く"
systemctl stop recipeapp 2>/dev/null || true
rm -rf "$app/web" "$app/backend" "$app/server"
cp -r "$release/frontend/out" "$app/web"
cp -r "$release/backend" "$app/backend"
cp -r "$release/infra/server" "$app/server"
chown -R root:root "$app"
chmod -R u=rwX,go=rX "$app/web" "$app/backend" "$app/server"

if [ -n "$DB_HOST" ]; then
  echo "- DB のユーザーとテーブルを作る"
  export DB_HOST DB_PORT=3306 MYSQL_DATABASE=recipe
  ADMIN_PASSWORD=$ADMIN_PASSWORD APP_PASSWORD=$APP_PASSWORD "$app/venv/bin/python" "$app/server/create_db_user.py"
  (cd "$app/backend" && MYSQL_USER=admin MYSQL_PASSWORD=$ADMIN_PASSWORD "$app/venv/bin/python" -m alembic upgrade head)

  # 最初から root だけが読める状態で作る
  (
    umask 077
    cat > /etc/recipeapp.env <<ENV
DB_HOST=$DB_HOST
DB_PORT=3306
MYSQL_DATABASE=recipe
MYSQL_USER=recipe_app
MYSQL_PASSWORD=$APP_PASSWORD
DB_SSL_CA=$DB_SSL_CA
ENV
  )
fi

echo "- API と nginx を動かす"
# 目印: これより後は、レコードが入っているかもしれない(down のときに、控えが必要)
touch "$app/data-started"
cp "$app/server/recipeapp.service" /etc/systemd/system/recipeapp.service
cp "$app/server/nginx.conf" /etc/nginx/conf.d/recipeapp.conf
systemctl daemon-reload
systemctl enable -q recipeapp
systemctl restart recipeapp
nginx -t -q
systemctl reload nginx

for _ in $(seq 30); do
  curl -sf -o /dev/null http://127.0.0.1/api/health && exit 0
  sleep 1
done
echo "API が応答しませんでした" >&2
journalctl -u recipeapp -n 15 --no-pager -o cat >&2
exit 1
