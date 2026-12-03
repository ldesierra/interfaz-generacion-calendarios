"""Validación suelta de un calendario contra una lista de UCs.

El calendario que sube el usuario en el flujo de modificación viene en el
formato de la planilla del docente, que nombra las evaluaciones por nombre y no
por código. Cuando un nombre no coincide con ninguna UC de
`unidades_curriculares.csv`, el flujo la ignora y sigue, así que el problema se
descubre tarde. Esto lo contesta antes y sin armar ningún caso: qué nombres del
calendario no están en la lista de UCs, y a qué UC se podrían estar refiriendo.
"""

import csv
import difflib
import io
from dataclasses import dataclass, field

from backend.app.services.calendar_parser import (
    CalendarParseError,
    is_legacy_calendar,
    nombre_canonico,
    parse_legacy_calendar_csv,
    scan_generado,
)


class UcCheckError(Exception):
    pass


@dataclass(frozen=True)
class Faltante:
    """Una evaluación del calendario que no se pudo resolver contra el catálogo."""

    # Tal como aparece escrita en el calendario.
    texto: str
    # Día en el que aparece (1-based), para poder ubicarla en la planilla.
    dia: int | None
    # UCs del catálogo con nombre parecido, para sugerir la corrección.
    parecidas: list[str] = field(default_factory=list)


@dataclass
class UcCheckResult:
    formato: str  # "generado" | "viejo"
    # Evaluaciones distintas que trae el calendario.
    total: int
    reconocidas: int
    faltantes: list[Faltante]
    # UCs del catálogo que el calendario no menciona. Es informativo: en una
    # modificación es normal que haya UCs sin evaluación todavía.
    sin_evaluacion: list[str]
    # Evaluaciones que aparecen más de una vez. El flujo de modificación corta
    # ante la primera, así que conviene verlas todas juntas acá.
    duplicadas: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class _Uc:
    codigo: str
    nombre: str


def _leer_ucs(texto: str) -> list[_Uc]:
    filas = list(csv.DictReader(io.StringIO(texto.lstrip("﻿"))))
    if not filas:
        raise UcCheckError("El CSV de unidades curriculares está vacío.")
    columnas = {c.strip().lower() for c in filas[0].keys() if c}
    if "codigo" not in columnas:
        raise UcCheckError(
            "El CSV de unidades curriculares tiene que tener una columna 'codigo'."
        )
    # Los casos grandes usan "unidad_curricular,codigo" y caso_sm usa
    # "codigo,descripcion" (ver case_validation.FILE_SCHEMAS).
    col_nombre = "unidad_curricular" if "unidad_curricular" in columnas else "descripcion"
    if col_nombre not in columnas:
        raise UcCheckError(
            "El CSV de unidades curriculares tiene que tener una columna "
            "'unidad_curricular' o 'descripcion'."
        )

    def _campo(fila: dict, clave: str) -> str:
        for k, v in fila.items():
            if k and k.strip().lower() == clave:
                return (v or "").strip()
        return ""

    ucs = []
    for fila in filas:
        codigo = _campo(fila, "codigo")
        if not codigo:
            continue
        ucs.append(_Uc(codigo=codigo, nombre=_campo(fila, col_nombre) or codigo))
    if not ucs:
        raise UcCheckError("El CSV de unidades curriculares no tiene ninguna fila con código.")
    return ucs


def _parecidas(texto: str, por_nombre: dict[str, _Uc]) -> list[str]:
    cercanos = difflib.get_close_matches(nombre_canonico(texto), list(por_nombre), n=3, cutoff=0.75)
    return [f"{por_nombre[c].nombre} ({por_nombre[c].codigo})" for c in cercanos]


def _enumerar(dias: list[int]) -> str:
    if len(dias) == 1:
        return str(dias[0])
    return f"{', '.join(str(d) for d in dias[:-1])} y {dias[-1]}"


def _mensaje_duplicada(etiqueta: str, dias: list[int]) -> str:
    """Una evaluación repetida: en días distintos, o varias veces el mismo día.

    Las dos cosas son un problema (una UC va en un solo turno), pero hay que
    distinguirlas: "aparece en los días 1" para dos turnos del mismo día no se
    entiende."""
    distintos = sorted(set(dias))
    if len(distintos) > 1:
        return f"{etiqueta} aparece en los días {_enumerar(distintos)}"
    return f"{etiqueta} aparece {len(dias)} veces el día {distintos[0]}"


def check_calendar_ucs(calendario: str, unidades_curriculares: str) -> UcCheckResult:
    """Qué evaluaciones del calendario no están en la lista de UCs."""
    ucs = _leer_ucs(unidades_curriculares)
    por_codigo = {uc.codigo: uc for uc in ucs}
    por_nombre: dict[str, _Uc] = {}
    for uc in ucs:
        por_nombre.setdefault(nombre_canonico(uc.nombre), uc)

    faltantes: list[Faltante] = []
    usadas: set[str] = set()
    vistas: set[str] = set()
    # clave -> días en los que aparece, para detectar las repetidas.
    dias_por_clave: dict[str, list[int]] = {}
    etiqueta: dict[str, str] = {}

    try:
        if is_legacy_calendar(calendario):
            formato = "viejo"
            legacy = parse_legacy_calendar_csv(calendario)
            for entrada in legacy.entradas:
                clave = nombre_canonico(entrada.nombre)
                dia = entrada.columna + 1
                etiqueta.setdefault(clave, entrada.nombre)
                dias_por_clave.setdefault(clave, []).append(dia)
                if clave in vistas:
                    continue
                vistas.add(clave)
                uc = por_nombre.get(clave)
                if uc is None:
                    faltantes.append(
                        Faltante(
                            texto=entrada.nombre,
                            dia=dia,
                            parecidas=_parecidas(entrada.nombre, por_nombre),
                        )
                    )
                else:
                    usadas.add(uc.codigo)
        else:
            formato = "generado"
            for ev in scan_generado(calendario):
                etiqueta.setdefault(ev.codigo, ev.codigo)
                dias_por_clave.setdefault(ev.codigo, []).append(ev.dia)
                if ev.codigo in vistas:
                    continue
                vistas.add(ev.codigo)
                if ev.codigo in por_codigo:
                    usadas.add(ev.codigo)
                else:
                    faltantes.append(Faltante(texto=ev.codigo, dia=ev.dia, parecidas=[]))
    except CalendarParseError as exc:
        raise UcCheckError(str(exc)) from exc

    # En la planilla vieja una misma evaluación aparece una vez por cada carrera
    # que la cursa, y encima escrita distinto ("Intro. Invest. De Operaciones" /
    # "Intro. A la invest. De Operaciones"). Varias veces el mismo día es ese
    # caso normal, no una repetición: ahí sólo molesta que caiga en días
    # distintos. En el formato generado, en cambio, cada celda es un turno
    # concreto, así que dos veces el mismo día sí es una UC duplicada.
    mismo_dia_es_duplicado = formato == "generado"
    duplicadas = [
        _mensaje_duplicada(etiqueta[clave], dias)
        for clave, dias in dias_por_clave.items()
        if len(set(dias)) > 1 or (mismo_dia_es_duplicado and len(dias) > 1)
    ]

    return UcCheckResult(
        formato=formato,
        total=len(vistas),
        reconocidas=len(vistas) - len(faltantes),
        faltantes=faltantes,
        sin_evaluacion=[f"{uc.nombre} ({uc.codigo})" for uc in ucs if uc.codigo not in usadas],
        duplicadas=duplicadas,
    )
