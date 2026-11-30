from passlib.context import CryptContext
import uuid
from datetime import datetime, timedelta, timezone

from jose import JWTError, jwt

from app.core.config import settings

pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")

def contrasena_hash(contrasena: str) -> str:
    return pwd_context.hash(contrasena)

def verificar_contrasena(contrasena_normal: str, contrasena_hash: str) -> bool:
    return pwd_context.verify(contrasena_normal, contrasena_hash)

def crear_token_acceso(id_usuario: int, rol: str) -> str:
    ahora = datetime.now(timezone.utc)
    payload = {
        "sub": str(id_usuario),
        "rol": rol,
        "jti": str(uuid.uuid4()),
        "iat": ahora,
        "exp": ahora + timedelta(minutes=settings.minutos_token_acceso),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=settings.algoritmo_jwt)


def decodificar_token_acceso(token: str) -> dict:
    # Lanza JWTError si la firma es inválida o el token expiró
    return jwt.decode(token, settings.secret_key, algorithms=[settings.algoritmo_jwt])