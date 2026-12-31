import { domToCanvas } from 'modern-screenshot';
import { jsPDF } from 'jspdf';

export interface PdfExportOptions {
  element: HTMLElement;
  tabLabel: string;
  pduLabel: string;
  periodLabel: string;
  unitLabel: string;
  fileSlug: string;
}

function sanitizeFileSegment(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'laporan';
}

function formatExportTimestamp(): string {
  return new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getDateStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function exportCurrentReportToPdf(options: PdfExportOptions): Promise<string> {
  const { element, tabLabel, pduLabel, periodLabel, unitLabel, fileSlug } = options;

  // Ensure fonts and pending animation frames settle before snapshot
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font readiness failures
    }
  }
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );

  const bgColor =
    (typeof window !== 'undefined' && getComputedStyle(document.body).backgroundColor) ||
    '#f5f7f6';

  const sourceCanvas = await domToCanvas(element, {
    scale: 2,
    backgroundColor: bgColor,
    quality: 0.95,
    filter: (node) => {
      if (node instanceof HTMLElement && node.dataset.pdfIgnore === 'true') {
        return false;
      }
      return true;
    },
  });

  // A4 Landscape dimensions in mm (ideal for wide executive dashboards & charts)
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = pdf.internal.pageSize.getWidth(); // 297 mm
  const pageH = pdf.internal.pageSize.getHeight(); // 210 mm
  const marginX = 8;
  const headerFirstH = 18;
  const headerNextH = 10;
  const footerH = 8;
  const contentW = pageW - marginX * 2;
  const timestamp = formatExportTimestamp();

  // Compute how many pixels on the source canvas correspond to one page slice
  const pxPerMm = sourceCanvas.width / contentW;
  const firstSliceMaxPx = Math.max(100, Math.floor((pageH - headerFirstH - footerH - 3) * pxPerMm));
  const nextSliceMaxPx = Math.max(100, Math.floor((pageH - headerNextH - footerH - 3) * pxPerMm));

  // Build page slice offsets
  const slices: Array<{ sy: number; sh: number; isFirst: boolean }> = [];
  let cursorY = 0;
  let isFirst = true;
  while (cursorY < sourceCanvas.height) {
    const maxPx = isFirst ? firstSliceMaxPx : nextSliceMaxPx;
    const sh = Math.min(maxPx, sourceCanvas.height - cursorY);
    slices.push({ sy: cursorY, sh, isFirst });
    cursorY += sh;
    isFirst = false;
  }

  const drawPageChrome = (pageIdx: number, totalPages: number, first: boolean) => {
    // Fill subtle canvas backdrop for consistent dark/light theme matching
    pdf.setFillColor(245, 247, 246);
    pdf.rect(0, 0, pageW, pageH, 'F');

    if (first) {
      // Executive top header banner
      pdf.setFillColor(20, 38, 30); // #14261E
      pdf.rect(0, 0, pageW, 14.5, 'F');
      pdf.setFillColor(15, 118, 110); // #0F766E accent bar
      pdf.rect(0, 14.5, pageW, 1.1, 'F');

      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(11);
      pdf.text(`PT HERBACORE  ·  ${tabLabel.toUpperCase()}`, marginX, 6.8);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(209, 250, 229); // soft emerald tint
      pdf.text(
        `Scope: ${pduLabel}   |   Periode: ${periodLabel}   |   Satuan: ${unitLabel}`,
        marginX,
        11.6
      );

      pdf.setTextColor(226, 232, 240);
      pdf.setFontSize(7.2);
      pdf.text(`Diekspor: ${timestamp}`, pageW - marginX, 9.2, { align: 'right' });
    } else {
      // Compact continuation header
      pdf.setFillColor(20, 38, 30);
      pdf.rect(0, 0, pageW, 7.2, 'F');
      pdf.setFillColor(15, 118, 110);
      pdf.rect(0, 7.2, pageW, 0.7, 'F');

      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.8);
      pdf.text(`PT HERBACORE  ·  ${tabLabel}`, marginX, 4.9);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.8);
      pdf.setTextColor(209, 250, 229);
      pdf.text(`${pduLabel} · ${periodLabel} · ${unitLabel}`, pageW - marginX, 4.9, {
        align: 'right',
      });
    }

    // Quiet footer
    pdf.setDrawColor(226, 232, 229);
    pdf.setLineWidth(0.2);
    pdf.line(marginX, pageH - 6.5, pageW - marginX, pageH - 6.5);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(100, 117, 109);
    pdf.text(
      'PT Herbacore · Laporan Konsolidasi Regional 5 PDU (Infografis)',
      marginX,
      pageH - 3.2
    );
    pdf.text(
      `Halaman ${pageIdx + 1} dari ${totalPages}`,
      pageW - marginX,
      pageH - 3.2,
      { align: 'right' }
    );
  };

  // Reusable slice canvas
  const sliceCanvas = document.createElement('canvas');
  const sliceCtx = sliceCanvas.getContext('2d');
  if (!sliceCtx) {
    throw new Error('Canvas 2D tidak tersedia di browser ini.');
  }

  for (let i = 0; i < slices.length; i++) {
    const slice = slices[i];
    if (i > 0) pdf.addPage('a4', 'landscape');
    drawPageChrome(i, slices.length, slice.isFirst);

    sliceCanvas.width = sourceCanvas.width;
    sliceCanvas.height = slice.sh;
    sliceCtx.fillStyle = bgColor;
    sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
    sliceCtx.drawImage(
      sourceCanvas,
      0,
      slice.sy,
      sourceCanvas.width,
      slice.sh,
      0,
      0,
      sourceCanvas.width,
      slice.sh
    );

    const imgData = sliceCanvas.toDataURL('image/jpeg', 0.92);
    const drawH = slice.sh / pxPerMm;
    const startY = slice.isFirst ? headerFirstH : headerNextH;
    pdf.addImage(imgData, 'JPEG', marginX, startY, contentW, drawH, undefined, 'FAST');
  }

  const fileName = `Herbacore-${sanitizeFileSegment(fileSlug)}-${sanitizeFileSegment(pduLabel)}-${getDateStamp()}.pdf`;
  pdf.save(fileName);
  return fileName;
}
