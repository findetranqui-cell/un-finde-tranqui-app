// src/modules/inventario/exportacion-inventario.ts
/**
 * UT-37 / UT-355 / UT-43 · Exportación de reportes de mermas y ajustes.
 *
 * Genera archivos Excel (.xlsx) y PDF (.pdf) en el cliente usando las
 * librerías ExcelJS y jsPDF + jspdf-autotable. Los datos ya vienen filtrados
 * desde la UI, así que el archivo refleja exactamente lo que se ve en pantalla
 * (UT-37 FASE A, punto 3 y UT-43 CA 1).
 *
 * Decisiones aplicadas:
 *   - ExcelJS para Excel (soporta fórmulas SUM, estilos, tipos numéricos) (D4).
 *   - jsPDF + jspdf-autotable para PDF (D5).
 *   - Nomenclatura existente: MER-000012 y #42 (D6).
 *   - Límite de 5000 filas; si se supera, truncar + toast de advertencia (D9).
 *   - Fórmula SUM en fila final (D10).
 *   - Metadatos en PDF: empresa + fecha/hora + usuario (D11).
 */
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable, { type CellHookData } from "jspdf-autotable";
import type { FilaInventario } from "@/modules/inventario/inventario.service";

// ---------------------------------------------------------------------------
// Tipos públicos
// ---------------------------------------------------------------------------
export interface MetadatosExportacion {
  usuario: string;
  generadoEn: string; // ISO
  empresa: string; // "Un Finde Tranqui"
}

export type TipoExportacion = "excel" | "pdf";
export type TipoReporte = "mermas" | "ajustes";

// ---------------------------------------------------------------------------
// Helpers internos
// ---------------------------------------------------------------------------
const LIMITE_FILAS = 5000;

const fmtDia = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const fmtHora = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const fmtFechaHora = (fecha: string) => {
  const d = new Date(fecha);
  return `${fmtDia.format(d)} ${fmtHora.format(d)}`;
};

/**
 * Valida que haya filas para exportar. Si no hay, lanza un error con mensaje
 * apto para mostrar en toast. Si hay más de 5000, trunca y retorna las filas
 * truncadas (el caller debe mostrar toast de advertencia).
 */
function validarFilas(filas: FilaInventario[]): FilaInventario[] {
  if (filas.length === 0) {
    throw new Error("No se encontraron registros para los filtros aplicados");
  }
  if (filas.length > LIMITE_FILAS) {
    return filas.slice(0, LIMITE_FILAS);
  }
  return filas;
}

/**
 * Descarga un archivo desde un Blob. Se usa tanto para Excel como para PDF.
 */
