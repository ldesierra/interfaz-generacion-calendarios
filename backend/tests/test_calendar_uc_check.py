"""Validación suelta de un calendario contra una lista de UCs.

El punto de esta pantalla es contestar *todo* de una, así que lo que más
importa es que una evaluación repetida no corte la lectura: el flujo de
modificación sí corta, y por eso el usuario sólo ve el primer problema.
"""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services.calendar_uc_check import UcCheckError, check_calendar_ucs

client = TestClient(app)
RAIZ = Path(__file__).resolve().parents[2]

_UCS = (
    "unidad_curricular,codigo\n"
    "Geometria y Algebra lineal 1,1030\n"
    "Calculo Dif. Integral en una variable,1061\n"
    "Fisica 3,1153\n"
    "Teoria de Lenguajes,1325\n"
)

_GENERADO = (
    "Día/Turno,Turno 1,Turno 2\n"
    "Día 1,Geometria y Algebra lineal 1 (1030),Fisica 3 (1153)\n"
    "Día 2,Teoria de Lenguajes (1325),\n"
)

_PLANILLA = (
    "Carrera,Semestre,Día 1,Día 2,Día 3\n"
    "Ingenieria,1,GAL 1 / CDIV,Fisica 3,\n"
    "Ingenieria,3,,Teoria de Lenguaje,Quimica Organica\n"
)


def test_formato_generado_todo_reconocido():
    r = check_calendar_ucs(_GENERADO, _UCS)
    assert r.formato == "generado"
    assert (r.total, r.reconocidas) == (3, 3)
    assert r.faltantes == []
    assert r.duplicadas == []
    # 1061 está en la lista pero no en el calendario.
    assert r.sin_evaluacion == ["Calculo Dif. Integral en una variable (1061)"]


def test_formato_generado_con_codigo_desconocido():
    calendario = _GENERADO + "Día 3,Materia Fantasma (9999),\n"
    r = check_calendar_ucs(calendario, _UCS)
    assert [(f.texto, f.dia) for f in r.faltantes] == [("9999", 3)]


def test_la_planilla_vieja_se_resuelve_por_nombre_y_alias():
    """GAL 1 y CDIV son abreviaturas de la planilla, no nombres del catálogo."""
    r = check_calendar_ucs(_PLANILLA, _UCS)
    assert r.formato == "viejo"
    textos = [f.texto for f in r.faltantes]
    assert "GAL 1" not in textos and "CDIV" not in textos
    assert sorted(textos) == ["Quimica Organica", "Teoria de Lenguaje"]


def test_un_nombre_mal_escrito_trae_la_sugerencia():
    r = check_calendar_ucs(_PLANILLA, _UCS)
    typo = next(f for f in r.faltantes if f.texto == "Teoria de Lenguaje")
    assert typo.parecidas == ["Teoria de Lenguajes (1325)"]
    # Una UC que de verdad no existe no inventa sugerencias.
    inexistente = next(f for f in r.faltantes if f.texto == "Quimica Organica")
    assert inexistente.parecidas == []


def test_una_uc_repetida_no_corta_la_lectura():
    """`parse_calendar_csv` corta ante la primera repetida; acá hay que seguir
    para poder informar las repetidas *y* las que faltan en la misma pasada."""
    calendario = (
        "Día/Turno,Turno 1,Turno 2\n"
        "Día 1,Fisica 3 (1153),Materia Fantasma (9999)\n"
        "Día 2,Fisica 3 (1153),Otra Fantasma (8888)\n"
    )
    r = check_calendar_ucs(calendario, _UCS)
    assert r.duplicadas == ["1153 aparece en los días 1 y 2"]
    assert sorted(f.texto for f in r.faltantes) == ["8888", "9999"]


def test_la_planilla_real_con_repetidas_informa_todo_junto():
    """`ema_schedule_1s1p.csv` es la que el flujo de modificación rechaza con un
    solo mensaje; acá tienen que salir las repetidas y las faltantes juntas."""
    calendario = (RAIZ / "ema_schedule_1s1p.csv").read_text(encoding="utf-8-sig")
    ucs = (RAIZ / "casos/caso_1s1p/unidades_curriculares.csv").read_text(encoding="utf-8-sig")
    r = check_calendar_ucs(calendario, ucs)
    assert len(r.duplicadas) == 3
    assert len(r.faltantes) == 17


def test_la_planilla_revisada_esta_limpia():
    calendario = (RAIZ / "ema_schedule_1s1p_revisado.csv").read_text(encoding="utf-8-sig")
    ucs = (RAIZ / "casos/caso_1s1p/unidades_curriculares.csv").read_text(encoding="utf-8-sig")
    r = check_calendar_ucs(calendario, ucs)
    assert (r.faltantes, r.duplicadas) == ([], [])
    assert r.reconocidas == r.total == 65


def test_acepta_el_catalogo_con_columna_descripcion():
    """caso_sm usa `codigo,descripcion` en vez de `unidad_curricular,codigo`."""
    ucs = "codigo,descripcion\n1030,Geometria y Algebra lineal 1\n"
    calendario = "Día/Turno,Turno 1\nDía 1,Geometria y Algebra lineal 1 (1030)\n"
    assert check_calendar_ucs(calendario, ucs).reconocidas == 1


