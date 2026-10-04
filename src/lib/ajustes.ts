/**
 * UT-32 / UT-37: historial de ajustes de inventario (lectura).
 * El registro va por la Server Action registrarAjuste → RPC registrar_ajuste.
 */
import "server-only";
import { supabaseConfigurado } from "./supabase/config";
import { createClient } from "./supabase/server";

export type AjusteHistorial = {
  id_ajuste: number;
  fecha: string; // ISO en UTC
  producto: string;
  detalle: string; // marca · capacidad
  stock_anterior: number;
  stock_fisico: number; // stock resultante
  diferencia: number; // físico − anterior (negativo = faltante)
  motivo: string;
  responsable: string;
  observaciones: string | null;
};

type Fila = {
  id_ajuste: number;
  fecha: string;
  stock_anterior: number;
  stock_fisico: number;
  diferencia: number;
  motivo: string;
  observaciones: string | null;
  producto: { nombre: string; marca: string | null; capacidad: string | null } | null;
  usuario: { nombre: string } | null;
};

/** La columna fecha es "timestamp" (sin zona) y la RPC guarda en UTC. */
function aIsoUtc(fecha: string) {
  return /Z$|[+-]\d{2}:?\d{2}$/.test(fecha) ? fecha : `${fecha}Z`;
}

export async function getAjustes(): Promise<AjusteHistorial[]> {
  if (!supabaseConfigurado) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ajuste_inventario")
    .select(
      "id_ajuste, fecha, stock_anterior, stock_fisico, diferencia, motivo, observaciones, producto(nombre, marca, capacidad), usuario(nombre)",
    )
    .order("fecha", { ascending: false })
    .order("id_ajuste", { ascending: false });
  if (error) throw new Error(error.message);

  return ((data ?? []) as unknown as Fila[]).map((f) => ({
    id_ajuste: f.id_ajuste,
    fecha: aIsoUtc(f.fecha),
    producto: f.producto?.nombre ?? "—",
    detalle: [f.producto?.marca, f.producto?.capacidad].filter(Boolean).join(" · "),
    stock_anterior: f.stock_anterior,
    stock_fisico: f.stock_fisico,
    diferencia: f.diferencia,
    motivo: f.motivo,
    responsable: f.usuario?.nombre ?? "—",
    observaciones: f.observaciones,
  }));
}
