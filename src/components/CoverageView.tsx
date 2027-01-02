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
import { AlertTriangle, MapPin, Box, BarChart3, CheckCircle2, CircleDashed, Upload } from 'lucide-react';
import { CombinedViewMetrics } from '../lib/analytics';
import { PDU_MAP, PDU_PROFILES } from '../data/masterData';
import { DisplayUnit, PduDataset, PduId } from '../types/data';
import { fmtCompact, fmtDec, fmtInt, fmtPct, unitSuffix } from '../lib/format';
import IndonesiaMap3D from './IndonesiaMap3D';
import DistributorFocusMap3D from './DistributorFocusMap3D';
import { AnimatedNumber } from './Chart3DVisuals';
import InteractiveColumn3D, { Column3DDatum } from './InteractiveColumn3D';

interface CoverageViewProps {
  metrics: CombinedViewMetrics;
  datasets: Record<PduId, PduDataset>;
  unit: DisplayUnit;
  selectedPdu: PduId | 'all';
  onSelectPdu: (pdu: PduId | 'all') => void;
  onOpenUpload: (pduId?: PduId) => void;
  presentationMode?: boolean;
}

type CoverageFilter = 'all' | 'low' | 'mid' | 'high' | 'anomaly';

interface PduCoverageCardSummary {
  id: PduId | 'all';
  label: string;
  regionLabel: string;
  color: string;
  outletResmi: number;
  outletAktif: number;
  outletGap: number;
  availabilityPct: number | null;
  cityCount: number;
  provCoveredCount: number;
  hasSalesData: boolean;
  hasMasterResmi: boolean;
}

