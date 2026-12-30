import { MonthlySummaryRow, PduDataset, PduId } from '../types/data';
import { PDU_PROFILES, PRODUCT_MAP } from '../data/masterData';

export const LEAD_TIME_DAYS = 14;
export const SAFETY_BUFFER_DAYS = 14;
export const ROP_DAYS = LEAD_TIME_DAYS + SAFETY_BUFFER_DAYS; // 28 days
export const TARGET_COVER_DAYS = 60; // 2 months optimal cover

export type StockRiskLevel = 'HABIS' | 'KRITIS' | 'WASPADA' | 'AMAN' | 'OVERSTOCK' | 'NAIK';

export interface VelocityResult {
  rawAvgMonthlyPcs: number;
  wmaMonthlyPcs: number;
  dailyBurnPcs: number;
  trendLabel: 'Naik' | 'Stabil' | 'Melambat';
  hasOutlierSpike: boolean;
  outlierMonth?: string;
}

export interface PduStockForecast {
  pduId: PduId;
  nama: string;
  shortName: string;
  latestMonth: number;
  prevMonth: number;
  octPcs: number;
  octKarton: number;
  novPcs: number;
  novKarton: number;
  deltaPct: number | null;
  velocityBasis: 'sales' | 'depletion' | 'none';
  monthlyBurnPcs: number;
  dailyBurnPcs: number;
  avgIsiKarton: number;
  doiDays: number | null;
  stockoutLabel: string;
  riskLevel: StockRiskLevel;
  ropKarton: number;
  recommendedPoKarton: number;
  proj30Karton: number;
  proj60Karton: number;
  proj90Karton: number;
  hasOutlierSpike: boolean;
  trendLabel: 'Naik' | 'Stabil' | 'Melambat';
}

export interface SkuStockForecast {
  kode: string;
  shortCode: string;
  displayName: string;
  isiKarton: number;
  stockPcs: number;
  stockKarton: number;
  wmaMonthlyPcs: number;
  dailyBurnPcs: number;
  doiDays: number | null;
  riskLevel: StockRiskLevel;
  ropKarton: number;
  recommendedPoKarton: number;
  hasOutlierSpike: boolean;
  outlierMonth?: string;
  trendLabel: 'Naik' | 'Stabil' | 'Melambat';
}

export interface RebalanceOpportunity {
  kodeProduk: string;
  displayName: string;
  donorPdu: string;
  donorKarton: number;
  receiverPdu: string;
  receiverKarton: number;
  transferKarton: number;
  reason: string;
}

