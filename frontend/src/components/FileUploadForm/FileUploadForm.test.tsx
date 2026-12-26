import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REQUIRED_FILES } from "../../api/types";
import { FileUploadForm } from "./FileUploadForm";

const REFERENCE_FILES = ["unidades_curriculares", "turnos", "semestres", "carreras"] as const;
const OVERLAP_FILES = ["trayectoria_sugerida", "previas", "inscriptos", "coincidencia"] as const;
const SUBSTEP2_FILES = [...OVERLAP_FILES, "preasignaciones", "profesores"] as const;
const CASE_FILES = REQUIRED_FILES.filter(
  (name) =>
    !(REFERENCE_FILES as readonly string[]).includes(name) &&
    !(SUBSTEP2_FILES as readonly string[]).includes(name),
);

function csvFile(name: string) {
  return new File(["id\n1\n"], `${name}.csv`, { type: "text/csv" });
}

// El formulario precarga los CSV recordados al montar: primero pregunta por el
// default guardado y, si no hay, cae al ejemplo de `public/ejemplos_csv`. El
// mock tiene que contestar las dos cosas, además de la llamada del submit — si
// no, el handler del test termina respondiendo a una precarga en vez de al POST
// (un 201 genérico haría que el form se dé por lleno con basura).
// `defaultsGuardados` simula los defaults que el usuario ya dejó guardados.
function mockFetch(
  handleApiCall: (input: RequestInfo | URL) => Response | Promise<Response>,
  defaultsGuardados: Record<string, string> = {},
) {
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const metodo = (init?.method ?? "GET").toUpperCase();

    if (url === "/api/defaults" && metodo === "GET") {
      const guardados = Object.keys(defaultsGuardados).map((nombre) => ({
        nombre,
        origen: `${nombre}-guardado.csv`,
        guardado_en: "2026-11-01T00:00:00+00:00",
        bytes: defaultsGuardados[nombre].length,
      }));
      return new Response(JSON.stringify({ guardados, recordables: [] }), { status: 200 });
    }
    if (url.startsWith("/api/defaults/") && metodo === "GET") {
      const nombre = url.slice("/api/defaults/".length);
      const contenido = defaultsGuardados[nombre];
      if (contenido === undefined) return new Response(null, { status: 404 });
      return new Response(contenido, { status: 200, headers: { "Content-Type": "text/csv" } });
    }
    if (url.startsWith("/api/defaults/") && (metodo === "PUT" || metodo === "DELETE")) {
      return handleApiCall(input);
    }
    if (url.includes("/ejemplos_csv/")) {
      return new Response("col\nval\n", { status: 200, headers: { "Content-Type": "text/csv" } });
    }
    return handleApiCall(input);
  });
}

async function clickContinuar(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /continuar/i }));
}

async function uploadFiles(
  user: ReturnType<typeof userEvent.setup>,
  container: HTMLElement,
  names: readonly string[],
) {
  for (const name of names) {
    if (name === "dias") {
      await selectDia(user, container, 1);
      continue;
    }
    if (name === "turnos_dias") {
      // Un día elegido ya trae los tres turnos marcados; no hay nada que tocar.
      continue;
    }
    if (name === "capacidad") {
      await fillTodasLasCapacidades(user, container);
      continue;
    }
    if (name === "datos") {
      await fillDatos(user, container);
      continue;
    }
    const input = container.querySelector<HTMLInputElement>(`#file-${name}`);
    if (!input) throw new Error(`missing input for ${name}`);
    await user.upload(input, csvFile(name));
  }
}

