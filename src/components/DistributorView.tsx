import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Upload, CheckCircle2, Clock, Box, BarChart3, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { DisplayUnit, PduDataset, PduId } from '../types/data';
import { PDU_PROFILES, PRODUCT_MAP } from '../data/masterData';
import { fmtCompact, fmtDec, fmtInt, fmtPct, unitSuffix } from '../lib/format';
import { AnimatedNumber } from './Chart3DVisuals';
import InteractiveColumn3D, { Column3DDatum, Column3DSeries } from './InteractiveColumn3D';
import TargetAchievementPanel from './TargetAchievementPanel';

type CompareMode = 'volume' | 'stock-mom' | 'sku-stack' | 'outlet';

const COMPARE_MODES: { id: CompareMode; label: string }[] = [
  { id: 'volume', label: 'Realisasi vs Stok' },
  { id: 'stock-mom', label: 'Stok Bln Lalu vs Kini' },
  { id: 'sku-stack', label: 'Komposisi SKU' },
  { id: 'outlet', label: 'Outlet & Cakupan' },
];

interface DistributorViewProps {
  datasets: Record<PduId, PduDataset>;
  unit: DisplayUnit;
  selectedYear?: number | 'all';
  selectedMonth?: number | 'all';
  onSelectPdu: (id: PduId) => void;
  onOpenUpload: (pduId: PduId) => void;
}

