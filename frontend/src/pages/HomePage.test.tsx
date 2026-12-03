import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { HomePage } from "./HomePage";

function renderHome() {
  return render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>,
  );
}

describe("HomePage", () => {
  it("lleva a los tres flujos", () => {
    renderHome();
    const destinos = screen
      .getAllByRole("link")
      .map((a) => a.getAttribute("href"));
    expect(destinos).toEqual(["/generacion", "/modificacion", "/validacion"]);
  });

  it("cada flujo dice qué hace, no sólo cómo se llama", () => {
    renderHome();
    // El punto del rediseño: con tres botones sueltos había que adivinar la
    // diferencia entre generar y modificar.
    for (const link of screen.getAllByRole("link")) {
      expect(link.textContent?.trim().length ?? 0).toBeGreaterThan(40);
    }
    expect(screen.getByText(/reubicá sólo las evaluaciones que cambian/i)).toBeInTheDocument();
  });
});
