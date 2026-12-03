import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getCategorias } from "@/modules/categorias/categorias.queries";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirPermiso } from "@/modules/auth/auth.guard";
import { crearCategoria, nombreDisponible, validarCategoria } from "@/modules/categorias/categorias.service";

export async function GET(request: NextRequest) {
  if (supabaseConfigurado) {
    const auth = await requerirPermiso("productos:ver");
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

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
    return NextResponse.json(
      { error: validado.error, detalles: validado.detalles },
      { status: validado.status },
    );
  }

  if (!supabaseConfigurado) {
    return NextResponse.json(
      { data: null, mensaje: "Categoría registrada (modo prueba, no se guardó)" },
      { status: 201 },
    );
  }

  const auth = await requerirPermiso("categorias:gestionar");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const disponible = await nombreDisponible(auth.data.supabase, validado.data.nombre);
  if (!disponible.ok) {
    return NextResponse.json({ error: disponible.error }, { status: disponible.status });
  }
  if (!disponible.data) {
    return NextResponse.json(
      { error: "Ya existe una categoría con ese nombre" },
      { status: 409 },
    );
  }

  const res = await crearCategoria(auth.data.supabase, validado.data);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  revalidatePath("/categorias");
  revalidatePath("/productos");
  revalidatePath("/productos/nuevo");

  return NextResponse.json(
    { data: res.data, mensaje: "Categoría registrada correctamente" },
    { status: 201 },
  );
}