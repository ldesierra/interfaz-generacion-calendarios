import {
  REQUIRED_FILES,
  type CaseCreated,
  type Catalog,
  type DefaultItem,
  type DefaultsList,
  type ChangeIssue,
  type CoincidenciaItem,
  type JobResultResponse,
  type JobStatusResponse,
  type RememberedFileName,
  type RequiredFileName,
  type SchemaValidationError,
  type UcCheckResult,
  type SolveAccepted,
  type SolveParams,
  type Trayectoria,
  type UcChange,
  type UcDetail,
} from "./types";
import type { FormatoCalendario } from "../lib/calendario";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export class SchemaValidationApiError extends ApiError {
  details: SchemaValidationError["details"];

  constructor(details: SchemaValidationError["details"]) {
    super("El caso tiene errores de esquema.", 422);
    this.name = "SchemaValidationApiError";
    this.details = details;
  }
}

export class ChangeValidationApiError extends ApiError {
  details: ChangeIssue[];

  constructor(details: ChangeIssue[]) {
    super("El cambio tiene errores.", 422);
    this.name = "ChangeValidationApiError";
    this.details = details;
  }
}

async function parseJsonError(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body?.detail === "string") {
      return body.detail;
    }
    return JSON.stringify(body);
  } catch {
    return response.statusText;
  }
}

export async function createCase(files: Record<RequiredFileName, File>): Promise<CaseCreated> {
  const formData = new FormData();
  for (const name of REQUIRED_FILES) {
    formData.append(name, files[name]);
  }

  const response = await fetch("/api/cases", { method: "POST", body: formData });

  if (response.status === 201) {
    return response.json();
  }
  if (response.status === 422) {
    const body: SchemaValidationError = await response.json();
    throw new SchemaValidationApiError(body.details);
  }
  throw new ApiError(await parseJsonError(response), response.status);
}

export async function uploadWarmStart(caseId: string, file: File): Promise<void> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`/api/cases/${caseId}/warm-start`, {
    method: "POST",
    body: formData,
  });

  if (response.status !== 204) {
    throw new ApiError(await parseJsonError(response), response.status);
  }
}

