import { Link } from "react-router-dom";
import { ArrowRight, CalendarCheck2, CalendarPlus, ListChecks } from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface Flujo {
  to: string;
  icon: LucideIcon;
  titulo: string;
  descripcion: string;
}

// El orden es el del uso esperado: generar es lo que se hace una vez por
// período, modificar lo que se repite, y validar la herramienta suelta.
const FLUJOS: Flujo[] = [
  {
    to: "/generacion",
    icon: CalendarPlus,
    titulo: "Generar calendario optimizado",
    descripcion: "Armá el calendario desde cero a partir de los datos del período.",
  },
  {
    to: "/modificacion",
    icon: CalendarCheck2,
    titulo: "Modificar calendario existente",
    descripcion: "Subí el calendario vigente y reubicá sólo las evaluaciones que cambian.",
  },
  {
    to: "/validacion",
    icon: ListChecks,
    titulo: "Validar UCs del calendario",
    descripcion: "Chequeá que los nombres del calendario coincidan con la lista de UCs.",
  },
];

export function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-muted/30 px-4 py-16">
      <div className="flex w-full max-w-2xl flex-col gap-8">
        <header className="flex flex-col items-center gap-2 text-center">
          <h1 className="text-3xl font-semibold tracking-tight">Calendario de evaluaciones</h1>
          <p className="text-sm text-muted-foreground">Facultad de Ingeniería · Universidad de la República</p>
        </header>

        {/* Una sola tarjeta con filas divididas, en vez de tres botones sueltos:
            cada fila dice qué hace el flujo, que antes había que adivinar. */}
        <nav className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          {FLUJOS.map(({ to, icon: Icon, titulo, descripcion }) => (
            <Link
              key={to}
              to={to}
              className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-medium">{titulo}</span>
                <span className="text-sm text-muted-foreground">{descripcion}</span>
              </span>
              <ArrowRight
                className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                aria-hidden="true"
              />
            </Link>
          ))}
        </nav>
      </div>
    </main>
  );
}
