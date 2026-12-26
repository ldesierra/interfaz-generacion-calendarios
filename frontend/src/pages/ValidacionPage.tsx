import { useState, type ChangeEvent } from "react";
import { AlertTriangle, CheckCircle2, Copy } from "lucide-react";
import { ApiError, validateCalendarUcs } from "../api/client";
import type { UcCheckResult } from "../api/types";
import type { CsvSchemaName } from "../lib/csvSchemas";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Button, buttonVariants } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Label } from "../components/ui/label";
import { CsvSchemaHint } from "../components/ui/csv-schema-hint";
import { cn } from "../lib/utils";

const FORMATO_LABEL: Record<string, string> = {
  generado: "el que exporta la app (nombre y código por celda)",
  viejo: "la planilla del docente (sólo nombres)",
};

export function ValidacionPage() {
  const [calendario, setCalendario] = useState<File | null>(null);
  const [ucs, setUcs] = useState<File | null>(null);
  const [resultado, setResultado] = useState<UcCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [validando, setValidando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  function pick(set: (f: File | null) => void) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      set(event.target.files?.[0] ?? null);
      setResultado(null);
      setError(null);
    };
  }

  async function handleValidar() {
    if (!calendario || !ucs || validando) return;
    setValidando(true);
    setError(null);
    setResultado(null);
    try {
      setResultado(await validateCalendarUcs(calendario, ucs));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo validar el calendario.");
    } finally {
      setValidando(false);
    }
  }

  async function copiarFaltantes() {
    if (!resultado) return;
    const texto = resultado.faltantes
      .map((f) => (f.dia ? `Día ${f.dia}\t${f.texto}` : f.texto))
      .join("\n");
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setError("No se pudo copiar. Seleccioná la lista a mano.");
    }
  }

  const listo = calendario !== null && ucs !== null;

  return (
    <main className="min-h-screen bg-muted/30 px-4 pb-10 pt-20">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Validación UC calendario</h1>
          <p className="text-sm text-muted-foreground">
            Comprueba qué evaluaciones del calendario no están en la lista de unidades
            curriculares, antes de usarlo en el flujo de modificación. No crea ningún caso.
          </p>
        </header>

        <Card>
          <CardHeader>
            <CardTitle>Archivos</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <FileRow
              id="archivo-calendario"
              label="Calendario"
              hint="Calendario exportado"
              schema="calendario"
              file={calendario}
              onChange={pick(setCalendario)}
            />
            <FileRow
              id="archivo-ucs"
              label="Unidades curriculares"
              hint="unidades_curriculares.csv (columnas: código y nombre)"
              schema="unidades_curriculares"
              file={ucs}
              onChange={pick(setUcs)}
            />
            <div className="flex justify-end pt-1">
              <Button type="button" disabled={!listo || validando} onClick={handleValidar}>
                {validando ? "Validando..." : "Validar"}
              </Button>
            </div>
          </CardContent>
        </Card>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {resultado && <Resultado resultado={resultado} onCopiar={copiarFaltantes} copiado={copiado} />}
      </div>
    </main>
  );
}

interface FileRowProps {
  id: string;
  label: string;
  hint: string;
  schema: CsvSchemaName;
  file: File | null;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}

function FileRow({ id, label, hint, schema, file, onChange }: FileRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border px-3 py-2 text-sm">
      <span className="w-44 shrink-0 font-normal">{label}</span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">
        {file ? file.name : hint}
      </span>
      <input id={id} type="file" accept=".csv" onChange={onChange} className="sr-only" />
      <Label
        htmlFor={id}
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), "cursor-pointer")}
      >
        Elegir archivo
      </Label>
      <CsvSchemaHint schema={schema} label={label} />
    </div>
  );
}

function Resultado({
  resultado,
  onCopiar,
  copiado,
}: {
  resultado: UcCheckResult;
  onCopiar: () => void;
  copiado: boolean;
}) {
  // Con `?? []` un campo que falte en la respuesta no puede dejar la pantalla
  // en blanco: se ve el resto del resultado igual.
  const { formato, total, reconocidas } = resultado;
  const faltantes = resultado.faltantes ?? [];
  const duplicadas = resultado.duplicadas ?? [];
  const sinEvaluacion = resultado.sin_evaluacion ?? [];
  const todoBien = faltantes.length === 0 && duplicadas.length === 0;

  return (
    <Card data-testid="resultado-validacion">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {todoBien ? (
            <CheckCircle2 className="size-5 text-success" aria-hidden="true" />
          ) : (
            <AlertTriangle className="size-5 text-destructive" aria-hidden="true" />
          )}
          {todoBien
            ? "El calendario se puede usar"
            : `Hay ${faltantes.length + duplicadas.length} cosas para corregir`}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5 text-sm">
        <p className="text-muted-foreground">
          Formato detectado: {FORMATO_LABEL[formato] ?? formato}. {reconocidas} de {total}{" "}
          evaluaciones coinciden con una UC de la lista.
        </p>

        {faltantes.length > 0 && (
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-medium">
                No están en la lista de UCs ({faltantes.length})
              </h2>
              <Button type="button" variant="ghost" size="sm" onClick={onCopiar}>
                <Copy className="size-3.5" aria-hidden="true" />
                {copiado ? "Copiado" : "Copiar"}
              </Button>
            </div>
            <ul className="flex flex-col gap-1.5" data-testid="lista-faltantes">
              {faltantes.map((f) => (
                <li
                  key={`${f.dia}-${f.texto}`}
                  className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2"
                >
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    {f.dia !== null && (
                      <span className="text-xs text-muted-foreground">Día {f.dia}</span>
                    )}
                    <span className="font-medium">{f.texto}</span>
                  </div>
                  {f.parecidas.length > 0 && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      ¿Será {f.parecidas.join(" o ")}?
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {duplicadas.length > 0 && (
          <section className="flex flex-col gap-2">
            <h2 className="font-medium">Aparecen más de una vez ({duplicadas.length})</h2>
            <ul className="flex flex-col gap-1" data-testid="lista-duplicadas">
              {duplicadas.map((d) => (
                <li key={d} className="rounded-md border border-border px-3 py-1.5 text-muted-foreground">
                  {d}
                </li>
              ))}
            </ul>
          </section>
        )}

        {sinEvaluacion.length > 0 && (
          <details className="rounded-md border border-border px-3 py-2">
            <summary className="cursor-pointer text-muted-foreground">
              UCs de la lista que el calendario no menciona ({sinEvaluacion.length})
            </summary>
            <ul className="mt-2 flex flex-col gap-1 text-muted-foreground">
              {sinEvaluacion.map((uc) => (
                <li key={uc}>{uc}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">
              En una modificación esto es normal: son UCs que todavía no tienen evaluación en
              el calendario.
            </p>
          </details>
        )}
      </CardContent>
    </Card>
  );
}
