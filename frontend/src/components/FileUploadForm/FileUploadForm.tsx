import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { CheckCircle2, Circle } from "lucide-react";
import {
  createCase,
  fetchDefaultFile,
  saveDefault,
  SchemaValidationApiError,
} from "../../api/client";
import {
  REMEMBERED_FILES,
  REQUIRED_FILES,
  type RememberedFileName,
  type RequiredFileName,
} from "../../api/types";
import { Alert, AlertDescription } from "../ui/alert";
import { Button, buttonVariants } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { CsvSchemaHint } from "../ui/csv-schema-hint";
import { InfoHint } from "../ui/info-hint";
import { cn } from "../../lib/utils";
import { computeDiaIds, diasToCsv } from "../../lib/dias";
import { TURNOS, turnosDiasToCsv, type TurnoId } from "../../lib/turnosDias";
import { DiasCalendarSelector } from "./DiasCalendarSelector";

const LABELS: Record<RequiredFileName, string> = {
  dias: "Días",
  unidades_curriculares: "Unidades curriculares",
  turnos: "Turnos",
  turnos_dias: "Turnos por día",
  semestres: "Semestres",
  carreras: "Carreras",
  trayectoria_sugerida: "Trayectoria sugerida",
  preasignaciones: "Preasignaciones",
  previas: "Previas",
  profesores: "Profesores",
  capacidad: "Capacidad",
  inscriptos: "Inscriptos",
  coincidencia: "Coincidencia",
  datos: "Datos generales",
};

type FileMap = Partial<Record<RequiredFileName, File>>;

interface FileUploadFormProps {
  onCaseCreated: (caseId: string) => void;
}

// Estos CSV son de referencia (carreras, semestres, turnos, UCs) y suelen
// repetirse igual entre casos, así que se precargan para no obligar a
// subirlos a mano cada vez: primero el default que el usuario haya guardado
// y, si no guardó ninguno, el de fábrica de `public/ejemplos_csv`.
const REFERENCE_FILES: RequiredFileName[] = [
  "unidades_curriculares",
  "turnos",
  "semestres",
  "carreras",
];

const OVERLAP_FILES: RequiredFileName[] = ["trayectoria_sugerida", "previas", "inscriptos", "coincidencia"];

const SUBSTEP2_FILES: RequiredFileName[] = [...OVERLAP_FILES, "preasignaciones", "profesores"];

// Los CSV que la app recuerda entre casos (ver defaults_store.RECORDADOS):
// los cuatro de referencia y los seis del paso 2. Cuando el usuario sube uno
// distinto pasa a ser el default de la próxima vez.
const REMEMBERED = new Set<string>(REMEMBERED_FILES);

function esRecordable(name: RequiredFileName): name is RememberedFileName {
  return REMEMBERED.has(name);
}

// Los valores con los que arranca `datos.csv`. Son los de los casos reales de
// `casos/` (fac_cp siempre 1; alta_co entre 40 y 60), así que sirven como
// punto de partida y el usuario sólo los toca si su caso difiere.
const FAC_CP_DEFAULT = "1";
const ALTA_CO_DEFAULT = "50";

function datosFile(facCp: string, altaCo: string): File {
  // Las columnas siguen siendo fac_cp/alta_co: es el contrato del CSV que lee
  // el backend (`case_validation.FILE_SCHEMAS`), más allá de cómo se llamen
  // los campos en pantalla.
  return new File([`fac_cp,alta_co\n${facCp},${altaCo}\n`], "datos.csv", { type: "text/csv" });
}

const CASE_FILES = REQUIRED_FILES.filter(
  (name) => !REFERENCE_FILES.includes(name) && !SUBSTEP2_FILES.includes(name),
);

interface SubstepDef {
  description: string;
  files: RequiredFileName[];
}

const SUBSTEPS: SubstepDef[] = [
  { description: "datos de referencia (precargados, podés reemplazarlos)", files: REFERENCE_FILES },
  {
    description: "trayectoria sugerida, previas, inscriptos, coincidencia, preasignaciones y profesores",
    files: SUBSTEP2_FILES,
  },
  { description: "datos restantes específicos de este caso", files: CASE_FILES },
];

