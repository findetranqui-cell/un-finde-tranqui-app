/**
 * UT-247 · GET /api/dashboard/productos-mas-vendidos
 *
 * Cubre:
 *   - validación de parámetros (fechas y límite);
 *   - 401 sin sesión;
 *   - 200 con datos, comprobando que la RPC recibe los argumentos correctos;
 *   - normalización de bigint/numeric (PostgREST los devuelve como string);
 *   - propagación del error de la RPC como 400 (P0001) o 500 (desconocido).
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

const { GET } = await import("@/app/api/dashboard/productos-mas-vendidos/route");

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
  return new NextRequest(
    `http://localhost/api/dashboard/productos-mas-vendidos?${qs}`,
  );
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

describe("GET /api/dashboard/productos-mas-vendidos — validación", () => {
  it("400 si las fechas no tienen formato ISO", async () => {
    const res = await GET(peticion({ desde: "hoy", hasta: hoyISO() }));
    expect(res.status).toBe(400);
    expect(mocks.clienteSesionBackend).not.toHaveBeenCalled();
  });

  it("400 si limite=0", async () => {
    const res = await GET(peticion({ ...periodoValido, limite: 0 }));
    expect(res.status).toBe(400);
  });

  it("400 si limite>50", async () => {
    const res = await GET(peticion({ ...periodoValido, limite: 51 }));
    expect(res.status).toBe(400);
  });
});

describe("GET /api/dashboard/productos-mas-vendidos — sesión", () => {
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

describe("GET /api/dashboard/productos-mas-vendidos — éxito", () => {
  it("llama a ventas_por_producto y normaliza los tipos", async () => {
    const { cliente, llamadas } = setupCliente({
      data: [
        {
          id_producto: 12,
          nombre: "Tabernero Borgoña",
          marca: "Tabernero",
          capacidad: "750 ml",
          cantidad_vendida: "61",
          stock_actual: 5,
          stock_minimo: 24,
          precio_venta: "22.50",
        },
        {
          id_producto: 7,
          nombre: "Pilsen Callao Six Pack",
          marca: "Pilsen",
          capacidad: "6 x 355 ml",
          cantidad_vendida: 40,
          stock_actual: 48,
          stock_minimo: 24,
          precio_venta: 27.9,
        },
      ],
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await GET(peticion(periodoValido));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(llamadas[0].fn).toBe("ventas_por_producto");
    expect(llamadas[0].args).toEqual({
      p_desde: periodoValido.desde,
      p_hasta: periodoValido.hasta,
      p_limite: 10, // default del schema
    });
    expect(json.data).toHaveLength(2);
    expect(json.data[0]).toMatchObject({
      id_producto: 12,
      cantidad_vendida: 61,
      precio_venta: 22.5,
    });
    expect(json.data[1].cantidad_vendida).toBe(40);
    expect(typeof json.data[1].precio_venta).toBe("number");
  });

  it("respeta el limite explícito del query", async () => {
    const { cliente, llamadas } = setupCliente({ data: [] });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    await GET(peticion({ ...periodoValido, limite: 25 }));
    expect(llamadas[0].args.p_limite).toBe(25);
  });

  it("devuelve { data: [] } si no hubo ventas en el periodo", async () => {
    const { cliente } = setupCliente({ data: [] });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await GET(peticion(periodoValido));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: [] });
  });
});

describe("GET /api/dashboard/productos-mas-vendidos — errores de la RPC", () => {
  it("400 si la RPC lanza P0001 con mensaje de dominio", async () => {
    const { cliente } = setupCliente({
      error: { code: "P0001", message: "El límite debe estar entre 1 y 50" },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await GET(peticion(periodoValido));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("El límite debe estar entre 1 y 50");
  });

  it("500 genérico si la función no existe (migración sin aplicar)", async () => {
    const { cliente } = setupCliente({
      error: { code: "PGRST202", message: "Could not find the function" },
    });
    mocks.clienteSesionBackend.mockResolvedValue({ ok: true, status: 200, data: cliente });

    const res = await GET(peticion(periodoValido));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).not.toMatch(/PGRST202|Could not find/i);
    expect(body.error).toMatch(/no está disponible/i);
  });
});
