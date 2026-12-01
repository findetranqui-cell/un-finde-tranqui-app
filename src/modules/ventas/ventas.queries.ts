/**
 * Consultas de lectura — ventas. Antes estaban en lib/data.ts.
 * Si .env.local no tiene Supabase, usan los datos de prueba de db/mock-data.ts.
 */
import "server-only";
import { check, type RelacionSimple, unico } from "@/db/consultas";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import type { DetalleVenta, Venta, VentaConDetalle } from "@/modules/ventas/ventas.types";
// ---------------------------------------------------------------------------
// Ventas
// ---------------------------------------------------------------------------

export interface ConsultaVentas {
  pagina: number;
  limite: number;
  desde?: string;
  hasta?: string;
  estado?: "activo" | "anulado";
  qSerie?: string;
  qCliente?: string;
}

export interface PaginaVentas {
  data: Venta[];
  total: number;
}

const COLUMNAS_VENTA =
  "id_venta, id_usuario, fecha, fecha_documento, serie, correlativo, serie_correlativo, " +
  "tipo_doc_cliente, cliente_documento, cliente_nombre, forma_pago, subtotal, igv, isc, total, " +
  "observacion, estado, motivo_anulacion, fecha_anulacion, id_usuario_anulacion, ip_registro, estacion";

function normalizarVenta(fila: Record<string, unknown>): Venta {
  return {
    ...(fila as unknown as Venta),
    subtotal: Number(fila.subtotal),
    igv: Number(fila.igv),
    isc: Number(fila.isc),
  };
}

export async function getVentas({ pagina, limite, desde, hasta, estado, qSerie, qCliente }: ConsultaVentas): Promise<PaginaVentas> {
  if (!supabaseConfigurado) return { data: [], total: 0 };

  const supabase = await createClient();
  let consulta = supabase.from("venta").select(COLUMNAS_VENTA, { count: "exact" });
  if (desde) consulta = consulta.gte("fecha", desde);
  if (hasta) consulta = consulta.lte("fecha", `${hasta}T23:59:59`);
  if (estado) consulta = consulta.eq("estado", estado);

  if (qSerie) {
    const patron = qSerie.replace(/[\\%_(),.]/g, "\\$&");
    consulta = consulta.ilike("serie_correlativo", `%${patron}%`);
  }
  if (qCliente) {
    const patron = qCliente.replace(/[\\%_(),.]/g, "\\$&");
    consulta = consulta.or(`cliente_documento.ilike.%${patron}%,cliente_nombre.ilike.%${patron}%`);
  }

  const inicio = (pagina - 1) * limite;
  const res = await consulta.order("fecha", { ascending: false }).range(inicio, inicio + limite - 1);
  return {
    data: check(res, "venta").map((fila) => normalizarVenta(fila as unknown as Record<string, unknown>)),
    total: res.count ?? 0,
  };
}

export async function getVenta(id: number): Promise<VentaConDetalle | null> {
  if (!supabaseConfigurado) return null;
  const supabase = await createClient();
  const cabecera = await supabase.from("venta").select("*").eq("id_venta", id).maybeSingle();
  if (cabecera.error) throw new Error(cabecera.error.message);
  if (!cabecera.data) return null;

  let consulta = supabase
    .from("detalle_venta")
    .select("id_detalle_venta, id_venta, id_producto, cantidad, precio_unitario, descuento_pct, subtotal, estado, producto_nombre, producto_marca, producto_capacidad, producto(nombre, marca, capacidad)")
    .eq("id_venta", id)
    .order("id_detalle_venta");
  if (cabecera.data.estado === "activo") consulta = consulta.eq("estado", "activo");
  const detalles = await consulta;
  if (detalles.error) throw new Error(detalles.error.message);

  const items = (detalles.data ?? []).map((fila) => {
    const producto = unico((fila as unknown as { producto?: RelacionSimple<{ nombre: string }> }).producto);
    const item = fila as unknown as Record<string, unknown>;
    return {
      id_detalle_venta: Number(item.id_detalle_venta),
      id_venta: Number(item.id_venta),
      id_producto: Number(item.id_producto),
      cantidad: Number(item.cantidad),
      precio_unitario: Number(item.precio_unitario),
      descuento_pct: Number(item.descuento_pct),
      subtotal: Number(item.subtotal),
      estado: item.estado as "activo" | "anulado",
      nombre_producto:
        (typeof item.producto_nombre === "string" && item.producto_nombre) ||
        producto?.nombre ||
        `Producto #${Number(item.id_producto)}`,
    } satisfies DetalleVenta;
  });

  return {
    ...normalizarVenta(cabecera.data as Record<string, unknown>),
    items,
  };
}
