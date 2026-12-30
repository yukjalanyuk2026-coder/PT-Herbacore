import { useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Download, TrendingDown, TrendingUp, X } from 'lucide-react';
import {
  DisplayUnit,
  NavTab,
  PduDataset,
  PduId,
  UnitOverrideRule,
  UploadParseResult,
} from './types/data';
import { INITIAL_SNAPSHOT_DATASETS, PDU_MAP, PDU_PROFILES } from './data/masterData';
import { computeCombinedMetrics, MONTH_NAMES_ID } from './lib/analytics';
import { fmtCompact, fmtDec, fmtInt, fmtPct } from './lib/format';
import { aggregatePduDataset, exportConsolidatedMasterExcel } from './lib/excelParser';
import {
  clearDatasetsStorage,
  loadDatasetsFromStorage,
  loadUnitRules,
  saveDatasetsToStorage,
  saveUnitRules,
} from './lib/storage';
import Header from './components/Header';
import OverviewView from './components/OverviewView';
import DistributorView from './components/DistributorView';
import CoverageView from './components/CoverageView';
import StockView from './components/StockView';
import OutletView from './components/OutletView';
import ProductSalesView from './components/ProductSalesView';
import UploadModal from './components/UploadModal';
import FloatingAssistant from './components/FloatingAssistant';

