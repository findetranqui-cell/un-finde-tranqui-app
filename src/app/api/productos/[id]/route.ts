/**
 * UT-54 / UT-16:
 *   GET /api/productos/:id → un producto con sus proveedores
 *   PUT /api/productos/:id → modifica un producto
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getProducto } from "@/lib/data";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { actualizarProducto, clienteBackend, validarProducto } from "@/lib/productos";

function idValido(id: string) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/productos/[id]">) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  try {
    const producto = await getProducto(id);
    if (!producto) return NextResponse.json({ error: "El producto no existe" }, { status: 404 });
    return NextResponse.json({ data: producto });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, ctx: RouteContext<"/api/productos/[id]">) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });
  }

  const validado = validarProducto(body);
  if (!validado.ok) {
    return NextResponse.json({ error: validado.error, detalles: validado.detalles }, { status: validado.status });
  }

  // Modo datos de prueba: sin Supabase solo se valida
  if (!supabaseConfigurado) {
    return NextResponse.json({ data: null, mensaje: "Producto actualizado (modo prueba, no se guardó)" }, { status: 200 });
  }

  const cliente = await clienteBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });

  const res = await actualizarProducto(cliente.data, id, validado.data);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/productos");
  revalidatePath("/dashboard");
  return NextResponse.json({ data: res.data, mensaje: "Producto actualizado correctamente" });
}
