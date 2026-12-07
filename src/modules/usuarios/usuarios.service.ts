/**
 * Reglas de negocio y sincronización Supabase Auth ↔ public.usuario.
 *
 * Toda operación de escritura exige un administrador validado previamente en la
 * API Route (`requerirPermiso("usuarios:gestionar")`) y utiliza `createAdminClient()`
 * (`SUPABASE_SERVICE_ROLE_KEY`) para operar sobre `auth.users` sin alterar la
 * sesión actual del administrador.
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/db/supabase/admin";
import { tienePermiso } from "@/modules/auth/permisos";
import type { EstadoGeneral } from "@/shared/types";
import type { Resultado } from "@/shared/utils/resultado";
import {
  actualizarUsuarioSchema,
  crearUsuarioSchema,
  estadoUsuarioSchema,
  usuarioIdSchema,
  type ActualizarUsuarioInput,
  type CrearUsuarioInput,
  type EstadoUsuarioInput,
} from "./usuarios.schema";
import type { RolUsuario, Usuario } from "./usuarios.types";

type ErrorValidacionIssue = { path: PropertyKey[]; message: string };

function errorValidacion(issues: ErrorValidacionIssue[]): Resultado<never> {
  return {
    ok: false,
    status: 400,
    error: issues[0]?.message ?? "Datos inválidos",
    detalles: issues.map((i) => ({
      campo: i.path.join("."),
      mensaje: i.message,
    })),
  };
}

export function validarUsuarioId(id: string): Resultado<string> {
  const parsed = usuarioIdSchema.safeParse(id);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? "ID de usuario inválido",
    };
  }
  return { ok: true, status: 200, data: parsed.data };
}

export function validarCrearUsuario(body: unknown): Resultado<CrearUsuarioInput> {
  const parsed = crearUsuarioSchema.safeParse(body);
  if (!parsed.success) return errorValidacion(parsed.error.issues);
  return { ok: true, status: 200, data: parsed.data };
}

export function validarActualizarUsuario(body: unknown): Resultado<ActualizarUsuarioInput> {
  const parsed = actualizarUsuarioSchema.safeParse(body);
  if (!parsed.success) return errorValidacion(parsed.error.issues);
  return { ok: true, status: 200, data: parsed.data };
}

export function validarEstadoUsuario(body: unknown): Resultado<EstadoUsuarioInput> {
  const parsed = estadoUsuarioSchema.safeParse(body);
  if (!parsed.success) return errorValidacion(parsed.error.issues);
  return { ok: true, status: 200, data: parsed.data };
}

function obtenerAdminClient(): Resultado<SupabaseClient> {
  const admin = createAdminClient();
  if (!admin) {
    return {
      ok: false,
      status: 503,
      error: "Falta configurar SUPABASE_SERVICE_ROLE_KEY en el servidor para gestionar usuarios",
    };
  }
  return { ok: true, status: 200, data: admin };
}

type ErrorAuth = { message?: string; code?: string; status?: number };
type ErrorBD = {
  message: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
};

function errorAuth(e: ErrorAuth, contexto: string): Resultado<never> {
  const mensaje = (e.message ?? "").toLowerCase();
  const codigo = (e.code ?? "").toLowerCase();

  console.error(
    `[usuarios:${contexto}:auth]`,
    JSON.stringify({ message: e.message, code: e.code, status: e.status }),
  );

  if (
    codigo === "email_exists" ||
    codigo === "user_already_exists" ||
    mensaje.includes("already been registered") ||
    mensaje.includes("already exists")
  ) {
    return {
      ok: false,
      status: 409,
      error: "Ya existe un usuario registrado con ese correo electrónico",
    };
  }
  if (codigo === "user_not_found" || e.status === 404) {
    return {
      ok: false,
      status: 404,
      error: "El usuario no existe en el sistema de autenticación",
    };
  }
  if (codigo === "weak_password" || mensaje.includes("password")) {
    return {
      ok: false,
      status: 400,
      error: "La contraseña no cumple con los requisitos mínimos de seguridad",
    };
  }
  if (codigo === "invalid_email" || codigo === "validation_failed") {
    return {
      ok: false,
      status: 400,
      error: "Los datos de acceso del usuario no son válidos",
    };
  }

  return {
    ok: false,
    status: 500,
    error: "No se pudo completar la operación de autenticación. Intenta nuevamente.",
  };
}

function errorBD(e: ErrorBD, contexto: string): Resultado<never> {
  console.error(
    `[usuarios:${contexto}:bd]`,
    JSON.stringify({ message: e.message, code: e.code, details: e.details, hint: e.hint }),
  );

  if (e.code === "23505") {
    return {
      ok: false,
      status: 409,
      error: "Ya existe un usuario registrado con ese correo electrónico",
    };
  }
  if (e.code === "42501" || e.message.toLowerCase().includes("row-level security")) {
    return {
      ok: false,
      status: 403,
      error: "No tienes permiso para realizar esta operación",
    };
  }
  if (e.code === "PGRST202" || e.code === "PGRST205" || e.code === "42P01") {
    return {
      ok: false,
      status: 500,
      error: "El servicio de usuarios no está disponible en este momento",
    };
  }

  return {
    ok: false,
    status: 500,
    error: "No se pudo completar la operación. Intenta nuevamente.",
  };
}

/**
 * Registra el evento en `public.auditoria` usando `id_registro_uuid` (Fase 1).
 * Si falla el registro de auditoría, solo se deja constancia en el log del servidor
 * para no desincronizar una operación ya confirmada entre Auth y `public.usuario`.
 */
