import { PduDataset, PduId, StockRecord } from '../types/data';
import { PDU_MAP, PDU_PROFILES, PRODUCT_MAP } from '../data/masterData';

export const ADJUSTMENT_STORAGE_KEY = 'herbacore_stock_adjustments_v1';

export type AdjustmentType = 'retur' | 'rusak' | 'ed' | 'opname';

export interface StockAdjustmentEntry {
  id: string;
  pduId: PduId;
  tahun: number;
  bulanNo: number;
  kodeProduk: string;
  tipe: AdjustmentType;
  /** Signed PCS impact for opname; positive magnitude for retur (+), rusak (-), ed (-) */
  qtyPcs: number;
  catatan: string;
  updatedAt: string;
}

export const ADJUSTMENT_TYPE_META: Record<
  AdjustmentType,
  { label: string; signLabel: string; color: string; effect: 1 | -1 | 0 }
> = {
  retur: { label: 'Retur Masuk', signLabel: '+', color: '#0284C7', effect: 1 },
  rusak: { label: 'Barang Rusak', signLabel: '−', color: '#DC2626', effect: -1 },
  ed: { label: 'Kadaluarsa (ED)', signLabel: '−', color: '#B45309', effect: -1 },
  opname: { label: 'Koreksi Opname', signLabel: '±', color: '#7C3AED', effect: 0 },
};

