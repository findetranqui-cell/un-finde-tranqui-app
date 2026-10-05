/**
 * UT-74 / UT-75 / UT-76: endpoint de categorías.
 *   GET  /api/categorias                → todas las categorías
 *   GET  /api/categorias?estado=activo  → solo las activas
 *   POST /api/categorias                → registra una categoría nueva
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getCategorias } from "@/lib/data";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { clienteBackend } from "@/lib/supabase/backend";
import { crearCategoria, nombreDisponible, validarCategoria } from "@/lib/categorias";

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
  // 1) El cuerpo debe ser JSON parseable.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El cuerpo debe ser JSON" }, { status: 400 });
  }

  // 2) Validación con el mismo schema del formulario (UT-75).
  const validado = validarCategoria(body);
  if (!validado.ok) {
    return NextResponse.json(
      { error: validado.error, detalles: validado.detalles },
      { status: validado.status },
    );
  }

  // Modo datos de prueba: sin Supabase solo se valida.
  if (!supabaseConfigurado) {
    return NextResponse.json(
      { data: null, mensaje: "Categoría registrada (modo prueba, no se guardó)" },
      { status: 201 },
    );
  }

  // 3) La petición debe venir de una sesión válida.
  const cliente = await clienteBackend();
  if (!cliente.ok) {
    return NextResponse.json({ error: cliente.error }, { status: cliente.status });
  }

  // 4) Regla de negocio: nombre único sin distinguir mayúsculas ni espacios.
  const disponible = await nombreDisponible(cliente.data, validado.data.nombre);
  if (!disponible.ok) {
    return NextResponse.json({ error: disponible.error }, { status: disponible.status });
  }
  if (!disponible.data) {
    return NextResponse.json(
      { error: "Ya existe una categoría con ese nombre" },
      { status: 409 },
    );
  }

  // 5) Inserción y respuesta consistente con el resto de la API.
  const res = await crearCategoria(cliente.data, validado.data);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  revalidatePath("/categorias");
  // El selector de categorías del formulario de producto (UT-65) consume el
  // GET de este mismo endpoint; revalidamos también esa ruta para no servir
  // una lista cacheada sin la categoría recién creada.
  revalidatePath("/productos/nuevo");

  return NextResponse.json(
    { data: res.data, mensaje: "Categoría registrada correctamente" },
    { status: 201 },
  );
}
