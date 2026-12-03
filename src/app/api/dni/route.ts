import { NextResponse } from "next/server";
import { supabaseConfigurado } from "@/db/supabase/config";
import { requerirPermiso } from "@/modules/auth/auth.guard";

/**
 * GET /api/dni?numero=12345678
 * Consulta el DNI en RENIEC (vía Decolecta) desde el servidor,
 * así el token nunca llega al navegador.
 */
export async function GET(request: Request) {
    if (supabaseConfigurado) {
        const auth = await requerirPermiso("ventas:crear");
        if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const numero = new URL(request.url).searchParams.get("numero")?.trim() ?? "";

    if (!/^\d{8}$/.test(numero)) {
        return NextResponse.json({ error: "El DNI debe tener 8 dígitos." }, { status: 400 });
    }

    const token = process.env.DECOLECTA_TOKEN;
    if (!token) {
        return NextResponse.json({ error: "Falta configurar DECOLECTA_TOKEN en el servidor." }, { status: 500 });
    }

    try {
        const res = await fetch(`https://api.decolecta.com/v1/reniec/dni?numero=${numero}`, {
            headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
            cache: "no-store",
        });

        if (res.status === 404 || res.status === 422) {
            return NextResponse.json({ error: "RENIEC no tiene registrado ese DNI." }, { status: 404 });
        }
        if (!res.ok) {
            return NextResponse.json({ error: `RENIEC no respondió (código ${res.status}). Completa los datos a mano.` }, { status: 502 });
        }

        const d = await res.json();
        const nombre =
            d.full_name ??
            [d.first_last_name, d.second_last_name, d.first_name].filter(Boolean).join(" ");
        if (!nombre) {
            return NextResponse.json({ error: "RENIEC no tiene registrado ese DNI." }, { status: 404 });
        }
        return NextResponse.json({ dni: numero, nombre });
    } catch {
        return NextResponse.json({ error: "No se pudo consultar RENIEC. Completa los datos a mano." }, { status: 502 });
    }
}