export async function solveCase(caseId: string, params: SolveParams): Promise<SolveAccepted> {
  const response = await fetch(`/api/cases/${caseId}/solve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  if (response.status === 202) {
    return response.json();
  }
  throw new ApiError(await parseJsonError(response), response.status);
}

export async function getJobStatus(jobId: string): Promise<JobStatusResponse> {
  const response = await fetch(`/api/jobs/${jobId}`);
  if (!response.ok) {
    throw new ApiError(await parseJsonError(response), response.status);
  }
  return response.json();
}

export async function getJobResult(jobId: string): Promise<JobResultResponse> {
  const response = await fetch(`/api/jobs/${jobId}/result`);
  if (!response.ok) {
    throw new ApiError(await parseJsonError(response), response.status);
  }
  return response.json();
}

export function jobDownloadUrl(jobId: string): string {
  return `/api/jobs/${jobId}/download`;
}

export function jobWarmStartDownloadUrl(jobId: string): string {
  return `/api/jobs/${jobId}/warm-start-download`;
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new ApiError(await parseJsonError(response), response.status);
  }
  return response.json();
}

export function getCatalog(caseId: string): Promise<Catalog> {
  return getJson(`/api/cases/${caseId}/catalog`);
}

export function getUcDetail(caseId: string, codigo: string): Promise<UcDetail> {
  return getJson(`/api/cases/${caseId}/ucs/${encodeURIComponent(codigo)}`);
}

export function estimateCoincidencia(
  caseId: string,
  body: { codigo: string | null; inscriptos: number; trayectoria: Trayectoria[] },
): Promise<CoincidenciaItem[]> {
  return getJson(`/api/cases/${caseId}/estimate-coincidencia`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// Reemplaza el conjunto completo de cambios del caso.
export async function putChanges(caseId: string, changes: UcChange[]): Promise<UcChange[]> {
  const response = await fetch(`/api/cases/${caseId}/changes`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ changes }),
  });
  if (response.ok) {
    return (await response.json()).changes;
  }
  if (response.status === 422) {
    const body = await response.json();
    if (Array.isArray(body?.details)) throw new ChangeValidationApiError(body.details);
  }
  throw new ApiError(await parseJsonError(response), response.status);
}

export interface CalendarUbicacion {
  codigo: string;
  nombre: string;
  dia: number;
  // null en el formato viejo: la planilla sólo indica el día.
  turno: number | null;
}

export interface CalendarSaved {
  evaluaciones: number;
  formato: FormatoCalendario;
  // El calendario ya resuelto contra el caso (en el formato viejo, es acá
  // donde los nombres de la planilla se convierten en códigos de UC).
  ubicaciones: CalendarUbicacion[];
  // Evaluaciones de la planilla que no son UCs del caso.
  desconocidas: string[];
}

export async function uploadCalendar(caseId: string, file: File): Promise<CalendarSaved> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await fetch(`/api/cases/${caseId}/calendar`, { method: "PUT", body: formData });
  if (!response.ok) {
    throw new ApiError(await parseJsonError(response), response.status);
  }
  return response.json();
}

export interface DerivedCase {
  derived_case_id: string;
  fixed_ucs: number;
  free_ucs: string[];
  warnings: string[];
  // Restricciones que el calendario vigente ya incumplía y se toleraron.
  toleradas: string[];
}

// Arma el caso derivado (calendario vigente + cambios); se resuelve con solveCase().
// Con `tolerarConflictos` el caso se arma aunque el calendario vigente ya incumpla
// restricciones que el modelo sabe tolerar, en vez de rechazarlo.
export async function deriveCase(
  caseId: string,
  tolerarConflictos = false,
): Promise<DerivedCase> {
  const response = await fetch(`/api/cases/${caseId}/derive`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tolerar_conflictos: tolerarConflictos }),
  });
  if (response.status !== 201) {
    throw new ApiError(await parseJsonError(response), response.status);
  }
  return response.json();
}

// --- Defaults recordados ---

export async function listDefaults(): Promise<DefaultsList> {
  const response = await fetch("/api/defaults");
  if (!response.ok) {
    throw new ApiError(await parseJsonError(response), response.status);
  }
  return response.json();
}

/** El CSV guardado como default, o null si se usa el de fábrica. */
export async function fetchDefaultFile(nombre: RememberedFileName): Promise<File | null> {
  const response = await fetch(`/api/defaults/${nombre}`);
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new ApiError(await parseJsonError(response), response.status);
  }
  const blob = await response.blob();
  return new File([blob], `${nombre}.csv`, { type: "text/csv" });
}

/** Guarda este CSV como default de `nombre` para las próximas veces. */
export async function saveDefault(nombre: RememberedFileName, file: File): Promise<DefaultItem> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await fetch(`/api/defaults/${nombre}`, { method: "PUT", body: formData });
  if (response.ok) return response.json();
  if (response.status === 422) {
    const body: SchemaValidationError = await response.json();
    throw new SchemaValidationApiError(body.details);
  }
  throw new ApiError(await parseJsonError(response), response.status);
}

/** Olvida el default guardado y vuelve a usarse el de fábrica. */
export async function forgetDefault(nombre: RememberedFileName): Promise<void> {
  const response = await fetch(`/api/defaults/${nombre}`, { method: "DELETE" });
  if (response.status !== 204 && response.status !== 404) {
    throw new ApiError(await parseJsonError(response), response.status);
  }
}

// --- Validación de UCs de un calendario ---

export async function validateCalendarUcs(
  calendario: File,
  unidadesCurriculares: File,
): Promise<UcCheckResult> {
  const formData = new FormData();
  formData.append("calendario", calendario);
  formData.append("unidades_curriculares", unidadesCurriculares);

  const response = await fetch("/api/validate-calendar-ucs", { method: "POST", body: formData });
  if (response.ok) return response.json();
  throw new ApiError(await parseJsonError(response), response.status);
}
