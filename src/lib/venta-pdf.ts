"use client";

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { VentaConDetalle } from "./types";

const limaDateTime = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  dateStyle: "short",
  timeStyle: "short",
});

function moneda(valor: number) {
  return `S/ ${valor.toFixed(2)}`;
}

function documento(v: VentaConDetalle) {
  if (v.serie_correlativo) return v.serie_correlativo;
  if (v.serie && v.correlativo) return `${v.serie}-${v.correlativo}`;
  return `VENTA-${v.id_venta}`;
}

function cliente(v: VentaConDetalle) {
  const nombre = v.cliente_nombre ?? "Cliente Vario";
  const doc = v.cliente_documento
    ? `${v.tipo_doc_cliente ?? "Documento"} ${v.cliente_documento}`
    : "Sin documento";
  return `${nombre} · ${doc}`;
}

function fechaDocumento(v: VentaConDetalle) {
  const fecha = v.fecha_documento ?? v.fecha;
  // Las fechas de documento llegan como YYYY-MM-DD y no deben desplazarse por
  // la zona horaria del navegador.
  if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    const [anio, mes, dia] = fecha.split("-");
    return `${dia}/${mes}/${anio}`;
  }
  return limaDateTime.format(new Date(fecha));
}

/** Genera y descarga una copia PDF de una venta existente, sin modificarla. */
export function descargarDuplicadoVenta(v: VentaConDetalle) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const ancho = doc.internal.pageSize.getWidth();

  // Marca visible para distinguir el duplicado del comprobante original.
  doc.setTextColor(220, 38, 38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(28);
  doc.text("DUPLICADO", ancho - 14, 18, { align: "right" });

  doc.setTextColor(10, 37, 64);
  doc.setFontSize(17);
  doc.text("Un Finde Tranqui", 14, 18);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  doc.text("Copia de venta registrada", 14, 25);

  doc.setDrawColor(203, 213, 225);
  doc.line(14, 31, ancho - 14, 31);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.text("DOCUMENTO", 14, 41);
  doc.text("FECHA", 112, 41);
  doc.setFont("helvetica", "normal");
  doc.text(documento(v), 14, 47);
  doc.text(fechaDocumento(v), 112, 47);

  doc.setFont("helvetica", "bold");
  doc.text("CLIENTE", 14, 58);
  doc.setFont("helvetica", "normal");
  doc.text(cliente(v), 14, 64, { maxWidth: ancho - 28 });
  doc.text(`Forma de pago: ${v.forma_pago.replace("_", " / ")}`, 14, 71);

  if (v.estado === "anulado") {
    doc.setFillColor(254, 226, 226);
    doc.setDrawColor(248, 113, 113);
    doc.roundedRect(14, 77, ancho - 28, 15, 2, 2, "FD");
    doc.setTextColor(153, 27, 27);
    doc.setFont("helvetica", "bold");
    doc.text("VENTA ANULADA", 19, 84);
    doc.setFont("helvetica", "normal");
    doc.text(v.motivo_anulacion ?? "Sin motivo registrado", 19, 89, { maxWidth: ancho - 38 });
  }

  const inicioTabla = v.estado === "anulado" ? 101 : 83;
  const filas = v.items.map((item) => [
    item.nombre_producto ?? `Producto #${item.id_producto}`,
    String(item.cantidad),
    moneda(item.precio_unitario),
    Number(item.descuento_pct) ? `${item.descuento_pct}%` : "—",
    moneda(item.subtotal),
  ]);

  autoTable(doc, {
    head: [["Producto", "Cant.", "Precio", "Desc.", "Total línea"]],
    body: filas,
    startY: inicioTabla,
    margin: { left: 14, right: 14 },
    styles: { fontSize: 9, cellPadding: 2.5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [10, 37, 64], textColor: [255, 255, 255], fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: "right", cellWidth: 18 },
      2: { halign: "right", cellWidth: 28 },
      3: { halign: "right", cellWidth: 18 },
      4: { halign: "right", cellWidth: 30 },
    },
  });

  const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? inicioTabla + 20;
  let resumenY = finalY + 10;
  if (resumenY > 235) {
    doc.addPage();
    resumenY = 20;
  }
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(101, resumenY, ancho - 115, 31, 2, 2, "FD");
  doc.setTextColor(71, 85, 105);
  doc.setFontSize(9);
  doc.text("Subtotal", 106, resumenY + 8);
  doc.text("IGV (18%)", 106, resumenY + 16);
  if (v.isc > 0) doc.text("ISC", 106, resumenY + 24);
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.text(moneda(v.subtotal), ancho - 19, resumenY + 8, { align: "right" });
  doc.text(moneda(v.igv), ancho - 19, resumenY + 16, { align: "right" });
  if (v.isc > 0) doc.text(moneda(v.isc), ancho - 19, resumenY + 24, { align: "right" });
  doc.setFontSize(12);
  doc.text(`TOTAL ${moneda(v.total)}`, ancho - 19, resumenY + 39, { align: "right" });

  const pieY = resumenY + 55;
  doc.setDrawColor(203, 213, 225);
  doc.line(14, pieY, ancho - 14, pieY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("Este documento es un duplicado de una venta ya registrada.", 14, pieY + 7);
  doc.text(`Generado el ${limaDateTime.format(new Date())}`, 14, pieY + 13);
  doc.text("No modifica ni vuelve a registrar la venta original.", 14, pieY + 19);

  const nombreArchivo = `duplicado-${documento(v).replace(/[^a-zA-Z0-9-]/g, "_")}.pdf`;
  doc.save(nombreArchivo);
}

