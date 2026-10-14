/** Validación local de RUC peruano (11 dígitos + dígito verificador módulo 11). */
const PESOS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
const PREFIJOS = ["10", "15", "17", "20"];

export function rucEsValido(ruc: string): boolean {
    if (!/^\d{11}$/.test(ruc)) return false;
    if (!PREFIJOS.includes(ruc.slice(0, 2))) return false;
    const suma = PESOS.reduce((acc, peso, i) => acc + peso * Number(ruc[i]), 0);
    let digito = 11 - (suma % 11);
    if (digito === 10) digito = 0;
    if (digito === 11) digito = 1;
    return digito === Number(ruc[10]);
}

/** Lo que devuelve nuestra API /api/ruc al formulario. */
export type DatosRuc = {
    ruc: string;
    nombre: string;
    direccion: string;
    estado: string;    // ACTIVO, BAJA DE OFICIO, etc.
    condicion: string; // HABIDO, NO HABIDO, etc.
};