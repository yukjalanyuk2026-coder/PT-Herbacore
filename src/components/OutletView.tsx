import { useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { Users, Repeat, AlertCircle } from 'lucide-react';
import { CombinedViewMetrics } from '../lib/analytics';
import { DisplayUnit, PduId } from '../types/data';
import { fmtCompact, fmtDec, fmtInt, fmtPct, unitSuffix } from '../lib/format';

interface OutletViewProps {
  metrics: CombinedViewMetrics;
  unit: DisplayUnit;
  onOpenUpload: (pduId?: PduId) => void;
}

export default function OutletView({ metrics, unit, onOpenUpload }: OutletViewProps) {
  const [dormantFilter, setDormantFilter] = useState<'all' | 'TINGGI' | 'SEDANG' | 'RENDAH'>('all');
  const suffix = unitSuffix(unit);

  if (metrics.outletTransaksi === 0) {
    return (
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-12 text-center">
        <Users className="w-8 h-8 text-[#0F766E] mx-auto mb-3" />
        <h2 className="font-display text-xl font-bold text-[#14261E]">
          Belum ada data outlet untuk filter ini
        </h2>
        <p className="text-sm text-[#64756D] mt-1 max-w-md mx-auto">
          Upload file transaksi Excel PDU untuk melihat funnel akuisisi, outlet aktif (OA), daftar prioritas dormant, dan pola repeat order.
        </p>
        <button
          type="button"
          onClick={() => onOpenUpload()}
          className="mt-5 px-5 py-2.5 rounded-lg bg-[#14261E] text-white text-sm font-semibold hover:bg-[#0F766E] transition-colors cursor-pointer"
        >
          Upload Excel Outlet
        </button>
      </div>
    );
  }

  const funnelSteps = [
    {
      label: 'Outlet Resmi',
      value: metrics.outletResmi || metrics.outletTransaksi,
      color: '#CBD5E1',
      pct: 100,
    },
    {
      label: 'Pernah Order',
      value: metrics.outletTransaksi,
      color: '#14261E',
      pct: metrics.outletResmi > 0 ? (metrics.outletTransaksi / metrics.outletResmi) * 100 : 100,
    },
    {
      label: 'Aktif (OA 3 Bln)',
      value: metrics.outletAktif,
      color: '#0F766E',
      pct: metrics.outletResmi > 0 ? (metrics.outletAktif / metrics.outletResmi) * 100 : (metrics.outletAktif / metrics.outletTransaksi) * 100,
    },
    {
      label: 'Repeat (≥2x)',
      value: metrics.outletRepeat,
      color: '#15803D',
      pct: metrics.outletResmi > 0 ? (metrics.outletRepeat / metrics.outletResmi) * 100 : (metrics.outletRepeat / metrics.outletTransaksi) * 100,
    },
  ];

  const newOutletData = metrics.monthly.map((m) => ({
    bulan: m.bulan.slice(0, 3),
    newOutlet: m.newOutlet,
    activeOutlet: m.outletOrder,
  }));

  const repeatBucketChart = metrics.repeatBuckets.map((b) => ({
    label: b.label,
    outlet: b.outletCount,
    volume: unit === 'karton' ? b.totalKarton : b.totalPcs,
  }));

  const channelTotalPcs = metrics.channelSplit.reduce((a, b) => a + b.pcs, 0);
  const channelColors = ['#14261E', '#0F766E', '#D97706', '#64748B'];

  const filteredDormant = metrics.dormantTop.filter(
    (d) => dormantFilter === 'all' || d.prioritas === dormantFilter
  );

  const maxRepeatPcs = Math.max(1, ...metrics.repeatTop.map((r) => r.totalPcs));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#14261E]">
          Performa Outlet, Repeat & Dormant
        </h1>
        <p className="text-sm text-[#64756D] mt-1">
          Visualisasi funnel akuisisi, loyalitas pembelian ulang, dan target reaktivasi
        </p>
      </div>

      {/* Executive Funnel Infographic */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-6">
        <h2 className="font-display text-lg font-bold text-[#14261E] mb-4">
          Funnel Penetrasi Outlet
        </h2>
        <div className="space-y-3.5">
          {funnelSteps.map((step) => (
            <div key={step.label} className="grid grid-cols-12 items-center gap-3">
              <div className="col-span-4 sm:col-span-3 text-xs sm:text-sm font-semibold text-[#14261E]">
                {step.label}
              </div>
              <div className="col-span-6 sm:col-span-7">
                <div className="h-8 rounded-lg bg-[#F1F5F3] overflow-hidden">
                  <div
                    className="h-full rounded-lg flex items-center px-3 transition-all"
                    style={{
                      width: `${Math.max(12, Math.min(100, step.pct))}%`,
                      backgroundColor: step.color,
                    }}
                  >
                    <span
                      className={`font-num text-xs font-bold ${
                        step.color === '#CBD5E1' ? 'text-[#14261E]' : 'text-white'
                      }`}
                    >
                      {fmtPct(step.pct, 1)}
                    </span>
                  </div>
                </div>
              </div>
              <div className="col-span-2 text-right font-num text-sm sm:text-base font-bold text-[#14261E]">
                {fmtInt(step.value)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* New Outlet Trend + Repeat Frequency Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E2E8E5] p-6">
          <h2 className="font-display text-lg font-bold text-[#14261E]">
            Akuisisi New Outlet vs Outlet Order
          </h2>
          <p className="text-xs text-[#64756D] mb-4">
            Jumlah outlet pertama kali belanja vs total aktif per bulan
          </p>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={newOutletData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                <XAxis dataKey="bulan" tick={{ fontSize: 12, fill: '#52655C' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64756D' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#14261E',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="activeOutlet" name="Outlet Order" fill="#CBD5E1" radius={[5, 5, 0, 0]} barSize={20} />
                <Bar dataKey="newOutlet" name="New Outlet" fill="#0F766E" radius={[5, 5, 0, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E2E8E5] p-6">
          <h2 className="font-display text-lg font-bold text-[#14261E]">
            Distribusi Frekuensi Repeat Order
          </h2>
          <p className="text-xs text-[#64756D] mb-4">
            Semakin kanan semakin loyal — jumlah outlet & volume ({suffix})
          </p>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={repeatBucketChart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#52655C' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64756D' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v: unknown, name: unknown) => [
                    name === 'outlet'
                      ? `${fmtInt(Number(v))} Outlet`
                      : `${unit === 'karton' ? fmtDec(Number(v), 2) : fmtInt(Number(v))} ${suffix}`,
                    name === 'outlet' ? 'Jumlah Outlet' : `Volume (${suffix})`,
                  ]}
                  contentStyle={{
                    backgroundColor: '#14261E',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="outlet" name="outlet" fill="#14261E" radius={[5, 5, 0, 0]} barSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top Loyal Outlets + Channel Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#E2E8E5] p-6">
          <div className="flex items-center gap-2 mb-4">
            <Repeat className="w-4 h-4 text-[#0F766E]" />
            <h2 className="font-display text-lg font-bold text-[#14261E]">
              Top Outlet Loyal (Volume Terbesar)
            </h2>
          </div>
          <div className="space-y-3">
            {metrics.repeatTop.map((o, idx) => (
              <div key={o.idOutlet} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-num text-xs font-bold text-[#64756D] w-5 shrink-0">
                      {idx + 1}.
                    </span>
                    <span className="font-bold text-[#14261E] truncate">{o.namaOutlet}</span>
                    <span className="hidden sm:inline text-[11px] text-[#64756D] shrink-0">
                      {o.kota} · {o.jmlOrder}x
                    </span>
                  </div>
                  <span className="font-num font-bold text-[#0F766E] whitespace-nowrap shrink-0">
                    {unit === 'karton' ? `${fmtDec(o.totalKarton, 1)} Ktn` : `${fmtInt(o.totalPcs)} PCS`}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#EFF3F1] overflow-hidden ml-7">
                  <div
                    className="h-full rounded-full bg-[#0F766E]"
                    style={{ width: `${Math.max(4, (o.totalPcs / maxRepeatPcs) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Channel Mix Donut */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E2E8E5] p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[#14261E]">
              Komposisi Kanal
            </h2>
            <p className="text-xs text-[#64756D]">
              Porsi volume PBF/Grosir vs Apotek
            </p>
          </div>
          {metrics.channelSplit.length > 0 && (
            <>
              <div className="h-[180px] w-full my-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={metrics.channelSplit}
                      dataKey="pcs"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={78}
                      stroke="none"
                    >
                      {metrics.channelSplit.map((_, idx) => (
                        <Cell key={idx} fill={channelColors[idx % channelColors.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(v: unknown) => [fmtInt(Number(v)), 'PCS']}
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
              </div>
              <div className="space-y-2.5 pt-3 border-t border-[#EFF3F1]">
                {metrics.channelSplit.map((c, idx) => (
                  <div key={c.label} className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#14261E]">
                      <span
                        className="w-2.5 h-2.5 rounded-sm"
                        style={{ backgroundColor: channelColors[idx % channelColors.length] }}
                      />
                      {c.label}
                    </span>
                    <span className="font-num font-bold text-[#14261E]">
                      {channelTotalPcs > 0 ? fmtPct((c.pcs / channelTotalPcs) * 100, 1) : '—'}{' '}
                      <span className="font-normal text-[#64756D]">({c.outlet})</span>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Dormant Priority Action Cards (NO TABLE!) */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[#D97706]" />
              <h2 className="font-display text-lg font-bold text-[#14261E]">
                Target Reaktivasi Outlet Dormant
              </h2>
            </div>
            <p className="text-xs text-[#64756D] mt-0.5">
              Outlet bernilai tinggi yang berhenti order dalam 3 bulan terakhir
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#F5F7F6] rounded-lg">
            {(['all', 'TINGGI', 'SEDANG', 'RENDAH'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setDormantFilter(lvl)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  dormantFilter === lvl
                    ? 'bg-white text-[#14261E] shadow-xs'
                    : 'text-[#64756D] hover:text-[#14261E]'
                }`}
              >
                {lvl === 'all' ? 'Semua' : lvl.charAt(0) + lvl.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {filteredDormant.map((d) => (
            <div
              key={d.idOutlet}
              className="rounded-xl border border-[#E2E8E5] bg-[#FAFCFB] p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span
                    className={`font-bold ${
                      d.prioritas === 'TINGGI'
                        ? 'text-[#DC2626]'
                        : d.prioritas === 'SEDANG'
                        ? 'text-[#D97706]'
                        : 'text-[#0F766E]'
                    }`}
                  >
                    Prioritas {d.prioritas.charAt(0) + d.prioritas.slice(1).toLowerCase()}
                  </span>
                  <span className="text-[#64756D]">Akhir: {d.bulanTerakhir}</span>
                </div>
                <h3 className="text-sm font-bold text-[#14261E] leading-snug">{d.namaOutlet}</h3>
                <p className="text-[11px] text-[#64756D] mt-0.5">
                  {d.kota} · {d.tipe}
                </p>
              </div>
              <div className="pt-2.5 border-t border-[#E6ECE9] flex items-center justify-between text-xs">
                <span className="text-[#52655C] truncate pr-2">Sales: {d.sales}</span>
                <span className="font-num font-bold text-[#14261E] shrink-0">
                  {unit === 'karton' ? `${fmtDec(d.totalKarton, 1)} Ktn` : `${fmtCompact(d.totalPcs)} PCS`}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
