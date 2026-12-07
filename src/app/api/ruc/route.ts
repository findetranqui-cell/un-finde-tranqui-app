import { NextResponse } from "next/server";
import { rucEsValido, type DatosRuc } from "@/integrations/ruc";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirAlgunPermiso } from "@/modules/auth/auth.guard";

/**
 * GET /api/ruc?numero=20123456789
 * Consulta el RUC en SUNAT (vía Decolecta) desde el servidor,
 * así el token nunca llega al navegador.
 */
export async function GET(request: Request) {
    if (supabaseConfigurado) {
        const auth = await requerirAlgunPermiso(["ventas:crear", "proveedores:gestionar"]);
        if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const numero = new URL(request.url).searchParams.get("numero")?.trim() ?? "";

    if (!rucEsValido(numero)) {
        return NextResponse.json({ error: "El RUC no es válido. Revisa los 11 dígitos." }, { status: 400 });
    }

    const token = process.env.DECOLECTA_TOKEN;
    if (!token) {
        return NextResponse.json({ error: "Falta configurar DECOLECTA_TOKEN en el servidor." }, { status: 500 });
    }

    try {
        const res = await fetch(`https://api.decolecta.com/v1/sunat/ruc?numero=${numero}`, {
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
            cache: "no-store",
        });

        if (res.status === 404 || res.status === 422) {
            return NextResponse.json({ error: "SUNAT no tiene registrado ese RUC." }, { status: 404 });
        }
        if (!res.ok) {
            return NextResponse.json({ error: `SUNAT no respondió (código ${res.status}). Completa los datos a mano.` }, { status: 502 });
        }

        const d = await res.json();
        const nombre = d.razon_social ?? d.razonSocial ?? d.nombre ?? "";
        if (!nombre) {
            return NextResponse.json({ error: "SUNAT no tiene registrado ese RUC." }, { status: 404 });
        }

        const datos: DatosRuc = {
            ruc: numero,
            nombre,
            direccion: [d.direccion, d.distrito, d.provincia, d.departamento]
                .filter((p: unknown) => typeof p === "string" && p.trim() && p.trim() !== "-")
                .join(", "),
            estado: d.estado ?? "",
            condicion: d.condicion ?? "",
        };
        return NextResponse.json(datos);
    } catch {
        return NextResponse.json({ error: "No se pudo consultar SUNAT. Completa los datos a mano." }, { status: 502 });
    }
}
