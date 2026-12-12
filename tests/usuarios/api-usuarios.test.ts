import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ACTOR_ID = "00000000-0000-4000-8000-000000000001";
const TARGET_ID = "00000000-0000-4000-8000-000000000002";

const estadoMock = vi.hoisted(() => ({
  supabaseConfigurado: true,
  adminDisponible: true,
  emailCount: 0,
  perfilExistente: {
    id_usuario: "00000000-0000-4000-8000-000000000002",
    nombre: "Vendedor Uno",
    email: "vendedor1@unfindetranqui.pe",
    rol: "vendedor",
    estado: "activo",
  } as Record<string, unknown> | null,
  insertUsuarioError: null as { message: string; code?: string } | null,
  updateUsuarioError: null as { message: string; code?: string } | null,
}));

const spies = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  requerirPermiso: vi.fn(),
  getUsuarios: vi.fn(),
  getUsuario: vi.fn(),
  getMotivoBajaUsuario: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  updateUserById: vi.fn(),
  auditoriaInsert: vi.fn(),
  usuarioUpdateEq: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: spies.revalidatePath,
}));

vi.mock("@/db/supabase/config", () => ({
  get supabaseConfigurado() {
    return estadoMock.supabaseConfigurado;
  },
}));

vi.mock("@/integrations/email", () => ({
  verificarCorreo: async () => ({ valido: true, casilla: "existe" }),
}));

vi.mock("@/modules/auth/auth.guard", () => ({
  requerirPermiso: spies.requerirPermiso,
}));

vi.mock("@/modules/usuarios/usuarios.queries", () => ({
  getUsuarios: spies.getUsuarios,
  getUsuario: spies.getUsuario,
  getMotivoBajaUsuario: spies.getMotivoBajaUsuario,
}));

vi.mock("@/db/supabase/admin", () => ({
  createAdminClient: () => {
    if (!estadoMock.adminDisponible) return null;
    return {
      auth: {
        admin: {
          createUser: spies.createUser,
          deleteUser: spies.deleteUser,
          updateUserById: spies.updateUserById,
        },
      },
      from: (tabla: string) => {
        if (tabla === "auditoria") {
          return {
            insert: spies.auditoriaInsert,
          };
        }
        return {
          select: () => ({
            ilike: async () => ({ count: estadoMock.emailCount, error: null }),
            eq: () => ({
              maybeSingle: async () => ({ data: estadoMock.perfilExistente, error: null }),
            }),
          }),
          insert: async () => ({ error: estadoMock.insertUsuarioError }),
          update: (payload: Record<string, unknown>) => ({
            eq: async (col: string, val: string) => {
              spies.usuarioUpdateEq(payload, col, val);
              return { error: estadoMock.updateUsuarioError };
            },
          }),
        };
      },
    };
  },
}));

import { GET, POST } from "@/app/api/usuarios/route";
import {
  DELETE,
  GET as GET_BY_ID,
  PATCH,
  PUT,
} from "@/app/api/usuarios/[id]/route";

function req(url: string, method: string, body?: unknown) {
  return new NextRequest(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function ctx(id: string) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  estadoMock.supabaseConfigurado = true;
  estadoMock.adminDisponible = true;
  estadoMock.emailCount = 0;
  estadoMock.perfilExistente = {
    id_usuario: TARGET_ID,
    nombre: "Vendedor Uno",
    email: "vendedor1@unfindetranqui.pe",
    rol: "vendedor",
    estado: "activo",
  };
  estadoMock.insertUsuarioError = null;
  estadoMock.updateUsuarioError = null;

  spies.requerirPermiso.mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      supabase: {},
      usuario: {
        id_usuario: ACTOR_ID,
        nombre: "Admin General",
        email: "admingeneral@unfindetranqui.pe",
        rol: "administrador_general",
      },
    },
  });
  spies.createUser.mockResolvedValue({
    data: { user: { id: TARGET_ID } },
    error: null,
  });
  spies.deleteUser.mockResolvedValue({ error: null });
  spies.updateUserById.mockResolvedValue({ error: null });
  spies.auditoriaInsert.mockResolvedValue({ error: null });
  spies.getUsuarios.mockResolvedValue([]);
  spies.getUsuario.mockResolvedValue(estadoMock.perfilExistente);
  spies.getMotivoBajaUsuario.mockResolvedValue(null);
});

