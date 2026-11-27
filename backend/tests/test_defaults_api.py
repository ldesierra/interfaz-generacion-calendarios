"""Memoria de la app: los CSVs que el usuario guarda como default propio.

Lo que importa acá es que guardar uno nuevo *reemplace* al anterior (el default
viejo deja de usarse) y que no se pueda dejar guardado un CSV que después el
alta de un caso vaya a rechazar.
"""

import pytest
from fastapi.testclient import TestClient

from backend.app.core import config
from backend.app.main import app
from backend.app.services import defaults_store

client = TestClient(app)

_UCS_V1 = b"unidad_curricular,codigo\nGeometria y Algebra lineal 1,1030\n"
_UCS_V2 = b"unidad_curricular,codigo\nFisica 3,1153\nTeoria de Lenguajes,1325\n"


@pytest.fixture(autouse=True)
def isolated_defaults(tmp_path, monkeypatch):
    defaults_dir = tmp_path / "defaults"
    monkeypatch.setattr(config, "DEFAULTS_DIR", defaults_dir)
    monkeypatch.setattr(defaults_store, "DEFAULTS_DIR", defaults_dir)
    return defaults_dir


def _put(nombre, contenido, filename="subido.csv"):
    return client.put(
        f"/api/defaults/{nombre}",
        files={"file": (filename, contenido, "text/csv")},
    )


def test_sin_defaults_la_lista_viene_vacia():
    response = client.get("/api/defaults")
    assert response.status_code == 200
    body = response.json()
    assert body["guardados"] == []
    assert "unidades_curriculares" in body["recordables"]


def test_guardar_y_recuperar_el_default():
    assert _put("unidades_curriculares", _UCS_V1, "mis_ucs.csv").status_code == 200

    response = client.get("/api/defaults/unidades_curriculares")
    assert response.status_code == 200
    assert response.content == _UCS_V1

    guardados = client.get("/api/defaults").json()["guardados"]
    assert [g["nombre"] for g in guardados] == ["unidades_curriculares"]
    # El nombre original se guarda para que el usuario reconozca qué subió.
    assert guardados[0]["origen"] == "mis_ucs.csv"


def test_guardar_otro_reemplaza_al_anterior():
    """El default viejo tiene que dejar de usarse, no acumularse."""
    _put("unidades_curriculares", _UCS_V1, "viejo.csv")
    _put("unidades_curriculares", _UCS_V2, "nuevo.csv")

    assert client.get("/api/defaults/unidades_curriculares").content == _UCS_V2
    guardados = client.get("/api/defaults").json()["guardados"]
    assert len(guardados) == 1
    assert guardados[0]["origen"] == "nuevo.csv"


def test_un_csv_invalido_no_queda_guardado():
    """Si se guardara, quedaría precargado y rompería todos los casos siguientes."""
    roto = b"columna_que_no_va,otra\n1,2\n"
    response = _put("unidades_curriculares", roto)

    assert response.status_code == 422
    assert response.json()["error"] == "schema_validation_failed"
    assert client.get("/api/defaults/unidades_curriculares").status_code == 404


def test_olvidar_vuelve_al_de_fabrica():
    _put("turnos", b"id\n1\n2\n")
    assert client.get("/api/defaults/turnos").status_code == 200

    assert client.delete("/api/defaults/turnos").status_code == 204
    assert client.get("/api/defaults/turnos").status_code == 404
    assert client.get("/api/defaults").json()["guardados"] == []


def test_olvidar_lo_que_no_estaba_guardado_es_404():
    assert client.delete("/api/defaults/turnos").status_code == 404


@pytest.mark.parametrize("metodo", ["get", "put", "delete"])
def test_los_csv_propios_del_caso_no_se_recuerdan(metodo):
    """`dias`, `capacidad`, `turnos_dias` y `datos` los arma la interfaz en cada
    caso a partir del calendario elegido, así que recordarlos no tendría sentido."""
    url = "/api/defaults/capacidad"
    if metodo == "put":
        response = _put("capacidad", b"id_dia,id_turno,capacidad\n1,1,100\n")
    else:
        response = getattr(client, metodo)(url)
    assert response.status_code == 404


def test_los_diez_recordables_son_los_de_los_pasos_1_y_2():
    recordables = client.get("/api/defaults").json()["recordables"]
    assert set(recordables) == {
        "unidades_curriculares",
        "turnos",
        "semestres",
        "carreras",
        "trayectoria_sugerida",
        "previas",
        "inscriptos",
        "coincidencia",
        "preasignaciones",
        "profesores",
    }


def test_el_contenido_sobrevive_sin_el_sidecar(isolated_defaults):
    """El JSON de procedencia es informativo: si se pierde, el CSV sigue sirviendo."""
    _put("semestres", b"id\n1\n")
    (isolated_defaults / "semestres.json").unlink()

    assert client.get("/api/defaults/semestres").content == b"id\n1\n"
    guardados = client.get("/api/defaults").json()["guardados"]
    assert guardados[0]["origen"] == "semestres.csv"