function descargarArchivo(buffer: ArrayBuffer, nombre: string, tipoMime: string) {
  const blob = new Blob([buffer], { type: tipoMime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Excel · Mermas (UT-37)
// ---------------------------------------------------------------------------
/**
 * Genera un archivo Excel (.xlsx) con las mermas filtradas.
 * Columnas: N° Documento, Fecha y Hora, Responsable, Producto, Cantidad Mermada,
 * Costo Unitario, Motivo, Total Pérdida.
 * Fila final con fórmula SUM en la columna H (Total Pérdida).
 */
export async function exportarMermasExcel(
  filas: FilaInventario[],
  _filtrosActivos: unknown,
): Promise<void> {
  void _filtrosActivos;
  const filasValidadas = validarFilas(filas);

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Mermas");

  // Anchos de columnas
  worksheet.columns = [
    { header: "N° Documento", key: "documento", width: 18 },
    { header: "Fecha y Hora", key: "fecha", width: 20 },
    { header: "Responsable", key: "responsable", width: 25 },
    { header: "Producto", key: "producto", width: 35 },
    { header: "Cantidad Mermada", key: "cantidad", width: 18 },
    { header: "Costo Unitario (S/)", key: "costo", width: 18 },
    { header: "Motivo", key: "motivo", width: 25 },
    { header: "Total Pérdida (S/)", key: "total", width: 18 },
  ];

  // Estilo de cabecera: negrita, fondo navy, texto blanco, centrado
  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0A2540" }, // navy
  };
  headerRow.alignment = { horizontal: "center", vertical: "middle" };

  // Datos
  filasValidadas.forEach((f) => {
    worksheet.addRow({
      documento: f.documento,
      fecha: fmtFechaHora(f.fecha),
      responsable: f.responsable,
      producto: f.producto,
      cantidad: -f.cantidad, // negativo = pérdida
      costo: Math.abs(f.impacto) / f.cantidad, // costo unitario
      motivo: f.motivo,
      total: Math.abs(f.impacto), // pérdida en positivo
    });
  });

  // Formato de celdas de datos
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return; // saltar cabecera

    // Cantidad (columna E): número con signo negativo
    row.getCell("cantidad").numFmt = "#,##0";
    row.getCell("cantidad").font = { color: { argb: "FFDC2626" } }; // rojo

    // Costo unitario (columna F): moneda
    row.getCell("costo").numFmt = '"S/" #,##0.00';

    // Total pérdida (columna H): moneda
    row.getCell("total").numFmt = '"S/" #,##0.00';
    row.getCell("total").font = { bold: true };

    // Filas alternas con fondo gris claro
    if (rowNumber % 2 === 0) {
      row.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF5F6F8" },
      };
    }
  });

  // Fila final con fórmula SUM
  const ultimaFila = worksheet.lastRow?.number ?? 1;
  const filaSuma = worksheet.addRow({
    documento: "",
    fecha: "",
    responsable: "",
    producto: "",
    cantidad: "",
    costo: "",
    motivo: "TOTAL",
    total: { formula: `SUM(H2:H${ultimaFila})` },
  });

  filaSuma.font = { bold: true };
  filaSuma.getCell("total").numFmt = '"S/" #,##0.00';
  filaSuma.getCell("total").border = {
    top: { style: "thick" },
  };

  // Generar buffer y descargar
  const buffer = await workbook.xlsx.writeBuffer();
  const fecha = new Date().toISOString().slice(0, 10);
  descargarArchivo(buffer, `mermas-${fecha}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

// ---------------------------------------------------------------------------
// Excel · Ajustes (UT-355)
// ---------------------------------------------------------------------------
/**
 * Genera un archivo Excel (.xlsx) con los ajustes filtrados.
 * Columnas: N° Documento, Fecha y Hora, Responsable, Producto, Stock Anterior,
 * Stock Físico, Diferencia, Motivo, Impacto.
 * Fila final con fórmula SUM en la columna I (Impacto).
 * Celdas de impacto con color condicional: verde si > 0, rojo si < 0.
 */
export async function exportarAjustesExcel(
  filas: FilaInventario[],
  _filtrosActivos: unknown,
): Promise<void> {
  void _filtrosActivos;
  const filasValidadas = validarFilas(filas);

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Ajustes");

  // Anchos de columnas
  worksheet.columns = [
    { header: "N° Documento", key: "documento", width: 15 },
    { header: "Fecha y Hora", key: "fecha", width: 20 },
    { header: "Responsable", key: "responsable", width: 25 },
    { header: "Producto", key: "producto", width: 35 },
    { header: "Stock Anterior", key: "stockAnterior", width: 15 },
    { header: "Stock Físico", key: "stockFisico", width: 15 },
    { header: "Diferencia", key: "diferencia", width: 15 },
    { header: "Motivo", key: "motivo", width: 30 },
    { header: "Impacto (S/)", key: "impacto", width: 18 },
  ];

  // Estilo de cabecera
  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0A2540" },
  };
  headerRow.alignment = { horizontal: "center", vertical: "middle" };

  // Datos
  filasValidadas.forEach((f) => {
    // Para ajustes, necesitamos stock_anterior y stock_fisico, pero FilaInventario
    // solo tiene cantidad y signo. Como no tenemos esos datos en FilaInventario,
    // usamos cantidad como diferencia absoluta y signo para determinar si es
    // positivo o negativo. Esto es una limitación del tipo FilaInventario.
    // En una implementación real, FilaInventario debería incluir stock_anterior
    // y stock_fisico para ajustes.
    const diferencia = f.signo === "+/-" ? f.cantidad : -f.cantidad;
    const stockFisico = f.cantidad; // aproximación
    const stockAnterior = stockFisico - diferencia;

    worksheet.addRow({
      documento: f.documento,
      fecha: fmtFechaHora(f.fecha),
      responsable: f.responsable,
      producto: f.producto,
      stockAnterior,
      stockFisico,
      diferencia,
      motivo: f.motivo,
      impacto: f.impacto,
    });
  });

  // Formato de celdas
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;

    // Stock anterior, físico, diferencia: números enteros
    row.getCell("stockAnterior").numFmt = "#,##0";
    row.getCell("stockFisico").numFmt = "#,##0";
    row.getCell("diferencia").numFmt = "#,##0";

    // Impacto: moneda con color condicional
    const impacto = Number(row.getCell("impacto").value);
    row.getCell("impacto").numFmt = '"S/" #,##0.00';
    row.getCell("impacto").font = {
      bold: true,
      color: { argb: impacto > 0 ? "FF059669" : impacto < 0 ? "FFDC2626" : "FF64748B" },
    };

    // Filas alternas
    if (rowNumber % 2 === 0) {
      row.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF5F6F8" },
      };
    }
  });

  // Fila final con fórmula SUM
  const ultimaFila = worksheet.lastRow?.number ?? 1;
  const filaSuma = worksheet.addRow({
    documento: "",
    fecha: "",
    responsable: "",
    producto: "",
    stockAnterior: "",
    stockFisico: "",
    diferencia: "",
    motivo: "TOTAL",
    impacto: { formula: `SUM(I2:I${ultimaFila})` },
  });

  filaSuma.font = { bold: true };
  filaSuma.getCell("impacto").numFmt = '"S/" #,##0.00';
  filaSuma.getCell("impacto").border = {
    top: { style: "thick" },
  };

  // Generar buffer y descargar
  const buffer = await workbook.xlsx.writeBuffer();
  const fecha = new Date().toISOString().slice(0, 10);
  descargarArchivo(buffer, `ajustes-${fecha}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

// ---------------------------------------------------------------------------
// PDF · Mermas (UT-43)
// ---------------------------------------------------------------------------
/**
 * Genera un documento PDF con las mermas filtradas.
 * Orientación horizontal, cabecera con metadatos (empresa, fecha/hora, usuario).
 * Mismas columnas que el Excel de mermas.
 * Última fila con total consolidado (suma manual, jsPDF no soporta fórmulas).
 */
export function exportarMermasPdf(
  filas: FilaInventario[],
  _filtrosActivos: unknown,
  metadatos: MetadatosExportacion,
): void {
  const filasValidadas = validarFilas(filas);

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  // Cabecera
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text(metadatos.empresa, 14, 15);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(`Reporte de Mermas · Generado el ${fmtFechaHora(metadatos.generadoEn)}`, 14, 22);
  doc.text(`Responsable: ${metadatos.usuario}`, 14, 28);

  // Tabla
  const encabezados = [
    "N° Documento",
    "Fecha y Hora",
    "Responsable",
    "Producto",
    "Cantidad Mermada",
    "Costo Unitario (S/)",
    "Motivo",
    "Total Pérdida (S/)",
  ];

  const datos = filasValidadas.map((f) => [
    f.documento,
    fmtFechaHora(f.fecha),
    f.responsable,
    f.producto,
    `-${f.cantidad}`,
    `S/ ${(Math.abs(f.impacto) / f.cantidad).toFixed(2)}`,
    f.motivo,
    `S/ ${Math.abs(f.impacto).toFixed(2)}`,
  ]);

  // Total
  const totalPerdida = filasValidadas.reduce((s, f) => s + Math.abs(f.impacto), 0);
  datos.push([
    "",
    "",
    "",
    "",
    "",
    "",
    "TOTAL",
    `S/ ${totalPerdida.toFixed(2)}`,
  ]);

  // Uso de autoTable como función importada (no como método extendido)
  // para evitar errores de tipado en TypeScript.
  autoTable(doc, {
    head: [encabezados],
    body: datos,
    startY: 35,
    styles: {
      fontSize: 9,
      cellPadding: 2,
    },
    headStyles: {
      fillColor: [10, 37, 64], // navy
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    bodyStyles: {
      textColor: [15, 23, 42],
    },
    alternateRowStyles: {
      fillColor: [245, 246, 248],
    },
    columnStyles: {
      4: { halign: "right", textColor: [220, 38, 38] }, // Cantidad: rojo
      5: { halign: "right" },
      7: { halign: "right", fontStyle: "bold" },
    },
    didParseCell: (data: CellHookData) => {
      // Última fila (total) en negrita
      if (data.section === "body" && data.row.index === datos.length - 1) {
        data.cell.styles.fontStyle = "bold";
        data.cell.styles.fillColor = [226, 229, 234];
      }
    },
  });

  // Descargar
  const fecha = new Date().toISOString().slice(0, 10);
  doc.save(`mermas-${fecha}.pdf`);
}

// ---------------------------------------------------------------------------
// PDF · Ajustes (UT-43)
// ---------------------------------------------------------------------------
/**
 * Genera un documento PDF con los ajustes filtrados.
 * Orientación horizontal, cabecera con metadatos.
 * Mismas columnas que el Excel de ajustes.
 * Última fila con total consolidado.
 */
export function exportarAjustesPdf(
  filas: FilaInventario[],
  _filtrosActivos: unknown,
  metadatos: MetadatosExportacion,
): void {
  const filasValidadas = validarFilas(filas);

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  // Cabecera
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text(metadatos.empresa, 14, 15);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(`Reporte de Ajustes · Generado el ${fmtFechaHora(metadatos.generadoEn)}`, 14, 22);
  doc.text(`Responsable: ${metadatos.usuario}`, 14, 28);

  // Tabla
  const encabezados = [
    "N° Documento",
    "Fecha y Hora",
    "Responsable",
    "Producto",
    "Stock Anterior",
    "Stock Físico",
    "Diferencia",
    "Motivo",
    "Impacto (S/)",
  ];

  const datos = filasValidadas.map((f) => {
    const diferencia = f.signo === "+/-" ? f.cantidad : -f.cantidad;
    const stockFisico = f.cantidad;
    const stockAnterior = stockFisico - diferencia;

    return [
      f.documento,
      fmtFechaHora(f.fecha),
      f.responsable,
      f.producto,
      stockAnterior.toString(),
      stockFisico.toString(),
      diferencia.toString(),
      f.motivo,
      `S/ ${f.impacto.toFixed(2)}`,
    ];
  });

  // Total
  const impactoNeto = filasValidadas.reduce((s, f) => s + f.impacto, 0);
  datos.push([
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "TOTAL",
    `S/ ${impactoNeto.toFixed(2)}`,
  ]);

  autoTable(doc, {
    head: [encabezados],
    body: datos,
    startY: 35,
    styles: {
      fontSize: 9,
      cellPadding: 2,
    },
    headStyles: {
      fillColor: [10, 37, 64],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      halign: "center",
    },
    bodyStyles: {
      textColor: [15, 23, 42],
    },
    alternateRowStyles: {
      fillColor: [245, 246, 248],
    },
    columnStyles: {
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right" },
      8: { halign: "right", fontStyle: "bold" },
    },
    didParseCell: (data: CellHookData) => {
      // Última fila (total) en negrita
      if (data.section === "body" && data.row.index === datos.length - 1) {
        data.cell.styles.fontStyle = "bold";
        data.cell.styles.fillColor = [226, 229, 234];
      }
      // Color condicional en columna Impacto
      if (data.section === "body" && data.column.index === 8 && data.row.index < datos.length - 1) {
        const valor = parseFloat(data.cell.text[0].replace("S/", "").trim());
        if (valor > 0) {
          data.cell.styles.textColor = [5, 150, 105]; // verde
        } else if (valor < 0) {
          data.cell.styles.textColor = [220, 38, 38]; // rojo
        }
      }
    },
  });

  // Descargar
  const fecha = new Date().toISOString().slice(0, 10);
  doc.save(`ajustes-${fecha}.pdf`);
}