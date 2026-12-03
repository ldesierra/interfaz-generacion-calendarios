import { useEffect, useState } from "react";

export type Theme = "light" | "dark";

const CLAVE = "tema";

/** El tema guardado, o el del sistema si el usuario nunca eligió. */
export function temaInicial(): Theme {
  try {
    const guardado = localStorage.getItem(CLAVE);
    if (guardado === "light" || guardado === "dark") return guardado;
  } catch {
    // Modo incógnito o storage bloqueado: se sigue con el del sistema.
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function aplicar(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(temaInicial);

  useEffect(() => {
    aplicar(theme);
    try {
      localStorage.setItem(CLAVE, theme);
    } catch {
      // Que no se pueda recordar no es motivo para no aplicarlo ahora.
    }
  }, [theme]);

  return { theme, toggle: () => setTheme((t) => (t === "dark" ? "light" : "dark")) };
}
