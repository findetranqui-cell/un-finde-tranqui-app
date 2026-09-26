/**
 * UT-54: endpoint de productos.
 *   GET  /api/productos  → lista de productos con su categoría
 *   POST /api/productos  → registra un producto (y sus proveedores)
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getProductos } from "@/lib/data";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { clienteBackend, crearProducto, validarProducto } from "@/lib/productos";

export async function GET() {
  try {
    const productos = await getProductos();
    return NextResponse.json({ data: productos });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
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
    return NextResponse.json({ data: null, mensaje: "Producto registrado (modo prueba, no se guardó)" }, { status: 201 });
  }

  const cliente = await clienteBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });

  const res = await crearProducto(cliente.data, validado.data);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/productos");
  revalidatePath("/dashboard");
  return NextResponse.json({ data: res.data, mensaje: "Producto registrado correctamente" }, { status: 201 });
}
