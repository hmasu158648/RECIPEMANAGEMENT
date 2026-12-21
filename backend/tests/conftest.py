"""テストの共通の準備。テスト専用の DB(recipe_test)を使い、手元の開発用データには触れない。"""

from pathlib import Path

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import URL, Engine, create_engine, text

from alembic import command
from app.config import get_settings
from app.db import get_engine
from app.main import app

TEST_DATABASE = "recipe_test"
BACKEND_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="session")
def test_engine() -> Engine:
    settings = get_settings()
    url = URL.create(
        "mysql+pymysql",
        username=settings.mysql_user,
        password=settings.mysql_password.get_secret_value(),
        host=settings.db_host,
        port=settings.db_port,
        database=TEST_DATABASE,
        query={"charset": "utf8mb4"},
    )
    engine = create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 3})

    # 毎回、空の状態から、本番と同じ移行(Alembic)でテーブルを作る
    with engine.connect() as connection:
        connection.execute(text("SET FOREIGN_KEY_CHECKS = 0"))
        tables = connection.execute(text("SHOW TABLES")).scalars().all()
        for table in tables:
            connection.execute(text(f"DROP TABLE `{table}`"))
        connection.execute(text("SET FOREIGN_KEY_CHECKS = 1"))
        connection.commit()

        config = Config(str(BACKEND_DIR / "alembic.ini"))
        config.attributes["connection"] = connection
        command.upgrade(config, "head")
        connection.commit()
    yield engine
    engine.dispose()


@pytest.fixture
def client(test_engine: Engine):
    """テスト用 DB につないだ API。テストのあと、レシピ(と材料・手順)を空にする。"""
    app.dependency_overrides[get_engine] = lambda: test_engine
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        with test_engine.begin() as connection:
            connection.execute(text("DELETE FROM recipes"))  # 材料と手順は、CASCADE で消える
