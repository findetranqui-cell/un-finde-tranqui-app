import { describe, expect, it } from "vitest";
import { MENSAJE_MERMA_MOTIVO, MENSAJE_MERMA_SOLO_SALIDAS, MOTIVOS_MERMA, mermaSchema } from "@/modules/mermas/mermas.schema";
import { codigoMerma } from "@/shared/utils";

const mensajes = (input: unknown) => {
  const r = mermaSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe("Registrar merma: validación del documento", () => {
  it("usa los motivos de la historia de usuario", () => {
    expect([...MOTIVOS_MERMA]).toEqual(["Dañado", "Vencido", "Robo", "Merma Desconocida"]);
  });

  it("acepta varios productos con su motivo", () => {
    const r = mermaSchema.safeParse({
      items: [
        { id_producto: 1, cantidad: 2, motivo: "Dañado" },
        { id_producto: 2, cantidad: 1, motivo: "Robo" },
      ],
      observaciones: "Caja caída en almacén",
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.items).toHaveLength(2);
  });

  it("ignora las filas con ajuste 0 para no generar líneas vacías en el Kardex", () => {
    const r = mermaSchema.safeParse({
      items: [
        { id_producto: 1, cantidad: 0, motivo: "" },
        { id_producto: 2, cantidad: 3, motivo: "Vencido" },
      ],
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.items).toEqual([{ id_producto: 2, cantidad: 3, motivo: "Vencido" }]);
  });

  it("exige un motivo para cada producto afectado", () => {
    expect(mensajes({ items: [{ id_producto: 1, cantidad: 2, motivo: "" }] })).toContain(MENSAJE_MERMA_MOTIVO);
  });

  it("rechaza motivos fuera de la lista", () => {
    expect(mensajes({ items: [{ id_producto: 1, cantidad: 2, motivo: "Botella rota" }] })).toContain(
      MENSAJE_MERMA_MOTIVO,
    );
  });

  it("no permite ingresos de stock (solo salidas)", () => {
    expect(mensajes({ items: [{ id_producto: 1, cantidad: -2, motivo: "Dañado" }] })).toContain(
      MENSAJE_MERMA_SOLO_SALIDAS,
    );
  });

  it("rechaza cantidades decimales", () => {
    expect(mermaSchema.safeParse({ items: [{ id_producto: 1, cantidad: 1.5, motivo: "Dañado" }] }).success).toBe(false);
  });

  it("requiere al menos un producto con unidades a mermar", () => {
    expect(mensajes({ items: [] })).toContain("Agrega al menos un producto con unidades a mermar");
    expect(mensajes({ items: [{ id_producto: 1, cantidad: 0, motivo: "" }] })).toContain(
      "Agrega al menos un producto con unidades a mermar",
    );
  });

  it("no permite repetir el mismo producto", () => {
    expect(
      mensajes({
        items: [
          { id_producto: 1, cantidad: 1, motivo: "Dañado" },
          { id_producto: 1, cantidad: 2, motivo: "Robo" },
        ],
      }),
    ).toContain("No se puede repetir el mismo producto");
  });

  it("formatea el código del documento", () => {
    expect(codigoMerma(12)).toBe("MER-000012");
  });
});
