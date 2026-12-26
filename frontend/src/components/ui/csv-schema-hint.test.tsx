import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CsvSchemaHint } from "./csv-schema-hint";

describe("CsvSchemaHint", () => {
  it("lista las columnas del CSV y su aclaración", () => {
    render(<CsvSchemaHint schema="coincidencia" label="Coincidencia" />);

    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent("uc_1");
    expect(tooltip).toHaveTextContent("uc_2");
    expect(tooltip).toHaveTextContent("coincidencia");
    expect(tooltip).toHaveTextContent("estudiantes en común entre las dos");
  });

  it("nombra el archivo en el disparador, para quien usa lector de pantalla", () => {
    render(<CsvSchemaHint schema="previas" label="Previas" />);

    expect(screen.getByRole("button", { name: "Estructura del CSV de Previas" })).toBeInTheDocument();
  });

  it("muestra la nota cuando el esquema la tiene, y nada cuando no", () => {
    const { unmount } = render(<CsvSchemaHint schema="preasignaciones" label="Preasignaciones" />);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Puede venir sólo con la cabecera");
    unmount();

    render(<CsvSchemaHint schema="inscriptos" label="Inscriptos" />);
    expect(screen.getByRole("tooltip")).toHaveTextContent(/^Columnas esperadasuc.*inscriptos.*$/);
  });
});