/** Lee un File generado por el form: jsdom no implementa `File.text()`. */
function leerCsv(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

/** Completa todas las capacidades visibles: el archivo sólo se arma cuando no
 *  falta ninguna, y cada día aporta sus tres turnos. */
async function fillTodasLasCapacidades(
  user: ReturnType<typeof userEvent.setup>,
  container: HTMLElement,
  value = "100",
) {
  const inputs = container.querySelectorAll<HTMLInputElement>('[data-testid^="capacidad-row-"] input');
  if (inputs.length === 0) throw new Error("no hay filas de capacidad para completar");
  for (const input of inputs) {
    await user.clear(input);
    await user.type(input, value);
  }
}

/** Completa la capacidad del par (día, turno) indicado en "capacidad". */
async function fillCapacidad(
  user: ReturnType<typeof userEvent.setup>,
  container: HTMLElement,
  diaId: number,
  turnoId: number,
  value = "100",
) {
  const row = container.querySelector<HTMLElement>(`[data-testid="capacidad-row-${diaId}-${turnoId}"]`);
  if (!row) throw new Error(`missing capacidad row for día ${diaId} turno ${turnoId}`);
  const input = row.querySelector<HTMLInputElement>("input");
  if (!input) throw new Error(`missing capacidad input for día ${diaId} turno ${turnoId}`);
  await user.clear(input);
  await user.type(input, value);
}

/** Completa fac_cp y alta_co en "datos". */
async function fillDatos(
  user: ReturnType<typeof userEvent.setup>,
  container: HTMLElement,
  facCp = "0.8",
  altaCo = "40",
) {
  const row = container.querySelector<HTMLElement>('[data-testid="file-row-datos"]');
  if (!row) throw new Error("missing file-row-datos");
  const inputs = row.querySelectorAll<HTMLInputElement>("input");
  await user.clear(inputs[0]);
  await user.type(inputs[0], facCp);
  await user.clear(inputs[1]);
  await user.type(inputs[1], altaCo);
}

/** Selecciona un día del mes actualmente visible en el calendario de "dias". */
async function selectDia(user: ReturnType<typeof userEvent.setup>, container: HTMLElement, day: number) {
  const cell = container.querySelector<HTMLButtonElement>(`[data-testid="dia-cell-${day}"]`);
  if (!cell) throw new Error(`missing calendar cell for day ${day}`);
  await user.click(cell);
}

/** Invierte un turno del día (id calculado, no día del mes) en "turnos_dias".
 *  Ojo: los días nuevos vienen con los tres marcados, así que esto los apaga. */
async function selectTurno(
  user: ReturnType<typeof userEvent.setup>,
  container: HTMLElement,
  diaId: number,
  turnoLabel: "Mañana" | "Mediodía" | "Tarde",
) {
  const row = container.querySelector<HTMLElement>(`[data-testid="turno-row-${diaId}"]`);
  if (!row) throw new Error(`missing turno row for día ${diaId}`);
  const button = Array.from(row.querySelectorAll("button")).find((b) => b.textContent === turnoLabel);
  if (!button) throw new Error(`missing turno button "${turnoLabel}" for día ${diaId}`);
  await user.click(button);
}

/** Avanza del substep 1 (referencia, precargado) al substep 2 (trayectoria/previas/inscriptos/coincidencia/preasignaciones/profesores). */
async function goToOverlapSubstep(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() => expect(screen.getByRole("button", { name: /continuar/i })).toBeEnabled());
  await clickContinuar(user);
}

/** Avanza del substep 1 hasta el substep 3 (final), completando el substep 2 en el camino. */
async function goToCaseSubstep(user: ReturnType<typeof userEvent.setup>, container: HTMLElement) {
  await goToOverlapSubstep(user);
  await uploadFiles(user, container, SUBSTEP2_FILES);
  await clickContinuar(user);
}

