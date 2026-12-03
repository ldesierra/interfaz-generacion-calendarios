import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./modal";

function abrir(onClose = vi.fn()) {
  const utils = render(
    <Modal title="Agregar modificación" onClose={onClose}>
      <input aria-label="campo" />
    </Modal>,
  );
  return { onClose, ...utils };
}

describe("Modal", () => {
  it("cierra con la X", async () => {
    const user = userEvent.setup();
    const { onClose } = abrir();
    await user.click(screen.getByRole("button", { name: /cerrar/i }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("cierra al hacer click afuera", async () => {
    const user = userEvent.setup();
    const { onClose, container } = abrir();
    await user.click(container.firstElementChild as HTMLElement);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("cierra con Escape", async () => {
    const user = userEvent.setup();
    const { onClose } = abrir();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("no cierra al hacer click adentro", async () => {
    const user = userEvent.setup();
    const { onClose } = abrir();
    await user.click(screen.getByRole("dialog"));
    await user.click(screen.getByLabelText("campo"));
    await user.type(screen.getByLabelText("campo"), "algo");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("no cierra si el gesto empieza adentro y termina en el telón", async () => {
    // Pasa al seleccionar texto de un input y soltar el mouse fuera: cerrar ahí
    // tiraría abajo el formulario a medio llenar.
    const { onClose, container } = abrir();
    const dialog = screen.getByRole("dialog");
    const telon = container.firstElementChild as HTMLElement;
    // El navegador, cuando el gesto empieza adentro y termina afuera, manda el
    // `click` al ancestro común: el telón. Por eso el cierre escucha
    // `mousedown` y no `click`; jsdom no sintetiza ese click solo, así que acá
    // se despacha a mano o la prueba pasaría igual con `onClick`.
    dialog.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    telon.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    telon.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onClose).not.toHaveBeenCalled();
  });
});
