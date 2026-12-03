import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getProducto } from "@/modules/productos/productos.queries";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirPermiso } from "@/modules/auth/auth.guard";
import { tienePermiso } from "@/modules/auth/permisos";
import {
  actualizarProducto,
  eliminarProductoLogicamente,
  getMotivoBajaProducto,
  validarEliminacionProducto,
  validarProducto,
} from "@/modules/productos/productos.service";

function idValido(id: string) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/productos/[id]">) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  let puedeVerProveedores = true;
  if (supabaseConfigurado) {
    const auth = await requerirPermiso("productos:ver");
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    puedeVerProveedores = tienePermiso(auth.data.usuario.rol, "proveedores:ver");
  }

  try {
    const producto = await getProducto(id);
    if (!producto) return NextResponse.json({ error: "El producto no existe" }, { status: 404 });
    let motivoBaja: string | null = null;
    if (puedeVerProveedores) {
      try {
        motivoBaja = await getMotivoBajaProducto(id);
      } catch {
        // La consulta del historial no debe impedir consultar o editar el producto.
      }
    }
    return NextResponse.json({
      data: puedeVerProveedores
        ? { ...producto, motivo_baja: motivoBaja }
        : { ...producto, proveedor: "—", proveedores: [], motivo_baja: null },
    });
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

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: null, mensaje: "Producto actualizado (modo prueba, no se guardó)" }, { status: 200 });
  }

  const auth = await requerirPermiso("productos:gestionar");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const res = await actualizarProducto(auth.data.supabase, id, validado.data);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/productos");
  revalidatePath("/dashboard");
  return NextResponse.json({ data: res.data, mensaje: "Producto actualizado correctamente" });
}

export async function DELETE(request: NextRequest, ctx: RouteContext<"/api/productos/[id]">) {
  const id = idValido((await ctx.params).id);
  if (!id) return NextResponse.json({ error: "ID inválido" }, { status: 400 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });
  }

  const validado = validarEliminacionProducto(body);
  if (!validado.ok) {
    return NextResponse.json(
      { error: validado.error, detalles: validado.detalles },
      { status: validado.status },
    );
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({
      data: { id_producto: id, estado: "fuera_de_uso" },
      mensaje: "Producto eliminado (modo prueba, no se guardó)",
    });
  }

  const auth = await requerirPermiso("productos:limpiar");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const resultado = await eliminarProductoLogicamente(
    auth.data.supabase,
    id,
    validado.data.motivo,
  );
  if (!resultado.ok) {
    return NextResponse.json({ error: resultado.error }, { status: resultado.status });
  }

  revalidatePath("/productos");
  revalidatePath("/dashboard");
  revalidatePath("/entradas/nueva");
  revalidatePath("/ventas/nueva");
  return NextResponse.json({
    data: resultado.data,
    mensaje: "Producto eliminado correctamente",
  });
}