"""Arma `casos/exam_example`: el caso 1s1p llevado a la escala de un calendario
de examenes (febrero-marzo), usando solo datos reales de `data/`.

Que cambia respecto de 1s1p:
  * `unidades_curriculares.csv` pasa de 65 a ~230 UCs: la union de las que
    nombra la planilla real de febrero (`calendario_febrero.csv`), las que
    tienen trayectoria (semestre+carrera) y las 65 de 1s1p. 1s1p es un periodo
    de semestres impares; uno de examenes toma las UCs del ano entero.
  * `inscriptos.csv` y `coincidencia.csv` combinan los dos semestres (max por
    UC / por par). En un periodo de examenes rinden las UCs del ano entero, y
    los dos semestres son casi disjuntos: con uno solo, 62 de las 146 UCs
    quedarian sin ninguna restriccion.
  * la grilla pasa a 23 dias x 3 turnos, como el calendario real de febrero.
  * `preasignaciones.csv` queda vacio: el caso es para generar de cero.
Lo demas (previas, trayectoria, profesores, carreras, semestres, datos) se
copia tal cual, que ya es el dato fuente completo.
"""
import csv, shutil, sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from backend.app.services.calendar_parser import nombre_canonico, parse_legacy_calendar_csv

RAIZ = Path(__file__).resolve().parent
BASE, DATA = RAIZ / "casos/caso_1s1p", RAIZ / "data"
OUT = RAIZ / "casos/exam_example"
# La planilla real del cliente, ya convertida al formato que acepta la app.
PLANILLA = OUT / "calendario_febrero.csv"
OBJETIVO, DIAS, TURNOS = 230, 23, 3

def filas(p):
    with open(p, encoding="utf-8-sig") as fh:
        return list(csv.DictReader(fh))