export default function CoverageView({
  metrics,
  datasets,
  unit,
  selectedPdu,
  onSelectPdu,
  onOpenUpload,
  presentationMode = false,
}: CoverageViewProps) {
  const [filter, setFilter] = useState<CoverageFilter>('all');
  const [selectedProv, setSelectedProv] = useState<string>('all');
  const [cityChartView, setCityChartView] = useState<'3d' | '2d'>('3d');
  const suffix = unitSuffix(unit);

  useEffect(() => {
    setSelectedProv('all');
    setFilter('all');
  }, [selectedPdu]);

  const pduCards = useMemo<PduCoverageCardSummary[]>(() => {
    const perPdu: PduCoverageCardSummary[] = PDU_PROFILES.map((p) => {
      const ds = datasets[p.id];
      const cityOutletSum = ds.cities.reduce((sum, c) => sum + c.totalOutlet, 0);
      const cityResmiSum = ds.cities.reduce((sum, c) => sum + c.outletResmi, 0);
      const outletResmi = ds.outletResmi > 0 ? ds.outletResmi : cityResmiSum;
      const outletAktif = ds.totalOutletTransaksi > 0 ? ds.totalOutletTransaksi : cityOutletSum;
      const hasMasterResmi = outletResmi > 0;
      const availabilityPct = hasMasterResmi
        ? Number(((outletAktif / outletResmi) * 100).toFixed(1))
        : null;
      const provs = new Set(
        ds.cities.filter((c) => c.totalOutlet > 0 || c.totalPcs > 0).map((c) => c.provinsi.trim().toLowerCase())
      );
      return {
        id: p.id,
        label: p.shortName,
        regionLabel: p.regionLabel,
        color: p.color,
        outletResmi,
        outletAktif,
        outletGap: Math.max(0, outletResmi - outletAktif),
        availabilityPct,
        cityCount: ds.cities.length,
        provCoveredCount: provs.size,
        hasSalesData: ds.hasSalesData || ds.cities.length > 0,
        hasMasterResmi,
      };
    });

    const totalResmiAll = perPdu.reduce((s, x) => s + x.outletResmi, 0);
    const totalAktifWithResmi = perPdu.reduce(
      (s, x) => s + (x.hasMasterResmi ? x.outletAktif : 0),
      0
    );
    const totalAktifAll = perPdu.reduce((s, x) => s + x.outletAktif, 0);
    const allCities = PDU_PROFILES.flatMap((p) => datasets[p.id].cities);
    const allProvs = new Set(
      allCities.filter((c) => c.totalOutlet > 0 || c.totalPcs > 0).map((c) => c.provinsi.trim().toLowerCase())
    );

    const allCard: PduCoverageCardSummary = {
      id: 'all',
      label: 'Semua 5 PDU',
      regionLabel: 'Gabungan Nasional',
      color: '#14261E',
      outletResmi: totalResmiAll,
      outletAktif: totalAktifAll,
      outletGap: Math.max(0, totalResmiAll - totalAktifWithResmi),
      availabilityPct:
        totalResmiAll > 0
          ? Number(((totalAktifWithResmi / totalResmiAll) * 100).toFixed(1))
          : null,
      cityCount: allCities.length,
      provCoveredCount: allProvs.size,
      hasSalesData: allCities.length > 0,
      hasMasterResmi: totalResmiAll > 0,
    };

    return [allCard, ...perPdu];
  }, [datasets]);

  const activePduProfile = selectedPdu !== 'all' ? PDU_MAP[selectedPdu] : null;
  const activePduSummary = useMemo(
    () => pduCards.find((c) => c.id === selectedPdu) ?? pduCards[0],
    [pduCards, selectedPdu]
  );

  // Build covered vs uncovered province breakdown for the selected distributor
  const activePduProvinceStatus = useMemo(() => {
    if (!activePduProfile) return [];
    const map = new Map<string, { name: string; outlet: number; resmi: number; official: boolean }>();
    for (const officialProv of activePduProfile.provinces) {
      map.set(officialProv.trim().toLowerCase(), {
        name: officialProv,
        outlet: 0,
        resmi: 0,
        official: true,
      });
    }
    for (const c of metrics.cities) {
      const key = c.provinsi.trim().toLowerCase();
      const existing = map.get(key) ?? {
        name: c.provinsi,
        outlet: 0,
        resmi: 0,
        official: false,
      };
      existing.outlet += c.totalOutlet;
      existing.resmi += c.outletResmi;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.outlet - a.outlet);
  }, [activePduProfile, metrics.cities]);

  const provinces = useMemo(
    () => Array.from(new Set(metrics.cities.map((c) => c.provinsi))),
    [metrics.cities]
  );

  const filteredCities = useMemo(() => {
    const targetProv = selectedProv.trim().toLowerCase();
    return metrics.cities
      .filter((c) => selectedProv === 'all' || c.provinsi.trim().toLowerCase() === targetProv)
      .filter((c) => {
        const pct = c.coveragePct;
        if (filter === 'all') return true;
        if (filter === 'low') return pct !== null && pct < 30;
        if (filter === 'mid') return pct !== null && pct >= 30 && pct < 65;
        if (filter === 'high') return pct !== null && pct >= 65 && pct <= 100;
        if (filter === 'anomaly') return (pct ?? 0) > 100 || pct === null;
        return true;
      })
      .sort((a, b) => (b.coveragePct ?? -1) - (a.coveragePct ?? -1));
  }, [metrics.cities, filter, selectedProv]);

  const topVolumeCities = useMemo(
    () =>
      [...metrics.cities]
        .sort((a, b) => b.totalPcs - a.totalPcs)
        .slice(0, 10)
        .map((c) => ({
          kota: c.kota.length > 8 ? `${c.kota.slice(0, 7)}…` : c.kota,
          fullKota: c.kota,
          provinsi: c.provinsi,
          outlet: c.totalOutlet,
          outletResmi: c.outletResmi,
          coveragePct: c.coveragePct,
          repeatPct: c.repeatPct,
          value: unit === 'karton' ? c.totalKarton : c.totalPcs,
        })),
    [metrics.cities, unit]
  );

  const threeCityData: Column3DDatum[] = useMemo(() => {
    const sumTop = topVolumeCities.reduce((a, b) => a + b.value, 0);
    return topVolumeCities.map((c, idx) => {
      const share = sumTop > 0 ? (c.value / sumTop) * 100 : 0;
      return {
        label: c.kota,
        fullLabel: `${c.fullKota} (${c.provinsi})`,
        highlight: idx === 0,
        values: { volume: c.value },
        meta: [
          { label: 'Porsi Top 10', value: fmtPct(share, 1), tone: 'teal' },
          { label: 'Outlet', value: `${fmtInt(c.outlet)}${c.outletResmi > 0 ? `/${fmtInt(c.outletResmi)}` : ''}`, tone: 'slate' },
          ...(c.coveragePct !== null
            ? [
                {
                  label: 'Cakupan',
                  value: fmtPct(c.coveragePct, 0),
                  tone: (c.coveragePct >= 65 ? 'teal' : c.coveragePct < 30 ? 'rose' : 'amber') as 'teal' | 'rose' | 'amber',
                },
              ]
            : []),
        ],
        insight: `${c.fullKota} berada di peringkat #${idx + 1} dengan ${fmtInt(c.outlet)} outlet aktif dan tingkat repeat order ${fmtPct(c.repeatPct, 1)}.`,
      };
    });
  }, [topVolumeCities]);

  const stats = useMemo(() => {
    const withResmi = metrics.cities.filter((c) => c.coveragePct !== null);
    return {
      totalKota: metrics.cities.length,
      high: withResmi.filter((c) => (c.coveragePct ?? 0) >= 65 && (c.coveragePct ?? 0) <= 100).length,
      mid: withResmi.filter((c) => (c.coveragePct ?? 0) >= 30 && (c.coveragePct ?? 0) < 65).length,
      low: withResmi.filter((c) => (c.coveragePct ?? 0) < 30).length,
      anomaly: metrics.cities.filter((c) => (c.coveragePct ?? 0) > 100).length,
      noResmi: metrics.cities.filter((c) => c.coveragePct === null).length,
    };
  }, [metrics.cities]);

  const getTileStyle = (pct: number | null) => {
    if (pct === null)
      return {
        bg: 'bg-[#F1F5F9] dark:bg-surface-muted',
        border: 'border-[#CBD5E1] dark:border-hairline',
        text: 'text-[#475569] dark:text-ink-soft',
        label: 'Di Luar Daftar',
      };
    if (pct > 100)
      return {
        bg: 'bg-[#EFF6FF] dark:bg-blue-950/45',
        border: 'border-[#3B82F6] dark:border-blue-500/60',
        text: 'text-[#1D4ED8] dark:text-blue-300',
        label: '>100% Cek Data',
      };
    if (pct >= 65)
      return { bg: 'bg-accent-soft', border: 'border-accent-text', text: 'text-accent-text', label: 'Kuat' };
    if (pct >= 30)
      return {
        bg: 'bg-[#FFFBEB] dark:bg-amber-950/40',
        border: 'border-[#D97706] dark:border-amber-500/55',
        text: 'text-[#B45309] dark:text-amber-300',
        label: 'Sedang',
      };
    return {
      bg: 'bg-[#FEF2F2] dark:bg-red-950/40',
      border: 'border-[#DC2626] dark:border-red-500/55',
      text: 'text-[#B91C1C] dark:text-red-300',
      label: 'Rendah',
    };
  };

  const getAvailColor = (pct: number | null) => {
    if (pct === null) return 'bg-surface-muted text-ink-muted';
    if (pct === 0) return 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-red-950/50 dark:text-red-300';
    if (pct < 20) return 'bg-[#FFEDD5] text-[#C2410C] dark:bg-orange-950/50 dark:text-orange-300';
    if (pct < 45) return 'bg-[#FEF3C7] text-[#B45309] dark:bg-amber-950/50 dark:text-amber-300';
    if (pct < 70) return 'bg-[#CCFBF1] text-accent-text dark:bg-accent-soft dark:text-accent-text';
    return 'bg-accent text-on-accent';
  };

  const getBarTone = (pct: number | null) => {
    if (pct === null) return '#94A3B8';
    if (pct >= 65) return '#0F766E';
    if (pct >= 30) return '#D97706';
    return '#DC2626';
  };

  const renderDistributorSelector = () => (
    <section
      aria-label="Pilih distributor untuk melihat cakupan wilayah"
      className="report-reveal space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            Pilih Distributor untuk Cek Jangkauan Wilayah
          </h2>
        </div>
        {selectedPdu !== 'all' && (
          <button
            type="button"
            onClick={() => onSelectPdu('all')}
            className="text-xs font-semibold text-accent-text hover:underline cursor-pointer"
          >
            Reset ke Semua 5 PDU
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {pduCards.map((card) => {
          const isActive = selectedPdu === card.id;
          const pctWidth =
            card.availabilityPct !== null
              ? Math.min(100, Math.max(4, card.availabilityPct))
              : 0;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onSelectPdu(card.id)}
              className={`text-left rounded-xl border p-3 transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                isActive
                  ? 'bg-hero border-hero text-white shadow-md'
                  : 'bg-surface border-hairline text-ink hover:border-accent-text/60'
              }`}
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: isActive
                        ? card.id === 'all'
                          ? '#4ADE80'
                          : '#6EE7B7'
                        : card.color,
                    }}
                  />
                  <span className="font-display text-xs font-bold truncate">
                    {card.label}
                  </span>
                </div>
                <p
                  className={`text-[10px] leading-tight truncate ${
                    isActive ? 'text-emerald-100/75' : 'text-ink-muted'
                  }`}
                >
                  {card.regionLabel}
                </p>
              </div>

              <div className="space-y-1">
                {card.hasMasterResmi ? (
                  <>
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="font-num text-base font-extrabold leading-none">
                        {fmtPct(card.availabilityPct ?? 0, 1)}
                      </span>
                      <span
                        className={`text-[10px] font-num ${
                          isActive ? 'text-emerald-100/80' : 'text-ink-muted'
                        }`}
                      >
                        {fmtInt(card.outletAktif)}/{fmtInt(card.outletResmi)}
                      </span>
                    </div>
                    <div
                      className={`h-1.5 rounded-full overflow-hidden ${
                        isActive ? 'bg-white/20' : 'bg-surface-muted'
                      }`}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pctWidth}%`,
                          backgroundColor: isActive ? '#4ADE80' : getBarTone(card.availabilityPct),
                        }}
                      />
                    </div>
                  </>
                ) : card.hasSalesData ? (
                  <p
                    className={`text-[10px] font-medium leading-tight ${
                      isActive ? 'text-amber-200' : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {fmtInt(card.outletAktif)} outlet · Belum ada Master
                  </p>
                ) : (
                  <p
                    className={`text-[10px] font-medium leading-tight ${
                      isActive ? 'text-emerald-100/65' : 'text-ink-muted'
                    }`}
                  >
                    Belum upload penjualan
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Focused availability & province coverage summary when a specific PDU is picked */}
      {activePduProfile && (
        <div className="rounded-xl bg-surface border border-hairline p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                Distributor Dipilih
              </p>
              <p className="font-display text-sm font-bold text-ink">
                {activePduProfile.nama}
              </p>
              <p className="text-[11px] text-ink-muted">{activePduProfile.regionLabel}</p>
            </div>

            {activePduSummary.hasMasterResmi ? (
              <>
                <div>
                  <p className="text-[10px] text-ink-muted">Toko Terjangkau</p>
                  <p
                    className="font-num text-xl font-extrabold leading-tight"
                    style={{ color: getBarTone(activePduSummary.availabilityPct) }}
                  >
                    {fmtPct(activePduSummary.availabilityPct ?? 0, 1)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-ink-muted">Toko Aktif / Resmi</p>
                  <p className="font-num text-sm font-bold text-ink">
                    {fmtInt(activePduSummary.outletAktif)} / {fmtInt(activePduSummary.outletResmi)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-ink-muted">Belum Dijangkau</p>
                  <p className="font-num text-sm font-bold text-[#DC2626]">
                    {fmtInt(activePduSummary.outletGap)} toko
                  </p>
                </div>
              </>
            ) : (
              <div>
                <p className="text-[10px] text-ink-muted">Status Daftar Toko Resmi</p>
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                  {activePduSummary.hasSalesData
                    ? `${fmtInt(activePduSummary.outletAktif)} toko aktif — upload Daftar Toko Resmi agar persentase jangkauan muncul`
                    : 'Upload file Excel distributor ini untuk menghitung persentase toko terjangkau'}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {activePduProvinceStatus.map((ps) => {
              const covered = ps.outlet > 0;
              const isProvActive =
                selectedProv !== 'all' &&
                selectedProv.trim().toLowerCase() === ps.name.trim().toLowerCase();
              return (
                <button
                  key={ps.name}
                  type="button"
                  disabled={!covered}
                  onClick={() => {
                    if (!covered) return;
                    setSelectedProv(isProvActive ? 'all' : ps.name);
                  }}
                  title={
                    covered
                      ? `Klik untuk zoom ke ${ps.name} & lihat availability per kota`
                      : 'Belum ada transaksi di provinsi ini'
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                    isProvActive
                      ? 'bg-hero border-hero text-white shadow-sm cursor-pointer'
                      : covered
                      ? 'bg-accent-soft/70 border-accent-border text-accent-text hover:bg-accent hover:text-on-accent cursor-pointer'
                      : 'bg-[#FEF2F2] dark:bg-red-950/35 border-[#FECACA] dark:border-red-500/40 text-[#B91C1C] dark:text-red-300 cursor-default'
                  }`}
                >
                  {covered ? (
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                  ) : (
                    <CircleDashed className="w-3 h-3 shrink-0" />
                  )}
                  <span>{ps.name}</span>
                  <span className="font-num font-bold">
                    {covered ? `(${fmtInt(ps.outlet)})` : '(0)'}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => onOpenUpload(activePduProfile.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-surface-muted hover:bg-hairline text-ink transition-colors cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              Excel {activePduProfile.shortName}
            </button>
          </div>
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      <div className="report-reveal flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Peta Jangkauan &amp; Ketersediaan Wilayah
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            {activePduProfile
              ? `Peta detail per kota khusus ${activePduProfile.nama} (${activePduProfile.regionLabel})`
              : 'Peta 3D Indonesia — klik nama distributor untuk melihat detail per kota'}
          </p>
        </div>

        {metrics.cities.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 p-1 bg-surface border border-hairline rounded-lg">
            {[
              { id: 'all', label: `Semua (${stats.totalKota})`, count: stats.totalKota },
              { id: 'low', label: `Rendah (${stats.low})`, count: stats.low },
              { id: 'mid', label: `Sedang (${stats.mid})`, count: stats.mid },
              { id: 'high', label: `Kuat (${stats.high})`, count: stats.high },
              {
                id: 'anomaly',
                label: `Cek / Luar (${stats.anomaly + stats.noResmi})`,
                count: presentationMode ? 0 : stats.anomaly + stats.noResmi,
              },
            ]
              .filter((btn) => btn.id === 'all' || btn.count > 0)
              .map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id as CoverageFilter)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === btn.id ? 'bg-hero text-white' : 'text-ink-soft hover:text-ink'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 5-Distributor Quick Selector + Availability Resmi vs PDU */}
      {renderDistributorSelector()}

      {metrics.cities.length === 0 ? (
        <div className="report-reveal bg-surface rounded-2xl border border-hairline p-12 text-center">
          <MapPin className="w-8 h-8 text-accent-text mx-auto mb-3" />
          <h2 className="font-display text-xl font-bold text-ink">
            {activePduProfile
              ? `Belum ada data wilayah untuk ${activePduProfile.nama}`
              : 'Belum ada data wilayah untuk filter ini'}
          </h2>
          <p className="text-sm text-ink-muted mt-1 max-w-md mx-auto">
            {activePduProfile
              ? `Upload file Excel penjualan & Daftar Toko Resmi ${activePduProfile.nama} agar peta kota dan persentase jangkauan muncul otomatis.`
              : 'Upload file Excel penjualan distributor (Binaya, Bouty, Parama, atau DJS) untuk menampilkan peta jangkauan kota.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenUpload(activePduProfile?.id)}
              className="px-5 py-2.5 rounded-lg bg-hero text-white text-sm font-semibold hover:bg-accent transition-colors cursor-pointer"
            >
              Upload Excel {activePduProfile ? activePduProfile.shortName : 'Wilayah'}
            </button>
            {activePduProfile && (
              <button
                type="button"
                onClick={() => onSelectPdu('all')}
                className="px-4 py-2.5 rounded-lg border border-hairline text-ink text-sm font-semibold hover:border-accent-text transition-colors cursor-pointer"
              >
                Lihat Semua 5 PDU
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* 3D Indonesia Map for Semua 5 PDU, Atlas Focus & City-Slice Map for single Distributor */}
          <div className="report-reveal" style={{ ['--reveal-delay' as string]: '80ms' }}>
            {activePduProfile ? (
              <DistributorFocusMap3D
                scopeLabel={activePduProfile.shortName}
                cities={metrics.cities}
                unit={unit}
                selectedProvince={selectedProv}
                onSelectProvince={setSelectedProv}
              />
            ) : (
              <IndonesiaMap3D
                cities={metrics.cities}
                unit={unit}
                selectedProvince={selectedProv}
                onSelectProvince={setSelectedProv}
              />
            )}
          </div>

      {/* Animated Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="report-reveal report-card-3d bg-surface rounded-xl border border-hairline p-4">
          <p className="text-xs text-ink-muted">Kota / Kabupaten</p>
          <p className="stat-val-3d font-num text-2xl font-bold text-ink mt-1">
            <AnimatedNumber value={stats.totalKota} />
          </p>
        </div>
        <div
          className="report-reveal report-card-3d bg-surface rounded-xl border border-hairline p-4"
          style={{ ['--reveal-delay' as string]: '60ms' }}
        >
          <p className="text-xs text-accent-text font-medium">Jangkauan Kuat (≥65%)</p>
          <p className="stat-val-3d font-num text-2xl font-bold text-accent-text mt-1">
            <AnimatedNumber value={stats.high} />
          </p>
        </div>
        <div
          className="report-reveal report-card-3d bg-surface rounded-xl border border-hairline p-4"
          style={{ ['--reveal-delay' as string]: '120ms' }}
        >
          <p className="text-xs text-[#DC2626] font-medium">Perlu Diperkuat (&lt;30%)</p>
          <p className="stat-val-3d font-num text-2xl font-bold text-[#DC2626] mt-1">
            <AnimatedNumber value={stats.low} />
          </p>
        </div>
        <div
          className="report-reveal report-card-3d bg-surface rounded-xl border border-hairline p-4"
          style={{ ['--reveal-delay' as string]: '180ms' }}
        >
          <p className="text-xs text-[#1D4ED8] font-medium">Melebihi Daftar Toko Resmi</p>
          <p className="stat-val-3d font-num text-2xl font-bold text-[#1D4ED8] mt-1">
            <AnimatedNumber value={stats.anomaly} />
          </p>
        </div>
      </div>

      {/* Province Filter */}
      {provinces.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-ink-muted mr-1">Provinsi:</span>
          {['all', ...provinces].map((prov) => (
            <button
              key={prov}
              type="button"
              onClick={() => setSelectedProv(prov)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                selectedProv === prov
                  ? 'bg-accent text-on-accent'
                  : 'bg-surface border border-hairline text-ink-soft hover:text-ink'
              }`}
            >
              {prov === 'all' ? 'Semua' : prov}
            </button>
          ))}
        </div>
      )}

      {/* Top 10 Volume Cities: 3D Skyline vs 2D Horizontal Bar */}
      <div className="report-reveal space-y-3" style={{ ['--reveal-delay' as string]: '180ms' }}>
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              Top 10 Kota Penyumbang Volume ({suffix})
            </h2>
            <p className="text-xs text-ink-muted">
              Distribusi konsentrasi penjualan tertinggi — kota nomor 1 disorot emas
            </p>
          </div>
          <div className="flex items-center gap-0.5 p-1 bg-surface border border-hairline rounded-lg">
            <button
              type="button"
              onClick={() => setCityChartView('3d')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                cityChartView === '3d' ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Box className="w-3.5 h-3.5" /> Grafik 3D
            </button>
            <button
              type="button"
              onClick={() => setCityChartView('2d')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                cityChartView === '2d' ? 'bg-hero text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> 2D
            </button>
          </div>
        </div>

        {cityChartView === '3d' ? (
          <div data-chart-stage="true">
            <InteractiveColumn3D
              data={threeCityData}
              series={[{ key: 'volume', label: `Volume (${suffix})`, color: '#0F766E' }]}
              mode="grouped"
              unitLabel={suffix}
              isDecimal={unit === 'karton'}
              height={270}
              subtitle="Klik gedung kota 3D untuk melihat porsi volume, cakupan & repeat order"
            />
          </div>
        ) : (
          <div className="bg-surface rounded-2xl border border-hairline p-6">
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topVolumeCities} layout="vertical" margin={{ top: 0, right: 20, left: 20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: '#64756D' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => fmtCompact(v)}
                  />
                  <YAxis
                    type="category"
                    dataKey="fullKota"
                    width={100}
                    tick={{ fontSize: 11, fill: '#14261E', fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(v: unknown) => [
                      `${unit === 'karton' ? fmtDec(Number(v), 2) : fmtInt(Number(v))} ${suffix}`,
                      'Volume',
                    ]}
                    contentStyle={{
                      backgroundColor: '#14261E',
                      border: 'none',
                      borderRadius: '8px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="value" fill="#0F766E" radius={[0, 6, 6, 0]} barSize={18} animationDuration={760} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* Infographic City Tile Map (NO TABLE!) */}
      <div
        className="report-reveal bg-surface rounded-2xl border border-hairline p-6"
        style={{ ['--reveal-delay' as string]: '220ms' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <h2 className="font-display text-lg font-bold text-ink">
            Daftar Jangkauan &amp; Ketersediaan Produk per Kota
          </h2>
          <div className="flex items-center gap-3 text-[11px] text-ink-muted">
            <span>KSD = Kapsida</span>
            <span>·</span>
            <span>KHS = Kapsida HS</span>
            <span>·</span>
            <span>NTS = Nitasan</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {filteredCities.map((c, idx) => {
            const tile = getTileStyle(c.coveragePct);
            const barWidth = c.coveragePct === null ? 100 : Math.min(100, Math.max(4, c.coveragePct));
            return (
              <div
                key={`${c.pduId}-${c.provinsi}-${c.kota}`}
                className={`report-card-3d rounded-xl border p-4 ${tile.bg} ${tile.border} flex flex-col justify-between gap-3`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-ink truncate">{c.kota}</h3>
                    <p className="text-[11px] text-ink-soft">{c.provinsi}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`font-num text-lg font-bold leading-none ${tile.text}`}>
                      {c.coveragePct !== null ? fmtPct(c.coveragePct, 0) : '—'}
                    </p>
                    <p className={`text-[10px] font-medium mt-0.5 ${tile.text}`}>{tile.label}</p>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] text-ink-soft mb-1">
                    <span className="font-num font-semibold">
                      {c.totalOutlet}
                      {c.outletResmi > 0 ? ` / ${c.outletResmi} outlet` : ' outlet'}
                    </span>
                    <span className="font-num font-semibold">
                      {unit === 'karton' ? `${fmtDec(c.totalKarton, 1)} Ktn` : `${fmtCompact(c.totalPcs)} PCS`}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/80 overflow-hidden">
                    <div
                      className="report-bar-grow h-full rounded-full"
                      style={{
                        width: `${barWidth}%`,
                        backgroundColor:
                          c.coveragePct === null
                            ? '#64748B'
                            : c.coveragePct > 100
                            ? '#1D4ED8'
                            : c.coveragePct >= 65
                            ? '#0F766E'
                            : c.coveragePct >= 30
                            ? '#D97706'
                            : '#DC2626',
                        ['--reveal-delay' as string]: `${Math.min(480, 120 + idx * 25)}ms`,
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-black/5">
                  <div className={`rounded-md py-1 px-1.5 text-center ${getAvailColor(c.ksdPct)}`}>
                    <p className="text-[9px] font-semibold opacity-80">KSD</p>
                    <p className="font-num text-[11px] font-bold">
                      {c.ksdPct !== null ? `${fmtDec(c.ksdPct, 0)}%` : `${c.ksdOutlet}`}
                    </p>
                  </div>
                  <div className={`rounded-md py-1 px-1.5 text-center ${getAvailColor(c.khsPct)}`}>
                    <p className="text-[9px] font-semibold opacity-80">KHS</p>
                    <p className="font-num text-[11px] font-bold">
                      {c.khsPct !== null ? `${fmtDec(c.khsPct, 0)}%` : `${c.khsOutlet}`}
                    </p>
                  </div>
                  <div className={`rounded-md py-1 px-1.5 text-center ${getAvailColor(c.ntsPct)}`}>
                    <p className="text-[9px] font-semibold opacity-80">NTS</p>
                    <p className="font-num text-[11px] font-bold">
                      {c.ntsPct !== null ? `${fmtDec(c.ntsPct, 0)}%` : `${c.ntsOutlet}`}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {stats.anomaly > 0 && !presentationMode && (
          <div className="mt-5 pt-4 border-t border-divider flex items-center gap-2 text-xs text-[#1D4ED8]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Kota dengan persentase &gt;100% menandakan ada toko yang sudah belanja tetapi belum masuk di Daftar Toko Resmi.
            </span>
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
}
