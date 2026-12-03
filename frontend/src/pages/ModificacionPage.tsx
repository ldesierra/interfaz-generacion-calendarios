import { useState } from "react";
import {
  ApiError,
  deriveCase,
  solveCase,
  uploadCalendar,
  uploadWarmStart,
  type CalendarSaved,
  type DerivedCase,
} from "../api/client";
import type { SolveParams, UcChange } from "../api/types";
import { CalendarioUpload } from "../components/CalendarioUpload/CalendarioUpload";
import { CambiosStep } from "../components/CambiosStep/CambiosStep";
import { FileUploadForm } from "../components/FileUploadForm/FileUploadForm";
import { ParamsForm } from "../components/ParamsForm/ParamsForm";
import { ProgressScreen } from "../components/ProgressScreen/ProgressScreen";
import { ResultScreen } from "../components/ResultScreen/ResultScreen";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import type { CalendarioExistente } from "../lib/calendario";
import { cn } from "../lib/utils";

type StepKind = "calendario" | "datos" | "cambio" | "params" | "progress" | "result";

const STEPS: { kind: StepKind; label: string }[] = [
  { kind: "calendario", label: "Calendario" },
  { kind: "datos", label: "Datos" },
  { kind: "cambio", label: "Cambios" },
  { kind: "params", label: "Parámetros" },
  { kind: "progress", label: "Ejecución" },
  { kind: "result", label: "Resultado" },
];

function calendarioCodigos(calendario: CalendarioExistente): Set<string> {
  const codigos = new Set<string>();
  for (const ev of calendario.evaluaciones) {
    if (ev.codigo) codigos.add(ev.codigo);
  }
  return codigos;
}

// El calendario que devuelve el backend ya está resuelto contra el caso: en el
// formato viejo es acá donde los nombres de la planilla pasan a ser códigos de
// UC y las columnas, días del caso.
function calendarioResuelto(saved: CalendarSaved): CalendarioExistente {
  const evaluaciones = saved.ubicaciones.map((u) => ({
    nombre: u.nombre,
    codigo: u.codigo,
    dia: u.dia,
    turno: u.turno,
  }));
  const unicos = (valores: number[]) => [...new Set(valores)].sort((a, b) => a - b);
  return {
    formato: saved.formato,
    dias: unicos(evaluaciones.map((ev) => ev.dia)),
    turnos: unicos(evaluaciones.flatMap((ev) => (ev.turno === null ? [] : [ev.turno]))),
    evaluaciones,
    totalEvaluaciones: evaluaciones.length,
  };
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError || err instanceof Error ? err.message : fallback;
}

