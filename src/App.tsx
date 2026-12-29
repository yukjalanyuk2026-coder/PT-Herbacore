import { useEffect, useMemo, useState } from 'react';
import { Download, CheckCircle2 } from 'lucide-react';
import {
  DisplayUnit,
  NavTab,
  PduDataset,
  PduId,
  UnitOverrideRule,
  UploadParseResult,
} from './types/data';
import { INITIAL_SNAPSHOT_DATASETS, PDU_MAP, PDU_PROFILES } from './data/masterData';
import { computeCombinedMetrics } from './lib/analytics';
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
    () => computeCombinedMetrics(datasets, selectedPdu),
    [datasets, selectedPdu]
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

          {/* Right controls: Unit toggle + Quick Export */}
          <div className="flex items-center gap-2 shrink-0">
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
      </div>

      {/* Main Infographic Viewport */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5">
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
