import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { Entrada } from "@/modules/entradas/entradas.types";

function nombreDocumento(entrada: Entrada) {
  const tipo = entrada.tipo_documento === "guia" ? "Guía de remisión" : entrada.tipo_documento[0].toUpperCase() + entrada.tipo_documento.slice(1);
  return `${tipo}${entrada.serie && entrada.numero ? ` ${entrada.serie}-${entrada.numero}` : ""}`;
}

function fechaDocumento(entrada: Entrada) {
  return new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeZone: "America/Lima" }).format(new Date(`${entrada.fecha_documento.slice(0, 10)}T12:00:00`));
}

/** Genera el documento PDF de una compra conservando los datos históricos. */
export function descargarEntradaPdf(entrada: Entrada) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const proveedor = entrada.proveedor?.nombre ?? `Proveedor #${entrada.id_proveedor}`;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(10, 37, 64);
  doc.text("Un Finde Tranqui", 14, 16);
  doc.setFontSize(12);
  doc.text(nombreDocumento(entrada), 14, 25);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Fecha: ${fechaDocumento(entrada)}`, 14, 32);
  doc.text(`Proveedor: ${proveedor}`, 14, 38);
  doc.text(`Estado: ${entrada.estado === "registrada" ? "Registrada" : "Anulada"}`, 14, 44);

  const filas = (entrada.detalle_entrada ?? []).map((detalle) => [
    `${detalle.producto_nombre ?? detalle.producto?.nombre ?? `Producto #${detalle.id_producto}`}${detalle.producto_capacidad ? ` · ${detalle.producto_capacidad}` : ""}`,
    String(detalle.cantidad),
    `S/ ${detalle.precio_compra.toFixed(2)}`,
    `S/ ${detalle.subtotal.toFixed(2)}`,
  ]);
  autoTable(doc, {
    head: [["Producto", "Cantidad", "Precio unitario", "Subtotal"]],
    body: filas,
    startY: 52,
    styles: { fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [10, 37, 64], textColor: [255, 255, 255], fontStyle: "bold" },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } },
    alternateRowStyles: { fillColor: [245, 246, 248] },
  });
  const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 60;
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  doc.text(`Subtotal: S/ ${entrada.subtotal.toFixed(2)}`, 132, finalY + 12, { align: "right" });
  doc.text(`IGV: S/ ${entrada.igv.toFixed(2)}`, 132, finalY + 18, { align: "right" });
  doc.setFont("helvetica", "bold");
  doc.setTextColor(10, 37, 64);
  doc.text(`Total: S/ ${entrada.total.toFixed(2)}`, 132, finalY + 26, { align: "right" });
  if (entrada.observacion) {
    doc.setFont("helvetica", "normal");
    doc.setTextColor(71, 85, 105);
    doc.text(`Observación: ${entrada.observacion}`, 14, finalY + 38, { maxWidth: 180 });
  }
  const identificador = `${entrada.serie ?? "compra"}-${entrada.numero ?? entrada.id_entrada}`.replace(/[^a-zA-Z0-9-]/g, "_");
  doc.save(`compra-${identificador}.pdf`);
}