export function ModificacionPage() {
  const [step, setStep] = useState<StepKind>("calendario");
  const [calendario, setCalendario] = useState<{ data: CalendarioExistente; file: File } | null>(null);
  // Formato viejo: evaluaciones de la planilla que no son UCs del caso.
  const [desconocidas, setDesconocidas] = useState<string[]>([]);
  const [caseId, setCaseId] = useState<string | null>(null);
  const [changes, setChanges] = useState<UcChange[]>([]);
  const [derived, setDerived] = useState<DerivedCase | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentIndex = STEPS.findIndex((s) => s.kind === step);

  function goTo(next: StepKind) {
    setError(null);
    setStep(next);
  }

  // El calendario se sube al backend apenas existe el caso: ahí se valida
  // contra los datos (UCs, días y turnos) y, si no cuadra, el usuario corrige
  // los archivos sin avanzar.
  async function handleCaseCreated(newCaseId: string) {
    if (!calendario) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await uploadCalendar(newCaseId, calendario.file);
      setCalendario({ ...calendario, data: calendarioResuelto(saved) });
      setDesconocidas(saved.desconocidas);
      setCaseId(newCaseId);
      setChanges([]);
      setStep("cambio");
    } catch (err) {
      setError(errorMessage(err, "No se pudo cargar el calendario."));
    } finally {
      setBusy(false);
    }
  }

  async function handleDerive(tolerarConflictos: boolean) {
    if (!caseId) return;
    setBusy(true);
    setError(null);
    try {
      setDerived(await deriveCase(caseId, tolerarConflictos));
      setStep("params");
    } catch (err) {
      setError(errorMessage(err, "No se pudo preparar el caso."));
    } finally {
      setBusy(false);
    }
  }

  async function handleSolve(params: SolveParams, warmStartFile: File | null) {
    if (!derived) return;
    setBusy(true);
    setError(null);
    try {
      if (params.warm_start && warmStartFile) {
        await uploadWarmStart(derived.derived_case_id, warmStartFile);
      }
      const accepted = await solveCase(derived.derived_case_id, params);
      setJobId(accepted.job_id);
      setStep("progress");
    } catch (err) {
      setError(errorMessage(err, "No se pudo iniciar la corrida."));
    } finally {
      setBusy(false);
    }
  }

  const errorAlert = error && (
    <Alert variant="destructive">
      <AlertDescription className="whitespace-pre-line">{error}</AlertDescription>
    </Alert>
  );

  return (
    <main className="min-h-screen bg-muted/30 px-4 pb-10 pt-20">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <header className="flex flex-col gap-1 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Modificación de calendario existente</h1>
          <p className="text-sm text-muted-foreground">
            Cargá el calendario vigente y los datos base para ubicar cambios puntuales.
          </p>
        </header>

        {/* `md:flex-nowrap`: los seis pasos entran en una línea a partir de 768px
            (el ancho de la columna es 672px y el renglón mide ~610px), así que
            "Resultado" deja de caerse a un segundo renglón. Abajo de eso sigue
            envolviendo, que en un teléfono es lo único que se puede hacer. */}
        <ol className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-xs font-medium text-muted-foreground md:flex-nowrap">
          {STEPS.map((s, index) => (
            <li key={s.kind} className="flex items-center gap-1.5">
              <span
                className={cn(
                  "flex size-6 items-center justify-center rounded-full border text-[11px]",
                  index === currentIndex
                    ? "border-primary bg-primary text-primary-foreground"
                    : index < currentIndex
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border bg-background",
                )}
              >
                {index + 1}
              </span>
              <span className={cn("whitespace-nowrap", index === currentIndex && "text-foreground")}>
                {s.label}
              </span>
              {index < STEPS.length - 1 && <span className="h-px w-3 shrink-0 bg-border" />}
            </li>
          ))}
        </ol>

        <Card>
          {step === "calendario" && (
            <>
              <CardHeader>
                <CardTitle>1. Calendario vigente</CardTitle>
              </CardHeader>
              <CardContent>
                <CalendarioUpload
                  onContinue={(data, file) => {
                    setCalendario({ data, file });
                    goTo("datos");
                  }}
                />
              </CardContent>
            </>
          )}

          {step === "datos" && (
            <>
              <CardHeader>
                <CardTitle>2. Datos del caso</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <FileUploadForm onCaseCreated={handleCaseCreated} />
                {busy && <p className="text-sm text-muted-foreground">Validando el calendario…</p>}
                {errorAlert}
              </CardContent>
            </>
          )}

          {step === "cambio" && caseId && calendario && (
            <>
              <CardHeader>
                <CardTitle>3. Cambios a realizar</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {desconocidas.length > 0 && (
                  <Alert>
                    <AlertDescription data-testid="calendario-desconocidas">
                      Estas evaluaciones de la planilla no son unidades curriculares del caso, así
                      que no se tuvieron en cuenta: {desconocidas.join(", ")}.
                    </AlertDescription>
                  </Alert>
                )}
                <CambiosStep
                  caseId={caseId}
                  codigosEnCalendario={calendarioCodigos(calendario.data)}
                  changes={changes}
                  onChange={setChanges}
                  onContinue={handleDerive}
                  continuing={busy}
                />
                {errorAlert}
              </CardContent>
            </>
          )}

          {step === "params" && derived && (
            <>
              <CardHeader>
                <CardTitle>4. Parámetros de la corrida</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <p className="text-sm text-muted-foreground" data-testid="resumen-derivado">
                  {derived.fixed_ucs} evaluaciones quedan fijas; el modelo ubica {derived.free_ucs.length}{" "}
                  {derived.free_ucs.length === 1 ? "UC" : "UCs"} ({derived.free_ucs.join(", ")}).
                </p>
                {derived.warnings.map((warning) => (
                  <Alert key={warning}>
                    <AlertDescription>{warning}</AlertDescription>
                  </Alert>
                ))}
                <ParamsForm submitting={busy} onSubmit={handleSolve} />
                {errorAlert}
              </CardContent>
            </>
          )}

          {step === "progress" && jobId && (
            <>
              <CardHeader>
                <CardTitle>5. Ejecutando el modelo</CardTitle>
              </CardHeader>
              <CardContent>
                <ProgressScreen jobId={jobId} onDone={() => goTo("result")} />
              </CardContent>
            </>
          )}

          {step === "result" && jobId && (
            <>
              <CardHeader>
                <CardTitle>6. Resultado</CardTitle>
              </CardHeader>
              <CardContent>
                <ResultScreen
                  jobId={jobId}
                  onRestart={() => goTo("cambio")}
                  changes={changes}
                  calendarioAnterior={calendario?.data ?? null}
                />
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </main>
  );
}
