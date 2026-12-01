/**
 * UT-248: baja/reactivación de un producto con motivo obligatorio al darlo de baja.
 * PATCH /api/productos/:id/estado con { estado: "activo" | "inactivo", motivo?: string }
 *
 * Fix de cliente Supabase: la RPC `cambiar_estado_producto` es SECURITY DEFINER
 * y valida `auth.uid()` internamente. Se debe usar `clienteSesionBackend()` para
 * conservar el JWT del usuario. Con `clienteBackend()` (que puede devolver el
 * admin client si hay `SUPABASE_SERVICE_ROLE_KEY`) el `auth.uid()` llega null
 * y la RPC responde "Solo un administrador activo…" aunque el usuario sí lo sea.
 */
import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import {
  actualizarEstadoProducto,
  validarEstadoProducto,
} from "@/modules/productos/productos.service";
import { clienteSesionBackend } from "@/db/supabase/backend";
import { supabaseConfigurado } from "@/db/supabase/config";

function idValido(id: string) {
  const numero = Number(id);
  return Number.isInteger(numero) && numero > 0 ? numero : null;
}

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<"/api/productos/[id]/estado">,
) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });
  }

  const validado = validarEstadoProducto(body);
  if (!validado.ok) {
    return NextResponse.json({ error: validado.error, detalles: validado.detalles }, { status: validado.status });
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: { id_producto: id, ...validado.data }, mensaje: "Estado actualizado (modo prueba, no se guardó)" });
  }

  // FIX: clienteSesionBackend() en lugar de clienteBackend() — la RPC necesita auth.uid().
  const cliente = await clienteSesionBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });

  const resultado = validado.data.motivo
    ? await actualizarEstadoProducto(cliente.data, id, validado.data.estado, validado.data.motivo)
    : await actualizarEstadoProducto(cliente.data, id, validado.data.estado);
  if (!resultado.ok) return NextResponse.json({ error: resultado.error }, { status: resultado.status });

  revalidatePath("/productos");
  revalidatePath(`/productos/${id}/editar`);
  revalidatePath("/dashboard");
  return NextResponse.json({ data: resultado.data, mensaje: "Estado actualizado correctamente" });
}