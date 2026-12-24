"""アプリ用の DB ユーザーを作る。データの読み書きだけを許し、暗号化しない接続は断る。"""

import os
import ssl
import sys

import pymysql

# EC2 のサブネットからだけ接続できるユーザー(infra/network.tf の public)
USER = "'recipe_app'@'10.0.0.%%'"

try:
    connection = pymysql.connect(
        host=os.environ["DB_HOST"],
        user="admin",
        password=os.environ["ADMIN_PASSWORD"],
        ssl=ssl.create_default_context(cafile=os.environ["DB_SSL_CA"]),
        connect_timeout=10,
    )
    with connection, connection.cursor() as cursor:
        cursor.execute(
            f"CREATE USER {USER} IDENTIFIED BY %s REQUIRE SSL", (os.environ["APP_PASSWORD"],)
        )
        cursor.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON recipe.* TO {USER}", ())
except pymysql.MySQLError as error:
    # 文章には接続先が入ることがあるので、番号だけを出す
    sys.exit(f"DB のユーザーを作れませんでした(エラー番号 {error.args[0]})")
