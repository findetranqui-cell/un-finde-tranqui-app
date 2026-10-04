/**
 * UT-9 / UT-10: endpoint de categorías.
 *   GET  /api/categorias                → todas las categorías
 *   GET  /api/categorias?estado=activo  → solo las activas
 *   POST /api/categorias                → registra una categoría
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getCategorias } from "@/lib/data";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { clienteBackend, crearCategoria, validarCategoria } from "@/lib/categorias";

export async function GET(request: NextRequest) {
  try {
    const soloActivas = request.nextUrl.searchParams.get("estado") === "activo";
    const categorias = await getCategorias();
    return NextResponse.json({
      data: soloActivas ? categorias.filter((c) => c.estado === "activo") : categorias,
    });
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

  const validado = validarCategoria(body);
  if (!validado.ok) {
    return NextResponse.json({ error: validado.error, detalles: validado.detalles }, { status: validado.status });
  }

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: null, mensaje: "Categoría registrada (modo prueba, no se guardó)" }, { status: 201 });
  }

  const cliente = await clienteBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });

  const res = await crearCategoria(cliente.data, validado.data);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/categorias");
  revalidatePath("/productos");
  return NextResponse.json({ data: res.data, mensaje: "Categoría registrada correctamente" }, { status: 201 });
}
