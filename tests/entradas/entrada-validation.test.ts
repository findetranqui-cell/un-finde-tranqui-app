import { describe, expect, it } from "vitest";
import { entradaSchema } from "@/modules/entradas/entrada-validation";

const base = {
  id_proveedor: 1,
  tipo_documento: "factura" as const,
  serie: "F001",
  numero: "",
  fecha_documento: "2026-10-09",
  igv: 18,
  items: [{ id_producto: 1, cantidad: 2, precio_compra: 10.5 }],
};

describe("validación de compras", () => {
  it("acepta una compra con varias líneas y calcula la forma de entrada", () => {
    const resultado = entradaSchema.safeParse({
      ...base,
      items: [
        { id_producto: 1, cantidad: 2, precio_compra: 10.5 },
        { id_producto: 2, cantidad: 4, precio_compra: 3.25 },
      ],
    });
    expect(resultado.success).toBe(true);
  });

  it("rechaza productos repetidos y números manuales", () => {
    const resultado = entradaSchema.safeParse({
      ...base,
      numero: "0001",
      items: [
        { id_producto: 1, cantidad: 1, precio_compra: 10 },
        { id_producto: 1, cantidad: 2, precio_compra: 10 },
      ],
    });
    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues.map((issue) => issue.message).join(" ")).toMatch(/repitas|automáticamente/);
    }
  });

  it("rechaza fechas futuras", () => {
    const resultado = entradaSchema.safeParse({ ...base, fecha_documento: "2999-01-01" });
    expect(resultado.success).toBe(false);
  });
});