export default function DistributorView({
  datasets,
  unit,
  selectedYear = 'all',
  selectedMonth = 'all',
  onSelectPdu,
  onOpenUpload,
}: DistributorViewProps) {
  const [chartView, setChartView] = useState<'3d' | '2d'>('3d');
  const [compareMode, setCompareMode] = useState<CompareMode>('volume');
  const suffix = unitSuffix(unit);

  const pduSnapshots = useMemo(() => {
    return PDU_PROFILES.map((p) => {
      const d = datasets[p.id];
      const filteredStock = d.stock.filter((s) =>
        selectedYear === 'all' ? true : (s.tahun || 2026) === selectedYear
      );
      const yms = Array.from(
        new Set(filteredStock.map((s) => (s.tahun || 2026) * 100 + s.bulanNo))
      ).sort((a, b) => a - b);

      const latestYm =
        selectedMonth !== 'all'
          ? yms.filter((ym) => ym % 100 === selectedMonth).pop() ?? null
          : yms[yms.length - 1] ?? null;
      const prevYm =
        latestYm !== null ? yms.filter((ym) => ym < latestYm).pop() ?? null : null;

      const latestStock =
        latestYm !== null
          ? filteredStock.filter((s) => (s.tahun || 2026) * 100 + s.bulanNo === latestYm)
          : [];
      const prevStock =
        prevYm !== null
          ? filteredStock.filter((s) => (s.tahun || 2026) * 100 + s.bulanNo === prevYm)
          : [];

      const filteredMonthly = d.monthly.filter(
        (m) =>
          (selectedYear === 'all' ? true : (m.tahun || 2026) === selectedYear) &&
          (selectedMonth === 'all' ? true : m.bulanNo === selectedMonth)
      );

      const totalSalesPcs = filteredMonthly.reduce((a, b) => a + b.realisasiPcs, 0);
      const totalSalesKtn = filteredMonthly.reduce((a, b) => a + b.realisasiKarton, 0);
      const totalLatestPcs = latestStock.reduce((a, b) => a + b.qtyPcs, 0);
      const totalLatestKtn = latestStock.reduce((a, b) => a + b.karton, 0);
      const totalPrevPcs = prevStock.reduce((a, b) => a + b.qtyPcs, 0);
      const totalPrevKtn = prevStock.reduce((a, b) => a + b.karton, 0);
      const stockDeltaPct =
        totalPrevPcs > 0 ? ((totalLatestPcs - totalPrevPcs) / totalPrevPcs) * 100 : null;

      const byCat = {
        kapsida: 0,
        nitasan: 0,
        ambesir: 0,
        lainnya: 0,
      };
      for (const s of latestStock) {
        const val = unit === 'karton' ? s.karton : s.qtyPcs;
        if (s.kodeProduk === 'K05BT' || s.kodeProduk === 'K09BL' || s.kodeProduk === 'K09BT60') {
          byCat.kapsida += val;
        } else if (s.kodeProduk === 'H01BS' || s.kodeProduk === 'H14BT50') {
          byCat.nitasan += val;
        } else if (s.kodeProduk === 'K08BT12' || s.kodeProduk === 'K08BT24') {
          byCat.ambesir += val;
        } else {
          byCat.lainnya += val;
        }
      }

      const covPct =
        d.outletResmi > 0 ? (d.totalOutletTransaksi / d.outletResmi) * 100 : null;

      return {
        profile: p,
        dataset: d,
        latestStock,
        totalSalesPcs,
        totalSalesKtn,
        totalLatestPcs,
        totalLatestKtn,
        totalPrevPcs,
        totalPrevKtn,
        stockDeltaPct,
        salesVal: Number((unit === 'karton' ? totalSalesKtn : totalSalesPcs).toFixed(2)),
        stockVal: Number((unit === 'karton' ? totalLatestKtn : totalLatestPcs).toFixed(2)),
        prevStockVal: Number((unit === 'karton' ? totalPrevKtn : totalPrevPcs).toFixed(2)),
        byCat: {
          kapsida: Number(byCat.kapsida.toFixed(2)),
          nitasan: Number(byCat.nitasan.toFixed(2)),
          ambesir: Number(byCat.ambesir.toFixed(2)),
          lainnya: Number(byCat.lainnya.toFixed(2)),
        },
        covPct,
      };
    });
  }, [datasets, unit, selectedYear, selectedMonth]);

  const topStockPdu = useMemo(
    () => [...pduSnapshots].sort((a, b) => b.stockVal - a.stockVal)[0] ?? null,
    [pduSnapshots]
  );
  const sharpestChangePdu = useMemo(() => {
    const withDelta = pduSnapshots.filter((s) => s.stockDeltaPct !== null);
    if (withDelta.length === 0) return null;
    return withDelta.sort((a, b) => Math.abs(b.stockDeltaPct ?? 0) - Math.abs(a.stockDeltaPct ?? 0))[0];
  }, [pduSnapshots]);

  const totalLatestAll = pduSnapshots.reduce((sum, s) => sum + s.stockVal, 0);
  const completeCount = pduSnapshots.filter((s) => s.dataset.hasSalesData).length;

  const chartConfig = useMemo((): {
    title: string;
    subtitle: string;
    unitLabel: string;
    isDecimal: boolean;
    mode: 'grouped' | 'stacked';
    series: Column3DSeries[];
    threeData: Column3DDatum[];
    twoData: Record<string, string | number>[];
  } => {
    if (compareMode === 'stock-mom') {
      return {
        title: `Perbandingan Stok 5 PDU: Bulan Sebelumnya vs Terkini (${suffix})`,
        subtitle: 'Klik batang 3D distributor untuk melihat persen perubahan & rekomendasi pantau PO',
        unitLabel: suffix,
        isDecimal: unit === 'karton',
        mode: 'grouped',
        series: [
          { key: 'prevStock', label: 'Bulan Sebelumnya', color: '#94A3B8' },
          { key: 'currStock', label: 'Stok Terkini', color: '#0F766E' },
        ],
        threeData: pduSnapshots.map((s) => {
          const isDrop = s.stockDeltaPct !== null && s.stockDeltaPct < -25;
          return {
            label: s.profile.shortName,
            fullLabel: s.profile.nama,
            values: { prevStock: s.prevStockVal, currStock: s.stockVal },
            meta:
              s.stockDeltaPct !== null
                ? [
                    {
                      label: 'Perubahan',
                      value: `${s.stockDeltaPct >= 0 ? '+' : ''}${fmtPct(s.stockDeltaPct, 1)}`,
                      tone: isDrop ? 'rose' : s.stockDeltaPct >= 0 ? 'teal' : 'amber',
                    },
                  ]
                : undefined,
            insight:
              s.stockDeltaPct === null
                ? `${s.profile.nama} memiliki stok ${fmtDec(s.stockVal, unit === 'karton' ? 2 : 0)} ${suffix}.`
                : isDrop
                ? `Stok ${s.profile.nama} turun tajam ${fmtPct(Math.abs(s.stockDeltaPct), 1)} — prioritaskan pengisian ulang (PO).`
                : s.stockDeltaPct >= 0
                ? `Stok ${s.profile.nama} naik ${fmtPct(s.stockDeltaPct, 1)} dibanding periode sebelumnya.`
                : `Stok ${s.profile.nama} terserap ${fmtPct(Math.abs(s.stockDeltaPct), 1)} dan masih terkendali.`,
          };
        }),
        twoData: pduSnapshots.map((s) => ({
          name: s.profile.shortName,
          prevStock: s.prevStockVal,
          currStock: s.stockVal,
        })),
      };
    }

    if (compareMode === 'sku-stack') {
      return {
        title: `Komposisi Stok per Seri Herbal di 5 PDU (${suffix})`,
        subtitle: 'Klik menara batang 3D untuk membandingkan kedalaman produk tiap distributor',
        unitLabel: suffix,
        isDecimal: unit === 'karton',
        mode: 'stacked',
        series: [
          { key: 'kapsida', label: 'Kapsida', color: '#0F766E' },
          { key: 'nitasan', label: 'Nitasan', color: '#D97706' },
          { key: 'ambesir', label: 'Ambesir', color: '#7C3AED' },
          { key: 'lainnya', label: 'Salep & Velpo', color: '#0284C7' },
        ],
        threeData: pduSnapshots.map((s) => {
          const share = totalLatestAll > 0 ? (s.stockVal / totalLatestAll) * 100 : 0;
          return {
            label: s.profile.shortName,
            fullLabel: s.profile.nama,
            values: {
              kapsida: s.byCat.kapsida,
              nitasan: s.byCat.nitasan,
              ambesir: s.byCat.ambesir,
              lainnya: s.byCat.lainnya,
            },
            meta: [{ label: 'Porsi Stok 5 PDU', value: fmtPct(share, 1), tone: 'teal' }],
            insight: `${s.profile.nama} memegang ${fmtPct(share, 1)} dari total stok 5 PDU dengan ${s.latestStock.length} SKU aktif di gudang.`,
          };
        }),
        twoData: pduSnapshots.map((s) => ({
          name: s.profile.shortName,
          kapsida: s.byCat.kapsida,
          nitasan: s.byCat.nitasan,
          ambesir: s.byCat.ambesir,
          lainnya: s.byCat.lainnya,
        })),
      };
    }

    if (compareMode === 'outlet') {
      return {
        title: 'Perbandingan Cakupan & Keaktifan Outlet 5 PDU',
        subtitle: 'Klik batang 3D distributor untuk melihat jumlah outlet resmi, pernah order, dan aktif (OA)',
        unitLabel: 'outlet',
        isDecimal: false,
        mode: 'grouped',
        series: [
          { key: 'resmi', label: 'Outlet Resmi', color: '#94A3B8' },
          { key: 'transaksi', label: 'Pernah Order', color: '#1D4ED8' },
          { key: 'aktif', label: 'Aktif (OA)', color: '#16A34A' },
        ],
        threeData: pduSnapshots.map((s) => ({
          label: s.profile.shortName,
          fullLabel: s.profile.nama,
          values: {
            resmi: s.dataset.outletResmi,
            transaksi: s.dataset.totalOutletTransaksi,
            aktif: s.dataset.outletAktif,
          },
          meta:
            s.covPct !== null
              ? [{ label: 'Cakupan', value: fmtPct(s.covPct, 1), tone: 'teal' }]
              : [{ label: 'Status', value: 'Belum Ada Transaksi', tone: 'amber' }],
          insight:
            s.dataset.totalOutletTransaksi > 0
              ? `${s.profile.nama} menjangkau ${fmtInt(s.dataset.totalOutletTransaksi)} dari ${fmtInt(s.dataset.outletResmi)} outlet resmi (${fmtInt(s.dataset.outletAktif)} aktif).`
              : `${s.profile.nama} belum mengunggah laporan transaksi outlet — unggah Excel untuk melengkapi peta cakupan.`,
        })),
        twoData: pduSnapshots.map((s) => ({
          name: s.profile.shortName,
          resmi: s.dataset.outletResmi,
          transaksi: s.dataset.totalOutletTransaksi,
          aktif: s.dataset.outletAktif,
        })),
      };
    }

    // Default: volume (Realisasi vs Stok)
    return {
      title: `Volume Realisasi vs Sisa Stok Akhir (${suffix})`,
      subtitle: 'Klik batang 3D distributor untuk melihat detail cakupan & status data',
      unitLabel: suffix,
      isDecimal: unit === 'karton',
      mode: 'grouped',
      series: [
        { key: 'realisasi', label: 'Total Realisasi', color: '#D97706' },
        { key: 'stok', label: 'Stok Akhir', color: '#0F766E' },
      ],
      threeData: pduSnapshots.map((s) => {
        const stockToSalesRatio = s.salesVal > 0 ? s.stockVal / s.salesVal : null;
        return {
          label: s.profile.shortName,
          fullLabel: s.profile.nama,
          values: { realisasi: s.salesVal, stok: s.stockVal },
          meta: [
            ...(s.covPct !== null
              ? [{ label: 'Cakupan', value: fmtPct(s.covPct, 0), tone: 'teal' as const }]
              : []),
            {
              label: 'Status Data',
              value: s.dataset.hasSalesData ? 'Lengkap' : 'Stok Saja',
              tone: s.dataset.hasSalesData ? 'teal' : 'amber',
            },
          ],
          insight: s.dataset.hasSalesData
            ? `Rasio stok akhir terhadap total realisasi ${stockToSalesRatio !== null ? `${fmtDec(stockToSalesRatio * 100, 0)}%` : '—'} di wilayah ${s.profile.regionLabel}.`
            : `${s.profile.nama} baru berisi data stok (${fmtDec(s.stockVal, unit === 'karton' ? 1 : 0)} ${suffix}). Upload file transaksi untuk membuka perbandingan penjualan.`,
        };
      }),
      twoData: pduSnapshots.map((s) => ({
        name: s.profile.shortName,
        realisasi: s.salesVal,
        stok: s.stockVal,
      })),
    };
  }, [compareMode, pduSnapshots, suffix, unit, totalLatestAll]);

  return (
    <div className="space-y-6">
      <div className="report-reveal flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Rapor 5 Distributor (PDU)
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Visualisasi grafik batang 3D interaktif perbandingan volume, pergerakan stok, komposisi SKU, dan cakupan 5 PDU
          </p>
        </div>

        <div className="flex items-center gap-0.5 p-1 bg-surface border border-hairline rounded-xl">
          <button
            type="button"
            onClick={() => setChartView('3d')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              chartView === '3d' ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Box className="w-3.5 h-3.5" /> Grafik 3D
          </button>
          <button
            type="button"
            onClick={() => setChartView('2d')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              chartView === '2d' ? 'bg-hero text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" /> Grafik 2D
          </button>
        </div>
      </div>

      {/* Quick 3-stat Comparison Strip */}
      <div
        className="report-reveal grid grid-cols-1 sm:grid-cols-3 gap-3"
        style={{ ['--reveal-delay' as string]: '45ms' }}
      >
        <div className="report-card-3d rounded-xl bg-surface border border-hairline p-4">
          <p className="text-xs text-ink-muted">Stok Terbesar 5 PDU</p>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-display text-lg font-bold text-ink truncate">
              {topStockPdu ? topStockPdu.profile.shortName : '—'}
            </span>
            <span className="stat-val-3d font-num text-base font-bold text-accent-text shrink-0">
              {topStockPdu ? (
                <>
                  <AnimatedNumber
                    value={topStockPdu.stockVal}
                    formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
                  />{' '}
                  <span className="text-xs font-medium text-ink-muted">{suffix}</span>
                </>
              ) : (
                '—'
              )}
            </span>
          </div>
        </div>

        <div className="report-card-3d rounded-xl bg-surface border border-hairline p-4">
          <p className="text-xs text-ink-muted">Perubahan Stok Terbesar</p>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-display text-lg font-bold text-ink truncate">
              {sharpestChangePdu ? sharpestChangePdu.profile.shortName : '—'}
            </span>
            {sharpestChangePdu && sharpestChangePdu.stockDeltaPct !== null ? (
              <span
                className={`stat-val-3d inline-flex items-center gap-0.5 font-num text-base font-bold shrink-0 ${
                  sharpestChangePdu.stockDeltaPct >= 0 ? 'text-accent-text' : 'text-[#DC2626]'
                }`}
              >
                {sharpestChangePdu.stockDeltaPct >= 0 ? (
                  <ArrowUpRight className="w-4 h-4" />
                ) : (
                  <ArrowDownRight className="w-4 h-4" />
                )}
                <AnimatedNumber
                  value={sharpestChangePdu.stockDeltaPct}
                  formatter={(v) => `${v >= 0 ? '+' : ''}${fmtPct(v, 1)}`}
                />
              </span>
            ) : (
              <span className="font-num text-base font-bold text-ink-muted">—</span>
            )}
          </div>
        </div>

        <div className="report-card-3d rounded-xl bg-surface border border-hairline p-4">
          <p className="text-xs text-ink-muted">Kesiapan Data Transaksi</p>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-display text-lg font-bold text-ink">
              <AnimatedNumber value={completeCount} /> / 5 PDU
            </span>
            <span className="stat-val-3d font-num text-xs font-semibold text-ink-muted">
              <AnimatedNumber
                value={totalLatestAll}
                formatter={(v) => (unit === 'karton' ? `${fmtDec(v, 1)} Ktn` : `${fmtCompact(v)} PCS`)}
              />{' '}
              total stok
            </span>
          </div>
        </div>
      </div>

      {/* Target vs Achievement Panel (monthly distributor targets, SPR excluded) */}
      <TargetAchievementPanel
        datasets={datasets}
        selectedPdu="all"
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
      />

      {/* Mode Switcher + Interactive 3D / 2D Comparison Bar Chart */}
      <div className="report-reveal space-y-3" style={{ ['--reveal-delay' as string]: '90ms' }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-surface border border-hairline rounded-xl">
            {COMPARE_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setCompareMode(m.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  compareMode === m.id
                    ? 'bg-accent text-on-accent shadow-xs'
                    : 'text-ink-soft hover:text-ink hover:bg-surface-soft'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-ink-muted px-1">
            Klik atau arahkan kursor ke batang 3D untuk membaca perbandingan detail
          </span>
        </div>

        {chartView === '3d' ? (
          <InteractiveColumn3D
            key={`${compareMode}-${unit}`}
            data={chartConfig.threeData}
            series={chartConfig.series}
            mode={chartConfig.mode}
            unitLabel={chartConfig.unitLabel}
            isDecimal={chartConfig.isDecimal}
            height={300}
            title={chartConfig.title}
            subtitle={chartConfig.subtitle}
          />
        ) : (
          <div className="bg-surface rounded-2xl border border-hairline p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="font-display text-base font-bold text-ink">
                {chartConfig.title}
              </h2>
              <div className="flex flex-wrap items-center gap-4 text-xs text-ink-soft">
                {chartConfig.series.map((ser) => (
                  <span key={ser.key} className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-sm"
                      style={{ backgroundColor: ser.color }}
                    />
                    {ser.label}
                  </span>
                ))}
              </div>
            </div>
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartConfig.twoData} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#52655C' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64756D' }} axisLine={false} tickLine={false} tickFormatter={(v) => fmtCompact(v)} />
                  <Tooltip
                    formatter={(v: unknown, name: unknown) => {
                      const label = chartConfig.series.find((s) => s.key === String(name))?.label || String(name);
                      return [
                        `${chartConfig.isDecimal ? fmtDec(Number(v), 2) : fmtInt(Number(v))} ${chartConfig.unitLabel}`,
                        label,
                      ];
                    }}
                    contentStyle={{
                      backgroundColor: '#14261E',
                      border: 'none',
                      borderRadius: '8px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                  />
                  {chartConfig.series.map((ser) => (
                    <Bar
                      key={ser.key}
                      dataKey={ser.key}
                      stackId={chartConfig.mode === 'stacked' ? 'stack' : undefined}
                      fill={ser.color}
                      radius={chartConfig.mode === 'stacked' ? [0, 0, 0, 0] : [6, 6, 0, 0]}
                      barSize={chartConfig.mode === 'stacked' ? 42 : 24}
                      animationDuration={720}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* 5 Executive Distributor Infographic Scorecards (No Table!) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {pduSnapshots.map((snap, idx) => {
          const { profile: p, dataset: d, latestStock: novStock, totalSalesPcs, totalSalesKtn, totalLatestPcs, totalLatestKtn, covPct } = snap;
          const maxSkuVal = Math.max(
            1,
            ...novStock.map((s) => (unit === 'karton' ? s.karton : s.qtyPcs))
          );

          return (
            <div
              key={p.id}
              style={{ ['--reveal-delay' as string]: `${140 + idx * 70}ms` }}
              className="report-reveal report-card-3d bg-surface rounded-2xl border border-hairline p-6 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <h3 className="font-display text-lg font-bold text-ink">
                        {p.nama}
                      </h3>
                    </div>
                    <p className="text-xs text-ink-muted mt-0.5">{p.regionLabel}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-soft shrink-0">
                    {d.hasSalesData ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-accent-text" />
                        Lengkap
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5 text-[#D97706]" />
                        Stok Saja
                      </>
                    )}
                  </span>
                </div>

                {/* Key Metrics Grid */}
                <div className="grid grid-cols-3 gap-3 mt-5 pt-4 border-t border-divider">
                  <div>
                    <p className="text-[11px] text-ink-muted">Realisasi</p>
                    <p className="stat-val-3d font-num text-base font-bold text-ink mt-0.5">
                      {d.hasSalesData ? (
                        <AnimatedNumber
                          value={unit === 'karton' ? totalSalesKtn : totalSalesPcs}
                          formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
                        />
                      ) : (
                        '—'
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-ink-muted">Stok Akhir</p>
                    <p className="stat-val-3d font-num text-base font-bold text-accent-text mt-0.5">
                      <AnimatedNumber
                        value={unit === 'karton' ? totalLatestKtn : totalLatestPcs}
                        formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
                      />
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-ink-muted">Cakupan</p>
                    <p className="stat-val-3d font-num text-base font-bold text-ink mt-0.5">
                      {covPct !== null ? (
                        <AnimatedNumber value={covPct} formatter={(v) => fmtPct(v, 0)} />
                      ) : d.totalOutletTransaksi > 0 ? (
                        <AnimatedNumber value={d.totalOutletTransaksi} />
                      ) : (
                        '—'
                      )}
                    </p>
                  </div>
                </div>

                {/* Visual Animated SKU Stock Mini-Bars */}
                <div className="mt-5 space-y-2">
                  <p className="text-[11px] font-semibold text-ink-soft">
                    Komposisi Stok Akhir ({suffix})
                  </p>
                  {novStock.map((s, sIdx) => {
                    const meta = PRODUCT_MAP[s.kodeProduk];
                    const v = unit === 'karton' ? s.karton : s.qtyPcs;
                    const pct = Math.max(4, Math.min(100, (v / maxSkuVal) * 100));
                    return (
                      <div key={s.kodeProduk}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-ink-soft font-medium truncate pr-2">
                            {meta?.displayName || s.kodeProduk}
                            <span className="ml-1.5 text-[10px] text-ink-muted font-normal">
                              ({s.satuanAsli})
                            </span>
                          </span>
                          <span className="font-num font-semibold text-ink shrink-0">
                            {unit === 'karton' ? fmtDec(s.karton, 2) : fmtInt(s.qtyPcs)}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-surface-muted overflow-hidden">
                          <div
                            className="report-bar-grow h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: meta?.color || p.color,
                              ['--reveal-delay' as string]: `${220 + idx * 55 + sIdx * 45}ms`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Unit Normalization Note */}
                <p className="mt-4 pt-3 border-t border-divider text-[11px] text-ink-muted">
                  Aturan baca: {p.rawNotes}
                </p>
              </div>

              {/* Action Buttons */}
              <div className="mt-5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectPdu(p.id)}
                  className="flex-1 px-3 py-2 rounded-lg border border-hairline text-xs font-semibold text-ink hover:bg-canvas transition-colors whitespace-nowrap cursor-pointer"
                >
                  Fokus Data
                </button>
                <button
                  type="button"
                  onClick={() => onOpenUpload(p.id)}
                  className="inline-flex items-center justify-center gap-1.5 flex-1 px-3 py-2 rounded-lg bg-hero text-white text-xs font-semibold hover:bg-accent transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Excel
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
