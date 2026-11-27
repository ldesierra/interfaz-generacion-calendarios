"""Memoria de la app: los CSVs que el usuario guardó como default propio.

El paso 1 del alta de un caso precarga cuatro CSVs de referencia (UCs, turnos,
semestres, carreras) desde `frontend/public/ejemplos_csv`, y el paso 2 pide seis
que el usuario sube a mano. Los diez suelen repetirse entre casos, así que cuando
sube uno distinto se guarda acá y pasa a ser el default de la próxima vez,
dejando de usarse el que venía de fábrica.

Cada default son dos archivos en `DEFAULTS_DIR`: el CSV (`{nombre}.csv`) y un
sidecar con su procedencia (`{nombre}.json`). El sidecar va aparte de un índice
único para que guardar uno no pueda corromper los datos de los demás.
"""

import json
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from backend.app.core.config import DEFAULTS_DIR

# Sólo estos CSVs se recuerdan. Los que faltan de REQUIRED_FILES (dias,
# turnos_dias, capacidad, datos) son propios de cada caso: los arma la interfaz
# a partir del calendario y los parámetros que se eligen cada vez, así que
# recordarlos no tendría sentido.
RECORDADOS: tuple[str, ...] = (
    # paso 1: de referencia, vienen precargados
    "unidades_curriculares",
    "turnos",
    "semestres",
    "carreras",
    # paso 2: los sube el usuario
    "trayectoria_sugerida",
    "previas",
    "inscriptos",
    "coincidencia",
    "preasignaciones",
    "profesores",
)


class DefaultsError(Exception):
    pass


@dataclass(frozen=True)
class DefaultInfo:
    nombre: str
    # Nombre del archivo tal como lo subió el usuario, para poder reconocerlo.
    origen: str
    guardado_en: str
    bytes: int


def _check(nombre: str) -> None:
    if nombre not in RECORDADOS:
        raise DefaultsError(f"'{nombre}' no es un CSV que la app recuerde.")


def default_path(nombre: str) -> Path:
    _check(nombre)
    return DEFAULTS_DIR / f"{nombre}.csv"


def _meta_path(nombre: str) -> Path:
    return DEFAULTS_DIR / f"{nombre}.json"


def tiene_default(nombre: str) -> bool:
    return nombre in RECORDADOS and default_path(nombre).is_file()


def guardar(nombre: str, contenido: bytes, origen: str) -> DefaultInfo:
    """Guarda `contenido` como el default de `nombre`, pisando el anterior."""
    _check(nombre)
    DEFAULTS_DIR.mkdir(parents=True, exist_ok=True)
    default_path(nombre).write_bytes(contenido)
    info = DefaultInfo(
        nombre=nombre,
        origen=origen or f"{nombre}.csv",
        guardado_en=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        bytes=len(contenido),
    )
    _meta_path(nombre).write_text(
        json.dumps(
            {"origen": info.origen, "guardado_en": info.guardado_en, "bytes": info.bytes},
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    return info


def leer(nombre: str) -> bytes | None:
    """El CSV guardado, o None si para ese nombre se usa el de fábrica."""
    if not tiene_default(nombre):
        return None
    return default_path(nombre).read_bytes()


def info(nombre: str) -> DefaultInfo | None:
    if not tiene_default(nombre):
        return None
    datos: dict = {}
    try:
        datos = json.loads(_meta_path(nombre).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        # El sidecar es informativo: si se perdió, el CSV sigue sirviendo.
        pass
    return DefaultInfo(
        nombre=nombre,
        origen=datos.get("origen", f"{nombre}.csv"),
        guardado_en=datos.get("guardado_en", ""),
        bytes=datos.get("bytes", default_path(nombre).stat().st_size),
    )


def listar() -> list[DefaultInfo]:
    return [i for n in RECORDADOS if (i := info(n)) is not None]


def olvidar(nombre: str) -> bool:
    """Borra el default guardado y vuelve a usarse el de fábrica.

    Devuelve False si no había ninguno guardado."""
    _check(nombre)
    if not default_path(nombre).is_file():
        return False
    default_path(nombre).unlink()
    _meta_path(nombre).unlink(missing_ok=True)
    return True
