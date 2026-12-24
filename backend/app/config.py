"""DB の接続設定。環境変数か、リポジトリ直下の .env から読む。"""

from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

# backend/app/config.py の2つ上がリポジトリ直下
ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    # .env には MYSQL_ROOT_PASSWORD もあるが、API は使わないので無視する
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    db_host: str = "127.0.0.1"
    db_port: int = 3307
    mysql_database: str = "recipe"
    mysql_user: str = "recipe_app"
    # SecretStr は、画面やログに値がそのまま出ないようにする型
    mysql_password: SecretStr
    # RDS の証明書のファイル。書いたときだけ、暗号化して接続し、接続先が本物かを確かめる
    db_ssl_ca: Path | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