export default function App() {
  const [datasets, setDatasets] = useState<Record<PduId, PduDataset>>(INITIAL_SNAPSHOT_DATASETS);
  const [unitRules, setUnitRules] = useState<UnitOverrideRule[]>([]);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedPdu, setSelectedPdu] = useState<PduId | 'all'>('all');
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>('all');
  const [unit, setUnit] = useState<DisplayUnit>('karton');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTargetPdu, setUploadTargetPdu] = useState<PduId | undefined>(undefined);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const [saved, rules] = await Promise.all([loadDatasetsFromStorage(), loadUnitRules()]);
      if (!active) return;
      if (saved) setDatasets(saved);
      if (rules && rules.length > 0) setUnitRules(rules);
    })();
    return () => {
      active = false;
    };
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const metrics = useMemo(
    () => computeCombinedMetrics(datasets, selectedPdu, selectedMonth),
    [datasets, selectedPdu, selectedMonth]
  );

  const handleOpenUpload = (pduId?: PduId) => {
    setUploadTargetPdu(pduId);
    setUploadOpen(true);
  };

  const handleApplyUpload = (pduId: PduId, parsed: UploadParseResult) => {
    setDatasets((prev) => {
      const updated: Record<PduId, PduDataset> = {
        ...prev,
        [pduId]: aggregatePduDataset(pduId, prev[pduId], parsed),
      };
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

  const handleResetSnapshot = async () => {
    await clearDatasetsStorage();
    setDatasets(INITIAL_SNAPSHOT_DATASETS);
    setSelectedPdu('all');
    setUploadOpen(false);
    showToast('Data dikembalikan ke snapshot awal');
  };

  return (
    <div className="min-h-screen bg-[#F5F7F6] flex flex-col">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenUpload={() => handleOpenUpload()}
      />

      {/* Workspace Filter Strip (outside top header contract) */}
      <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Distributor Filter Segmented Bar */}
          <div className="flex items-center gap-1 p-1 bg-white border border-[#E2E8E5] rounded-xl overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setSelectedPdu('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedPdu === 'all'
                  ? 'bg-[#14261E] text-white'
                  : 'text-[#52655C] hover:text-[#14261E]'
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
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#52655C] hover:text-[#14261E]'
                }`}
              >
                {p.shortName}
              </button>
            ))}
          </div>

          {/* Right controls: Month filter + Unit toggle + Quick Export */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Month Period Filter (Januari - Desember) */}
            <div className="relative inline-flex items-center">
              <Calendar
                aria-hidden="true"
                className="w-3.5 h-3.5 text-[#0F766E] absolute left-3 pointer-events-none"
              />
              <select
                aria-label="Filter periode bulan"
                value={selectedMonth === 'all' ? 'all' : String(selectedMonth)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedMonth(val === 'all' ? 'all' : Number(val));
                }}
                className={`pl-8 pr-7 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 ${
                  selectedMonth !== 'all'
                    ? 'bg-[#E6F4F1] border-[#0F766E]/40 text-[#0F766E]'
                    : 'bg-white border-[#E2E8E5] text-[#14261E] hover:border-[#0F766E]'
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

            <div className="flex items-center gap-0.5 p-1 bg-white border border-[#E2E8E5] rounded-xl">
              <button
                type="button"
                onClick={() => setUnit('karton')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  unit === 'karton'
                    ? 'bg-[#14261E] text-white'
                    : 'text-[#52655C] hover:text-[#14261E]'
                }`}
              >
                Karton
              </button>
              <button
                type="button"
                onClick={() => setUnit('pcs')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  unit === 'pcs'
                    ? 'bg-[#14261E] text-white'
                    : 'text-[#52655C] hover:text-[#14261E]'
                }`}
              >
                PCS
              </button>
            </div>

            <button
              type="button"
              onClick={() => exportConsolidatedMasterExcel(datasets)}
              title="Download 1 file Excel Master gabungan 5 PDU"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E2E8E5] text-xs font-semibold text-[#14261E] hover:border-[#0F766E] hover:text-[#0F766E] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Master Excel</span>
            </button>
          </div>
        </div>

        {/* Month-over-Month Comparison Strip (visible only when a single month is selected) */}
        {metrics.monthComparison && (
          <div className="mt-3 px-4 py-3 rounded-xl bg-white border border-[#0F766E]/25 flex flex-wrap items-center justify-between gap-3">
            {metrics.monthComparison.hasData ? (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
                <div>
                  <span className="text-[#64756D]">Periode aktif: </span>
                  <span className="font-display font-bold text-[#14261E]">
                    {metrics.monthComparison.monthName} 2026
                  </span>
                </div>

                <div className="flex items-center gap-1.5 tabular-nums">
                  <span className="text-[#64756D]">Realisasi:</span>
                  <span className="font-num font-bold text-[#14261E]">
                    {unit === 'karton'
                      ? `${fmtDec(metrics.monthComparison.realisasiKarton, 1)} Ktn`
                      : `${fmtCompact(metrics.monthComparison.realisasiPcs)} PCS`}
                  </span>
                  {metrics.monthComparison.realisasiDeltaPct !== null &&
                    metrics.monthComparison.prevMonthName && (
                      <span
                        className={`inline-flex items-center gap-0.5 font-num font-semibold ${
                          metrics.monthComparison.realisasiDeltaPct >= 0
                            ? 'text-[#0F766E]'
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
                  <span className="text-[#64756D]">Selling-In:</span>
                  <span className="font-num font-bold text-[#14261E]">
                    {unit === 'karton'
                      ? `${fmtDec(metrics.monthComparison.sellingInKarton, 1)} Ktn`
                      : `${fmtCompact(metrics.monthComparison.sellingInPcs)} PCS`}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 tabular-nums">
                  <span className="text-[#64756D]">Outlet order:</span>
                  <span className="font-num font-bold text-[#14261E]">
                    {fmtInt(metrics.monthComparison.outletOrder)}
                  </span>
                  <span className="text-[#0F766E] font-medium">
                    (+{fmtInt(metrics.monthComparison.newOutlet)} baru)
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-[#14261E]">
                  Belum ada data bulan {metrics.monthComparison.monthName}
                </span>
                <button
                  type="button"
                  onClick={() => handleOpenUpload()}
                  className="text-[#0F766E] font-semibold hover:underline cursor-pointer"
                >
                  Upload Excel {metrics.monthComparison.monthName}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSelectedMonth('all')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#52655C] hover:text-[#14261E] whitespace-nowrap cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Semua bulan
            </button>
          </div>
        )}
      </div>

      {/* Main Infographic Viewport */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5">
        <div key={activeTab} className="report-page-enter">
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
        </div>
      </main>

      {/* Quiet minimal footer with live save status */}
      <footer className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 border-t border-[#E2E8E5] flex flex-wrap items-center justify-between gap-2 text-xs text-[#64756D]">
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
            <span className="inline-flex items-center gap-1.5 font-medium text-[#0F766E]">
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
        onClose={() => setUploadOpen(false)}
        onApplyUpload={handleApplyUpload}
        onSaveUnitRules={handleSaveRules}
        onResetSnapshot={handleResetSnapshot}
      />

      {/* Draggable Floating AI Assistant (Herbi) */}
      <FloatingAssistant
        datasets={datasets}
        metrics={metrics}
        selectedPdu={selectedPdu}
        activeTab={activeTab}
        unit={unit}
      />

      {/* Transient toast confirmation */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#14261E] text-white text-xs font-semibold shadow-lg">
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
