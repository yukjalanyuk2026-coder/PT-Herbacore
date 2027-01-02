import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Download,
  FileDown,
  FileSpreadsheet,
  ImageDown,
  Loader2,
  MessageCircle,
  Minimize2,
  Palette,
  Play,
  Presentation,
  Settings,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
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
import { INITIAL_SNAPSHOT_DATASETS, PDU_MAP, PDU_PROFILES, PRODUCT_MAP } from './data/masterData';
import { computeCombinedMetrics, MONTH_NAMES_ID } from './lib/analytics';
import { fmtCompact, fmtDec, fmtInt, fmtPct, fmtRupiahCompact } from './lib/format';
import { computeRegionalPriorityReport } from './lib/regionalPriority';
import { computeTargetProgress, loadMonthlyTargets } from './lib/targets';
import { estimateStockoutInfo } from './lib/followUpTracker';
import {
  aggregatePduDataset,
  applyMasterOutletsToDatasets,
  exportConsolidatedMasterExcel,
} from './lib/excelParser';
import { exportCurrentReportToPdf } from './lib/pdfExport';
import { exportCurrentReportToPng } from './lib/pngExport';
import { exportCurrentTableToCsv } from './lib/csvExport';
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
import PriorityView from './components/PriorityView';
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
  const [showIntro, setShowIntro] = useState(false);
  const [presentationMode, setPresentationMode] = useState(false);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [themePrefs, setThemePrefs] = useState<ThemePreferences>(() => loadThemePreferences());
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const reportRef = useRef<HTMLDivElement | null>(null);
  const downloadMenuRef = useRef<HTMLDivElement | null>(null);
  const settingsMenuRef = useRef<HTMLDivElement | null>(null);
  const [periodTick, setPeriodTick] = useState(0);
  const periodMountedRef = useRef(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDownloadMenuOpen(false);
        setSettingsMenuOpen(false);
        setPresentationMode((prev) => (prev ? false : prev));
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(target)) {
        setDownloadMenuOpen(false);
      }
      if (settingsMenuRef.current && !settingsMenuRef.current.contains(target)) {
        setSettingsMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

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
    return rec.mismatchCount;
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
      showToast(`Daftar Toko Resmi (${store.entries.length} toko) dikunci & diterapkan`);
    } else {
      showToast('Kunci Daftar Toko Resmi dibuka');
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
    showToast('Cadangan data 5 distributor berhasil dipulihkan');
  };

  const handleResetSnapshot = async () => {
    await clearDatasetsStorage();
    setDatasets(INITIAL_SNAPSHOT_DATASETS);
    setSelectedPdu('all');
    setSelectedYear('all');
    setSelectedMonth('all');
    setUploadOpen(false);
    showToast('Data dikembalikan ke data awal');
  };

  const getExportContext = () => {
    const TAB_LABELS: Record<NavTab, string> = {
      overview: 'Ringkasan Utama',
      distributor: 'Laporan 5 Distributor',
      wilayah: 'Jangkauan Wilayah',
      prioritas: 'Wilayah Prioritas',
      stok: 'Stok Gudang',
      outlet: 'Toko & Pelanggan',
      produk: 'Produk & Sales',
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

    return {
      tabLabel: TAB_LABELS[activeTab],
      pduLabel,
      periodLabel,
      unitLabel: unit === 'karton' ? 'Karton' : 'PCS',
      fileSlug: activeTab,
    };
  };

  const handleExportPdf = async () => {
    if (exportingPdf || exportingPng || !reportRef.current) return;
    setExportingPdf(true);
    try {
      const fileName = await exportCurrentReportToPdf({
        element: reportRef.current,
        ...getExportContext(),
      });
      showToast(`PDF berhasil diunduh: ${fileName}`);
    } catch {
      showToast('Gagal mengekspor PDF. Silakan coba lagi.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportPng = async () => {
    if (exportingPng || exportingPdf || !reportRef.current) return;
    setExportingPng(true);
    try {
      const result = await exportCurrentReportToPng({
        element: reportRef.current,
        ...getExportContext(),
        scale: 3,
      });
      showToast(
        `PNG HD diunduh (${result.width}×${result.height} px): ${result.fileName}`
      );
    } catch {
      showToast('Gagal mengekspor PNG. Silakan coba lagi.');
    } finally {
      setExportingPng(false);
    }
  };

  const handleExportCsv = () => {
    try {
      const result = exportCurrentTableToCsv({
        activeTab,
        metrics,
        datasets,
        selectedPdu,
        selectedYear,
        selectedMonth,
        unit,
      });
      showToast(`CSV diunduh (${result.rowCount} baris): ${result.fileName}`);
    } catch {
      showToast('Gagal mengekspor CSV. Silakan coba lagi.');
    }
  };

  const handleCopyWhatsAppSummary = async () => {
    const priorityReport = computeRegionalPriorityReport(datasets);
    const targets = loadMonthlyTargets();
    const targetProgress = computeTargetProgress(
      datasets,
      targets,
      'realisasi',
      selectedPdu,
      metrics.selectedYear,
      metrics.selectedMonth
    );

    const monthCount = Math.max(1, metrics.monthly.length);
    const urgentStock = metrics.productMix
      .filter((p) => p.realisasiPcs > 0 && p.stockLatestPcs > 0)
      .map((p) => {
        const avg = p.realisasiPcs / monthCount;
        const isi = PRODUCT_MAP[p.kode]?.isiKarton || 288;
        const est = estimateStockoutInfo(p.stockLatestPcs, avg, isi);
        return { name: p.displayName, est };
      })
      .sort((a, b) => a.est.daysCover - b.est.daysCover)[0];

    const scopeLabel =
      selectedPdu === 'all' ? 'Gabungan 5 Distributor' : PDU_MAP[selectedPdu]?.nama ?? selectedPdu;
    const topCities = priorityReport.cities
      .slice(0, 3)
      .map((c) => `${c.kota} (${c.outletGap} toko belum beli)`)
      .join(', ');

    const lines = [
      `*Ringkasan PT Herbacore — ${scopeLabel}*`,
      `Periode: ${metrics.periodLabel}`,
      ``,
      `• Realisasi Jual: ${
        unit === 'karton'
          ? `${fmtDec(metrics.totalRealisasiKarton, 1)} Ktn`
          : `${fmtInt(metrics.totalRealisasiPcs)} PCS`
      }${
        targetProgress.overallAchievementPct !== null
          ? ` (Target ${fmtPct(targetProgress.overallAchievementPct, 0)})`
          : ''
      }`,
      `• Selling-In: ${
        metrics.totalSellingInNetto > 0
          ? `${fmtRupiahCompact(metrics.totalSellingInNetto)} (${fmtDec(metrics.totalSellingInKarton, 1)} Ktn)`
          : '—'
      }`,
      `• Toko Terjangkau: ${
        metrics.coveragePct !== null
          ? `${fmtPct(metrics.coveragePct, 1)} (${fmtInt(metrics.outletTransaksi)}/${fmtInt(metrics.outletResmi)})`
          : `${fmtInt(metrics.outletTransaksi)} toko aktif`
      }`,
      `• Sisa Stok: ${
        unit === 'karton'
          ? `${fmtDec(metrics.totalStockNovKarton, 1)} Ktn`
          : `${fmtInt(metrics.totalStockNovPcs)} PCS`
      }${
        urgentStock
          ? ` · Paling cepat habis: ${urgentStock.name} (${urgentStock.est.estimatedDateLabel}${
              urgentStock.est.suggestedAddKarton > 0
                ? `, saran tambah ${urgentStock.est.suggestedAddKarton} Ktn`
                : ''
            })`
          : ''
      }`,
      `• Area Kosong: ${priorityReport.needsDistributorCount} prov. belum ada distributor`,
      topCities ? `• Fokus Minggu Ini: ${topCities}` : `• Fokus Minggu Ini: Pantau stok & repeat order`,
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast('Ringkasan siap ditempel ke WhatsApp');
    } catch {
      showToast('Gagal menyalin otomatis. Coba izinkan akses papan klip.');
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col transition-colors duration-200">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenUpload={() => handleOpenUpload()}
        presentationMode={presentationMode}
        onExitPresentation={() => setPresentationMode(false)}
      />

      {/* Workspace Filter Strip (outside top header contract) */}
      <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Distributor Filter Segmented Bar (hidden individual PDU buttons on Distributor tab) */}
          {activeTab === 'distributor' || activeTab === 'prioritas' ? (
            <div className="inline-flex items-center px-3.5 py-2 rounded-xl bg-surface border border-hairline text-xs font-semibold text-ink-soft">
              {activeTab === 'prioritas'
                ? 'Rekomendasi dari gabungan 5 distributor & 38 provinsi'
                : 'Perbandingan semua 5 distributor'}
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
              onClick={handleCopyWhatsAppSummary}
              title="Salin ringkasan singkat siap kirim ke WhatsApp"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface border border-hairline text-xs font-semibold text-ink hover:border-accent-text hover:text-accent-text transition-colors whitespace-nowrap cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5 text-accent-text" />
              <span className="hidden sm:inline">Salin WA</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDownloadMenuOpen(false);
                setSettingsMenuOpen(false);
                setPresentationMode((prev) => !prev);
              }}
              title="Sembunyikan menu teknis untuk rapat atau presentasi direksi (Esc untuk keluar)"
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                presentationMode
                  ? 'bg-hero border-hero text-white hover:bg-accent hover:border-accent'
                  : 'bg-surface border-hairline text-ink hover:border-accent-text hover:text-accent-text'
              }`}
            >
              {presentationMode ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Presentation className="w-3.5 h-3.5 text-accent-text" />
              )}
              <span className="hidden sm:inline">
                {presentationMode ? 'Selesai' : 'Presentasi'}
              </span>
            </button>

            {!presentationMode && (
              <>
                {/* Unduh Dropdown */}
                <div ref={downloadMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setDownloadMenuOpen((prev) => !prev);
                      setSettingsMenuOpen(false);
                    }}
                    aria-expanded={downloadMenuOpen}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-hero border border-hero text-xs font-semibold text-white hover:bg-accent hover:border-accent transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {exportingPdf || exportingPng ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">Unduh</span>
                    <ChevronDown className="w-3 h-3 opacity-80" />
                  </button>

                  {downloadMenuOpen && (
                    <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-surface border border-hairline shadow-xl py-1.5 z-40">
                      <button
                        type="button"
                        onClick={() => {
                          setDownloadMenuOpen(false);
                          exportConsolidatedMasterExcel(datasets);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink hover:bg-canvas flex items-center gap-2.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-accent-text shrink-0" />
                        <span>Master Excel (5 PDU)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDownloadMenuOpen(false);
                          handleExportCsv();
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink hover:bg-canvas flex items-center gap-2.5 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-accent-text shrink-0" />
                        <span>Ekspor CSV Tabel</span>
                      </button>
                      <button
                        type="button"
                        disabled={exportingPng || exportingPdf}
                        onClick={() => {
                          setDownloadMenuOpen(false);
                          handleExportPng();
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink hover:bg-canvas disabled:opacity-60 flex items-center gap-2.5 cursor-pointer"
                      >
                        <ImageDown className="w-3.5 h-3.5 text-accent-text shrink-0" />
                        <span>{exportingPng ? 'Membuat PNG…' : 'Simpan Gambar PNG'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={exportingPdf || exportingPng}
                        onClick={() => {
                          setDownloadMenuOpen(false);
                          handleExportPdf();
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink hover:bg-canvas disabled:opacity-60 flex items-center gap-2.5 cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5 text-accent-text shrink-0" />
                        <span>{exportingPdf ? 'Membuat PDF…' : 'Simpan Laporan PDF'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Pengaturan Dropdown */}
                <div ref={settingsMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsMenuOpen((prev) => !prev);
                      setDownloadMenuOpen(false);
                    }}
                    aria-expanded={settingsMenuOpen}
                    aria-label="Pengaturan dan alat admin"
                    title="Pengaturan & Cek Stok"
                    className={`relative inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      settingsMenuOpen || themeOpen
                        ? 'bg-accent text-on-accent border-accent'
                        : 'bg-surface border-hairline text-ink hover:border-accent-text hover:text-accent-text'
                    }`}
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Pengaturan</span>
                    {auditAlertCount > 0 && (
                      <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-[#FEF3C7] text-[#B45309] dark:bg-[#78350F]/40 dark:text-[#FBBF24] text-[10px] font-num font-bold leading-none">
                        {auditAlertCount}
                      </span>
                    )}
                  </button>

                  {settingsMenuOpen && (
                    <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-surface border border-hairline shadow-xl py-1.5 z-40">
                      <button
                        type="button"
                        onClick={() => {
                          setSettingsMenuOpen(false);
                          setAuditModalMode('manual');
                          setAuditModalPdus(
                            selectedPdu === 'all' ? PDU_PROFILES.map((p) => p.id) : [selectedPdu]
                          );
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink hover:bg-canvas flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <ClipboardCheck className="w-3.5 h-3.5 text-accent-text shrink-0" />
                          Cek Stok
                        </span>
                        {auditAlertCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-[#FEF3C7] text-[#B45309] text-[10px] font-num font-bold leading-none">
                            {auditAlertCount}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSettingsMenuOpen(false);
                          setShowIntro(true);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink hover:bg-canvas flex items-center gap-2.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 text-accent-text shrink-0" />
                        <span>Putar Intro</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSettingsMenuOpen(false);
                          setThemeOpen(true);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink hover:bg-canvas flex items-center gap-2.5 cursor-pointer"
                      >
                        <Palette className="w-3.5 h-3.5 text-accent-text shrink-0" />
                        <span>Tema &amp; Warna</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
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
                  <span className="text-ink-muted">Toko belanja:</span>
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
              presentationMode={presentationMode}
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
            <CoverageView
              metrics={metrics}
              datasets={datasets}
              unit={unit}
              selectedPdu={selectedPdu}
              onSelectPdu={setSelectedPdu}
              onOpenUpload={handleOpenUpload}
              presentationMode={presentationMode}
            />
          )}
          {activeTab === 'prioritas' && (
            <PriorityView
              datasets={datasets}
              unit={unit}
              onSelectPduAndNavigate={(pdu, tab) => {
                setSelectedPdu(pdu);
                setActiveTab(tab);
              }}
              onOpenUpload={handleOpenUpload}
              presentationMode={presentationMode}
            />
          )}
          {activeTab === 'stok' && (
            <StockView metrics={metrics} unit={unit} presentationMode={presentationMode} />
          )}
          {activeTab === 'outlet' && (
            <OutletView
              metrics={metrics}
              unit={unit}
              onOpenUpload={handleOpenUpload}
              presentationMode={presentationMode}
            />
          )}
          {activeTab === 'produk' && <ProductSalesView metrics={metrics} unit={unit} />}
          {activeTab === 'meta-ads' && (
            <MetaAdsView
              metrics={metrics}
              datasets={datasets}
              unit={unit}
              onOpenUpload={handleOpenUpload}
              presentationMode={presentationMode}
            />
          )}
        </div>
      </main>

      {/* Quiet minimal footer — hides internal save status during Presentation Mode */}
      <footer className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 border-t border-hairline flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <span>PT Herbacore · Gabungan 5 Distributor</span>
        {presentationMode ? (
          <span>{metrics.periodLabel}</span>
        ) : (
          (() => {
            const uploadedList = Object.values(datasets).filter((d) => d.source === 'uploaded');
            if (uploadedList.length === 0) {
              return <span>Data contoh awal · Upload file Excel asli untuk data terbaru</span>;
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
            const activePduDoc =
              selectedPdu !== 'all' && datasets[selectedPdu]?.source === 'uploaded'
                ? datasets[selectedPdu]
                : null;
            return (
              <span className="inline-flex items-center gap-1.5 font-medium text-accent-text truncate max-w-full">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Tersimpan di browser: {uploadedList.length}/5 PDU dari Excel
                  {activePduDoc?.fileName ? ` · File aktif: ${activePduDoc.fileName}` : ''}
                  {formattedTime ? ` · Update ${formattedTime}` : ''}
                </span>
              </span>
            );
          })()
        )}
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

      {/* Draggable Floating AI Assistant (Herbi) — hidden in Presentation Mode */}
      {!presentationMode && (
        <FloatingAssistant
          datasets={datasets}
          metrics={metrics}
          selectedPdu={selectedPdu}
          activeTab={activeTab}
          unit={unit}
        />
      )}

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
