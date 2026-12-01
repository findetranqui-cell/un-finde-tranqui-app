/**
 * UT-247 · Validación de los query params de los endpoints nuevos.
 *
 * Cubre los dos schemas que introdujo la HU:
 *   - periodoQuerySchema  → GET /api/compras-sugeridas/sugerencias
 *   - dashboardQuerySchema → GET /api/dashboard/productos-mas-vendidos
 *
 * Ambos se prueban con `safeParse` directo, sin levantar el handler. La idea
 * es congelar las reglas de fechas y límites en un lugar independiente del
 * resto, para que un cambio de frontend no las rompa silenciosamente.
 *
 * Las fechas se generan relativas a hoy para que el test no caduque nunca.
 */
import { describe, expect, it } from "vitest";
import { dashboardQuerySchema } from "@/modules/dashboard/dashboard.schema";
import { periodoQuerySchema } from "@/modules/compras-sugeridas/compras-sugeridas.schema";

const hoyISO = () => new Date().toLocaleDateString("en-CA");

const haceDias = (dias: number) => {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  return d.toLocaleDateString("en-CA");
};

describe("periodoQuerySchema (UT-247)", () => {
  it("acepta un periodo válido sin id_proveedor", () => {
    const r = periodoQuerySchema.safeParse({
      desde: haceDias(30),
      hasta: hoyISO(),
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.id_proveedor).toBeUndefined();
  });

  it("acepta un id_proveedor numérico y lo coerciona a number", () => {
    const r = periodoQuerySchema.safeParse({
      desde: haceDias(30),
      hasta: hoyISO(),
      id_proveedor: "7",
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.id_proveedor).toBe(7);
  });

  it("rechaza fechas con formato inválido", () => {
    const r = periodoQuerySchema.safeParse({ desde: "30-10-2026", hasta: hoyISO() });
    expect(r.success).toBe(false);
  });

  it("rechaza desde mayor que hasta", () => {
    const r = periodoQuerySchema.safeParse({
      desde: hoyISO(),
      hasta: haceDias(10),
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].message).toMatch(/mayor que la fecha hasta/i);
    }
  });

  it("rechaza una fecha hasta futura", () => {
    const manana = new Date();
    manana.setDate(manana.getDate() + 1);
    const r = periodoQuerySchema.safeParse({
      desde: haceDias(7),
      hasta: manana.toLocaleDateString("en-CA"),
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].message).toMatch(/no puede ser futura/i);
    }
  });

  it("rechaza un id_proveedor no numérico", () => {
    const r = periodoQuerySchema.safeParse({
      desde: haceDias(30),
      hasta: hoyISO(),
      id_proveedor: "abc",
    });
    expect(r.success).toBe(false);
  });

  it("rechaza un id_proveedor igual a cero", () => {
    const r = periodoQuerySchema.safeParse({
      desde: haceDias(30),
      hasta: hoyISO(),
      id_proveedor: "0",
    });
    expect(r.success).toBe(false);
  });
});

describe("dashboardQuerySchema (UT-247)", () => {
  it("usa limite=10 por defecto cuando no viene", () => {
    const r = dashboardQuerySchema.safeParse({
      desde: haceDias(30),
      hasta: hoyISO(),
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.limite).toBe(10);
  });

  it("acepta un limite explícito dentro del rango", () => {
    const r = dashboardQuerySchema.safeParse({
      desde: haceDias(30),
      hasta: hoyISO(),
      limite: "25",
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.limite).toBe(25);
  });

  it("rechaza limite=0 y limite>50", () => {
    const base = { desde: haceDias(30), hasta: hoyISO() };
    expect(dashboardQuerySchema.safeParse({ ...base, limite: "0" }).success).toBe(false);
    expect(dashboardQuerySchema.safeParse({ ...base, limite: "51" }).success).toBe(false);
  });

  it("rechaza desde > hasta y hasta futura, igual que el generador", () => {
    expect(
      dashboardQuerySchema.safeParse({ desde: hoyISO(), hasta: haceDias(1) }).success,
    ).toBe(false);
    const manana = new Date();
    manana.setDate(manana.getDate() + 1);
    expect(
      dashboardQuerySchema.safeParse({
        desde: haceDias(7),
        hasta: manana.toLocaleDateString("en-CA"),
      }).success,
    ).toBe(false);
  });
});
