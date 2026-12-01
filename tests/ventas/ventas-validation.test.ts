import { describe, expect, it } from "vitest";
import { crearVentaSchema, validarRucPeruano, ventaSchema } from "@/modules/ventas/ventas.schema";

const base = {
  tipo_doc_cliente: "",
  cliente_documento: "",
  cliente_nombre: "",
  forma_pago: "efectivo" as const,
  observacion: "",
  items: [{ id_producto: 1, cantidad: 1, precio_unitario: 42, descuento_pct: 0 }],
};

describe("validación de ventas", () => {
  it("normaliza Cliente Vario sin documento", () => {
    const resultado = ventaSchema.safeParse(base);
    expect(resultado.success).toBe(true);
    if (resultado.success) expect(resultado.data.tipo_doc_cliente).toBeNull();
  });

  it("acepta el texto visible Cliente Vario y lo normaliza", () => {
    const resultado = ventaSchema.safeParse({ ...base, tipo_doc_cliente: "Cliente Vario" });
    expect(resultado.success).toBe(true);
    if (resultado.success) expect(resultado.data.tipo_doc_cliente).toBeNull();
  });

  it("acepta el valor null que envía el formulario después de normalizar", () => {
    const resultado = ventaSchema.safeParse({ ...base, tipo_doc_cliente: null });
    expect(resultado.success).toBe(true);
    if (resultado.success) expect(resultado.data.tipo_doc_cliente).toBeNull();
  });

  it("acepta campos de cliente null ya normalizados por el formulario", () => {
    const resultado = ventaSchema.safeParse({
      ...base,
      tipo_doc_cliente: null,
      cliente_documento: null,
      cliente_nombre: null,
    });
    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data.cliente_documento).toBe("");
      expect(resultado.data.cliente_nombre).toBe("");
    }
  });

  it("valida el dígito verificador del RUC peruano", () => {
    expect(validarRucPeruano("20131312955")).toBeNull();
    expect(validarRucPeruano("20131312954")).toMatch(/verificador/);
  });

  it("rechaza una cantidad mayor al stock disponible", () => {
    const schema = crearVentaSchema([{ id_producto: 1, nombre: "Pisco", stock_actual: 2 }]);
    const resultado = schema.safeParse({ ...base, items: [{ ...base.items[0], cantidad: 3 }] });
    expect(resultado.success).toBe(false);
    if (!resultado.success) expect(resultado.error.issues[0]?.message).toMatch(/Solo hay 2/);
  });
});
