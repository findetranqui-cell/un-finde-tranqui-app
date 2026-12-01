/**
 * UT-54: endpoint de productos.
 *   GET  /api/productos  → lista de productos con su categoría
 *   POST /api/productos  → registra un producto (y sus proveedores)
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getProductosPaginados } from "@/modules/productos/productos.queries";
import { supabaseConfigurado } from "@/db/supabase/config";
import { clienteBackend, crearProducto, validarProducto } from "@/modules/productos/productos.service";

function enteroPositivo(valor: string | null, porDefecto: number) {
  if (valor === null) return porDefecto;
  const numero = Number(valor);
  return Number.isInteger(numero) && numero > 0 ? numero : null;
}

export async function GET(request: NextRequest) {
  const parametros = request.nextUrl.searchParams;
  const pagina = enteroPositivo(parametros.get("pagina"), 1);
  const limite = enteroPositivo(parametros.get("limite"), 10);
  const idCategoria = enteroPositivo(parametros.get("id_categoria"), 0);
  const estado = parametros.get("estado");

  if (pagina === null || limite === null || idCategoria === null) {
    return NextResponse.json({ error: "pagina, limite e id_categoria deben ser números enteros positivos" }, { status: 400 });
  }
  if (estado !== null && estado !== "activo" && estado !== "inactivo") {
    return NextResponse.json({ error: "El estado debe ser activo o inactivo" }, { status: 400 });
  }

  try {
    const resultado = await getProductosPaginados({
      pagina,
      limite,
      busqueda: parametros.get("busqueda") ?? undefined,
      idCategoria: idCategoria || undefined,
      estado: estado ?? undefined,
    });
    return NextResponse.json({
      data: resultado.data,
      paginacion: {
        pagina,
        limite,
        total: resultado.total,
        total_paginas: Math.ceil(resultado.total / limite),
      },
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
