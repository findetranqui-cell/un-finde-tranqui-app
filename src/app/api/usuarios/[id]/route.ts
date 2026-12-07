/**
 *   GET    /api/usuarios/:id → detalle del usuario y último motivo de baja
 *   PUT    /api/usuarios/:id → modifica nombre, rol y (opcional) contraseña
 *   PATCH  /api/usuarios/:id → baja/reactivación con motivo { estado, motivo? }
 *   DELETE /api/usuarios/:id → 405 (no se eliminan usuarios para conservar trazabilidad)
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirPermiso } from "@/modules/auth/auth.guard";
import {
  getMotivoBajaUsuario,
  getUsuario,
} from "@/modules/usuarios/usuarios.queries";
import {
  actualizarUsuario,
  cambiarEstadoUsuario,
  validarActualizarUsuario,
  validarEstadoUsuario,
  validarUsuarioId,
} from "@/modules/usuarios/usuarios.service";

type Ctx = { params: Promise<{ id: string }> };

async function leerJson(
  request: NextRequest,
): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try {
    return { ok: true, body: await request.json() };
  } catch {
    return { ok: false };
  }
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const idRes = validarUsuarioId((await ctx.params).id);
  if (!idRes.ok) return NextResponse.json({ error: idRes.error }, { status: idRes.status });

  if (supabaseConfigurado) {
    const auth = await requerirPermiso("usuarios:gestionar");
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const usuario = await getUsuario(idRes.data);
    if (!usuario) return NextResponse.json({ error: "El usuario no existe" }, { status: 404 });

    let motivoBaja: string | null = null;
    try {
      motivoBaja = await getMotivoBajaUsuario(idRes.data);
    } catch {
      // La consulta del historial no debe impedir editar o consultar el usuario.
    }

    return NextResponse.json({ data: { ...usuario, motivo_baja: motivoBaja } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, ctx: Ctx) {
  const idRes = validarUsuarioId((await ctx.params).id);
  if (!idRes.ok) return NextResponse.json({ error: idRes.error }, { status: idRes.status });

  const json = await leerJson(request);
  if (!json.ok) return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });

  const validado = validarActualizarUsuario(json.body);
  if (!validado.ok) {
    return NextResponse.json(
      { error: validado.error, detalles: validado.detalles },
      { status: validado.status },
    );
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({
      data: null,
      mensaje: "Usuario actualizado (modo prueba, no se guardó)",
    });
  }

  const auth = await requerirPermiso("usuarios:gestionar");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const res = await actualizarUsuario(
    idRes.data,
    validado.data,
    auth.data.usuario.id_usuario,
  );
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/usuarios");
  return NextResponse.json({
    data: res.data,
    mensaje: "Usuario actualizado correctamente",
  });
}

export async function PATCH(request: NextRequest, ctx: Ctx) {
  const idRes = validarUsuarioId((await ctx.params).id);
  if (!idRes.ok) return NextResponse.json({ error: idRes.error }, { status: idRes.status });

  const json = await leerJson(request);
  if (!json.ok) return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });

  const validado = validarEstadoUsuario(json.body);
  if (!validado.ok) {
    return NextResponse.json(
      { error: validado.error, detalles: validado.detalles },
      { status: validado.status },
    );
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({
      data: null,
      mensaje: "Estado cambiado (modo prueba, no se guardó)",
    });
  }

  const auth = await requerirPermiso("usuarios:gestionar");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const res = await cambiarEstadoUsuario(
    idRes.data,
    validado.data,
    auth.data.usuario.id_usuario,
  );
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/usuarios");
  const mensaje =
    validado.data.estado === "activo"
      ? "Usuario reactivado correctamente"
      : "Usuario dado de baja correctamente";
  return NextResponse.json({ data: res.data, mensaje });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const idRes = validarUsuarioId((await ctx.params).id);
  if (!idRes.ok) return NextResponse.json({ error: idRes.error }, { status: idRes.status });

  return NextResponse.json(
    {
      error:
        "Los usuarios no se eliminan físicamente. Usa dar de baja para desactivar la cuenta.",
    },
    { status: 405, headers: { Allow: "GET, PUT, PATCH" } },
  );
}