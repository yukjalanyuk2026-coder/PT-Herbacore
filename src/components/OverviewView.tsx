import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  LineChart,
  ReferenceLine,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
  BarChart,
  LabelList,
} from 'recharts';
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  AlertTriangle,
  Box,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ListChecks,
  TrendingUp,
  TrendingDown,
  Filter,
  Building2,
  MapPin,
  X,
} from 'lucide-react';
import { CombinedViewMetrics } from '../lib/analytics';
import { DisplayUnit, NavTab, PduDataset, PduId } from '../types/data';
import {
  fmtCompact,
  fmtDec,
  fmtInt,
  fmtPct,
  fmtRupiahCompact,
  unitSuffix,
} from '../lib/format';
import { PDU_PROFILES, PRODUCT_MAP } from '../data/masterData';
import { computeRegionalPriorityReport } from '../lib/regionalPriority';
import { estimateStockoutInfo } from '../lib/followUpTracker';
import { AnimatedNumber, Donut3DChart } from './Chart3DVisuals';
import InteractiveColumn3D, { Column3DDatum, Column3DSeries } from './InteractiveColumn3D';
import TargetAchievementPanel from './TargetAchievementPanel';
import MultiYearTrendChart from './MultiYearTrendChart';
import { pickPulseClass, usePulseTransition } from '../lib/usePulseTransition';

interface OverviewViewProps {
  metrics: CombinedViewMetrics;
  datasets: Record<PduId, PduDataset>;
  unit: DisplayUnit;
  selectedPdu: PduId | 'all';
  onSelectPdu: (id: PduId | 'all') => void;
  onNavigate: (tab: NavTab) => void;
  onOpenUpload: (pduId?: PduId) => void;
  presentationMode?: boolean;
}

type TrendMode = 'volume' | 'kategori' | 'outlet';
type AnomalyFilter = 'all' | 'anomalies' | 'distributor' | 'wilayah';

