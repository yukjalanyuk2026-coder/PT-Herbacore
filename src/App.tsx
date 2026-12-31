import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, CheckCircle2, ClipboardCheck, Download, FileDown, Loader2, Palette, Play, TrendingDown, TrendingUp, X } from 'lucide-react';
import {
  BackupEnvelope,
  DisplayUnit,
  MasterOutletStore,
  MasterProductUnitStore,
  NavTab,
  PduDataset,
  PduId,
  ProductAliasRule,
  UnitOverrideRule,
  UploadParseResult,
} from './types/data';
import { INITIAL_SNAPSHOT_DATASETS, PDU_MAP, PDU_PROFILES } from './data/masterData';
import { computeCombinedMetrics, MONTH_NAMES_ID } from './lib/analytics';
import { fmtCompact, fmtDec, fmtInt, fmtPct } from './lib/format';
import {
  aggregatePduDataset,
  applyMasterOutletsToDatasets,
  exportConsolidatedMasterExcel,
} from './lib/excelParser';
import { exportCurrentReportToPdf } from './lib/pdfExport';
import {
  clearDatasetsStorage,
  loadDatasetsFromStorage,
  loadMasterOutlets,
  loadMasterProductUnits,
  loadProductAliases,
  loadUnitRules,
  saveDatasetsToStorage,
  saveMasterOutlets,
  saveMasterProductUnits,
  saveProductAliases,
  saveUnitRules,
} from './lib/storage';
import Header from './components/Header';
import OverviewView from './components/OverviewView';
import DistributorView from './components/DistributorView';
import CoverageView from './components/CoverageView';
import StockView from './components/StockView';
import OutletView from './components/OutletView';
import ProductSalesView from './components/ProductSalesView';
import MetaAdsView from './components/MetaAdsView';
import UploadModal from './components/UploadModal';
import PostUploadAuditModal from './components/PostUploadAuditModal';
import IntroBumper from './components/IntroBumper';
import {
  StockAdjustmentEntry,
  computeStockReconciliation,
  loadStockAdjustments,
} from './lib/stockReconciliation';
import FloatingAssistant from './components/FloatingAssistant';
import ThemePanel from './components/ThemePanel';
import { useCardTilt3D } from './hooks/useCardTilt3D';
import {
  ThemePreferences,
  applyThemeToDocument,
  loadThemePreferences,
  saveThemePreferences,
} from './lib/theme';

