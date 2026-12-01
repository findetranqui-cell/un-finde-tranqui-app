import { describe, expect, it } from "vitest";
import { estadoProductoSchema } from "@/modules/productos/productos.schema";

describe("estadoProductoSchema (UT-248)", () => {
  it("exige un motivo al dar de baja un producto", () => {
    const resultado = estadoProductoSchema.safeParse({ estado: "inactivo" });

    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues[0]?.path).toEqual(["motivo"]);
    }
  });

  it("permite reactivar sin motivo", () => {
    const resultado = estadoProductoSchema.safeParse({ estado: "activo" });

    expect(resultado.success).toBe(true);
    if (resultado.success) expect(resultado.data.motivo).toBe("");
  });

  it("acepta una baja con motivo suficiente", () => {
    const resultado = estadoProductoSchema.safeParse({
      estado: "inactivo",
      motivo: "Producto descontinuado",
    });

    expect(resultado.success).toBe(true);
  });
});
