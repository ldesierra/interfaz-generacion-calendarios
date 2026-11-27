import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { ValidacionPage } from "./ValidacionPage";

function csv(name: string) {
  return new File(["col\nval\n"], name, { type: "text/csv" });
}

function renderPage() {
  return render(
    <MemoryRouter>
      <ValidacionPage />
    </MemoryRouter>,
  );
}

/** Elige los dos archivos y aprieta Validar. */
async function validar(user: ReturnType<typeof userEvent.setup>) {
  await user.upload(document.querySelector<HTMLInputElement>("#archivo-calendario")!, csv("planilla.csv"));
  await user.upload(document.querySelector<HTMLInputElement>("#archivo-ucs")!, csv("ucs.csv"));
  await user.click(screen.getByRole("button", { name: /^validar$/i }));
}

function respuesta(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const LIMPIO = {
  formato: "generado",
  total: 3,
  reconocidas: 3,
  faltantes: [],
  sin_evaluacion: [],
  duplicadas: [],
};

describe("ValidacionPage", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("deja Validar deshabilitado hasta tener los dos archivos", async () => {
    const user = userEvent.setup();
    renderPage();

    const boton = screen.getByRole("button", { name: /^validar$/i });
    expect(boton).toBeDisabled();

    await user.upload(document.querySelector<HTMLInputElement>("#archivo-calendario")!, csv("planilla.csv"));
    expect(boton).toBeDisabled();

    await user.upload(document.querySelector<HTMLInputElement>("#archivo-ucs")!, csv("ucs.csv"));
    expect(boton).toBeEnabled();
  });

  it("manda los dos CSV al endpoint de validación", async () => {
    const user = userEvent.setup();
    vi.mocked(fetch).mockResolvedValue(respuesta(LIMPIO));
    renderPage();
    await validar(user);

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api/validate-calendar-ucs");
    expect(options?.method).toBe("POST");
    const body = options?.body as FormData;
    expect((body.get("calendario") as File).name).toBe("planilla.csv");
    expect((body.get("unidades_curriculares") as File).name).toBe("ucs.csv");
  });

  it("avisa que el calendario se puede usar cuando no falta nada", async () => {
    const user = userEvent.setup();
    vi.mocked(fetch).mockResolvedValue(respuesta(LIMPIO));
    renderPage();
    await validar(user);

    expect(await screen.findByText(/el calendario se puede usar/i)).toBeInTheDocument();
    expect(screen.getByText(/3 de 3/)).toBeInTheDocument();
  });

  it("lista las UCs que faltan con el día y la sugerencia", async () => {
    const user = userEvent.setup();
    vi.mocked(fetch).mockResolvedValue(
      respuesta({
        formato: "viejo",
        total: 5,
        reconocidas: 3,
        faltantes: [
          { texto: "Teoria de Lenguaje", dia: 2, parecidas: ["Teoria de Lenguajes (1325)"] },
          { texto: "Quimica Organica", dia: 3, parecidas: [] },
        ],
        sin_evaluacion: [],
        duplicadas: [],
      }),
    );
    renderPage();
    await validar(user);

    const lista = await screen.findByTestId("lista-faltantes");
    const items = within(lista).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Día 2");
    expect(items[0]).toHaveTextContent("Teoria de Lenguaje");
    expect(items[0]).toHaveTextContent(/¿Será Teoria de Lenguajes \(1325\)\?/);
    // Una UC que de verdad no existe no muestra sugerencia inventada.
    expect(items[1]).not.toHaveTextContent(/¿Será/);
  });

  it("muestra las evaluaciones repetidas además de las que faltan", async () => {
    const user = userEvent.setup();
    vi.mocked(fetch).mockResolvedValue(
      respuesta({
        formato: "generado",
        total: 4,
        reconocidas: 3,
        faltantes: [{ texto: "9999", dia: 3, parecidas: [] }],
        sin_evaluacion: [],
        duplicadas: ["1153 aparece en los días 1, 2"],
      }),
    );
    renderPage();
    await validar(user);

    expect(await screen.findByText(/2 cosas para corregir/i)).toBeInTheDocument();
    expect(within(screen.getByTestId("lista-duplicadas")).getByText(/1153/)).toBeInTheDocument();
  });

  it("muestra el error del backend si el CSV no sirve", async () => {
    const user = userEvent.setup();
    vi.mocked(fetch).mockResolvedValue(
      respuesta({ detail: "El CSV de unidades curriculares está vacío." }, 422),
    );
    renderPage();
    await validar(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/está vacío/i);
    expect(screen.queryByTestId("resultado-validacion")).not.toBeInTheDocument();
  });

  it("deja las UCs sin evaluación plegadas, porque no son un error", async () => {
    const user = userEvent.setup();
    vi.mocked(fetch).mockResolvedValue(
      respuesta({ ...LIMPIO, sin_evaluacion: ["Fisica 3 (1153)", "Teoria de Lenguajes (1325)"] }),
    );
    renderPage();
    await validar(user);

    const detalle = (await screen.findByText(/no menciona \(2\)/i)).closest("details");
    expect(detalle).not.toHaveAttribute("open");
    expect(screen.getByText(/el calendario se puede usar/i)).toBeInTheDocument();
  });
});
