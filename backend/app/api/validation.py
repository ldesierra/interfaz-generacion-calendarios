from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel

from backend.app.services.calendar_uc_check import UcCheckError, check_calendar_ucs

router = APIRouter(prefix="/api")


class FaltanteOut(BaseModel):
    texto: str
    dia: int | None
    parecidas: list[str]


class UcCheckOut(BaseModel):
    formato: str
    total: int
    reconocidas: int
    faltantes: list[FaltanteOut]
    sin_evaluacion: list[str]
    duplicadas: list[str]


async def _texto(file: UploadFile, que: str) -> str:
    try:
        return (await file.read()).decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(status_code=422, detail=f"{que} no es un CSV en UTF-8")


@router.post("/validate-calendar-ucs", response_model=UcCheckOut)
async def validate_calendar_ucs(
    calendario: UploadFile = File(...),
    unidades_curriculares: UploadFile = File(...),
):
    """Valida un calendario contra una lista de UCs, sin armar ningún caso."""
    calendario_txt = await _texto(calendario, "el calendario")
    ucs_txt = await _texto(unidades_curriculares, "la lista de unidades curriculares")
    try:
        resultado = check_calendar_ucs(calendario_txt, ucs_txt)
    except UcCheckError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    # Se arma desde el dataclass entero en vez de campo por campo: si mañana
    # `UcCheckResult` suma uno y este modelo no, pydantic lo grita acá en vez de
    # dejarlo afuera de la respuesta sin que nadie se entere.
    return UcCheckOut(
        **{
            **vars(resultado),
            "faltantes": [FaltanteOut(**vars(f)) for f in resultado.faltantes],
        }
    )
