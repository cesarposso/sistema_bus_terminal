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
    # "desarrollo" (por defecto) o "produccion". Fuera de desarrollo se bloquean
    # la pasarela de pago simulada y las claves débiles (ver docs/SEGURIDAD.md).
    entorno: str = "desarrollo"
    # Límite de intentos en /auth y registro. Solo se apaga para demos con
    # muchos equipos detrás de la misma IP (por ejemplo, en el salón de clase).
    limitar_intentos: bool = True

    @field_validator("database_url", mode="before")
    @classmethod
    def default_database_url_when_empty(cls, value: str | None) -> str:
        if not value or not str(value).strip():
            return DEFAULT_SQLITE_URL
        return str(value).strip()

    @property
    def es_desarrollo(self) -> bool:
        return self.entorno.strip().lower() in {"desarrollo", "dev", "local", "pruebas", "test"}

    @property
    def cors_origins_list(self) -> list[str]:
        origins = [item.strip() for item in self.cors_origins.split(",") if item.strip()]
        return origins or [DEFAULT_CORS_ORIGINS]


settings = Settings()


def validar_configuracion() -> None:
    """Se llama al arrancar la API: en producción no se aceptan valores de juguete."""
    if settings.es_desarrollo:
        return
    if len(settings.secret_key) < 32:
        raise RuntimeError("En producción SECRET_KEY debe tener al menos 32 caracteres aleatorios")
    if settings.database_url.startswith("sqlite"):
        raise RuntimeError("En producción se debe usar PostgreSQL, no SQLite")
