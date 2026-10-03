/**
 * UT-33: historial de mermas (lectura).
 * El registro va por la Server Action registrarMerma → RPC registrar_merma.
 */
import "server-only";
import { supabaseConfigurado } from "./supabase/config";
import { createClient } from "./supabase/server";

export type MermaHistorial = {
  id_merma: number;
  fecha: string; // ISO en UTC
  producto: string;
  marca: string;
  cantidad: number;
  motivo: string;
  costo_unitario: number;
  costo_total: number;
  responsable: string;
  observaciones: string | null;
};

type Fila = {
  id_merma: number;
  fecha: string;
  cantidad: number;
  motivo: string;
  costo_unitario: number | string;
  observaciones: string | null;
  producto: { nombre: string; marca: string } | null;
  usuario: { nombre: string } | null;
};

/**
 * La columna fecha es "timestamp" (sin zona) y la RPC guarda en UTC,
 * así que se le agrega la Z para que el navegador la convierta bien a hora de Lima.
 */
function aIsoUtc(fecha: string) {
  return /Z$|[+-]\d{2}:?\d{2}$/.test(fecha) ? fecha : `${fecha}Z`;
}

export async function getMermas(): Promise<MermaHistorial[]> {
  if (!supabaseConfigurado) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("merma")
    .select("id_merma, fecha, cantidad, motivo, costo_unitario, observaciones, producto(nombre, marca), usuario(nombre)")
    .order("fecha", { ascending: false })
    .order("id_merma", { ascending: false });
  if (error) throw new Error(error.message);

  return ((data ?? []) as unknown as Fila[]).map((f) => {
    const costo = Number(f.costo_unitario);
    return {
      id_merma: f.id_merma,
      fecha: aIsoUtc(f.fecha),
      producto: f.producto?.nombre ?? "—",
      marca: f.producto?.marca ?? "",
      cantidad: f.cantidad,
      motivo: f.motivo,
      costo_unitario: costo,
      costo_total: costo * f.cantidad,
      responsable: f.usuario?.nombre ?? "—",
      observaciones: f.observaciones,
    };
  });
}
