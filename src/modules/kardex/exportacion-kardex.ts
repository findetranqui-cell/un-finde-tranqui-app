import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { FilaKardex } from "@/modules/kardex/kardex.types";

type Alcance = "historial" | "periodo";

const fechaHora = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  dateStyle: "short",
  timeStyle: "short",
});

function nombreSeguro(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
}

function validarFilas(filas: FilaKardex[]) {
  if (filas.length === 0) throw new Error("No hay movimientos para exportar en el alcance seleccionado");
  return filas.length > 5000 ? filas.slice(0, 5000) : filas;
}

function descargar(buffer: ArrayBuffer, nombre: string, mime: string) {
  const url = URL.createObjectURL(new Blob([buffer], { type: mime }));
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(url);
}

function escaparCsv(value: string | number) {
  const texto = String(value);
  return /[",\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

function rotuloAlcance(alcance: Alcance, desde?: string, hasta?: string) {
  if (alcance === "historial") return "Historial completo";
  if (desde && hasta) return `Periodo ${desde} al ${hasta}`;
  if (desde) return `Desde ${desde}`;
  if (hasta) return `Hasta ${hasta}`;
  return "Periodo consultado";
}

function baseNombre(producto: string, alcance: Alcance) {
  return `kardex-${nombreSeguro(producto)}-${alcance}-${new Date().toISOString().slice(0, 10)}`;
}

export function exportarKardexCsv({ filas, producto, capacidad, alcance, desde, hasta }: { filas: FilaKardex[]; producto: string; capacidad: string; alcance: Alcance; desde?: string; hasta?: string }) {
  const datos = validarFilas(filas);
  const encabezado = ["Fecha y Hora", "N° Documento", "Detalle / Motivo", "Entrada (Cant.)", "Salida (Cant.)", "Saldo Físico", "Costo Unitario (S/)", "Saldo Valorizado (S/)"];
  const filasCsv = datos.map((fila) => [
    fechaHora.format(new Date(fila.fecha)),
    fila.numero_documento ?? "—",
    fila.detalle_motivo,
    fila.entrada || "",
    fila.salida || "",
    fila.saldo_fisico,
    fila.costo_unitario.toFixed(2),
    fila.saldo_valorizado.toFixed(2),
  ]);
  const total = ["", "", "TOTAL DEL PERIODO", datos.reduce((s, f) => s + f.entrada, 0), datos.reduce((s, f) => s + f.salida, 0), datos[datos.length - 1].saldo_fisico, "", datos[datos.length - 1].saldo_valorizado.toFixed(2)];
  const contenido = [
    ["Kardex", producto],
    ["Capacidad", capacidad],
    ["Alcance", rotuloAlcance(alcance, desde, hasta)],
    [],
    encabezado,
    ...filasCsv,
    total,
  ].map((fila) => fila.map((valor) => escaparCsv(valor)).join(",")).join("\r\n");
  descargar(new TextEncoder().encode(`\uFEFF${contenido}`).buffer, `${baseNombre(producto, alcance)}.csv`, "text/csv;charset=utf-8");
}

export async function exportarKardexExcel({ filas, producto, capacidad, alcance, desde, hasta }: { filas: FilaKardex[]; producto: string; capacidad: string; alcance: Alcance; desde?: string; hasta?: string }) {
  const datos = validarFilas(filas);
  const workbook = new ExcelJS.Workbook();
  const hoja = workbook.addWorksheet("Kardex");
  hoja.mergeCells("A1:H1");
  hoja.getCell("A1").value = `Kardex · ${producto} · ${capacidad}`;
  hoja.getCell("A1").font = { bold: true, size: 14, color: { argb: "FF0A2540" } };
  hoja.mergeCells("A2:H2");
  hoja.getCell("A2").value = rotuloAlcance(alcance, desde, hasta);
  hoja.getCell("A2").font = { italic: true, color: { argb: "FF64748B" } };
  hoja.addRow([]);
  hoja.columns = [
    { header: "Fecha y Hora", key: "fecha", width: 21 },
    { header: "N° Documento", key: "documento", width: 18 },
    { header: "Detalle / Motivo", key: "detalle", width: 32 },
    { header: "Entrada (Cant.)", key: "entrada", width: 16 },
    { header: "Salida (Cant.)", key: "salida", width: 16 },
    { header: "Saldo Físico", key: "saldo", width: 15 },
    { header: "Costo Unitario (S/)", key: "costo", width: 20 },
    { header: "Saldo Valorizado (S/)", key: "valorizado", width: 22 },
  ];
  const encabezado = hoja.addRow([
    "Fecha y Hora",
    "N° Documento",
    "Detalle / Motivo",
    "Entrada (Cant.)",
    "Salida (Cant.)",
    "Saldo Físico",
    "Costo Unitario (S/)",
    "Saldo Valorizado (S/)",
  ]);
  encabezado.font = { bold: true, color: { argb: "FFFFFFFF" } };
  encabezado.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A2540" } };
  encabezado.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  datos.forEach((fila) => hoja.addRow({ fecha: fechaHora.format(new Date(fila.fecha)), documento: fila.numero_documento ?? "—", detalle: fila.detalle_motivo, entrada: fila.entrada || null, salida: fila.salida || null, saldo: fila.saldo_fisico, costo: fila.costo_unitario, valorizado: fila.saldo_valorizado }));
  hoja.eachRow((row, number) => {
    if (number <= 4) return;
    row.getCell("entrada").numFmt = "+#,##0;[Red]-#,##0;–";
    row.getCell("salida").numFmt = "+#,##0;[Red]-#,##0;–";
    row.getCell("saldo").numFmt = "#,##0";
    row.getCell("costo").numFmt = '"S/" #,##0.00';
    row.getCell("valorizado").numFmt = '"S/" #,##0.00';
    if (number % 2 === 0) row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F6F8" } };
  });
  const total = hoja.addRow({ detalle: "TOTAL DEL PERIODO", entrada: { formula: `SUM(D5:D${hoja.lastRow?.number ?? 5})` }, salida: { formula: `SUM(E5:E${hoja.lastRow?.number ?? 5})` }, saldo: datos[datos.length - 1].saldo_fisico, valorizado: datos[datos.length - 1].saldo_valorizado });
  total.font = { bold: true };
  total.eachCell((cell) => { cell.border = { top: { style: "thin", color: { argb: "FF0A2540" } } }; });
  total.getCell("entrada").numFmt = "+#,##0;[Red]-#,##0;–";
  total.getCell("salida").numFmt = "+#,##0;[Red]-#,##0;–";
  total.getCell("valorizado").numFmt = '"S/" #,##0.00';
  const buffer = await workbook.xlsx.writeBuffer();
  descargar(buffer, `${baseNombre(producto, alcance)}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

export function exportarKardexPdf({ filas, producto, capacidad, alcance, desde, hasta }: { filas: FilaKardex[]; producto: string; capacidad: string; alcance: Alcance; desde?: string; hasta?: string }) {
  const datos = validarFilas(filas);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  doc.setFontSize(14); doc.setFont("helvetica", "bold"); doc.text("Un Finde Tranqui", 12, 13);
  doc.setFontSize(11); doc.text(`Kardex · ${producto} · ${capacidad}`, 12, 20);
  doc.setFontSize(9); doc.setFont("helvetica", "normal"); doc.text(`${rotuloAlcance(alcance, desde, hasta)} · Generado el ${fechaHora.format(new Date())}`, 12, 26);
  const filasPdf = datos.map((fila) => [fechaHora.format(new Date(fila.fecha)), fila.numero_documento ?? "—", fila.detalle_motivo, fila.entrada ? `+${fila.entrada}` : "—", fila.salida ? `−${fila.salida}` : "—", String(fila.saldo_fisico), `S/ ${fila.costo_unitario.toFixed(2)}`, `S/ ${fila.saldo_valorizado.toFixed(2)}`]);
  filasPdf.push(["", "", "TOTAL DEL PERIODO", `+${datos.reduce((s, f) => s + f.entrada, 0)}`, `−${datos.reduce((s, f) => s + f.salida, 0)}`, String(datos[datos.length - 1].saldo_fisico), "", `S/ ${datos[datos.length - 1].saldo_valorizado.toFixed(2)}`]);
  autoTable(doc, { head: [["Fecha y Hora", "N° Documento", "Detalle / Motivo", "Entrada", "Salida", "Saldo Físico", "Costo Unitario", "Saldo Valorizado"]], body: filasPdf, startY: 32, styles: { fontSize: 7, cellPadding: 1.8 }, headStyles: { fillColor: [10, 37, 64], textColor: [255, 255, 255], fontStyle: "bold", halign: "center" }, alternateRowStyles: { fillColor: [245, 246, 248] }, columnStyles: { 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right" } }, didParseCell: (data) => { if (data.section === "body" && data.row.index === filasPdf.length - 1) { data.cell.styles.fontStyle = "bold"; data.cell.styles.fillColor = [226, 229, 234]; } } });
  doc.save(`${baseNombre(producto, alcance)}.pdf`);
}
