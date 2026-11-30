from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
DEFAULT_SQLITE_URL = "sqlite:///./dev.db"
DEFAULT_CORS_ORIGINS = "http://localhost:5173"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ENV_PATH,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Sistema Bus Terminal API"
    api_v1_prefix: str = "/api/v1"
    database_url: str = DEFAULT_SQLITE_URL
    secret_key: str = ""
    cors_origins: str = DEFAULT_CORS_ORIGINS
    algoritmo_jwt: str = "HS256"
    minutos_token_acceso: int = 30

    @field_validator("database_url", mode="before")
    @classmethod
    def default_database_url_when_empty(cls, value: str | None) -> str:
        if not value or not str(value).strip():
            return DEFAULT_SQLITE_URL
        return str(value).strip()

    @property
    def cors_origins_list(self) -> list[str]:
        origins = [item.strip() for item in self.cors_origins.split(",") if item.strip()]
        return origins or [DEFAULT_CORS_ORIGINS]


settings = Settings()
