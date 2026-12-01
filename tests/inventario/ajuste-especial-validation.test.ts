/**
 * UT-35 · Validación de los schemas del ajuste especial multiproducto.
 *
 * Cubre `ajusteEspecialItemSchema` y `ajusteEspecialSchema` con `safeParse`
 * directo, sin levantar el handler. Congela las reglas de negocio que el
 * formulario y el endpoint comparten:
 *
 *   - CA 3: stock_fisico >= 0 con el mensaje literal del HU.
 *   - CA 4: motivo ∈ MOTIVOS_AJUSTE_ESPECIAL con el mensaje literal del HU.
 *   - CA 6: las filas con diferencia 0 son válidas (el backend las omite);
 *           el schema no las penaliza.
 *   - Sin duplicados de id_producto en el batch.
 *   - Límites: 1..200 filas, observación ≤ 500 caracteres.
 *
 * Correr con: pnpm test
 */
import { describe, expect, it } from "vitest";
import { MOTIVOS_AJUSTE_ESPECIAL, ajusteEspecialItemSchema, ajusteEspecialSchema } from "@/modules/inventario/inventario.schema";

// Mensajes literales exigidos por el HU (CA 3 y CA 4). Si alguien los
// cambia en `validations.ts`, este test lo detecta de inmediato.
const MSG_CA3 =
  "No se puede realizar un ajuste de salida mayor al stock registrado en el sistema";
const MSG_CA4 =
  "Debe seleccionar un motivo de ajuste válido para cada producto afectado";

const filaValida = {
  id_producto: 1,
  stock_fisico: 5,
  motivo: "Sobrante de Inventario" as const,
};

// =============================================================================
// Fila individual
// =============================================================================
describe("ajusteEspecialItemSchema", () => {
  it("acepta una fila válida", () => {
    const r = ajusteEspecialItemSchema.safeParse(filaValida);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.id_producto).toBe(1);
      expect(r.data.stock_fisico).toBe(5);
      expect(r.data.motivo).toBe("Sobrante de Inventario");
    }
  });

  it("acepta los tres motivos del catálogo formal (CA 4)", () => {
    for (const motivo of MOTIVOS_AJUSTE_ESPECIAL) {
      const r = ajusteEspecialItemSchema.safeParse({ ...filaValida, motivo });
      expect(r.success, `Motivo "${motivo}" debería ser válido`).toBe(true);
    }
  });

  it("acepta stock_fisico = 0 (salida hasta vaciar el stock)", () => {
    const r = ajusteEspecialItemSchema.safeParse({
      ...filaValida,
      stock_fisico: 0,
    });
    expect(r.success).toBe(true);
  });

  it("rechaza stock_fisico negativo con el mensaje del CA 3", () => {
    const r = ajusteEspecialItemSchema.safeParse({
      ...filaValida,
      stock_fisico: -1,
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0]?.path).toEqual(["stock_fisico"]);
      expect(r.error.issues[0]?.message).toBe(MSG_CA3);
    }
  });

  it("rechaza stock_fisico no entero", () => {
    const r = ajusteEspecialItemSchema.safeParse({
      ...filaValida,
      stock_fisico: 1.5,
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0]?.message).toMatch(/entero/i);
    }
  });

  it("rechaza stock_fisico no numérico", () => {
    const r = ajusteEspecialItemSchema.safeParse({
      ...filaValida,
      stock_fisico: "abc",
    });
    expect(r.success).toBe(false);
  });

  it("rechaza motivo vacío con el mensaje del CA 4", () => {
    const r = ajusteEspecialItemSchema.safeParse({ ...filaValida, motivo: "" });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0]?.path).toEqual(["motivo"]);
      expect(r.error.issues[0]?.message).toBe(MSG_CA4);
    }
  });

  it("rechaza motivo ausente con el mensaje del CA 4", () => {
    const { motivo: _omit, ...sinMotivo } = filaValida;
    void _omit;
    const r = ajusteEspecialItemSchema.safeParse(sinMotivo);
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0]?.message).toBe(MSG_CA4);
    }
  });

  it("rechaza un motivo fuera del catálogo con el mensaje del CA 4", () => {
    const r = ajusteEspecialItemSchema.safeParse({
      ...filaValida,
      motivo: "Otro",
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0]?.message).toBe(MSG_CA4);
    }
  });

  it("rechaza id_producto <= 0", () => {
    expect(
      ajusteEspecialItemSchema.safeParse({ ...filaValida, id_producto: 0 }).success,
    ).toBe(false);
    expect(
      ajusteEspecialItemSchema.safeParse({ ...filaValida, id_producto: -3 }).success,
    ).toBe(false);
  });

  it("rechaza id_producto no entero", () => {
    const r = ajusteEspecialItemSchema.safeParse({
      ...filaValida,
      id_producto: 1.5,
    });
    expect(r.success).toBe(false);
  });
});