def escribir(nombre, campos, datos):
    with open(OUT / nombre, "w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=campos)
        w.writeheader(); w.writerows(datos)

# ---- fuentes ----
nombres = {r["codigo"].strip(): r["descripcion"].strip()
           for r in filas(DATA / "unidades_curriculares.csv")}
# El nombre del caso 1s1p gana: esta en mayuscula/minuscula prolija y es el que
# usan los alias de la planilla vieja.
for r in filas(BASE / "unidades_curriculares.csv"):
    nombres[r["codigo"].strip()] = r["unidad_curricular"].strip()

ins = {}
for fuente in ("inscriptos_sem1.csv", "inscriptos_sem2.csv"):
    for r in filas(DATA / fuente):
        c, v = r["uc"].strip(), float(r["inscriptos"])
        ins[c] = max(ins.get(c, 0), v)
for r in filas(BASE / "inscriptos.csv"):
    c, v = r["uc"].strip(), float(r["inscriptos"])
    ins[c] = max(ins.get(c, 0), v)

co = {}
for fuente in ("coincidencia_sem1.csv", "coincidencia_sem2.csv"):
    for r in filas(DATA / fuente):
        par = frozenset((r["uc_1"].strip(), r["uc_2"].strip()))
        if len(par) == 2:
            co[par] = max(co.get(par, 0), float(r["coincidencia"]))

tray = filas(BASE / "trayectoria_sugerida.csv")
con_trayectoria = {r["unidad_curricular"].strip() for r in tray}
del_caso = {r["codigo"].strip() for r in filas(BASE / "unidades_curriculares.csv")}

# ---- seleccion ----
def elegible(c):
    return c in nombres and ins.get(c, 0) > 0

# Las UCs que nombra la planilla real de febrero. Son el motivo del caso: sin
# ellas el calendario del cliente no se puede cargar en el flujo de
# modificacion, porque `_resolve_legacy` resuelve por nombre contra el catalogo.
por_nombre_maestro = {}
for c, n in nombres.items():
    por_nombre_maestro.setdefault(nombre_canonico(n), c)
planilla = PLANILLA.read_text(encoding="utf-8-sig")
de_planilla = {
    por_nombre_maestro[nombre_canonico(e.nombre)]
    for e in parse_legacy_calendar_csv(planilla).entradas
    if nombre_canonico(e.nombre) in por_nombre_maestro
}

elegidas = {c for c in (de_planilla | con_trayectoria | del_caso) if elegible(c)}
print(f"semilla: {len(de_planilla)} de la planilla de febrero + "
      f"{len(con_trayectoria & set(nombres) - de_planilla)} de trayectoria + "
      f"{len(del_caso - con_trayectoria - de_planilla)} de 1s1p = {len(elegidas)}")

# Completar con las UCs mas ligadas por coincidencia a lo ya elegido.
vecinos = defaultdict(float)
for par, v in co.items():
    a, b = tuple(par)
    if v <= 0: continue
    if a in elegidas and b not in elegidas and elegible(b): vecinos[b] += v
    if b in elegidas and a not in elegidas and elegible(a): vecinos[a] += v
ranking = sorted(vecinos.items(), key=lambda kv: (-kv[1], kv[0]))

# Dos codigos con el mismo nombre (dos planes de la misma UC) rompen el flujo de
# modificacion: la planilla vieja trae solo el nombre y `_resolve_legacy` resuelve
# por nombre, asi que uno de los dos quedaria tapado en silencio. Se deja el que
# ya usaba 1s1p; si ninguno, el de mas inscriptos.
def preferida(a, b):
    for c in (a, b):
        if c in del_caso: return c
    return a if (ins[a], a) >= (ins[b], b) else b

def agregar(c, conjunto, por_nombre):
    k = nombre_canonico(nombres[c])
    if k not in por_nombre:
        por_nombre[k] = c; conjunto.add(c); return True
    gana = preferida(por_nombre[k], c)
    if gana != por_nombre[k]:
        conjunto.discard(por_nombre[k]); por_nombre[k] = gana; conjunto.add(gana)
    return False

por_nombre, finales = {}, set()
for c in sorted(elegidas, key=lambda x: (x not in del_caso, x)):
    agregar(c, finales, por_nombre)
descartadas = len(elegidas) - len(finales)
for c, _ in ranking:
    if len(finales) >= OBJETIVO: break
    if c not in finales: agregar(c, finales, por_nombre)
elegidas = finales
print(f"descartadas {descartadas} por nombre repetido; completadas hasta {len(elegidas)} UCs")

sel = sorted(elegidas, key=lambda c: (c.isdigit() and int(c) or 0, c))

# ---- escribir ----
# Se borran sólo los CSV del caso: el README.md y la planilla de febrero (que
# es entrada de este mismo script) no tienen por qué irse puestas.
OUT.mkdir(parents=True, exist_ok=True)
DEL_CASO = ("capacidad", "carreras", "coincidencia", "datos", "dias", "inscriptos",
            "preasignaciones", "previas", "profesores", "semestres",
            "trayectoria_sugerida", "turnos", "turnos_dias", "unidades_curriculares")
for nombre_csv in DEL_CASO:
    (OUT / f"{nombre_csv}.csv").unlink(missing_ok=True)
for f in ("previas.csv", "trayectoria_sugerida.csv", "profesores.csv",
          "carreras.csv", "semestres.csv", "datos.csv", "turnos.csv"):
    shutil.copy(BASE / f, OUT / f)

escribir("unidades_curriculares.csv", ["unidad_curricular", "codigo"],
         [{"unidad_curricular": nombres[c], "codigo": c} for c in sel])
escribir("inscriptos.csv", ["uc", "inscriptos"],
         [{"uc": c, "inscriptos": f"{ins[c]:g}"} for c in sorted(ins)])
escribir("coincidencia.csv", ["uc_1", "uc_2", "coincidencia"],
         [{"uc_1": a, "uc_2": b, "coincidencia": f"{v:g}"}
          for (a, b), v in sorted(((tuple(sorted(p)), v) for p, v in co.items() if v > 0))])
escribir("dias.csv", ["id"], [{"id": d} for d in range(1, DIAS + 1)])
escribir("turnos_dias.csv", ["id_dia", "id_turno"],
         [{"id_dia": d, "id_turno": t} for d in range(1, DIAS + 1) for t in range(1, TURNOS + 1)])
escribir("preasignaciones.csv", ["unidad_curricular", "dia", "turno"], [])

carga = sum(ins[c] for c in sel)
mayor = max(ins[c] for c in sel)
# La UC mas grande tiene que entrar en un turno; se redondea para arriba.
cap = 2400  # igual que 1s1p: deja bajar fac_cp hasta 0.8 y que la UC mas grande (1854) siga entrando
escribir("capacidad.csv", ["id_dia", "id_turno", "capacidad"],
         [{"id_dia": d, "id_turno": t, "capacidad": cap}
          for d in range(1, DIAS + 1) for t in range(1, TURNOS + 1)])

print(f"\nUCs: {len(sel)}   inscriptos totales: {carga:.0f}   UC mas grande: {mayor:.0f}")
print(f"grilla: {DIAS} dias x {TURNOS} turnos = {DIAS*TURNOS} turnos, capacidad {cap}/turno")
print(f"tope de 6 UCs por turno -> {DIAS*TURNOS*6} lugares para {len(sel)} UCs")
