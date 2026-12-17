"""Alembic の実行環境。接続先は、アプリと同じ設定(app/db.py)を使う。"""

from alembic import context

from app.db import get_engine
from app.models import Base

config = context.config
target_metadata = Base.metadata


def run_migrations_online() -> None:
    # テストなどから、接続を渡して実行することもできる(config.attributes["connection"])
    connection = config.attributes.get("connection")
    if connection is not None:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()
        return

    with get_engine().connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()
        connection.commit()


# SQL だけを出力するモード(--sql)は、使わない
run_migrations_online()
