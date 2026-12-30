import { PduDataset, PduId } from '../types/data';
import { PDU_PROFILES } from '../data/masterData';

export const TARGET_STORAGE_KEY = 'herbacore_pdu_monthly_targets_v1';

/**
 * Default monthly distributor pickup targets (in Karton / bulan).
 * Salesmen (SPR) are intentionally excluded — their KPI is visit-only in a separate app.
 */
export const DEFAULT_MONTHLY_TARGETS_KTN: Record<PduId, number> = {
  'bina-mitra': 20,
  binaya: 25,
  bouty: 25,
  parama: 15,
  djs: 64,
};

export type TargetBasis = 'selling-in' | 'realisasi';

export function loadMonthlyTargets(): Record<PduId, number> {
  if (typeof window === 'undefined') return { ...DEFAULT_MONTHLY_TARGETS_KTN };
  try {
    const raw = localStorage.getItem(TARGET_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MONTHLY_TARGETS_KTN };
    const parsed = JSON.parse(raw) as Partial<Record<PduId, number>>;
    const next: Record<PduId, number> = { ...DEFAULT_MONTHLY_TARGETS_KTN };
    for (const p of PDU_PROFILES) {
      const val = Number(parsed[p.id]);
      if (Number.isFinite(val) && val >= 0) {
        next[p.id] = val;
      }
    }
    return next;
  } catch {
    return { ...DEFAULT_MONTHLY_TARGETS_KTN };
  }
}

export function saveMonthlyTargets(targets: Record<PduId, number>): void {
  try {
    localStorage.setItem(TARGET_STORAGE_KEY, JSON.stringify(targets));
  } catch {
    // ignore storage errors
  }
}

export interface PduTargetProgress {
  pduId: PduId;
  nama: string;
  shortName: string;
  color: string;
  monthlyTargetKtn: number;
  activeMonthCount: number;
  hasBasisData: boolean;
  targetTotalKtn: number;
  actualKtn: number;
  gapKtn: number;
  achievementPct: number | null;
  status: 'tercapai' | 'hampir' | 'kurang' | 'menunggu';
}

export interface MonthlyTargetPoint {
  key: string;
  tahun: number;
  bulanNo: number;
  label: string;
  fullLabel: string;
  targetKtn: number;
  actualKtn: number;
  achievementPct: number | null;
  gapKtn: number;
}

export interface TargetSummaryResult {
  basis: TargetBasis;
  totalMonthlyTargetKtn: number;
  totalActiveTargetKtn: number;
  totalActualKtn: number;
  totalGapKtn: number;
  overallAchievementPct: number | null;
  pdusWithBasisData: number;
  pduRows: PduTargetProgress[];
  monthlySeries: MonthlyTargetPoint[];
}