async function registrarAuditoriaUsuario(
  admin: SupabaseClient,
  params: {
    idObjetivo: string;
    accion: "crear" | "editar" | "baja" | "reactivar";
    actorId: string;
    detalle: Record<string, unknown>;
  },
) {
  const { error } = await admin.from("auditoria").insert({
    tabla: "usuario",
    id_registro: null,
    id_registro_uuid: params.idObjetivo,
    accion: params.accion,
    id_usuario: params.actorId,
    detalle: params.detalle,
  });

  if (error) {
    console.error(
      "[usuarios:auditoria]",
      JSON.stringify({ message: error.message, code: error.code }),
    );
  }
}

async function emailDisponible(
  admin: SupabaseClient,
  email: string,
): Promise<Resultado<boolean>> {
  const patron = email.trim().replace(/[\\%_(),.]/g, "\\$&");
  const { count, error } = await admin
    .from("usuario")
    .select("id_usuario", { count: "exact", head: true })
    .ilike("email", patron);

  if (error) return errorBD(error, "emailDisponible");
  return { ok: true, status: 200, data: (count ?? 0) === 0 };
}

export async function crearUsuario(
  input: CrearUsuarioInput,
  actorId: string,
): Promise<Resultado<Usuario>> {
  const adminRes = obtenerAdminClient();
  if (!adminRes.ok) return adminRes;
  const admin = adminRes.data;

  // 1) Comprobación amable previa en public.usuario
  const disponible = await emailDisponible(admin, input.email);
  if (!disponible.ok) return disponible;
  if (!disponible.data) {
    return {
      ok: false,
      status: 409,
      error: "Ya existe un usuario registrado con ese correo electrónico",
    };
  }

  // 2) Crear cuenta en Supabase Auth (confirmada al instante, sin correo previo)
  const { data: authData, error: errAuth } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { nombre: input.nombre },
  });

  if (errAuth) return errorAuth(errAuth, "crearUsuario");
  const userId = authData.user?.id;
  if (!userId) {
    return {
      ok: false,
      status: 500,
      error: "Supabase Auth no devolvió el identificador del usuario creado",
    };
  }

  // 3) Crear perfil y asignar rol en public.usuario
  const { error: errPerfil } = await admin.from("usuario").insert({
    id_usuario: userId,
    nombre: input.nombre,
    email: input.email,
    rol: input.rol,
    estado: "activo",
  });

  if (errPerfil) {
    // Rollback compensatorio: evita dejar cuentas huérfanas en auth.users
    const { error: errRollback } = await admin.auth.admin.deleteUser(userId);
    if (errRollback) {
      console.error(
        "[usuarios:crearUsuario:rollback]",
        JSON.stringify({ userId, message: errRollback.message }),
      );
    }
    return errorBD(errPerfil, "crearUsuario");
  }

  // 4) Auditoría
  await registrarAuditoriaUsuario(admin, {
    idObjetivo: userId,
    accion: "crear",
    actorId,
    detalle: {
      nombre: input.nombre,
      email: input.email,
      rol: input.rol,
    },
  });

  return {
    ok: true,
    status: 201,
    data: {
      id_usuario: userId,
      nombre: input.nombre,
      email: input.email,
      rol: input.rol,
      estado: "activo",
    },
  };
}

