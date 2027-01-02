import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Compass,
  MapPinOff,
  Search,
  Sparkles,
  Target,
  Upload,
} from 'lucide-react';
import { DisplayUnit, NavTab, PduDataset, PduId } from '../types/data';
import { PDU_PROFILES } from '../data/masterData';
import { fmtCompact, fmtDec, fmtInt, fmtPct } from '../lib/format';
import {
  computeRegionalPriorityReport,
  detectUnfilledTerritories,
  ProvincePriorityItem,
  REGION_LABELS,
} from '../lib/regionalPriority';
import { IslandRegion } from '../data/indonesiaMapData';
import { AnimatedNumber } from './Chart3DVisuals';
import PriorityOpportunityMap from './PriorityOpportunityMap';
import UnfilledTerritoryRadar from './UnfilledTerritoryRadar';
import FollowUpControl from './FollowUpControl';

interface PriorityViewProps {
  datasets: Record<PduId, PduDataset>;
  unit: DisplayUnit;
  onSelectPduAndNavigate: (pdu: PduId | 'all', tab: NavTab) => void;
  onOpenUpload: (pduId?: PduId) => void;
  presentationMode?: boolean;
}

type PriorityWorkspaceTab = 'kota' | 'provinsi' | 'radar';
type ProvFilter = 'needs-distributor' | 'assigned-empty' | 'covered' | 'all';
type CityFilter = 'all' | 'kritis' | 'tinggi' | 'nts0' | 'anomaly';

const ISLAND_ORDER: IslandRegion[] = [
  'jawa',
  'sumatera',
  'kalimantan',
  'sulawesi',
  'balinusra',
  'malukupapua',
];

