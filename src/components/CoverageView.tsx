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
import { AlertTriangle, MapPin, Box, BarChart3 } from 'lucide-react';
import { CombinedViewMetrics } from '../lib/analytics';
import { DisplayUnit, PduId } from '../types/data';
import { fmtCompact, fmtDec, fmtInt, fmtPct, unitSuffix } from '../lib/format';
import IndonesiaMap3D from './IndonesiaMap3D';
import { AnimatedNumber } from './Chart3DVisuals';
import InteractiveColumn3D, { Column3DDatum } from './InteractiveColumn3D';

interface CoverageViewProps {
  metrics: CombinedViewMetrics;
  unit: DisplayUnit;
  onOpenUpload: (pduId?: PduId) => void;
}

type CoverageFilter = 'all' | 'low' | 'mid' | 'high' | 'anomaly';

export default function CoverageView({ metrics, unit, onOpenUpload }: CoverageViewProps) {
  const [filter, setFilter] = useState<CoverageFilter>('all');
  const [selectedProv, setSelectedProv] = useState<string>('all');
  const [cityChartView, setCityChartView] = useState<'3d' | '2d'>('3d');
  const suffix = unitSuffix(unit);

  const provinces = useMemo(
    () => Array.from(new Set(metrics.cities.map((c) => c.provinsi))),
    [metrics.cities]
  );

  const filteredCities = useMemo(() => {
    return metrics.cities
      .filter((c) => selectedProv === 'all' || c.provinsi === selectedProv)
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
        label: 'Luar Resmi',
      };
    if (pct > 100)
      return {
        bg: 'bg-[#EFF6FF] dark:bg-blue-950/45',
        border: 'border-[#3B82F6] dark:border-blue-500/60',
        text: 'text-[#1D4ED8] dark:text-blue-300',
        label: '>100% Cek Master',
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

  if (metrics.cities.length === 0) {
    return (
      <div className="report-reveal bg-surface rounded-2xl border border-hairline p-12 text-center">
        <MapPin className="w-8 h-8 text-accent-text mx-auto mb-3" />
        <h2 className="font-display text-xl font-bold text-ink">
          Belum ada data wilayah untuk filter ini
        </h2>
        <p className="text-sm text-ink-muted mt-1 max-w-md mx-auto">
          Upload file Excel transaksi PDU (Binaya, Bouty, Parama, atau DJS) untuk menampilkan peta infografis cakupan kota dan availability produk.
        </p>
        <button
          type="button"
          onClick={() => onOpenUpload()}
          className="mt-5 px-5 py-2.5 rounded-lg bg-hero text-white text-sm font-semibold hover:bg-accent transition-colors cursor-pointer"
        >
          Upload Excel Wilayah
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="report-reveal flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Peta Cakupan & Availability Wilayah
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Visualisasi peta 3D & kotak per kota — merah perlu penetrasi, hijau sudah kuat, biru melebihi data resmi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-surface border border-hairline rounded-lg">
          {[
            { id: 'all', label: `Semua (${stats.totalKota})` },
            { id: 'low', label: `Rendah (${stats.low})` },
            { id: 'mid', label: `Sedang (${stats.mid})` },
            { id: 'high', label: `Kuat (${stats.high})` },
            { id: 'anomaly', label: `Cek / Luar (${stats.anomaly + stats.noResmi})` },
          ].map((btn) => (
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
      </div>

      {/* 3D Extruded Indonesia Distribution Map */}
      <div className="report-reveal" style={{ ['--reveal-delay' as string]: '80ms' }}>
        <IndonesiaMap3D
          cities={metrics.cities}
          unit={unit}
          selectedProvince={selectedProv}
          onSelectProvince={setSelectedProv}
        />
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
          <p className="text-xs text-accent-text font-medium">Penetrasi Kuat (≥65%)</p>
          <p className="stat-val-3d font-num text-2xl font-bold text-accent-text mt-1">
            <AnimatedNumber value={stats.high} />
          </p>
        </div>
        <div
          className="report-reveal report-card-3d bg-surface rounded-xl border border-hairline p-4"
          style={{ ['--reveal-delay' as string]: '120ms' }}
        >
          <p className="text-xs text-[#DC2626] font-medium">Perlu Garapan (&lt;30%)</p>
          <p className="stat-val-3d font-num text-2xl font-bold text-[#DC2626] mt-1">
            <AnimatedNumber value={stats.low} />
          </p>
        </div>
        <div
          className="report-reveal report-card-3d bg-surface rounded-xl border border-hairline p-4"
          style={{ ['--reveal-delay' as string]: '180ms' }}
        >
          <p className="text-xs text-[#1D4ED8] font-medium">Melebihi Outlet Resmi</p>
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
              <Box className="w-3.5 h-3.5" /> Skyline 3D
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
            Grid Cakupan & Availability Produk per Kota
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

        {stats.anomaly > 0 && (
          <div className="mt-5 pt-4 border-t border-divider flex items-center gap-2 text-xs text-[#1D4ED8]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Kota dengan cakupan &gt;100% menunjukkan ada outlet aktif bertransaksi yang belum masuk di daftar Master Outlet Resmi.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
