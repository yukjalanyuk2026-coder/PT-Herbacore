import { domToCanvas } from 'modern-screenshot';

export interface PngExportOptions {
  element: HTMLElement;
  tabLabel: string;
  pduLabel: string;
  periodLabel: string;
  unitLabel: string;
  fileSlug: string;
  scale?: number;
}

export interface PngExportResult {
  fileName: string;
  width: number;
  height: number;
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

function computeSafeScale(element: HTMLElement, requestedScale: number): number {
  const rect = element.getBoundingClientRect();
  const w = Math.max(1, Math.ceil(rect.width));
  const h = Math.max(1, Math.ceil(rect.height));

  // Keep final canvas safely within common browser limits (max edge ~15,000px, area ~120M px)
  const MAX_EDGE = 15000;
  const MAX_AREA = 120_000_000;
  const edgeLimitScale = Math.min(MAX_EDGE / w, MAX_EDGE / (h + 180));
  const areaLimitScale = Math.sqrt(MAX_AREA / (w * (h + 180)));

  return Math.max(1.25, Math.min(requestedScale, edgeLimitScale, areaLimitScale));
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Gagal mengonversi gambar ke format PNG.'));
      },
      'image/png',
      1.0
    );
  });
}

export async function exportCurrentReportToPng(
  options: PngExportOptions
): Promise<PngExportResult> {
  const {
    element,
    tabLabel,
    pduLabel,
    periodLabel,
    unitLabel,
    fileSlug,
    scale = 3,
  } = options;

  // Wait for webfonts and pending animation frames to settle before capture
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

  const isDark =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark');
  const bgColor =
    (typeof window !== 'undefined' &&
      getComputedStyle(document.body).backgroundColor) ||
    (isDark ? '#0d1512' : '#f5f7f6');

  const safeScale = computeSafeScale(element, scale);

  const sourceCanvas = await domToCanvas(element, {
    scale: safeScale,
    backgroundColor: bgColor,
    quality: 1,
    filter: (node) => {
      if (node instanceof HTMLElement && node.dataset.pdfIgnore === 'true') {
        return false;
      }
      return true;
    },
  });

  // Compose final framed PNG with crisp executive header & footer scaled cleanly
  const chromeScale = Math.max(1.5, Math.min(3, sourceCanvas.width / Math.max(1, element.clientWidth || 1200)));
  const padX = Math.round(28 * chromeScale);
  const padBottom = Math.round(20 * chromeScale);
  const headerH = Math.round(80 * chromeScale);
  const accentH = Math.round(4 * chromeScale);
  const bodyTopPad = Math.round(24 * chromeScale);
  const footerH = Math.round(42 * chromeScale);

  const outW = sourceCanvas.width + padX * 2;
  const outH = headerH + accentH + bodyTopPad + sourceCanvas.height + padBottom + footerH;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;

  const ctx = outCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D tidak tersedia di browser ini.');
  }

  // Backdrop matching active theme
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, outW, outH);

  // Executive header band
  ctx.fillStyle = '#14261E';
  ctx.fillRect(0, 0, outW, headerH);

  // Accent bar directly below header
  ctx.fillStyle = '#0F766E';
  ctx.fillRect(0, headerH, outW, accentH);

  const timestamp = formatExportTimestamp();

  // Header left title & metadata
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(22 * chromeScale)}px "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif`;
  ctx.fillText(`PT HERBACORE  ·  ${tabLabel.toUpperCase()}`, padX, Math.round(31 * chromeScale));

  ctx.fillStyle = '#D1FAE5';
  ctx.font = `500 ${Math.round(13 * chromeScale)}px "DM Sans", ui-sans-serif, system-ui, sans-serif`;
  ctx.fillText(
    `Scope: ${pduLabel}   |   Periode: ${periodLabel}   |   Satuan: ${unitLabel}`,
    padX,
    Math.round(57 * chromeScale)
  );

  // Header right timestamp badge text
  ctx.textAlign = 'right';
  ctx.fillStyle = '#E2E8F0';
  ctx.font = `500 ${Math.round(12.5 * chromeScale)}px "DM Sans", ui-sans-serif, system-ui, sans-serif`;
  ctx.fillText(`Diekspor: ${timestamp}`, outW - padX, Math.round(31 * chromeScale));

  ctx.fillStyle = '#6EE7B7';
  ctx.font = `600 ${Math.round(11.5 * chromeScale)}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillText(`PNG HD · ${outW.toLocaleString('id-ID')} × ${outH.toLocaleString('id-ID')} px`, outW - padX, Math.round(57 * chromeScale));

  // Captured report body
  ctx.drawImage(sourceCanvas, padX, headerH + accentH + bodyTopPad);

  // Quiet footer divider & attribution
  const footerLineY = outH - footerH;
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : '#D8E0DC';
  ctx.lineWidth = Math.max(1, chromeScale);
  ctx.beginPath();
  ctx.moveTo(padX, footerLineY);
  ctx.lineTo(outW - padX, footerLineY);
  ctx.stroke();

  const footerTextY = footerLineY + Math.round(footerH / 2);
  ctx.textAlign = 'left';
  ctx.fillStyle = isDark ? '#94A89E' : '#64756D';
  ctx.font = `500 ${Math.round(11.5 * chromeScale)}px "DM Sans", ui-sans-serif, system-ui, sans-serif`;
  ctx.fillText(
    'PT Herbacore · Laporan Konsolidasi Regional 5 PDU (Infografis PNG Resolusi Tinggi)',
    padX,
    footerTextY
  );

  ctx.textAlign = 'right';
  ctx.font = `500 ${Math.round(11 * chromeScale)}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillText(`${Math.round(safeScale * 100)}% skala`, outW - padX, footerTextY);

  const blob = await canvasToPngBlob(outCanvas);
  const fileName = `Herbacore-${sanitizeFileSegment(fileSlug)}-${sanitizeFileSegment(pduLabel)}-${getDateStamp()}-HD.png`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { fileName, width: outW, height: outH };
}
