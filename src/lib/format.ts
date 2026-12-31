export function fmtInt(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Math.round(value || 0));
}

export function fmtDec(value: number, digits = 1): string {
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number.isFinite(value) ? value : 0);
}

export function fmtPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${fmtDec(value, digits)}%`;
}

export function fmtCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${fmtDec(value / 1_000_000_000, 2)} M`;
  if (abs >= 1_000_000) return `${fmtDec(value / 1_000_000, 1)} jt`;
  if (abs >= 1_000) return `${fmtDec(value / 1_000, 1)} rb`;
  return fmtInt(value);
}

export function fmtRupiahCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `Rp ${fmtDec(value / 1_000_000_000, 2)} M`;
  if (abs >= 1_000_000) return `Rp ${fmtDec(value / 1_000_000, 1)} jt`;
  if (abs >= 1_000) return `Rp ${fmtDec(value / 1_000, 0)} rb`;
  return `Rp ${fmtInt(value)}`;
}

export function fmtRupiah(value: number): string {
  return `Rp ${new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Math.round(value || 0))}`;
}

export function fmtQtyByUnit(pcs: number, karton: number, unit: 'pcs' | 'karton'): string {
  if (unit === 'karton') {
    return fmtDec(karton, 2);
  }
  return fmtInt(pcs);
}

export function unitSuffix(unit: 'pcs' | 'karton'): string {
  return unit === 'karton' ? 'Ktn' : 'PCS';
}

export const MONTH_ORDER = [
  'JANUARI',
  'FEBRUARI',
  'MARET',
  'APRIL',
  'MEI',
  'JUNI',
  'JULI',
  'AGUSTUS',
  'SEPTEMBER',
  'OKTOBER',
  'NOVEMBER',
  'DESEMBER',
];

export const MONTH_SHORT: Record<number, string> = {
  1: 'Jan',
  2: 'Feb',
  3: 'Mar',
  4: 'Apr',
  5: 'Mei',
  6: 'Jun',
  7: 'Jul',
  8: 'Agu',
  9: 'Sep',
  10: 'Okt',
  11: 'Nov',
  12: 'Des',
};

export function normalizeMonth(raw: string): { bulanNo: number; bulan: string } | null {
  const s = (raw || '').toUpperCase().trim();
  if (!s) return null;
  if (s.includes('JAN')) return { bulanNo: 1, bulan: 'JANUARI' };
  if (s.includes('FEB') || s.includes('PEB')) return { bulanNo: 2, bulan: 'FEBRUARI' };
  if (s.includes('MAR')) return { bulanNo: 3, bulan: 'MARET' };
  if (s.includes('APR')) return { bulanNo: 4, bulan: 'APRIL' };
  if (s.includes('MEI') || s.includes('MAY')) return { bulanNo: 5, bulan: 'MEI' };
  if (s.includes('JUN')) return { bulanNo: 6, bulan: 'JUNI' };
  if (s.includes('JUL')) return { bulanNo: 7, bulan: 'JULI' };
  if (s.includes('AGU') || s.includes('AUG') || s.includes('AGT')) return { bulanNo: 8, bulan: 'AGUSTUS' };
  if (s.includes('SEP')) return { bulanNo: 9, bulan: 'SEPTEMBER' };
  if (s.includes('OKT') || s.includes('OCT')) return { bulanNo: 10, bulan: 'OKTOBER' };
  if (s.includes('NOV') || s.includes('NOP')) return { bulanNo: 11, bulan: 'NOVEMBER' };
  if (s.includes('DES') || s.includes('DEC')) return { bulanNo: 12, bulan: 'DESEMBER' };
  return null;
}
