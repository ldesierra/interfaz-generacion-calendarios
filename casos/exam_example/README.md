# exam_example

Caso de prueba a escala de un **período de exámenes** (febrero-marzo): 230 UCs
sobre 23 días, contra las 65 UCs sobre 10 días de `caso_1s1p`.

Existe para poder probar la aplicación con el tamaño real de la planilla que
manda el cliente, que ronda las 230-270 evaluaciones. Los casos `caso_*` son
períodos de un semestre y se quedan cortos.

Lo rehace `construir_caso_examenes.py`, en la raíz del repo.

## Qué trae

Además de los 14 CSV del caso está **`calendario_febrero.csv`**: la planilla
real del cliente (26/ene a 22/feb), convertida al formato que acepta el flujo
de modificación. Sirve para probar ese flujo de punta a punta; también es
entrada de `construir_caso_examenes.py` (ver abajo).

## De dónde sale cada archivo

Todos los datos son reales, de `data/`. No hay nada inventado: lo que cambia
respecto de `caso_1s1p` es **qué** UCs entran y el tamaño de la grilla.

| archivo | origen |
|---|---|
| `unidades_curriculares.csv` | selección de 230 (ver abajo), nombres de `data/unidades_curriculares.csv` |
| `inscriptos.csv` | `data/inscriptos_sem1.csv` + `sem2`, el **máximo** por UC |
| `coincidencia.csv` | `data/coincidencia_sem1.csv` + `sem2`, el **máximo** por par |
| `previas.csv`, `trayectoria_sugerida.csv`, `profesores.csv`, `carreras.csv`, `semestres.csv`, `datos.csv`, `turnos.csv` | copiados tal cual de `caso_1s1p`, que ya son el dato fuente completo |
| `dias.csv`, `turnos_dias.csv`, `capacidad.csv` | grilla nueva: 23 días × 3 turnos, 2400 por turno |
| `preasignaciones.csv` | vacío — el caso es para generar de cero |

### Cómo se eligieron las 230

La unión de tres conjuntos, que da 231 y queda en 230 tras descartar nombres
repetidos:

1. **168** UCs que nombra `calendario_febrero.csv`. Son el motivo del caso: la
   planilla vieja trae sólo el nombre y `_resolve_legacy` resuelve por nombre
   contra el catálogo, así que sin ellas el calendario del cliente no se puede
   cargar.
2. **60** más con trayectoria sugerida (semestre + carrera). Son las que generan
   la restricción de "mismo semestre y carrera no pueden caer el mismo día";
   en total el caso tiene 141 UCs con semestre asignado.
3. **3** propias de `caso_1s1p` que no aparecían por las otras dos vías, para
   que este caso sea un superconjunto del que ya se venía usando.

Si dos códigos comparten nombre (dos planes de la misma UC) se deja uno solo —
si no, uno de los dos quedaría tapado en silencio al resolver por nombre. Se
prefiere el que ya usaba `caso_1s1p`; si ninguno, el de más inscriptos.

### Por qué se combinan los dos semestres

`caso_1s1p` usa sólo el semestre 1. En un período de exámenes rinden las UCs
del año entero, y los dos semestres son casi disjuntos (387 pares en común de
11.638). Con uno solo, 62 de las 146 UCs con trayectoria quedarían sin ninguna
restricción, o sea triviales de ubicar: el caso no probaría nada.

Se toma el **máximo** y no la suma, para no inventar superposiciones que nadie
observó: cada valor es una coincidencia real medida en algún semestre.

## Dimensiones

```
230 UCs          28.014 inscriptos        UC más grande: 1854
23 días × 3 turnos = 69 turnos            capacidad 2400/turno
tope de 6 UCs por turno → 414 lugares para 230 UCs
```

La capacidad es la misma que `caso_1s1p` a propósito: con `fac_cp = 0.8` la UC
más grande (1854) todavía entra en un turno (1920 útiles).

## Dos cosas que conviene saber antes de usarlo

**`load_calendar_data` tarda unos 6 minutos** (medido: 359 s) con este caso,
antes de que el solver arranque, y se paga de nuevo en cada llamada —
`feasibility.fixed_conflict_report` vuelve a cargar, así que una validación
completa son ~11 minutos. `get_dist_sem` recorre `SUG` (una lista) por cada par
de UCs, así que el costo crece con |C|²·|SUG|²: son ~11 s con las 65 UCs de
`caso_1s1p`. No es un problema del caso sino del loader.

## Tamaño del modelo que sale (medido)

```
230 UCs, 69 slots
PARES_UC            5.930  (de 26.335 posibles; el filtro saca el 77 %)
previas dentro de C   135
profesores               31
grupos mismo semestre    76   el mayor con 10 UCs -> necesita 10 días de 23
pares con separación dura (co >= alta_co)   160
```

Los chequeos previos dan limpio: no hay conflictos entre UCs fijas y ninguna
UC se queda sin ningún día/turno posible.

**De la planilla de febrero resuelven 168 de 271 nombres.** Los 103 que faltan
no están en ningún catálogo nuestro (ni en las 943 de `data/`): son
abreviaturas y variantes de redacción del cliente — `CDIV`, `CDIVV`,
`Intr a la investigación de operaciones`, `Patologia de estructuras.`,
`Costos (civil)`. Para cerrar esa brecha hace falta el
`unidades_curriculares.csv` del cliente o más entradas en `_ALIAS_PLANILLA`.
