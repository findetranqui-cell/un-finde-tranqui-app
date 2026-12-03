/**
 *   GET   /api/proveedores/:id → un proveedor
 *   PUT   /api/proveedores/:id → modifica un proveedor
 *   PATCH /api/proveedores/:id → baja/reactivación con motivo { estado, motivo? }
 *   DELETE /api/proveedores/:id → deshabilitado; la depuración se hace desde
 *   la limpieza general y valida el plazo de dos meses.
 *
 * Fix de cliente Supabase: la RPC `cambiar_estado_proveedor` es SECURITY DEFINER
 * y valida `auth.uid()`. Todos los handlers usan `clienteSesionBackend()` por
 * consistencia con el patrón del proyecto (ver UT-27 en `productos/[id]/route.ts`).
 * Con `clienteBackend()` (que puede devolver el admin client si hay
 * `SUPABASE_SERVICE_ROLE_KEY`) el PATCH fallaría con "Solo un administrador
 * activo…" aunque el usuario sí lo sea.
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirPermiso } from "@/modules/auth/auth.guard";
import {
  actualizarProveedor,
  cambiarEstadoProveedor,
  getProveedor,
  getMotivoBajaProveedor,
  validarEstado,
  validarProveedor,
} from "@/modules/proveedores/proveedores.service";

type Ctx = RouteContext<"/api/proveedores/[id]">;

function idValido(id: string) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function leerJson(request: NextRequest): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try {
    return { ok: true, body: await request.json() };
  } catch {
    return { ok: false };
  }
}

function revalidar() {
  revalidatePath("/proveedores");
  revalidatePath("/productos");
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  if (supabaseConfigurado) {
    const auth = await requerirPermiso("proveedores:ver");
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const proveedor = await getProveedor(id);
    if (!proveedor) return NextResponse.json({ error: "El proveedor no existe" }, { status: 404 });
    let motivoBaja: string | null = null;
    try {
      motivoBaja = await getMotivoBajaProveedor(id);
    } catch {
      // La consulta del historial no debe impedir editar o consultar el proveedor.
    }
    return NextResponse.json({ data: { ...proveedor, motivo_baja: motivoBaja } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, ctx: Ctx) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  const json = await leerJson(request);
  if (!json.ok) return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });

  const validado = validarProveedor(json.body);
  if (!validado.ok) {
    return NextResponse.json({ error: validado.error, detalles: validado.detalles }, { status: validado.status });
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: null, mensaje: "Proveedor actualizado (modo prueba, no se guardó)" });
  }

  const auth = await requerirPermiso("proveedores:gestionar");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const res = await actualizarProveedor(auth.data.supabase, id, validado.data);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidar();
  return NextResponse.json({ data: res.data, mensaje: "Proveedor actualizado correctamente" });
}

export async function PATCH(request: NextRequest, ctx: Ctx) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  const json = await leerJson(request);
  if (!json.ok) return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });

  const validado = validarEstado(json.body);
  if (!validado.ok) return NextResponse.json({ error: validado.error }, { status: validado.status });

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: null, mensaje: "Estado cambiado (modo prueba, no se guardó)" });
  }

  const auth = await requerirPermiso("proveedores:gestionar");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const res = validado.data.motivo
    ? await cambiarEstadoProveedor(auth.data.supabase, id, validado.data.estado, validado.data.motivo)
    : await cambiarEstadoProveedor(auth.data.supabase, id, validado.data.estado);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidar();
  const texto = validado.data.estado === "activo" ? "activado" : "desactivado";
  return NextResponse.json({ data: res.data, mensaje: `Proveedor ${texto} correctamente` });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  return NextResponse.json(
    { error: "La depuración se realiza desde Limpieza de registros y solo aplica tras dos meses inactivo" },
    { status: 405, headers: { Allow: "GET, PUT, PATCH" } },
  );
}
