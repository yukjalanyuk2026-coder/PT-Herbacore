import { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Users,
  ShoppingBag,
  Activity,
  Repeat,
  AlertCircle,
  Box,
  BarChart3,
  Clock,
} from 'lucide-react';
import { CombinedViewMetrics } from '../lib/analytics';
import { DisplayUnit, DormantPolicy, OutletActivityTier, PduId } from '../types/data';
import { fmtCompact, fmtDec, fmtInt, fmtPct, unitSuffix } from '../lib/format';
import {
  DORMANT_POLICY_OPTIONS,
  classifyDormantOutlet,
  loadDormantPolicy,
  saveDormantPolicy,
} from '../lib/dormantPolicy';
import { Donut3DChart, Donut3DSlice } from './Chart3DVisuals';
import InteractiveColumn3D, { Column3DDatum } from './InteractiveColumn3D';
import GlossyFunnel3D, { GlossyFunnelStep } from './GlossyFunnel3D';

interface OutletViewProps {
  metrics: CombinedViewMetrics;
  unit: DisplayUnit;
  onOpenUpload: (pduId?: PduId) => void;
}

export default function OutletView({ metrics, unit, onOpenUpload }: OutletViewProps) {
  const [dormantFilter, setDormantFilter] = useState<'all' | 'TINGGI' | 'SEDANG' | 'RENDAH'>('all');
  const [tierFilter, setTierFilter] = useState<'all' | OutletActivityTier>('all');
  const [dormantPolicy, setDormantPolicy] = useState<DormantPolicy>(() => loadDormantPolicy());
  const [acqView, setAcqView] = useState<'3d' | '2d'>('3d');
  const [selectedChannel, setSelectedChannel] = useState<Donut3DSlice | null>(null);
  const suffix = unitSuffix(unit);

  useEffect(() => {
    saveDormantPolicy(dormantPolicy);
  }, [dormantPolicy]);

  const activePolicyOpt =
    DORMANT_POLICY_OPTIONS.find((opt) => opt.id === dormantPolicy) ?? DORMANT_POLICY_OPTIONS[0];

  const { latestMonthNo, latestYear } = useMemo(() => {
    const activeRows = metrics.allMonthly.filter((m) => m.realisasiPcs > 0 || m.outletOrder > 0);
    const last = activeRows[activeRows.length - 1] ?? metrics.allMonthly[metrics.allMonthly.length - 1];
    return {
      latestMonthNo: last?.bulanNo ?? 11,
      latestYear: last?.tahun ?? 2026,
    };
  }, [metrics.allMonthly]);

  const classifiedDormant = useMemo(
    () =>
      metrics.dormantTop.map((item) => ({
        item,
        status: classifyDormantOutlet(item, dormantPolicy, latestMonthNo, latestYear),
      })),
    [metrics.dormantTop, dormantPolicy, latestMonthNo, latestYear]
  );

  const tierCounts = useMemo(() => {
    const counts: Record<OutletActivityTier, number> = {
      active: 0,
      slow: 0,
      dormant: 0,
      inactive: 0,
    };
    for (const entry of classifiedDormant) {
      counts[entry.status.tier] += 1;
    }
    return counts;
  }, [classifiedDormant]);

  if (metrics.outletTransaksi === 0) {
    return (
      <div className="report-reveal bg-surface rounded-2xl border border-hairline p-12 text-center">
        <Users className="w-8 h-8 text-accent-text mx-auto mb-3" />
        <h2 className="font-display text-xl font-bold text-ink">
          Belum ada data outlet untuk filter ini
        </h2>
        <p className="text-sm text-ink-muted mt-1 max-w-md mx-auto">
          Upload file transaksi Excel PDU untuk melihat funnel akuisisi, outlet aktif (OA), daftar prioritas dormant, dan pola repeat order.
        </p>
        <button
          type="button"
          onClick={() => onOpenUpload()}
          className="mt-5 px-5 py-2.5 rounded-lg bg-hero text-white text-sm font-semibold hover:bg-accent transition-colors cursor-pointer"
        >
          Upload Excel Outlet
        </button>
      </div>
    );
  }

  const basePop = metrics.outletResmi > 0 ? metrics.outletResmi : metrics.outletTransaksi;
  const txPct = basePop > 0 ? (metrics.outletTransaksi / basePop) * 100 : 0;
  const oaPct = basePop > 0 ? (metrics.outletAktif / basePop) * 100 : 0;
  const repeatPct = basePop > 0 ? (metrics.outletRepeat / basePop) * 100 : 0;
  const dormantPct = basePop > 0 ? (metrics.outletDormant / basePop) * 100 : 0;

  const oaFromTx =
    metrics.outletTransaksi > 0 ? (metrics.outletAktif / metrics.outletTransaksi) * 100 : 0;
  const repeatFromTx =
    metrics.outletTransaksi > 0 ? (metrics.outletRepeat / metrics.outletTransaksi) * 100 : 0;
  const dormantFromTx =
    metrics.outletTransaksi > 0 ? (metrics.outletDormant / metrics.outletTransaksi) * 100 : 0;

  const extraOutlets = metrics.outletTransaksi - metrics.outletResmi;

  const funnelSteps: GlossyFunnelStep[] = [
    {
      id: 'resmi',
      order: '01',
      shortLabel: 'Resmi',
      title: 'Populasi Outlet Resmi',
      description:
        metrics.outletResmi > 0
          ? `${fmtInt(metrics.outletResmi)} database outlet terdaftar sebagai acuan wilayah`
          : 'Acuan otomatis dari seluruh outlet yang pernah bertransaksi',
      value: basePop,
      pct: 100,
      barPct: 100,
      metaRight: '100% basis',
      colorLight: '#E879F9',
      colorMid: '#C026D3',
      colorDark: '#6B21A8',
      colorRim: '#F5D0FE',
      colorBarFrom: '#A21CAF',
      colorBarTo: '#E879F9',
      icon: <Users className="w-5 h-5" />,
      insight: `Populasi dasar tercatat sebanyak ${fmtInt(basePop)} outlet sebagai tolok ukur perhitungan penetrasi distribusi di wilayah aktif.`,
      actionHint:
        metrics.outletResmi > 0
          ? 'Pastikan database outlet resmi selalu diperbarui per kuartal agar rasio cakupan akurat.'
          : 'Upload master outlet resmi agar perhitungan gap cakupan lebih presisi.',
    },
    {
      id: 'pernah-order',
      order: '02',
      shortLabel: 'Order',
      title: 'Outlet Pernah Bertransaksi',
      description: 'Total outlet unik yang tercatat pernah melakukan pemesanan',
      value: metrics.outletTransaksi,
      pct: txPct,
      barPct: Math.min(100, txPct),
      metaRight:
        metrics.outletResmi > 0
          ? extraOutlets >= 0
            ? `${fmtPct(txPct, 0)} dr resmi · +${fmtInt(extraOutlets)}`
            : `${fmtPct(txPct, 0)} lanjut · -${fmtInt(metrics.outletGap)}`
          : '100% transaksi',
      colorLight: '#60A5FA',
      colorMid: '#2563EB',
      colorDark: '#1E3A8A',
      colorRim: '#BFDBFE',
      colorBarFrom: '#1D4ED8',
      colorBarTo: '#38BDF8',
      icon: <ShoppingBag className="w-5 h-5" />,
      insight:
        metrics.outletGap > 0
          ? `Sebanyak ${fmtInt(metrics.outletTransaksi)} outlet sudah pernah belanja. Masih ada ${fmtInt(metrics.outletGap)} outlet resmi belum tersentuh transaksi sama sekali.`
          : extraOutlets > 0
          ? `Transaksi mencapai ${fmtInt(metrics.outletTransaksi)} outlet (+${fmtInt(extraOutlets)} di atas database resmi) — indikasi akuisisi kuat di luar daftar lama.`
          : `Seluruh populasi outlet resmi telah tercatat melakukan minimal 1 kali transaksi.`,
      actionHint:
        metrics.outletGap > 0
          ? `Jadwalkan kunjungan pembuka ke ${fmtInt(metrics.outletGap)} outlet gap resmi di kota prioritas.`
          : 'Sinkronkan daftar outlet baru ke database master resmi agar angka penetrasi rapi.',
    },
    {
      id: 'aktif-oa',
      order: '03',
      shortLabel: 'Aktif (OA)',
      title: 'Outlet Aktif (OA 3 Bln)',
      description: 'Aktif melakukan order berulang atau baru dalam 3 bulan terakhir',
      value: metrics.outletAktif,
      pct: oaPct,
      barPct: Math.min(100, oaFromTx),
      metaRight: `${fmtPct(oaFromTx, 0)} aktif · -${fmtInt(metrics.outletDormant)}`,
      colorLight: '#4ADE80',
      colorMid: '#16A34A',
      colorDark: '#14532D',
      colorRim: '#BBF7D0',
      colorBarFrom: '#15803D',
      colorBarTo: '#4ADE80',
      icon: <Activity className="w-5 h-5" />,
      insight: `${fmtInt(metrics.outletAktif)} dari ${fmtInt(metrics.outletTransaksi)} outlet (${fmtPct(oaFromTx, 1)}) masih aktif berbelanja dalam 3 bulan terakhir. Sisanya ${fmtInt(metrics.outletDormant)} masuk status dormant.`,
      actionHint: 'Pertahankan ketersediaan stok SKU utama agar outlet aktif tidak beralih ke kompetitor.',
    },
    {
      id: 'repeat',
      order: '04',
      shortLabel: 'Repeat',
      title: 'Pelanggan Repeat (≥2x)',
      description: 'Outlet loyal yang sudah melakukan pemesanan minimal 2 kali',
      value: metrics.outletRepeat,
      pct: repeatPct,
      barPct: Math.min(100, repeatFromTx),
      metaRight: `${fmtPct(repeatFromTx, 0)} loyal · ${fmtInt(metrics.outlet1x)} beli 1x`,
      colorLight: '#FBBF24',
      colorMid: '#D97706',
      colorDark: '#78350F',
      colorRim: '#FDE68A',
      colorBarFrom: '#B45309',
      colorBarTo: '#FBBF24',
      icon: <Repeat className="w-5 h-5" />,
      insight: `Basis pelanggan paling loyal Anda berjumlah ${fmtInt(metrics.outletRepeat)} outlet (${fmtPct(repeatFromTx, 1)} dari pernah order). Masih ada ${fmtInt(metrics.outlet1x)} outlet yang baru belanja 1 kali.`,
      actionHint: `Fokus follow-up ke ${fmtInt(metrics.outlet1x)} outlet pembeli 1x agar naik menjadi pelanggan repeat.`,
    },
    {
      id: 'dormant',
      order: '05',
      shortLabel: 'Dormant',
      title: 'Target Reaktivasi Dormant',
      description: `${activePolicyOpt.label} (${activePolicyOpt.shortRule}) — pantau: ${fmtInt(tierCounts.slow)} slow · ${fmtInt(tierCounts.dormant)} dormant · ${fmtInt(tierCounts.inactive)} pasif lama`,
      value: metrics.outletDormant,
      pct: dormantPct,
      barPct: Math.min(100, dormantFromTx),
      metaRight: `${fmtPct(dormantFromTx, 0)} dr order · ${activePolicyOpt.label}`,
      colorLight: '#F87171',
      colorMid: '#DC2626',
      colorDark: '#7F1D1D',
      colorRim: '#FECACA',
      colorBarFrom: '#B91C1C',
      colorBarTo: '#F87171',
      icon: <AlertCircle className="w-5 h-5" />,
      insight: `Laporan awal mencatat ${fmtInt(metrics.outletDormant)} outlet tanpa order >3 bulan (${fmtPct(dormantFromTx, 1)} dari pernah order). Dengan aturan "${activePolicyOpt.label}" pada ${fmtInt(classifiedDormant.length)} daftar pantau teratas: ${fmtInt(tierCounts.dormant)} Dormant (perlu reaktivasi), ${fmtInt(tierCounts.slow)} Slow / Pantau (wajar jika stok masih ada), dan ${fmtInt(tierCounts.inactive)} Pasif Lama (≥12 bln).`,
      actionHint:
        dormantPolicy === 'by-channel'
          ? 'Dahulukan PBF/Grosir >3 bulan; untuk Apotek 4–6 bulan cukup cek sisa stok sebelum follow-up keras.'
          : dormantPolicy === '3m'
          ? 'Mode ketat cocok untuk dorongan omzet cepat — cek apakah ada kendala stok di outlet besar.'
          : dormantPolicy === '6m'
          ? 'Fokuskan sales ke outlet berlabel Dormant (>6 bln), sementara Slow / Pantau cukup dikonfirmasi stok.'
          : 'Evaluasi akun Pasif Lama (≥12 bln) dan jaga hubungan dengan outlet Slow / Pantau (4–11 bln).',
    },
  ];

  const newOutletData = metrics.monthly.map((m) => ({
    bulan: m.bulan.slice(0, 3),
    fullBulan: m.bulan,
    newOutlet: m.newOutlet,
    activeOutlet: m.outletOrder,
  }));

  const threeAcqData: Column3DDatum[] = newOutletData.map((r) => {
    const ratio = r.activeOutlet > 0 ? (r.newOutlet / r.activeOutlet) * 100 : 0;
    return {
      label: r.bulan,
      fullLabel: r.fullBulan,
      values: { activeOutlet: r.activeOutlet, newOutlet: r.newOutlet },
      meta: [{ label: 'Porsi Baru', value: fmtPct(ratio, 1), tone: 'teal' }],
      insight:
        r.activeOutlet > 0
          ? `Pada ${r.fullBulan}, ${fmtInt(r.newOutlet)} outlet baru bergabung (${fmtPct(ratio, 1)} dari total ${fmtInt(r.activeOutlet)} outlet yang berbelanja).`
          : `Belum ada transaksi outlet tercatat pada ${r.fullBulan}.`,
    };
  });

  const repeatBucketChart = metrics.repeatBuckets.map((b) => ({
    label: b.label,
    outlet: b.outletCount,
    volume: unit === 'karton' ? b.totalKarton : b.totalPcs,
  }));

  const channelTotalPcs = metrics.channelSplit.reduce((a, b) => a + b.pcs, 0);
  const channelColors = ['#14261E', '#0F766E', '#D97706', '#64748B'];
  const channelDonutData: Donut3DSlice[] = metrics.channelSplit.map((c, idx) => {
    const avgPcs = c.outlet > 0 ? Math.round(c.pcs / c.outlet) : 0;
    const share = channelTotalPcs > 0 ? (c.pcs / channelTotalPcs) * 100 : 0;
    return {
      name: c.label,
      value: c.pcs,
      color: channelColors[idx % channelColors.length],
      insight: `${c.label} menyumbang ${fmtPct(share, 1)} volume dari ${fmtInt(c.outlet)} outlet (rata-rata ${fmtInt(avgPcs)} PCS/outlet).`,
    };
  });

  const filteredDormant = classifiedDormant.filter(({ item, status }) => {
    const matchPriority = dormantFilter === 'all' || item.prioritas === dormantFilter;
    const matchTier = tierFilter === 'all' || status.tier === tierFilter;
    return matchPriority && matchTier;
  });

  const maxRepeatPcs = Math.max(1, ...metrics.repeatTop.map((r) => r.totalPcs));

  return (
    <div className="space-y-6">
      {/* Header + Segmented Dormant Policy Selector */}
      <div className="report-reveal flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Performa Outlet, Repeat & Dormant
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Funnel 3D interaktif dari populasi resmi, akuisisi aktif, loyalitas repeat, hingga target reaktivasi dormant
          </p>
        </div>

        <div className="flex flex-col items-start xl:items-end gap-1.5 shrink-0">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-surface border border-hairline rounded-xl">
            <span className="inline-flex items-center gap-1.5 px-2.5 text-[11px] font-semibold text-ink-muted">
              <Clock className="w-3.5 h-3.5 text-accent-text" />
              Aturan Dormant:
            </span>
            {DORMANT_POLICY_OPTIONS.map((opt) => {
              const active = dormantPolicy === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setDormantPolicy(opt.id);
                    setTierFilter('all');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-accent text-on-accent shadow-xs'
                      : 'text-ink-soft hover:text-ink hover:bg-surface-soft'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-ink-muted px-1 max-w-xl xl:text-right">
            {activePolicyOpt.description}
          </p>
        </div>
      </div>

      {/* Glossy 3D Funnel + 5 Numbered Step Cards (matching executive 3D reference layout) */}
      <div
        className="report-reveal"
        style={{ ['--reveal-delay' as string]: '60ms' }}
      >
        <GlossyFunnel3D steps={funnelSteps} unitText="outlet" />
      </div>

      {/* New Outlet Trend (3D / 2D) + Repeat Frequency Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div
          className="report-reveal lg:col-span-7 flex flex-col gap-3"
          style={{ ['--reveal-delay' as string]: '150ms' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Akuisisi New Outlet vs Outlet Order
              </h2>
              <p className="text-xs text-ink-muted">
                Jumlah outlet pertama kali belanja vs total aktif per bulan
              </p>
            </div>
            <div className="flex items-center gap-0.5 p-1 bg-surface border border-hairline rounded-lg">
              <button
                type="button"
                onClick={() => setAcqView('3d')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  acqView === '3d' ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Box className="w-3.5 h-3.5" /> 3D
              </button>
              <button
                type="button"
                onClick={() => setAcqView('2d')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  acqView === '2d' ? 'bg-hero text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" /> 2D
              </button>
            </div>
          </div>

          {acqView === '3d' ? (
            <InteractiveColumn3D
              data={threeAcqData}
              series={[
                { key: 'activeOutlet', label: 'Outlet Order', color: '#2563EB' },
                { key: 'newOutlet', label: 'New Outlet', color: '#16A34A' },
              ]}
              mode="grouped"
              unitLabel="outlet"
              isDecimal={false}
              height={240}
              subtitle="Klik batang bulan untuk melihat persentase akuisisi outlet baru"
            />
          ) : (
            <div className="bg-surface rounded-2xl border border-hairline p-6 flex-1 min-h-[310px]">
              <div className="h-[260px] w-full">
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
                    <Bar dataKey="activeOutlet" name="Outlet Order" fill="#2563EB" radius={[5, 5, 0, 0]} barSize={20} animationDuration={680} />
                    <Bar dataKey="newOutlet" name="New Outlet" fill="#16A34A" radius={[5, 5, 0, 0]} barSize={20} animationDuration={820} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>

        <div
          className="report-reveal report-card-3d lg:col-span-5 bg-surface rounded-2xl border border-hairline p-6 flex flex-col justify-between"
          style={{ ['--reveal-delay' as string]: '220ms' }}
        >
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              Distribusi Frekuensi Repeat Order
            </h2>
            <p className="text-xs text-ink-muted mb-4">
              Semakin kanan semakin loyal — jumlah outlet & volume ({suffix})
            </p>
          </div>
          <div className="h-[285px] w-full">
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
                <Bar dataKey="outlet" name="outlet" fill="#D97706" radius={[6, 6, 0, 0]} barSize={28} animationDuration={820} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top Loyal Outlets + 3D Channel Mix Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div
          className="report-reveal report-card-3d lg:col-span-8 bg-surface rounded-2xl border border-hairline p-6"
          style={{ ['--reveal-delay' as string]: '250ms' }}
        >
          <div className="flex items-center gap-2 mb-4">
            <Repeat className="w-4 h-4 text-[#D97706]" />
            <h2 className="font-display text-lg font-bold text-ink">
              Top Outlet Loyal (Volume Terbesar)
            </h2>
          </div>
          <div className="space-y-3">
            {metrics.repeatTop.map((o, idx) => (
              <div key={o.idOutlet} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-num text-xs font-bold text-ink-muted w-5 shrink-0">
                      {idx + 1}.
                    </span>
                    <span className="font-bold text-ink truncate">{o.namaOutlet}</span>
                    <span className="hidden sm:inline text-[11px] text-ink-muted shrink-0">
                      {o.kota} · {o.jmlOrder}x
                    </span>
                  </div>
                  <span className="stat-val-3d font-num font-bold text-accent-text whitespace-nowrap shrink-0">
                    {unit === 'karton' ? `${fmtDec(o.totalKarton, 1)} Ktn` : `${fmtInt(o.totalPcs)} PCS`}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-surface-muted overflow-hidden ml-7">
                  <div
                    className="report-bar-grow h-full rounded-full"
                    style={{
                      width: `${Math.max(4, (o.totalPcs / maxRepeatPcs) * 100)}%`,
                      background: 'linear-gradient(90deg, #15803D 0%, #4ADE80 100%)',
                      ['--reveal-delay' as string]: `${220 + idx * 65}ms`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 3D Extruded Channel Mix Donut */}
        <div
          className="report-reveal report-card-3d lg:col-span-4 bg-surface rounded-2xl border border-hairline p-6 flex flex-col justify-between"
          style={{ ['--reveal-delay' as string]: '300ms' }}
        >
          <div>
            <h2 className="font-display text-lg font-bold text-ink">Komposisi Kanal 3D</h2>
            <p className="text-xs text-ink-muted">Klik irisan donat 3D untuk melihat kontribusi kanal</p>
          </div>
          {channelDonutData.length > 0 && (
            <>
              <div className="my-2">
                <Donut3DChart
                  data={channelDonutData}
                  centerValue={channelTotalPcs > 0 ? fmtCompact(channelTotalPcs) : '0'}
                  centerLabel="Total PCS"
                  depth={20}
                  height={200}
                  unitLabel="PCS"
                  enableClickInfo
                  onSliceSelect={setSelectedChannel}
                />
              </div>
              {selectedChannel?.insight && (
                <div className="mb-3 rounded-xl bg-accent-soft border border-accent-border px-3 py-2 text-[11px] text-ink-soft leading-relaxed">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <span className="font-bold text-ink inline-flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: selectedChannel.color }}
                      />
                      {selectedChannel.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedChannel(null)}
                      className="text-[10px] font-semibold text-accent-text hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                  {selectedChannel.insight}
                </div>
              )}
              <div className="space-y-2 pt-3 border-t border-divider">
                {metrics.channelSplit.map((c, idx) => (
                  <div key={c.label} className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-ink">
                      <span
                        className="w-2.5 h-2.5 rounded-sm"
                        style={{ backgroundColor: channelColors[idx % channelColors.length] }}
                      />
                      {c.label}
                    </span>
                    <span className="font-num font-bold text-ink">
                      {channelTotalPcs > 0 ? fmtPct((c.pcs / channelTotalPcs) * 100, 1) : '—'}{' '}
                      <span className="font-normal text-ink-muted">({c.outlet})</span>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Dormant Priority Action Cards (NO TABLE!) */}
      <div
        className="report-reveal bg-surface rounded-2xl border border-hairline p-6"
        style={{ ['--reveal-delay' as string]: '340ms' }}
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[#DC2626]" />
              <h2 className="font-display text-lg font-bold text-ink">
                Target Reaktivasi Outlet Dormant
              </h2>
            </div>
            <p className="text-xs text-ink-muted mt-0.5">
              Daftar pantau {fmtInt(classifiedDormant.length)} outlet bernilai tinggi dengan aturan{' '}
              <span className="font-semibold text-ink">{activePolicyOpt.label}</span> ({activePolicyOpt.shortRule})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Tier Status Filter */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-canvas rounded-lg">
              {(
                [
                  { id: 'all', label: 'Semua', count: classifiedDormant.length },
                  { id: 'dormant', label: 'Dormant', count: tierCounts.dormant },
                  { id: 'slow', label: 'Slow / Pantau', count: tierCounts.slow },
                  { id: 'inactive', label: 'Pasif Lama', count: tierCounts.inactive },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTierFilter(t.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    tierFilter === t.id
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {t.label}{' '}
                  <span className="font-num text-[11px] opacity-75">({t.count})</span>
                </button>
              ))}
            </div>

            {/* Priority Filter */}
            <div className="flex items-center gap-1 p-1 bg-canvas rounded-lg">
              {(['all', 'TINGGI', 'SEDANG', 'RENDAH'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDormantFilter(lvl)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    dormantFilter === lvl
                      ? 'bg-accent text-on-accent shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {lvl === 'all' ? 'Prioritas: Semua' : lvl.charAt(0) + lvl.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredDormant.length === 0 ? (
          <div className="rounded-xl border border-dashed border-hairline bg-surface-soft px-6 py-10 text-center">
            <p className="text-sm font-semibold text-ink">
              Tidak ada outlet pada kombinasi status dan prioritas ini
            </p>
            <p className="text-xs text-ink-muted mt-1">
              Coba ganti aturan dormant atau tampilkan seluruh status pantau.
            </p>
            <button
              type="button"
              onClick={() => {
                setTierFilter('all');
                setDormantFilter('all');
              }}
              className="mt-4 px-4 py-1.5 rounded-lg bg-surface border border-hairline text-xs font-semibold text-accent-text hover:bg-accent-soft transition-colors cursor-pointer"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredDormant.map(({ item: d, status }) => {
              const priorityLabel = d.prioritas.charAt(0) + d.prioritas.slice(1).toLowerCase();
              const barWidth =
                d.prioritas === 'TINGGI' ? '100%' : d.prioritas === 'SEDANG' ? '64%' : '35%';
              return (
                <div
                  key={d.idOutlet}
                  className="report-card-3d rounded-xl border border-hairline bg-surface-soft p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
                      <span className="font-bold truncate" style={{ color: status.accentHex }}>
                        {status.tierLabel} · {status.idleMonths} bln lalu
                      </span>
                      <span className="text-ink-muted shrink-0">Akhir: {d.bulanTerakhir}</span>
                    </div>
                    <h3 className="text-sm font-bold text-ink leading-snug">{d.namaOutlet}</h3>
                    <p className="text-[11px] text-ink-muted mt-0.5">
                      {d.kota} · {d.tipe} · Prioritas {priorityLabel}
                    </p>
                    <p className="text-[11px] text-ink-soft mt-1.5 leading-snug">
                      {status.actionHint}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <div className="h-1.5 rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="report-bar-grow h-full rounded-full"
                        style={{
                          width: barWidth,
                          backgroundColor: status.accentHex,
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-ink-soft truncate pr-2">Sales: {d.sales}</span>
                      <span className="stat-val-3d font-num font-bold text-ink shrink-0">
                        {unit === 'karton'
                          ? `${fmtDec(d.totalKarton, 1)} Ktn`
                          : `${fmtCompact(d.totalPcs)} PCS`}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <p className="text-[11px] text-ink-muted mt-4 pt-3 border-t border-divider">
          Lama tidak order dihitung otomatis dari bulan transaksi terbaru ({latestMonthNo}/{latestYear}). Saat file Excel lintas tahun diunggah, status <span className="font-semibold text-ink-soft">Pasif Lama (≥12 bln)</span> akan otomatis terdeteksi akurat.
        </p>
      </div>
    </div>
  );
}
