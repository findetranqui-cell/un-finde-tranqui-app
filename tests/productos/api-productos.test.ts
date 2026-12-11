/**
 * UT-56: pruebas del endpoint de productos (/api/productos).
 *
 * Se simula Supabase para no escribir en la base real. Se verifica:
 *  - que los datos inválidos se rechacen con 400 (reglas de negocio con Zod),
 *  - que sin sesión se responda 401,
 *  - que un producto válido se inserte en la tabla "producto" con los datos correctos.
 *
 * Correr con: npm test
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { usuarioTablaMock } from "../auth-mock";

// ---- Simulación de Supabase -------------------------------------------------
const insertados: Record<string, unknown[]> = {};
let sesionActiva = true;

function tabla(nombre: string) {
  if (nombre === "usuario") return usuarioTablaMock();
  if (nombre === "proveedor") {
    return {
      select: () => ({
        in: () => ({
          eq: async () => ({ data: [{ id_proveedor: 1 }], error: null }),
        }),
      }),
    };
  }
  return {
    insert(filas: unknown) {
      (insertados[nombre] ??= []).push(...(Array.isArray(filas) ? filas : [filas]));
      return {
        select: () => ({ single: async () => ({ data: { id_producto: 99 }, error: null }) }),
        then: (ok: (v: unknown) => void) => ok({ error: null }),
      };
    },
    delete: () => ({ eq: async () => ({ error: null }) }),
  };
}

const clienteFalso = {
  from: tabla,
  auth: { getClaims: async () => ({ data: sesionActiva ? { claims: { email: "a@b.pe" } } : null }) },
};

vi.mock("@/db/supabase/config", () => ({
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_KEY: "test",
  supabaseConfigurado: true,
}));
vi.mock("@/db/supabase/server", () => ({ createClient: async () => clienteFalso }));
vi.mock("@/db/supabase/admin", () => ({ createAdminClient: () => null }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { POST } = await import("@/app/api/productos/route");

// ---- Helpers ----------------------------------------------------------------
const productoValido = {
  id_categoria: 1,
  nombre: "Malbec Reserva",
  marca: "Trapiche",
  capacidad: "750 ml",
  anada: 2021,
  estado: "activo",
  stock_actual: 10,
  stock_minimo: 5,
  precio_venta: 49.9,
  proveedores: [{ id_proveedor: 1, precio_compra: 30 }],
};

function peticion(body: unknown) {
  return new NextRequest("http://localhost/api/productos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  for (const k of Object.keys(insertados)) delete insertados[k];
  sesionActiva = true;
});

// ---- Pruebas ----------------------------------------------------------------
describe("POST /api/productos", () => {
  it("registra un producto válido y devuelve 201", async () => {
    const res = await POST(peticion(productoValido));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ data: { id_producto: 99 } });

    expect(insertados.producto).toHaveLength(1);
    expect(insertados.producto[0]).toMatchObject({ nombre: "Malbec Reserva", precio_venta: 49.9 });
    expect(insertados.producto[0]).toMatchObject({ stock_actual: 0 });
    expect(insertados.producto[0]).not.toHaveProperty("proveedores");
    expect(insertados.producto_proveedor[0]).toMatchObject({ id_producto: 99, id_proveedor: 1, precio_compra: 30 });
  });

  it("rechaza precio de venta 0 o negativo (400)", async () => {
    const res = await POST(peticion({ ...productoValido, precio_venta: 0 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/precio de venta/i);
    expect(insertados.producto).toBeUndefined();
  });

  it("rechaza stock con decimales (400)", async () => {
    const res = await POST(peticion({ ...productoValido, stock_actual: 2.5 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/entero/i);
  });

  it("rechaza si falta el nombre (400)", async () => {
    const res = await POST(peticion({ ...productoValido, nombre: "" }));
    expect(res.status).toBe(400);
  });

  it("rechaza un cuerpo que no es JSON (400)", async () => {
    const res = await POST(peticion("esto no es json"));
    expect(res.status).toBe(400);
  });

  it("responde 401 si no hay sesión iniciada", async () => {
    sesionActiva = false;
    const res = await POST(peticion(productoValido));
    expect(res.status).toBe(401);
    expect(insertados.producto).toBeUndefined();
  });
});