export default function PriorityView({
  datasets,
  unit,
  onSelectPduAndNavigate,
  onOpenUpload,
  presentationMode = false,
}: PriorityViewProps) {
  const report = useMemo(() => computeRegionalPriorityReport(datasets), [datasets]);
  const unfilledReport = useMemo(() => detectUnfilledTerritories(datasets), [datasets]);

  const [workspaceTab, setWorkspaceTab] = useState<PriorityWorkspaceTab>('kota');
  const [provFilter, setProvFilter] = useState<ProvFilter>('needs-distributor');
  const [cityFilter, setCityFilter] = useState<CityFilter>('all');
  const [cityPduFilter, setCityPduFilter] = useState<PduId | 'all'>('all');
  const [cityQuery, setCityQuery] = useState('');
  const [showAllCities, setShowAllCities] = useState(false);
  const [radarFocus, setRadarFocus] = useState<{
    province: string;
    region: IslandRegion;
    token: number;
  } | null>(null);

  const handleFocusProvince = (province: string, region: IslandRegion) => {
    setWorkspaceTab('radar');
    setRadarFocus({ province, region, token: Date.now() });
    window.setTimeout(() => {
      document
        .getElementById('priority-workspace-tabs')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const filteredProvinces = useMemo(() => {
    if (provFilter === 'all') return report.provinces;
    if (provFilter === 'needs-distributor') return report.needsDistributorProvinces;
    if (provFilter === 'assigned-empty') return report.assignedEmptyProvinces;
    return report.provinces.filter((p) => p.status === 'covered');
  }, [report, provFilter]);

  const groupedProvinces = useMemo(() => {
    const map = new Map<IslandRegion, ProvincePriorityItem[]>();
    for (const island of ISLAND_ORDER) map.set(island, []);
    for (const prov of filteredProvinces) {
      const list = map.get(prov.region) ?? [];
      list.push(prov);
      map.set(prov.region, list);
    }
    return ISLAND_ORDER.map((region) => ({
      region,
      label: REGION_LABELS[region],
      items: map.get(region) ?? [],
    })).filter((g) => g.items.length > 0);
  }, [filteredProvinces]);

  const matchingCities = useMemo(() => {
    const q = cityQuery.trim().toLowerCase();
    return report.cities
      .filter((c) => cityPduFilter === 'all' || c.pduId === cityPduFilter)
      .filter((c) => {
        if (cityFilter === 'all') return true;
        if (cityFilter === 'kritis') return c.priorityTier === 'Kritis';
        if (cityFilter === 'tinggi') return c.priorityTier === 'Tinggi';
        if (cityFilter === 'nts0') return c.outletResmi >= 10 && c.ntsOutlet === 0;
        if (cityFilter === 'anomaly') return c.coveragePct !== null && c.coveragePct > 100;
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        return (
          c.kota.toLowerCase().includes(q) ||
          c.provinsi.toLowerCase().includes(q) ||
          c.pduShortName.toLowerCase().includes(q)
        );
      });
  }, [report.cities, cityPduFilter, cityFilter, cityQuery]);

  const filteredCities = useMemo(
    () => (showAllCities ? matchingCities.slice(0, 60) : matchingCities.slice(0, 10)),
    [matchingCities, showAllCities]
  );

  const getProvStyle = (status: ProvincePriorityItem['status']) => {
    if (status === 'needs-distributor') {
      return {
        card: 'bg-[#FEF2F2] dark:bg-red-950/35 border-[#DC2626]/40 hover:border-[#DC2626]',
        badge: 'bg-[#DC2626] text-white',
        badgeText: 'Butuh Distributor',
        accentText: 'text-[#B91C1C] dark:text-red-300',
      };
    }
    if (status === 'assigned-empty') {
      return {
        card: 'bg-[#FFFBEB] dark:bg-amber-950/35 border-[#D97706]/45 hover:border-[#D97706]',
        badge: 'bg-[#D97706] text-white',
        badgeText: 'Belum Ada Penjualan',
        accentText: 'text-[#B45309] dark:text-amber-300',
      };
    }
    if (status === 'assigned-no-data') {
      return {
        card: 'bg-[#FFFBEB] dark:bg-amber-950/30 border-[#D97706]/35 hover:border-[#D97706]',
        badge: 'bg-[#B45309] text-white',
        badgeText: 'Belum Upload',
        accentText: 'text-[#B45309] dark:text-amber-300',
      };
    }
    return {
      card: 'bg-accent-soft/60 border-accent-border hover:border-accent-text',
      badge: 'bg-accent text-on-accent',
      badgeText: 'Sudah Aktif',
      accentText: 'text-accent-text',
    };
  };

  const getCityTierStyle = (tier: string) => {
    if (tier === 'Kritis') {
      return 'bg-[#DC2626] text-white';
    }
    if (tier === 'Tinggi') {
      return 'bg-[#D97706] text-white';
    }
    if (tier === 'Cek Master') {
      return 'bg-[#1D4ED8] text-white';
    }
    if (tier === 'Optimal') {
      return 'bg-accent text-on-accent';
    }
    return 'bg-surface-muted text-ink-soft';
  };

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="report-reveal flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Wilayah Prioritas &amp; Area Kosong
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Rekomendasi dari gabungan 5 distributor: provinsi kosong yang perlu diisi distributor baru dan kota yang masih banyak toko belum belanja
          </p>
        </div>

        <button
          type="button"
          onClick={() => onSelectPduAndNavigate('all', 'meta-ads')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface border border-hairline text-xs font-semibold text-ink hover:border-accent-text hover:text-accent-text transition-colors cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-accent-text" />
          <span>Buka Rekomendasi Meta Ads</span>
        </button>
      </div>

      {/* Executive Summary Banner — Direct answer first */}
      <section className="report-reveal rounded-2xl bg-hero text-white p-6 shadow-md">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-3">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              <Compass className="w-3.5 h-3.5" />
              <span>Kesimpulan Gabungan 5 Distributor</span>
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold leading-snug">
              {report.executiveHeadline}
            </h2>
            <ul className="space-y-1.5 text-xs sm:text-sm text-emerald-50/90">
              {report.executiveActions.map((act, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="font-num font-bold text-emerald-300 shrink-0 mt-0.5">
                    {idx + 1}.
                  </span>
                  <span>{act}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-3">
            <div className="rounded-xl bg-white/10 border border-white/10 p-3.5">
              <p className="text-[10px] uppercase tracking-wider text-red-200 font-semibold">
                Belum Ada Distributor
              </p>
              <p className="font-num text-2xl font-extrabold text-red-300 mt-1">
                <AnimatedNumber value={report.needsDistributorCount} />
              </p>
              <p className="text-[11px] text-emerald-100/70 mt-0.5">
                dari {report.totalProvinces} prov.
              </p>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/10 p-3.5">
              <p className="text-[10px] uppercase tracking-wider text-amber-200 font-semibold">
                Ada Distributor · Kosong
              </p>
              <p className="font-num text-2xl font-extrabold text-amber-300 mt-1">
                <AnimatedNumber value={report.assignedEmptyProvinces.length} />
              </p>
              <p className="text-[11px] text-emerald-100/70 mt-0.5">
                belum ada penjualan
              </p>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/10 p-3.5 col-span-2 sm:col-span-1">
              <p className="text-[10px] uppercase tracking-wider text-emerald-200 font-semibold">
                Toko Belum Beli
              </p>
              <p className="font-num text-2xl font-extrabold text-emerald-300 mt-1">
                <AnimatedNumber value={report.totalOutletGap} />
              </p>
              <p className="text-[11px] text-emerald-100/70 mt-0.5">
                {report.criticalCityCount} kota prioritas tinggi
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Presentation-Ready Strategic Expansion & Empty Territory Map */}
      <PriorityOpportunityMap
        report={report}
        unfilledReport={unfilledReport}
        onSelectPduAndNavigate={onSelectPduAndNavigate}
        onOpenUpload={onOpenUpload}
        onFocusProvince={handleFocusProvince}
      />

      {/* Single-View Workspace Tab Bar */}
      <div
        id="priority-workspace-tabs"
        className="flex flex-wrap items-center gap-1.5 p-1.5 bg-surface border border-hairline rounded-2xl w-fit max-w-full"
      >
        {(
          [
            { id: 'kota', label: `Kota Prioritas (${report.cities.length})` },
            { id: 'provinsi', label: `Provinsi Kosong (${report.needsDistributorCount})` },
            { id: 'radar', label: 'Radar Area Kosong' },
          ] as { id: PriorityWorkspaceTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setWorkspaceTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              workspaceTab === tab.id
                ? 'bg-hero text-white shadow-xs'
                : 'text-ink-soft hover:text-ink hover:bg-canvas'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab: Radar Area Kosong */}
      {workspaceTab === 'radar' && (
        <UnfilledTerritoryRadar
          datasets={datasets}
          onSelectPduAndNavigate={onSelectPduAndNavigate}
          onOpenUpload={onOpenUpload}
          externalFocus={radarFocus}
        />
      )}

      {/* Tab: 38 Provinces Map of Empty Territories needing Distributors */}
      {workspaceTab === 'provinsi' && (
      <section className="report-reveal bg-surface rounded-2xl border border-hairline p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
              <MapPinOff className="w-5 h-5 text-[#DC2626]" />
              <span>Provinsi Kosong & Pengisian Distributor (38 Provinsi)</span>
            </h2>
            <p className="text-xs text-ink-muted mt-1">
              Lihat mana provinsi yang belum punya distributor (perlu cari distributor baru) dan mana yang sudah ada distributor tetapi belum ada penjualan
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-canvas border border-hairline rounded-lg">
            {[
              { id: 'needs-distributor', label: `Butuh Distributor (${report.needsDistributorCount})`, count: report.needsDistributorCount },
              { id: 'assigned-empty', label: `Belum Ada Penjualan (${report.assignedEmptyProvinces.length})`, count: report.assignedEmptyProvinces.length },
              { id: 'covered', label: `Aktif (${report.coveredProvinceCount})`, count: report.coveredProvinceCount },
              { id: 'all', label: `Semua (${report.totalProvinces})`, count: report.totalProvinces },
            ]
              .filter((tab) => tab.id === 'all' || tab.count > 0)
              .map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setProvFilter(tab.id as ProvFilter)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  provFilter === tab.id
                    ? tab.id === 'needs-distributor'
                      ? 'bg-[#DC2626] text-white'
                      : tab.id === 'assigned-empty'
                      ? 'bg-[#D97706] text-white'
                      : 'bg-hero text-white'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {groupedProvinces.length === 0 ? (
          <div className="rounded-xl border border-dashed border-hairline p-8 text-center text-sm text-ink-muted">
            Tidak ada provinsi pada kategori ini.
          </div>
        ) : (
          <div className="space-y-5">
            {groupedProvinces.map((group) => (
              <div key={group.region} className="space-y-2.5">
                <div className="flex items-center justify-between border-b border-divider pb-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-ink-soft">
                    {group.label}
                  </h3>
                  <span className="text-[11px] font-num font-semibold text-ink-muted">
                    {group.items.length} provinsi
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                  {group.items.map((prov) => {
                    const st = getProvStyle(prov.status);
                    const primaryOwner = prov.assignedPdus[0];
                    return (
                      <div
                        key={prov.id}
                        className={`rounded-xl border p-3.5 transition-colors flex flex-col justify-between gap-2.5 ${st.card}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-ink truncate" title={prov.name}>
                              {prov.shortName}
                            </p>
                            <p className="text-[11px] text-ink-muted">
                              {prov.status === 'covered'
                                ? `${fmtInt(prov.activeOutlets)} outlet · ${prov.cityCount} kota`
                                : prov.assignedPdus.length > 0
                                ? `PDU: ${prov.assignedPdus.map((o) => o.shortName).join(', ')}`
                                : `Prioritas pasar: ${prov.priorityTier}`}
                            </p>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 whitespace-nowrap ${st.badge}`}
                          >
                            {st.badgeText}
                          </span>
                        </div>

                        <p className={`text-[11px] leading-relaxed ${st.accentText}`}>
                          {prov.recommendation}
                        </p>

                        {prov.status === 'assigned-no-data' && primaryOwner && !presentationMode && (
                          <button
                            type="button"
                            onClick={() => onOpenUpload(primaryOwner.id)}
                            className="inline-flex items-center justify-center gap-1.5 w-full py-1.5 rounded-lg bg-surface border border-hairline text-[11px] font-semibold text-ink hover:border-accent-text hover:text-accent-text transition-colors cursor-pointer"
                          >
                            <Upload className="w-3 h-3" />
                            <span>Upload Excel {primaryOwner.shortName}</span>
                          </button>
                        )}
                        {(prov.status === 'covered' || prov.status === 'assigned-empty') && (
                          <button
                            type="button"
                            onClick={() =>
                              onSelectPduAndNavigate(primaryOwner ? primaryOwner.id : 'all', 'wilayah')
                            }
                            className="inline-flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-surface/80 border border-black/5 text-[11px] font-semibold text-ink hover:text-accent-text transition-colors cursor-pointer"
                          >
                            <span>Lihat di Peta Wilayah</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {/* Section 2: Combined 5-Distributor Recommendation Cards (shown on Kota tab) */}
      {workspaceTab === 'kota' && (
      <>
      <section className="report-reveal space-y-3">
        <div>
          <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
            <Building2 className="w-5 h-5 text-accent-text" />
            <span>Rekomendasi Gabungan per Distributor (5 PDU)</span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Ringkasan cepat area kosong & kota prioritas yang menjadi tanggung jawab masing-masing distributor
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5">
          {report.pduSummaries.map((pdu) => (
            <div
              key={pdu.pduId}
              className="report-card-3d rounded-xl bg-surface border border-hairline p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: pdu.color }}
                      />
                      <h3 className="font-display text-sm font-bold text-ink truncate">
                        {pdu.shortName}
                      </h3>
                    </div>
                    <p className="text-[11px] text-ink-muted truncate mt-0.5">{pdu.regionLabel}</p>
                  </div>
                  {pdu.hasSalesData ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-accent-text bg-accent-soft px-1.5 py-0.5 rounded shrink-0">
                      <CheckCircle2 className="w-3 h-3" /> Aktif
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-[#B45309] dark:text-amber-300 bg-[#FEF3C7] dark:bg-amber-950/50 px-1.5 py-0.5 rounded shrink-0">
                      Stok Saja
                    </span>
                  )}
                </div>

                {pdu.hasSalesData ? (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="rounded-lg bg-canvas p-2">
                      <p className="text-[10px] text-ink-muted">Jangkauan</p>
                      <p className="font-num text-base font-extrabold text-ink">
                        {pdu.coveragePct !== null ? fmtPct(pdu.coveragePct, 1) : '—'}
                      </p>
                    </div>
                    <div className="rounded-lg bg-canvas p-2">
                      <p className="text-[10px] text-ink-muted">Belum Beli</p>
                      <p className="font-num text-base font-extrabold text-[#DC2626]">
                        {fmtInt(pdu.outletGap)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg bg-[#FFFBEB] dark:bg-amber-950/35 border border-[#D97706]/30 p-2.5 text-[11px] text-[#B45309] dark:text-amber-300">
                    Belum ada laporan transaksi penjualan.
                  </div>
                )}

                {pdu.topPriorityCities.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                      Kota Prioritas:
                    </p>
                    <div className="space-y-1">
                      {pdu.topPriorityCities.map((c) => (
                        <div
                          key={`${c.provinsi}-${c.kota}`}
                          className="flex items-center justify-between text-[11px]"
                        >
                          <span className="font-semibold text-ink truncate pr-2">{c.kota}</span>
                          <span className="font-num font-bold text-[#DC2626] shrink-0">
                            -{fmtInt(c.outletGap)} out
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {pdu.emptyOfficialProvinces.length > 0 && (
                  <p className="text-[11px] text-[#B91C1C] dark:text-red-300 leading-snug">
                    <span className="font-bold">Prov. kosong:</span>{' '}
                    {pdu.emptyOfficialProvinces.join(', ')}
                  </p>
                )}

                <p className="text-[11px] text-ink-soft leading-relaxed border-t border-divider pt-2">
                  {pdu.summaryAction}
                </p>
              </div>

              {pdu.hasSalesData ? (
                <button
                  type="button"
                  onClick={() => onSelectPduAndNavigate(pdu.pduId, 'wilayah')}
                  className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-lg bg-hero text-white text-xs font-semibold hover:bg-accent transition-colors cursor-pointer"
                >
                  <span>Buka Peta {pdu.shortName}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : !presentationMode ? (
                <button
                  type="button"
                  onClick={() => onOpenUpload(pdu.pduId)}
                  className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-lg bg-accent text-on-accent text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Excel</span>
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Ranked Priority Cities Table (Consolidated across 5 PDUs) */}
      <section className="report-reveal bg-surface rounded-2xl border border-hairline p-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
              <Target className="w-5 h-5 text-accent-text" />
              <span>Daftar Kota Prioritas Utama (Gabungan 5 Distributor)</span>
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Diurutkan otomatis dari kota dengan jumlah toko resmi belum belanja terbanyak &amp; jangkauan terendah
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              placeholder="Cari kota, provinsi, atau PDU..."
              aria-label="Cari kota prioritas"
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/30"
            />
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-canvas border border-hairline rounded-lg">
            {[
              { id: 'all', label: `Semua (${report.cities.length})`, count: report.cities.length },
              { id: 'kritis', label: `Kritis (${report.criticalCityCount})`, count: report.criticalCityCount },
              { id: 'tinggi', label: 'Perlu Dorong', count: 1 },
              { id: 'nts0', label: `Nitasan 0 (${report.zeroNtsCityCount})`, count: report.zeroNtsCityCount },
              { id: 'anomaly', label: `>100% (${report.anomalyCityCount})`, count: presentationMode ? 0 : report.anomalyCityCount },
            ]
              .filter((btn) => btn.id === 'all' || btn.count > 0)
              .map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setCityFilter(btn.id as CityFilter)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  cityFilter === btn.id
                    ? 'bg-hero text-white'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setCityPduFilter('all')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                cityPduFilter === 'all'
                  ? 'bg-accent text-on-accent border-accent'
                  : 'bg-canvas border-hairline text-ink-soft hover:text-ink'
              }`}
            >
              Semua PDU
            </button>
            {PDU_PROFILES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setCityPduFilter(p.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                  cityPduFilter === p.id
                    ? 'bg-accent text-on-accent border-accent'
                    : 'bg-canvas border-hairline text-ink-soft hover:text-ink'
                }`}
              >
                {p.shortName}
              </button>
            ))}
          </div>
        </div>

        {filteredCities.length === 0 ? (
          <div className="rounded-xl border border-dashed border-hairline p-8 text-center text-sm text-ink-muted">
            Tidak ada kota yang cocok dengan filter saat ini.
          </div>
        ) : (
          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-hairline text-[11px] uppercase tracking-wider text-ink-muted">
                  <th className="py-2.5 pr-3 font-semibold w-10">#</th>
                  <th className="py-2.5 pr-3 font-semibold">Kota / Provinsi</th>
                  <th className="py-2.5 pr-3 font-semibold">Distributor</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">Toko</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">Belum Beli</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">Jangkauan</th>
                  <th className="py-2.5 pr-3 font-semibold text-center">KSD / KHS / NTS</th>
                  <th className="py-2.5 pr-3 font-semibold text-right">Volume</th>
                  <th className="py-2.5 pr-3 font-semibold">Saran Langkah</th>
                  <th className="py-2.5 pr-3 font-semibold">Status &amp; PIC</th>
                  <th className="py-2.5 font-semibold text-right">Peta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-divider text-xs">
                {filteredCities.map((c, idx) => (
                  <tr
                    key={`${c.pduId}-${c.provinsi}-${c.kota}`}
                    className="hover:bg-canvas/70 transition-colors"
                  >
                    <td className="py-3 pr-3 font-num font-bold text-ink-muted">{idx + 1}</td>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${getCityTierStyle(c.priorityTier)}`}
                        >
                          {c.priorityTier}
                        </span>
                        <div>
                          <p className="font-bold text-ink leading-tight">{c.kota}</p>
                          <p className="text-[11px] text-ink-muted">{c.provinsi}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-ink-soft">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: c.pduColor }}
                        />
                        {c.pduShortName}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-right font-num font-semibold text-ink">
                      {fmtInt(c.totalOutlet)}
                      {c.outletResmi > 0 ? (
                        <span className="text-ink-muted font-normal"> / {fmtInt(c.outletResmi)}</span>
                      ) : null}
                    </td>
                    <td className="py-3 pr-3 text-right font-num font-extrabold">
                      {c.outletGap > 0 ? (
                        <span className="text-[#DC2626]">+{fmtInt(c.outletGap)}</span>
                      ) : (
                        <span className="text-ink-muted">0</span>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-right">
                      <span
                        className={`font-num font-bold ${
                          c.coveragePct === null
                            ? 'text-ink-muted'
                            : c.coveragePct > 100
                            ? 'text-[#1D4ED8]'
                            : c.coveragePct >= 65
                            ? 'text-accent-text'
                            : c.coveragePct >= 30
                            ? 'text-[#B45309] dark:text-amber-300'
                            : 'text-[#DC2626]'
                        }`}
                      >
                        {c.coveragePct !== null ? fmtPct(c.coveragePct, 1) : 'Di Luar Daftar'}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-center font-num text-[11px] text-ink-soft">
                      <span>{c.ksdOutlet}</span>
                      <span className="mx-1 text-ink-muted">/</span>
                      <span>{c.khsOutlet}</span>
                      <span className="mx-1 text-ink-muted">/</span>
                      <span className={c.ntsOutlet === 0 ? 'font-bold text-[#DC2626]' : ''}>
                        {c.ntsOutlet}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-right font-num text-ink-soft">
                      {unit === 'karton'
                        ? `${fmtDec(c.totalKarton, 1)} Ktn`
                        : `${fmtCompact(c.totalPcs)} PCS`}
                    </td>
                    <td className="py-3 pr-3 text-ink-soft max-w-[200px]">{c.actionLabel}</td>
                    <td className="py-3 pr-3">
                      <FollowUpControl
                        itemKey={`city:${c.pduId}:${c.provinsi}:${c.kota}`}
                        readOnly={presentationMode}
                      />
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectPduAndNavigate(c.pduId, 'wilayah')}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-text hover:underline cursor-pointer whitespace-nowrap"
                      >
                        <span>Lihat</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {matchingCities.length > 10 && (
          <div className="pt-2 flex justify-center">
            <button
              type="button"
              onClick={() => setShowAllCities((prev) => !prev)}
              className="px-4 py-1.5 rounded-lg bg-canvas border border-hairline text-xs font-semibold text-ink hover:border-accent-text hover:text-accent-text transition-colors cursor-pointer"
            >
              {showAllCities
                ? 'Tampilkan 10 teratas saja'
                : `Lihat semua (${Math.min(matchingCities.length, 60)})`}
            </button>
          </div>
        )}

        {report.anomalyCityCount > 0 && !presentationMode && (
          <div className="pt-3 border-t border-divider flex items-center gap-2 text-xs text-[#1D4ED8]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Terdapat <strong>{report.anomalyCityCount} kota</strong> dengan persentase &gt;100% — ada toko yang sudah belanja tetapi belum masuk di Daftar Toko Resmi.
            </span>
          </div>
        )}
      </section>
      </>
      )}
    </div>
  );
}