export function computeTargetProgress(
  datasets: Record<PduId, PduDataset>,
  targets: Record<PduId, number>,
  basis: TargetBasis,
  selectedPdu: PduId | 'all',
  selectedYear: number | 'all',
  selectedMonth: number | 'all'
): TargetSummaryResult {
  const scopedProfiles = PDU_PROFILES.filter(
    (p) => selectedPdu === 'all' || p.id === selectedPdu
  );

  const matchesYear = (yr: number | undefined) =>
    selectedYear === 'all' ? true : (yr || 2026) === selectedYear;

  const pduRows: PduTargetProgress[] = scopedProfiles.map((p) => {
    const d = datasets[p.id];
    const monthlyTarget = targets[p.id] ?? DEFAULT_MONTHLY_TARGETS_KTN[p.id];

    const filteredMonthly = d.monthly.filter(
      (m) =>
        matchesYear(m.tahun) &&
        (selectedMonth === 'all' ? true : m.bulanNo === selectedMonth)
    );

    const basisMonths = filteredMonthly.filter((m) =>
      basis === 'selling-in' ? m.sellingInKarton > 0 : m.realisasiKarton > 0
    );

    const hasBasisData = basisMonths.length > 0;
    const activeMonthCount = hasBasisData ? basisMonths.length : selectedMonth !== 'all' ? 1 : 0;
    const actualKtn = Number(
      filteredMonthly
        .reduce(
          (sum, m) => sum + (basis === 'selling-in' ? m.sellingInKarton : m.realisasiKarton),
          0
        )
        .toFixed(2)
    );

    // If a specific month is chosen, target is always 1x monthlyTarget even if actual is 0 for a dataset with sales
    const targetTotalKtn = hasBasisData
      ? Number((monthlyTarget * basisMonths.length).toFixed(2))
      : selectedMonth !== 'all' && d.hasSalesData
      ? Number(monthlyTarget.toFixed(2))
      : 0;

    const effectiveHasData = hasBasisData || (selectedMonth !== 'all' && d.hasSalesData);
    const gapKtn = effectiveHasData ? Number((actualKtn - targetTotalKtn).toFixed(2)) : 0;
    const achievementPct =
      effectiveHasData && targetTotalKtn > 0
        ? Number(((actualKtn / targetTotalKtn) * 100).toFixed(1))
        : null;

    const status: PduTargetProgress['status'] = !effectiveHasData
      ? 'menunggu'
      : (achievementPct ?? 0) >= 100
      ? 'tercapai'
      : (achievementPct ?? 0) >= 75
      ? 'hampir'
      : 'kurang';

    return {
      pduId: p.id,
      nama: p.nama,
      shortName: p.shortName,
      color: p.color,
      monthlyTargetKtn: monthlyTarget,
      activeMonthCount: effectiveHasData ? Math.max(1, basisMonths.length) : 0,
      hasBasisData: effectiveHasData,
      targetTotalKtn,
      actualKtn,
      gapKtn,
      achievementPct,
      status,
    };
  });

  // Monthly series across scoped PDUs (for 3D/2D Target vs Actual chart)
  const monthBuckets = new Map<
    number,
    {
      tahun: number;
      bulanNo: number;
      bulan: string;
      actualKtn: number;
      targetKtn: number;
      activePdus: Set<PduId>;
    }
  >();

  for (const p of scopedProfiles) {
    const d = datasets[p.id];
    const monthlyTarget = targets[p.id] ?? DEFAULT_MONTHLY_TARGETS_KTN[p.id];
    for (const m of d.monthly) {
      if (!matchesYear(m.tahun)) continue;
      const val = basis === 'selling-in' ? m.sellingInKarton : m.realisasiKarton;
      if (val <= 0) continue;
      const yr = m.tahun || 2026;
      const key = yr * 100 + m.bulanNo;
      let bucket = monthBuckets.get(key);
      if (!bucket) {
        bucket = {
          tahun: yr,
          bulanNo: m.bulanNo,
          bulan: m.bulan,
          actualKtn: 0,
          targetKtn: 0,
          activePdus: new Set<PduId>(),
        };
        monthBuckets.set(key, bucket);
      }
      bucket.actualKtn = Number((bucket.actualKtn + val).toFixed(2));
      if (!bucket.activePdus.has(p.id)) {
        bucket.activePdus.add(p.id);
        bucket.targetKtn = Number((bucket.targetKtn + monthlyTarget).toFixed(2));
      }
    }
  }

  const yearsPresent = new Set(Array.from(monthBuckets.values()).map((b) => b.tahun));
  const multiYear = yearsPresent.size > 1;

  const monthlySeries: MonthlyTargetPoint[] = Array.from(monthBuckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([key, b]) => {
      const short = b.bulan.slice(0, 3);
      const label = multiYear ? `${short} ${String(b.tahun).slice(-2)}` : short;
      const fullLabel = multiYear ? `${b.bulan} ${b.tahun}` : b.bulan;
      const gapKtn = Number((b.actualKtn - b.targetKtn).toFixed(2));
      const achievementPct =
        b.targetKtn > 0 ? Number(((b.actualKtn / b.targetKtn) * 100).toFixed(1)) : null;
      return {
        key: String(key),
        tahun: b.tahun,
        bulanNo: b.bulanNo,
        label,
        fullLabel,
        targetKtn: b.targetKtn,
        actualKtn: b.actualKtn,
        achievementPct,
        gapKtn,
      };
    });

  const totalMonthlyTargetKtn = Number(
    scopedProfiles.reduce((sum, p) => sum + (targets[p.id] ?? 0), 0).toFixed(2)
  );
  const totalActiveTargetKtn = Number(
    pduRows.reduce((sum, r) => sum + r.targetTotalKtn, 0).toFixed(2)
  );
  const totalActualKtn = Number(
    pduRows.reduce((sum, r) => sum + r.actualKtn, 0).toFixed(2)
  );
  const totalGapKtn = Number((totalActualKtn - totalActiveTargetKtn).toFixed(2));
  const overallAchievementPct =
    totalActiveTargetKtn > 0
      ? Number(((totalActualKtn / totalActiveTargetKtn) * 100).toFixed(1))
      : null;

  return {
    basis,
    totalMonthlyTargetKtn,
    totalActiveTargetKtn,
    totalActualKtn,
    totalGapKtn,
    overallAchievementPct,
    pdusWithBasisData: pduRows.filter((r) => r.hasBasisData).length,
    pduRows,
    monthlySeries,
  };
}
