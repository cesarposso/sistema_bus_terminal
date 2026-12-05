from logging.config import fileConfig
from pathlib import Path
import sys

from alembic import context
from sqlalchemy import create_engine, pool

# Asegura que backend/ esté en sys.path al invocar alembic
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import settings
from app.core.database import Base
import app.models  # noqa: F401 - registra los modelos en Base.metadata

config = context.config
# La URL se toma de settings y NO de alembic.ini: configparser falla si la ruta
# del proyecto o la clave contienen "%" (ej. carpeta "trabajo20%").
url_bd = settings.database_url

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=url_bd,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = create_engine(url_bd, poolclass=pool.NullPool)

    with connectable.connect() as connection:
        if connection.dialect.name == "sqlite":
            # La app activa las llaves foráneas en SQLite (core/database.py), pero
            # batch_alter_table recrea tablas y con ellas activas fallaría.
            connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
            connection.commit()  # cierra la transacción que abrió el PRAGMA
        context.configure(connection=connection, target_metadata=target_metadata)

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
