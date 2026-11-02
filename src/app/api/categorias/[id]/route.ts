/**
 * UT-10 a UT-13:
 *   GET   /api/categorias/:id → una categoría
 *   PUT   /api/categorias/:id → modifica una categoría
 *   PATCH  /api/categorias/:id → cambia solo el estado { estado: "activo" | "inactivo" }
 *   DELETE /api/categorias/:id → UT-297: da de baja la categoría si no tiene productos
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseConfigurado } from "@/lib/supabase/config";
import {
  actualizarCategoria,
  cambiarEstadoCategoria,
  clienteBackend,
  darDeBajaCategoria,
  getCategoria,
  validarCategoria,
  validarEstado,
} from "@/lib/categorias";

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

  const validado = validarCategoria(json.body);
  if (!validado.ok) {
    return NextResponse.json({ error: validado.error, detalles: validado.detalles }, { status: validado.status });
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: null, mensaje: "Categoría actualizada (modo prueba, no se guardó)" });
  }

  const cliente = await clienteBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });

  const res = await actualizarCategoria(cliente.data, id, validado.data);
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

  const cliente = await clienteBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });

  const res = await cambiarEstadoCategoria(cliente.data, id, validado.data.estado);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidar();
  const texto = validado.data.estado === "activo" ? "activada" : "desactivada";
  return NextResponse.json({ data: res.data, mensaje: `Categoría ${texto} correctamente` });
}

/** UT-297: da de baja una categoría. Responde 409 si tiene productos asociados. */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: null, mensaje: "Categoría dada de baja (modo prueba, no se guardó)" });
  }

  const cliente = await clienteBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });

  const res = await darDeBajaCategoria(cliente.data, id);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidar();
  revalidatePath("/productos/nuevo");
  return NextResponse.json({ data: res.data, mensaje: "Categoría dada de baja correctamente" });
}