export default function OverviewView({
  metrics,
  datasets,
  unit,
  selectedPdu,
  onSelectPdu,
  onNavigate,
  onOpenUpload,
  presentationMode = false,
}: OverviewViewProps) {
  const [chartMode, setChartMode] = useState<TrendMode>('volume');
  const [trendView, setTrendView] = useState<'2d' | '3d'>('2d');
  const [stockView, setStockView] = useState<'3d' | '2d'>('3d');
  const [anomalyFilter, setAnomalyFilter] = useState<AnomalyFilter>('all');
  const [showMoreCharts, setShowMoreCharts] = useState(false);
  const suffix = unitSuffix(unit);

  const metricSignature = [
    selectedPdu,
    metrics.selectedYear,
    metrics.selectedMonth,
    unit,
    Math.round(metrics.totalRealisasiPcs),
    Math.round(metrics.totalSellingInNetto),
    metrics.outletTransaksi,
    Math.round(metrics.totalStockNovPcs),
  ].join('|');
  const metricTick = usePulseTransition(metricSignature);
  const pduFilterTick = usePulseTransition(`${metricSignature}|${anomalyFilter}`);
  const anomalyTick = usePulseTransition(`${anomalyFilter}|${metrics.selectedYear}|${metrics.selectedMonth}|${selectedPdu}`);

  const heroPulseClass = pickPulseClass(metricTick, 'hero-metric-update-a', 'hero-metric-update-b');
  const heroTextPulseClass = pickPulseClass(metricTick, 'metric-text-fade-a', 'metric-text-fade-b');
  const metricCardPulseClass = pickPulseClass(metricTick, 'metric-update-a', 'metric-update-b');
  const pduCardPulseClass = pickPulseClass(pduFilterTick, 'metric-update-a', 'metric-update-b');
  const anomalyPanelPulseClass = pickPulseClass(anomalyTick, 'metric-update-a', 'metric-update-b');

  // Full multi-month sales comparison ALWAYS sourced from metrics.allMonthly
  const comparisonData = useMemo(() => {
    const rows = metrics.allMonthly;
    return rows.map((m, idx) => {
      const realisasi = unit === 'karton' ? m.realisasiKarton : m.realisasiPcs;
      const sellingIn = unit === 'karton' ? m.sellingInKarton : m.sellingInPcs;
      const prevRow = idx > 0 ? rows[idx - 1] : null;
      const prevReal = prevRow
        ? unit === 'karton'
          ? prevRow.realisasiKarton
          : prevRow.realisasiPcs
        : 0;
      const momPct =
        prevReal > 0 ? Number((((realisasi - prevReal) / prevReal) * 100).toFixed(1)) : null;

      const byProd = unit === 'karton' ? m.byProductKarton : m.byProductPcs;
      const sumSkus = (codes: string[]) =>
        Number(codes.reduce((sum, c) => sum + (byProd[c] || 0), 0).toFixed(unit === 'karton' ? 2 : 0));

      return {
        bulanNo: m.bulanNo,
        bulan: m.bulan.slice(0, 3),
        bulanFull: m.bulan,
        realisasi: Number(realisasi.toFixed(unit === 'karton' ? 2 : 0)),
        sellingIn: Number(sellingIn.toFixed(unit === 'karton' ? 2 : 0)),
        outletOrder: m.outletOrder,
        newOutlet: m.newOutlet,
        momPct,
        kapsida: sumSkus(['K05BT', 'K09BL', 'K09BT60']),
        nitasan: sumSkus(['H01BS', 'H14BT50']),
        ambesir: sumSkus(['K08BT12', 'K08BT24']),
        salepVelpo: sumSkus(['K07POT7', 'K04BT']),
      };
    });
  }, [metrics.allMonthly, unit]);

  const comparisonStats = useMemo(() => {
    if (comparisonData.length === 0) {
      return { avg: 0, peak: null, low: null, latestMom: null as number | null };
    }
    const avg =
      comparisonData.reduce((sum, r) => sum + r.realisasi, 0) / comparisonData.length;
    const sorted = [...comparisonData].sort((a, b) => b.realisasi - a.realisasi);
    const peak = sorted[0];
    const low = sorted[sorted.length - 1];
    const latestMom = comparisonData[comparisonData.length - 1].momPct;
    return { avg, peak, low, latestMom };
  }, [comparisonData]);

  const selectedMonthShort = useMemo(() => {
    if (metrics.selectedMonth === 'all') return undefined;
    return metrics.allMonthly
      .find((m) => m.bulanNo === metrics.selectedMonth)
      ?.bulan.slice(0, 3);
  }, [metrics.selectedMonth, metrics.allMonthly]);

  // 3D series config for Multi-Month comparison (click-to-inspect isometric columns)
  const trend3DConfig = useMemo((): {
    series: Column3DSeries[];
    data: Column3DDatum[];
    mode: 'grouped' | 'stacked';
    unitText: string;
    isDec: boolean;
  } => {
    if (chartMode === 'kategori') {
      return {
        mode: 'stacked',
        unitText: suffix,
        isDec: unit === 'karton',
        series: [
          { key: 'kapsida', label: 'Kapsida', color: '#0F766E' },
          { key: 'nitasan', label: 'Nitasan', color: '#D97706' },
          { key: 'ambesir', label: 'Ambesir', color: '#7C3AED' },
          { key: 'salepVelpo', label: 'Salep & Velpo', color: '#0284C7' },
        ],
        data: comparisonData.map((r) => ({
          label: r.bulan,
          fullLabel: r.bulanFull,
          highlight: metrics.selectedMonth === r.bulanNo,
          values: {
            kapsida: r.kapsida,
            nitasan: r.nitasan,
            ambesir: r.ambesir,
            salepVelpo: r.salepVelpo,
          },
        })),
      };
    }
    if (chartMode === 'outlet') {
      return {
        mode: 'grouped',
        unitText: 'outlet',
        isDec: false,
        series: [
          { key: 'outletOrder', label: 'Outlet Order', color: '#64748B' },
          { key: 'newOutlet', label: 'Outlet Baru', color: '#0F766E' },
        ],
        data: comparisonData.map((r) => {
          const newRatio = r.outletOrder > 0 ? (r.newOutlet / r.outletOrder) * 100 : 0;
          return {
            label: r.bulan,
            fullLabel: r.bulanFull,
            highlight: metrics.selectedMonth === r.bulanNo,
            values: { outletOrder: r.outletOrder, newOutlet: r.newOutlet },
            meta: [
              { label: 'Rasio Baru', value: fmtPct(newRatio, 1), tone: 'teal' },
            ],
            insight:
              r.outletOrder > 0
                ? `${fmtInt(r.newOutlet)} dari ${fmtInt(r.outletOrder)} outlet yang berbelanja di ${r.bulanFull} adalah outlet baru (${fmtPct(newRatio, 1)}).`
                : `Belum ada transaksi outlet pada ${r.bulanFull}.`,
          };
        }),
      };
    }
    return {
      mode: 'grouped',
      unitText: suffix,
      isDec: unit === 'karton',
      series: [
        { key: 'sellingIn', label: 'Selling-In', color: '#94A3B8' },
        { key: 'realisasi', label: 'Realisasi PDU', color: '#0F766E' },
      ],
      data: comparisonData.map((r) => {
        const gap = r.sellingIn - r.realisasi;
        const absorption = r.sellingIn > 0 ? (r.realisasi / r.sellingIn) * 100 : null;
        return {
          label: r.bulan,
          fullLabel: r.bulanFull,
          highlight: metrics.selectedMonth === r.bulanNo,
          values: { sellingIn: r.sellingIn, realisasi: r.realisasi },
          meta: [
            ...(r.momPct !== null
              ? [
                  {
                    label: 'vs Bln Lalu',
                    value: `${r.momPct >= 0 ? '+' : ''}${fmtPct(r.momPct, 1)}`,
                    tone: (r.momPct >= 0 ? 'teal' : 'rose') as 'teal' | 'rose',
                  },
                ]
              : []),
            ...(absorption !== null
              ? [{ label: 'Terjual vs Masuk', value: fmtPct(absorption, 0), tone: 'slate' as const }]
              : []),
          ],
          insight:
            r.sellingIn > 0
              ? gap >= 0
                ? `Stok di distributor bertambah +${unit === 'karton' ? fmtDec(gap, 1) : fmtInt(gap)} ${suffix} (barang masuk lebih besar dari penjualan ke toko).`
                : `Penjualan sangat lancar: barang terjual melebihi kiriman masuk sebesar ${unit === 'karton' ? fmtDec(Math.abs(gap), 1) : fmtInt(Math.abs(gap))} ${suffix}.`
              : `Penjualan bulan ${r.bulanFull} sebesar ${unit === 'karton' ? fmtDec(r.realisasi, 1) : fmtInt(r.realisasi)} ${suffix}.`,
        };
      }),
    };
  }, [chartMode, comparisonData, metrics.selectedMonth, suffix, unit]);

  const coverageDonutData = [
    { name: 'Aktif', value: metrics.outletAktif, color: '#0F766E' },
    { name: 'Lama Tak Order', value: metrics.outletDormant, color: '#D97706' },
    { name: 'Belum Pernah Beli', value: metrics.outletGap, color: '#CBD5E1' },
  ].filter((d) => d.value > 0);

  const stockChartData = metrics.stockByPdu.map((s) => ({
    name: s.shortName,
    fullName: s.nama,
    pduId: s.pduId,
    oct: unit === 'karton' ? s.octKarton : s.octPcs,
    nov: unit === 'karton' ? s.novKarton : s.novPcs,
    deltaPct: unit === 'karton' ? s.deltaPctKarton : s.deltaPct,
    color: s.color,
  }));

  const stock3DData: Column3DDatum[] = stockChartData.map((s) => {
    const diff = s.nov - s.oct;
    const isDrop = s.deltaPct !== null && s.deltaPct < -25;
    return {
      label: s.name,
      fullLabel: s.fullName,
      values: { oct: s.oct, nov: s.nov },
      meta:
        s.deltaPct !== null
          ? [
              {
                label: 'Perubahan',
                value: `${s.deltaPct >= 0 ? '+' : ''}${fmtPct(s.deltaPct, 1)}`,
                tone: isDrop ? 'rose' : s.deltaPct >= 0 ? 'teal' : 'amber',
              },
            ]
          : undefined,
      insight:
        s.oct > 0
          ? isDrop
            ? `Stok ${s.fullName} turun tajam ${fmtPct(Math.abs(s.deltaPct || 0), 1)} (${unit === 'karton' ? fmtDec(diff, 1) : fmtInt(diff)} ${suffix}) — prioritaskan pengiriman ulang (PO).`
            : diff >= 0
            ? `Stok ${s.fullName} bertambah ${unit === 'karton' ? fmtDec(diff, 1) : fmtInt(diff)} ${suffix} dibanding bulan sebelumnya.`
            : `Stok ${s.fullName} terserap ${unit === 'karton' ? fmtDec(Math.abs(diff), 1) : fmtInt(Math.abs(diff))} ${suffix} dan masih dalam kondisi terkendali.`
          : `Stok terbaru ${s.fullName} tercatat ${unit === 'karton' ? fmtDec(s.nov, 1) : fmtInt(s.nov)} ${suffix}.`,
    };
  });

  const lowCoverageCities = metrics.cities
    .filter((c) => c.coveragePct !== null && c.coveragePct < 25)
    .sort((a, b) => (a.coveragePct ?? 100) - (b.coveragePct ?? 100))
    .slice(0, 4);

  const anomalyCities = metrics.cities.filter((c) => (c.coveragePct ?? 0) > 100);
  const highDormant = metrics.dormantTop.filter((d) => d.prioritas === 'TINGGI').slice(0, 4);

  const repeatPctOfTx =
    metrics.outletTransaksi > 0
      ? (metrics.outletRepeat / metrics.outletTransaksi) * 100
      : 0;

  // Detect sales, stock, and data-completeness anomalies per distributor (PDU)
  const distributorAnomalies = useMemo(() => {
    const map = new Map<
      PduId,
      {
        pduId: PduId;
        nama: string;
        shortName: string;
        regionLabel: string;
        severity: 'kritis' | 'waspada';
        reasons: string[];
        missingSales: boolean;
      }
    >();

    for (const p of PDU_PROFILES) {
      const d = datasets[p.id];
      const reasons: string[] = [];
      let severity: 'kritis' | 'waspada' = 'waspada';

      const stockRow = metrics.stockByPdu.find((s) => s.pduId === p.id);
      const stockDelta =
        unit === 'karton' ? stockRow?.deltaPctKarton ?? null : stockRow?.deltaPct ?? null;
      const latestStockQty =
        unit === 'karton' ? stockRow?.novKarton ?? 0 : stockRow?.novPcs ?? 0;

      if (!d.hasSalesData) {
        reasons.push('Laporan transaksi penjualan belum diupload (baru stok)');
      }

      if (d.stock.length > 0 && latestStockQty === 0) {
        reasons.push('Stok akhir tercatat 0 (kosong)');
        severity = 'kritis';
      } else if (stockDelta !== null && stockDelta <= -20) {
        reasons.push(`Stok turun tajam ${fmtPct(stockDelta, 1)} vs bulan lalu`);
        if (stockDelta <= -35) severity = 'kritis';
      }

      // Check MoM sales drop inside active year
      const mRows = d.monthly
        .filter((m) =>
          metrics.selectedYear === 'all' ? true : (m.tahun || 2026) === metrics.selectedYear
        )
        .filter((m) => m.realisasiPcs > 0)
        .sort((a, b) => (a.tahun || 2026) * 100 + a.bulanNo - ((b.tahun || 2026) * 100 + b.bulanNo));

      if (mRows.length >= 2) {
        const last = mRows[mRows.length - 1];
        const prev = mRows[mRows.length - 2];
        const mom = ((last.realisasiPcs - prev.realisasiPcs) / prev.realisasiPcs) * 100;
        if (mom <= -15) {
          reasons.push(`Penjualan ${last.bulan.slice(0, 3)} turun ${fmtPct(Math.abs(mom), 1)} vs bulan sebelumnya`);
          if (mom <= -30) severity = 'kritis';
        }
      }

      if (reasons.length > 0) {
        map.set(p.id, {
          pduId: p.id,
          nama: p.nama,
          shortName: p.shortName,
          regionLabel: p.regionLabel,
          severity,
          reasons,
          missingSales: !d.hasSalesData,
        });
      }
    }

    return map;
  }, [datasets, metrics.selectedYear, metrics.stockByPdu, unit]);

  const distributorAnomalyList = useMemo(
    () =>
      Array.from(distributorAnomalies.values()).sort((a, b) =>
        a.severity === b.severity ? 0 : a.severity === 'kritis' ? -1 : 1
      ),
    [distributorAnomalies]
  );

  // Detect regional (city) sales & coverage anomalies
  const regionAnomalies = useMemo(() => {
    const items: {
      id: string;
      kota: string;
      provinsi: string;
      metricLabel: string;
      detail: string;
      severity: 'kritis' | 'waspada';
    }[] = [];

    for (const c of metrics.cities) {
      if (c.coveragePct !== null && c.coveragePct > 100) {
        items.push({
          id: `over-${c.kota}`,
          kota: c.kota,
          provinsi: c.provinsi,
          metricLabel: `${fmtPct(c.coveragePct, 0)} cakupan`,
          detail: `${fmtInt(c.totalOutlet)} dari ${fmtInt(c.outletResmi)} toko resmi — data toko resmi perlu diperbarui`,
          severity: 'kritis',
        });
      }
    }

    // Extreme volume concentration (>=40% of regional sales in 1 city)
    if (metrics.cities.length >= 3 && metrics.totalRealisasiPcs > 0) {
      const topCity = [...metrics.cities].sort((a, b) => b.totalPcs - a.totalPcs)[0];
      const share = (topCity.totalPcs / metrics.totalRealisasiPcs) * 100;
      if (share >= 40) {
        items.push({
          id: `conc-${topCity.kota}`,
          kota: topCity.kota,
          provinsi: topCity.provinsi,
          metricLabel: `${fmtPct(share, 1)} volume`,
          detail: `Penjualan terlalu bertumpu di 1 kota — rawan turun jika order di kota ini melambat`,
          severity: 'waspada',
        });
      }
    }

    // Critically low coverage (<25% with meaningful official outlet base)
    const lowCities = metrics.cities
      .filter((c) => c.coveragePct !== null && c.coveragePct < 25 && c.outletResmi >= 5)
      .sort((a, b) => (a.coveragePct ?? 100) - (b.coveragePct ?? 100))
      .slice(0, 6);
    for (const c of lowCities) {
      const gap = Math.max(0, c.outletResmi - c.totalOutlet);
      items.push({
        id: `low-${c.kota}`,
        kota: c.kota,
        provinsi: c.provinsi,
        metricLabel: `${fmtPct(c.coveragePct, 1)} cakupan`,
        detail: `Baru ${fmtInt(c.totalOutlet)}/${fmtInt(c.outletResmi)} outlet resmi (${fmtInt(gap)} belum order)`,
        severity: c.coveragePct !== null && c.coveragePct < 10 ? 'kritis' : 'waspada',
      });
    }

    return items.sort((a, b) =>
      a.severity === b.severity ? 0 : a.severity === 'kritis' ? -1 : 1
    );
  }, [metrics.cities, metrics.totalRealisasiPcs]);

  const totalAnomalyCount = distributorAnomalyList.length + regionAnomalies.length;

  const visiblePduProfiles = useMemo(() => {
    if (anomalyFilter === 'distributor' || anomalyFilter === 'anomalies') {
      return PDU_PROFILES.filter((p) => distributorAnomalies.has(p.id));
    }
    return PDU_PROFILES;
  }, [anomalyFilter, distributorAnomalies]);

  // Live 3-box executive meeting conclusion
  const meetingBrief = useMemo(() => {
    const priorityReport = computeRegionalPriorityReport(datasets);
    const monthCount = Math.max(1, metrics.monthly.length);
    const topSku = [...metrics.productMix].sort((a, b) => b.realisasiPcs - a.realisasiPcs)[0];
    const urgentStock = metrics.productMix
      .filter((p) => p.realisasiPcs > 0 && p.stockLatestPcs > 0)
      .map((p) => {
        const avg = p.realisasiPcs / monthCount;
        const isi = PRODUCT_MAP[p.kode]?.isiKarton || 288;
        return { name: p.displayName, est: estimateStockoutInfo(p.stockLatestPcs, avg, isi) };
      })
      .sort((a, b) => a.est.daysCover - b.est.daysCover)[0];

    const wins: string[] = [];
    if (comparisonStats.peak) {
      wins.push(
        `Bulan tertinggi di ${comparisonStats.peak.bulanFull} (${
          unit === 'karton'
            ? `${fmtDec(comparisonStats.peak.realisasi, 1)} Ktn`
            : `${fmtCompact(comparisonStats.peak.realisasi)} PCS`
        }).`
      );
    }
    if (topSku && topSku.realisasiPcs > 0) {
      wins.push(`Produk terlaris: ${topSku.displayName}.`);
    }
    if (metrics.outletRepeat > 0) {
      wins.push(`${fmtInt(metrics.outletRepeat)} toko rutin belanja ulang (${fmtPct(repeatPctOfTx, 0)}).`);
    }

    const fixes: string[] = [];
    if (urgentStock && urgentStock.est.isCritical) {
      fixes.push(
        `Stok ${urgentStock.name} menipis — perkiraan habis ${urgentStock.est.estimatedDateLabel}.`
      );
    } else if (urgentStock && urgentStock.est.isWarning) {
      fixes.push(`Pantau stok ${urgentStock.name} (habis sekitar ${urgentStock.est.estimatedDateLabel}).`);
    }
    if (metrics.outletDormant > 0) {
      fixes.push(`${fmtInt(metrics.outletDormant)} toko sudah lama tidak order kembali.`);
    }
    if (priorityReport.needsDistributorCount > 0) {
      fixes.push(`${priorityReport.needsDistributorCount} provinsi belum punya distributor resmi.`);
    }

    const actions: string[] = [];
    if (urgentStock && urgentStock.est.suggestedAddKarton > 0) {
      actions.push(`Kirim tambahan ${urgentStock.est.suggestedAddKarton} Ktn ${urgentStock.name}.`);
    }
    const topPriorityCity = priorityReport.cities[0];
    if (topPriorityCity) {
      actions.push(
        `Fokus ke ${topPriorityCity.kota} (${fmtInt(topPriorityCity.outletGap)} toko belum beli).`
      );
    }
    if (highDormant[0]) {
      actions.push(`Hubungi ulang ${highDormant[0].namaOutlet} (${highDormant[0].kota}).`);
    }
    if (actions.length === 0) {
      actions.push('Pertahankan stok produk utama dan cek perkembangan bulanan.');
    }

    return {
      wins: wins.slice(0, 2),
      fixes: fixes.slice(0, 2),
      actions: actions.slice(0, 3),
    };
  }, [
    datasets,
    metrics.monthly.length,
    metrics.productMix,
    metrics.outletRepeat,
    metrics.outletDormant,
    comparisonStats.peak,
    repeatPctOfTx,
    highDormant,
    unit,
  ]);

  return (
    <div className="space-y-6">
      {/* FOCAL ANCHOR: Dark Executive Infographic Hero Strip with subtle live glow */}
      <section className="report-reveal report-hero-shimmer report-card-3d-subtle rounded-2xl bg-hero text-white p-6 sm:p-8 relative">
        <div
          aria-hidden="true"
          className="report-orb-a pointer-events-none absolute -top-20 -right-16 w-72 h-72 rounded-full bg-emerald-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="report-orb-b pointer-events-none absolute -bottom-24 left-12 w-64 h-64 rounded-full bg-amber-400/15 blur-3xl"
        />

        <div className="relative z-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-white/10">
            <div className={heroTextPulseClass}>
              <p className="text-xs font-medium text-emerald-200/80 tracking-wide">
                {selectedPdu === 'all'
                  ? 'Ringkasan 5 Distributor PT Herbacore'
                  : `${datasets[selectedPdu]?.periodLabel || ''} · ${PDU_PROFILES.find((p) => p.id === selectedPdu)?.regionLabel}`}
              </p>
              <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold tracking-tight">
                {selectedPdu === 'all'
                  ? 'Ringkasan Penjualan & Distribusi'
                  : PDU_PROFILES.find((p) => p.id === selectedPdu)?.nama}
              </h1>
            </div>
            <div className={`flex flex-wrap items-center gap-6 text-xs text-emerald-100/75 ${heroTextPulseClass}`}>
              {!presentationMode && (
                <>
                  <span>
                    <strong className="text-white font-num text-sm">{metrics.pdusWithSales}/5</strong> Penjualan Terisi
                  </span>
                  <span aria-hidden="true" className="text-white/25">·</span>
                  <span>
                    <strong className="text-white font-num text-sm">{metrics.pdusWithStock}/5</strong> Stok Terisi
                  </span>
                  <span aria-hidden="true" className="text-white/25">·</span>
                </>
              )}
              <span>{metrics.periodLabel}</span>
            </div>
          </div>

          {/* 4 Bold Animated KPI Numerals inside Hero */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8 pt-6">
            <div
              className={`hero-stat-3d ${heroPulseClass}`}
              style={{ ['--metric-delay' as string]: '0ms' }}
            >
              <p className="text-xs text-emerald-100/70">Realisasi Penjualan</p>
              <p className="stat-val-3d mt-2 font-num text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {metrics.totalRealisasiPcs > 0 ? (
                  <AnimatedNumber
                    value={unit === 'karton' ? metrics.totalRealisasiKarton : metrics.totalRealisasiPcs}
                    formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
                  />
                ) : (
                  '—'
                )}
                <span className="ml-1.5 text-sm font-medium text-emerald-200/80">{suffix}</span>
              </p>
              <p className="mt-1 text-xs text-emerald-100/60 font-num">
                {metrics.totalRealisasiPcs > 0
                  ? unit === 'karton'
                    ? `${fmtInt(metrics.totalRealisasiPcs)} PCS`
                    : `${fmtDec(metrics.totalRealisasiKarton, 2)} Ktn`
                  : 'Upload file transaksi'}
              </p>
            </div>

            <div
              className={`hero-stat-3d ${heroPulseClass}`}
              style={{ ['--metric-delay' as string]: '45ms' }}
            >
              <p className="text-xs text-emerald-100/70">Selling-In (Netto)</p>
              <p className="stat-val-3d mt-2 font-num text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {metrics.totalSellingInNetto > 0 ? (
                  <AnimatedNumber
                    value={metrics.totalSellingInNetto}
                    formatter={(v) => fmtRupiahCompact(v)}
                  />
                ) : (
                  '—'
                )}
              </p>
              <p className="mt-1 text-xs text-emerald-100/60 font-num">
                {metrics.totalSellingInKarton > 0
                  ? `${fmtDec(metrics.totalSellingInKarton, 1)} Ktn · Selisih ${metrics.selisihSiPduKarton >= 0 ? '+' : ''}${fmtDec(metrics.selisihSiPduKarton, 2)}`
                  : 'Upload faktur Selling-In'}
              </p>
            </div>

            <div
              className={`hero-stat-3d ${heroPulseClass}`}
              style={{ ['--metric-delay' as string]: '90ms' }}
            >
              <p className="text-xs text-emerald-100/70">Cakupan Outlet</p>
              <p className="stat-val-3d mt-2 font-num text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {metrics.coveragePct !== null ? (
                  <AnimatedNumber
                    value={metrics.coveragePct}
                    formatter={(v) => fmtPct(v, 1)}
                  />
                ) : (
                  <AnimatedNumber value={metrics.outletTransaksi} formatter={(v) => fmtInt(Math.round(v))} />
                )}
              </p>
              <p className="mt-1 text-xs text-emerald-100/60 font-num">
                {metrics.outletResmi > 0
                  ? `${fmtInt(metrics.outletTransaksi)} dari ${fmtInt(metrics.outletResmi)} resmi`
                  : metrics.outletTransaksi > 0
                  ? `${fmtInt(metrics.outletTransaksi)} outlet transaksi`
                  : 'Menunggu data outlet'}
              </p>
            </div>

            <div
              className={`hero-stat-3d ${heroPulseClass}`}
              style={{ ['--metric-delay' as string]: '135ms' }}
            >
              <p className="text-xs text-emerald-100/70">Sisa Stok Akhir</p>
              <p className="stat-val-3d mt-2 font-num text-2xl sm:text-3xl font-bold tracking-tight text-white">
                <AnimatedNumber
                  value={unit === 'karton' ? metrics.totalStockNovKarton : metrics.totalStockNovPcs}
                  formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
                />
                <span className="ml-1.5 text-sm font-medium text-emerald-200/80">{suffix}</span>
              </p>
              <div className="mt-1 flex items-center gap-1 text-xs font-num">
                {(() => {
                  const activeDelta =
                    unit === 'karton' ? metrics.stockDeltaPctKarton : metrics.stockDeltaPct;
                  if (activeDelta === null) {
                    return <span className="text-emerald-100/60">Stok terkonversi</span>;
                  }
                  return (
                    <>
                      {activeDelta >= 0 ? (
                        <ArrowUpRight className="w-3.5 h-3.5 text-emerald-300" />
                      ) : (
                        <ArrowDownRight className="w-3.5 h-3.5 text-amber-300" />
                      )}
                      <span className={activeDelta >= 0 ? 'text-emerald-200' : 'text-amber-200'}>
                        {activeDelta >= 0 ? '+' : ''}
                        {fmtDec(activeDelta, 1)}% vs bulan lalu ({suffix})
                      </span>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Kesimpulan Rapat (3 Kotak Singkat) */}
      <section className="report-reveal grid grid-cols-1 md:grid-cols-3 gap-3.5" aria-label="Kesimpulan rapat">
        <div className="rounded-xl bg-surface border border-accent-border p-4 space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-accent-text">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Yang Sudah Bagus</span>
          </div>
          <ul className="space-y-1 text-xs text-ink-soft leading-relaxed">
            {meetingBrief.wins.map((item, i) => (
              <li key={i}>• {item}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl bg-surface border border-[#F59E0B]/45 p-4 space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B45309] dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Yang Perlu Diperbaiki</span>
          </div>
          <ul className="space-y-1 text-xs text-ink-soft leading-relaxed">
            {meetingBrief.fixes.length > 0 ? (
              meetingBrief.fixes.map((item, i) => <li key={i}>• {item}</li>)
            ) : (
              <li>• Semua indikator utama terpantau aman.</li>
            )}
          </ul>
        </div>
        <div className="rounded-xl bg-surface border border-hairline p-4 space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
            <ListChecks className="w-4 h-4 text-accent-text shrink-0" />
            <span>3 Langkah Minggu Depan</span>
          </div>
          <ul className="space-y-1 text-xs text-ink-soft leading-relaxed">
            {meetingBrief.actions.map((item, i) => (
              <li key={i}>
                <strong className="text-ink font-num mr-1">{i + 1}.</strong>
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Quick Anomaly Filter Bar */}
      <section aria-label="Filter cepat hal yang perlu dicek" className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-soft mr-1">
            <Filter className="w-3.5 h-3.5 text-accent-text" />
            Filter Cepat:
          </span>
          {(
            [
              { id: 'all' as AnomalyFilter, label: 'Semua', count: null },
              {
                id: 'anomalies' as AnomalyFilter,
                label: 'Perlu Dicek',
                count: totalAnomalyCount,
              },
              {
                id: 'distributor' as AnomalyFilter,
                label: 'Distributor Bermasalah',
                count: distributorAnomalyList.length,
              },
              {
                id: 'wilayah' as AnomalyFilter,
                label: 'Wilayah Perlu Cek',
                count: regionAnomalies.length,
              },
            ]
          )
            .filter((btn) => btn.id === 'all' || (btn.count !== null && btn.count > 0))
            .map((btn) => {
            const active = anomalyFilter === btn.id;
            const hasAlert = btn.count !== null && btn.count > 0;
            return (
              <button
                key={btn.id}
                type="button"
                aria-pressed={active}
                onClick={() => setAnomalyFilter(active && btn.id !== 'all' ? 'all' : btn.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? btn.id === 'all'
                      ? 'bg-hero text-white border-hero'
                      : 'bg-[#B45309] text-white border-[#B45309] dark:bg-[#D97706] dark:border-[#D97706]'
                    : 'bg-surface border-hairline text-ink-soft hover:text-ink hover:border-accent-text'
                }`}
              >
                {hasAlert && !active && (
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-[#D97706] shrink-0"
                  />
                )}
                <span>{btn.label}</span>
                {btn.count !== null && (
                  <span
                    className={`font-num text-[11px] font-bold ${
                      active
                        ? 'text-white/90'
                        : hasAlert
                        ? 'text-[#B45309] dark:text-[#FBBF24]'
                        : 'text-ink-muted'
                    }`}
                  >
                    ({btn.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {anomalyFilter !== 'all' && (
          <button
            type="button"
            onClick={() => setAnomalyFilter('all')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline cursor-pointer whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            Tampilkan semua
          </button>
        )}
      </section>

      {/* 5-PDU Quick Infographic Strip (filtered when Distributor/Semua Anomali is active) */}
      {visiblePduProfiles.length === 0 ? (
        <section className="rounded-xl bg-surface border border-hairline px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-ink-soft">
            Tidak ada masalah distributor yang ditemukan pada periode ini.
          </span>
          <button
            type="button"
            onClick={() => setAnomalyFilter('all')}
            className="font-semibold text-accent-text hover:underline cursor-pointer"
          >
            Lihat semua 5 PDU
          </button>
        </section>
      ) : (
        <section
          className={`grid gap-3 ${
            visiblePduProfiles.length === 1
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
              : visiblePduProfiles.length === 2
              ? 'grid-cols-1 sm:grid-cols-2'
              : visiblePduProfiles.length <= 4
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
          }`}
        >
          {visiblePduProfiles.map((p, idx) => {
            const d = datasets[p.id];
            const isSelected = selectedPdu === p.id;
            const anom = distributorAnomalies.get(p.id);
            const pduStockFiltered = d.stock.filter((s) =>
              metrics.selectedYear === 'all' ? true : (s.tahun || 2026) === metrics.selectedYear
            );
            const stockYms = Array.from(
              new Set(pduStockFiltered.map((s) => (s.tahun || 2026) * 100 + s.bulanNo))
            ).sort((a, b) => a - b);
            const targetYm =
              metrics.selectedMonth !== 'all'
                ? stockYms.filter((ym) => ym % 100 === metrics.selectedMonth).pop() ?? null
                : stockYms[stockYms.length - 1] ?? null;
            const latestStockRows =
              targetYm !== null
                ? pduStockFiltered.filter((s) => (s.tahun || 2026) * 100 + s.bulanNo === targetYm)
                : [];
            const novPcs = latestStockRows.reduce((a, b) => a + b.qtyPcs, 0);
            const novKtn = latestStockRows.reduce((a, b) => a + b.karton, 0);

            const pduMonthlyFiltered = d.monthly.filter(
              (m) =>
                (metrics.selectedYear === 'all' ? true : (m.tahun || 2026) === metrics.selectedYear) &&
                (metrics.selectedMonth === 'all' ? true : m.bulanNo === metrics.selectedMonth)
            );
            const salesPcs = pduMonthlyFiltered.reduce((a, b) => a + b.realisasiPcs, 0);
            const salesKtn = pduMonthlyFiltered.reduce((a, b) => a + b.realisasiKarton, 0);
            const highlightAnom = anomalyFilter !== 'all' && anomalyFilter !== 'wilayah' && anom;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPdu(isSelected ? 'all' : p.id)}
                style={{
                  ['--reveal-delay' as string]: `${idx * 65}ms`,
                  ['--metric-delay' as string]: `${idx * 38}ms`,
                }}
                className={`${pduCardPulseClass || 'report-reveal'} report-card-3d text-left rounded-xl p-4 cursor-pointer border ${
                  isSelected
                    ? 'bg-surface border-accent-text ring-1 ring-accent-text'
                    : highlightAnom
                    ? anom.severity === 'kritis'
                      ? 'bg-surface border-[#DC2626]/70 ring-1 ring-[#DC2626]/20'
                      : 'bg-surface border-[#D97706]/70 ring-1 ring-[#D97706]/20'
                    : 'bg-surface border-hairline hover:border-accent-border'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-ink truncate">{p.shortName}</span>
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: p.color }}
                  />
                </div>
                <p className="mt-0.5 text-[11px] text-ink-muted truncate">{p.regionLabel}</p>

                <div className="mt-4 pt-3 border-t border-divider grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-[10px] text-ink-muted">Realisasi ({suffix})</p>
                    <p className="stat-val-3d font-num text-sm font-bold text-ink">
                      {d.hasSalesData ? (
                        <AnimatedNumber
                          value={unit === 'karton' ? salesKtn : salesPcs}
                          formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
                        />
                      ) : (
                        '—'
                      )}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-ink-muted">Stok Akhir ({suffix})</p>
                    <p className="stat-val-3d font-num text-sm font-bold text-accent-text">
                      <AnimatedNumber
                        value={unit === 'karton' ? novKtn : novPcs}
                        formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
                      />
                    </p>
                  </div>
                </div>

                {highlightAnom ? (
                  <p
                    className={`mt-2.5 text-[11px] font-semibold leading-snug ${
                      anom.severity === 'kritis'
                        ? 'text-[#B91C1C] dark:text-[#F87171]'
                        : 'text-[#B45309] dark:text-[#FBBF24]'
                    }`}
                  >
                    {anom.reasons[0]}
                  </p>
                ) : !d.hasSalesData && !presentationMode ? (
                  <div className="mt-2.5 text-[11px] font-medium text-[#D97706]">
                    Perlu upload Excel →
                  </div>
                ) : null}
              </button>
            );
          })}
        </section>
      )}

      {/* Filtered Anomaly Spotlight Panel (shown when any quick anomaly filter is active) */}
      {anomalyFilter !== 'all' && (
        <section
          aria-label="Daftar wilayah dan distributor anomali"
          className={`${anomalyPanelPulseClass || 'report-reveal'} bg-surface rounded-2xl border border-[#D97706]/45 p-5 sm:p-6 space-y-4`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-divider">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
              <h2 className="font-display text-base sm:text-lg font-bold text-ink">
                {anomalyFilter === 'distributor'
                  ? 'Distributor yang Perlu Dicek'
                  : anomalyFilter === 'wilayah'
                  ? 'Wilayah yang Perlu Dicek'
                  : 'Semua Wilayah & Distributor yang Perlu Dicek'}
              </h2>
            </div>
            <span className="text-xs font-num font-semibold text-[#B45309] dark:text-[#FBBF24]">
              {anomalyFilter === 'distributor'
                ? `${distributorAnomalyList.length} distributor`
                : anomalyFilter === 'wilayah'
                ? `${regionAnomalies.length} wilayah`
                : `${totalAnomalyCount} temuan`}
            </span>
          </div>

          <div
            className={`grid gap-4 ${
              anomalyFilter === 'anomalies' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {/* Distributor Anomalies Column */}
            {(anomalyFilter === 'anomalies' || anomalyFilter === 'distributor') && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-soft">
                  <Building2 className="w-3.5 h-3.5 text-accent-text" />
                  Distributor ({distributorAnomalyList.length})
                </div>
                {distributorAnomalyList.length === 0 ? (
                  <p className="text-xs text-ink-muted py-2">
                    Semua 5 distributor terpantau stabil pada filter ini.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {distributorAnomalyList.map((item) => (
                      <div
                        key={item.pduId}
                        className={`rounded-xl bg-surface-soft/75 border-l-4 px-4 py-3 flex flex-wrap items-start justify-between gap-3 ${
                          item.severity === 'kritis'
                            ? 'border-l-[#DC2626]'
                            : 'border-l-[#D97706]'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-ink">{item.nama}</span>
                            <span
                              className={`text-[10.5px] font-semibold ${
                                item.severity === 'kritis'
                                  ? 'text-[#B91C1C] dark:text-[#F87171]'
                                  : 'text-[#B45309] dark:text-[#FBBF24]'
                              }`}
                            >
                              {item.severity === 'kritis' ? 'Kritis' : 'Waspada'}
                            </span>
                          </div>
                          <ul className="space-y-0.5 text-xs text-ink-soft">
                            {item.reasons.map((r, i) => (
                              <li key={i}>• {r}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {item.missingSales ? (
                            <button
                              type="button"
                              onClick={() => onOpenUpload(item.pduId)}
                              className="px-2.5 py-1 rounded-lg bg-accent text-on-accent text-[11px] font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
                            >
                              Upload Excel
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectPdu(item.pduId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface border border-hairline text-[11px] font-semibold text-accent-text hover:border-accent-text cursor-pointer whitespace-nowrap"
                            >
                              Fokus PDU <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Region Anomalies Column */}
            {(anomalyFilter === 'anomalies' || anomalyFilter === 'wilayah') && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-soft">
                    <MapPin className="w-3.5 h-3.5 text-accent-text" />
                    Wilayah / Kota ({regionAnomalies.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('wilayah')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-text hover:underline cursor-pointer"
                  >
                    Buka Peta Wilayah <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
                {regionAnomalies.length === 0 ? (
                  <p className="text-xs text-ink-muted py-2">
                    Belum ada catatan masalah wilayah pada data yang aktif.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {regionAnomalies.map((city) => (
                      <div
                        key={city.id}
                        className={`rounded-xl bg-surface-soft/75 border-l-4 px-4 py-3 flex flex-wrap items-center justify-between gap-2 ${
                          city.severity === 'kritis'
                            ? 'border-l-[#DC2626]'
                            : 'border-l-[#D97706]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="text-sm font-bold text-ink">{city.kota}</span>
                            <span className="text-[11px] text-ink-muted">{city.provinsi}</span>
                          </div>
                          <p className="text-xs text-ink-soft mt-0.5">{city.detail}</p>
                        </div>
                        <span
                          className={`font-num text-xs font-bold whitespace-nowrap shrink-0 ${
                            city.severity === 'kritis'
                              ? 'text-[#B91C1C] dark:text-[#F87171]'
                              : 'text-[#B45309] dark:text-[#FBBF24]'
                          }`}
                        >
                          {city.metricLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Compact Monthly Distributor Target vs Achievement */}
      <TargetAchievementPanel
        datasets={datasets}
        selectedPdu={selectedPdu}
        selectedYear={metrics.selectedYear}
        selectedMonth={metrics.selectedMonth}
        compact
        onNavigateToDistributor={() => onNavigate('distributor')}
      />

      {/* FULL-WIDTH: Perbandingan Tren Penjualan Bulanan (Recharts + 3D Mode Switcher) */}
      <section
        className="report-reveal bg-surface rounded-2xl border border-hairline p-6"
        style={{ ['--reveal-delay' as string]: '180ms' }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-ink">
              Perbandingan Tren Penjualan Bulanan
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Selalu menampilkan seluruh bulan tersedia ({suffix})
              {selectedMonthShort ? ` · Bulan aktif disorot: ${selectedMonthShort}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switcher */}
            <div className="flex items-center gap-1 p-1 bg-canvas rounded-xl">
              {(
                [
                  { id: 'volume', label: 'Volume & Naik/Turun' },
                  { id: 'kategori', label: 'Kategori Produk' },
                  { id: 'outlet', label: 'Toko' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setChartMode(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    chartMode === tab.id
                      ? 'bg-hero text-white'
                      : 'text-ink-soft hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* 2D Recharts vs 3D Three.js Toggle */}
            <div className="flex items-center gap-0.5 p-1 bg-canvas rounded-xl">
              <button
                type="button"
                onClick={() => setTrendView('2d')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  trendView === '2d'
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                2D
              </button>
              <button
                type="button"
                onClick={() => setTrendView('3d')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  trendView === '3d'
                    ? 'bg-accent text-on-accent'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Box className="w-3.5 h-3.5" />
                3D
              </button>
            </div>
          </div>
        </div>

        {/* 4 Inline Comparison Stats */}
        {comparisonData.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5 pb-5 border-b border-divider">
            <div
              className={`report-card-3d rounded-xl bg-surface-soft border border-transparent hover:border-accent-border px-4 py-3 ${metricCardPulseClass}`}
              style={{ ['--metric-delay' as string]: '0ms' }}
            >
              <p className="text-[11px] text-ink-muted">Rata-rata / Bulan</p>
              <p className="stat-val-3d font-num text-lg font-bold text-ink mt-0.5">
                <AnimatedNumber
                  value={comparisonStats.avg}
                  formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
                />
                <span className="ml-1 text-xs font-medium text-ink-muted">{suffix}</span>
              </p>
            </div>

            <div
              className={`report-card-3d rounded-xl bg-surface-soft border border-transparent hover:border-accent-border px-4 py-3 ${metricCardPulseClass}`}
              style={{ ['--metric-delay' as string]: '40ms' }}
            >
              <p className="text-[11px] text-accent-text font-medium">Bulan Tertinggi</p>
              <p className="stat-val-3d font-num text-lg font-bold text-accent-text mt-0.5">
                {comparisonStats.peak ? comparisonStats.peak.bulan : '—'}
                {comparisonStats.peak && (
                  <span className="ml-1.5 text-xs font-semibold text-ink-soft">
                    <AnimatedNumber
                      value={comparisonStats.peak.realisasi}
                      formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
                    />
                  </span>
                )}
              </p>
            </div>

            <div
              className={`report-card-3d rounded-xl bg-surface-soft border border-transparent hover:border-accent-border px-4 py-3 ${metricCardPulseClass}`}
              style={{ ['--metric-delay' as string]: '80ms' }}
            >
              <p className="text-[11px] text-[#D97706] font-medium">Bulan Terendah</p>
              <p className="stat-val-3d font-num text-lg font-bold text-[#D97706] mt-0.5">
                {comparisonStats.low ? comparisonStats.low.bulan : '—'}
                {comparisonStats.low && (
                  <span className="ml-1.5 text-xs font-semibold text-ink-soft">
                    <AnimatedNumber
                      value={comparisonStats.low.realisasi}
                      formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
                    />
                  </span>
                )}
              </p>
            </div>

            <div
              className={`report-card-3d rounded-xl bg-surface-soft border border-transparent hover:border-accent-border px-4 py-3 ${metricCardPulseClass}`}
              style={{ ['--metric-delay' as string]: '120ms' }}
            >
              <p className="text-[11px] text-ink-muted">Perubahan Bulan Terakhir</p>
              <p className="stat-val-3d flex! font-num text-lg font-bold mt-0.5 items-center gap-1">
                {comparisonStats.latestMom !== null ? (
                  <>
                    {comparisonStats.latestMom >= 0 ? (
                      <TrendingUp className="w-4 h-4 text-accent-text" />
                    ) : (
                      <TrendingDown className="w-4 h-4 text-[#DC2626]" />
                    )}
                    <span
                      className={
                        comparisonStats.latestMom >= 0 ? 'text-accent-text' : 'text-[#DC2626]'
                      }
                    >
                      <AnimatedNumber
                        value={comparisonStats.latestMom}
                        formatter={(v) => `${v >= 0 ? '+' : ''}${fmtPct(v, 1)}`}
                      />
                    </span>
                  </>
                ) : (
                  <span className="text-ink-muted">—</span>
                )}
              </p>
            </div>
          </div>
        )}

        {comparisonData.length === 0 ? (
          <div className="min-h-[260px] flex flex-col items-center justify-center text-center border border-dashed border-hairline rounded-xl p-6">
            <p className="text-sm font-semibold text-ink">
              Belum ada file transaksi untuk distributor ini
            </p>
            <p className="text-xs text-ink-muted mt-1">
              Data stok sudah terbaca. Upload Excel PDU untuk membuka grafik perbandingan bulanan.
            </p>
            <button
              type="button"
              onClick={() => onOpenUpload(selectedPdu === 'all' ? undefined : selectedPdu)}
              className="mt-4 px-4 py-2 rounded-lg bg-accent text-on-accent text-xs font-semibold hover:bg-[#0D655E] transition-colors cursor-pointer"
            >
              Upload Excel Sekarang
            </button>
          </div>
        ) : trendView === '3d' ? (
          <div data-chart-stage="true">
            <InteractiveColumn3D
              data={trend3DConfig.data}
              series={trend3DConfig.series}
              mode={trend3DConfig.mode}
              unitLabel={trend3DConfig.unitText}
              isDecimal={trend3DConfig.isDec}
              height={280}
              subtitle="Klik batang 3D untuk mengangkat & membaca detail per bulan"
            />
          </div>
        ) : (
          <div data-chart-stage="true" className="h-[310px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'volume' ? (
                <ComposedChart data={comparisonData} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                  <XAxis
                    dataKey="bulan"
                    tick={{ fontSize: 12, fill: '#52655C', fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="vol"
                    tick={{ fontSize: 11, fill: '#64756D' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => fmtCompact(v)}
                  />
                  <YAxis
                    yAxisId="pct"
                    orientation="right"
                    tick={{ fontSize: 11, fill: '#D97706' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => {
                      if (name === 'momPct') {
                        return [value !== null && value !== undefined ? `${Number(value) >= 0 ? '+' : ''}${fmtDec(Number(value), 1)}%` : '—', 'Naik/Turun vs Bln Lalu'];
                      }
                      const label = name === 'realisasi' ? 'Realisasi PDU' : 'Selling-In';
                      return [
                        `${unit === 'karton' ? fmtDec(Number(value), 2) : fmtInt(Number(value))} ${suffix}`,
                        label,
                      ];
                    }}
                    contentStyle={{
                      backgroundColor: '#14261E',
                      border: 'none',
                      borderRadius: '10px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: '#E2F5EF' }}
                    labelStyle={{ color: '#94A89E', marginBottom: '4px' }}
                  />
                  <ReferenceLine
                    yAxisId="vol"
                    y={comparisonStats.avg}
                    stroke="#0F766E"
                    strokeDasharray="5 4"
                    strokeOpacity={0.55}
                    label={{
                      value: `Rata-rata`,
                      position: 'insideTopRight',
                      fill: '#0F766E',
                      fontSize: 10,
                    }}
                  />
                  <Bar
                    yAxisId="vol"
                    dataKey="sellingIn"
                    fill="#CBD5E1"
                    radius={[5, 5, 0, 0]}
                    barSize={22}
                    animationDuration={650}
                  />
                  <Bar
                    yAxisId="vol"
                    dataKey="realisasi"
                    radius={[5, 5, 0, 0]}
                    barSize={22}
                    animationDuration={750}
                  >
                    {comparisonData.map((entry) => (
                      <Cell
                        key={entry.bulanNo}
                        fill={
                          metrics.selectedMonth === entry.bulanNo ? '#D97706' : '#0F766E'
                        }
                      />
                    ))}
                  </Bar>
                  <Line
                    yAxisId="pct"
                    type="monotone"
                    dataKey="momPct"
                    stroke="#D97706"
                    strokeWidth={2.5}
                    connectNulls
                    dot={{ r: 4, fill: '#D97706', stroke: '#FFFFFF', strokeWidth: 2 }}
                    activeDot={{ r: 6 }}
                    animationDuration={900}
                  />
                </ComposedChart>
              ) : chartMode === 'kategori' ? (
                <LineChart data={comparisonData} margin={{ top: 10, right: 16, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                  <XAxis dataKey="bulan" tick={{ fontSize: 12, fill: '#52655C' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64756D' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => fmtCompact(v)}
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => {
                      const map: Record<string, string> = {
                        kapsida: 'Kapsida',
                        nitasan: 'Nitasan',
                        ambesir: 'Ambesir',
                        salepVelpo: 'Salep & Velpo',
                      };
                      return [
                        `${unit === 'karton' ? fmtDec(Number(value), 2) : fmtInt(Number(value))} ${suffix}`,
                        map[String(name)] || String(name),
                      ];
                    }}
                    contentStyle={{
                      backgroundColor: '#14261E',
                      border: 'none',
                      borderRadius: '10px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                  />
                  <Line type="monotone" dataKey="kapsida" stroke="#0F766E" strokeWidth={2.5} dot={{ r: 3.5 }} animationDuration={750} />
                  <Line type="monotone" dataKey="nitasan" stroke="#D97706" strokeWidth={2.5} dot={{ r: 3.5 }} animationDuration={850} />
                  <Line type="monotone" dataKey="ambesir" stroke="#7C3AED" strokeWidth={2.5} dot={{ r: 3.5 }} animationDuration={950} />
                  <Line type="monotone" dataKey="salepVelpo" stroke="#0284C7" strokeWidth={2.5} dot={{ r: 3.5 }} animationDuration={1050} />
                </LineChart>
              ) : (
                <BarChart data={comparisonData} margin={{ top: 22, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                  <XAxis dataKey="bulan" tick={{ fontSize: 12, fill: '#52655C' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64756D' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const orderVal = Number(
                        payload.find((p) => p.dataKey === 'outletOrder')?.value ?? 0
                      );
                      const newVal = Number(
                        payload.find((p) => p.dataKey === 'newOutlet')?.value ?? 0
                      );
                      return (
                        <div className="rounded-xl bg-[#14261E] px-3.5 py-2.5 text-xs shadow-lg space-y-1">
                          <p className="font-semibold text-[#94A89E]">{label}</p>
                          <p className="flex items-center justify-between gap-4 font-num text-[#93C5FD] font-semibold">
                            <span>Outlet Order</span>
                            <span>{fmtInt(orderVal)}</span>
                          </p>
                          <p className="flex items-center justify-between gap-4 font-num text-[#34D399] font-semibold">
                            <span>Outlet Baru</span>
                            <span>{fmtInt(newVal)}</span>
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="outletOrder" name="Outlet Order" fill="#14261E" radius={[5, 5, 0, 0]} barSize={24} animationDuration={680}>
                    <LabelList
                      dataKey="outletOrder"
                      position="top"
                      formatter={(v: unknown) => fmtInt(Number(v))}
                      style={{ fontSize: '10px', fontWeight: 700, fill: '#14261E' }}
                    />
                  </Bar>
                  <Bar dataKey="newOutlet" name="Outlet Baru" fill="#0F766E" radius={[5, 5, 0, 0]} barSize={24} animationDuration={820}>
                    <LabelList
                      dataKey="newOutlet"
                      position="top"
                      formatter={(v: unknown) => fmtInt(Number(v))}
                      style={{ fontSize: '10px', fontWeight: 700, fill: '#0F766E' }}
                    />
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        )}

        {/* Compact legend row for 2D mode */}
        {trendView === '2d' && comparisonData.length > 0 && (
          <div className="flex flex-wrap items-center gap-4 mt-4 pt-3 border-t border-divider text-xs text-ink-soft">
            {chartMode === 'volume' && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-accent" /> Realisasi PDU
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#CBD5E1]" /> Selling-In
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#D97706]" /> Naik/Turun vs Bln Lalu (%)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 border-t border-dashed border-accent-text" /> Rata-rata Bulanan
                </span>
              </>
            )}
            {chartMode === 'kategori' && (
              <>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-accent" /> Kapsida</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" /> Nitasan</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#7C3AED]" /> Ambesir</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#0284C7]" /> Salep & Velpo</span>
              </>
            )}
            {chartMode === 'outlet' && (
              <>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-hero" /> Outlet Order</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-accent" /> Outlet Baru</span>
              </>
            )}
          </div>
        )}
      </section>

      {/* Collapsible Secondary Deep-Dive Charts */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowMoreCharts((prev) => !prev)}
            aria-expanded={showMoreCharts}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface border border-hairline text-xs sm:text-sm font-semibold text-ink hover:border-accent-text hover:text-accent-text transition-colors cursor-pointer"
          >
            {showMoreCharts ? (
              <ChevronUp className="w-4 h-4 text-accent-text" />
            ) : (
              <ChevronDown className="w-4 h-4 text-accent-text" />
            )}
            <span>
              {showMoreCharts ? 'Sembunyikan Grafik Tambahan' : 'Lihat Grafik Tambahan (Tahunan, Toko & Stok)'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('prioritas')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline cursor-pointer whitespace-nowrap"
          >
            Buka Wilayah Prioritas <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {showMoreCharts && (
          <div className="space-y-6">
            {/* Interactive Cross-Year Monthly Sales Comparison Line Chart */}
            <MultiYearTrendChart
              datasets={datasets}
              selectedPdu={selectedPdu}
              selectedMonth={metrics.selectedMonth}
              unit={unit}
              onOpenUpload={onOpenUpload}
            />

            {/* Main 3D Showcase Row: 3D Extruded Coverage Donut + Interactive Three.js 3D Stock */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* 3D Extruded Coverage Donut */}
        <div
          className="report-reveal lg:col-span-4 bg-surface rounded-2xl border border-hairline p-6 flex flex-col justify-between"
          style={{ ['--reveal-delay' as string]: '240ms' }}
        >
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              Status Keaktifan Toko
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Perbandingan toko aktif, lama tak order, dan belum pernah beli dari daftar resmi
            </p>
          </div>

          {coverageDonutData.length > 0 ? (
            <>
              <div className="my-2">
                <Donut3DChart
                  data={coverageDonutData}
                  centerValue={
                    metrics.coveragePct !== null
                      ? fmtPct(metrics.coveragePct, 1)
                      : fmtInt(metrics.outletTransaksi)
                  }
                  centerLabel="Terjangkau"
                  depth={22}
                  height={220}
                  unitLabel="toko"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 pt-4 border-t border-divider">
                <div>
                  <p className="text-[11px] text-accent-text font-medium">Aktif</p>
                  <p className="font-num text-lg font-bold text-ink">
                    <AnimatedNumber value={metrics.outletAktif} />
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#D97706] font-medium">Lama Tak Order</p>
                  <p className="font-num text-lg font-bold text-ink">
                    <AnimatedNumber value={metrics.outletDormant} />
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-ink-muted font-medium">Belum Beli</p>
                  <p className="font-num text-lg font-bold text-ink">
                    <AnimatedNumber value={metrics.outletGap} />
                  </p>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-divider flex items-center justify-between text-xs">
                <span className="text-ink-soft">Pelanggan Beli Lagi (≥2x)</span>
                <span className="font-num font-bold text-ink">
                  <AnimatedNumber value={metrics.outletRepeat} /> (
                  <AnimatedNumber value={repeatPctOfTx} formatter={(v) => fmtPct(v, 1)} />)
                </span>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <p className="text-sm font-medium text-ink-soft">Data outlet belum diupload</p>
              <button
                type="button"
                onClick={() => onOpenUpload(selectedPdu === 'all' ? undefined : selectedPdu)}
                className="mt-3 text-xs font-semibold text-accent-text hover:underline cursor-pointer"
              >
                Upload Excel PDU →
              </button>
            </div>
          )}
        </div>

        {/* 3D Interactive Stock Comparison across 5 PDUs */}
        <div
          className="report-reveal lg:col-span-8 flex flex-col gap-3"
          style={{ ['--reveal-delay' as string]: '300ms' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Posisi Stok 5 PDU (Okt vs Nov)
              </h2>
              <p className="text-xs text-ink-muted">
                Seluruh satuan dikonversi ke {suffix} · tampilan 3D interaktif
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-0.5 p-1 bg-surface border border-hairline rounded-lg">
                <button
                  type="button"
                  onClick={() => setStockView('3d')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    stockView === '3d' ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Box className="w-3.5 h-3.5" /> 3D
                </button>
                <button
                  type="button"
                  onClick={() => setStockView('2d')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    stockView === '2d' ? 'bg-hero text-white' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" /> 2D
                </button>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('stok')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Detail <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {stockView === '3d' ? (
            <InteractiveColumn3D
              data={stock3DData}
              series={[
                { key: 'oct', label: 'Oktober', color: '#94A3B8' },
                { key: 'nov', label: 'November', color: '#0F766E' },
              ]}
              mode="grouped"
              unitLabel={suffix}
              isDecimal={unit === 'karton'}
              height={250}
              subtitle="Klik batang distributor untuk melihat perubahan stok & saran PO"
            />
          ) : (
            <div className="bg-surface rounded-2xl border border-hairline p-6 flex-1 min-h-[325px]">
              <div className="h-[275px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stockChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#52655C' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64756D' }} axisLine={false} tickLine={false} tickFormatter={(v) => fmtCompact(v)} />
                    <Tooltip
                      formatter={(v: unknown, name: unknown) => [
                        `${unit === 'karton' ? fmtDec(Number(v), 2) : fmtInt(Number(v))} ${suffix}`,
                        name === 'oct' ? 'Oktober' : 'November',
                      ]}
                      contentStyle={{
                        backgroundColor: '#14261E',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#FFFFFF',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="oct" fill="#CBD5E1" radius={[5, 5, 0, 0]} barSize={24} animationDuration={650} />
                    <Bar dataKey="nov" fill="#0F766E" radius={[5, 5, 0, 0]} barSize={24} animationDuration={820} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
            </section>
          </div>
        )}
      </section>

      {/* Full-width Visual Priority Radar — No Tables, Animated Action Bars */}
      <section
        className="report-reveal bg-surface rounded-2xl border border-hairline p-6"
        style={{ ['--reveal-delay' as string]: '340ms' }}
      >
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              Daftar Prioritas Tindak Lanjut
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('wilayah')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Peta 3D <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Low coverage cities */}
          <div className="report-card-3d rounded-xl bg-surface-soft border border-transparent hover:border-accent-border p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#DC2626]">Jangkauan Terendah</span>
              <span className="text-[11px] text-ink-muted">&lt;25%</span>
            </div>
            {lowCoverageCities.length > 0 ? (
              <div className="space-y-2.5">
                {lowCoverageCities.map((c, idx) => (
                  <div key={c.kota}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold text-ink truncate pr-2">{c.kota}</span>
                      <span className="font-num font-bold text-[#DC2626]">
                        {fmtPct(c.coveragePct, 1)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="report-bar-grow h-full rounded-full bg-[#DC2626]"
                        style={{
                          width: `${Math.max(4, Math.min(100, c.coveragePct || 0))}%`,
                          ['--reveal-delay' as string]: `${220 + idx * 80}ms`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Upload data kota untuk deteksi otomatis.</p>
            )}
          </div>

          {/* High priority dormant outlets */}
          <div className="report-card-3d rounded-xl bg-surface-soft border border-transparent hover:border-accent-border p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#D97706]">Toko Lama Tak Order</span>
              <button
                type="button"
                onClick={() => onNavigate('outlet')}
                className="text-[11px] font-medium text-accent-text hover:underline cursor-pointer"
              >
                Semua
              </button>
            </div>
            {highDormant.length > 0 ? (
              <div className="space-y-2.5">
                {highDormant.map((d) => (
                  <div key={d.idOutlet} className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">{d.namaOutlet}</p>
                      <p className="text-[10px] text-ink-muted">
                        {d.kota} · Terakhir {d.bulanTerakhir}
                      </p>
                    </div>
                    <span className="font-num font-bold text-[#D97706] whitespace-nowrap shrink-0">
                      {unit === 'karton' ? `${fmtDec(d.totalKarton, 1)} Ktn` : fmtInt(d.totalPcs)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Upload data penjualan untuk daftar toko lama tak order.</p>
            )}
          </div>
        </div>

        {anomalyCities.length > 0 && !presentationMode && (
          <div className="mt-4 pt-3 border-t border-divider flex items-center gap-2 text-xs text-ink-soft">
            <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
            <span>
              Jangkauan &gt;100% ditemukan di{' '}
              <strong className="text-ink">
                {anomalyCities.map((c) => `${c.kota} (${fmtPct(c.coveragePct, 0)})`).join(', ')}
              </strong>{' '}
              — daftar toko resmi perlu diperbarui.
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
