/**
 * UT-10 a UT-13:
 *   GET   /api/categorias/:id → una categoría
 *   PUT   /api/categorias/:id → modifica nombre y descripción (NO estado)
 *   PATCH /api/categorias/:id → cambia solo el estado { estado, motivo? }
 *
 * Fix de cliente Supabase: la RPC `cambiar_estado_categoria` es SECURITY DEFINER
 * y valida `auth.uid()`. Se usa `clienteSesionBackend()` en todos los handlers
 * por consistencia con `productos/[id]/route.ts` y `proveedores/[id]/route.ts`.
 * Con `clienteBackend()` (que puede devolver el admin client si hay
 * `SUPABASE_SERVICE_ROLE_KEY`) el PATCH fallaría con "Solo un administrador
 * activo…" aunque el usuario sí lo sea.
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirPermiso } from "@/modules/auth/auth.guard";
import {
  actualizarCategoria,
  cambiarEstadoCategoria,
  getCategoria,
  validarCategoriaUpdate,
  validarEstado,
} from "@/modules/categorias/categorias.service";

type Ctx = RouteContext<"/api/categorias/[id]">;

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
  revalidatePath("/categorias");
  revalidatePath("/productos");
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  if (supabaseConfigurado) {
    const auth = await requerirPermiso("categorias:ver");
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  try {
    const categoria = await getCategoria(id);
    if (!categoria) return NextResponse.json({ error: "La categoría no existe" }, { status: 404 });
    return NextResponse.json({ data: categoria });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, ctx: Ctx) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  const json = await leerJson(request);
  if (!json.ok) return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });

  const validado = validarCategoriaUpdate(json.body);
  if (!validado.ok) {
    return NextResponse.json({ error: validado.error, detalles: validado.detalles }, { status: validado.status });
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: null, mensaje: "Categoría actualizada (modo prueba, no se guardó)" });
  }

  const auth = await requerirPermiso("categorias:gestionar");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const res = await actualizarCategoria(auth.data.supabase, id, validado.data);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidar();
  return NextResponse.json({ data: res.data, mensaje: "Categoría actualizada correctamente" });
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

  const auth = await requerirPermiso("categorias:gestionar");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const res = await cambiarEstadoCategoria(
    auth.data.supabase,
    id,
    validado.data.estado,
    validado.data.motivo,
  );
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidar();
  const texto = validado.data.estado === "activo" ? "activada" : "desactivada";
  return NextResponse.json({ data: res.data, mensaje: `Categoría ${texto} correctamente` });
}