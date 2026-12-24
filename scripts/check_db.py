"""EC2 の中から RDS に、暗号化して接続できるかを確かめる。

scripts/aws.mjs が、先頭に CONFIG(接続先とパスワード)を付けて、SSH の標準入力で渡す。
EC2 のファイルには残らない。接続先やパスワードは表示しない。
"""

import ssl
import sys

import pymysql

# 証明書で、接続先が本物の RDS かを確かめる
context = ssl.create_default_context(cafile=CONFIG["ca"])  # type: ignore[name-defined]  # noqa: F821

try:
    connection = pymysql.connect(
        host=CONFIG["host"],  # type: ignore[name-defined]  # noqa: F821
        user="admin",
        password=CONFIG["password"],  # type: ignore[name-defined]  # noqa: F821
        database="recipe",
        ssl=context,
        connect_timeout=10,
    )
except pymysql.MySQLError as error:
    # 文章には接続先が入ることがあるので、番号だけを出す
    print(f"DB に接続できませんでした(エラー番号 {error.args[0]})")
    sys.exit(1)

with connection, connection.cursor() as cursor:
    cursor.execute("SELECT VERSION()")
    version = cursor.fetchone()[0]
    cursor.execute("SHOW SESSION STATUS LIKE 'Ssl_version'")
    tls = cursor.fetchone()[1]
    if not tls:
        print("DB に接続できましたが、暗号化されていません")
        sys.exit(1)
    print(f"DB: 接続できました(MySQL {version}、暗号化 {tls})")
