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
  avgMonthlyKtn: number;
  latestMonthKtn: number;
  latestMonthLabel: string;
  sharePct: number;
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
  avgMonthlyActualKtn: number;
  topPdu: PduTargetProgress | null;
  pduRows: PduTargetProgress[];
  rankedRows: PduTargetProgress[];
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

  const getSellingInByYm = (d: PduDataset): Map<number, { tahun: number; bulanNo: number; bulan: string; karton: number }> => {
    const map = new Map<number, { tahun: number; bulanNo: number; bulan: string; karton: number }>();
    if (d.sellingInMonthly && d.sellingInMonthly.length > 0) {
      for (const s of d.sellingInMonthly) {
        const yr = s.tahun || 2026;
        const key = yr * 100 + s.bulanNo;
        const prev = map.get(key);
        if (prev) {
          prev.karton = Number((prev.karton + s.karton).toFixed(2));
        } else {
          map.set(key, {
            tahun: yr,
            bulanNo: s.bulanNo,
            bulan: s.bulan,
            karton: Number(s.karton.toFixed(2)),
          });
        }
      }
      return map;
    }
    // Fallback to monthly.sellingInKarton when sellingInMonthly line items are absent
    for (const m of d.monthly) {
      if (m.sellingInKarton <= 0) continue;
      const yr = m.tahun || 2026;
      const key = yr * 100 + m.bulanNo;
      map.set(key, {
        tahun: yr,
        bulanNo: m.bulanNo,
        bulan: m.bulan,
        karton: Number(m.sellingInKarton.toFixed(2)),
      });
    }
    return map;
  };

  const pduRows: PduTargetProgress[] = scopedProfiles.map((p) => {
    const d = datasets[p.id];
    const monthlyTarget = targets[p.id] ?? DEFAULT_MONTHLY_TARGETS_KTN[p.id];

    const entries: { tahun: number; bulanNo: number; bulan: string; val: number }[] =
      basis === 'selling-in'
        ? Array.from(getSellingInByYm(d).values())
            .filter(
              (x) =>
                matchesYear(x.tahun) &&
                (selectedMonth === 'all' ? true : x.bulanNo === selectedMonth)
            )
            .map((x) => ({ tahun: x.tahun, bulanNo: x.bulanNo, bulan: x.bulan, val: x.karton }))
        : d.monthly
            .filter(
              (m) =>
                matchesYear(m.tahun) &&
                (selectedMonth === 'all' ? true : m.bulanNo === selectedMonth)
            )
            .map((m) => ({
              tahun: m.tahun || 2026,
              bulanNo: m.bulanNo,
              bulan: m.bulan,
              val: m.realisasiKarton,
            }));

    entries.sort((a, b) => a.tahun * 100 + a.bulanNo - (b.tahun * 100 + b.bulanNo));
    const basisMonths = entries.filter((e) => e.val > 0);
    const hasBasisData = basisMonths.length > 0;
    const actualKtn = Number(entries.reduce((sum, e) => sum + e.val, 0).toFixed(2));
    const latestEntry = basisMonths[basisMonths.length - 1];
    const avgMonthlyKtn = hasBasisData ? Number((actualKtn / basisMonths.length).toFixed(2)) : 0;

    // Monthly targets apply ONLY to Selling-In (Pengambilan), never to Penjualan Keluar
    const targetTotalKtn =
      basis === 'selling-in'
        ? hasBasisData
          ? Number((monthlyTarget * basisMonths.length).toFixed(2))
          : selectedMonth !== 'all' && d.hasSalesData
          ? Number(monthlyTarget.toFixed(2))
          : 0
        : 0;

    const effectiveHasData =
      basis === 'selling-in'
        ? hasBasisData || (selectedMonth !== 'all' && d.hasSalesData)
        : hasBasisData;
    const gapKtn =
      basis === 'selling-in' && effectiveHasData
        ? Number((actualKtn - targetTotalKtn).toFixed(2))
        : 0;
    const achievementPct =
      basis === 'selling-in' && effectiveHasData && targetTotalKtn > 0
        ? Number(((actualKtn / targetTotalKtn) * 100).toFixed(1))
        : null;

    const status: PduTargetProgress['status'] = !effectiveHasData
      ? 'menunggu'
      : basis === 'realisasi'
      ? 'tercapai'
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
      avgMonthlyKtn,
      latestMonthKtn: latestEntry ? Number(latestEntry.val.toFixed(2)) : 0,
      latestMonthLabel: latestEntry ? latestEntry.bulan.slice(0, 3) : '—',
      sharePct: 0,
    };
  });

  const totalActualKtn = Number(
    pduRows.reduce((sum, r) => sum + r.actualKtn, 0).toFixed(2)
  );
  for (const r of pduRows) {
    r.sharePct = totalActualKtn > 0 ? Number(((r.actualKtn / totalActualKtn) * 100).toFixed(1)) : 0;
  }

  // Monthly series across scoped PDUs (for Target vs Actual or Actual Penjualan Keluar trend)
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
    const entries: { tahun: number; bulanNo: number; bulan: string; val: number }[] =
      basis === 'selling-in'
        ? Array.from(getSellingInByYm(d).values()).map((x) => ({
            tahun: x.tahun,
            bulanNo: x.bulanNo,
            bulan: x.bulan,
            val: x.karton,
          }))
        : d.monthly.map((m) => ({
            tahun: m.tahun || 2026,
            bulanNo: m.bulanNo,
            bulan: m.bulan,
            val: m.realisasiKarton,
          }));

    for (const e of entries) {
      if (!matchesYear(e.tahun)) continue;
      if (e.val <= 0) continue;
      const key = e.tahun * 100 + e.bulanNo;
      let bucket = monthBuckets.get(key);
      if (!bucket) {
        bucket = {
          tahun: e.tahun,
          bulanNo: e.bulanNo,
          bulan: e.bulan,
          actualKtn: 0,
          targetKtn: 0,
          activePdus: new Set<PduId>(),
        };
        monthBuckets.set(key, bucket);
      }
      bucket.actualKtn = Number((bucket.actualKtn + e.val).toFixed(2));
      if (basis === 'selling-in' && !bucket.activePdus.has(p.id)) {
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
      const gapKtn = basis === 'selling-in' ? Number((b.actualKtn - b.targetKtn).toFixed(2)) : 0;
      const achievementPct =
        basis === 'selling-in' && b.targetKtn > 0
          ? Number(((b.actualKtn / b.targetKtn) * 100).toFixed(1))
          : null;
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
  const totalGapKtn =
    basis === 'selling-in' ? Number((totalActualKtn - totalActiveTargetKtn).toFixed(2)) : 0;
  const overallAchievementPct =
    basis === 'selling-in' && totalActiveTargetKtn > 0
      ? Number(((totalActualKtn / totalActiveTargetKtn) * 100).toFixed(1))
      : null;

  const rankedRows = [...pduRows].sort((a, b) => b.actualKtn - a.actualKtn);
  const avgMonthlyActualKtn =
    monthlySeries.length > 0
      ? Number((totalActualKtn / monthlySeries.length).toFixed(2))
      : 0;

  return {
    basis,
    totalMonthlyTargetKtn,
    totalActiveTargetKtn,
    totalActualKtn,
    totalGapKtn,
    overallAchievementPct,
    pdusWithBasisData: pduRows.filter((r) => r.hasBasisData).length,
    avgMonthlyActualKtn,
    topPdu: rankedRows.find((r) => r.actualKtn > 0) || null,
    pduRows,
    rankedRows,
    monthlySeries,
  };
}

export interface QuarterTargetMonthBreakdown {
  bulanNo: number;
  label: string;
  actualKtn: number;
  targetKtn: number;
  gapKtn: number;
  hasData: boolean;
}

export interface QuarterOption {
  key: string; // e.g. "2026-Q4"
  tahun: number;
  quarter: 1 | 2 | 3 | 4;
  label: string;
}

export interface QuarterTargetResult {
  tahun: number;
  quarter: 1 | 2 | 3 | 4;
  label: string;
  monthsLabel: string; // e.g. "Okt–Nov 2026"
  fullQuarterMonthsLabel: string; // e.g. "Okt–Des 2026"
  elapsedMonths: number;
  totalQuarterMonths: number;
  actualKtn: number;
  qtdTargetKtn: number;
  fullQuarterTargetKtn: number;
  gapKtn: number;
  fullGapKtn: number;
  achievementPct: number | null;
  fullAchievementPct: number | null;
  status: 'tercapai' | 'hampir' | 'kurang' | 'menunggu';
  months: QuarterTargetMonthBreakdown[];
  availableQuarters: QuarterOption[];
}

const QUARTER_MONTH_NAMES: Record<number, string> = {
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

function getQuarterFromMonth(monthNo: number): 1 | 2 | 3 | 4 {
  return (Math.floor((Math.max(1, Math.min(12, monthNo)) - 1) / 3) + 1) as 1 | 2 | 3 | 4;
}

export function computeQuarterTargetProgress(
  datasets: Record<PduId, PduDataset>,
  targets: Record<PduId, number>,
  selectedPdu: PduId | 'all',
  selectedYear: number | 'all',
  selectedMonth: number | 'all',
  overrideQuarterKey?: string | null
): QuarterTargetResult {
  const scopedProfiles = PDU_PROFILES.filter(
    (p) => selectedPdu === 'all' || p.id === selectedPdu
  );

  const monthlySellingIn = new Map<string, number>(); // key: `${yr}-${bulanNo}`
  const quarterSet = new Map<string, QuarterOption>();
  let latestYr = 2026;
  let latestM = 1;
  let foundAny = false;

  for (const p of scopedProfiles) {
    const d = datasets[p.id];
    const pduYm = new Map<string, { yr: number; m: number; ktn: number }>();

    if (d.sellingInMonthly && d.sellingInMonthly.length > 0) {
      for (const s of d.sellingInMonthly) {
        const yr = s.tahun || 2026;
        if (selectedYear !== 'all' && yr !== selectedYear) continue;
        const k = `${yr}-${s.bulanNo}`;
        const prev = pduYm.get(k);
        if (prev) prev.ktn += s.karton;
        else pduYm.set(k, { yr, m: s.bulanNo, ktn: s.karton });
      }
    } else {
      for (const row of d.monthly) {
        if (row.sellingInKarton <= 0) continue;
        const yr = row.tahun || 2026;
        if (selectedYear !== 'all' && yr !== selectedYear) continue;
        const k = `${yr}-${row.bulanNo}`;
        pduYm.set(k, { yr, m: row.bulanNo, ktn: row.sellingInKarton });
      }
    }

    for (const item of pduYm.values()) {
      if (item.ktn <= 0) continue;
      const k = `${item.yr}-${item.m}`;
      monthlySellingIn.set(k, (monthlySellingIn.get(k) || 0) + item.ktn);

      const q = getQuarterFromMonth(item.m);
      const qKey = `${item.yr}-Q${q}`;
      if (!quarterSet.has(qKey)) {
        quarterSet.set(qKey, { key: qKey, tahun: item.yr, quarter: q, label: `Q${q} ${item.yr}` });
      }
      if (!foundAny || item.yr * 100 + item.m > latestYr * 100 + latestM) {
        latestYr = item.yr;
        latestM = item.m;
        foundAny = true;
      }
    }
  }

  const availableQuarters = Array.from(quarterSet.values()).sort(
    (a, b) => a.tahun * 10 + a.quarter - (b.tahun * 10 + b.quarter)
  );

  // Choose target quarter
  let qYear = selectedYear !== 'all' ? selectedYear : latestYr;
  let qNum: 1 | 2 | 3 | 4 =
    selectedMonth !== 'all'
      ? getQuarterFromMonth(selectedMonth)
      : foundAny
      ? getQuarterFromMonth(latestM)
      : 4;

  if (overrideQuarterKey && quarterSet.has(overrideQuarterKey)) {
    const picked = quarterSet.get(overrideQuarterKey)!;
    qYear = picked.tahun;
    qNum = picked.quarter;
  }

  const qStart = (qNum - 1) * 3 + 1;
  const qMonths = [qStart, qStart + 1, qStart + 2];

  const totalMonthlyTarget = scopedProfiles.reduce(
    (sum, p) => sum + (targets[p.id] ?? DEFAULT_MONTHLY_TARGETS_KTN[p.id]),
    0
  );

  const months: QuarterTargetMonthBreakdown[] = qMonths.map((mNo) => {
    const actual = Number((monthlySellingIn.get(`${qYear}-${mNo}`) || 0).toFixed(2));
    const hasData = actual > 0;
    return {
      bulanNo: mNo,
      label: QUARTER_MONTH_NAMES[mNo] || String(mNo),
      actualKtn: actual,
      targetKtn: Number(totalMonthlyTarget.toFixed(2)),
      gapKtn: Number((actual - totalMonthlyTarget).toFixed(2)),
      hasData,
    };
  });

  const dataMonths = months.filter((m) => m.hasData);
  const lastDataIdx = months.reduce((last, m, idx) => (m.hasData ? idx : last), -1);
  const elapsedMonths = lastDataIdx >= 0 ? lastDataIdx + 1 : 0;
  const hasQuarterData = dataMonths.length > 0;

  const actualKtn = Number(months.reduce((sum, m) => sum + m.actualKtn, 0).toFixed(2));
  const qtdTargetKtn = Number((totalMonthlyTarget * (elapsedMonths || 0)).toFixed(2));
  const fullQuarterTargetKtn = Number((totalMonthlyTarget * 3).toFixed(2));
  const gapKtn = hasQuarterData ? Number((actualKtn - qtdTargetKtn).toFixed(2)) : 0;
  const fullGapKtn = hasQuarterData ? Number((actualKtn - fullQuarterTargetKtn).toFixed(2)) : 0;
  const achievementPct =
    hasQuarterData && qtdTargetKtn > 0
      ? Number(((actualKtn / qtdTargetKtn) * 100).toFixed(1))
      : null;
  const fullAchievementPct =
    hasQuarterData && fullQuarterTargetKtn > 0
      ? Number(((actualKtn / fullQuarterTargetKtn) * 100).toFixed(1))
      : null;

  const status: QuarterTargetResult['status'] = !hasQuarterData
    ? 'menunggu'
    : (achievementPct ?? 0) >= 100
    ? 'tercapai'
    : (achievementPct ?? 0) >= 75
    ? 'hampir'
    : 'kurang';

  const startLabel = QUARTER_MONTH_NAMES[qMonths[0]];
  const endLabel = QUARTER_MONTH_NAMES[qMonths[2]];
  const elapsedEndLabel = elapsedMonths > 0 ? QUARTER_MONTH_NAMES[qMonths[elapsedMonths - 1]] : endLabel;
  const monthsLabel =
    elapsedMonths === 1
      ? `${startLabel} ${qYear}`
      : elapsedMonths > 1
      ? `${startLabel}–${elapsedEndLabel} ${qYear}`
      : `${startLabel}–${endLabel} ${qYear}`;

  return {
    tahun: qYear,
    quarter: qNum,
    label: `Q${qNum} ${qYear}`,
    monthsLabel,
    fullQuarterMonthsLabel: `${startLabel}–${endLabel} ${qYear}`,
    elapsedMonths,
    totalQuarterMonths: 3,
    actualKtn,
    qtdTargetKtn,
    fullQuarterTargetKtn,
    gapKtn,
    fullGapKtn,
    achievementPct,
    fullAchievementPct,
    status,
    months,
    availableQuarters,
  };
}

