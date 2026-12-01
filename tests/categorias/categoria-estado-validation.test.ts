/**
 * Fase 9 · Tests de validación para los cambios de estado de categoría.
 *
 * Cubre los dos schemas que se modificaron/crearon en la Fase 1:
 *   - `estadoCategoriaSchema`  → PATCH /api/categorias/:id
 *   - `categoriaUpdateSchema`  → PUT /api/categorias/:id (sin `estado`)
 *
 * Son tests puros de `safeParse`: no levantan el handler ni tocan Supabase.
 * Congelan las reglas de validación para que un cambio futuro en la UI del
 * modal compartido o en el endpoint no las rompa silenciosamente.
 */
import { describe, expect, it } from "vitest";
import { categoriaUpdateSchema, estadoCategoriaSchema } from "@/modules/categorias/categorias.schema";

describe("estadoCategoriaSchema (baja/reactivación)", () => {
  it("rechaza dar de baja sin motivo", () => {
    const r = estadoCategoriaSchema.safeParse({ estado: "inactivo" });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0]?.path).toEqual(["motivo"]);
      expect(r.error.issues[0]?.message).toMatch(/al menos 5 caracteres/i);
    }
  });

  it("rechaza un motivo con menos de 5 caracteres", () => {
    const r = estadoCategoriaSchema.safeParse({ estado: "inactivo", motivo: "abc" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.path).toEqual(["motivo"]);
  });

  it("acepta un motivo predefinido al dar de baja", () => {
    const r = estadoCategoriaSchema.safeParse({
      estado: "inactivo",
      motivo: "Categoría obsoleta",
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.motivo).toBe("Categoría obsoleta");
  });

  it("acepta texto libre cuando el usuario elige 'Otros'", () => {
    const r = estadoCategoriaSchema.safeParse({
      estado: "inactivo",
      motivo: "Ya no vendemos esta familia de productos",
    });
    expect(r.success).toBe(true);
  });

  it("permite reactivar sin motivo (motivo queda vacío)", () => {
    const r = estadoCategoriaSchema.safeParse({ estado: "activo" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.motivo).toBe("");
  });

  it("permite reactivar incluso con un motivo largo (se ignora en backend)", () => {
    const r = estadoCategoriaSchema.safeParse({
      estado: "activo",
      motivo: "Este motivo no se usa al reactivar",
    });
    expect(r.success).toBe(true);
  });

  it("rechaza un motivo de más de 255 caracteres", () => {
    const r = estadoCategoriaSchema.safeParse({
      estado: "inactivo",
      motivo: "x".repeat(256),
    });
    expect(r.success).toBe(false);
  });

  it("rechaza un estado fuera del enum", () => {
    const r = estadoCategoriaSchema.safeParse({ estado: "archivada" });
    expect(r.success).toBe(false);
  });
});

describe("categoriaUpdateSchema (PUT sin estado)", () => {
  it("acepta nombre y descripción", () => {
    const r = categoriaUpdateSchema.safeParse({
      nombre: "Vino",
      descripcion: "Vinos tintos, blancos y rosados",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data).toHaveProperty("nombre", "Vino");
      expect(r.data).toHaveProperty("descripcion", "Vinos tintos, blancos y rosados");
    }
  });

  it("acepta descripción vacía y la normaliza a null", () => {
    const r = categoriaUpdateSchema.safeParse({ nombre: "Vino", descripcion: "" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.descripcion).toBeNull();
  });

  it("ignora `estado` aunque el cliente lo envíe (el campo no existe en el schema)", () => {
    const r = categoriaUpdateSchema.safeParse({
      nombre: "Vino",
      descripcion: null,
      estado: "inactivo", // debe ser descartado
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).not.toHaveProperty("estado");
  });

  it("rechaza nombre vacío", () => {
    const r = categoriaUpdateSchema.safeParse({ nombre: "" });
    expect(r.success).toBe(false);
  });

  it("rechaza nombre de un solo carácter", () => {
    const r = categoriaUpdateSchema.safeParse({ nombre: "A" });
    expect(r.success).toBe(false);
  });

  it("rechaza descripción de más de 500 caracteres", () => {
    const r = categoriaUpdateSchema.safeParse({
      nombre: "Vino",
      descripcion: "x".repeat(501),
    });
    expect(r.success).toBe(false);
  });
});
