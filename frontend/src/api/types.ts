// Contratos de la API — ver docs/ARQUITECTURA_INTERFAZ.md §3.

// Mismo orden que REQUIRED_FILES en backend/app/services/case_validation.py.
export const REQUIRED_FILES = [
  "dias",
  "unidades_curriculares",
  "turnos",
  "turnos_dias",
  "semestres",
  "carreras",
  "trayectoria_sugerida",
  "preasignaciones",
  "previas",
  "profesores",
  "capacidad",
  "inscriptos",
  "coincidencia",
  "datos",
] as const;

export type RequiredFileName = (typeof REQUIRED_FILES)[number];

export interface CaseCreated {
  case_id: string;
  created_at: string;
  files_received: string[];
}

export interface ValidationIssue {
  file: string;
  issue: string;
}

export interface SchemaValidationError {
  error: "schema_validation_failed";
  details: ValidationIssue[];
}

export const SOLVERS = ["GUROBI_CMD", "HiGHS", "PULP_CBC_CMD"] as const;
export type Solver = (typeof SOLVERS)[number];

// Valores del enum Weight en constants.py — alpha/beta se eligen de este set.
export const WEIGHT_OPTIONS = [0, 0.25, 0.5, 0.75, 1] as const;
export type Weight = (typeof WEIGHT_OPTIONS)[number];

// Valores del enum TimeLimit en constants.py (minutos).
export const TIME_LIMIT_OPTIONS = [15, 30, 60, 120, 180, 240] as const;
export type TimeLimitMinutes = (typeof TIME_LIMIT_OPTIONS)[number];

export interface SolveParams {
  alpha: Weight;
  beta: Weight;
  solver: Solver;
  time_limit_minutes: TimeLimitMinutes;
  nombre_corrida: string;
  warm_start: boolean;
}

export interface SolveAccepted {
  job_id: string;
  case_id: string;
  status: JobStatusName;
}

export type JobStatusName =
  | "pending"
  | "running"
  | "optimal"
  | "infeasible"
  | "timeout"
  | "error";

export interface JobStatusResponse {
  job_id: string;
  case_id: string;
  status: JobStatusName;
  started_at: string | null;
  elapsed_seconds: number | null;
  error_message: string | null;
}

export interface ScheduleGrid {
  dias: number[];
  turnos: number[];
  // {"<dia>": {"<turno>": ["UC 1 (código)", ...]}}
  grilla: Record<string, Record<string, string[]>>;
}

export interface JobResultResponse {
  status: JobStatusName;
  objective_value: number | null;
  execution_time_seconds: number | null;
  schedule: ScheduleGrid | null;
  // true si `schedule` fue probado óptimo; false si viene de un "timeout"
  // con solución factible; null si no hay `schedule`.
  proven_optimal: boolean | null;
  // Mensaje accionable para status === "timeout" (con o sin `schedule`).
  message: string | null;
  error_message: string | null;
  // Sólo para "infeasible": por qué (una frase por problema). Puede faltar o venir vacío.
  infeasibility_reasons?: string[] | null;
}

// --- Tarea 2: edición incremental (alta/modificación de una UC) ---

export interface Trayectoria {
  carrera: string;
  semestre: number;
}

export interface CoincidenciaItem {
  uc: string;
  coincidencia: number;
}

export interface UcSummary {
  codigo: string;
  nombre: string;
}

export interface Catalog {
  ucs: UcSummary[];
  carreras: { codigo: string; nombre: string }[];
  semestres: number[];
  // Días del caso con al menos un turno habilitado.
  dias: number[];
}

export interface UcDetail extends UcSummary {
  inscriptos: number;
  trayectoria: Trayectoria[];
  previas: string[];
  profesores: string[];
  coincidencias: CoincidenciaItem[];
}

// Estado final completo de la UC (no un diff) — ver backend/app/schemas/change.py.
export interface UcChange {
  tipo: "alta" | "modificacion";
  codigo: string;
  nombre: string | null;
  inscriptos: number;
  trayectoria: Trayectoria[];
  previas: string[];
  profesores: string[];
  coincidencias: CoincidenciaItem[];
  // Días a los que se restringe la UC. Vacío o ausente = el modelo la ubica
  // donde quiera; con días, elige turno dentro de esos días.
  dias?: number[];
}

export interface ChangeIssue {
  // posición del cambio dentro de la lista enviada
  index: number;
  field: string;
  issue: string;
}

// --- Defaults recordados: los CSVs que la app guarda entre casos ---

// Mismo orden que RECORDADOS en backend/app/services/defaults_store.py.
export const REMEMBERED_FILES = [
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
] as const;

export type RememberedFileName = (typeof REMEMBERED_FILES)[number];

export interface DefaultItem {
  nombre: RememberedFileName;
  // Nombre del archivo tal como lo subió el usuario.
  origen: string;
  guardado_en: string;
  bytes: number;
}

export interface DefaultsList {
  guardados: DefaultItem[];
  recordables: RememberedFileName[];
}

// --- Validación de UCs de un calendario (no necesita un caso) ---

export interface UcFaltante {
  // La evaluación tal como está escrita en el calendario.
  texto: string;
  dia: number | null;
  // UCs del catálogo con nombre parecido, para sugerir la corrección.
  parecidas: string[];
}

export interface UcCheckResult {
  formato: FormatoCalendarioName;
  total: number;
  reconocidas: number;
  faltantes: UcFaltante[];
  sin_evaluacion: string[];
  duplicadas: string[];
}

export type FormatoCalendarioName = "generado" | "viejo";