export function loadStockAdjustments(): StockAdjustmentEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ADJUSTMENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StockAdjustmentEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveStockAdjustments(list: StockAdjustmentEntry[]): void {
  try {
    localStorage.setItem(ADJUSTMENT_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export function getAdjustmentSignedPcs(entry: StockAdjustmentEntry): number {
  if (entry.tipe === 'retur') return Math.abs(entry.qtyPcs);
  if (entry.tipe === 'rusak' || entry.tipe === 'ed') return -Math.abs(entry.qtyPcs);
  return entry.qtyPcs; // opname can be + or -
}

export interface MovementAuditRow {
  key: string;
  pduId: PduId;
  pduName: string;
  tahun: number;
  bulanNo: number;
  bulan: string;
  kodeProduk: string;
  prodName: string;
  stokAwalPcs: number;
  masukPcs: number;
  keluarPcs: number;
  fileRusakPcs: number;
  manualReturPcs: number;
  manualRusakPcs: number;
  manualEdPcs: number;
  manualOpnamePcs: number;
  expectedEndPcs: number;
  recordedEndPcs: number;
  selisihPcs: number;
  status: 'cocok' | 'selisih';
  notes: StockAdjustmentEntry[];
}

export interface CarryOverAuditRow {
  key: string;
  pduId: PduId;
  pduName: string;
  kodeProduk: string;
  prodName: string;
  prevBulan: string;
  currBulan: string;
  prevEndingPcs: number;
  currOpeningPcs: number;
  selisihPcs: number;
  status: 'cocok' | 'selisih';
}

export interface FlowCheckRow {
  pduId: PduId;
  pduName: string;
  prevBulan: string;
  currBulan: string;
  prevEndingPcs: number;
  siMasukPcs: number;
  realisasiKeluarPcs: number;
  expectedEndPcs: number;
  recordedEndPcs: number;
  selisihPcs: number;
}

export interface SkippedCarryOverGap {
  pduId: PduId;
  pduName: string;
  prevBulan: string;
  currBulan: string;
  prevYm: number;
  currYm: number;
}

export interface StockReconciliationReport {
  movementRows: MovementAuditRow[];
  carryOverRows: CarryOverAuditRow[];
  skippedCarryOverGaps: SkippedCarryOverGap[];
  flowChecks: FlowCheckRow[];
  totalChecked: number;
  matchedCount: number;
  mismatchCount: number;
  carryOverMismatchCount: number;
  totalReturPcs: number;
  totalRusakPcs: number;
  totalEdPcs: number;
  totalOpnamePcs: number;
}

function isConsecutiveYm(prevYm: number, currYm: number): boolean {
  const prevY = Math.floor(prevYm / 100);
  const prevM = prevYm % 100;
  const currY = Math.floor(currYm / 100);
  const currM = currYm % 100;
  return prevM === 12
    ? currY === prevY + 1 && currM === 1
    : currY === prevY && currM === prevM + 1;
}

export function auditSingleStockList(stockRows: StockRecord[]): {
  checked: number;
  matched: number;
  mismatches: { kodeProduk: string; bulan: string; selisihPcs: number }[];
} {
  let checked = 0;
  let matched = 0;
  const mismatches: { kodeProduk: string; bulan: string; selisihPcs: number }[] = [];

  for (const s of stockRows) {
    if (s.stokAwalPcs === undefined) continue;
    checked += 1;
    const expected = s.stokAwalPcs + (s.masukPcs || 0) - (s.keluarPcs || 0) - (s.rusakPcs || 0);
    const diff = s.qtyPcs - expected;
    if (Math.abs(diff) < 1) {
      matched += 1;
    } else {
      mismatches.push({
        kodeProduk: s.kodeProduk,
        bulan: s.bulan,
        selisihPcs: Math.round(diff),
      });
    }
  }
  return { checked, matched, mismatches };
}

export function computeStockReconciliation(
  datasets: Record<PduId, PduDataset>,
  adjustments: StockAdjustmentEntry[],
  selectedPdu: PduId | 'all',
  selectedYear: number | 'all',
  selectedMonth: number | 'all'
): StockReconciliationReport {
  const scopedProfiles = PDU_PROFILES.filter(
    (p) => selectedPdu === 'all' || p.id === selectedPdu
  );
  const matchesYear = (yr: number | undefined) =>
    selectedYear === 'all' ? true : (yr || 2026) === selectedYear;

  const movementRows: MovementAuditRow[] = [];
  const carryOverRows: CarryOverAuditRow[] = [];
  const skippedCarryOverGaps: SkippedCarryOverGap[] = [];
  const flowChecks: FlowCheckRow[] = [];

  let totalReturPcs = 0;
  let totalRusakPcs = 0;
  let totalEdPcs = 0;
  let totalOpnamePcs = 0;

  for (const a of adjustments) {
    if (selectedPdu !== 'all' && a.pduId !== selectedPdu) continue;
    if (!matchesYear(a.tahun)) continue;
    if (selectedMonth !== 'all' && a.bulanNo !== selectedMonth) continue;
    if (a.tipe === 'retur') totalReturPcs += Math.abs(a.qtyPcs);
    else if (a.tipe === 'rusak') totalRusakPcs += Math.abs(a.qtyPcs);
    else if (a.tipe === 'ed') totalEdPcs += Math.abs(a.qtyPcs);
    else totalOpnamePcs += a.qtyPcs;
  }

  for (const p of scopedProfiles) {
    const d = datasets[p.id];
    const pduStock = d.stock.filter((s) => matchesYear(s.tahun));

    // 1. Movement reconciliation rows (every row with stokAwalPcs)
    for (const s of pduStock) {
      if (s.stokAwalPcs === undefined) continue;
      const yr = s.tahun || 2026;
      if (selectedMonth !== 'all' && s.bulanNo !== selectedMonth) continue;

      const rowAdj = adjustments.filter(
        (a) =>
          a.pduId === p.id &&
          a.tahun === yr &&
          a.bulanNo === s.bulanNo &&
          a.kodeProduk === s.kodeProduk
      );
      const manualReturPcs = rowAdj
        .filter((a) => a.tipe === 'retur')
        .reduce((sum, a) => sum + Math.abs(a.qtyPcs), 0);
      const manualRusakPcs = rowAdj
        .filter((a) => a.tipe === 'rusak')
        .reduce((sum, a) => sum + Math.abs(a.qtyPcs), 0);
      const manualEdPcs = rowAdj
        .filter((a) => a.tipe === 'ed')
        .reduce((sum, a) => sum + Math.abs(a.qtyPcs), 0);
      const manualOpnamePcs = rowAdj
        .filter((a) => a.tipe === 'opname')
        .reduce((sum, a) => sum + a.qtyPcs, 0);

      const fileRusakPcs = s.rusakPcs || 0;
      const expectedEndPcs =
        s.stokAwalPcs +
        (s.masukPcs || 0) -
        (s.keluarPcs || 0) -
        fileRusakPcs +
        manualReturPcs -
        manualRusakPcs -
        manualEdPcs +
        manualOpnamePcs;
      const selisihPcs = Math.round(s.qtyPcs - expectedEndPcs);

      movementRows.push({
        key: `${p.id}-${yr}-${s.bulanNo}-${s.kodeProduk}`,
        pduId: p.id,
        pduName: PDU_MAP[p.id].shortName,
        tahun: yr,
        bulanNo: s.bulanNo,
        bulan: s.bulan,
        kodeProduk: s.kodeProduk,
        prodName: PRODUCT_MAP[s.kodeProduk]?.displayName || s.kodeProduk,
        stokAwalPcs: Math.round(s.stokAwalPcs),
        masukPcs: Math.round(s.masukPcs || 0),
        keluarPcs: Math.round(s.keluarPcs || 0),
        fileRusakPcs: Math.round(fileRusakPcs),
        manualReturPcs: Math.round(manualReturPcs),
        manualRusakPcs: Math.round(manualRusakPcs),
        manualEdPcs: Math.round(manualEdPcs),
        manualOpnamePcs: Math.round(manualOpnamePcs),
        expectedEndPcs: Math.round(expectedEndPcs),
        recordedEndPcs: Math.round(s.qtyPcs),
        selisihPcs,
        status: Math.abs(selisihPcs) < 1 ? 'cocok' : 'selisih',
        notes: rowAdj,
      });
    }

    // 2. Carry-over check between consecutive stock months per SKU
    const yms = Array.from(new Set(pduStock.map((s) => (s.tahun || 2026) * 100 + s.bulanNo))).sort(
      (a, b) => a - b
    );
    for (let i = 1; i < yms.length; i += 1) {
      const prevYm = yms[i - 1];
      const currYm = yms[i];
      if (selectedMonth !== 'all' && currYm % 100 !== selectedMonth) continue;

      const prevRows = pduStock.filter((s) => (s.tahun || 2026) * 100 + s.bulanNo === prevYm);
      const currRows = pduStock.filter((s) => (s.tahun || 2026) * 100 + s.bulanNo === currYm);

      if (!isConsecutiveYm(prevYm, currYm)) {
        if (prevRows.length > 0 && currRows.length > 0) {
          skippedCarryOverGaps.push({
            pduId: p.id,
            pduName: PDU_MAP[p.id].shortName,
            prevBulan: prevRows[0].bulan,
            currBulan: currRows[0].bulan,
            prevYm,
            currYm,
          });
        }
        continue;
      }

      for (const curr of currRows) {
        if (curr.stokAwalPcs === undefined) continue;
        const prev = prevRows.find((r) => r.kodeProduk === curr.kodeProduk);
        if (!prev) continue;
        const selisihPcs = Math.round(curr.stokAwalPcs - prev.qtyPcs);
        carryOverRows.push({
          key: `co-${p.id}-${prevYm}-${currYm}-${curr.kodeProduk}`,
          pduId: p.id,
          pduName: PDU_MAP[p.id].shortName,
          kodeProduk: curr.kodeProduk,
          prodName: PRODUCT_MAP[curr.kodeProduk]?.displayName || curr.kodeProduk,
          prevBulan: prev.bulan,
          currBulan: curr.bulan,
          prevEndingPcs: Math.round(prev.qtyPcs),
          currOpeningPcs: Math.round(curr.stokAwalPcs),
          selisihPcs,
          status: Math.abs(selisihPcs) < 1 ? 'cocok' : 'selisih',
        });
      }
    }

    // 3. Macro flow check (Prev Stock + Selling-In - Realisasi vs Ending Stock) for full-sales PDUs
    if (d.hasSalesData && yms.length >= 2) {
      const currYm =
        selectedMonth !== 'all'
          ? yms.filter((ym) => ym % 100 === selectedMonth).pop() ?? null
          : yms[yms.length - 1];
      const prevYm = currYm !== null ? yms.filter((ym) => ym < currYm).pop() ?? null : null;
      if (currYm !== null && prevYm !== null) {
        const prevRows = pduStock.filter((s) => (s.tahun || 2026) * 100 + s.bulanNo === prevYm);
        const currRows = pduStock.filter((s) => (s.tahun || 2026) * 100 + s.bulanNo === currYm);
        const monthSales = d.monthly.find(
          (m) => (m.tahun || 2026) * 100 + m.bulanNo === currYm
        );
        if (monthSales && prevRows.length > 0 && currRows.length > 0) {
          const prevEndingPcs = Math.round(prevRows.reduce((a, b) => a + b.qtyPcs, 0));
          const recordedEndPcs = Math.round(currRows.reduce((a, b) => a + b.qtyPcs, 0));
          const siMasukPcs = Math.round(monthSales.sellingInPcs);
          const realisasiKeluarPcs = Math.round(monthSales.realisasiPcs);
          const expectedEndPcs = prevEndingPcs + siMasukPcs - realisasiKeluarPcs;
          flowChecks.push({
            pduId: p.id,
            pduName: PDU_MAP[p.id].shortName,
            prevBulan: prevRows[0].bulan,
            currBulan: currRows[0].bulan,
            prevEndingPcs,
            siMasukPcs,
            realisasiKeluarPcs,
            expectedEndPcs,
            recordedEndPcs,
            selisihPcs: recordedEndPcs - expectedEndPcs,
          });
        }
      }
    }
  }

  // Sort mismatches first so leaders spot discrepancies immediately
  movementRows.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'selisih' ? -1 : 1;
    return Math.abs(b.selisihPcs) - Math.abs(a.selisihPcs);
  });
  carryOverRows.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'selisih' ? -1 : 1;
    return Math.abs(b.selisihPcs) - Math.abs(a.selisihPcs);
  });

  const matchedCount = movementRows.filter((r) => r.status === 'cocok').length;
  const mismatchCount = movementRows.filter((r) => r.status === 'selisih').length;
  const carryOverMismatchCount = carryOverRows.filter((r) => r.status === 'selisih').length;

  return {
    movementRows,
    carryOverRows,
    skippedCarryOverGaps,
    flowChecks,
    totalChecked: movementRows.length,
    matchedCount,
    mismatchCount,
    carryOverMismatchCount,
    totalReturPcs: Math.round(totalReturPcs),
    totalRusakPcs: Math.round(totalRusakPcs),
    totalEdPcs: Math.round(totalEdPcs),
    totalOpnamePcs: Math.round(totalOpnamePcs),
  };
}
