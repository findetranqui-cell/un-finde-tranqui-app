import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { getProductosPaginados } from "@/modules/productos/productos.queries";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirPermiso } from "@/modules/auth/auth.guard";
import { tienePermiso } from "@/modules/auth/permisos";
import { crearProducto, validarProducto } from "@/modules/productos/productos.service";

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

  let puedeVerProveedores = true;
  if (supabaseConfigurado) {
    const auth = await requerirPermiso("productos:ver");
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    puedeVerProveedores = tienePermiso(auth.data.usuario.rol, "proveedores:ver");
  }

  try {
    const resultado = await getProductosPaginados({
      pagina,
      limite,
      busqueda: parametros.get("busqueda") ?? undefined,
      idCategoria: idCategoria || undefined,
      estado: estado ?? undefined,
    });
    const data = puedeVerProveedores
      ? resultado.data
      : resultado.data.map(({ proveedor: _prov, ...resto }) => ({ ...resto, proveedor: "—" }));

    return NextResponse.json({
      data,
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

  if (!supabaseConfigurado) {
    return NextResponse.json({ data: null, mensaje: "Producto registrado (modo prueba, no se guardó)" }, { status: 201 });
  }

  const auth = await requerirPermiso("productos:gestionar");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const res = await crearProducto(auth.data.supabase, validado.data);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/productos");
  revalidatePath("/dashboard");
  return NextResponse.json({ data: res.data, mensaje: "Producto registrado correctamente" }, { status: 201 });
}