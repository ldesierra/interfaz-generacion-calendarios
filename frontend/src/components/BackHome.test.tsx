import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { BackHome } from "./BackHome";

function renderEn(ruta: string) {
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <BackHome />
    </MemoryRouter>,
  );
}

describe("BackHome", () => {
  it.each(["/generacion", "/modificacion", "/validacion"])("aparece en %s y apunta a la raíz", (ruta) => {
    renderEn(ruta);
    expect(screen.getByRole("link", { name: /volver al inicio/i })).toHaveAttribute("href", "/");
  });

  it("en la propia home no se dibuja", () => {
    renderEn("/");
    expect(screen.queryByRole("link", { name: /volver al inicio/i })).not.toBeInTheDocument();
  });
});
