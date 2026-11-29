"""Enumeraciones que comparten varios dominios."""

import enum


class TipoDocumento(str, enum.Enum):
    """Tipo de documento de identidad. Lo usan Conductor y Usuario."""

    CC = "CC"
    CE = "CE"
    TI = "TI"
    PASAPORTE = "PASAPORTE"
    PPT = "PPT"
