/**
 * Consultas de lectura — proveedores. Antes estaban en lib/data.ts.
 * Si .env.local no tiene Supabase, usan los datos de prueba de db/mock-data.ts.
 */
import "server-only";
import { check } from "@/db/consultas";
import * as mock from "@/db/mock-data";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import type { Proveedor } from "@/modules/proveedores/proveedores.types";

export async function getProveedores(): Promise<Proveedor[]> {
  if (!supabaseConfigurado) return mock.proveedores.filter((p) => p.estado === "activo");
  const supabase = await createClient();
  const res = await supabase
    .from("proveedor")
    .select("id_proveedor, nombre, ruc, direccion, contacto, telefono, email, estado")
    .eq("estado", "activo")
    .order("nombre");
  return check(res, "proveedor") as Proveedor[];
}
