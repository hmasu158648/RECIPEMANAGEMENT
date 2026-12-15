"""GET /api/health のテスト。成功の確認には、手元の MySQL の起動が必要。"""

from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app.db import get_engine
from app.main import app

client = TestClient(app)


def test_health_ok():
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_health_unavailable():
    # 誰も待ち受けていないポートを指定して、接続できない状態を作る
    unreachable = create_engine(
        "mysql+pymysql://nobody@127.0.0.1:1/none",
        connect_args={"connect_timeout": 1},
    )
    app.dependency_overrides[get_engine] = lambda: unreachable
    try:
        response = client.get("/api/health")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable"}
