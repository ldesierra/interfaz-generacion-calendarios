import { CircleQuestionMark } from "lucide-react";
import { CSV_SCHEMAS, type CsvSchemaName } from "@/lib/csvSchemas";
import { InfoHint } from "./info-hint";

interface CsvSchemaHintProps {
  schema: CsvSchemaName;
  /** Para el `aria-label`: "Estructura del CSV de {label}". */
  label: string;
}

/** El `?` que va a la derecha de "Elegir archivo" y muestra qué columnas
 *  espera ese CSV. Sin esto la estructura sólo se descubre subiendo el
 *  archivo y leyendo el error de validación. */
export function CsvSchemaHint({ schema, label }: CsvSchemaHintProps) {
  const { columns, note } = CSV_SCHEMAS[schema];

  return (
    <InfoHint icon={CircleQuestionMark} label={`Estructura del CSV de ${label}`}>
      <span className="mb-1.5 block font-medium">Columnas esperadas</span>
      <span className="block">
        {columns.map((column) => (
          <span key={column.name} className="mt-1 flex gap-1.5 first:mt-0">
            {/* `self-start`: sin eso el recuadro del nombre se estira a lo alto
                de la fila cuando la descripción ocupa dos líneas. */}
            <code className="shrink-0 self-start rounded bg-muted px-1 py-px font-mono text-[0.7rem] text-foreground">
              {column.name}
            </code>
            <span className="text-muted-foreground">{column.description}</span>
          </span>
        ))}
      </span>
      {note && <span className="mt-2 block text-muted-foreground">{note}</span>}
    </InfoHint>
  );
}
