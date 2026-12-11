/**
 * UT-247 · GET /api/compras-sugerencias/sugerencias
 *
 * Dos modos del endpoint:
 *   - sin id_proveedor → RPC proveedores_con_sugerencias
 *   - con id_proveedor → RPC sugerencias_compra
 *
 * Solo se sustituyen las dependencias externas (sesión y cliente Supabase).
 * La validación Zod (`validarPeriodo`) se ejecuta de verdad, igual que la
 * lógica del handler y la normalización de datos (bigint/numeric → number).
 *
 * Se mockea `@/db/supabase/backend` (y no el módulo de dominio) para que el
 * test ejercite también `compras-sugeridas.ts` de punta a punta.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { authMockAdmin, usuarioTablaMock } from "../auth-mock";

const mocks = vi.hoisted(() => ({
  clienteSesionBackend: vi.fn(),
}));

vi.mock("@/db/supabase/backend", () => ({
  clienteSesionBackend: mocks.clienteSesionBackend,
  clienteBackend: mocks.clienteSesionBackend,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { GET } = await import("@/app/api/compras-sugeridas/sugerencias/route");

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------
const hoyISO = () => new Date().toLocaleDateString("en-CA");
const haceDias = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString("en-CA");
};

function peticion(query: Record<string, string | number>) {
  const qs = new URLSearchParams(
    Object.entries(query).map(([k, v]) => [k, String(v)]),
  );
  return new NextRequest(`http://localhost/api/compras-sugeridas/sugerencias?${qs}`);
}

type OpcionesRpc = {
  error?: { code?: string; message: string } | null;
  data?: unknown[];
};

function setupCliente(opciones: OpcionesRpc = {}) {
  const llamadas: { fn: string; args: Record<string, unknown> }[] = [];
  const cliente = {
    auth: authMockAdmin,
    from: (tabla: string) => (tabla === "usuario" ? usuarioTablaMock() : {}),
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      llamadas.push({ fn, args });
      if (opciones.error) return { data: null, error: opciones.error };
      return { data: opciones.data ?? [], error: null };
    }),
  };
  return { cliente, llamadas };
}

const periodoValido = { desde: haceDias(30), hasta: hoyISO() };

beforeEach(() => {
  mocks.clienteSesionBackend.mockReset();
});

// -----------------------------------------------------------------------------
// Validación de parámetros
// -----------------------------------------------------------------------------
describe("GET /api/compras-sugeridas/sugerencias — validación", () => {
  it("400 si falta la fecha desde", async () => {
    const res = await GET(peticion({ hasta: hoyISO() }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/desde/i);
    expect(mocks.clienteSesionBackend).not.toHaveBeenCalled();
  });

  it("400 si la fecha desde es mayor que hasta", async () => {
    const res = await GET(peticion({ desde: hoyISO(), hasta: haceDias(5) }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/mayor que la fecha hasta/i);
    expect(mocks.clienteSesionBackend).not.toHaveBeenCalled();
  });

  it("400 si la fecha hasta es futura", async () => {
    const manana = new Date();
    manana.setDate(manana.getDate() + 1);
    const res = await GET(
      peticion({ desde: haceDias(7), hasta: manana.toLocaleDateString("en-CA") }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/no puede ser futura/i);
  });
});

// -----------------------------------------------------------------------------
// Autenticación
// -----------------------------------------------------------------------------
describe("GET /api/compras-sugeridas/sugerencias — sesión", () => {
  it("401 cuando no hay sesión", async () => {
    mocks.clienteSesionBackend.mockResolvedValue({
      ok: false,
      status: 401,
      error: "Debes iniciar sesión",
    });

    const res = await GET(peticion(periodoValido));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe("Debes iniciar sesión");
  });
});

// -----------------------------------------------------------------------------
// Modo proveedores (sin id_proveedor)
// -----------------------------------------------------------------------------
describe("GET /api/compras-sugerencias/sugerencias — proveedores", () => {
  it("llama a proveedores_con_sugerencias y normaliza productos_count", async () => {
    const { cliente, llamadas } = setupCliente({
      data: [
        { id_proveedor: 1, nombre: "Distribuidora Santa Rita SAC", productos_count: "3" },
        { id_proveedor: 2, nombre: "Licores del Sur EIRL", productos_count: 1 },
      ],
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await GET(peticion(periodoValido));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].fn).toBe("proveedores_con_sugerencias");
    expect(llamadas[0].args).toEqual({
      p_desde: periodoValido.desde,
      p_hasta: periodoValido.hasta,
    });
    expect(json.data).toEqual([
      { id_proveedor: 1, nombre: "Distribuidora Santa Rita SAC", productos_count: 3 },
      { id_proveedor: 2, nombre: "Licores del Sur EIRL", productos_count: 1 },
    ]);
  });

  it("devuelve lista vacía sin tocar el endpoint de productos", async () => {
    const { cliente, llamadas } = setupCliente({ data: [] });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await GET(peticion(periodoValido));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: [] });
    expect(llamadas[0].fn).toBe("proveedores_con_sugerencias");
  });
});

// -----------------------------------------------------------------------------
// Modo productos (con id_proveedor)
// -----------------------------------------------------------------------------
describe("GET /api/compras-sugerencias/sugerencias — productos", () => {
  it("llama a sugerencias_compra y normaliza bigint/numeric", async () => {
    const { cliente, llamadas } = setupCliente({
      data: [
        {
          id_producto: 12,
          nombre: "Tabernero Borgoña",
          capacidad: "750 ml",
          stock_actual: 5,
          stock_minimo: 24,
          cantidad_vendida: "61",
          cantidad_sugerida: "80",
          precio_compra: "14.00",
        },
      ],
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await GET(peticion({ ...periodoValido, id_proveedor: 3 }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(llamadas[0].fn).toBe("sugerencias_compra");
    expect(llamadas[0].args).toEqual({
      p_desde: periodoValido.desde,
      p_hasta: periodoValido.hasta,
      p_id_proveedor: 3,
    });
    expect(json.data).toEqual([
      {
        id_producto: 12,
        nombre: "Tabernero Borgoña",
        capacidad: "750 ml",
        stock_actual: 5,
        stock_minimo: 24,
        cantidad_vendida: 61,
        cantidad_sugerida: 80,
        precio_compra: 14,
      },
    ]);
  });

  it("400 si la RPC lanza P0001 (proveedor inactivo, por ejemplo)", async () => {
    const { cliente } = setupCliente({
      error: { code: "P0001", message: "El proveedor no existe o está inactivo" },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await GET(peticion({ ...periodoValido, id_proveedor: 99 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("El proveedor no existe o está inactivo");
  });

  it("500 genérico si la RPC no existe (migración sin aplicar)", async () => {
    const { cliente } = setupCliente({
      error: { code: "PGRST202", message: "Could not find the function" },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await GET(peticion({ ...periodoValido, id_proveedor: 1 }));
    expect(res.status).toBe(500);
    const body = await res.json();
    // No debe filtrar detalles técnicos al cliente.
    expect(body.error).not.toMatch(/PGRST202|Could not find/i);
    expect(body.error).toMatch(/no está disponible/i);
  });
});