export interface PredictiveStockReport {
  pduForecasts: PduStockForecast[];
  skuForecasts: SkuStockForecast[];
  rebalanceOpportunities: RebalanceOpportunity[];
  totalStockKarton: number;
  totalRecommendedPoKarton: number;
  criticalCount: number;
  warningCount: number;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 !== 0 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Computes robust recency-weighted monthly burn rate with outlier winsorization
 * so a single bulk PBF order (e.g., Oct spike) doesn't wildly skew stockout forecasts.
 */
export function computeRobustVelocity(
  series: { bulan: string; pcs: number }[]
): VelocityResult {
  const positive = series.filter((x) => x.pcs > 0);
  if (positive.length === 0) {
    return {
      rawAvgMonthlyPcs: 0,
      wmaMonthlyPcs: 0,
      dailyBurnPcs: 0,
      trendLabel: 'Stabil',
      hasOutlierSpike: false,
    };
  }

  const rawAvg = positive.reduce((a, b) => a + b.pcs, 0) / positive.length;
  const med = median(positive.map((x) => x.pcs));
  const cap = positive.length >= 3 && med > 0 ? med * 2.2 : Number.POSITIVE_INFINITY;

  let hasOutlierSpike = false;
  let outlierMonth: string | undefined;
  const cleaned = series.map((pt) => {
    if (pt.pcs > cap) {
      hasOutlierSpike = true;
      outlierMonth = pt.bulan;
      return { bulan: pt.bulan, pcs: cap };
    }
    return pt;
  });

  // Recency-weighted moving average (weights 1..n)
  let weightSum = 0;
  let weightedSum = 0;
  cleaned.forEach((pt, idx) => {
    const w = idx + 1;
    weightedSum += pt.pcs * w;
    weightSum += w;
  });
  const wmaMonthlyPcs = weightSum > 0 ? weightedSum / weightSum : rawAvg;

  let trendLabel: 'Naik' | 'Stabil' | 'Melambat' = 'Stabil';
  if (cleaned.length >= 3) {
    const lastTwo = (cleaned[cleaned.length - 1].pcs + cleaned[cleaned.length - 2].pcs) / 2;
    const prevAvg =
      cleaned.slice(0, cleaned.length - 2).reduce((a, b) => a + b.pcs, 0) /
      Math.max(1, cleaned.length - 2);
    if (prevAvg > 0) {
      if (lastTwo > prevAvg * 1.15) trendLabel = 'Naik';
      else if (lastTwo < prevAvg * 0.85) trendLabel = 'Melambat';
    }
  }

  return {
    rawAvgMonthlyPcs: rawAvg,
    wmaMonthlyPcs,
    dailyBurnPcs: wmaMonthlyPcs / 30,
    trendLabel,
    hasOutlierSpike,
    outlierMonth,
  };
}

function classifyRisk(stockPcs: number, doiDays: number | null, deltaPct: number | null): StockRiskLevel {
  if (stockPcs <= 0) return 'HABIS';
  if (doiDays !== null) {
    if (doiDays < 30) return 'KRITIS';
    if (doiDays < 60) return 'WASPADA';
    if (doiDays > 140) return 'OVERSTOCK';
    return 'AMAN';
  }
  if (deltaPct !== null && deltaPct <= -25) return 'KRITIS';
  if (deltaPct !== null && deltaPct <= -10) return 'WASPADA';
  if (deltaPct !== null && deltaPct >= 30) return 'NAIK';
  return 'AMAN';
}

function formatStockoutHorizon(doiDays: number | null, risk: StockRiskLevel): string {
  if (risk === 'HABIS') return 'Sudah habis (0 hari)';
  if (doiDays === null) return 'Burn rate belum terdeteksi';
  if (doiDays <= 7) return `Sangat kritis (~${Math.round(doiDays)} hari lagi)`;
  if (doiDays < 30) return `±${Math.round(doiDays)} hari (di bawah 1 bulan)`;
  const months = doiDays / 30;
  if (months > 12) return '>12 bulan (stok sangat panjang)';
  return `±${Math.round(doiDays)} hari (~${months.toFixed(1)} bln)`;
}

export function buildPredictiveStockReport(
  datasets: Record<PduId, PduDataset>,
  allMonthly: MonthlySummaryRow[],
  selectedPdu: PduId | 'all',
  targetMonth?: number
): PredictiveStockReport {
  const pduProfiles = PDU_PROFILES.filter((p) => selectedPdu === 'all' || p.id === selectedPdu);

  const pduForecasts: PduStockForecast[] = pduProfiles.map((p) => {
    const d = datasets[p.id];
    const latestMonth =
      targetMonth ?? (d.stock.length > 0 ? Math.max(...d.stock.map((s) => s.bulanNo)) : 11);
    const prevMonth = latestMonth - 1;
    const novItems = d.stock.filter((s) => s.bulanNo === latestMonth);
    const octItems = prevMonth >= 1 ? d.stock.filter((s) => s.bulanNo === prevMonth) : [];

    const novPcs = novItems.reduce((a, b) => a + b.qtyPcs, 0);
    const novKarton = Number(novItems.reduce((a, b) => a + b.karton, 0).toFixed(2));
    const octPcs = octItems.reduce((a, b) => a + b.qtyPcs, 0);
    const octKarton = Number(octItems.reduce((a, b) => a + b.karton, 0).toFixed(2));
    const deltaPct = octPcs > 0 ? Number((((novPcs - octPcs) / octPcs) * 100).toFixed(1)) : null;

    const avgIsiKarton = novKarton > 0 ? novPcs / novKarton : 180;

    let velocityBasis: 'sales' | 'depletion' | 'none' = 'none';
    let monthlyBurnPcs = 0;
    let dailyBurnPcs = 0;
    let hasOutlierSpike = false;
    let trendLabel: 'Naik' | 'Stabil' | 'Melambat' = 'Stabil';

    if (d.hasSalesData && d.monthly.length > 0) {
      const vel = computeRobustVelocity(
        d.monthly.map((m) => ({ bulan: m.bulan, pcs: m.realisasiPcs }))
      );
      velocityBasis = 'sales';
      monthlyBurnPcs = vel.wmaMonthlyPcs;
      dailyBurnPcs = vel.dailyBurnPcs;
      hasOutlierSpike = vel.hasOutlierSpike;
      trendLabel = vel.trendLabel;
    } else if (octPcs > novPcs) {
      // Implied burn rate from closing stock drop (honestly labeled as depletion estimate)
      velocityBasis = 'depletion';
      monthlyBurnPcs = octPcs - novPcs;
      dailyBurnPcs = monthlyBurnPcs / 30;
      trendLabel = 'Melambat';
    }

    const doiDays = dailyBurnPcs > 0 ? novPcs / dailyBurnPcs : null;
    const riskLevel = classifyRisk(novPcs, doiDays, deltaPct);
    const ropPcs = dailyBurnPcs * ROP_DAYS;
    const ropKarton = Number((ropPcs / avgIsiKarton).toFixed(1));
    const targetPcs = dailyBurnPcs * TARGET_COVER_DAYS;
    const recommendedPoKarton =
      dailyBurnPcs > 0 && novPcs < targetPcs
        ? Math.max(1, Math.ceil((targetPcs - novPcs) / avgIsiKarton))
        : 0;

    const dailyBurnKtn = dailyBurnPcs / avgIsiKarton;
    const proj30Karton = Number((novKarton - dailyBurnKtn * 30).toFixed(1));
    const proj60Karton = Number((novKarton - dailyBurnKtn * 60).toFixed(1));
    const proj90Karton = Number((novKarton - dailyBurnKtn * 90).toFixed(1));

    return {
      pduId: p.id,
      nama: p.nama,
      shortName: p.shortName,
      latestMonth,
      prevMonth,
      octPcs: Math.round(octPcs),
      octKarton,
      novPcs: Math.round(novPcs),
      novKarton,
      deltaPct,
      velocityBasis,
      monthlyBurnPcs: Math.round(monthlyBurnPcs),
      dailyBurnPcs,
      avgIsiKarton,
      doiDays,
      stockoutLabel: formatStockoutHorizon(doiDays, riskLevel),
      riskLevel,
      ropKarton,
      recommendedPoKarton,
      proj30Karton,
      proj60Karton,
      proj90Karton,
      hasOutlierSpike,
      trendLabel,
    };
  });

  // Per-SKU forecasts across selected datasets
  const selectedDatasets = pduProfiles.map((p) => datasets[p.id]);
  const skuSet = new Set<string>();
  allMonthly.forEach((m) => Object.keys(m.byProductPcs).forEach((k) => skuSet.add(k)));
  selectedDatasets.forEach((d) => d.stock.forEach((s) => skuSet.add(s.kodeProduk)));

  const skuForecasts: SkuStockForecast[] = Array.from(skuSet)
    .map((kode) => {
      const meta = PRODUCT_MAP[kode];
      const isiKarton = meta?.isiKarton || 144;

      const stockPcs = selectedDatasets.reduce((sum, d) => {
        const m = targetMonth ?? (d.stock.length > 0 ? Math.max(...d.stock.map((s) => s.bulanNo)) : 11);
        return (
          sum +
          d.stock
            .filter((s) => s.bulanNo === m && s.kodeProduk === kode)
            .reduce((a, b) => a + b.qtyPcs, 0)
        );
      }, 0);
      const stockKarton = Number((stockPcs / isiKarton).toFixed(2));

      const series = allMonthly.map((m) => ({
        bulan: m.bulan,
        pcs: m.byProductPcs[kode] || 0,
      }));
      const vel = computeRobustVelocity(series);
      const doiDays = vel.dailyBurnPcs > 0 ? stockPcs / vel.dailyBurnPcs : null;
      const riskLevel = classifyRisk(stockPcs, doiDays, null);
      const ropKarton = Number(((vel.dailyBurnPcs * ROP_DAYS) / isiKarton).toFixed(1));
      const targetPcs = vel.dailyBurnPcs * TARGET_COVER_DAYS;
      const recommendedPoKarton =
        vel.dailyBurnPcs > 0 && stockPcs < targetPcs
          ? Math.max(1, Math.ceil((targetPcs - stockPcs) / isiKarton))
          : 0;

      return {
        kode,
        shortCode: meta?.shortCode || kode,
        displayName: meta?.displayName || kode,
        isiKarton,
        stockPcs: Math.round(stockPcs),
        stockKarton,
        wmaMonthlyPcs: Math.round(vel.wmaMonthlyPcs),
        dailyBurnPcs: vel.dailyBurnPcs,
        doiDays,
        riskLevel,
        ropKarton,
        recommendedPoKarton,
        hasOutlierSpike: vel.hasOutlierSpike,
        outlierMonth: vel.outlierMonth,
        trendLabel: vel.trendLabel,
      };
    })
    .filter((s) => s.stockPcs > 0 || s.wmaMonthlyPcs > 0)
    .sort((a, b) => (a.doiDays ?? 9999) - (b.doiDays ?? 9999));

  // Inter-PDU rebalancing opportunities for the same SKU
  const rebalanceOpportunities: RebalanceOpportunity[] = [];
  if (selectedPdu === 'all') {
    for (const kode of skuSet) {
      const entries = PDU_PROFILES.map((p) => {
        const d = datasets[p.id];
        const m = targetMonth ?? (d.stock.length > 0 ? Math.max(...d.stock.map((s) => s.bulanNo)) : 11);
        const cur = d.stock
          .filter((s) => s.bulanNo === m && s.kodeProduk === kode)
          .reduce((a, b) => a + b.karton, 0);
        const prev =
          m > 1
            ? d.stock
                .filter((s) => s.bulanNo === m - 1 && s.kodeProduk === kode)
                .reduce((a, b) => a + b.karton, 0)
            : 0;
        const delta = prev > 0 ? ((cur - prev) / prev) * 100 : null;
        return { pdu: p.shortName, cur: Number(cur.toFixed(2)), prev: Number(prev.toFixed(2)), delta };
      });

      const donor = [...entries].sort((a, b) => b.cur - a.cur)[0];
      const receiver = [...entries]
        .filter((e) => e.pdu !== donor.pdu && (e.cur < 3 || (e.delta !== null && e.delta <= -25)))
        .sort((a, b) => a.cur - b.cur)[0];

      if (donor && receiver && donor.cur >= receiver.cur * 2.5 && donor.cur >= 8) {
        const maxTransfer = Math.max(1, Math.floor((donor.cur - receiver.cur) * 0.35));
        if (maxTransfer >= 2 && donor.cur - maxTransfer >= 4) {
          const reason =
            receiver.delta !== null && receiver.delta <= -25
              ? `turun ${receiver.delta.toFixed(0)}%`
              : `stok tipis (${receiver.cur} Ktn)`;
          rebalanceOpportunities.push({
            kodeProduk: kode,
            displayName: PRODUCT_MAP[kode]?.displayName || kode,
            donorPdu: donor.pdu,
            donorKarton: donor.cur,
            receiverPdu: receiver.pdu,
            receiverKarton: receiver.cur,
            transferKarton: maxTransfer,
            reason,
          });
        }
      }
    }
  }

  return {
    pduForecasts: pduForecasts.sort((a, b) => (a.doiDays ?? 9999) - (b.doiDays ?? 9999)),
    skuForecasts,
    rebalanceOpportunities: rebalanceOpportunities
      .sort((a, b) => b.transferKarton - a.transferKarton)
      .slice(0, 5),
    totalStockKarton: Number(pduForecasts.reduce((a, b) => a + b.novKarton, 0).toFixed(2)),
    totalRecommendedPoKarton: pduForecasts.reduce((a, b) => a + b.recommendedPoKarton, 0),
    criticalCount: pduForecasts.filter((f) => f.riskLevel === 'KRITIS' || f.riskLevel === 'HABIS').length,
    warningCount: pduForecasts.filter((f) => f.riskLevel === 'WASPADA').length,
  };
}
