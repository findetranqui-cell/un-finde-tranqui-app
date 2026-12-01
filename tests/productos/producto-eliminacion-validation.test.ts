import { describe, expect, it } from "vitest";
import { eliminarProductoSchema } from "@/modules/productos/productos.schema";

describe("eliminarProductoSchema (UT-357)", () => {
  it("acepta un motivo válido y lo recorta", () => {
    const resultado = eliminarProductoSchema.safeParse({
      motivo: "  Producto descontinuado  ",
    });

    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data.motivo).toBe("Producto descontinuado");
    }
  });

  it("rechaza un motivo vacío", () => {
    expect(eliminarProductoSchema.safeParse({ motivo: "" }).success).toBe(false);
  });

  it("rechaza un motivo de menos de cinco caracteres", () => {
    expect(eliminarProductoSchema.safeParse({ motivo: "mal" }).success).toBe(false);
  });

  it("rechaza motivos mayores a 255 caracteres", () => {
    expect(eliminarProductoSchema.safeParse({ motivo: "x".repeat(256) }).success).toBe(false);
  });
});
