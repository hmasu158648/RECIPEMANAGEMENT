"""DB への接続。"""

from functools import lru_cache

from sqlalchemy import URL, Engine, create_engine

from app.config import get_settings


@lru_cache
def get_engine() -> Engine:
    settings = get_settings()
    url = URL.create(
        "mysql+pymysql",
        username=settings.mysql_user,
        password=settings.mysql_password.get_secret_value(),
        host=settings.db_host,
        port=settings.db_port,
        database=settings.mysql_database,
        query={"charset": "utf8mb4"},
    )
    # pool_pre_ping: 使う前に接続が生きているかを確かめる
    return create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 3})
