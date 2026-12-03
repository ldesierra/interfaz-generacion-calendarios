import { Moon, Sun } from "lucide-react";
import { Button } from "./ui/button";
import { useTheme } from "../lib/theme";

/** Alterna claro/oscuro. Va fijo arriba a la derecha, así lo tienen todas las
 *  pantallas sin que cada una tenga que acordarse de ponerlo. */
export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const aOscuro = theme === "light";

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={toggle}
      aria-label={aOscuro ? "Cambiar a modo oscuro" : "Cambiar a modo claro"}
      className="fixed right-4 top-4 z-50 text-muted-foreground"
    >
      {aOscuro ? (
        <Moon className="size-4" aria-hidden="true" />
      ) : (
        <Sun className="size-4" aria-hidden="true" />
      )}
    </Button>
  );
}