export default function App() {
  useCardTilt3D();
  const [datasets, setDatasets] = useState<Record<PduId, PduDataset>>(INITIAL_SNAPSHOT_DATASETS);
  const [unitRules, setUnitRules] = useState<UnitOverrideRule[]>([]);
  const [productAliases, setProductAliases] = useState<ProductAliasRule[]>([]);
  const [masterOutlets, setMasterOutlets] = useState<MasterOutletStore | null>(null);
  const [masterProductUnits, setMasterProductUnits] = useState<MasterProductUnitStore | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedPdu, setSelectedPdu] = useState<PduId | 'all'>('all');
  const [selectedYear, setSelectedYear] = useState<number | 'all'>('all');
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>('all');
  const [unit, setUnit] = useState<DisplayUnit>('karton');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTargetPdu, setUploadTargetPdu] = useState<PduId | undefined>(undefined);
  const [auditModalPdus, setAuditModalPdus] = useState<PduId[] | null>(null);
  const [auditModalMode, setAuditModalMode] = useState<'upload' | 'manual'>('upload');
  const [stockAdjustments, setStockAdjustments] = useState<StockAdjustmentEntry[]>(() =>
    loadStockAdjustments()
  );
  const [toast, setToast] = useState<string | null>(null);
  const [showIntro, setShowIntro] = useState(true);
  const [themeOpen, setThemeOpen] = useState(false);
  const [themePrefs, setThemePrefs] = useState<ThemePreferences>(() => loadThemePreferences());
  const [exportingPdf, setExportingPdf] = useState(false);
  const reportRef = useRef<HTMLDivElement | null>(null);
  const [periodTick, setPeriodTick] = useState(0);
  const periodMountedRef = useRef(false);

  useEffect(() => {
    if (!periodMountedRef.current) {
      periodMountedRef.current = true;
      return;
    }
    setPeriodTick((t) => t + 1);
  }, [selectedYear, selectedMonth]);

  const periodTransitionClass =
    periodTick === 0
      ? ''
      : periodTick % 2 === 1
      ? 'period-transition-a'
      : 'period-transition-b';

  useEffect(() => {
    applyThemeToDocument(themePrefs);
    saveThemePreferences(themePrefs);

    if (themePrefs.mode !== 'device' || typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => applyThemeToDocument(themePrefs);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, [themePrefs]);

  useEffect(() => {
    let active = true;
    (async () => {
      const [saved, rules, aliases, mOutlets, mUnits] = await Promise.all([
        loadDatasetsFromStorage(),
        loadUnitRules(),
        loadProductAliases(),
        loadMasterOutlets(),
        loadMasterProductUnits(),
      ]);
      if (!active) return;
      if (mOutlets) setMasterOutlets(mOutlets);
      if (mUnits) setMasterProductUnits(mUnits);
      if (saved) {
        setDatasets(mOutlets ? applyMasterOutletsToDatasets(saved, mOutlets) : saved);
      } else if (mOutlets) {
        setDatasets((prev) => applyMasterOutletsToDatasets(prev, mOutlets));
      }
      if (rules && rules.length > 0) setUnitRules(rules);
      if (aliases && aliases.length > 0) setProductAliases(aliases);
    })();
    return () => {
      active = false;
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    const syncAdj = () => setStockAdjustments(loadStockAdjustments());
    window.addEventListener('herbacore:adjustments-updated', syncAdj);
    return () => window.removeEventListener('herbacore:adjustments-updated', syncAdj);
  }, []);

  const metrics = useMemo(
    () => computeCombinedMetrics(datasets, selectedPdu, selectedMonth, selectedYear),
    [datasets, selectedPdu, selectedMonth, selectedYear]
  );

  const auditAlertCount = useMemo(() => {
    const rec = computeStockReconciliation(
      datasets,
      stockAdjustments,
      selectedPdu,
      selectedYear,
      selectedMonth
    );
    return rec.mismatchCount + rec.carryOverMismatchCount;
  }, [datasets, stockAdjustments, selectedPdu, selectedYear, selectedMonth]);

  const handleOpenUpload = (pduId?: PduId) => {
    setUploadTargetPdu(pduId);
    setUploadOpen(true);
  };

  const handleApplyUpload = (pduId: PduId, parsed: UploadParseResult) => {
    setDatasets((prev) => {
      let updated: Record<PduId, PduDataset> = {
        ...prev,
        [pduId]: aggregatePduDataset(pduId, prev[pduId], parsed),
      };
      if (masterOutlets && masterOutlets.locked) {
        updated = applyMasterOutletsToDatasets(updated, masterOutlets);
      }
      saveDatasetsToStorage(updated);
      return updated;
    });
    showToast(`${PDU_MAP[pduId].nama} diperbarui & tersimpan di browser`);
  };

  const handleSaveRules = (rules: UnitOverrideRule[]) => {
    setUnitRules(rules);
    saveUnitRules(rules);
    showToast('Aturan konversi satuan disimpan');
  };

  const handleSaveProductAliases = (aliases: ProductAliasRule[]) => {
    setProductAliases(aliases);
    saveProductAliases(aliases);
    showToast('Alias nama produk disimpan & akan otomatis dikenali');
  };

  const handleSaveMasterOutlets = (store: MasterOutletStore | null) => {
    setMasterOutlets(store);
    saveMasterOutlets(store);
    if (store && store.entries.length > 0) {
      setDatasets((prev) => {
        const updated = applyMasterOutletsToDatasets(prev, store);
        saveDatasetsToStorage(updated);
        return updated;
      });
      showToast(`Master Outlet Resmi (${store.entries.length} outlet) dikunci & diterapkan`);
    } else {
      showToast('Kunci Master Outlet Resmi dibuka');
    }
  };

  const handleSaveMasterProductUnits = (store: MasterProductUnitStore | null) => {
    setMasterProductUnits(store);
    saveMasterProductUnits(store);
    if (store && store.entries.length > 0) {
      showToast(`Master Produk & Satuan (${store.entries.length} SKU) dikunci`);
    } else {
      showToast('Master Produk & Satuan dikembalikan ke standar bawaan');
    }
  };

  const handleRestoreBackup = (envelope: BackupEnvelope) => {
    const nextOutlets = envelope.masterOutlets || null;
    const nextUnits = envelope.masterProductUnits || null;
    const restoredDatasets = nextOutlets
      ? applyMasterOutletsToDatasets(envelope.datasets, nextOutlets)
      : envelope.datasets;
    setDatasets(restoredDatasets);
    setUnitRules(envelope.unitRules);
    setProductAliases(envelope.productAliases);
    setMasterOutlets(nextOutlets);
    setMasterProductUnits(nextUnits);
    saveDatasetsToStorage(restoredDatasets);
    saveUnitRules(envelope.unitRules);
    saveProductAliases(envelope.productAliases);
    saveMasterOutlets(nextOutlets);
    saveMasterProductUnits(nextUnits);
    setSelectedPdu('all');
    setSelectedYear('all');
    setSelectedMonth('all');
    setAuditModalMode('upload');
    setAuditModalPdus(PDU_PROFILES.map((p) => p.id));
    showToast('Backup 5 PDU berhasil dipulihkan ke dashboard');
  };

  const handleResetSnapshot = async () => {
    await clearDatasetsStorage();
    setDatasets(INITIAL_SNAPSHOT_DATASETS);
    setSelectedPdu('all');
    setSelectedYear('all');
    setSelectedMonth('all');
    setUploadOpen(false);
    showToast('Data dikembalikan ke snapshot awal');
  };

  const handleExportPdf = async () => {
    if (exportingPdf || !reportRef.current) return;
    const TAB_LABELS: Record<NavTab, string> = {
      overview: 'Ringkasan Eksekutif',
      distributor: 'Rapor 5 Distributor',
      wilayah: 'Cakupan Wilayah',
      stok: 'Stok Gudang',
      outlet: 'Outlet & Loyalitas',
      produk: 'Produk & Kategori',
      'meta-ads': 'Strategi Meta Ads',
    };
    const pduLabel =
      activeTab === 'distributor' || selectedPdu === 'all'
        ? 'Semua 5 PDU'
        : PDU_MAP[selectedPdu]?.nama ?? selectedPdu;
    const monthName =
      selectedMonth !== 'all'
        ? MONTH_NAMES_ID.find((m) => m.no === selectedMonth)?.name ?? ''
        : '';
    const periodLabel = monthName
      ? `${monthName}${selectedYear !== 'all' ? ` ${selectedYear}` : ''}`
      : selectedYear !== 'all'
      ? `Tahun ${selectedYear}`
      : 'Semua Bulan';

    setExportingPdf(true);
    try {
      const fileName = await exportCurrentReportToPdf({
        element: reportRef.current,
        tabLabel: TAB_LABELS[activeTab],
        pduLabel,
        periodLabel,
        unitLabel: unit === 'karton' ? 'Karton' : 'PCS',
        fileSlug: activeTab,
      });
      showToast(`PDF berhasil diunduh: ${fileName}`);
    } catch {
      showToast('Gagal mengekspor PDF. Silakan coba lagi.');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col transition-colors duration-200">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenUpload={() => handleOpenUpload()}
      />

      {/* Workspace Filter Strip (outside top header contract) */}
      <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Distributor Filter Segmented Bar (hidden individual PDU buttons on Distributor tab) */}
          {activeTab === 'distributor' ? (
            <div className="inline-flex items-center px-3.5 py-2 rounded-xl bg-surface border border-hairline text-xs font-semibold text-ink-soft">
              Menampilkan perbandingan seluruh 5 PDU
            </div>
          ) : (
            <div className="flex items-center gap-1 p-1 bg-surface border border-hairline rounded-xl overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setSelectedPdu('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedPdu === 'all'
                    ? 'bg-hero text-white'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                Semua 5 PDU
              </button>
              {PDU_PROFILES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPdu(p.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedPdu === p.id
                      ? 'bg-accent text-on-accent'
                      : 'text-ink-soft hover:text-ink'
                  }`}
                >
                  {p.shortName}
                </button>
              ))}
            </div>
          )}

          {/* Right controls: Month filter + Unit toggle + Quick Export */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Year Filter (shown automatically when >1 year exists in data) */}
            {metrics.availableYears.length > 1 && (
              <select
                aria-label="Filter tahun"
                value={selectedYear === 'all' ? 'all' : String(selectedYear)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedYear(val === 'all' ? 'all' : Number(val));
                }}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold font-num transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent/30 ${
                  selectedYear !== 'all'
                    ? 'bg-accent-soft border-accent-border text-accent-text'
                    : 'bg-surface border-hairline text-ink hover:border-accent-text'
                }`}
              >
                <option value="all">Semua Tahun</option>
                {metrics.availableYears.map((yr) => (
                  <option key={yr} value={String(yr)}>
                    {yr}
                  </option>
                ))}
              </select>
            )}

            {/* Month Period Filter (Januari - Desember) */}
            <div className="relative inline-flex items-center">
              <Calendar
                aria-hidden="true"
                className="w-3.5 h-3.5 text-accent-text absolute left-3 pointer-events-none"
              />
              <select
                aria-label="Filter periode bulan"
                value={selectedMonth === 'all' ? 'all' : String(selectedMonth)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedMonth(val === 'all' ? 'all' : Number(val));
                }}
                className={`pl-8 pr-7 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent/30 ${
                  selectedMonth !== 'all'
                    ? 'bg-accent-soft border-accent-border text-accent-text'
                    : 'bg-surface border-hairline text-ink hover:border-accent-text'
                }`}
              >
                <option value="all">Semua Bulan</option>
                {MONTH_NAMES_ID.map((m) => {
                  const has = metrics.availableMonths.includes(m.no);
                  return (
                    <option key={m.no} value={String(m.no)}>
                      {m.name}
                      {has ? ' •' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex items-center gap-0.5 p-1 bg-surface border border-hairline rounded-xl">
              <button
                type="button"
                onClick={() => setUnit('karton')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  unit === 'karton'
                    ? 'bg-hero text-white'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                Karton
              </button>
              <button
                type="button"
                onClick={() => setUnit('pcs')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  unit === 'pcs'
                    ? 'bg-hero text-white'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                PCS
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setAuditModalMode('manual');
                setAuditModalPdus(selectedPdu === 'all' ? PDU_PROFILES.map((p) => p.id) : [selectedPdu]);
              }}
              title="Buka layar rekonsiliasi & audit selisih stok otomatis"
              className="relative inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface border border-hairline text-xs font-semibold text-ink hover:border-accent-text hover:text-accent-text transition-colors whitespace-nowrap cursor-pointer"
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-accent-text" />
              <span className="hidden sm:inline">Audit Stok</span>
              {auditAlertCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-[#FEF3C7] text-[#B45309] dark:bg-[#78350F]/40 dark:text-[#FBBF24] text-[10px] font-num font-bold leading-none">
                  {auditAlertCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => exportConsolidatedMasterExcel(datasets)}
              title="Download 1 file Excel Master gabungan 5 PDU"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface border border-hairline text-xs font-semibold text-ink hover:border-accent-text hover:text-accent-text transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Master Excel</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={exportingPdf}
              title="Ekspor laporan infografis halaman ini langsung ke dokumen PDF"
              aria-label="Ekspor laporan ke PDF"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-hero border border-hero text-xs font-semibold text-white hover:bg-accent hover:border-accent disabled:opacity-65 disabled:cursor-wait transition-colors whitespace-nowrap cursor-pointer"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {exportingPdf ? 'Membuat PDF…' : 'Ekspor PDF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowIntro(true)}
              title="Putar ulang video bumper intro PT Herbacore"
              aria-label="Putar ulang intro"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface border border-hairline text-xs font-semibold text-ink hover:border-accent-text hover:text-accent-text transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 text-accent-text" />
              <span className="hidden sm:inline">Intro</span>
            </button>

            <button
              type="button"
              onClick={() => setThemeOpen((prev) => !prev)}
              aria-expanded={themeOpen}
              aria-label="Ubah tema dan warna tampilan"
              title="Ubah tema (Terang / Gelap / Warna)"
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                themeOpen
                  ? 'bg-accent text-on-accent border-accent'
                  : 'bg-surface border-hairline text-ink hover:border-accent-text hover:text-accent-text'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tema</span>
            </button>
          </div>
        </div>

        {/* Month-over-Month Comparison Strip (visible only when a single month is selected) */}
        {metrics.monthComparison && (
          <div
            key={`${selectedYear}-${selectedMonth}`}
            className="period-strip-enter mt-3 px-4 py-3 rounded-xl bg-surface border border-accent-border flex flex-wrap items-center justify-between gap-3"
          >
            {metrics.monthComparison.hasData ? (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
                <div>
                  <span className="text-ink-muted">Periode aktif: </span>
                  <span className="font-display font-bold text-ink">
                    {metrics.monthComparison.monthName}{' '}
                    {metrics.selectedYear !== 'all'
                      ? metrics.selectedYear
                      : metrics.availableYears[metrics.availableYears.length - 1] || 2026}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 tabular-nums">
                  <span className="text-ink-muted">Realisasi:</span>
                  <span className="font-num font-bold text-ink">
                    {unit === 'karton'
                      ? `${fmtDec(metrics.monthComparison.realisasiKarton, 1)} Ktn`
                      : `${fmtCompact(metrics.monthComparison.realisasiPcs)} PCS`}
                  </span>
                  {metrics.monthComparison.realisasiDeltaPct !== null &&
                    metrics.monthComparison.prevMonthName && (
                      <span
                        className={`inline-flex items-center gap-0.5 font-num font-semibold ${
                          metrics.monthComparison.realisasiDeltaPct >= 0
                            ? 'text-accent-text'
                            : 'text-[#DC2626]'
                        }`}
                      >
                        {metrics.monthComparison.realisasiDeltaPct >= 0 ? (
                          <TrendingUp className="w-3.5 h-3.5" />
                        ) : (
                          <TrendingDown className="w-3.5 h-3.5" />
                        )}
                        {metrics.monthComparison.realisasiDeltaPct >= 0 ? '+' : ''}
                        {fmtPct(metrics.monthComparison.realisasiDeltaPct, 1)} vs{' '}
                        {metrics.monthComparison.prevMonthName}
                      </span>
                    )}
                </div>

                <div className="flex items-center gap-1.5 tabular-nums">
                  <span className="text-ink-muted">Selling-In:</span>
                  <span className="font-num font-bold text-ink">
                    {unit === 'karton'
                      ? `${fmtDec(metrics.monthComparison.sellingInKarton, 1)} Ktn`
                      : `${fmtCompact(metrics.monthComparison.sellingInPcs)} PCS`}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 tabular-nums">
                  <span className="text-ink-muted">Outlet order:</span>
                  <span className="font-num font-bold text-ink">
                    {fmtInt(metrics.monthComparison.outletOrder)}
                  </span>
                  <span className="text-accent-text font-medium">
                    (+{fmtInt(metrics.monthComparison.newOutlet)} baru)
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-ink">
                  Belum ada data bulan {metrics.monthComparison.monthName}
                </span>
                <button
                  type="button"
                  onClick={() => handleOpenUpload()}
                  className="text-accent-text font-semibold hover:underline cursor-pointer"
                >
                  Upload Excel {metrics.monthComparison.monthName}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSelectedMonth('all')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-ink-soft hover:text-ink whitespace-nowrap cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Semua bulan
            </button>
          </div>
        )}
      </div>

      {/* Main Infographic Viewport */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5">
        <div
          key={activeTab}
          ref={reportRef}
          className={`report-page-enter ${periodTransitionClass}`}
        >
          {activeTab === 'overview' && (
            <OverviewView
              metrics={metrics}
              datasets={datasets}
              unit={unit}
              selectedPdu={selectedPdu}
              onSelectPdu={setSelectedPdu}
              onNavigate={setActiveTab}
              onOpenUpload={handleOpenUpload}
            />
          )}
          {activeTab === 'distributor' && (
            <DistributorView
              datasets={datasets}
              unit={unit}
              selectedYear={metrics.selectedYear}
              selectedMonth={metrics.selectedMonth}
              onSelectPdu={(id) => {
                setSelectedPdu(id);
                setActiveTab('overview');
              }}
              onOpenUpload={handleOpenUpload}
            />
          )}
          {activeTab === 'wilayah' && (
            <CoverageView metrics={metrics} unit={unit} onOpenUpload={handleOpenUpload} />
          )}
          {activeTab === 'stok' && <StockView metrics={metrics} unit={unit} />}
          {activeTab === 'outlet' && (
            <OutletView metrics={metrics} unit={unit} onOpenUpload={handleOpenUpload} />
          )}
          {activeTab === 'produk' && <ProductSalesView metrics={metrics} unit={unit} />}
          {activeTab === 'meta-ads' && (
            <MetaAdsView
              metrics={metrics}
              datasets={datasets}
              unit={unit}
              onOpenUpload={handleOpenUpload}
            />
          )}
        </div>
      </main>

      {/* Quiet minimal footer with live save status */}
      <footer className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 border-t border-hairline flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <span>PT Herbacore · Konsolidasi Regional 5 PDU</span>
        {(() => {
          const uploadedList = Object.values(datasets).filter((d) => d.source === 'uploaded');
          if (uploadedList.length === 0) {
            return <span>Data awal berbasis screenshot · Upload Excel asli untuk pembaruan penuh</span>;
          }
          const latestIso = uploadedList
            .map((d) => d.uploadedAt || '')
            .filter(Boolean)
            .sort()
            .pop();
          const formattedTime = latestIso
            ? new Date(latestIso).toLocaleString('id-ID', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })
            : '';
          return (
            <span className="inline-flex items-center gap-1.5 font-medium text-accent-text">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              Tersimpan di browser: {uploadedList.length}/5 PDU dari Excel
              {formattedTime ? ` · Update ${formattedTime}` : ''}
            </span>
          );
        })()}
      </footer>

      {/* Excel Upload & Consolidation Modal */}
      <UploadModal
        isOpen={uploadOpen}
        initialPdu={uploadTargetPdu}
        datasets={datasets}
        unitRules={unitRules}
        productAliases={productAliases}
        masterOutlets={masterOutlets}
        masterProductUnits={masterProductUnits}
        onClose={() => setUploadOpen(false)}
        onApplyUpload={handleApplyUpload}
        onCommitComplete={(pdus) => {
          setAuditModalMode('upload');
          setAuditModalPdus(pdus);
        }}
        onSaveUnitRules={handleSaveRules}
        onSaveProductAliases={handleSaveProductAliases}
        onSaveMasterOutlets={handleSaveMasterOutlets}
        onSaveMasterProductUnits={handleSaveMasterProductUnits}
        onRestoreBackup={handleRestoreBackup}
        onResetSnapshot={handleResetSnapshot}
      />

      {/* Automatic Post-Upload Stock Reconciliation & Audit Screen */}
      <PostUploadAuditModal
        isOpen={auditModalPdus !== null}
        mode={auditModalMode}
        uploadedPdus={auditModalPdus || []}
        datasets={datasets}
        onClose={() => setAuditModalPdus(null)}
        onGoToStock={() => {
          setAuditModalPdus(null);
          setActiveTab('stok');
        }}
      />

      {/* Cinematic Opening Bumper (PT Herbacore) */}
      {showIntro && (
        <IntroBumper
          onFinish={() => setShowIntro(false)}
          pduCount={PDU_PROFILES.length}
          skuCount={9}
        />
      )}

      {/* Draggable Floating AI Assistant (Herbi) */}
      <FloatingAssistant
        datasets={datasets}
        metrics={metrics}
        selectedPdu={selectedPdu}
        activeTab={activeTab}
        unit={unit}
      />

      {/* Appearance & Color Theme Customizer Panel */}
      <ThemePanel
        isOpen={themeOpen}
        prefs={themePrefs}
        onChange={setThemePrefs}
        onClose={() => setThemeOpen(false)}
      />

      {/* Transient toast confirmation */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-hero text-white text-xs font-semibold shadow-lg border border-white/10">
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