describe("API /api/usuarios", () => {
  it("GET rechaza filtros inválidos con 400 y sin permiso con 403", async () => {
    const resEstado = await GET(req("http://localhost:3000/api/usuarios?estado=otro", "GET"));
    expect(resEstado.status).toBe(400);

    spies.requerirPermiso.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: "No tienes permiso para realizar esta operación",
    });
    const resAuth = await GET(req("http://localhost:3000/api/usuarios", "GET"));
    expect(resAuth.status).toBe(403);
  });

  it("POST devuelve 503 si falta SUPABASE_SERVICE_ROLE_KEY", async () => {
    estadoMock.adminDisponible = false;
    const res = await POST(
      req("http://localhost:3000/api/usuarios", "POST", {
        nombre: "Nuevo Vendedor",
        email: "nuevo@unfindetranqui.pe",
        rol: "vendedor",
        password: "password123",
      }),
    );

    expect(res.status).toBe(503);
  });

  it("POST devuelve 409 si el correo ya existe en public.usuario", async () => {
    estadoMock.emailCount = 1;
    const res = await POST(
      req("http://localhost:3000/api/usuarios", "POST", {
        nombre: "Duplicado",
        email: "vendedor1@unfindetranqui.pe",
        rol: "vendedor",
        password: "password123",
      }),
    );

    expect(res.status).toBe(409);
    expect(spies.createUser).not.toHaveBeenCalled();
  });

  it("POST crea usuario en Auth + perfil + auditoría y revalida /usuarios", async () => {
    const res = await POST(
      req("http://localhost:3000/api/usuarios", "POST", {
        nombre: "Lucía Salazar",
        email: "Lucia@UnFindeTranqui.pe",
        rol: "almacenero",
        password: "claveSegura1",
      }),
    );
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.data.id_usuario).toBe(TARGET_ID);
    expect(spies.createUser).toHaveBeenCalledWith({
      email: "lucia@unfindetranqui.pe",
      password: "claveSegura1",
      email_confirm: true,
      user_metadata: { nombre: "Lucía Salazar" },
    });
    expect(spies.auditoriaInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        tabla: "usuario",
        id_registro: null,
        id_registro_uuid: TARGET_ID,
        accion: "crear",
        id_usuario: ACTOR_ID,
      }),
    );
    expect(spies.revalidatePath).toHaveBeenCalledWith("/usuarios");
  });

  it("POST ejecuta rollback (deleteUser) si falla la inserción en public.usuario", async () => {
    estadoMock.insertUsuarioError = { message: "fallo de restricción", code: "23505" };

    const res = await POST(
      req("http://localhost:3000/api/usuarios", "POST", {
        nombre: "Lucía Salazar",
        email: "lucia@unfindetranqui.pe",
        rol: "vendedor",
        password: "claveSegura1",
      }),
    );

    expect(res.status).toBe(409);
    expect(spies.deleteUser).toHaveBeenCalledWith(TARGET_ID);
  });

  it("POST responde 201 en modo prueba cuando Supabase no está configurado", async () => {
    estadoMock.supabaseConfigurado = false;
    const res = await POST(
      req("http://localhost:3000/api/usuarios", "POST", {
        nombre: "Demo",
        email: "demo@unfindetranqui.pe",
        rol: "vendedor",
        password: "password123",
      }),
    );

    expect(res.status).toBe(201);
    expect(spies.createUser).not.toHaveBeenCalled();
  });
});

