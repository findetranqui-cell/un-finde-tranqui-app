/**
 * Consultas de lectura — categorias. Antes estaban en lib/data.ts.
 * Si .env.local no tiene Supabase, usan los datos de prueba de db/mock-data.ts.
 */
import "server-only";
import { check } from "@/db/consultas";
import * as mock from "@/db/mock-data";
import { supabaseConfigurado } from "@/db/supabase/config";
import { createClient } from "@/db/supabase/server";
import type { Categoria } from "@/modules/categorias/categorias.types";

export async function getCategorias(): Promise<Categoria[]> {
  if (!supabaseConfigurado) return mock.categorias;
  const supabase = await createClient();
  const res = await supabase
    .from("categoria")
    .select("id_categoria, nombre, descripcion, estado")
    .order("nombre");
  return check(res, "categoria") as Categoria[];
}
