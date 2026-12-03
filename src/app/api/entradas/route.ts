/**
 * Compras/entradas de inventario.
 * POST registra una cabecera con sus líneas mediante la RPC transaccional.
 * GET devuelve el historial de documentos, nunca modifica existencias.
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getEntradas } from "@/modules/entradas/entradas.queries";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirPermiso } from "@/modules/auth/auth.guard";
import { crearEntrada, validarEntrada } from "@/modules/entradas/entradas.service";

export async function GET(request: NextRequest) {
  if (supabaseConfigurado) {
    const auth = await requerirPermiso("compras:ver");
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const limiteTexto = request.nextUrl.searchParams.get("limite") ?? "25";
  const limite = Number(limiteTexto);
  if (!Number.isInteger(limite) || limite < 1 || limite > 100) {
    return NextResponse.json({ error: "limite debe ser un entero entre 1 y 100" }, { status: 400 });
  }
  try {
    const resultado = await getEntradas(limite);
    return NextResponse.json({ data: resultado.filas, paginacion: { limite, total: resultado.total } });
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

  const validado = validarEntrada(body);
  if (!validado.ok) return NextResponse.json({ error: validado.error, detalles: validado.detalles }, { status: validado.status });

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: null, mensaje: "Compra validada (modo prueba, no se guardó)" }, { status: 201 });
  }

  const auth = await requerirPermiso("compras:gestionar");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const resultado = await crearEntrada(auth.data.supabase, validado.data);
  if (!resultado.ok) return NextResponse.json({ error: resultado.error }, { status: resultado.status });

  revalidatePath("/entradas");
  revalidatePath("/productos");
  revalidatePath("/movimientos");
  revalidatePath("/dashboard");
  return NextResponse.json({ data: resultado.data, mensaje: "Compra registrada y stock actualizado" }, { status: 201 });
}