describe("FileUploadForm", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    mockFetch(() => {
      throw new Error("unexpected fetch call in this test");
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("preloads the reference CSVs (unidades_curriculares, turnos, semestres, carreras) by default", async () => {
    render(<FileUploadForm onCaseCreated={vi.fn()} />);

    for (const name of REFERENCE_FILES) {
      const row = screen.getByTestId(`file-row-${name}`);
      await waitFor(() => expect(row).toHaveTextContent(`${name}.csv`));
    }
  });

  it("only shows each substep's own files", async () => {
    const user = userEvent.setup();
    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);

    for (const name of REFERENCE_FILES) {
      expect(screen.getByTestId(`file-row-${name}`)).toBeInTheDocument();
    }
    for (const name of [...SUBSTEP2_FILES, ...CASE_FILES]) {
      expect(screen.queryByTestId(`file-row-${name}`)).not.toBeInTheDocument();
    }

    await goToOverlapSubstep(user);

    for (const name of SUBSTEP2_FILES) {
      expect(screen.getByTestId(`file-row-${name}`)).toBeInTheDocument();
    }
    for (const name of [...REFERENCE_FILES, ...CASE_FILES]) {
      expect(screen.queryByTestId(`file-row-${name}`)).not.toBeInTheDocument();
    }

    await uploadFiles(user, container, SUBSTEP2_FILES);
    await clickContinuar(user);

    for (const name of CASE_FILES) {
      expect(screen.getByTestId(`file-row-${name}`)).toBeInTheDocument();
    }
    for (const name of [...REFERENCE_FILES, ...SUBSTEP2_FILES]) {
      expect(screen.queryByTestId(`file-row-${name}`)).not.toBeInTheDocument();
    }
  });

  it('ofrece "Ver archivo" en los CSV del paso 2, igual que en el paso 1', async () => {
    const user = userEvent.setup();
    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);

    await goToOverlapSubstep(user);
    // Sin archivo todavía no hay nada que ver.
    expect(screen.queryByRole("button", { name: /ver archivo/i })).not.toBeInTheDocument();

    await uploadFiles(user, container, SUBSTEP2_FILES);

    expect(screen.getAllByRole("button", { name: /ver archivo/i })).toHaveLength(
      SUBSTEP2_FILES.length,
    );
  });

  it("goes back a substep at a time with Atrás", async () => {
    const user = userEvent.setup();
    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);

    await goToCaseSubstep(user, container);
    expect(screen.getByTestId(`file-row-${CASE_FILES[0]}`)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /atrás/i }));
    for (const name of SUBSTEP2_FILES) {
      expect(screen.getByTestId(`file-row-${name}`)).toBeInTheDocument();
    }

    await user.click(screen.getByRole("button", { name: /atrás/i }));
    for (const name of REFERENCE_FILES) {
      expect(screen.getByTestId(`file-row-${name}`)).toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: /atrás/i })).not.toBeInTheDocument();
  });

  it("keeps the final submit disabled until all case files are selected, then enables it", async () => {
    const user = userEvent.setup();
    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);

    await goToCaseSubstep(user, container);
    expect(screen.getByRole("button", { name: /continuar/i })).toBeDisabled();

    await uploadFiles(user, container, CASE_FILES);

    expect(screen.getByRole("button", { name: /continuar/i })).toBeEnabled();
  });

  it("marks selected calendar days with a running id and reflects the count", async () => {
    const user = userEvent.setup();
    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);

    await goToCaseSubstep(user, container);

    const diasRow = screen.getByText("Días").closest("li");
    expect(diasRow).not.toBeNull();
    expect(diasRow).toHaveTextContent("sin días seleccionados");

    await selectDia(user, container, 1);
    expect(diasRow).toHaveTextContent("1 día(s) seleccionado(s)");
    expect(container.querySelector('[data-testid="dia-cell-1"]')).toHaveTextContent("1");

    await selectDia(user, container, 3);
    expect(diasRow).toHaveTextContent("2 día(s) seleccionado(s)");
    // Saltearse el 2 no saltea la numeración: el segundo día elegido es el 2,
    // aunque al modelo vaya con id 3 (ver el test de dias.csv más abajo).
    expect(container.querySelector('[data-testid="dia-cell-3"]')).toHaveTextContent("2");

    await selectDia(user, container, 8);
    expect(container.querySelector('[data-testid="dia-cell-8"]')).toHaveTextContent("3");
  });

  it("numera los días de corrido en pantalla pero manda los ids del modelo", async () => {
    const user = userEvent.setup();
    mockFetch(
      () =>
        new Response(JSON.stringify({ case_id: "abc123", created_at: "x", files_received: REQUIRED_FILES }), {
          status: 201,
        }),
    );

    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);
    await goToCaseSubstep(user, container);

    // Días 1 y 3 del mes: en pantalla son "Día 1" y "Día 2"...
    await selectDia(user, container, 1);
    await selectDia(user, container, 3);
    expect(container.querySelector('[data-testid="turno-row-1"]')).toHaveTextContent("Día 1");
    expect(container.querySelector('[data-testid="turno-row-3"]')).toHaveTextContent("Día 2");
    expect(container.querySelector('[data-testid="capacidad-row-3-1"]')).toHaveTextContent("Día 2");

    await fillTodasLasCapacidades(user, container);
    await clickContinuar(user);

    // ...pero a los CSV va el id que mide la distancia real (1 y 3), que es de
    // lo que depende la separación mínima del solver.
    const [, options] = vi.mocked(fetch).mock.calls.find(([input]) => input === "/api/cases")!;
    const body = options!.body as FormData;
    expect(await leerCsv(body.get("dias") as File)).toBe("id\n1\n3\n");
    expect(await leerCsv(body.get("turnos_dias") as File)).toContain("3,1");
    expect(await leerCsv(body.get("capacidad") as File)).toContain("3,1,100");
  });

  it("shows one turno row per selected día, dynamically, and toggles turnos on/off", async () => {
    const user = userEvent.setup();
    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);

    await goToCaseSubstep(user, container);

    expect(container.querySelector('[data-testid="turno-row-1"]')).not.toBeInTheDocument();

    await selectDia(user, container, 1);
    expect(container.querySelector('[data-testid="turno-row-1"]')).toBeInTheDocument();

    await selectDia(user, container, 3);
    expect(container.querySelector('[data-testid="turno-row-1"]')).toBeInTheDocument();
    expect(container.querySelector('[data-testid="turno-row-3"]')).toBeInTheDocument();

    const mananaButton = Array.from(
      container.querySelector('[data-testid="turno-row-1"]')!.querySelectorAll("button"),
    ).find((b) => b.textContent === "Mañana")!;

    // Un día nuevo trae los tres turnos marcados; el usuario saca los que no van.
    expect(mananaButton).toHaveAttribute("aria-pressed", "true");
    await user.click(mananaButton);
    expect(mananaButton).toHaveAttribute("aria-pressed", "false");
    await user.click(mananaButton);
    expect(mananaButton).toHaveAttribute("aria-pressed", "true");
  });

  it("«Aplicar» copia la capacidad por defecto a todos los turnos elegidos", async () => {
    const user = userEvent.setup();
    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);
    await goToCaseSubstep(user, container);

    // Sin días elegidos no hay turnos, así que no hay nada que aplicar.
    expect(container.querySelector("#capacidad-default")).not.toBeInTheDocument();

    // Dos días -> tres turnos cada uno, seis capacidades. Se saca una para
    // comprobar que "Aplicar" sólo toca los turnos que quedaron marcados.
    await selectDia(user, container, 1);
    await selectDia(user, container, 3);
    await selectTurno(user, container, 3, "Mediodía");

    const aplicar = screen.getByRole("button", { name: /^aplicar$/i });
    expect(aplicar).toBeDisabled();

    await user.type(container.querySelector<HTMLInputElement>("#capacidad-default")!, "2400");
    await user.click(aplicar);

    const pares = ["1-1", "1-2", "1-3", "3-1", "3-3"];
    const valores = () =>
      pares.map(
        (par) =>
          container.querySelector<HTMLInputElement>(`[data-testid="capacidad-row-${par}"] input`)!.value,
      );
    expect(valores()).toEqual(["2400", "2400", "2400", "2400", "2400"]);
    expect(container.querySelector('[data-testid="capacidad-row-3-2"]')).not.toBeInTheDocument();

    // Y después se corrige sólo el que difiere, sin perder los demás.
    await fillCapacidad(user, container, 1, 3, "1800");
    expect(valores()).toEqual(["2400", "2400", "1800", "2400", "2400"]);
  });

  it("la capacidad aplicada llega al CSV que se manda", async () => {
    const user = userEvent.setup();
    mockFetch(
      () =>
        new Response(JSON.stringify({ case_id: "abc123", created_at: "x", files_received: REQUIRED_FILES }), {
          status: 201,
        }),
    );

    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);
    await goToCaseSubstep(user, container);
    // Deja el día 1 con sus tres turnos en 100 y después los pisa con 2400.
    await uploadFiles(user, container, CASE_FILES);
    await user.type(container.querySelector<HTMLInputElement>("#capacidad-default")!, "2400");
    await user.click(screen.getByRole("button", { name: /^aplicar$/i }));
    await clickContinuar(user);

    const [, options] = vi.mocked(fetch).mock.calls.find(([input]) => input === "/api/cases")!;
    const enviado = (options!.body as FormData).get("capacidad") as File;
    expect(await leerCsv(enviado)).toBe(
      "id_dia,id_turno,capacidad\n1,1,2400\n1,2,2400\n1,3,2400\n",
    );
  });

  it("manda los valores por defecto de datos cuando el usuario no los toca", async () => {
    const user = userEvent.setup();
    mockFetch(
      () =>
        new Response(JSON.stringify({ case_id: "abc123", created_at: "x", files_received: REQUIRED_FILES }), {
          status: 201,
        }),
    );

    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);
    await goToCaseSubstep(user, container);
    // Todo el substep 3 menos "datos", que ya viene con 1 y 50.
    await uploadFiles(
      user,
      container,
      CASE_FILES.filter((name) => name !== "datos"),
    );
    await clickContinuar(user);

    const [, options] = vi.mocked(fetch).mock.calls.find(([input]) => input === "/api/cases")!;
    const enviado = (options!.body as FormData).get("datos") as File;
    expect(await leerCsv(enviado)).toBe("fac_cp,alta_co\n1,50\n");
  });

  it("muestra los campos de datos con nombres en castellano y sus valores por defecto", async () => {
    const user = userEvent.setup();
    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);
    await goToCaseSubstep(user, container);

    expect(screen.getByLabelText(/factor capacidad/i)).toHaveValue(1);
    expect(screen.getByLabelText(/límite alta coincidencia/i)).toHaveValue(50);

    // Y cada uno explica qué hace, para quien ve el formulario por primera vez.
    expect(
      screen.getByRole("button", { name: /qué es el factor de capacidad/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /qué es el límite de alta coincidencia/i }),
    ).toBeInTheDocument();
  });

  it("submits the case and calls onCaseCreated on success", async () => {
    const onCaseCreated = vi.fn();
    const user = userEvent.setup();
    mockFetch(
      () =>
        new Response(
          JSON.stringify({
            case_id: "abc123",
            created_at: "2026-09-20T00:00:00Z",
            files_received: REQUIRED_FILES,
          }),
          { status: 201 },
        ),
    );

    const { container } = render(<FileUploadForm onCaseCreated={onCaseCreated} />);
    await goToCaseSubstep(user, container);
    await uploadFiles(user, container, CASE_FILES);
    await clickContinuar(user);

    await waitFor(() => expect(onCaseCreated).toHaveBeenCalledWith("abc123"));
    const apiCall = vi.mocked(fetch).mock.calls.find(([input]) => input === "/api/cases");
    expect(apiCall).toBeDefined();
    const [, options] = apiCall!;
    expect(options?.method).toBe("POST");
    expect(options?.body).toBeInstanceOf(FormData);
  });

  it("shows per-file validation errors on a 422 response", async () => {
    const user = userEvent.setup();
    mockFetch(
      () =>
        new Response(
          JSON.stringify({
            error: "schema_validation_failed",
            details: [{ file: "datos", issue: "falta la columna 'alta_co'" }],
          }),
          { status: 422 },
        ),
    );

    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);
    await goToCaseSubstep(user, container);
    await uploadFiles(user, container, CASE_FILES);
    await clickContinuar(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/alta_co/);
  });

  it("goes back to the reference substep when the validation error is for a reference file", async () => {
    const user = userEvent.setup();
    mockFetch(
      () =>
        new Response(
          JSON.stringify({
            error: "schema_validation_failed",
            details: [{ file: "carreras", issue: "falta la columna 'codigo'" }],
          }),
          { status: 422 },
        ),
    );

    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);
    await goToCaseSubstep(user, container);
    await uploadFiles(user, container, CASE_FILES);
    await clickContinuar(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/codigo/);
    expect(screen.getByTestId("file-row-carreras")).toBeInTheDocument();
  });

  it("goes back to the overlap substep when the validation error is for an overlap file", async () => {
    const user = userEvent.setup();
    mockFetch(
      () =>
        new Response(
          JSON.stringify({
            error: "schema_validation_failed",
            details: [{ file: "previas", issue: "uc inexistente" }],
          }),
          { status: 422 },
        ),
    );

    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);
    await goToCaseSubstep(user, container);
    await uploadFiles(user, container, CASE_FILES);
    await clickContinuar(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/uc inexistente/);
    expect(screen.getByTestId("file-row-previas")).toBeInTheDocument();
  });

  it("shows a generic error for a network/server failure", async () => {
    const user = userEvent.setup();
    mockFetch(() => {
      throw new TypeError("Failed to fetch");
    });

    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);
    await goToCaseSubstep(user, container);
    await uploadFiles(user, container, CASE_FILES);
    await clickContinuar(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(/failed to fetch/i);
  });
  // --- Memoria de la app: los CSV que quedan como default para la próxima vez ---

  it("precarga el default guardado en vez del ejemplo de fábrica", async () => {
    mockFetch(
      () => {
        throw new Error("unexpected fetch call in this test");
      },
      { unidades_curriculares: "unidad_curricular,codigo\nFisica 3,1153\n" },
    );

    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);

    const row = await waitFor(() => {
      const el = container.querySelector<HTMLElement>("#file-unidades_curriculares")?.closest("li");
      if (!el?.textContent?.includes("unidades_curriculares.csv")) throw new Error("todavía no");
      return el;
    });
    // El default guardado no se ve en la fila (no hay chapita ni botón); lo que
    // lo demuestra es que el de fábrica no se pidió para ese archivo.
    const ejemplos = vi.mocked(fetch).mock.calls.map(([i]) => String(i));
    expect(ejemplos).not.toContain("/ejemplos_csv/unidades_curriculares.csv");
    expect(ejemplos).toContain("/ejemplos_csv/turnos.csv");
  });

  it("precarga un CSV del paso 2 si tiene default, y así deja de pedirlo", async () => {
    mockFetch(
      () => {
        throw new Error("unexpected fetch call in this test");
      },
      { inscriptos: "uc,inscriptos\n1153,100\n" },
    );

    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);
    const user = userEvent.setup();
    await goToOverlapSubstep(user);

    await waitFor(() => {
      const row = container.querySelector<HTMLElement>("#file-inscriptos")?.closest("li");
      expect(row).toHaveTextContent("inscriptos.csv");
    });
  });

  it("guarda como default el CSV que el usuario cambió, recién al crearse el caso", async () => {
    const user = userEvent.setup();
    const guardados: string[] = [];
    mockFetch((input) => {
      const url = String(input);
      if (url.startsWith("/api/defaults/")) {
        guardados.push(url.slice("/api/defaults/".length));
        return new Response(JSON.stringify({ nombre: "x", origen: "x.csv", guardado_en: "", bytes: 1 }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({ case_id: "abc123", created_at: "2026-09-20T00:00:00Z", files_received: REQUIRED_FILES }),
        { status: 201 },
      );
    });

    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);
    // Reemplaza un CSV de referencia precargado por uno propio.
    await waitFor(() => expect(container.querySelector("#file-carreras")).toBeTruthy());
    await user.upload(container.querySelector<HTMLInputElement>("#file-carreras")!, csvFile("carreras"));

    await goToCaseSubstep(user, container);
    // Todavía no se guardó nada: el caso no existe hasta el submit final.
    expect(guardados).toEqual([]);

    await uploadFiles(user, container, CASE_FILES);
    await clickContinuar(user);

    await waitFor(() => expect(guardados).toContain("carreras"));
    // Se guardan los que el usuario eligió a mano: el de referencia que
    // reemplazó y los seis del paso 2, que siempre los sube él.
    expect([...guardados].sort()).toEqual([...SUBSTEP2_FILES, "carreras"].sort());
    // Los de referencia que quedaron precargados no se vuelven a guardar.
    expect(guardados).not.toContain("turnos");
    expect(guardados).not.toContain("semestres");
    expect(guardados).not.toContain("unidades_curriculares");
  });

  it("no guarda ningún default si el caso fue rechazado", async () => {
    const user = userEvent.setup();
    const guardados: string[] = [];
    mockFetch((input) => {
      const url = String(input);
      if (url.startsWith("/api/defaults/")) {
        guardados.push(url);
        return new Response("{}", { status: 200 });
      }
      return new Response(
        JSON.stringify({
          error: "schema_validation_failed",
          details: [{ file: "datos", issue: "falta la columna 'alta_co'" }],
        }),
        { status: 422 },
      );
    });

    const { container } = render(<FileUploadForm onCaseCreated={vi.fn()} />);
    await waitFor(() => expect(container.querySelector("#file-carreras")).toBeTruthy());
    await user.upload(container.querySelector<HTMLInputElement>("#file-carreras")!, csvFile("carreras"));
    await goToCaseSubstep(user, container);
    await uploadFiles(user, container, CASE_FILES);
    await clickContinuar(user);

    await screen.findByText(/falta la columna/i);
    expect(guardados).toEqual([]);
  });

});