// =============================================================================
// Payload batch
// =============================================================================
describe("ajusteEspecialSchema", () => {
  it("acepta un batch de dos productos distintos", () => {
    const r = ajusteEspecialSchema.safeParse({
      items: [
        { id_producto: 1, stock_fisico: 5, motivo: "Sobrante de Inventario" },
        {
          id_producto: 2,
          stock_fisico: 3,
          motivo: "Consumo Interno / Muestras",
        },
      ],
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.items).toHaveLength(2);
  });

  it("acepta observación opcional", () => {
    const r = ajusteEspecialSchema.safeParse({
      items: [filaValida],
      observacion: "Conteo trimestral",
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.observacion).toBe("Conteo trimestral");
  });

  it("acepta payload sin observación", () => {
    const r = ajusteEspecialSchema.safeParse({ items: [filaValida] });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.observacion).toBeUndefined();
  });

  it("rechaza items vacío", () => {
    const r = ajusteEspecialSchema.safeParse({ items: [] });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0]?.message).toMatch(/al menos un producto/i);
    }
  });

  it("rechaza más de 200 items", () => {
    const items = Array.from({ length: 201 }, (_, i) => ({
      id_producto: i + 1,
      stock_fisico: 1,
      motivo: "Sobrante de Inventario" as const,
    }));
    const r = ajusteEspecialSchema.safeParse({ items });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0]?.message).toMatch(/200/i);
    }
  });

  it("rechaza duplicados de id_producto y apunta a la fila exacta", () => {
    const r = ajusteEspecialSchema.safeParse({
      items: [
        { id_producto: 1, stock_fisico: 5, motivo: "Sobrante de Inventario" },
        { id_producto: 1, stock_fisico: 8, motivo: "Sobrante de Inventario" },
      ],
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const dup = r.error.issues.find((i) => i.message.includes("repetir"));
      expect(dup).toBeDefined();
      expect(dup?.path).toEqual(["items", 1, "id_producto"]);
    }
  });

  it("propaga el mensaje del CA 3 si un item tiene stock_fisico negativo", () => {
    const r = ajusteEspecialSchema.safeParse({
      items: [{ id_producto: 1, stock_fisico: -1, motivo: "Sobrante de Inventario" }],
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const issue = r.error.issues.find((i) => i.path.includes("stock_fisico"));
      expect(issue?.message).toBe(MSG_CA3);
    }
  });

  it("propaga el mensaje del CA 4 si un item no tiene motivo válido", () => {
    const r = ajusteEspecialSchema.safeParse({
      items: [{ id_producto: 1, stock_fisico: 5, motivo: "" }],
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const issue = r.error.issues.find((i) => i.path.includes("motivo"));
      expect(issue?.message).toBe(MSG_CA4);
    }
  });

  it("rechaza observación de más de 500 caracteres", () => {
    const r = ajusteEspecialSchema.safeParse({
      items: [filaValida],
      observacion: "x".repeat(501),
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0]?.message).toMatch(/500/);
    }
  });

  it("acepta stock_fisico igual al teórico (fila que el backend omitirá, CA 6)", () => {
    // El schema no conoce el teórico; solo valida forma. La regla de omitir
    // filas con diferencia 0 vive en la RPC. Este test protege que el schema
    // NO intente bloquear filas con stock_fisico = 0 u otro valor.
    const r = ajusteEspecialSchema.safeParse({
      items: [{ id_producto: 1, stock_fisico: 0, motivo: "Sobrante de Inventario" }],
    });
    expect(r.success).toBe(true);
  });
});