import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  Download,
  Radar,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { NavTab, PduDataset, PduId } from '../types/data';
import { IslandRegion } from '../data/indonesiaMapData';
import { fmtInt, fmtPct } from '../lib/format';
import {
  detectUnfilledTerritories,
  UnfilledCityEntry,
  UnfilledCityStatus,
} from '../lib/regionalPriority';

interface UnfilledTerritoryRadarProps {
  datasets: Record<PduId, PduDataset>;
  onSelectPduAndNavigate: (pdu: PduId | 'all', tab: NavTab) => void;
  onOpenUpload: (pduId?: PduId) => void;
  externalFocus?: { province: string; region: IslandRegion; token: number } | null;
}

type StatusFilter = 'all-unfilled' | 'no-distributor' | 'assigned-zero-tx' | 'assigned-no-upload' | 'covered';
type ViewMode = 'list' | 'matrix';

const SHORTLIST_STORAGE_KEY = 'herbacore_expansion_shortlist_v1';

function loadShortlist(): string[] {
  try {
    const raw = window.localStorage.getItem(SHORTLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function getStatusMeta(status: UnfilledCityStatus) {
  switch (status) {
    case 'no-distributor':
      return {
        label: 'Belum Ada Distributor',
        shortLabel: 'Tanpa PDU',
        bar: 'bg-[#DC2626]',
        text: 'text-[#B91C1C] dark:text-red-300',
        dot: 'bg-[#DC2626]',
        rowBorder: 'border-l-[#DC2626]',
      };
    case 'assigned-zero-tx':
      return {
        label: 'Ada Distributor · Belum Ada Penjualan',
        shortLabel: 'Belum Ada Penjualan',
        bar: 'bg-[#D97706]',
        text: 'text-[#B45309] dark:text-amber-300',
        dot: 'bg-[#D97706]',
        rowBorder: 'border-l-[#D97706]',
      };
    case 'assigned-no-upload':
      return {
        label: 'Menunggu Upload PDU',
        shortLabel: 'Belum Upload',
        bar: 'bg-[#B45309]',
        text: 'text-[#B45309] dark:text-amber-300',
        dot: 'bg-[#B45309]',
        rowBorder: 'border-l-[#B45309]',
      };
    default:
      return {
        label: 'Terisi Aktif',
        shortLabel: 'Aktif',
        bar: 'bg-accent',
        text: 'text-accent-text',
        dot: 'bg-accent',
        rowBorder: 'border-l-accent',
      };
  }
}

function downloadUnfilledCsv(entries: UnfilledCityEntry[], fileLabel: string) {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headers = [
    'Kota/Kabupaten',
    'Provinsi',
    'Pulau',
    'Status Cakupan',
    'Potensi Pasar',
    'PDU Resmi',
    'PDU Terdekat di Pulau',
    'Outlet Aktif',
    'Alasan Terdeteksi',
    'Rekomendasi Aksi',
  ];
  const rows = entries.map((e) => [
    e.city,
    e.province,
    e.regionLabel,
    getStatusMeta(e.status).label,
    e.marketTier,
    e.assignedPdus.map((p) => p.shortName).join(', ') || 'Belum ada',
    e.nearbyIslandPdus.map((p) => p.shortName).join(', ') || '—',
    e.totalActiveOutlets,
    e.reason,
    e.recommendation,
  ]);
  const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `Herbacore_Wilayah_Kosong_${fileLabel}_${dateStamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function UnfilledTerritoryRadar({
  datasets,
  onSelectPduAndNavigate,
  onOpenUpload,
  externalFocus,
}: UnfilledTerritoryRadarProps) {
  const report = useMemo(() => detectUnfilledTerritories(datasets), [datasets]);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all-unfilled');
  const [regionFilter, setRegionFilter] = useState<IslandRegion | 'all'>('all');
  const [provinceFilter, setProvinceFilter] = useState<string>('all');
  const [onlyHighMarket, setOnlyHighMarket] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null);
  const [shortlist, setShortlist] = useState<string[]>(() => loadShortlist());
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(SHORTLIST_STORAGE_KEY, JSON.stringify(shortlist));
    } catch {
      // ignore storage quota errors
    }
  }, [shortlist]);

  // Available provinces matching current region filter
  const availableProvinces = useMemo(() => {
    const set = new Set<string>();
    for (const e of report.entries) {
      if (regionFilter === 'all' || e.region === regionFilter) {
        set.add(e.province);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [report.entries, regionFilter]);

  useEffect(() => {
    if (provinceFilter !== 'all' && !availableProvinces.includes(provinceFilter)) {
      setProvinceFilter('all');
    }
  }, [availableProvinces, provinceFilter]);

  useEffect(() => {
    if (!externalFocus) return;
    setViewMode('list');
    setStatusFilter('all-unfilled');
    setRegionFilter(externalFocus.region);
    setProvinceFilter(externalFocus.province);
    setOnlyHighMarket(false);
    setSearchQuery('');
    setShowAllRows(true);
  }, [externalFocus]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.entries
      .filter((e) => {
        if (statusFilter === 'all-unfilled') return e.status !== 'covered';
        return e.status === statusFilter;
      })
      .filter((e) => regionFilter === 'all' || e.region === regionFilter)
      .filter((e) => provinceFilter === 'all' || e.province === provinceFilter)
      .filter((e) => !onlyHighMarket || e.marketTier === 'Tinggi')
      .filter((e) => {
        if (!q) return true;
        return (
          e.city.toLowerCase().includes(q) ||
          e.province.toLowerCase().includes(q) ||
          e.provinceShort.toLowerCase().includes(q) ||
          e.regionLabel.toLowerCase().includes(q) ||
          e.assignedPdus.some((p) => p.shortName.toLowerCase().includes(q)) ||
          e.activePdus.some((p) => p.shortName.toLowerCase().includes(q))
        );
      });
  }, [report.entries, statusFilter, regionFilter, provinceFilter, onlyHighMarket, searchQuery]);

  const displayedEntries = showAllRows ? filteredEntries : filteredEntries.slice(0, 36);

  const selectedEntry = useMemo(
    () => report.entries.find((e) => e.id === selectedCityId) ?? null,
    [report.entries, selectedCityId]
  );

  const shortlistEntries = useMemo(() => {
    const idSet = new Set(shortlist);
    return report.entries.filter((e) => idSet.has(e.id));
  }, [report.entries, shortlist]);

  const toggleShortlist = (id: string) => {
    setShortlist((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCopyShortlist = async () => {
    if (shortlistEntries.length === 0) return;
    const lines = [
      `Target Ekspansi Wilayah Herbacore (${shortlistEntries.length} kota — Konsolidasi 5 PDU):`,
      ...shortlistEntries.map(
        (e, i) =>
          `${i + 1}. ${e.city}, ${e.provinceShort} — ${getStatusMeta(e.status).label} (Pasar: ${e.marketTier}). ${e.recommendation}`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2400);
    } catch {
      // clipboard fallback ignored cleanly
    }
  };

  const filledPctAll =
    report.totalReferenceCities > 0
      ? Number(((report.coveredCityCount / report.totalReferenceCities) * 100).toFixed(1))
      : 0;

  return (
    <section
      id="unfilled-territory-radar"
      aria-label="Detektor otomatis wilayah dan kota belum terisi distributor"
      className="report-reveal bg-surface rounded-2xl border border-hairline p-5 sm:p-6 space-y-5 scroll-mt-20"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-divider pb-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-accent-text">
            <Radar className="w-4 h-4 shrink-0" />
            <span>Cek Otomatis · Gabungan 5 Distributor</span>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-ink">
            Daftar Wilayah &amp; Kota Belum Terisi Distributor
          </h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            Membandingkan data penjualan &amp; wilayah dari 5 distributor dengan{' '}
            <strong className="text-ink font-num">{fmtInt(report.totalReferenceCities)}</strong> kota/kabupaten di 38 provinsi Indonesia.
          </p>
        </div>

        {/* Interactive View Switcher & Export */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-canvas border border-hairline rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'list' ? 'bg-hero text-white' : 'text-ink-soft hover:text-ink'
              }`}
            >
              Daftar Kota ({fmtInt(filteredEntries.length)})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'matrix' ? 'bg-hero text-white' : 'text-ink-soft hover:text-ink'
              }`}
            >
              Ringkasan per Pulau
            </button>
          </div>

          <button
            type="button"
            onClick={() => downloadUnfilledCsv(filteredEntries, regionFilter)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs font-semibold text-ink hover:border-accent-text hover:text-accent-text transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh CSV</span>
          </button>
        </div>
      </div>

      {/* Clean Unboxed Progress & Breakdown Summary */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-soft">
            <span>
              Terdeteksi kosong:{' '}
              <strong className="font-num text-[#DC2626]">{fmtInt(report.unfilledCityCount)}</strong>{' '}
              kota ({fmtInt(report.highPriorityUnfilledCount)} pasar besar)
            </span>
            <span aria-hidden="true" className="text-ink-muted">·</span>
            <span>
              Tanpa PDU:{' '}
              <strong className="font-num text-ink">{fmtInt(report.noDistributorCityCount)}</strong>
            </span>
            <span aria-hidden="true" className="text-ink-muted">·</span>
            <span>
              Ada Distributor · Belum Jual:{' '}
              <strong className="font-num text-ink">{fmtInt(report.assignedZeroTxCityCount)}</strong>
            </span>
            <span aria-hidden="true" className="text-ink-muted">·</span>
            <span>
              Belum Upload Data:{' '}
              <strong className="font-num text-ink">{fmtInt(report.assignedNoUploadCityCount)}</strong>
            </span>
          </div>
          <span className="font-num font-bold text-accent-text">
            {fmtPct(filledPctAll, 1)} kota sudah terisi ({fmtInt(report.coveredCityCount)}/{fmtInt(report.totalReferenceCities)})
          </span>
        </div>

        {/* Stacked Proportional Bar */}
        <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-canvas">
          <div
            className="h-full bg-accent transition-all duration-300"
            style={{ width: `${(report.coveredCityCount / report.totalReferenceCities) * 100}%` }}
            title={`Terisi aktif: ${report.coveredCityCount} kota`}
          />
          <div
            className="h-full bg-[#DC2626] transition-all duration-300"
            style={{ width: `${(report.noDistributorCityCount / report.totalReferenceCities) * 100}%` }}
            title={`Belum ada distributor: ${report.noDistributorCityCount} kota`}
          />
          <div
            className="h-full bg-[#D97706] transition-all duration-300"
            style={{ width: `${(report.assignedZeroTxCityCount / report.totalReferenceCities) * 100}%` }}
            title={`Ada PDU tapi 0 transaksi: ${report.assignedZeroTxCityCount} kota`}
          />
          <div
            className="h-full bg-[#B45309]/60 transition-all duration-300"
            style={{ width: `${(report.assignedNoUploadCityCount / report.totalReferenceCities) * 100}%` }}
            title={`Menunggu upload Excel PDU: ${report.assignedNoUploadCityCount} kota`}
          />
        </div>
      </div>

      {/* Persistent Expansion Shortlist Bar (appears when user saves >= 1 city) */}
      {shortlistEntries.length > 0 && (
        <div className="rounded-xl bg-accent-soft/65 border border-accent-border p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <BookmarkCheck className="w-4 h-4 text-accent-text shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-ink">
                Daftar Target Ekspansi ({shortlistEntries.length} kota dipilih)
              </p>
              <p className="text-[11px] text-ink-soft truncate mt-0.5">
                {shortlistEntries.map((e) => e.city).join(' · ')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyShortlist}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-hero text-white text-xs font-semibold hover:bg-accent transition-colors cursor-pointer"
            >
              {copiedNotice ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedNotice ? 'Tersalin!' : 'Salin Target'}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadUnfilledCsv(shortlistEntries, 'target_ekspansi')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-hairline text-xs font-semibold text-ink hover:border-accent-text transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV Target</span>
            </button>
            <button
              type="button"
              onClick={() => setShortlist([])}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-ink-soft hover:text-[#DC2626] transition-colors cursor-pointer"
              title="Kosongkan daftar target"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      )}

      {/* Island Matrix Mode */}
      {viewMode === 'matrix' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {report.islandStats.map((stat) => {
            const isSelected = regionFilter === stat.region;
            return (
              <button
                key={stat.region}
                type="button"
                onClick={() => {
                  setRegionFilter(isSelected ? 'all' : stat.region);
                  setViewMode('list');
                  setShowAllRows(false);
                }}
                className={`text-left rounded-xl border p-4 transition-all cursor-pointer space-y-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                  isSelected
                    ? 'bg-accent-soft/60 border-accent-text'
                    : 'bg-canvas border-hairline hover:border-accent-text/60'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-ink">{stat.label}</h3>
                  <span className="font-num text-sm font-extrabold text-ink">
                    {fmtPct(stat.coveragePct, 0)}
                  </span>
                </div>

                <div className="h-2 rounded-full overflow-hidden flex bg-surface border border-hairline/50">
                  <div
                    className="h-full bg-accent"
                    style={{ width: `${(stat.coveredCities / Math.max(1, stat.totalCities)) * 100}%` }}
                  />
                  <div
                    className="h-full bg-[#DC2626]"
                    style={{ width: `${(stat.noDistributorCities / Math.max(1, stat.totalCities)) * 100}%` }}
                  />
                  <div
                    className="h-full bg-[#D97706]"
                    style={{ width: `${(stat.assignedZeroTxCities / Math.max(1, stat.totalCities)) * 100}%` }}
                  />
                  <div
                    className="h-full bg-[#B45309]/55"
                    style={{ width: `${(stat.assignedNoUploadCities / Math.max(1, stat.totalCities)) * 100}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-ink-soft">
                  <span>
                    <strong className="font-num text-[#DC2626]">{stat.unfilledCities}</strong> kota kosong /{' '}
                    <span className="font-num">{stat.totalCities}</span> acuan
                  </span>
                  <span className="text-accent-text font-semibold inline-flex items-center gap-1">
                    Buka daftar <ArrowRight className="w-3 h-3" />
                  </span>
                </div>

                <p className="text-[11px] text-ink-muted">
                  Tanpa Distributor: {stat.noDistributorCities} · Belum Jual: {stat.assignedZeroTxCities} · Belum Upload: {stat.assignedNoUploadCities}
                </p>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Multi-filter Controls Row */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            {/* Status Filter Buttons */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-canvas border border-hairline rounded-lg">
              {[
                { id: 'all-unfilled', label: `Semua Kosong (${report.unfilledCityCount})` },
                { id: 'no-distributor', label: `Tanpa Distributor (${report.noDistributorCityCount})` },
                { id: 'assigned-zero-tx', label: `Belum Jual (${report.assignedZeroTxCityCount})` },
                { id: 'assigned-no-upload', label: `Belum Upload (${report.assignedNoUploadCityCount})` },
                { id: 'covered', label: `Sudah Terisi (${report.coveredCityCount})` },
              ].map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(btn.id as StatusFilter);
                    setShowAllRows(false);
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === btn.id
                      ? btn.id === 'no-distributor'
                        ? 'bg-[#DC2626] text-white'
                        : btn.id === 'assigned-zero-tx' || btn.id === 'assigned-no-upload'
                        ? 'bg-[#D97706] text-white'
                        : 'bg-hero text-white'
                      : 'text-ink-soft hover:text-ink'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative w-full lg:w-64">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowAllRows(false);
                }}
                placeholder="Cari kota, provinsi, atau PDU..."
                aria-label="Cari kota atau wilayah kosong"
                className="w-full pl-8 pr-8 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/30"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Island + Province + High-Market Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setRegionFilter('all');
                  setShowAllRows(false);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                  regionFilter === 'all'
                    ? 'bg-accent text-on-accent border-accent'
                    : 'bg-canvas border-hairline text-ink-soft hover:text-ink'
                }`}
              >
                Semua Pulau
              </button>
              {report.islandStats.map((stat) => (
                <button
                  key={stat.region}
                  type="button"
                  onClick={() => {
                    setRegionFilter(stat.region);
                    setShowAllRows(false);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    regionFilter === stat.region
                      ? 'bg-accent text-on-accent border-accent'
                      : 'bg-canvas border-hairline text-ink-soft hover:text-ink'
                  }`}
                >
                  {stat.label} ({stat.unfilledCities})
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter provinsi"
                value={provinceFilter}
                onChange={(e) => {
                  setProvinceFilter(e.target.value);
                  setShowAllRows(false);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-canvas border border-hairline text-xs font-medium text-ink focus:outline-none focus:ring-2 focus:ring-accent/30 cursor-pointer"
              >
                <option value="all">Semua Provinsi ({availableProvinces.length})</option>
                {availableProvinces.map((prov) => (
                  <option key={prov} value={prov}>
                    {prov}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  setOnlyHighMarket((v) => !v);
                  setShowAllRows(false);
                }}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  onlyHighMarket
                    ? 'bg-hero border-hero text-white'
                    : 'bg-canvas border-hairline text-ink-soft hover:text-ink'
                }`}
              >
                Pasar Besar Saja
              </button>
            </div>
          </div>

          {/* Interactive City List + Optional Side Detail Panel */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            <div className={selectedEntry ? 'xl:col-span-8' : 'xl:col-span-12'}>
              {filteredEntries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-hairline p-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-ink">
                    Tidak ada kota yang cocok dengan filter aktif
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('all-unfilled');
                      setRegionFilter('all');
                      setProvinceFilter('all');
                      setOnlyHighMarket(false);
                      setSearchQuery('');
                    }}
                    className="text-xs font-semibold text-accent-text hover:underline cursor-pointer"
                  >
                    Reset semua filter
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {displayedEntries.map((entry) => {
                      const st = getStatusMeta(entry.status);
                      const isSaved = shortlist.includes(entry.id);
                      const isActive = selectedEntry?.id === entry.id;
                      return (
                        <div
                          key={entry.id}
                          className={`rounded-xl border border-l-[3px] p-3.5 transition-colors flex flex-col justify-between gap-2.5 ${st.rowBorder} ${
                            isActive
                              ? 'bg-accent-soft/55 border-accent-text'
                              : 'bg-canvas border-hairline hover:border-ink-muted/60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedCityId(isActive ? null : entry.id)}
                              className="text-left min-w-0 flex-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30 rounded"
                            >
                              <h3 className="text-sm font-bold text-ink truncate leading-tight">
                                {entry.city}
                              </h3>
                              <p className="text-[11px] text-ink-muted mt-0.5 truncate">
                                {entry.provinceShort} · {entry.regionLabel}
                              </p>
                            </button>

                            {entry.status !== 'covered' && (
                              <button
                                type="button"
                                onClick={() => toggleShortlist(entry.id)}
                                aria-label={isSaved ? `Hapus ${entry.city} dari target` : `Simpan ${entry.city} ke target`}
                                title={isSaved ? 'Tersimpan di Daftar Target' : 'Tambah ke Daftar Target Ekspansi'}
                                className={`p-1.5 rounded-md transition-colors shrink-0 cursor-pointer ${
                                  isSaved
                                    ? 'bg-accent text-on-accent'
                                    : 'text-ink-muted hover:text-ink hover:bg-surface'
                                }`}
                              >
                                {isSaved ? (
                                  <BookmarkCheck className="w-3.5 h-3.5" />
                                ) : (
                                  <Bookmark className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>

                          {/* Clean unboxed metadata row */}
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                            <span className={`inline-flex items-center gap-1.5 font-semibold ${st.text}`}>
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${st.dot}`} />
                              {st.shortLabel}
                            </span>
                            <span aria-hidden="true" className="text-ink-muted">·</span>
                            <span className="text-ink-soft font-medium">
                              Pasar {entry.marketTier}
                            </span>
                            {entry.assignedPdus.length > 0 && entry.status !== 'covered' && (
                              <>
                                <span aria-hidden="true" className="text-ink-muted">·</span>
                                <span className="text-ink-muted truncate">
                                  PDU: {entry.assignedPdus.map((o) => o.shortName).join(', ')}
                                </span>
                              </>
                            )}
                            {entry.status === 'covered' && (
                              <>
                                <span aria-hidden="true" className="text-ink-muted">·</span>
                                <span className="font-num text-ink-soft">
                                  {fmtInt(entry.totalActiveOutlets)} outlet
                                </span>
                              </>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-divider/80">
                            <button
                              type="button"
                              onClick={() => setSelectedCityId(isActive ? null : entry.id)}
                              className="text-[11px] font-semibold text-accent-text hover:underline cursor-pointer"
                            >
                              {isActive ? 'Tutup detail' : 'Lihat detail & aksi'}
                            </button>

                            {entry.status === 'assigned-no-upload' && entry.assignedPdus[0] ? (
                              <button
                                type="button"
                                onClick={() => onOpenUpload(entry.assignedPdus[0].id)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-soft hover:text-ink cursor-pointer"
                              >
                                <Upload className="w-3 h-3" />
                                <span>Upload</span>
                              </button>
                            ) : entry.status === 'covered' && entry.activePdus[0] ? (
                              <button
                                type="button"
                                onClick={() => onSelectPduAndNavigate(entry.activePdus[0].id, 'wilayah')}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-soft hover:text-ink cursor-pointer"
                              >
                                <span>Peta</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {filteredEntries.length > 36 && (
                    <div className="flex justify-center pt-1">
                      <button
                        type="button"
                        onClick={() => setShowAllRows((v) => !v)}
                        className="px-4 py-2 rounded-lg bg-canvas border border-hairline text-xs font-semibold text-ink hover:border-accent-text hover:text-accent-text transition-colors cursor-pointer"
                      >
                        {showAllRows
                          ? 'Ringkas tampilan (36 kota pertama)'
                          : `Tampilkan semua ${fmtInt(filteredEntries.length)} kota`}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Interactive Detail Panel for Clicked City */}
            {selectedEntry && (
              <aside className="xl:col-span-4 rounded-xl bg-canvas border border-hairline p-4 space-y-4 sticky top-20">
                <div className="flex items-start justify-between gap-2 border-b border-divider pb-3">
                  <div>
                    <p className={`text-[11px] font-bold ${getStatusMeta(selectedEntry.status).text}`}>
                      {getStatusMeta(selectedEntry.status).label}
                    </p>
                    <h3 className="font-display text-lg font-bold text-ink mt-0.5">
                      {selectedEntry.city}
                    </h3>
                    <p className="text-xs text-ink-muted">
                      {selectedEntry.province} · {selectedEntry.regionLabel} · Pasar {selectedEntry.marketTier}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCityId(null)}
                    aria-label="Tutup panel detail"
                    className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <p className="font-bold text-ink mb-1">Hasil Deteksi 5 PDU</p>
                    <p className="text-ink-soft leading-relaxed">{selectedEntry.reason}</p>
                  </div>

                  <div>
                    <p className="font-bold text-ink mb-1">Rekomendasi Tindak Lanjut</p>
                    <p className="text-ink-soft leading-relaxed">{selectedEntry.recommendation}</p>
                  </div>

                  {selectedEntry.nearbyIslandPdus.length > 0 && selectedEntry.status === 'no-distributor' && (
                    <div>
                      <p className="font-bold text-ink mb-1">Distributor Terdekat di Pulau {selectedEntry.regionLabel}</p>
                      <p className="text-ink-soft leading-relaxed">
                        {selectedEntry.nearbyIslandPdus
                          .map((p) => `${p.shortName} (${p.hasSalesData ? 'data aktif' : 'belum upload transaksi'})`)
                          .join(' · ')}
                      </p>
                    </div>
                  )}

                  {selectedEntry.activePdus.length > 0 && (
                    <div>
                      <p className="font-bold text-ink mb-1">PDU Aktif di Kota Ini</p>
                      <div className="space-y-1">
                        {selectedEntry.activePdus.map((a) => (
                          <div key={a.id} className="flex items-center justify-between text-ink-soft">
                            <span className="font-semibold text-ink">{a.shortName}</span>
                            <span className="font-num">{fmtInt(a.outlets)} outlet aktif</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-divider">
                  {selectedEntry.status !== 'covered' && (
                    <button
                      type="button"
                      onClick={() => toggleShortlist(selectedEntry.id)}
                      className={`inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        shortlist.includes(selectedEntry.id)
                          ? 'bg-accent-soft border border-accent-border text-accent-text'
                          : 'bg-hero text-white hover:bg-accent'
                      }`}
                    >
                      {shortlist.includes(selectedEntry.id) ? (
                        <>
                          <BookmarkCheck className="w-4 h-4" />
                          <span>Tersimpan di Target Ekspansi</span>
                        </>
                      ) : (
                        <>
                          <Bookmark className="w-4 h-4" />
                          <span>Tambahkan ke Target Ekspansi</span>
                        </>
                      )}
                    </button>
                  )}

                  {selectedEntry.status === 'assigned-no-upload' && selectedEntry.assignedPdus[0] && (
                    <button
                      type="button"
                      onClick={() => onOpenUpload(selectedEntry.assignedPdus[0].id)}
                      className="inline-flex items-center justify-center gap-2 w-full py-2 px-4 rounded-lg bg-accent text-on-accent text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Excel {selectedEntry.assignedPdus[0].shortName}</span>
                    </button>
                  )}

                  {(selectedEntry.status === 'covered' || selectedEntry.status === 'assigned-zero-tx') &&
                    (selectedEntry.activePdus[0] || selectedEntry.assignedPdus[0]) && (
                      <button
                        type="button"
                        onClick={() =>
                          onSelectPduAndNavigate(
                            selectedEntry.activePdus[0]?.id ?? selectedEntry.assignedPdus[0].id,
                            'wilayah'
                          )
                        }
                        className="inline-flex items-center justify-center gap-2 w-full py-2 px-4 rounded-lg bg-surface border border-hairline text-xs font-semibold text-ink hover:border-accent-text hover:text-accent-text transition-colors cursor-pointer"
                      >
                        <span>Lihat di Peta Wilayah</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                </div>
              </aside>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
