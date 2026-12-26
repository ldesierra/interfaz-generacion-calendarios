/** Estructura esperada de cada CSV, para mostrarla en el `?` que acompaña a
 *  "Elegir archivo".
 *
 *  Es la contracara en el frontend de `backend/app/services/case_validation.py`
 *  (`FILE_SCHEMAS`): si allá cambian las columnas requeridas, hay que tocar
 *  esto también, porque es lo único que el usuario lee antes de subir el
 *  archivo. Las descripciones salen de los ejemplos de `public/ejemplos_csv`
 *  y de `docs/ARQUITECTURA_INTERFAZ.md` §4. */

export interface CsvColumn {
  name: string;
  /** Qué va en la columna, en una línea. */
  description: string;
}

export interface CsvSchema {
  columns: CsvColumn[];
  /** Aclaración que no entra en una columna (formatos alternativos, etc.). */
  note?: string;
}

const SCHEMAS = {
  dias: {
    columns: [{ name: "id", description: "número de día (1, 2, 3...)" }],
  },
  unidades_curriculares: {
    columns: [
      { name: "unidad_curricular", description: "nombre de la UC" },
      { name: "codigo", description: "código de la UC" },
    ],
    note: 'La columna del nombre puede llamarse "unidad_curricular" o "descripcion".',
  },
  turnos: {
    columns: [{ name: "id", description: "número de turno (1, 2, 3...)" }],
  },
  turnos_dias: {
    columns: [
      { name: "id_dia", description: "día, como en dias.csv" },
      { name: "id_turno", description: "turno, como en turnos.csv" },
    ],
    note: "Una fila por cada turno habilitado en cada día.",
  },
  semestres: {
    columns: [{ name: "id", description: "número de semestre (1, 2, 3...)" }],
  },
  carreras: {
    columns: [
      { name: "codigo", description: 'código corto de la carrera ("comp")' },
      { name: "nombre", description: 'nombre completo ("Ingeniería en Computación")' },
    ],
  },
  trayectoria_sugerida: {
    columns: [
      { name: "unidad_curricular", description: "código de la UC" },
      { name: "semestre", description: "número de semestre en que se cursa" },
      { name: "carrera", description: "código de la carrera" },
    ],
    note: "Una fila por cada (UC, semestre, carrera) de la trayectoria.",
  },
  preasignaciones: {
    columns: [
      { name: "unidad_curricular", description: "código de la UC" },
      { name: "dia", description: "día fijado, como en dias.csv" },
      { name: "turno", description: "turno fijado, como en turnos.csv" },
    ],
    note: "Puede venir sólo con la cabecera. Los días y turnos tienen que existir en el calendario elegido en el paso anterior.",
  },
  previas: {
    columns: [
      { name: "uc", description: "código de la UC" },
      { name: "uc_requerida", description: "código de la previa que exige" },
    ],
  },
  profesores: {
    columns: [
      { name: "uc_1", description: "código de una UC" },
      { name: "uc_2", description: "código de otra UC con el mismo docente" },
    ],
    note: "Una fila por cada par de UCs que comparte docente.",
  },
  capacidad: {
    columns: [
      { name: "id_dia", description: "día, como en dias.csv" },
      { name: "id_turno", description: "turno, como en turnos.csv" },
      { name: "capacidad", description: "cupo de estudiantes de ese día y turno" },
    ],
  },
  inscriptos: {
    columns: [
      { name: "uc", description: "código de la UC" },
      { name: "inscriptos", description: "cantidad de inscriptos" },
    ],
  },
  coincidencia: {
    columns: [
      { name: "uc_1", description: "código de una UC" },
      { name: "uc_2", description: "código de otra UC" },
      { name: "coincidencia", description: "estudiantes en común entre las dos" },
    ],
  },
  datos: {
    columns: [
      { name: "fac_cp", description: "factor capacidad: parte usable de los salones (0 a 1)" },
      { name: "alta_co", description: "límite alta coincidencia: estudiantes en común desde los que dos evaluaciones se separan 2 días" },
    ],
    note: "Exactamente una fila de datos.",
  },
  warm_start: {
    columns: [
      { name: "nombre_variable", description: 'nombre de la variable del modelo ("x_1030_2_1")' },
      { name: "valor", description: "valor que tomó en la solución previa" },
    ],
    note: 'Sin cabecera: una línea por variable. Usá "Descargar warm start" del resultado de una corrida anterior de este caso; el CSV del calendario no sirve.',
  },
  calendario: {
    columns: [
      { name: "Día/Turno", description: 'primera columna, con "Día 1", "Día 2"...' },
      { name: "Turno N", description: 'una columna por turno ("Turno 1", "Turno 2"...)' },
    ],
    note: 'Cada celda lleva las evaluaciones de ese día y turno con el código entre paréntesis: "Cálculo 1 (1030)". También se acepta la planilla vieja del docente, con una columna por día y sólo el nombre de la UC.',
  },
} satisfies Record<string, CsvSchema>;

export type CsvSchemaName = keyof typeof SCHEMAS;

// Se reexporta con el tipo ancho: indexando el objeto literal, `note` sólo
// existe en las entradas que lo traen y no se puede leer con una clave
// genérica.
export const CSV_SCHEMAS: Record<CsvSchemaName, CsvSchema> = SCHEMAS;
