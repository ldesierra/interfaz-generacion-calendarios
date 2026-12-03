import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

function Modal({ title, onClose, children, className }: ModalProps) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    // El telón cierra al click, pero sólo si el click fue en él y no en algo de
    // adentro: si no, soltar el mouse fuera de un input mientras se arrastra una
    // selección cerraría el modal con lo escrito a medio llenar.
    <div
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 px-4 py-10 backdrop-blur-sm"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        // `bg-card` y no `bg-background`: en oscuro el fondo de página es
        // oklch(0.145) y el telón lo baja todavía más, así que un modal con el
        // mismo color quedaba indistinguible del fondo. `card` es 0.205, que sí
        // se despega, y en claro los dos son blancos: no cambia nada.
        className={cn(
          "relative w-full max-w-2xl rounded-xl border border-border bg-card p-6 shadow-2xl",
          className,
        )}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute right-4 top-4 rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
        <h2 className="mb-4 pr-8 text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export { Modal };