@pytest.mark.parametrize(
    "ucs, mensaje",
    [
        ("", "vacío"),
        ("nombre,otra\nX,1\n", "'codigo'"),
        ("codigo,otra\n1030,X\n", "'unidad_curricular' o 'descripcion'"),
    ],
)
def test_catalogo_invalido_explica_que_falta(ucs, mensaje):
    with pytest.raises(UcCheckError) as exc:
        check_calendar_ucs(_GENERADO, ucs)
    assert mensaje in str(exc.value)


# --- endpoint ---


def _post(calendario: str, ucs: str):
    return client.post(
        "/api/validate-calendar-ucs",
        files={
            "calendario": ("calendario.csv", calendario.encode("utf-8"), "text/csv"),
            "unidades_curriculares": ("ucs.csv", ucs.encode("utf-8"), "text/csv"),
        },
    )


def test_endpoint_devuelve_el_detalle():
    response = _post(_PLANILLA, _UCS)
    assert response.status_code == 200
    body = response.json()
    assert body["formato"] == "viejo"
    assert body["reconocidas"] == 3
    assert sorted(f["texto"] for f in body["faltantes"]) == [
        "Quimica Organica",
        "Teoria de Lenguaje",
    ]


def test_endpoint_rechaza_un_catalogo_sin_codigo():
    response = _post(_GENERADO, "nombre\nX\n")
    assert response.status_code == 422
    assert "codigo" in response.json()["detail"]


def test_endpoint_no_crea_ningun_caso():
    """La pantalla valida y nada más: no tiene que dejar un caso dando vueltas."""
    antes = client.get("/api/defaults").status_code
    assert _post(_GENERADO, _UCS).status_code == 200
    # No hay endpoint de listado de casos; lo que se comprueba es que la
    # validación no necesita ninguno: el POST no recibe ni devuelve case_id.
    assert "case_id" not in _post(_GENERADO, _UCS).json()
    assert antes == 200


def test_el_endpoint_devuelve_todos_los_campos_del_servicio():
    """Contrato con la pantalla: si un campo del resultado no sale en el JSON,
    el front lee `undefined` y se cae. Pasó con `duplicadas`."""
    import dataclasses

    from backend.app.services.calendar_uc_check import UcCheckResult

    esperados = {f.name for f in dataclasses.fields(UcCheckResult)}
    body = _post(_GENERADO, _UCS).json()
    assert esperados <= set(body), f"faltan en la respuesta: {esperados - set(body)}"


def test_el_endpoint_informa_las_repetidas():
    calendario = (
        "Día/Turno,Turno 1\n"
        "Día 1,Fisica 3 (1153)\n"
        "Día 2,Fisica 3 (1153)\n"
    )
    body = _post(calendario, _UCS).json()
    assert body["duplicadas"] == ["1153 aparece en los días 1 y 2"]


def test_distingue_repetida_en_dos_dias_de_repetida_el_mismo_dia():
    """"aparece en los días 1" para dos turnos del mismo día no se entiende."""
    dos_dias = "Día/Turno,Turno 1\nDía 1,Fisica 3 (1153)\nDía 2,Fisica 3 (1153)\n"
    mismo_dia = "Día/Turno,Turno 1,Turno 2\nDía 1,Fisica 3 (1153),Fisica 3 (1153)\n"
    assert check_calendar_ucs(dos_dias, _UCS).duplicadas == ["1153 aparece en los días 1 y 2"]
    assert check_calendar_ucs(mismo_dia, _UCS).duplicadas == ["1153 aparece 2 veces el día 1"]


def test_la_planilla_vieja_repite_la_misma_evaluacion_por_carrera():
    """Cada carrera que cursa la UC la lista, y a veces con otro nombre. Eso es
    una sola evaluación, no una repetición: marcarla sería un falso positivo."""
    planilla = (
        "Carrera,Semestre,Día 1,Día 2\n"
        "Electrica,Septimo,Intro. Invest. De Operaciones,\n"
        "Computacion,Quinto,Intro. A la investigación de Operaciones,\n"
        "Civil,Quinto,Intro. A la invest. De Operaciones,\n"
    )
    ucs = "unidad_curricular,codigo\nIntro. Invest. De Operaciones,1521\n"
    r = check_calendar_ucs(planilla, ucs)
    assert r.duplicadas == []
    assert r.reconocidas == 1


def test_la_planilla_vieja_si_marca_la_misma_evaluacion_en_dos_dias():
    planilla = (
        "Carrera,Semestre,Día 1,Día 2\n"
        "Electrica,Septimo,Intro. Invest. De Operaciones,\n"
        "Computacion,Quinto,,Intro. A la invest. De Operaciones\n"
    )
    ucs = "unidad_curricular,codigo\nIntro. Invest. De Operaciones,1521\n"
    assert check_calendar_ucs(planilla, ucs).duplicadas == [
        "Intro. Invest. De Operaciones aparece en los días 1 y 2"
    ]
