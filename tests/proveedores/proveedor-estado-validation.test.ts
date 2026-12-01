import { describe, expect, it } from "vitest";
import { estadoProveedorSchema } from "@/modules/proveedores/proveedores.schema";

describe("estadoProveedorSchema", () => {
  it("exige un motivo al dar de baja", () => {
    expect(estadoProveedorSchema.safeParse({ estado: "inactivo" }).success).toBe(false);
  });

  it("permite reactivar sin motivo", () => {
    expect(estadoProveedorSchema.safeParse({ estado: "activo" }).success).toBe(true);
  });

  it("acepta una baja con motivo válido", () => {
    const resultado = estadoProveedorSchema.safeParse({ estado: "inactivo", motivo: "Proveedor suspendido" });
    expect(resultado.success).toBe(true);
  });
});
