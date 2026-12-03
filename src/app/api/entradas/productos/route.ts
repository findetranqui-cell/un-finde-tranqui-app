/**
 * POST /api/entradas/productos → crea un producto nuevo desde una compra.
 * El precio de venta inicia en cero y la relación con el proveedor se crea
 * al confirmar la entrada, junto con el precio de compra real.
 */
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { productoEntradaSchema } from "@/modules/productos/productos.schema";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirPermiso } from "@/modules/auth/auth.guard";
import { crearProducto } from "@/modules/productos/productos.service";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });
  }

  const validado = productoEntradaSchema.safeParse(body);
  if (!validado.success) {
    return NextResponse.json(
      {
        error: validado.error.issues[0]?.message ?? "Datos inválidos",
        detalles: validado.error.issues.map((i) => ({ campo: i.path.join("."), mensaje: i.message })),
      },
      { status: 400 },
    );
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({ error: "Supabase no está configurado (.env.local)" }, { status: 503 });
  }

  const auth = await requerirPermiso("compras:gestionar");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const resultado = await crearProducto(auth.data.supabase, validado.data);
  if (!resultado.ok) return NextResponse.json({ error: resultado.error }, { status: resultado.status });

  revalidatePath("/productos");
  revalidatePath("/entradas/nueva");
  return NextResponse.json({ data: resultado.data, mensaje: "Producto creado para la compra" }, { status: 201 });
}
