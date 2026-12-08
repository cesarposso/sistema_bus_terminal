import os
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
ENV_PATH = BACKEND_DIR / ".env"
DEFAULT_SQLITE_URL = f"sqlite:///{(BACKEND_DIR / 'dev.db').as_posix()}"
DEFAULT_CORS_ORIGINS = "http://localhost:5173"


def _resolver_url_sqlite(url: str) -> str:
    prefijo = "sqlite:///"
    if not url.startswith(prefijo):
        return url
    ruta = url[len(prefijo) :]
    if not ruta or ruta == ":memory:" or ruta.startswith("file:"):
        return url
    if ruta.startswith("/") or (len(ruta) >= 2 and ruta[1] == ":"):
        return url
    # Mantener rutas relativas ancladas a backend/ sin depender del cwd de ejecucion
    ruta_limpia = ruta[2:] if ruta.startswith("./") else ruta
    return f"{prefijo}{(BACKEND_DIR / ruta_limpia).resolve().as_posix()}"


_PARAMETROS_PG_EXCLUIDOS = {"supa", "pgbouncer", "prisma", "connection_limit"}


def _normalizar_url_base(url: str) -> str:
    limpia = url.strip()
    if not limpia:
        return ""
    if limpia.startswith("sqlite:///"):
        return _resolver_url_sqlite(limpia)
    if limpia.startswith("postgres://"):
        limpia = "postgresql+psycopg://" + limpia[len("postgres://") :]
    elif limpia.startswith("postgresql://"):
        limpia = "postgresql+psycopg://" + limpia[len("postgresql://") :]
    if limpia.startswith("postgresql+psycopg://"):
        partes = urlsplit(limpia)
        if partes.query:
            consulta = urlencode(
                [(k, v) for k, v in parse_qsl(partes.query, keep_blank_values=True) if k not in _PARAMETROS_PG_EXCLUIDOS]
            )
            limpia = urlunsplit((partes.scheme, partes.netloc, partes.path, consulta, partes.fragment))
    return limpia


def _url_base_por_defecto() -> str:
    for var in ("POSTGRES_URL", "POSTGRES_PRISMA_URL", "POSTGRES_URL_NON_POOLING"):
        valor = _normalizar_url_base(os.getenv(var, ""))
        if valor:
            return valor
    return DEFAULT_SQLITE_URL
# HS256 se puede romper "offline" si la clave es corta: quien consiga un token
# prueba claves en su computador hasta que la firma coincida. 32 bytes
# aleatorios (secrets.token_urlsafe(32) da 43 caracteres) lo hacen inviable.
LONGITUD_MINIMA_SECRET_KEY = 32
# Entornos en los que se permite arrancar sin SECRET_KEY (solo pruebas
# automáticas: cada prueba pone su propia clave).
ENTORNOS_DE_PRUEBA = {"pruebas", "test"}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ENV_PATH,
        env_file_encoding="utf-8",
        extra="ignore",
        # Si la configuración falla, el error NO imprime los valores leídos
        # (traería SECRET_KEY y la clave de la base a la terminal o a los logs).
        hide_input_in_errors=True,
    )

    app_name: str = "Sistema Bus Terminal API"
    api_v1_prefix: str = "/api/v1"
    database_url: str = Field(default_factory=_url_base_por_defecto)
    secret_key: str = ""
    cors_origins: str = DEFAULT_CORS_ORIGINS
    algoritmo_jwt: str = "HS256"
    minutos_token_acceso: int = 30
    # "desarrollo" (por defecto) o "produccion". Fuera de desarrollo se bloquean
    # la pasarela de pago simulada y las claves débiles (ver docs/SEGURIDAD.md).
    entorno: str = "desarrollo"
    # Permite habilitar explícitamente la pasarela simulada en demos fuera de desarrollo.
    permitir_pasarela_simulada: bool = False
    # Límite de intentos en /auth y registro. Solo se apaga para demos con
    # muchos equipos detrás de la misma IP (por ejemplo, en el salón de clase).
    limitar_intentos: bool = True
    # Correo real (SMTP). Obligatorio fuera de desarrollo: sin él la API no
    # arranca, porque el enlace de recuperación no puede ir a la consola.
    smtp_host: str = ""
    smtp_puerto: int = 587
    smtp_usuario: str = ""
    smtp_clave: str = ""
    smtp_remitente: str = ""
    # Solo en desarrollo: muestra en la terminal el enlace de recuperación
    # COMPLETO (con el token) para poder probar el flujo sin servidor de correo.
    # Por defecto está apagado y el token sale tapado ("token=***").
    mostrar_enlaces_en_consola: bool = False
    # Dirección del frontend: el correo de recuperación lleva
    # "<FRONTEND_URL>/restablecer?token=...". Obligatoria en producción.
    frontend_url: str = DEFAULT_CORS_ORIGINS

    @field_validator("database_url", mode="before")
    @classmethod
    def default_database_url_when_empty(cls, value: str | None) -> str:
        if not value or not str(value).strip():
            return _url_base_por_defecto()
        return _normalizar_url_base(str(value))

    @model_validator(mode="after")
    def validar_secret_key_y_cors(self) -> "Settings":
        """Falla al ARRANCAR (y no en el primer login) si la clave es débil o CORS es abierto."""
        if self.entorno.strip().lower() not in ENTORNOS_DE_PRUEBA:
            if len(self.secret_key.encode("utf-8")) < LONGITUD_MINIMA_SECRET_KEY:
                raise ValueError(
                    f"SECRET_KEY debe tener al menos {LONGITUD_MINIMA_SECRET_KEY} bytes. "
                    "Genera una en backend/.env con: "
                    'python -c "import secrets; print(secrets.token_urlsafe(32))"'
                )
        if any(origen == "*" for origen in self.cors_origins_list):
            # Con allow_credentials=True, Starlette respondería con el origen de
            # quien pregunte: cualquier página podría usar la sesión del usuario.
            raise ValueError("CORS_ORIGINS no puede ser '*': escribe los dominios del frontend separados por coma")
        return self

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
    errores = problemas_de_produccion(settings)
    if errores:
        raise RuntimeError("Configuración insegura para producción: " + "; ".join(errores))


def problemas_de_produccion(config: Settings) -> list[str]:
    """Lista lo que impide arrancar en producción (vacía si todo está bien)."""
    errores = []
    if len(config.secret_key.encode("utf-8")) < LONGITUD_MINIMA_SECRET_KEY:
        errores.append("SECRET_KEY debe tener al menos 32 caracteres aleatorios")
    if config.database_url.strip().lower().startswith("sqlite"):
        errores.append("se debe usar PostgreSQL, no SQLite")
    if not config.smtp_host or not config.smtp_remitente:
        errores.append("falta el correo (SMTP_HOST y SMTP_REMITENTE): los enlaces de recuperación no pueden quedar en la consola")
    origenes = [o.strip() for o in config.cors_origins.split(",") if o.strip()]
    if not origenes:
        errores.append("falta CORS_ORIGINS con el dominio del frontend")
    for origen in origenes:
        if origen.lower() == "null" or not origen.startswith("https://"):
            errores.append(f"CORS_ORIGINS solo admite dominios https:// ('{origen}' no sirve)")
    if not config.frontend_url.startswith("https://"):
        errores.append("FRONTEND_URL debe ser la dirección https:// del frontend")
    if not config.limitar_intentos:
        errores.append("LIMITAR_INTENTOS no se puede apagar en producción")
    return errores
