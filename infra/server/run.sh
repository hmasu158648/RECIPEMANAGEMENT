#!/bin/bash
# アプリと同じ設定とユーザーで、backend の Python の処理を実行する。
# 例: sudo bash /opt/recipeapp/server/run.sh -m scripts.backup dump
set -euo pipefail

set -a
. /etc/recipeapp.env
set +a
export PYTHONDONTWRITEBYTECODE=1
cd /opt/recipeapp/backend
exec runuser -u recipeapp -- /opt/recipeapp/venv/bin/python "$@"
