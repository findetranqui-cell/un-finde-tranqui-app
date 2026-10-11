/**
 *   GET   /api/ventas/:id     → detalle completo (cabecera + items activos)
 *   PUT   /api/ventas/:id     → editar cabecera + items (RPC editar_venta)
 *   PATCH /api/ventas/:id     → anular (RPC anular_venta)
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { clienteSesionBackend } from "@/lib/supabase/backend";
import { getVenta } from "@/lib/data";
import { anularVenta, editarVenta, validarAnulacion, validarVenta } from "@/lib/ventas";

function idValido(v: string) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/ventas/[id]">) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  try {
    const venta = await getVenta(id);
    if (!venta) return NextResponse.json({ error: "La venta no existe" }, { status: 404 });
    return NextResponse.json({ data: venta });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, ctx: RouteContext<"/api/ventas/[id]">) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });
  }

  const validado = validarVenta(body);
  if (!validado.ok) {
    return NextResponse.json(
      { error: validado.error, detalles: validado.detalles },
      { status: validado.status },
    );
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: { id_venta: id }, mensaje: "Venta actualizada (modo prueba)" });
  }

  const cliente = await clienteSesionBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const estacion = request.headers.get("x-estacion") ?? "POS-CAJA-01";

  const res = await editarVenta(cliente.data, id, validado.data, { ip, estacion });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/ventas");
  revalidatePath(`/ventas/${id}/editar`);
  revalidatePath("/productos");
  revalidatePath("/movimientos");
  return NextResponse.json({ data: res.data, mensaje: "Venta actualizada correctamente" });
}

export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/ventas/[id]">) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });
  }

  const validado = validarAnulacion(body);
  if (!validado.ok) {
    return NextResponse.json({ error: validado.error }, { status: validado.status });
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: { id_venta: id }, mensaje: "Venta anulada (modo prueba)" });
  }

  const cliente = await clienteSesionBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const estacion = request.headers.get("x-estacion") ?? "POS-CAJA-01";

  const res = await anularVenta(cliente.data, id, validado.data.motivo, { ip, estacion });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/ventas");
  revalidatePath(`/ventas/${id}/editar`);
  revalidatePath("/productos");
  revalidatePath("/movimientos");
  return NextResponse.json({ data: res.data, mensaje: "Venta anulada correctamente" });
}
