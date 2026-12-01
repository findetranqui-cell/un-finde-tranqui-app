/**
 *   GET   /api/ventas/:id     → detalle completo (cabecera + items activos)
 *   PUT   /api/ventas/:id     → 405: las ventas registradas no se modifican
 *   PATCH /api/ventas/:id     → anular (RPC anular_venta, valida cupo mensual)
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseConfigurado } from "@/db/supabase/config";
import { clienteSesionBackend } from "@/db/supabase/backend";
import { getVenta } from "@/modules/ventas/ventas.queries";
import { anularVenta, validarAnulacion } from "@/modules/ventas/ventas.service";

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

/**
 * Las ventas registradas son inmutables: no se permite editar cabecera ni
 * líneas. Para corregir, anula la venta (revierte stock) y registra una
 * nueva.
 *
 * Se responde 405 (no 404) para que integraciones externas reciban un error
 * accionable en lugar de un "no encontrado" opaco, y con la cabecera `Allow`
 * indicando los métodos válidos sobre el recurso.
 */
export async function PUT() {
  return NextResponse.json(
    {
      error:
        "Las ventas registradas no se pueden modificar. Anula la venta y registra una nueva.",
    },
    { status: 405, headers: { Allow: "GET, PATCH" } },
  );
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

  // La RPC `anular_venta` revalida el cupo mensual (usuario + global) de
  // forma atómica; si el límite se alcanzó, responde 409 con el detalle.
  const res = await anularVenta(cliente.data, id, validado.data.motivo, { ip, estacion });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/ventas");
  revalidatePath("/productos");
  revalidatePath("/movimientos");
  return NextResponse.json({ data: res.data, mensaje: "Venta anulada correctamente" });
}
