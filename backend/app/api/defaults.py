from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel

from backend.app.schemas.case import SchemaValidationError
from backend.app.services import defaults_store
from backend.app.services.case_validation import validate_single_file

router = APIRouter(prefix="/api/defaults")


class DefaultItem(BaseModel):
    nombre: str
    origen: str
    guardado_en: str
    bytes: int


class DefaultsList(BaseModel):
    # Sólo los CSVs que tienen un default propio guardado; el resto usa el de fábrica.
    guardados: list[DefaultItem]
    recordables: list[str]


def _nombre_valido(nombre: str) -> None:
    if nombre not in defaults_store.RECORDADOS:
        raise HTTPException(
            status_code=404,
            detail=f"'{nombre}' no es un CSV que la app recuerde.",
        )


@router.get("", response_model=DefaultsList)
def list_defaults():
    """Qué CSVs tienen un default propio guardado."""
    return DefaultsList(
        guardados=[DefaultItem(**vars(i)) for i in defaults_store.listar()],
        recordables=list(defaults_store.RECORDADOS),
    )


@router.get("/{nombre}")
def get_default(nombre: str):
    """El CSV guardado. 404 si para ese nombre se sigue usando el de fábrica."""
    _nombre_valido(nombre)
    contenido = defaults_store.leer(nombre)
    if contenido is None:
        raise HTTPException(status_code=404, detail="no hay un default guardado")
    return Response(
        content=contenido,
        media_type="text/csv",
        headers={"Content-Disposition": f'inline; filename="{nombre}.csv"'},
    )


@router.put(
    "/{nombre}",
    response_model=DefaultItem,
    responses={422: {"model": SchemaValidationError}},
)
async def put_default(nombre: str, file: UploadFile = File(...)):
    """Guarda este CSV como default de `nombre` para las próximas veces.

    Se valida el esquema antes de guardarlo: si no, un archivo roto quedaría
    precargado en todos los casos siguientes."""
    _nombre_valido(nombre)
    issues = validate_single_file(nombre, file.file)
    if issues:
        error = SchemaValidationError(details=issues)
        return JSONResponse(status_code=422, content=error.model_dump())

    await file.seek(0)
    contenido = await file.read()
    info = defaults_store.guardar(nombre, contenido, origen=file.filename or f"{nombre}.csv")
    return DefaultItem(**vars(info))


@router.delete("/{nombre}", status_code=204)
def delete_default(nombre: str):
    """Olvida el default guardado y vuelve a usarse el de fábrica."""
    _nombre_valido(nombre)
    if not defaults_store.olvidar(nombre):
        raise HTTPException(status_code=404, detail="no hay un default guardado")
    return Response(status_code=204)