describe("API /api/usuarios/[id]", () => {
  it("GET rechaza UUID inválido con 400 y usuario inexistente con 404", async () => {
    const res400 = await GET_BY_ID(req("http://localhost:3000/api/usuarios/123", "GET"), ctx("123"));
    expect(res400.status).toBe(400);

    spies.getUsuario.mockResolvedValueOnce(null);
    const res404 = await GET_BY_ID(
      req(`http://localhost:3000/api/usuarios/${TARGET_ID}`, "GET"),
      ctx(TARGET_ID),
    );
    expect(res404.status).toBe(404);
  });

  it("PUT impide que el admin se quite su propio permiso de gestión", async () => {
    estadoMock.perfilExistente = {
      id_usuario: ACTOR_ID,
      nombre: "Admin General",
      email: "admingeneral@unfindetranqui.pe",
      rol: "administrador_general",
      estado: "activo",
    };

    const res = await PUT(
      req(`http://localhost:3000/api/usuarios/${ACTOR_ID}`, "PUT", {
        nombre: "Admin General",
        rol: "vendedor",
        password: "",
      }),
      ctx(ACTOR_ID),
    );

    expect(res.status).toBe(400);
    expect(spies.updateUserById).not.toHaveBeenCalled();
  });

  it("PUT actualiza nombre, rol y contraseña sin registrar la clave en auditoría", async () => {
    const res = await PUT(
      req(`http://localhost:3000/api/usuarios/${TARGET_ID}`, "PUT", {
        nombre: "Vendedor Actualizado",
        rol: "almacenero",
        password: "nuevaClave99",
      }),
      ctx(TARGET_ID),
    );

    expect(res.status).toBe(200);
    expect(spies.updateUserById).toHaveBeenCalledWith(TARGET_ID, {
      password: "nuevaClave99",
      user_metadata: { nombre: "Vendedor Actualizado" },
    });
    expect(spies.auditoriaInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        accion: "editar",
        id_registro_uuid: TARGET_ID,
        detalle: expect.objectContaining({
          rol_anterior: "vendedor",
          rol_nuevo: "almacenero",
          password_actualizada: true,
        }),
      }),
    );
  });

  it("PUT revierte perfil si falla la actualización en Supabase Auth", async () => {
    spies.updateUserById.mockResolvedValueOnce({
      error: { message: "Auth error", status: 500 },
    });

    const res = await PUT(
      req(`http://localhost:3000/api/usuarios/${TARGET_ID}`, "PUT", {
        nombre: "Cambio Fallido",
        rol: "almacenero",
        password: "nuevaClave99",
      }),
      ctx(TARGET_ID),
    );

    expect(res.status).toBe(500);
    expect(spies.usuarioUpdateEq).toHaveBeenCalledTimes(2);
    expect(spies.usuarioUpdateEq).toHaveBeenLastCalledWith(
      expect.objectContaining({ nombre: "Vendedor Uno", rol: "vendedor" }),
      "id_usuario",
      TARGET_ID,
    );
  });

  it("PATCH impide auto-baja, aplica ban_duration al dar de baja y lo retira al reactivar", async () => {
    const autoBaja = await PATCH(
      req(`http://localhost:3000/api/usuarios/${ACTOR_ID}`, "PATCH", {
        estado: "inactivo",
        motivo: "Prueba inválida",
      }),
      ctx(ACTOR_ID),
    );
    expect(autoBaja.status).toBe(400);

    const baja = await PATCH(
      req(`http://localhost:3000/api/usuarios/${TARGET_ID}`, "PATCH", {
        estado: "inactivo",
        motivo: "Fin de vínculo laboral",
      }),
      ctx(TARGET_ID),
    );
    expect(baja.status).toBe(200);
    expect(spies.updateUserById).toHaveBeenCalledWith(TARGET_ID, { ban_duration: "876000h" });

    estadoMock.perfilExistente = {
      id_usuario: TARGET_ID,
      nombre: "Vendedor Uno",
      email: "vendedor1@unfindetranqui.pe",
      rol: "vendedor",
      estado: "inactivo",
    };

    const reactivar = await PATCH(
      req(`http://localhost:3000/api/usuarios/${TARGET_ID}`, "PATCH", {
        estado: "activo",
        motivo: "",
      }),
      ctx(TARGET_ID),
    );
    expect(reactivar.status).toBe(200);
    expect(spies.updateUserById).toHaveBeenCalledWith(TARGET_ID, { ban_duration: "none" });
  });

  it("DELETE devuelve 405 Method Not Allowed", async () => {
    const res = await DELETE(
      req(`http://localhost:3000/api/usuarios/${TARGET_ID}`, "DELETE"),
      ctx(TARGET_ID),
    );
    expect(res.status).toBe(405);
  });
});