export async function actualizarUsuario(
  id: string,
  input: ActualizarUsuarioInput,
  actorId: string,
): Promise<Resultado<{ id_usuario: string; nombre: string; rol: RolUsuario; password_actualizada: boolean }>> {
  const adminRes = obtenerAdminClient();
  if (!adminRes.ok) return adminRes;
  const admin = adminRes.data;

  // 1) Obtener estado actual
  const { data: actual, error: errLectura } = await admin
    .from("usuario")
    .select("id_usuario, nombre, email, rol, estado")
    .eq("id_usuario", id)
    .maybeSingle();

  if (errLectura) return errorBD(errLectura, "actualizarUsuario:lectura");
  if (!actual) return { ok: false, status: 404, error: "El usuario no existe" };

  const perfilActual = actual as Usuario;

  // 2) Reglas de seguridad sobre roles
  if (input.rol === "administrador" && perfilActual.rol !== "administrador") {
    return {
      ok: false,
      status: 400,
      error: "El rol técnico 'administrador' no se puede asignar desde la interfaz",
    };
  }

  if (id === actorId && !tienePermiso(input.rol, "usuarios:gestionar")) {
    return {
      ok: false,
      status: 400,
      error: "No puedes cambiar tu propio rol a uno sin permiso de gestión de usuarios",
    };
  }

  const cambioPerfil =
    input.nombre !== perfilActual.nombre || input.rol !== perfilActual.rol;
  const cambioAuth =
    input.password !== undefined || input.nombre !== perfilActual.nombre;

  if (!cambioPerfil && !cambioAuth) {
    return {
      ok: true,
      status: 200,
      data: {
        id_usuario: id,
        nombre: perfilActual.nombre,
        rol: perfilActual.rol,
        password_actualizada: false,
      },
    };
  }

  // 3) Actualizar perfil primero (reversible si falla Auth)
  if (cambioPerfil) {
    const { error: errUpdate } = await admin
      .from("usuario")
      .update({
        nombre: input.nombre,
        rol: input.rol,
        updated_at: new Date().toISOString(),
      })
      .eq("id_usuario", id);

    if (errUpdate) return errorBD(errUpdate, "actualizarUsuario:update");
  }

  // 4) Sincronizar contraseña y/o metadata en Auth
  if (cambioAuth) {
    const atributos: { password?: string; user_metadata: { nombre: string } } = {
      user_metadata: { nombre: input.nombre },
    };
    if (input.password !== undefined) atributos.password = input.password;

    const { error: errAuth } = await admin.auth.admin.updateUserById(id, atributos);
    if (errAuth) {
      // Rollback del perfil si ya lo habíamos modificado
      if (cambioPerfil) {
        const { error: errRollback } = await admin
          .from("usuario")
          .update({
            nombre: perfilActual.nombre,
            rol: perfilActual.rol,
            updated_at: new Date().toISOString(),
          })
          .eq("id_usuario", id);
        if (errRollback) {
          console.error(
            "[usuarios:actualizarUsuario:rollback]",
            JSON.stringify({ id, message: errRollback.message }),
          );
        }
      }
      return errorAuth(errAuth, "actualizarUsuario");
    }
  }

  // 5) Auditoría (sin registrar jamás la contraseña)
  await registrarAuditoriaUsuario(admin, {
    idObjetivo: id,
    accion: "editar",
    actorId,
    detalle: {
      nombre_anterior: perfilActual.nombre,
      nombre_nuevo: input.nombre,
      rol_anterior: perfilActual.rol,
      rol_nuevo: input.rol,
      password_actualizada: Boolean(input.password),
    },
  });

  return {
    ok: true,
    status: 200,
    data: {
      id_usuario: id,
      nombre: input.nombre,
      rol: input.rol,
      password_actualizada: Boolean(input.password),
    },
  };
}

