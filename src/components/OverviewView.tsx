import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  BarChart,
} from 'recharts';
import { ArrowRight, ArrowUpRight, ArrowDownRight, AlertTriangle } from 'lucide-react';
import { CombinedViewMetrics } from '../lib/analytics';
import { DisplayUnit, NavTab, PduDataset, PduId } from '../types/data';
import {
  fmtCompact,
  fmtDec,
  fmtInt,
  fmtPct,
  fmtQtyByUnit,
  fmtRupiahCompact,
  unitSuffix,
} from '../lib/format';
import { PDU_PROFILES } from '../data/masterData';

interface OverviewViewProps {
  metrics: CombinedViewMetrics;
  datasets: Record<PduId, PduDataset>;
  unit: DisplayUnit;
  selectedPdu: PduId | 'all';
  onSelectPdu: (id: PduId | 'all') => void;
  onNavigate: (tab: NavTab) => void;
  onOpenUpload: (pduId?: PduId) => void;
}

export default function OverviewView({
  metrics,
  datasets,
  unit,
  selectedPdu,
  onSelectPdu,
  onNavigate,
  onOpenUpload,
}: OverviewViewProps) {
  const suffix = unitSuffix(unit);
  const monthlyChartData = metrics.monthly.map((m) => ({
    bulan: m.bulan.slice(0, 3),
    realisasi: unit === 'karton' ? m.realisasiKarton : m.realisasiPcs,
    sellingIn: unit === 'karton' ? m.sellingInKarton : m.sellingInPcs,
    outletOrder: m.outletOrder,
    newOutlet: m.newOutlet,
  }));

  const coverageDonutData = [
    { name: 'Aktif (OA)', value: metrics.outletAktif, color: '#0F766E' },
    { name: 'Dormant', value: metrics.outletDormant, color: '#D97706' },
    { name: 'Belum Order', value: metrics.outletGap, color: '#DCE3DF' },
  ].filter((d) => d.value > 0);

  const stockChartData = metrics.stockByPdu.map((s) => ({
    name: s.shortName,
    pduId: s.pduId,
    oct: unit === 'karton' ? s.octKarton : s.octPcs,
    nov: unit === 'karton' ? s.novKarton : s.novPcs,
    color: s.color,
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
      {/* FOCAL ANCHOR: Dark Executive Infographic Hero Strip */}
      <section className="rounded-2xl bg-[#14261E] text-white p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-white/10">
          <div>
            <p className="text-xs font-medium text-emerald-200/80 tracking-wide">
              {selectedPdu === 'all'
                ? 'Regional Pulse · 5 PDU PT Herbacore'
                : `${metrics.selectedDatasets[0] ? datasets[selectedPdu].periodLabel : ''} · ${PDU_PROFILES.find((p) => p.id === selectedPdu)?.regionLabel}`}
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

        {/* 4 Bold KPI Numerals inside Hero */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8 pt-6">
          <div>
            <p className="text-xs text-emerald-100/70">Realisasi Penjualan</p>
            <p className="mt-2 font-num text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {metrics.totalRealisasiPcs > 0
                ? fmtQtyByUnit(metrics.totalRealisasiPcs, metrics.totalRealisasiKarton, unit)
                : '—'}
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
              {metrics.totalSellingInNetto > 0
                ? fmtRupiahCompact(metrics.totalSellingInNetto)
                : '—'}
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
              {metrics.coveragePct !== null ? fmtPct(metrics.coveragePct, 1) : fmtInt(metrics.outletTransaksi)}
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
            <p className="text-xs text-emerald-100/70">Sisa Stok Akhir (Nov)</p>
            <p className="mt-2 font-num text-2xl sm:text-3xl font-bold tracking-tight text-white">
              {fmtQtyByUnit(metrics.totalStockNovPcs, metrics.totalStockNovKarton, unit)}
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
                    {fmtDec(metrics.stockDeltaPct, 1)}% vs Okt
                  </span>
                </>
              ) : (
                <span className="text-emerald-100/60">Stok terkonversi</span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 5-PDU Quick Infographic Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {PDU_PROFILES.map((p) => {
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
              className={`text-left rounded-xl p-4 transition-all cursor-pointer border ${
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
                  <p className="text-[10px] text-[#64756D]">Stok Nov</p>
                  <p className="font-num text-sm font-bold text-[#0F766E]">
                    {unit === 'karton' ? `${fmtDec(novKtn, 1)}` : fmtCompact(novPcs)}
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

      {/* Main Visual Split: Trend Chart + Coverage Donut */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Monthly Selling-In vs Realisasi Chart */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E2E8E5] p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="font-display text-lg font-bold text-[#14261E]">
                Tren Realisasi vs Selling-In
              </h2>
              <p className="text-xs text-[#64756D] mt-0.5">
                Perbandingan per bulan ({suffix})
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#52655C]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#0F766E]" />
                Realisasi PDU
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#CBD5E1]" />
                Selling-In
              </span>
            </div>
          </div>

          {monthlyChartData.length > 0 ? (
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={monthlyChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="realisasiFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0F766E" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#0F766E" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                  <XAxis
                    dataKey="bulan"
                    tick={{ fontSize: 12, fill: '#52655C' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64756D' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => fmtCompact(v)}
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      `${unit === 'karton' ? fmtDec(Number(value), 2) : fmtInt(Number(value))} ${suffix}`,
                      name === 'realisasi' ? 'Realisasi PDU' : 'Selling-In',
                    ]}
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
                  <Bar
                    dataKey="sellingIn"
                    fill="#CBD5E1"
                    radius={[6, 6, 0, 0]}
                    barSize={26}
                  />
                  <Area
                    type="monotone"
                    dataKey="realisasi"
                    stroke="#0F766E"
                    strokeWidth={2.5}
                    fill="url(#realisasiFill)"
                    dot={{ r: 4, fill: '#0F766E', strokeWidth: 2, stroke: '#FFFFFF' }}
                    activeDot={{ r: 6 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center border border-dashed border-[#CBD5D0] rounded-xl p-6">
              <p className="text-sm font-semibold text-[#14261E]">
                Belum ada file transaksi untuk distributor ini
              </p>
              <p className="text-xs text-[#64756D] mt-1">
                Data stok sudah terbaca. Upload Excel PDU untuk membuka grafik tren penjualan.
              </p>
              <button
                type="button"
                onClick={() => onOpenUpload(selectedPdu === 'all' ? undefined : selectedPdu)}
                className="mt-4 px-4 py-2 rounded-lg bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#0D655E] transition-colors cursor-pointer"
              >
                Upload Excel Sekarang
              </button>
            </div>
          )}
        </div>

        {/* Coverage Ring Infographic */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E2E8E5] p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[#14261E]">
              Status Cakupan Outlet
            </h2>
            <p className="text-xs text-[#64756D] mt-0.5">
              Aktif, dormant & belum tergarap
            </p>
          </div>

          {coverageDonutData.length > 0 ? (
            <>
              <div className="relative h-[200px] w-full my-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={coverageDonutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={62}
                      outerRadius={86}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {coverageDonutData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown) => [fmtInt(Number(val)), 'Outlet']}
                      contentStyle={{
                        backgroundColor: '#14261E',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#FFFFFF',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="font-num text-2xl font-bold text-[#14261E]">
                    {metrics.coveragePct !== null ? fmtPct(metrics.coveragePct, 1) : fmtInt(metrics.outletTransaksi)}
                  </span>
                  <span className="text-[11px] text-[#64756D]">Tercover</span>
                </div>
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
      </section>

      {/* Bottom Visual Row: 5-PDU Stock Comparison + Action Radar */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Stock Comparison Bar Chart across all 5 PDUs */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E2E8E5] p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#14261E]">
                Posisi Stok 5 PDU (Okt vs Nov)
              </h2>
              <p className="text-xs text-[#64756D]">
                Seluruh satuan telah dikonversi ke {suffix}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stok')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Detail <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stockChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#52655C' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64756D' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => fmtCompact(v)}
                />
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
                <Bar dataKey="oct" fill="#CBD5E1" radius={[5, 5, 0, 0]} barSize={20} />
                <Bar dataKey="nov" fill="#0F766E" radius={[5, 5, 0, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Visual Priority Radar — No Tables, Compact Action Cards */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E2E8E5] p-6 flex flex-col justify-between">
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
              Peta Kota <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
            {/* Low coverage cities */}
            <div className="rounded-xl bg-[#F8FAF9] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#DC2626]">Cakupan Terendah</span>
                <span className="text-[11px] text-[#64756D]">&lt;25%</span>
              </div>
              {lowCoverageCities.length > 0 ? (
                <div className="space-y-2.5">
                  {lowCoverageCities.map((c) => (
                    <div key={c.kota}>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-semibold text-[#14261E] truncate pr-2">{c.kota}</span>
                        <span className="font-num font-bold text-[#DC2626]">
                          {fmtPct(c.coveragePct, 1)}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#E6ECE9] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#DC2626]"
                          style={{ width: `${Math.max(4, Math.min(100, c.coveragePct || 0))}%` }}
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
                        {unit === 'karton' ? `${fmtDec(d.totalKarton, 1)} Ktn` : `${fmtInt(d.totalPcs)}`}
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
                </strong>
                {' '}— perlu sinkronisasi Master Outlet Resmi.
              </span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
