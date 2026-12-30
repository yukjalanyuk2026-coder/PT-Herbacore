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
} from 'recharts';
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  AlertTriangle,
  Box,
  BarChart3,
  TrendingUp,
  TrendingDown,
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
import { PDU_PROFILES } from '../data/masterData';
import { AnimatedNumber, Donut3DChart } from './Chart3DVisuals';
import ThreeBarChart3D, { ThreeBarDatum, ThreeBarSeries } from './ThreeBarChart3D';

interface OverviewViewProps {
  metrics: CombinedViewMetrics;
  datasets: Record<PduId, PduDataset>;
  unit: DisplayUnit;
  selectedPdu: PduId | 'all';
  onSelectPdu: (id: PduId | 'all') => void;
  onNavigate: (tab: NavTab) => void;
  onOpenUpload: (pduId?: PduId) => void;
}

type TrendMode = 'volume' | 'kategori' | 'outlet';

export default function OverviewView({
  metrics,
  datasets,
  unit,
  selectedPdu,
  onSelectPdu,
  onNavigate,
  onOpenUpload,
}: OverviewViewProps) {
  const [chartMode, setChartMode] = useState<TrendMode>('volume');
  const [trendView, setTrendView] = useState<'2d' | '3d'>('2d');
  const [stockView, setStockView] = useState<'3d' | '2d'>('3d');
  const suffix = unitSuffix(unit);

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

  // 3D series config for Multi-Month comparison
  const trend3DConfig = useMemo((): {
    series: ThreeBarSeries[];
    data: ThreeBarDatum[];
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
          { key: 'kapsida', label: 'Kapsida', color: '#14B8A6' },
          { key: 'nitasan', label: 'Nitasan', color: '#F59E0B' },
          { key: 'ambesir', label: 'Ambesir', color: '#A78BFA' },
          { key: 'salepVelpo', label: 'Salep & Velpo', color: '#38BDF8' },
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
          { key: 'newOutlet', label: 'Outlet Baru', color: '#14B8A6' },
        ],
        data: comparisonData.map((r) => ({
          label: r.bulan,
          fullLabel: r.bulanFull,
          highlight: metrics.selectedMonth === r.bulanNo,
          values: { outletOrder: r.outletOrder, newOutlet: r.newOutlet },
        })),
      };
    }
    return {
      mode: 'grouped',
      unitText: suffix,
      isDec: unit === 'karton',
      series: [
        { key: 'sellingIn', label: 'Selling-In', color: '#64748B' },
        { key: 'realisasi', label: 'Realisasi PDU', color: '#14B8A6' },
      ],
      data: comparisonData.map((r) => ({
        label: r.bulan,
        fullLabel: r.bulanFull,
        highlight: metrics.selectedMonth === r.bulanNo,
        values: { sellingIn: r.sellingIn, realisasi: r.realisasi },
      })),
    };
  }, [chartMode, comparisonData, metrics.selectedMonth, suffix, unit]);

  const coverageDonutData = [
    { name: 'Aktif (OA)', value: metrics.outletAktif, color: '#0F766E' },
    { name: 'Dormant', value: metrics.outletDormant, color: '#D97706' },
    { name: 'Belum Order', value: metrics.outletGap, color: '#CBD5E1' },
  ].filter((d) => d.value > 0);

  const stockChartData = metrics.stockByPdu.map((s) => ({
    name: s.shortName,
    pduId: s.pduId,
    oct: unit === 'karton' ? s.octKarton : s.octPcs,
    nov: unit === 'karton' ? s.novKarton : s.novPcs,
    color: s.color,
  }));

  const stock3DData: ThreeBarDatum[] = stockChartData.map((s) => ({
    label: s.name,
    fullLabel: s.name,
    values: { oct: s.oct, nov: s.nov },
  }));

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

  return (
    <div className="space-y-6">
      {/* FOCAL ANCHOR: Dark Executive Infographic Hero Strip with subtle live glow */}
      <section className="report-reveal report-hero-shimmer rounded-2xl bg-[#14261E] text-white p-6 sm:p-8 relative">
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
            <div>
              <p className="text-xs font-medium text-emerald-200/80 tracking-wide">
                {selectedPdu === 'all'
                  ? 'Regional Pulse · 5 PDU PT Herbacore'
                  : `${datasets[selectedPdu]?.periodLabel || ''} · ${PDU_PROFILES.find((p) => p.id === selectedPdu)?.regionLabel}`}
              </p>
              <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold tracking-tight">
                {selectedPdu === 'all'
                  ? 'Ringkasan Kinerja Regional'
                  : PDU_PROFILES.find((p) => p.id === selectedPdu)?.nama}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-6 text-xs text-emerald-100/75">
              <span>
                <strong className="text-white font-num text-sm">{metrics.pdusWithSales}/5</strong> Penjualan Terisi
              </span>
              <span aria-hidden="true" className="text-white/25">·</span>
              <span>
                <strong className="text-white font-num text-sm">{metrics.pdusWithStock}/5</strong> Stok Terisi
              </span>
              <span aria-hidden="true" className="text-white/25">·</span>
              <span>{metrics.periodLabel}</span>
            </div>
          </div>

          {/* 4 Bold Animated KPI Numerals inside Hero */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8 pt-6">
            <div>
              <p className="text-xs text-emerald-100/70">Realisasi Penjualan</p>
              <p className="mt-2 font-num text-2xl sm:text-3xl font-bold tracking-tight text-white">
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

            <div>
              <p className="text-xs text-emerald-100/70">Selling-In (Netto)</p>
              <p className="mt-2 font-num text-2xl sm:text-3xl font-bold tracking-tight text-white">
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

            <div>
              <p className="text-xs text-emerald-100/70">Cakupan Outlet</p>
              <p className="mt-2 font-num text-2xl sm:text-3xl font-bold tracking-tight text-white">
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

            <div>
              <p className="text-xs text-emerald-100/70">Sisa Stok Akhir</p>
              <p className="mt-2 font-num text-2xl sm:text-3xl font-bold tracking-tight text-white">
                <AnimatedNumber
                  value={unit === 'karton' ? metrics.totalStockNovKarton : metrics.totalStockNovPcs}
                  formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
                />
                <span className="ml-1.5 text-sm font-medium text-emerald-200/80">{suffix}</span>
              </p>
              <div className="mt-1 flex items-center gap-1 text-xs font-num">
                {metrics.stockDeltaPct !== null ? (
                  <>
                    {metrics.stockDeltaPct >= 0 ? (
                      <ArrowUpRight className="w-3.5 h-3.5 text-emerald-300" />
                    ) : (
                      <ArrowDownRight className="w-3.5 h-3.5 text-amber-300" />
                    )}
                    <span className={metrics.stockDeltaPct >= 0 ? 'text-emerald-200' : 'text-amber-200'}>
                      {metrics.stockDeltaPct >= 0 ? '+' : ''}
                      {fmtDec(metrics.stockDeltaPct, 1)}% vs bulan lalu
                    </span>
                  </>
                ) : (
                  <span className="text-emerald-100/60">Stok terkonversi</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5-PDU Quick Infographic Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {PDU_PROFILES.map((p, idx) => {
          const d = datasets[p.id];
          const isSelected = selectedPdu === p.id;
          const novMonth = d.stock.length > 0 ? Math.max(...d.stock.map((s) => s.bulanNo)) : 11;
          const novPcs = d.stock.filter((s) => s.bulanNo === novMonth).reduce((a, b) => a + b.qtyPcs, 0);
          const novKtn = d.stock.filter((s) => s.bulanNo === novMonth).reduce((a, b) => a + b.karton, 0);
          const salesPcs = d.monthly.reduce((a, b) => a + b.realisasiPcs, 0);
          const salesKtn = d.monthly.reduce((a, b) => a + b.realisasiKarton, 0);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPdu(isSelected ? 'all' : p.id)}
              style={{ ['--reveal-delay' as string]: `${idx * 65}ms` }}
              className={`report-reveal report-card-3d text-left rounded-xl p-4 cursor-pointer border ${
                isSelected
                  ? 'bg-white border-[#0F766E] ring-1 ring-[#0F766E]'
                  : 'bg-white border-[#E2E8E5] hover:border-[#94A89E]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#14261E] truncate">{p.shortName}</span>
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: p.color }}
                />
              </div>
              <p className="mt-0.5 text-[11px] text-[#64756D] truncate">{p.regionLabel}</p>

              <div className="mt-4 pt-3 border-t border-[#EFF3F1] grid grid-cols-2 gap-2">
                <div>
                  <p className="text-[10px] text-[#64756D]">Realisasi</p>
                  <p className="font-num text-sm font-bold text-[#14261E]">
                    {d.hasSalesData
                      ? unit === 'karton'
                        ? fmtDec(salesKtn, 1)
                        : fmtCompact(salesPcs)
                      : '—'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] text-[#64756D]">Stok Akhir</p>
                  <p className="font-num text-sm font-bold text-[#0F766E]">
                    {unit === 'karton' ? fmtDec(novKtn, 1) : fmtCompact(novPcs)}
                  </p>
                </div>
              </div>

              {!d.hasSalesData && (
                <div className="mt-2.5 text-[11px] font-medium text-[#D97706]">
                  Perlu upload Excel →
                </div>
              )}
            </button>
          );
        })}
      </section>

      {/* FULL-WIDTH: Perbandingan Tren Penjualan Multi-Bulan (Recharts + 3D Mode Switcher) */}
      <section
        className="report-reveal bg-white rounded-2xl border border-[#E2E8E5] p-6"
        style={{ ['--reveal-delay' as string]: '180ms' }}
      >
        <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#14261E]">
              Perbandingan Tren Penjualan Multi-Bulan
            </h2>
            <p className="text-xs text-[#64756D] mt-0.5">
              Selalu menampilkan seluruh bulan tersedia ({suffix})
              {selectedMonthShort ? ` · Bulan aktif disorot: ${selectedMonthShort}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switcher */}
            <div className="flex items-center gap-1 p-1 bg-[#F5F7F6] rounded-xl">
              {(
                [
                  { id: 'volume', label: 'Volume & MoM' },
                  { id: 'kategori', label: 'Kategori Herbal' },
                  { id: 'outlet', label: 'Outlet' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setChartMode(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    chartMode === tab.id
                      ? 'bg-[#14261E] text-white'
                      : 'text-[#52655C] hover:text-[#14261E]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* 2D Recharts vs 3D Three.js Toggle */}
            <div className="flex items-center gap-0.5 p-1 bg-[#F5F7F6] rounded-xl">
              <button
                type="button"
                onClick={() => setTrendView('2d')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  trendView === '2d'
                    ? 'bg-white text-[#14261E] shadow-xs'
                    : 'text-[#64756D] hover:text-[#14261E]'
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
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#64756D] hover:text-[#14261E]'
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
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5 pb-5 border-b border-[#EFF3F1]">
            <div className="rounded-xl bg-[#F8FAF9] px-4 py-3">
              <p className="text-[11px] text-[#64756D]">Rata-rata / Bulan</p>
              <p className="font-num text-lg font-bold text-[#14261E] mt-0.5">
                {unit === 'karton'
                  ? fmtDec(comparisonStats.avg, 1)
                  : fmtCompact(comparisonStats.avg)}
                <span className="ml-1 text-xs font-medium text-[#64756D]">{suffix}</span>
              </p>
            </div>

            <div className="rounded-xl bg-[#F8FAF9] px-4 py-3">
              <p className="text-[11px] text-[#0F766E] font-medium">Bulan Tertinggi</p>
              <p className="font-num text-lg font-bold text-[#0F766E] mt-0.5">
                {comparisonStats.peak ? comparisonStats.peak.bulan : '—'}
                {comparisonStats.peak && (
                  <span className="ml-1.5 text-xs font-semibold text-[#52655C]">
                    {unit === 'karton'
                      ? fmtDec(comparisonStats.peak.realisasi, 1)
                      : fmtCompact(comparisonStats.peak.realisasi)}
                  </span>
                )}
              </p>
            </div>

            <div className="rounded-xl bg-[#F8FAF9] px-4 py-3">
              <p className="text-[11px] text-[#D97706] font-medium">Bulan Terendah</p>
              <p className="font-num text-lg font-bold text-[#D97706] mt-0.5">
                {comparisonStats.low ? comparisonStats.low.bulan : '—'}
                {comparisonStats.low && (
                  <span className="ml-1.5 text-xs font-semibold text-[#52655C]">
                    {unit === 'karton'
                      ? fmtDec(comparisonStats.low.realisasi, 1)
                      : fmtCompact(comparisonStats.low.realisasi)}
                  </span>
                )}
              </p>
            </div>

            <div className="rounded-xl bg-[#F8FAF9] px-4 py-3">
              <p className="text-[11px] text-[#64756D]">Tren MoM Terakhir</p>
              <p className="font-num text-lg font-bold mt-0.5 flex items-center gap-1">
                {comparisonStats.latestMom !== null ? (
                  <>
                    {comparisonStats.latestMom >= 0 ? (
                      <TrendingUp className="w-4 h-4 text-[#0F766E]" />
                    ) : (
                      <TrendingDown className="w-4 h-4 text-[#DC2626]" />
                    )}
                    <span
                      className={
                        comparisonStats.latestMom >= 0 ? 'text-[#0F766E]' : 'text-[#DC2626]'
                      }
                    >
                      {comparisonStats.latestMom >= 0 ? '+' : ''}
                      {fmtPct(comparisonStats.latestMom, 1)}
                    </span>
                  </>
                ) : (
                  <span className="text-[#64756D]">—</span>
                )}
              </p>
            </div>
          </div>
        )}

        {comparisonData.length === 0 ? (
          <div className="min-h-[260px] flex flex-col items-center justify-center text-center border border-dashed border-[#CBD5D0] rounded-xl p-6">
            <p className="text-sm font-semibold text-[#14261E]">
              Belum ada file transaksi untuk distributor ini
            </p>
            <p className="text-xs text-[#64756D] mt-1">
              Data stok sudah terbaca. Upload Excel PDU untuk membuka grafik perbandingan multi-bulan.
            </p>
            <button
              type="button"
              onClick={() => onOpenUpload(selectedPdu === 'all' ? undefined : selectedPdu)}
              className="mt-4 px-4 py-2 rounded-lg bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#0D655E] transition-colors cursor-pointer"
            >
              Upload Excel Sekarang
            </button>
          </div>
        ) : trendView === '3d' ? (
          <ThreeBarChart3D
            data={trend3DConfig.data}
            series={trend3DConfig.series}
            mode={trend3DConfig.mode}
            unitLabel={trend3DConfig.unitText}
            isDecimal={trend3DConfig.isDec}
            height={340}
            title={
              chartMode === 'volume'
                ? 'Menara Realisasi vs Selling-In (3D)'
                : chartMode === 'kategori'
                ? 'Menara Komposisi Kategori Herbal (3D)'
                : 'Menara Outlet Order & Baru (3D)'
            }
            subtitle="Grafik 3D interaktif · putar dan sorot tiap bulan"
          />
        ) : (
          <div className="h-[310px] w-full">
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
                        return [value !== null && value !== undefined ? `${Number(value) >= 0 ? '+' : ''}${fmtDec(Number(value), 1)}%` : '—', 'Pertumbuhan MoM'];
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
                <BarChart data={comparisonData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                  <XAxis dataKey="bulan" tick={{ fontSize: 12, fill: '#52655C' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64756D' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#14261E',
                      border: 'none',
                      borderRadius: '10px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="outletOrder" name="Outlet Order" fill="#14261E" radius={[5, 5, 0, 0]} barSize={22} animationDuration={680} />
                  <Bar dataKey="newOutlet" name="Outlet Baru" fill="#0F766E" radius={[5, 5, 0, 0]} barSize={22} animationDuration={820} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        )}

        {/* Compact legend row for 2D mode */}
        {trendView === '2d' && comparisonData.length > 0 && (
          <div className="flex flex-wrap items-center gap-4 mt-4 pt-3 border-t border-[#EFF3F1] text-xs text-[#52655C]">
            {chartMode === 'volume' && (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0F766E]" /> Realisasi PDU
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#CBD5E1]" /> Selling-In
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#D97706]" /> Pertumbuhan MoM (%)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 border-t border-dashed border-[#0F766E]" /> Rata-rata Bulanan
                </span>
              </>
            )}
            {chartMode === 'kategori' && (
              <>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#0F766E]" /> Kapsida</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" /> Nitasan</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#7C3AED]" /> Ambesir</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#0284C7]" /> Salep & Velpo</span>
              </>
            )}
            {chartMode === 'outlet' && (
              <>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#14261E]" /> Outlet Order</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#0F766E]" /> Outlet Baru</span>
              </>
            )}
          </div>
        )}
      </section>

      {/* Main 3D Showcase Row: 3D Extruded Coverage Donut + Interactive Three.js 3D Stock */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* 3D Extruded Coverage Donut */}
        <div
          className="report-reveal lg:col-span-4 bg-white rounded-2xl border border-[#E2E8E5] p-6 flex flex-col justify-between"
          style={{ ['--reveal-delay' as string]: '240ms' }}
        >
          <div>
            <h2 className="font-display text-lg font-bold text-[#14261E]">
              Status Cakupan Outlet 3D
            </h2>
            <p className="text-xs text-[#64756D] mt-0.5">
              Arahkan kursor untuk mengangkat irisan donat 3D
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
                  centerLabel="Tercover"
                  depth={22}
                  height={220}
                  unitLabel="outlet"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 pt-4 border-t border-[#EFF3F1]">
                <div>
                  <p className="text-[11px] text-[#0F766E] font-medium">Aktif (OA)</p>
                  <p className="font-num text-lg font-bold text-[#14261E]">{fmtInt(metrics.outletAktif)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#D97706] font-medium">Dormant</p>
                  <p className="font-num text-lg font-bold text-[#14261E]">{fmtInt(metrics.outletDormant)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#64756D] font-medium">Gap Resmi</p>
                  <p className="font-num text-lg font-bold text-[#14261E]">{fmtInt(metrics.outletGap)}</p>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-[#EFF3F1] flex items-center justify-between text-xs">
                <span className="text-[#52655C]">Rasio Repeat Order (≥2x)</span>
                <span className="font-num font-bold text-[#14261E]">
                  {fmtInt(metrics.outletRepeat)} ({fmtPct(repeatPctOfTx, 1)})
                </span>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <p className="text-sm font-medium text-[#52655C]">Data outlet belum diupload</p>
              <button
                type="button"
                onClick={() => onOpenUpload(selectedPdu === 'all' ? undefined : selectedPdu)}
                className="mt-3 text-xs font-semibold text-[#0F766E] hover:underline cursor-pointer"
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
              <h2 className="font-display text-lg font-bold text-[#14261E]">
                Posisi Stok 5 PDU (Okt vs Nov)
              </h2>
              <p className="text-xs text-[#64756D]">
                Seluruh satuan dikonversi ke {suffix} · tampilan 3D interaktif
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-0.5 p-1 bg-white border border-[#E2E8E5] rounded-lg">
                <button
                  type="button"
                  onClick={() => setStockView('3d')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    stockView === '3d' ? 'bg-[#0F766E] text-white' : 'text-[#64756D] hover:text-[#14261E]'
                  }`}
                >
                  <Box className="w-3.5 h-3.5" /> 3D
                </button>
                <button
                  type="button"
                  onClick={() => setStockView('2d')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    stockView === '2d' ? 'bg-[#14261E] text-white' : 'text-[#64756D] hover:text-[#14261E]'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" /> 2D
                </button>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('stok')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Detail <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {stockView === '3d' ? (
            <ThreeBarChart3D
              data={stock3DData}
              series={[
                { key: 'oct', label: 'Oktober', color: '#64748B' },
                { key: 'nov', label: 'November', color: '#14B8A6' },
              ]}
              mode="grouped"
              unitLabel={suffix}
              isDecimal={unit === 'karton'}
              height={325}
            />
          ) : (
            <div className="bg-white rounded-2xl border border-[#E2E8E5] p-6 flex-1 min-h-[325px]">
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

      {/* Full-width Visual Priority Radar — No Tables, Animated Action Bars */}
      <section
        className="report-reveal bg-white rounded-2xl border border-[#E2E8E5] p-6"
        style={{ ['--reveal-delay' as string]: '340ms' }}
      >
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#14261E]">
              Radar Prioritas Tindak Lanjut
            </h2>
            <p className="text-xs text-[#64756D]">
              Sinyal cepat tanpa membaca tabel
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('wilayah')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Peta 3D <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Low coverage cities */}
          <div className="rounded-xl bg-[#F8FAF9] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#DC2626]">Cakupan Terendah</span>
              <span className="text-[11px] text-[#64756D]">&lt;25%</span>
            </div>
            {lowCoverageCities.length > 0 ? (
              <div className="space-y-2.5">
                {lowCoverageCities.map((c, idx) => (
                  <div key={c.kota}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold text-[#14261E] truncate pr-2">{c.kota}</span>
                      <span className="font-num font-bold text-[#DC2626]">
                        {fmtPct(c.coveragePct, 1)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#E6ECE9] overflow-hidden">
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
              <p className="text-xs text-[#64756D]">Upload data kota untuk deteksi otomatis.</p>
            )}
          </div>

          {/* High priority dormant outlets */}
          <div className="rounded-xl bg-[#F8FAF9] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#D97706]">Dormant Prioritas</span>
              <button
                type="button"
                onClick={() => onNavigate('outlet')}
                className="text-[11px] font-medium text-[#0F766E] hover:underline cursor-pointer"
              >
                Semua
              </button>
            </div>
            {highDormant.length > 0 ? (
              <div className="space-y-2.5">
                {highDormant.map((d) => (
                  <div key={d.idOutlet} className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#14261E] truncate">{d.namaOutlet}</p>
                      <p className="text-[10px] text-[#64756D]">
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
              <p className="text-xs text-[#64756D]">Upload transaksi untuk daftar dormant.</p>
            )}
          </div>
        </div>

        {anomalyCities.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[#EFF3F1] flex items-center gap-2 text-xs text-[#52655C]">
            <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
            <span>
              Anomali cakupan &gt;100% terdeteksi di{' '}
              <strong className="text-[#14261E]">
                {anomalyCities.map((c) => `${c.kota} (${fmtPct(c.coveragePct, 0)})`).join(', ')}
              </strong>{' '}
              — perlu sinkronisasi Master Outlet Resmi.
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