export async function cambiarEstadoUsuario(
  id: string,
  input: EstadoUsuarioInput,
  actorId: string,
): Promise<Resultado<{ id_usuario: string; estado: EstadoGeneral }>> {
  if (id === actorId && input.estado === "inactivo") {
    return {
      ok: false,
      status: 400,
      error: "No puedes dar de baja tu propia cuenta mientras tienes la sesión activa",
    };
  }

  const adminRes = obtenerAdminClient();
  if (!adminRes.ok) return adminRes;
  const admin = adminRes.data;

  // 1) Verificar existencia y estado actual
  const { data: actual, error: errLectura } = await admin
    .from("usuario")
    .select("id_usuario, nombre, email, rol, estado")
    .eq("id_usuario", id)
    .maybeSingle();

  if (errLectura) return errorBD(errLectura, "cambiarEstadoUsuario:lectura");
  if (!actual) return { ok: false, status: 404, error: "El usuario no existe" };

  const perfilActual = actual as Usuario;
  if (perfilActual.estado === input.estado) {
    return {
      ok: false,
      status: 400,
      error: "El usuario ya se encuentra en ese estado",
    };
  }

  // 2) Actualizar estado en public.usuario (bloquea acceso inmediato en proxy, guard y RLS)
  const { error: errUpdate } = await admin
    .from("usuario")
    .update({
      estado: input.estado,
      updated_at: new Date().toISOString(),
    })
    .eq("id_usuario", id);

  if (errUpdate) return errorBD(errUpdate, "cambiarEstadoUsuario:update");

  // 3) Sincronizar bloqueo en Supabase Auth (impide nuevos logins y refresh de tokens)
  const { error: errAuth } = await admin.auth.admin.updateUserById(id, {
    ban_duration: input.estado === "inactivo" ? "876000h" : "none",
  });

  if (errAuth) {
    // Rollback del estado en public.usuario
    const { error: errRollback } = await admin
      .from("usuario")
      .update({
        estado: perfilActual.estado,
        updated_at: new Date().toISOString(),
      })
      .eq("id_usuario", id);
    if (errRollback) {
      console.error(
        "[usuarios:cambiarEstadoUsuario:rollback]",
        JSON.stringify({ id, message: errRollback.message }),
      );
    }
    return errorAuth(errAuth, "cambiarEstadoUsuario");
  }

  // 4) Auditoría
  await registrarAuditoriaUsuario(admin, {
    idObjetivo: id,
    accion: input.estado === "inactivo" ? "baja" : "reactivar",
    actorId,
    detalle: {
      estado_anterior: perfilActual.estado,
      estado_nuevo: input.estado,
      motivo: input.motivo.trim() || null,
    },
  });

  return {
    ok: true,
    status: 200,
    data: { id_usuario: id, estado: input.estado },
  };
}