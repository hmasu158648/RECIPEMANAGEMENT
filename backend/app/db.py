"""DB への接続。"""

from collections.abc import Iterator
from functools import lru_cache
from typing import Annotated

from fastapi import Depends
from sqlalchemy import URL, Engine, create_engine
from sqlalchemy.orm import Session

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


def get_session(engine: Annotated[Engine, Depends(get_engine)]) -> Iterator[Session]:
    """リクエストごとの DB の作業単位。終わったら必ず閉じる。"""
    with Session(engine) as session:
        yield session
