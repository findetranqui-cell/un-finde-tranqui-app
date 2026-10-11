/**
 * Endpoint de ventas.
 *   GET  /api/ventas?pagina&limite&desde&hasta&estado&q_serie&q_cliente
 *   POST /api/ventas
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseConfigurado } from "@/lib/supabase/config";
import { clienteSesionBackend } from "@/lib/supabase/backend";
import { getVentas } from "@/lib/data";
import { crearVenta, validarVenta } from "@/lib/ventas";

function enteroPositivo(v: string | null, def: number) {
  if (v === null) return def;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const pagina = enteroPositivo(sp.get("pagina"), 1);
  const limite = enteroPositivo(sp.get("limite"), 10);
  if (pagina === null || limite === null) {
    return NextResponse.json({ error: "pagina y limite deben ser enteros positivos" }, { status: 400 });
  }

  const estado = sp.get("estado");
  if (estado !== null && estado !== "activo" && estado !== "anulado") {
    return NextResponse.json({ error: "El estado debe ser activo o anulado" }, { status: 400 });
  }

  try {
    const resultado = await getVentas({
      pagina,
      limite,
      desde: sp.get("desde") ?? undefined,
      hasta: sp.get("hasta") ?? undefined,
      estado: estado as "activo" | "anulado" | null ?? undefined,
      qSerie: sp.get("q_serie")?.trim() || undefined,
      qCliente: sp.get("q_cliente")?.trim() || undefined,
    });
    return NextResponse.json({
      data: resultado.data,
      paginacion: {
        pagina,
        limite,
        total: resultado.total,
        total_paginas: Math.max(1, Math.ceil(resultado.total / limite)),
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

  const validado = validarVenta(body);
  if (!validado.ok) {
    return NextResponse.json(
      { error: validado.error, detalles: validado.detalles },
      { status: validado.status },
    );
  }

  if (!supabaseConfigurado) {
    return NextResponse.json(
      { data: { id_venta: 999, serie: "B001", correlativo: "00000001", total: 0 }, mensaje: "Venta registrada (modo prueba)" },
      { status: 201 },
    );
  }

  const cliente = await clienteSesionBackend();
  if (!cliente.ok) return NextResponse.json({ error: cliente.error }, { status: cliente.status });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const estacion = request.headers.get("x-estacion") ?? "POS-CAJA-01";

  const res = await crearVenta(cliente.data, validado.data, { ip, estacion });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  revalidatePath("/ventas");
  revalidatePath("/productos");
  revalidatePath("/dashboard");
  revalidatePath("/movimientos");

  return NextResponse.json(
    { data: res.data, mensaje: `Venta ${res.data.serie}-${res.data.correlativo} registrada` },
    { status: 201 },
  );
}
