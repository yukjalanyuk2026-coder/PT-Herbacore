import { useEffect, useMemo, useState } from 'react';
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
import { TrendingUp, TrendingDown, Upload } from 'lucide-react';
import { DisplayUnit, PduDataset, PduId } from '../types/data';
import { MONTH_NAMES_ID } from '../lib/analytics';
import { fmtCompact, fmtDec, fmtInt, fmtPct, unitSuffix } from '../lib/format';
import { PDU_PROFILES } from '../data/masterData';

interface MultiYearTrendChartProps {
  datasets: Record<PduId, PduDataset>;
  selectedPdu: PduId | 'all';
  selectedMonth: number | 'all';
  unit: DisplayUnit;
  onOpenUpload: (pduId?: PduId) => void;
}

type YoyMetric = 'realisasi' | 'sellingIn' | 'outletOrder';

const YEAR_PALETTE = [
  '#0F766E', // newest year (brand emerald)
  '#D97706', // previous year (warm amber)
  '#0284C7', // 2 years back (ocean blue)
  '#7C3AED', // 3 years back (indigo violet)
  '#64748B', // older (slate)
];

export default function MultiYearTrendChart({
  datasets,
  selectedPdu,
  selectedMonth,
  unit,
  onOpenUpload,
}: MultiYearTrendChartProps) {
  const [metric, setMetric] = useState<YoyMetric>('realisasi');
  const [hiddenYears, setHiddenYears] = useState<number[]>([]);
  const suffix = unitSuffix(unit);

  // Aggregate monthly metrics across ALL years for the active PDU scope
  const { years, chartData, yearTotals, hasSalesData } = useMemo(() => {
    const scopeDatasets =
      selectedPdu === 'all'
        ? PDU_PROFILES.map((p) => datasets[p.id])
        : [datasets[selectedPdu]];

    const yearSet = new Set<number>();
    const bucket = new Map<string, number>(); // key: `${yr}:${bulanNo}`
    let anySales = false;

    for (const d of scopeDatasets) {
      for (const m of d.monthly) {
        const yr = m.tahun || 2026;
        yearSet.add(yr);
        const key = `${yr}:${m.bulanNo}`;
        let val = 0;
        if (metric === 'realisasi') {
          val = unit === 'karton' ? m.realisasiKarton : m.realisasiPcs;
        } else if (metric === 'sellingIn') {
          val = unit === 'karton' ? m.sellingInKarton : m.sellingInPcs;
        } else {
          val = m.outletOrder;
        }
        if (val > 0) anySales = true;
        bucket.set(key, (bucket.get(key) || 0) + val);
      }
      // Also include standalone sellingInMonthly when metric === 'sellingIn'
      if (metric === 'sellingIn' && d.monthly.length === 0) {
        for (const s of d.sellingInMonthly) {
          const yr = s.tahun || 2026;
          yearSet.add(yr);
          const key = `${yr}:${s.bulanNo}`;
          const val = unit === 'karton' ? s.karton : s.qtyPcs;
          if (val > 0) anySales = true;
          bucket.set(key, (bucket.get(key) || 0) + val);
        }
      }
    }

    const sortedYears = Array.from(yearSet).sort((a, b) => a - b);

    const rows = MONTH_NAMES_ID.map((mInfo) => {
      const row: Record<string, string | number | null> = {
        bulanNo: mInfo.no,
        bulan: mInfo.short,
        bulanFull: mInfo.name,
      };
      for (const yr of sortedYears) {
        const raw = bucket.get(`${yr}:${mInfo.no}`);
        if (raw === undefined || raw === 0) {
          row[`y_${yr}`] = null;
        } else {
          row[`y_${yr}`] =
            metric === 'outletOrder'
              ? Math.round(raw)
              : Number(raw.toFixed(unit === 'karton' ? 2 : 0));
        }
      }
      return row;
    });

    const totals: Record<number, { total: number; monthsCount: number }> = {};
    for (const yr of sortedYears) {
      let total = 0;
      let count = 0;
      for (const mInfo of MONTH_NAMES_ID) {
        const v = bucket.get(`${yr}:${mInfo.no}`) || 0;
        if (v > 0) {
          total += v;
          count += 1;
        }
      }
      totals[yr] = { total, monthsCount: count };
    }

    return {
      years: sortedYears,
      chartData: rows,
      yearTotals: totals,
      hasSalesData: anySales,
    };
  }, [datasets, selectedPdu, metric, unit]);

  // Reset hiddenYears if available years change dramatically
  useEffect(() => {
    setHiddenYears((prev) => prev.filter((y) => years.includes(y)));
  }, [years]);

  const visibleYears = useMemo(
    () => years.filter((y) => !hiddenYears.includes(y)),
    [years, hiddenYears]
  );

  // Assign colors newest -> oldest so latest year is always prominent emerald
  const yearColorMap = useMemo(() => {
    const desc = [...years].sort((a, b) => b - a);
    const map: Record<number, string> = {};
    desc.forEach((yr, idx) => {
      map[yr] = YEAR_PALETTE[idx % YEAR_PALETTE.length];
    });
    return map;
  }, [years]);

  const toggleYear = (yr: number) => {
    setHiddenYears((prev) => {
      if (prev.includes(yr)) return prev.filter((y) => y !== yr);
      // Keep at least 1 year visible
      if (visibleYears.length <= 1) return prev;
      return [...prev, yr];
    });
  };

  // Compute YoY overlap comparison & peak across visible years
  const summary = useMemo(() => {
    const latestYear = years.length > 0 ? years[years.length - 1] : null;
    const prevYear = years.length >= 2 ? years[years.length - 2] : null;

    let yoyPct: number | null = null;
    let overlapCount = 0;
    if (latestYear !== null && prevYear !== null) {
      let curOverlap = 0;
      let prevOverlap = 0;
      for (const row of chartData) {
        const curV = row[`y_${latestYear}`];
        const prevV = row[`y_${prevYear}`];
        if (typeof curV === 'number' && typeof prevV === 'number' && prevV > 0) {
          curOverlap += curV;
          prevOverlap += prevV;
          overlapCount += 1;
        }
      }
      if (prevOverlap > 0 && overlapCount > 0) {
        yoyPct = ((curOverlap - prevOverlap) / prevOverlap) * 100;
      }
    }

    let peak: { bulan: string; year: number; value: number } | null = null;
    for (const yr of visibleYears) {
      for (const row of chartData) {
        const v = row[`y_${yr}`];
        if (typeof v === 'number' && (!peak || v > peak.value)) {
          peak = { bulan: String(row.bulanFull), year: yr, value: v };
        }
      }
    }

    const latestTotal = latestYear !== null ? yearTotals[latestYear] : null;
    return { latestYear, prevYear, yoyPct, overlapCount, peak, latestTotal };
  }, [years, visibleYears, chartData, yearTotals]);

  const activeUnitLabel = metric === 'outletOrder' ? 'outlet' : suffix;
  const formatVal = (val: number) => {
    if (metric === 'outletOrder') return `${fmtInt(val)} outlet`;
    return `${unit === 'karton' ? fmtDec(val, 1) : fmtInt(val)} ${suffix}`;
  };

  const selectedMonthShort =
    selectedMonth !== 'all'
      ? MONTH_NAMES_ID.find((m) => m.no === selectedMonth)?.short
      : undefined;

  return (
    <section
      aria-label="Grafik garis perbandingan tren penjualan lintas tahun"
      className="report-reveal bg-surface rounded-2xl border border-hairline p-6"
      style={{ ['--reveal-delay' as string]: '210ms' }}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-ink">
            Perbandingan Tren Bulanan Lintas Tahun
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            {years.length > 1
              ? `Perbandingan langsung ${years.join(' vs ')} pada sumbu bulan Jan–Des (${activeUnitLabel})`
              : `Data tahun ${years[0] ?? 2026} tersedia (${activeUnitLabel}) · Tambah tahun lain untuk garis perbandingan antar tahun`}
          </p>
        </div>

        {/* Metric Switcher */}
        <div className="flex items-center gap-1 p-1 bg-canvas rounded-xl shrink-0">
          {(
            [
              { id: 'realisasi', label: 'Realisasi' },
              { id: 'sellingIn', label: 'Selling-In' },
              { id: 'outletOrder', label: 'Outlet Order' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMetric(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                metric === item.id
                  ? 'bg-hero text-white'
                  : 'text-ink-soft hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Compact YoY Summary Strip */}
      {hasSalesData && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5 pb-5 border-b border-divider">
          <div className="rounded-xl bg-surface-soft px-4 py-3">
            <p className="text-[11px] text-ink-muted">
              {metric === 'outletOrder'
                ? `Rata-rata / Bulan (${summary.latestYear})`
                : `Total ${summary.latestYear}`}
            </p>
            <p className="font-num text-lg font-bold text-ink mt-0.5">
              {summary.latestTotal && summary.latestTotal.monthsCount > 0
                ? metric === 'outletOrder'
                  ? fmtInt(Math.round(summary.latestTotal.total / summary.latestTotal.monthsCount))
                  : unit === 'karton'
                  ? fmtDec(summary.latestTotal.total, 1)
                  : fmtCompact(summary.latestTotal.total)
                : '—'}
              <span className="ml-1 text-xs font-medium text-ink-muted">{activeUnitLabel}</span>
            </p>
          </div>

          <div className="rounded-xl bg-surface-soft px-4 py-3">
            <p className="text-[11px] text-ink-muted">
              {summary.prevYear
                ? `Perbandingan Tahun (${summary.prevYear} → ${summary.latestYear})`
                : 'Status Lintas Tahun'}
            </p>
            <p className="font-num text-lg font-bold mt-0.5 flex items-center gap-1.5">
              {summary.yoyPct !== null ? (
                <>
                  {summary.yoyPct >= 0 ? (
                    <TrendingUp className="w-4 h-4 text-accent-text shrink-0" />
                  ) : (
                    <TrendingDown className="w-4 h-4 text-[#DC2626] shrink-0" />
                  )}
                  <span
                    className={
                      summary.yoyPct >= 0
                        ? 'text-accent-text'
                        : 'text-[#B91C1C] dark:text-[#F87171]'
                    }
                  >
                    {summary.yoyPct >= 0 ? '+' : ''}
                    {fmtPct(summary.yoyPct, 1)}
                  </span>
                  <span className="text-[11px] font-medium text-ink-muted">
                    ({summary.overlapCount} bln sama)
                  </span>
                </>
              ) : (
                <span className="text-sm font-semibold text-ink-soft">
                  Baru {years.length} tahun aktif
                </span>
              )}
            </p>
          </div>

          <div className="rounded-xl bg-surface-soft px-4 py-3">
            <p className="text-[11px] text-accent-text font-medium">Puncak Tertinggi</p>
            <p className="font-num text-lg font-bold text-accent-text mt-0.5">
              {summary.peak ? (
                <>
                  {summary.peak.bulan.slice(0, 3)} {summary.peak.year}{' '}
                  <span className="text-xs font-semibold text-ink-soft">
                    ({metric === 'outletOrder'
                      ? fmtInt(summary.peak.value)
                      : unit === 'karton'
                      ? fmtDec(summary.peak.value, 1)
                      : fmtCompact(summary.peak.value)}{' '}
                    {activeUnitLabel})
                  </span>
                </>
              ) : (
                '—'
              )}
            </p>
          </div>
        </div>
      )}

      {/* Interactive Year Legend Toggles */}
      {hasSalesData && years.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-ink-muted mr-1">Garis Tahun:</span>
            {years.map((yr) => {
              const active = !hiddenYears.includes(yr);
              const color = yearColorMap[yr];
              const isLatest = yr === years[years.length - 1];
              return (
                <button
                  key={yr}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleYear(yr)}
                  className={`inline-flex items-center gap-2 px-3 py-1 rounded-lg border text-xs font-num font-bold transition-all cursor-pointer ${
                    active
                      ? 'bg-surface border-hairline text-ink shadow-2xs'
                      : 'bg-canvas border-dashed border-hairline text-ink-muted opacity-60 hover:opacity-100'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="w-3.5 h-[3px] rounded-full"
                    style={{
                      backgroundColor: active ? color : '#94A3B8',
                      opacity: active ? 1 : 0.5,
                    }}
                  />
                  <span>{yr}</span>
                  {isLatest && years.length > 1 && (
                    <span className="text-[10px] font-sans font-semibold text-accent-text">
                      Terbaru
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {years.length === 1 && (
            <button
              type="button"
              onClick={() => onOpenUpload(selectedPdu === 'all' ? undefined : selectedPdu)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-text hover:underline cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Excel tahun pembanding
            </button>
          )}
        </div>
      )}

      {/* Chart Area */}
      {!hasSalesData ? (
        <div className="min-h-[240px] flex flex-col items-center justify-center text-center border border-dashed border-hairline rounded-xl p-6">
          <p className="text-sm font-semibold text-ink">
            Belum ada data penjualan untuk perbandingan lintas tahun
          </p>
          <p className="text-xs text-ink-muted mt-1">
            Upload laporan Excel transaksi distributor untuk menampilkan grafik garis bulanan.
          </p>
          <button
            type="button"
            onClick={() => onOpenUpload(selectedPdu === 'all' ? undefined : selectedPdu)}
            className="mt-4 px-4 py-2 rounded-lg bg-accent text-on-accent text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            Upload Excel Sekarang
          </button>
        </div>
      ) : (
        <div data-chart-stage="true" className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 12, right: 16, left: -6, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.55} vertical={false} />
              <XAxis
                dataKey="bulan"
                tick={{ fontSize: 12, fill: '#64756D', fontWeight: 500 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64756D' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => fmtCompact(v)}
              />
              {selectedMonthShort && (
                <ReferenceLine
                  x={selectedMonthShort}
                  stroke="#D97706"
                  strokeDasharray="4 4"
                  strokeOpacity={0.7}
                  label={{
                    value: 'Aktif',
                    position: 'insideTopRight',
                    fill: '#D97706',
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
              )}
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const row = payload[0].payload as Record<string, string | number | null>;
                  const present = [...visibleYears]
                    .sort((a, b) => b - a)
                    .map((yr) => ({
                      yr,
                      val: row[`y_${yr}`] as number | null,
                      color: yearColorMap[yr],
                    }))
                    .filter((item) => typeof item.val === 'number');

                  const newest = present[0];
                  const prev = present[1];
                  const momYoY =
                    newest && prev && prev.val && prev.val > 0 && newest.val !== null
                      ? ((newest.val - prev.val) / prev.val) * 100
                      : null;

                  return (
                    <div className="rounded-xl bg-[#14261E] text-white px-3.5 py-2.5 text-xs shadow-xl border border-white/10 space-y-1.5 min-w-[190px]">
                      <p className="font-semibold text-emerald-200/80 border-b border-white/10 pb-1">
                        {String(row.bulanFull)}
                      </p>
                      {present.length === 0 ? (
                        <p className="text-emerald-100/60">Belum ada transaksi</p>
                      ) : (
                        present.map((item) => (
                          <div
                            key={item.yr}
                            className="flex items-center justify-between gap-4 font-num"
                          >
                            <span className="inline-flex items-center gap-1.5 text-emerald-50">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: item.color }}
                              />
                              {item.yr}
                            </span>
                            <span className="font-bold text-white">
                              {formatVal(item.val as number)}
                            </span>
                          </div>
                        ))
                      )}
                      {momYoY !== null && newest && prev && (
                        <div className="pt-1 border-t border-white/10 flex items-center justify-between gap-3 font-num text-[11px]">
                          <span className="text-emerald-100/70">
                            Beda Tahun ({prev.yr}→{newest.yr})
                          </span>
                          <span
                            className={`font-bold ${
                              momYoY >= 0 ? 'text-emerald-300' : 'text-amber-300'
                            }`}
                          >
                            {momYoY >= 0 ? '+' : ''}
                            {fmtPct(momYoY, 1)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                }}
              />
              {visibleYears.map((yr) => {
                const isLatest = yr === years[years.length - 1];
                const color = yearColorMap[yr];
                return (
                  <Line
                    key={yr}
                    type="monotone"
                    dataKey={`y_${yr}`}
                    name={String(yr)}
                    stroke={color}
                    strokeWidth={isLatest ? 3 : 2.2}
                    strokeDasharray={isLatest || years.length === 1 ? undefined : '6 4'}
                    connectNulls
                    dot={{
                      r: isLatest ? 4.5 : 3.5,
                      fill: color,
                      stroke: '#FFFFFF',
                      strokeWidth: 2,
                    }}
                    activeDot={{
                      r: isLatest ? 6.5 : 5.5,
                      fill: color,
                      stroke: '#FFFFFF',
                      strokeWidth: 2,
                    }}
                    animationDuration={750}
                  />
                );
              })}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {hasSalesData && years.length === 1 && (
        <p className="mt-3 pt-3 border-t border-divider text-[11.5px] text-ink-muted">
          Saat ini baru ada data tahun <strong className="text-ink font-num">{years[0]}</strong>. Begitu file Excel tahun lain (misalnya {years[0] - 1} atau {years[0] + 1}) di-upload lewat <strong className="text-ink">Upload Excel</strong>, garis perbandingan antar tahun akan muncul otomatis di grafik ini.
        </p>
      )}
    </section>
  );
}
