import { Info, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface InfoHintProps {
  children: ReactNode;
  label?: string;
  className?: string;
  /** Ícono del disparador. Por defecto la "i"; los `?` de los CSV usan
   *  `CircleQuestionMark` para distinguir "cómo tiene que ser el archivo" de
   *  "qué significa esta opción". */
  icon?: LucideIcon;
}

/** Ícono de ayuda que muestra el detalle al pasar el mouse o al enfocarlo con
 *  el teclado. Sirve para sacar de la vista párrafos largos que sólo hacen
 *  falta la primera vez, sin esconderlos del todo.
 *
 *  Es un `button` y no un `span` a propósito: así entra en el orden de
 *  tabulación y `group-focus-within` lo abre sin mouse. */
export function InfoHint({
  children,
  label = "Más información",
  className,
  icon: Icon = Info,
}: InfoHintProps) {
  return (
    <span className="group relative inline-flex shrink-0">
      <button
        type="button"
        aria-label={label}
        className="rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon className="size-4" aria-hidden="true" />
      </button>
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute right-0 top-6 z-30 w-80 max-w-[min(20rem,calc(100vw-2rem))]",
          "rounded-md border border-border bg-popover p-3 text-xs font-normal leading-relaxed",
          "text-popover-foreground shadow-lg",
          "opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100",
          className,
        )}
      >
        {children}
      </span>
    </span>
  );
}
