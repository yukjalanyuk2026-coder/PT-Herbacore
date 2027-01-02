import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { TrendingUp, TrendingDown, Minus, Eye, EyeOff } from 'lucide-react';
import { DisplayUnit, PduDataset, PduId } from '../types/data';
import { PDU_PROFILES } from '../data/masterData';
import { MONTH_SHORT, fmtCompact, fmtDec, fmtInt, fmtPct, unitSuffix } from '../lib/format';
import { AnimatedNumber } from './Chart3DVisuals';

interface SellingInVsRealisasiChartProps {
  datasets: Record<PduId, PduDataset>;
  unit: DisplayUnit;
  selectedYear?: number | 'all';
  selectedMonth?: number | 'all';
}

interface MonthlyPoint {
  key: string;
  ym: number;
  tahun: number;
  bulanNo: number;
  bulanNama: string;
  label: string;
  fullLabel: string;
  sellingIn: number;
  realisasi: number;
  selisih: number;
  rasioSerapan: number | null;
  siMomPct: number | null;
  realMomPct: number | null;
  hasSellingIn: boolean;
  hasRealisasi: boolean;
  isHighlighted: boolean;
}

const COLOR_SELLING_IN = '#0F766E';
const COLOR_REALISASI = '#D97706';

export default function SellingInVsRealisasiChart({
  datasets,
  unit,
  selectedYear = 'all',
  selectedMonth = 'all',
}: SellingInVsRealisasiChartProps) {
  const [scopePdu, setScopePdu] = useState<PduId | 'all'>('all');
  const [showSellingIn, setShowSellingIn] = useState(true);
  const [showRealisasi, setShowRealisasi] = useState(true);
  const [showValues, setShowValues] = useState(false);
  const [pinnedKey, setPinnedKey] = useState<string | null>(null);

  const suffix = unitSuffix(unit);
  const isKarton = unit === 'karton';

  const formatVal = (v: number) => (isKarton ? fmtDec(v, 1) : fmtInt(v));
  const formatAxis = (v: number) => (isKarton ? fmtDec(v, 0) : fmtCompact(v));

  const { points, totalSellingIn, totalRealisasi, totalSelisih, avgSerapanPct, hasAnySellingIn, hasAnyRealisasi } =
    useMemo(() => {
      const targetPdus =
        scopePdu === 'all' ? PDU_PROFILES.map((p) => p.id) : [scopePdu];

      const bucket = new Map<
        number,
        {
          tahun: number;
          bulanNo: number;
          bulanNama: string;
          sellingIn: number;
          realisasi: number;
          hasSellingIn: boolean;
          hasRealisasi: boolean;
        }
      >();

      const ensureBucket = (tahun: number, bulanNo: number, bulanNama: string) => {
        const ym = tahun * 100 + bulanNo;
        let row = bucket.get(ym);
        if (!row) {
          row = {
            tahun,
            bulanNo,
            bulanNama,
            sellingIn: 0,
            realisasi: 0,
            hasSellingIn: false,
            hasRealisasi: false,
          };
          bucket.set(ym, row);
        }
        return row;
      };

      for (const pduId of targetPdus) {
        const d = datasets[pduId];
        if (!d) continue;

        // 1. Realisasi (Penjualan Keluar) from monthly summary
        for (const m of d.monthly || []) {
          const yr = m.tahun || 2026;
          if (selectedYear !== 'all' && yr !== selectedYear) continue;
          const val = isKarton ? m.realisasiKarton : m.realisasiPcs;
          if (val <= 0 && !d.hasSalesData) continue;
          const row = ensureBucket(yr, m.bulanNo, m.bulan || MONTH_SHORT[m.bulanNo] || `${m.bulanNo}`);
          row.realisasi += val;
          if (val > 0 || d.hasSalesData) row.hasRealisasi = true;
        }

        // 2. Selling-In: prefer granular sellingInMonthly, fallback to monthly.sellingIn*
        if (d.sellingInMonthly && d.sellingInMonthly.length > 0) {
          for (const s of d.sellingInMonthly) {
            const yr = s.tahun || 2026;
            if (selectedYear !== 'all' && yr !== selectedYear) continue;
            const val = isKarton ? s.karton : s.qtyPcs;
            const row = ensureBucket(yr, s.bulanNo, s.bulan || MONTH_SHORT[s.bulanNo] || `${s.bulanNo}`);
            row.sellingIn += val;
            if (val > 0) row.hasSellingIn = true;
          }
        } else {
          for (const m of d.monthly || []) {
            const yr = m.tahun || 2026;
            if (selectedYear !== 'all' && yr !== selectedYear) continue;
            const val = isKarton ? m.sellingInKarton : m.sellingInPcs;
            if (val <= 0) continue;
            const row = ensureBucket(yr, m.bulanNo, m.bulan || MONTH_SHORT[m.bulanNo] || `${m.bulanNo}`);
            row.sellingIn += val;
            row.hasSellingIn = true;
          }
        }
      }

      const sorted = Array.from(bucket.entries()).sort((a, b) => a[0] - b[0]);
      const distinctYears = new Set(sorted.map(([, r]) => r.tahun));
      const showYearSuffix = distinctYears.size > 1;

      const built: MonthlyPoint[] = [];
      let sumSI = 0;
      let sumReal = 0;
      let anySI = false;
      let anyReal = false;

      for (let i = 0; i < sorted.length; i++) {
        const [ym, r] = sorted[i];
        const prev = i > 0 ? sorted[i - 1][1] : null;
        const si = Number(r.sellingIn.toFixed(isKarton ? 2 : 0));
        const real = Number(r.realisasi.toFixed(isKarton ? 2 : 0));
        const selisih = Number((real - si).toFixed(isKarton ? 2 : 0));
        const shortM = MONTH_SHORT[r.bulanNo] || r.bulanNama.slice(0, 3);
        const yrShort = String(r.tahun).slice(-2);

        const siMomPct =
          prev && prev.sellingIn > 0 ? ((si - prev.sellingIn) / prev.sellingIn) * 100 : null;
        const realMomPct =
          prev && prev.realisasi > 0 ? ((real - prev.realisasi) / prev.realisasi) * 100 : null;

        sumSI += si;
        sumReal += real;
        if (si > 0) anySI = true;
        if (real > 0) anyReal = true;

        built.push({
          key: `${r.tahun}-${String(r.bulanNo).padStart(2, '0')}`,
          ym,
          tahun: r.tahun,
          bulanNo: r.bulanNo,
          bulanNama: r.bulanNama,
          label: showYearSuffix ? `${shortM} '${yrShort}` : shortM,
          fullLabel: `${r.bulanNama.charAt(0)}${r.bulanNama.slice(1).toLowerCase()} ${r.tahun}`,
          sellingIn: si,
          realisasi: real,
          selisih,
          rasioSerapan: si > 0 ? (real / si) * 100 : null,
          siMomPct,
          realMomPct,
          hasSellingIn: r.hasSellingIn,
          hasRealisasi: r.hasRealisasi,
          isHighlighted: selectedMonth !== 'all' && r.bulanNo === selectedMonth,
        });
      }

      return {
        points: built,
        totalSellingIn: Number(sumSI.toFixed(isKarton ? 2 : 0)),
        totalRealisasi: Number(sumReal.toFixed(isKarton ? 2 : 0)),
        totalSelisih: Number((sumReal - sumSI).toFixed(isKarton ? 2 : 0)),
        avgSerapanPct: sumSI > 0 ? (sumReal / sumSI) * 100 : null,
        hasAnySellingIn: anySI,
        hasAnyRealisasi: anyReal,
      };
    }, [datasets, scopePdu, selectedYear, selectedMonth, isKarton]);

  const activePoint = useMemo(() => {
    if (pinnedKey) {
      const found = points.find((p) => p.key === pinnedKey);
      if (found) return found;
    }
    if (selectedMonth !== 'all') {
      const found = points.find((p) => p.bulanNo === selectedMonth);
      if (found) return found;
    }
    return points[points.length - 1] ?? null;
  }, [points, pinnedKey, selectedMonth]);

  const highlightedLabel = useMemo(() => {
    if (selectedMonth === 'all') return null;
    return points.find((p) => p.bulanNo === selectedMonth)?.label ?? null;
  }, [points, selectedMonth]);

  const scopeLabel =
    scopePdu === 'all'
      ? 'Gabungan 5 Distributor'
      : PDU_PROFILES.find((p) => p.id === scopePdu)?.nama ?? scopePdu;

  const renderTooltip = ({
    active,
    payload,
  }: {
    active?: boolean;
    payload?: ReadonlyArray<{ payload?: MonthlyPoint }>;
  }) => {
    if (!active || !payload || payload.length === 0) return null;
    const pt = payload[0]?.payload;
    if (!pt) return null;

    return (
      <div className="rounded-xl bg-[#14261E] text-white border border-white/15 shadow-xl px-4 py-3 text-xs min-w-[220px]">
        <div className="flex items-center justify-between gap-3 pb-2 mb-2 border-b border-white/10">
          <span className="font-display font-bold text-white text-sm">{pt.fullLabel}</span>
          <span className="text-[10px] font-medium text-white/60 uppercase tracking-wider">
            {suffix}
          </span>
        </div>

        <div className="space-y-1.5">
          {showSellingIn && (
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-white/80">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: '#5EEAD4' }}
                />
                Selling-In
              </span>
              <div className="text-right font-num">
                <span className="font-bold text-[#5EEAD4]">
                  {formatVal(pt.sellingIn)} {suffix}
                </span>
                {pt.siMomPct !== null && (
                  <span
                    className={`ml-1.5 text-[10px] ${
                      pt.siMomPct >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {pt.siMomPct >= 0 ? '+' : ''}
                    {fmtDec(pt.siMomPct, 0)}%
                  </span>
                )}
              </div>
            </div>
          )}

          {showRealisasi && (
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-white/80">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: '#FCD34D' }}
                />
                Realisasi
              </span>
              <div className="text-right font-num">
                <span className="font-bold text-[#FCD34D]">
                  {formatVal(pt.realisasi)} {suffix}
                </span>
                {pt.realMomPct !== null && (
                  <span
                    className={`ml-1.5 text-[10px] ${
                      pt.realMomPct >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {pt.realMomPct >= 0 ? '+' : ''}
                    {fmtDec(pt.realMomPct, 0)}%
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="mt-2.5 pt-2 border-t border-white/10 space-y-1">
          <div className="flex items-center justify-between gap-4">
            <span className="text-white/70">Selisih (Real − SI)</span>
            <span
              className={`font-num font-semibold ${
                pt.selisih > 0
                  ? 'text-emerald-300'
                  : pt.selisih < 0
                  ? 'text-amber-300'
                  : 'text-white/80'
              }`}
            >
              {pt.selisih > 0 ? '+' : ''}
              {formatVal(pt.selisih)} {suffix}
            </span>
          </div>
          {pt.rasioSerapan !== null && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-white/70">Persentase Terjual</span>
              <span className="font-num font-semibold text-white">
                {fmtPct(pt.rasioSerapan, 1)}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderDot =
    (color: string, stroke: string) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (props: any) => {
      const { cx, cy, payload } = props;
      if (typeof cx !== 'number' || typeof cy !== 'number') return <g />;
      const isSelected =
        (pinnedKey && payload.key === pinnedKey) ||
        (!pinnedKey && payload.isHighlighted);
      return (
        <g key={`${color}-${payload.key}`}>
          {isSelected && (
            <circle cx={cx} cy={cy} r={10} fill={color} fillOpacity={0.18} />
          )}
          <circle
            cx={cx}
            cy={cy}
            r={isSelected ? 5.5 : 4}
            fill={isSelected ? color : stroke}
            stroke={color}
            strokeWidth={isSelected ? 2.5 : 2.2}
          />
        </g>
      );
    };

  const insightMessage = useMemo(() => {
    if (!activePoint) return '';
    if (activePoint.sellingIn <= 0 && activePoint.realisasi > 0) {
      return `Pada ${activePoint.fullLabel}, tercatat realisasi ${formatVal(activePoint.realisasi)} ${suffix} namun belum ada data Selling-In.`;
    }
    if (activePoint.sellingIn > 0 && activePoint.realisasi <= 0) {
      return `Pada ${activePoint.fullLabel}, tercatat pengambilan (Selling-In) ${formatVal(activePoint.sellingIn)} ${suffix} tanpa realisasi penjualan keluar.`;
    }
    if (activePoint.selisih > 0) {
      return `Penjualan keluar melebihi barang masuk sebesar +${formatVal(activePoint.selisih)} ${suffix} — penjualan sangat lancar, stok gudang berkurang.`;
    }
    if (activePoint.selisih < 0) {
      return `Barang masuk lebih besar ${formatVal(Math.abs(activePoint.selisih))} ${suffix} dibanding penjualan keluar — stok cadangan gudang bertambah.`;
    }
    return `Selling-In dan realisasi seimbang pada ${activePoint.fullLabel}.`;
  }, [activePoint, suffix, isKarton]);

  return (
    <section
      className="report-reveal report-card-3d bg-surface rounded-2xl border border-hairline p-5 sm:p-6 space-y-5"
      style={{ ['--reveal-delay' as string]: '70ms' }}
    >
      {/* Header + Scope Filter */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-accent-soft text-accent-text shrink-0">
              <TrendingUp className="w-4 h-4" />
            </span>
            <h2 className="font-display text-lg sm:text-xl font-bold text-ink">
              Tren Selling-In vs Realisasi Antar Bulan ({suffix})
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-ink-muted mt-1">
            Perbandingan barang masuk ke distributor (Selling-In) dan penjualan keluar (Realisasi) · {scopeLabel}
          </p>
        </div>

        {/* Inline PDU Scope Selector */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-surface-soft border border-hairline rounded-xl self-start">
          <button
            type="button"
            onClick={() => {
              setScopePdu('all');
              setPinnedKey(null);
            }}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              scopePdu === 'all'
                ? 'bg-hero text-white shadow-xs'
                : 'text-ink-soft hover:text-ink hover:bg-surface'
            }`}
          >
            Semua (5 PDU)
          </button>
          {PDU_PROFILES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setScopePdu(p.id);
                setPinnedKey(null);
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                scopePdu === p.id
                  ? 'bg-accent text-on-accent shadow-xs'
                  : 'text-ink-soft hover:text-ink hover:bg-surface'
              }`}
            >
              {p.shortName}
            </button>
          ))}
        </div>
      </div>

      {/* 3 Compact Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-surface-soft border border-hairline px-4 py-3">
          <p className="text-[11px] font-medium text-ink-muted inline-flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: COLOR_SELLING_IN }}
            />
            Total Selling-In ({suffix})
          </p>
          <p className="stat-val-3d font-num text-xl font-bold text-accent-text mt-1">
            {hasAnySellingIn ? (
              <AnimatedNumber
                value={totalSellingIn}
                formatter={(v) => (isKarton ? fmtDec(v, 1) : fmtCompact(v))}
              />
            ) : (
              '—'
            )}
          </p>
        </div>

        <div className="rounded-xl bg-surface-soft border border-hairline px-4 py-3">
          <p className="text-[11px] font-medium text-ink-muted inline-flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: COLOR_REALISASI }}
            />
            Total Realisasi ({suffix})
          </p>
          <p className="stat-val-3d font-num text-xl font-bold text-[#B45309] mt-1">
            {hasAnyRealisasi ? (
              <AnimatedNumber
                value={totalRealisasi}
                formatter={(v) => (isKarton ? fmtDec(v, 1) : fmtCompact(v))}
              />
            ) : (
              '—'
            )}
          </p>
        </div>

        <div className="rounded-xl bg-surface-soft border border-hairline px-4 py-3">
          <p className="text-[11px] font-medium text-ink-muted">
            Selisih (Realisasi − Selling-In)
          </p>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <p
              className={`stat-val-3d font-num text-xl font-bold inline-flex items-center gap-1 ${
                totalSelisih > 0
                  ? 'text-accent-text'
                  : totalSelisih < 0
                  ? 'text-[#B45309]'
                  : 'text-ink'
              }`}
            >
              {totalSelisih > 0 ? (
                <TrendingUp className="w-4 h-4 shrink-0" />
              ) : totalSelisih < 0 ? (
                <TrendingDown className="w-4 h-4 shrink-0" />
              ) : (
                <Minus className="w-4 h-4 shrink-0" />
              )}
              {hasAnySellingIn || hasAnyRealisasi
                ? `${totalSelisih > 0 ? '+' : ''}${isKarton ? fmtDec(totalSelisih, 1) : fmtCompact(totalSelisih)}`
                : '—'}
            </p>
            {avgSerapanPct !== null && (
              <span className="font-num text-xs font-semibold text-ink-soft shrink-0">
                Terjual {fmtPct(avgSerapanPct, 1)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Interactive Series Legend & Label Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSellingIn((v) => !v)}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
              showSellingIn
                ? 'bg-accent-soft/70 border-accent-border text-ink'
                : 'bg-surface border-hairline text-ink-muted line-through opacity-70'
            }`}
          >
            <span
              className="w-3 h-0.5 rounded-full"
              style={{ backgroundColor: COLOR_SELLING_IN }}
            />
            Selling-In
            {showSellingIn ? (
              <Eye className="w-3.5 h-3.5 text-accent-text" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowRealisasi((v) => !v)}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
              showRealisasi
                ? 'bg-[#FEF3C7]/60 border-[#FCD34D] text-ink'
                : 'bg-surface border-hairline text-ink-muted line-through opacity-70'
            }`}
          >
            <span
              className="w-3 h-0.5 rounded-full"
              style={{ backgroundColor: COLOR_REALISASI }}
            />
            Realisasi
            {showRealisasi ? (
              <Eye className="w-3.5 h-3.5 text-[#D97706]" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowValues((v) => !v)}
          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer ${
            showValues
              ? 'bg-hero text-white border-hero'
              : 'bg-surface border-hairline text-ink-soft hover:text-ink hover:bg-surface-soft'
          }`}
        >
          {showValues ? 'Sembunyikan Angka' : 'Tampilkan Angka'}
        </button>
      </div>

      {/* Line Chart Area */}
      {points.length === 0 ? (
        <div className="h-[260px] flex flex-col items-center justify-center rounded-xl border border-dashed border-hairline bg-surface-soft text-center px-4">
          <p className="text-sm font-semibold text-ink">
            Belum ada data bulanan untuk {scopeLabel}
          </p>
          <p className="text-xs text-ink-muted mt-1">
            Unggah laporan Excel penjualan atau Selling-In untuk menampilkan grafik garis perbandingan.
          </p>
        </div>
      ) : (
        <div data-chart-stage="true" className="h-[300px] sm:h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={points}
              margin={{ top: showValues ? 22 : 12, right: 20, left: 4, bottom: 8 }}
              onClick={(state) => {
                if (state && typeof state.activeLabel === 'string') {
                  const hit = points.find((p) => p.label === state.activeLabel);
                  if (hit) setPinnedKey((prev) => (prev === hit.key ? null : hit.key));
                }
              }}
            >
              <CartesianGrid
                strokeDasharray="3 4"
                vertical={false}
                stroke="#E2E8E5"
              />
              <XAxis
                dataKey="label"
                axisLine={{ stroke: '#E2E8E5' }}
                tickLine={false}
                tick={{ fill: '#52655C', fontSize: 12, fontWeight: 600 }}
                dy={8}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tickFormatter={formatAxis}
                tick={{ fill: '#64756D', fontSize: 11 }}
                width={52}
              />
              <Tooltip
                content={renderTooltip}
                cursor={{
                  stroke: '#94A3B8',
                  strokeWidth: 1,
                  strokeDasharray: '4 4',
                }}
              />
              {highlightedLabel && (
                <ReferenceLine
                  x={highlightedLabel}
                  stroke="#0F766E"
                  strokeOpacity={0.35}
                  strokeWidth={2}
                  strokeDasharray="4 4"
                />
              )}
              {showSellingIn && (
                <Line
                  type="monotone"
                  dataKey="sellingIn"
                  name="Selling-In"
                  stroke={COLOR_SELLING_IN}
                  strokeWidth={3}
                  dot={renderDot(COLOR_SELLING_IN, '#FFFFFF')}
                  activeDot={{
                    r: 6.5,
                    fill: COLOR_SELLING_IN,
                    stroke: '#FFFFFF',
                    strokeWidth: 2.5,
                  }}
                  isAnimationActive
                  animationDuration={640}
                  animationEasing="ease-out"
                  label={
                    showValues
                      ? {
                          position: 'top',
                          fill: COLOR_SELLING_IN,
                          fontSize: 10,
                          fontWeight: 700,
                          formatter: (v: unknown) => {
                            const num = Number(v);
                            return num > 0 ? formatAxis(num) : '';
                          },
                          offset: 8,
                        }
                      : false
                  }
                />
              )}
              {showRealisasi && (
                <Line
                  type="monotone"
                  dataKey="realisasi"
                  name="Realisasi"
                  stroke={COLOR_REALISASI}
                  strokeWidth={3}
                  dot={renderDot(COLOR_REALISASI, '#FFFFFF')}
                  activeDot={{
                    r: 6.5,
                    fill: COLOR_REALISASI,
                    stroke: '#FFFFFF',
                    strokeWidth: 2.5,
                  }}
                  isAnimationActive
                  animationDuration={640}
                  animationEasing="ease-out"
                  label={
                    showValues
                      ? {
                          position: 'bottom',
                          fill: '#B45309',
                          fontSize: 10,
                          fontWeight: 700,
                          formatter: (v: unknown) => {
                            const num = Number(v);
                            return num > 0 ? formatAxis(num) : '';
                          },
                          offset: 8,
                        }
                      : false
                  }
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Selected / Latest Month Insight Strip */}
      {activePoint && points.length > 0 && (
        <div
          key={`${scopePdu}-${activePoint.key}`}
          className="period-strip-enter rounded-xl bg-surface-soft border border-hairline px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors duration-300"
        >
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-display font-bold text-ink">
                Sorotan {activePoint.fullLabel}
              </span>
              <span className="text-ink-muted">·</span>
              <span className="font-num font-semibold text-accent-text">
                SI {formatVal(activePoint.sellingIn)} {suffix}
              </span>
              <span className="text-ink-muted">vs</span>
              <span className="font-num font-semibold text-[#B45309]">
                Realisasi {formatVal(activePoint.realisasi)} {suffix}
              </span>
              {activePoint.rasioSerapan !== null && (
                <>
                  <span className="text-ink-muted">·</span>
                  <span className="font-num text-ink-soft font-medium">
                    Terjual {fmtPct(activePoint.rasioSerapan, 1)}
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-ink-muted">{insightMessage}</p>
          </div>
          {pinnedKey && (
            <button
              type="button"
              onClick={() => setPinnedKey(null)}
              className="text-[11px] font-semibold text-accent-text hover:underline cursor-pointer shrink-0 self-start sm:self-center"
            >
              Reset sorotan
            </button>
          )}
        </div>
      )}
    </section>
  );
}
