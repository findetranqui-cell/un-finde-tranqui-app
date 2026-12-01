/**
 * UT-54 / UT-16 / UT-27:
 *   GET /api/productos/:id → un producto con sus proveedores
 *   PUT /api/productos/:id → modifica un producto y sus asociaciones de proveedores
 *
 * El PUT va por la RPC `actualizar_producto_con_proveedores`
 * (SECURITY DEFINER, transaccional) que aplica el diff, valida el estado
 * del proveedor y las compras registradas, y audita cada cambio. Por eso
 * este endpoint usa `clienteSesionBackend()` en lugar de `clienteBackend()`:
 * el admin client (service role) no envía JWT y `auth.uid()` dentro de la
 * RPC quedaría en null. Es el mismo patrón que ya usan `entradas.ts` y
 * `ventas.ts` para las RPCs que identifican al responsable.
 *
 * El GET no necesita sesión obligatoria: `getProducto()` lee vía RLS con
 * la cookie del usuario, y si no hay sesión la RLS simplemente no devuelve
 * filas (la página ya redirige en `proxy.ts`).
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getProducto } from "@/modules/productos/productos.queries";
import { supabaseConfigurado } from "@/db/supabase/config";
import { clienteSesionBackend } from "@/db/supabase/backend";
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
  try {
    const producto = await getProducto(id);
    if (!producto) return NextResponse.json({ error: "El producto no existe" }, { status: 404 });
    let motivoBaja: string | null = null;
    try {
      motivoBaja = await getMotivoBajaProducto(id);
    } catch {
      // La consulta del historial no debe impedir consultar o editar el producto.
    }
    return NextResponse.json({ data: { ...producto, motivo_baja: motivoBaja } });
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

  const cliente = await clienteSesionBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });

  const res = await actualizarProducto(cliente.data, id, validado.data);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/productos");
  revalidatePath("/dashboard");
  return NextResponse.json({ data: res.data, mensaje: "Producto actualizado correctamente" });
}

/**
 * UT-357: DELETE representa una eliminación lógica. La fila se conserva con
 * estado `fuera_de_uso` para no romper compras, ventas ni auditoría.
 */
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

  const cliente = await clienteSesionBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });

  const resultado = await eliminarProductoLogicamente(
    cliente.data,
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
