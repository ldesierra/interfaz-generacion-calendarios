import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[3]

STORAGE_DIR = Path(os.environ.get("CASES_STORAGE_DIR", PROJECT_ROOT / "storage" / "cases"))

# CSVs que el usuario guardó como default propio (ver
# `backend/app/services/defaults_store.py`). Van aparte de los casos porque no
# pertenecen a ninguno: son la memoria de la app entre casos.
DEFAULTS_DIR = Path(os.environ.get("DEFAULTS_STORAGE_DIR", PROJECT_ROOT / "storage" / "defaults"))
