import { Link, useLocation } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "./ui/button";
import { cn } from "../lib/utils";

/** Vuelta al inicio, fija arriba a la izquierda y espejada con `ThemeToggle`.
 *  Va montada una sola vez en `App`, así no hay que acordarse de ponerla en
 *  cada pantalla nueva; en la propia home no se dibuja. */
export function BackHome() {
  if (useLocation().pathname === "/") return null;

  return (
    <Link
      to="/"
      className={cn(
        buttonVariants({ variant: "ghost", size: "sm" }),
        "fixed left-4 top-4 z-50 text-muted-foreground",
      )}
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Volver al inicio
    </Link>
  );
}