export function FileUploadForm({ onCaseCreated }: FileUploadFormProps) {
  const [substepIndex, setSubstepIndex] = useState(0);
  // `datos` arranca armado con los valores por defecto: si quedara vacío hasta
  // que el usuario tipee algo, el default sería sólo un número en pantalla y
  // "Continuar" seguiría deshabilitado. La precarga de los demás CSV respeta
  // lo que ya esté en `files`, así que no lo pisa.
  const [files, setFiles] = useState<FileMap>(() => ({
    datos: datosFile(FAC_CP_DEFAULT, ALTA_CO_DEFAULT),
  }));
  const [selectedDias, setSelectedDias] = useState<Date[]>([]);
  const [turnoSelections, setTurnoSelections] = useState<Map<number, Set<TurnoId>>>(new Map());
  const [capacidades, setCapacidades] = useState<Map<number, Map<TurnoId, string>>>(new Map());
  // Valor que "Aplicar" copia a todos los turnos ya elegidos. No se manda al
  // backend: sólo evita tipear el mismo número N veces antes de corregir los pocos
  // que difieren.
  const [capacidadDefault, setCapacidadDefault] = useState("");
  const [facCp, setFacCp] = useState(FAC_CP_DEFAULT);
  const [altaCo, setAltaCo] = useState(ALTA_CO_DEFAULT);
  // Los que el usuario eligió a mano en esta sesión: al crear el caso pasan
  // a ser el default, pisando el anterior.
  const [elegidos, setElegidos] = useState<Set<RememberedFileName>>(new Set());
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<RequiredFileName, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    // Cada archivo se resuelve por separado: si uno falla, los demás igual se
    // precargan y el usuario sube a mano sólo el que falta.
    async function precargar(name: RememberedFileName): Promise<readonly [RequiredFileName, File] | null> {
      try {
        const guardado = await fetchDefaultFile(name);
        if (guardado) return [name, guardado] as const;
      } catch {
        // Sin backend de defaults se sigue con el de fábrica.
      }
      if (!REFERENCE_FILES.includes(name)) return null;
      try {
        const response = await fetch(`/ejemplos_csv/${name}.csv`);
        if (!response.ok) return null;
        const blob = await response.blob();
        return [name, new File([blob], `${name}.csv`, { type: "text/csv" })] as const;
      } catch {
        return null;
      }
    }

    Promise.all(REMEMBERED_FILES.map(precargar)).then((entries) => {
      if (cancelled) return;
      const cargados = entries.filter((e): e is readonly [RequiredFileName, File] => e !== null);
      setFiles((prev) => ({ ...Object.fromEntries(cargados), ...prev }));
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // `id` es el del modelo: salta cuando se saltean días del calendario, porque
  // esa distancia es justamente lo que el solver mide (`time_value` en
  // `solve.py`, con SEPARACION_MINIMA en esas unidades). `orden` es sólo para
  // la pantalla: numera los días elegidos de corrido (1, 2, 3...), que es como
  // el usuario los piensa. A los CSV sigue yendo `id`.
  const sortedDias = useMemo(() => {
    const sorted = [...selectedDias].sort((a, b) => a.getTime() - b.getTime());
    const ids = computeDiaIds(sorted);
    return sorted.map((date, index) => ({ date, id: ids[index], orden: index + 1 }));
  }, [selectedDias]);

  const isLastSubstep = substepIndex === SUBSTEPS.length - 1;
  const visibleFiles = SUBSTEPS[substepIndex].files;
  const missingVisible = visibleFiles.filter((name) => !files[name]);
  const allVisiblePresent = missingVisible.length === 0;
  const allFilesPresent = REQUIRED_FILES.every((name) => files[name]);

  function updateTurnosDiasFile(dates: Date[], selections: Map<number, Set<TurnoId>>) {
    const hasAnyTurno = [...selections.values()].some((s) => s.size > 0);
    if (!hasAnyTurno) {
      setFiles((prev) => {
        if (!prev.turnos_dias) return prev;
        const { turnos_dias: _turnosDias, ...rest } = prev;
        return rest;
      });
      return;
    }
    const csv = turnosDiasToCsv(dates, selections);
    setFiles((prev) => ({
      ...prev,
      turnos_dias: new File([csv], "turnos_dias.csv", { type: "text/csv" }),
    }));
  }

  function updateCapacidadFile(
    dates: Date[],
    selections: Map<number, Set<TurnoId>>,
    capMap: Map<number, Map<TurnoId, string>>,
  ) {
    const sorted = [...dates].sort((a, b) => a.getTime() - b.getTime());
    const ids = computeDiaIds(sorted);
    const rows: string[] = [];
    let missing = false;

    sorted.forEach((date, index) => {
      const turnos = selections.get(date.getTime());
      if (!turnos || turnos.size === 0) return;
      const caps = capMap.get(date.getTime());
      for (const turno of TURNOS) {
        if (!turnos.has(turno.id)) continue;
        const value = caps?.get(turno.id);
        if (!value) {
          missing = true;
          continue;
        }
        rows.push(`${ids[index]},${turno.id},${value}`);
      }
    });

    if (rows.length === 0 || missing) {
      setFiles((prev) => {
        if (!prev.capacidad) return prev;
        const { capacidad: _capacidad, ...rest } = prev;
        return rest;
      });
      return;
    }

    const csv = `id_dia,id_turno,capacidad\n${rows.join("\n")}\n`;
    setFiles((prev) => ({
      ...prev,
      capacidad: new File([csv], "capacidad.csv", { type: "text/csv" }),
    }));
  }

  function updateDatosFile(facCpValue: string, altaCoValue: string) {
    if (facCpValue === "" || altaCoValue === "") {
      setFiles((prev) => {
        if (!prev.datos) return prev;
        const { datos: _datos, ...rest } = prev;
        return rest;
      });
      return;
    }
    setFiles((prev) => ({ ...prev, datos: datosFile(facCpValue, altaCoValue) }));
  }

  function handleDiasChange(dates: Date[]) {
    setSelectedDias(dates);
    setFieldErrors((prev) => ({ ...prev, dias: undefined }));

    // Un día recién elegido arranca con los tres turnos marcados: es el caso
    // normal, y destildar los pocos que no van cuesta menos que tildar 3 por
    // día (con 23 días son 69 clicks). Los días que ya estaban conservan lo
    // que el usuario haya elegido, incluso si no dejó ninguno — por eso
    // `toggleTurno` guarda un Set vacío en vez de borrar la entrada.
    const conTurnos = new Map<number, Set<TurnoId>>();
    for (const date of dates) {
      const key = date.getTime();
      const previo = turnoSelections.get(key);
      conTurnos.set(key, new Set(previo ?? TURNOS.map((t) => t.id)));
    }
    setTurnoSelections(conTurnos);
    if (dates.length === 0) {
      setFiles((prev) => {
        const { dias: _dias, ...rest } = prev;
        return rest;
      });
    } else {
      setFiles((prev) => ({ ...prev, dias: new File([diasToCsv(dates)], "dias.csv", { type: "text/csv" }) }));
    }
    updateTurnosDiasFile(dates, conTurnos);
    updateCapacidadFile(dates, conTurnos, capacidades);
  }

  function toggleTurno(date: Date, turnoId: TurnoId) {
    const key = date.getTime();
    const current = new Set(turnoSelections.get(key));
    if (current.has(turnoId)) current.delete(turnoId);
    else current.add(turnoId);
    // Se guarda el Set aunque quede vacío: "el usuario sacó los tres" tiene que
    // distinguirse de "este día es nuevo", que es lo que mira `handleDiasChange`.
    const next = new Map(turnoSelections);
    next.set(key, current);

    setTurnoSelections(next);
    updateTurnosDiasFile(selectedDias, next);
    updateCapacidadFile(selectedDias, next, capacidades);
    setFieldErrors((prev) => ({ ...prev, turnos_dias: undefined }));
  }

  function handleCapacidadChange(date: Date, turnoId: TurnoId, value: string) {
    const key = date.getTime();
    const current = new Map(capacidades.get(key));
    if (value === "") current.delete(turnoId);
    else current.set(turnoId, value);
    const next = new Map(capacidades);
    if (current.size === 0) next.delete(key);
    else next.set(key, current);

    setCapacidades(next);
    updateCapacidadFile(selectedDias, turnoSelections, next);
    setFieldErrors((prev) => ({ ...prev, capacidad: undefined }));
  }

  /** Pisa la capacidad de todos los turnos elegidos con el valor por defecto. */
  function aplicarCapacidadDefault() {
    if (capacidadDefault === "") return;
    const next = new Map<number, Map<TurnoId, string>>();
    for (const date of selectedDias) {
      const key = date.getTime();
      const turnos = turnoSelections.get(key);
      if (!turnos || turnos.size === 0) continue;
      next.set(key, new Map([...turnos].map((id) => [id, capacidadDefault])));
    }
    if (next.size === 0) return;

    setCapacidades(next);
    updateCapacidadFile(selectedDias, turnoSelections, next);
    setFieldErrors((prev) => ({ ...prev, capacidad: undefined }));
  }

  function handleFacCpChange(value: string) {
    setFacCp(value);
    updateDatosFile(value, altaCo);
    setFieldErrors((prev) => ({ ...prev, datos: undefined }));
  }

  function handleAltaCoChange(value: string) {
    setAltaCo(value);
    updateDatosFile(facCp, value);
    setFieldErrors((prev) => ({ ...prev, datos: undefined }));
  }

  function handleSingleChange(name: RequiredFileName, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setFiles((prev) => ({ ...prev, [name]: file }));
    setFieldErrors((prev) => ({ ...prev, [name]: undefined }));
    if (esRecordable(name)) {
      setElegidos((prev) => new Set(prev).add(name));
    }
  }

  function handleViewFile(file: File) {
    const url = URL.createObjectURL(file);
    window.open(url, "_blank", "noopener,noreferrer");
    // Se libera después de dar tiempo a que la nueva pestaña la cargue.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!allVisiblePresent || submitting) return;

    if (!isLastSubstep) {
      setSubstepIndex((index) => index + 1);
      return;
    }

    if (!allFilesPresent) return;

    setSubmitting(true);
    setSubmitError(null);
    setFieldErrors({});

    try {
      const created = await createCase(files as Record<RequiredFileName, File>);
      // Recién con el caso creado se guardan los defaults: así nunca queda
      // precargado un CSV que el alta rechazó. Que falle guardarlos no invalida
      // el caso, que ya existe.
      await Promise.all(
        [...elegidos].map((name) => {
          const file = files[name];
          return file ? saveDefault(name, file).catch(() => undefined) : undefined;
        }),
      );
      onCaseCreated(created.case_id);
    } catch (err) {
      if (err instanceof SchemaValidationApiError) {
        const errors: Partial<Record<RequiredFileName, string>> = {};
        for (const detail of err.details) {
          const key = detail.file as RequiredFileName;
          errors[key] = errors[key] ? `${errors[key]}; ${detail.issue}` : detail.issue;
        }
        setFieldErrors(errors);
        // Si el error es de un CSV que no se ve en el último substep,
        // volvemos al substep que lo contiene para que se vea.
        const earliestErroredSubstep = SUBSTEPS.findIndex((s) =>
          s.files.some((name) => errors[name]),
        );
        if (earliestErroredSubstep !== -1 && earliestErroredSubstep !== SUBSTEPS.length - 1) {
          setSubstepIndex(earliestErroredSubstep);
        }
      } else {
        setSubmitError(err instanceof Error ? err.message : "Error desconocido al subir el caso.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
      <p className="text-sm text-muted-foreground">
        Paso {substepIndex + 1} de {SUBSTEPS.length}: {SUBSTEPS[substepIndex].description}
      </p>

      <ul className="flex flex-col gap-1.5">
        {visibleFiles.flatMap((name) => {
          const file = files[name];
          const error = fieldErrors[name];

          if (name === "dias") {
            return (
              <li key={name} data-testid="file-row-dias" className="rounded-md border border-border px-3 py-2 text-sm">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-normal">{LABELS.dias}</span>
                  <span className="text-xs text-muted-foreground">
                    {selectedDias.length > 0
                      ? `${selectedDias.length} día(s) seleccionado(s)`
                      : "sin días seleccionados"}
                  </span>
                </div>
                <DiasCalendarSelector selectedDates={selectedDias} onChange={handleDiasChange} />
                {error && (
                  <p className="mt-2 text-xs text-destructive" role="alert">
                    {error}
                  </p>
                )}
              </li>
            );
          }

          if (name === "turnos_dias") {
            return [
              <li key="dias-turnos-divider" aria-hidden="true" className="my-1 border-t border-border" />,
              <li
                key={name}
                data-testid="file-row-turnos_dias"
                className="flex flex-col gap-2 rounded-md border border-border px-3 py-2 text-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="font-normal">{LABELS.turnos_dias}</span>
                  {sortedDias.length === 0 && (
                    <span className="text-xs text-muted-foreground">seleccioná días primero</span>
                  )}
                </div>
                {sortedDias.length > 0 && (
                  <ul className="flex flex-col divide-y divide-border">
                    {sortedDias.map(({ date, id, orden }) => {
                      const selected = turnoSelections.get(date.getTime()) ?? new Set<TurnoId>();
                      return (
                        <li
                          key={id}
                          data-testid={`turno-row-${id}`}
                          className="flex flex-wrap items-center justify-between gap-2 py-2"
                        >
                          <span className="text-muted-foreground">
                            {/* El número de día va primero y en negrita: es lo
                                que se busca al escanear la lista. La fecha
                                queda como referencia. */}
                            <strong className="font-medium text-foreground">Día {orden}</strong>
                            {" · "}
                            {date.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" })}
                          </span>
                          <div className="flex gap-1.5">
                            {TURNOS.map((turno) => (
                              <Button
                                key={turno.id}
                                type="button"
                                size="sm"
                                variant={selected.has(turno.id) ? "default" : "outline"}
                                aria-pressed={selected.has(turno.id)}
                                onClick={() => toggleTurno(date, turno.id)}
                              >
                                {turno.label}
                              </Button>
                            ))}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {error && (
                  <p className="text-xs text-destructive" role="alert">
                    {error}
                  </p>
                )}
              </li>,
            ];
          }

          if (name === "capacidad") {
            const pairs: {
              date: Date;
              diaId: number;
              orden: number;
              turno: (typeof TURNOS)[number];
            }[] = [];
            sortedDias.forEach(({ date, id, orden }) => {
              const turnos = turnoSelections.get(date.getTime());
              if (!turnos) return;
              for (const turno of TURNOS) {
                if (turnos.has(turno.id)) pairs.push({ date, diaId: id, orden, turno });
              }
            });

            return (
              <li
                key={name}
                data-testid="file-row-capacidad"
                className="flex flex-col gap-2 rounded-md border border-border px-3 py-2 text-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="font-normal">{LABELS.capacidad}</span>
                  {pairs.length === 0 && (
                    <span className="text-xs text-muted-foreground">seleccioná turnos primero</span>
                  )}
                </div>
                {pairs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/50 px-2 py-1.5">
                    <label htmlFor="capacidad-default" className="text-xs text-muted-foreground">
                      Capacidad por defecto
                    </label>
                    <Input
                      id="capacidad-default"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      className="h-8 w-28"
                      value={capacidadDefault}
                      onChange={(event) => setCapacidadDefault(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter") return;
                        // El form entero se manda con Enter; acá eso sería mandar
                        // el paso sin querer en vez de aplicar el valor.
                        event.preventDefault();
                        aplicarCapacidadDefault();
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={capacidadDefault === ""}
                      onClick={aplicarCapacidadDefault}
                    >
                      Aplicar
                    </Button>
                    <span className="text-xs text-muted-foreground">
                      a los {pairs.length} turnos; después podés cambiar los que difieran
                    </span>
                  </div>
                )}
                {pairs.length > 0 && (
                  <ul className="flex flex-col divide-y divide-border">
                    {pairs.map(({ date, diaId, orden, turno }) => {
                      const value = capacidades.get(date.getTime())?.get(turno.id) ?? "";
                      return (
                        <li
                          key={`${diaId}-${turno.id}`}
                          data-testid={`capacidad-row-${diaId}-${turno.id}`}
                          className="flex flex-wrap items-center justify-between gap-2 py-2"
                        >
                          <span className="text-muted-foreground">
                            <strong className="font-medium text-foreground">Día {orden}</strong>
                            {" · "}
                            {date.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" })}
                            {" · "}
                            {turno.label}
                          </span>
                          <Input
                            type="number"
                            min={0}
                            step={1}
                            inputMode="numeric"
                            className="w-28"
                            value={value}
                            onChange={(event) => handleCapacidadChange(date, turno.id, event.target.value)}
                            aria-label={`Capacidad día ${orden} ${turno.label}`}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
                {error && (
                  <p className="text-xs text-destructive" role="alert">
                    {error}
                  </p>
                )}
              </li>
            );
          }

          if (name === "datos") {
            return (
              <li
                key={name}
                data-testid="file-row-datos"
                className="flex flex-col gap-2 rounded-md border border-border px-3 py-2 text-sm"
              >
                <span className="font-normal">{LABELS.datos}</span>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2" htmlFor="datos-fac-cp">
                      <span className="text-muted-foreground">Factor capacidad</span>
                    </label>
                    <Input
                      id="datos-fac-cp"
                      type="number"
                      min={0}
                      max={1}
                      step={0.01}
                      inputMode="decimal"
                      className="w-24"
                      value={facCp}
                      onChange={(event) => handleFacCpChange(event.target.value)}
                    />
                    <InfoHint label="Qué es el factor de capacidad">
                      Qué parte de la capacidad de los salones puede ocuparse en cada turno. En
                      cada día y turno, la suma de inscriptos de las evaluaciones que caen ahí no
                      puede pasar de <strong>capacidad × este factor</strong>.
                      <br />
                      <br />
                      Con 1 se usa toda la capacidad declarada; con 0,8 se reserva un 20% de
                      margen. Bajarlo deja calendarios más holgados, pero vuelve más difícil que el
                      modelo encuentre solución.
                    </InfoHint>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2" htmlFor="datos-alta-co">
                      <span className="text-muted-foreground">Límite alta coincidencia</span>
                    </label>
                    <Input
                      id="datos-alta-co"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      className="w-24"
                      value={altaCo}
                      onChange={(event) => handleAltaCoChange(event.target.value)}
                    />
                    <InfoHint label="Qué es el límite de alta coincidencia">
                      A partir de cuántos estudiantes en común (según{" "}
                      <code className="font-mono">coincidencia.csv</code>) dos evaluaciones se
                      consideran de alta coincidencia.
                      <br />
                      <br />
                      Un par que llega a ese número queda obligado a separarse al menos{" "}
                      <strong>2 días</strong>. Cuanto más bajo, más pares se separan y más
                      exigente se vuelve el calendario.
                    </InfoHint>
                  </div>
                </div>
                {error && (
                  <p className="text-xs text-destructive" role="alert">
                    {error}
                  </p>
                )}
              </li>
            );
          }

          const inputId = `file-${name}`;
          return (
            <li
              key={name}
              data-testid={`file-row-${name}`}
              className={cn(
                "flex flex-col gap-1 rounded-md border px-3 py-2 text-sm",
                error ? "border-destructive/40 bg-destructive/5" : "border-border",
              )}
            >
              {/* Una sola línea, sin `flex-wrap`: con el nombre del archivo más
                  "Ver archivo" y "Elegir archivo" la fila se partía en dos. El
                  que cede es el nombre, que trunca. */}
              <div className="flex items-center gap-x-3">
              {error ? (
                <Circle className="size-4 shrink-0 text-destructive" aria-hidden="true" />
              ) : file ? (
                <CheckCircle2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
              ) : (
                <Circle className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <span className="w-44 shrink-0 font-normal">{LABELS[name]}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {file ? file.name : "sin archivo"}
              </span>
              {file && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="shrink-0"
                  onClick={() => handleViewFile(file)}
                >
                  Ver archivo
                </Button>
              )}
              <input
                id={inputId}
                type="file"
                accept=".csv"
                onChange={(event) => handleSingleChange(name, event)}
                className="sr-only"
              />
              <Label
                htmlFor={inputId}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "shrink-0 cursor-pointer",
                )}
              >
                Elegir archivo
              </Label>
              <CsvSchemaHint schema={name} label={LABELS[name]} />
              </div>
              {error && (
                <p className="text-xs text-destructive" role="alert">
                  {error}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {submitError && (
        <Alert variant="destructive">
          <AlertDescription>{submitError}</AlertDescription>
        </Alert>
      )}

      <div className="flex justify-end gap-2 mb-6">
        {substepIndex > 0 && (
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={() => setSubstepIndex((index) => index - 1)}
          >
            Atrás
          </Button>
        )}
        <Button type="submit" disabled={!allVisiblePresent || submitting}>
          {submitting ? "Subiendo..." : "Continuar"}
        </Button>
      </div>
    </form>
  );
}
