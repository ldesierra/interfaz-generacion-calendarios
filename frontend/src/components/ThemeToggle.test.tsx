import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeToggle } from "./ThemeToggle";

/** jsdom no implementa matchMedia; acá se decide qué prefiere el sistema. */
function sistemaPrefiere(oscuro: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({ matches: oscuro, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  );
}

describe("ThemeToggle", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
    sistemaPrefiere(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("arranca con lo que prefiere el sistema si nunca se eligió", () => {
    sistemaPrefiere(true);
    render(<ThemeToggle />);
    expect(document.documentElement).toHaveClass("dark");
  });

  it("lo que el usuario eligió le gana a la preferencia del sistema", () => {
    sistemaPrefiere(true);
    localStorage.setItem("tema", "light");
    render(<ThemeToggle />);
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("alterna la clase y lo recuerda", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);
    expect(document.documentElement).not.toHaveClass("dark");

    await user.click(screen.getByRole("button", { name: /modo oscuro/i }));
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("tema")).toBe("dark");

    await user.click(screen.getByRole("button", { name: /modo claro/i }));
    expect(document.documentElement).not.toHaveClass("dark");
    expect(localStorage.getItem("tema")).toBe("light");
  });

  it("si el storage está bloqueado igual aplica el tema", async () => {
    // Pasa en incógnito: que no se pueda recordar no puede romper la pantalla.
    const user = userEvent.setup();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage bloqueado");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage bloqueado");
    });

    render(<ThemeToggle />);
    await user.click(screen.getByRole("button", { name: /modo oscuro/i }));
    expect(document.documentElement).toHaveClass("dark");
    vi.restoreAllMocks();
  });
});
