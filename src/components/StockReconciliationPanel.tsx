import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { CombinedViewMetrics, MONTH_NAMES_ID } from '../lib/analytics';
import { PduId } from '../types/data';
import { PDU_PROFILES, PRODUCT_MASTER } from '../data/masterData';
import { fmtInt } from '../lib/format';
import {
  ADJUSTMENT_TYPE_META,
  AdjustmentType,
  StockAdjustmentEntry,
  computeStockReconciliation,
  loadStockAdjustments,
  saveStockAdjustments,
} from '../lib/stockReconciliation';
import { AnimatedNumber } from './Chart3DVisuals';

interface StockReconciliationPanelProps {
  metrics: CombinedViewMetrics;
  autoFocusMismatches?: boolean;
}

type AuditTab = 'movement' | 'carryover' | 'flow';
type StatusFilter = 'all' | 'selisih' | 'cocok';

export default function StockReconciliationPanel({
  metrics,
  autoFocusMismatches = false,
}: StockReconciliationPanelProps) {
  const [adjustments, setAdjustments] = useState<StockAdjustmentEntry[]>(() =>
    loadStockAdjustments()
  );
  const [auditTab, setAuditTab] = useState<AuditTab>('movement');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [formOpen, setFormOpen] = useState(false);
  const formRef = useRef<HTMLDivElement | null>(null);
  const hasAutoFocusedRef = useRef(false);

  // Add adjustment form state
  const defaultPdu: PduId =
    metrics.selectedDatasets.length === 1
      ? metrics.selectedDatasets[0].pduId
      : 'parama';
  const [adjPdu, setAdjPdu] = useState<PduId>(defaultPdu);
  const [adjSku, setAdjSku] = useState<string>('K09BL');
  const [adjMonth, setAdjMonth] = useState<number>(metrics.latestStockMonth || 11);
  const [adjYear, setAdjYear] = useState<number>(
    metrics.selectedYear === 'all' ? 2026 : metrics.selectedYear
  );
  const [adjType, setAdjType] = useState<AdjustmentType>('rusak');
  const [adjQty, setAdjQty] = useState<string>('1');
  const [adjNote, setAdjNote] = useState<string>('');

  useEffect(() => {
    const syncFromStorage = () => setAdjustments(loadStockAdjustments());
    window.addEventListener('herbacore:adjustments-updated', syncFromStorage);
    return () => window.removeEventListener('herbacore:adjustments-updated', syncFromStorage);
  }, []);

  const persistAdjustments = (next: StockAdjustmentEntry[]) => {
    setAdjustments(next);
    saveStockAdjustments(next);
    window.dispatchEvent(new Event('herbacore:adjustments-updated'));
  };

  const datasetsMap = useMemo(() => {
    // Reconstruct full record map from selectedDatasets safely
    const map = {} as Record<PduId, (typeof metrics.selectedDatasets)[number]>;
    for (const d of metrics.selectedDatasets) {
      map[d.pduId] = d;
    }
    return map;
  }, [metrics.selectedDatasets]);

  const selectedPduScope: PduId | 'all' =
    metrics.selectedDatasets.length === 1 ? metrics.selectedDatasets[0].pduId : 'all';

  const report = useMemo(() => {
    // Build a complete map fallback so computeStockReconciliation only reads scoped PDUs
    const fullMap = { ...datasetsMap };
    for (const p of PDU_PROFILES) {
      if (!fullMap[p.id]) {
        fullMap[p.id] = {
          pduId: p.id,
          source: 'snapshot',
          periodLabel: '',
          hasSalesData: false,
          hasStockData: false,
          hasSellingInData: false,
          hasMasterResmi: false,
          outletResmi: 0,
          totalOutletTransaksi: 0,
          outletAktif: 0,
          outletDormant: 0,
          outletRepeat: 0,
          outlet1x: 0,
          sellingInDpp: 0,
          sellingInNetto: 0,
          monthly: [],
          cities: [],
          stock: [],
          sellingInMonthly: [],
          repeatBuckets: [],
          dormantTop: [],
          repeatTop: [],
          salesmen: [],
          channelSplit: [],
          warnings: [],
        };
      }
    }
    return computeStockReconciliation(
      fullMap,
      adjustments,
      selectedPduScope,
      metrics.selectedYear,
      metrics.selectedMonth
    );
  }, [datasetsMap, adjustments, selectedPduScope, metrics.selectedYear, metrics.selectedMonth]);

  useEffect(() => {
    if (!autoFocusMismatches || hasAutoFocusedRef.current) return;
    if (report.mismatchCount > 0) {
      setAuditTab('movement');
      setStatusFilter('selisih');
    } else if (report.carryOverMismatchCount > 0) {
      setAuditTab('carryover');
      setStatusFilter('selisih');
    }
    hasAutoFocusedRef.current = true;
  }, [autoFocusMismatches, report.mismatchCount, report.carryOverMismatchCount]);

  useEffect(() => {
    if (metrics.selectedDatasets.length === 1) {
      setAdjPdu(metrics.selectedDatasets[0].pduId);
    }
  }, [metrics.selectedDatasets]);

  const handleQuickAdjust = (row: (typeof report.movementRows)[number]) => {
    setAdjPdu(row.pduId);
    setAdjSku(row.kodeProduk);
    setAdjMonth(row.bulanNo);
    setAdjYear(row.tahun);
    // recorded - expected > 0 means stock is higher than expected (retur/opname +); < 0 means loss (rusak/ED -)
    if (row.selisihPcs > 0) {
      setAdjType('retur');
      setAdjQty(String(Math.abs(row.selisihPcs)));
      setAdjNote(`Rekonsiliasi selisih +${row.selisihPcs} PCS`);
    } else {
      setAdjType('rusak');
      setAdjQty(String(Math.abs(row.selisihPcs)));
      setAdjNote(`Rekonsiliasi selisih ${row.selisihPcs} PCS`);
    }
    setFormOpen(true);
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleAddAdjustment = () => {
    const qtyNum = Number(adjQty);
    if (!Number.isFinite(qtyNum) || qtyNum === 0) return;
    const entry: StockAdjustmentEntry = {
      id: `adj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pduId: adjPdu,
      tahun: adjYear,
      bulanNo: adjMonth,
      kodeProduk: adjSku,
      tipe: adjType,
      qtyPcs: adjType === 'opname' ? Math.round(qtyNum) : Math.abs(Math.round(qtyNum)),
      catatan: adjNote.trim() || ADJUSTMENT_TYPE_META[adjType].label,
      updatedAt: new Date().toISOString(),
    };
    persistAdjustments([entry, ...adjustments]);
    setAdjQty('1');
    setAdjNote('');
    setFormOpen(false);
  };

  const handleDeleteAdjustment = (id: string) => {
    persistAdjustments(adjustments.filter((a) => a.id !== id));
  };

  const filteredMovement = report.movementRows.filter(
    (r) => statusFilter === 'all' || r.status === statusFilter
  );
  const filteredCarryOver = report.carryOverRows.filter(
    (r) => statusFilter === 'all' || r.status === statusFilter
  );
  const filteredFlow = report.flowChecks.filter((f) => {
    if (statusFilter === 'all') return true;
    const isMatch = Math.abs(f.selisihPcs) < 1;
    return statusFilter === 'cocok' ? isMatch : !isMatch;
  });

  const flowMismatchCount = report.flowChecks.filter((f) => Math.abs(f.selisihPcs) >= 1).length;
  const totalAllMismatches = report.mismatchCount + report.carryOverMismatchCount;

  const activeTabCounts =
    auditTab === 'movement'
      ? {
          all: report.movementRows.length,
          selisih: report.mismatchCount,
          cocok: report.matchedCount,
        }
      : auditTab === 'carryover'
      ? {
          all: report.carryOverRows.length,
          selisih: report.carryOverMismatchCount,
          cocok: report.carryOverRows.length - report.carryOverMismatchCount,
        }
      : {
          all: report.flowChecks.length,
          selisih: flowMismatchCount,
          cocok: report.flowChecks.length - flowMismatchCount,
        };

  const handleToggleOnlyMismatch = () => {
    if (statusFilter === 'selisih') {
      setStatusFilter('all');
      return;
    }
    setStatusFilter('selisih');
    // Automatically jump to the first tab that actually has mismatches
    if (auditTab === 'movement' && report.mismatchCount === 0) {
      if (report.carryOverMismatchCount > 0) setAuditTab('carryover');
      else if (flowMismatchCount > 0) setAuditTab('flow');
    } else if (auditTab === 'carryover' && report.carryOverMismatchCount === 0) {
      if (report.mismatchCount > 0) setAuditTab('movement');
      else if (flowMismatchCount > 0) setAuditTab('flow');
    }
  };

  const totalLossPcs = report.totalRusakPcs + report.totalEdPcs;

  return (
    <section
      className="report-reveal bg-surface rounded-2xl border border-hairline p-5 sm:p-6"
      style={{ ['--reveal-delay' as string]: '220ms' }}
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-accent-text shrink-0" />
            <h2 className="font-display text-lg sm:text-xl font-bold text-ink">
              Rekonsiliasi & Audit Selisih Stok Otomatis
            </h2>
          </div>
          <p className="text-xs text-ink-muted mt-0.5">
            Cek rumus <span className="font-semibold text-ink-soft">Stok Awal + Masuk − Keluar ± Retur/Rusak/ED</span> dibanding stok akhir tercatat
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleOnlyMismatch}
            aria-pressed={statusFilter === 'selisih'}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              statusFilter === 'selisih'
                ? 'bg-[#D97706] text-white border-[#D97706] shadow-xs'
                : totalAllMismatches > 0
                ? 'bg-[#FFFBEB] text-[#B45309] border-[#FCD34D] hover:bg-[#FEF3C7] dark:bg-[#78350F]/30 dark:text-[#FBBF24] dark:border-[#B45309]'
                : 'bg-surface-soft text-ink-soft border-hairline hover:border-accent-border'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Hanya Selisih</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-num font-bold leading-none ${
                statusFilter === 'selisih'
                  ? 'bg-white/25 text-white'
                  : totalAllMismatches > 0
                  ? 'bg-[#FDE68A] text-[#92400E] dark:bg-[#B45309]/50 dark:text-[#FEF3C7]'
                  : 'bg-canvas text-ink-muted'
              }`}
            >
              {totalAllMismatches}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFormOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer shrink-0"
          >
            {formOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            Catat Retur / Rusak / ED
          </button>
        </div>
      </div>

      {/* Inline Manual Retur / Rusak / ED / Opname Logger */}
      {formOpen && (
        <div
          ref={formRef}
          className="mt-4 rounded-xl border border-accent-border bg-accent-soft/40 p-4 space-y-3"
        >
          <p className="text-xs font-bold text-ink">
            Tambah Catatan Retur, Barang Rusak, ED, atau Koreksi Opname (PCS)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink-soft">PDU</span>
              <select
                value={adjPdu}
                onChange={(e) => setAdjPdu(e.target.value as PduId)}
                className="w-full rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink"
              >
                {PDU_PROFILES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.shortName}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink-soft">Produk (SKU)</span>
              <select
                value={adjSku}
                onChange={(e) => setAdjSku(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink"
              >
                {PRODUCT_MASTER.map((pr) => (
                  <option key={pr.kode} value={pr.kode}>
                    {pr.displayName} ({pr.shortCode})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink-soft">Bulan</span>
              <div className="flex gap-1">
                <select
                  value={adjMonth}
                  onChange={(e) => setAdjMonth(Number(e.target.value))}
                  className="flex-1 min-w-0 rounded-lg border border-hairline bg-surface px-2 py-1.5 text-xs font-semibold text-ink"
                >
                  {MONTH_NAMES_ID.map((m) => (
                    <option key={m.no} value={m.no}>
                      {m.short}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={adjYear}
                  onChange={(e) => setAdjYear(Number(e.target.value) || 2026)}
                  className="w-16 rounded-lg border border-hairline bg-surface px-2 py-1.5 text-xs font-num font-semibold text-ink"
                />
              </div>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink-soft">Jenis</span>
              <select
                value={adjType}
                onChange={(e) => setAdjType(e.target.value as AdjustmentType)}
                className="w-full rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink"
              >
                <option value="retur">Retur Masuk (+)</option>
                <option value="rusak">Barang Rusak (−)</option>
                <option value="ed">Kadaluarsa / ED (−)</option>
                <option value="opname">Koreksi Opname (±)</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink-soft">
                Qty (PCS){adjType === 'opname' ? ' ±' : ''}
              </span>
              <input
                type="number"
                value={adjQty}
                onChange={(e) => setAdjQty(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-num font-bold text-ink"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink-soft">Catatan</span>
              <input
                type="text"
                placeholder="mis: 1 btl pecah kirim"
                value={adjNote}
                onChange={(e) => setAdjNote(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </label>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleAddAdjustment}
              className="px-4 py-1.5 rounded-lg bg-hero text-white text-xs font-semibold hover:bg-accent transition-colors cursor-pointer"
            >
              Simpan & Rekonsiliasi
            </button>
          </div>
        </div>
      )}

      {/* 4 Audit Summary KPIs */}
      <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3 pb-5 border-b border-divider">
        <div className="report-card-3d rounded-xl bg-surface-soft border border-hairline px-4 py-3">
          <p className="text-[11px] text-ink-muted">Baris Pergerakan Diaudit</p>
          <p className="stat-val-3d font-num text-xl sm:text-2xl font-bold text-ink mt-1">
            <AnimatedNumber value={report.totalChecked} />
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5">
            {report.carryOverRows.length} cek sambungan bulan
          </p>
        </div>

        <div className="report-card-3d rounded-xl bg-surface-soft border border-hairline px-4 py-3">
          <p className="text-[11px] text-[#16A34A] dark:text-[#4ADE80] font-medium">Cocok 100%</p>
          <p className="stat-val-3d font-num text-xl sm:text-2xl font-bold text-[#16A34A] dark:text-[#4ADE80] mt-1">
            <AnimatedNumber value={report.matchedCount} />
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5">Selisih 0 PCS</p>
        </div>

        <button
          type="button"
          onClick={handleToggleOnlyMismatch}
          title="Klik untuk memfilter hanya produk yang selisih"
          className={`report-card-3d text-left rounded-xl bg-surface-soft border px-4 py-3 cursor-pointer transition-colors ${
            statusFilter === 'selisih'
              ? 'border-[#D97706] ring-1 ring-[#D97706]'
              : 'border-hairline hover:border-[#FCD34D]'
          }`}
        >
          <p className="text-[11px] text-[#D97706] dark:text-[#FBBF24] font-medium">
            Ada Selisih {statusFilter === 'selisih' ? '· Filter Aktif' : ''}
          </p>
          <p className="stat-val-3d font-num text-xl sm:text-2xl font-bold text-[#D97706] dark:text-[#FBBF24] mt-1">
            <AnimatedNumber value={totalAllMismatches} />
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5">
            {report.mismatchCount} mutasi · {report.carryOverMismatchCount} sambungan bln
          </p>
        </button>

        <div className="report-card-3d rounded-xl bg-surface-soft border border-hairline px-4 py-3">
          <p className="text-[11px] text-ink-muted">Retur / Rusak / ED</p>
          <p className="stat-val-3d font-num text-xl sm:text-2xl font-bold text-ink mt-1">
            <AnimatedNumber value={totalLossPcs + report.totalReturPcs} />
            <span className="ml-1 text-xs font-medium text-ink-muted">PCS</span>
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5 font-num">
            +{fmtInt(report.totalReturPcs)} retur · −{fmtInt(totalLossPcs)} rusak/ED
          </p>
        </div>
      </div>

      {/* Tabs + Status Filter */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-canvas rounded-xl">
          {(
            [
              { id: 'movement', label: `Audit Pergerakan (${report.movementRows.length})` },
              { id: 'carryover', label: `Sambungan Bln (${report.carryOverRows.length})` },
              { id: 'flow', label: `Alur SI vs Realisasi (${report.flowChecks.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAuditTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                auditTab === tab.id
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 bg-canvas rounded-lg">
          {(
            [
              { id: 'all', label: `Semua (${activeTabCounts.all})` },
              { id: 'selisih', label: `Selisih (${activeTabCounts.selisih})` },
              { id: 'cocok', label: `Cocok (${activeTabCounts.cocok})` },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStatusFilter(opt.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold font-num transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === opt.id
                  ? opt.id === 'selisih'
                    ? 'bg-[#D97706] text-white shadow-xs'
                    : 'bg-accent text-on-accent shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content Area (Zero Tables — Clean Audit Cards) */}
      <div className="mt-4">
        {auditTab === 'movement' &&
          (filteredMovement.length === 0 ? (
            <div className="rounded-xl border border-dashed border-hairline bg-surface-soft py-8 px-4 text-center text-xs text-ink-muted">
              {statusFilter === 'selisih' ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#16A34A] dark:text-[#4ADE80]">
                  <CheckCircle2 className="w-4 h-4" />
                  Tidak ada produk selisih pada tab ini — seluruh pergerakan cocok 100%.
                </span>
              ) : (
                'Belum ada baris pergerakan stok (dengan kolom Stok Awal, Masuk, Keluar) pada filter ini.'
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredMovement.map((r) => {
                const isOk = r.status === 'cocok';
                const totalManual =
                  r.manualReturPcs + r.manualRusakPcs + r.manualEdPcs + Math.abs(r.manualOpnamePcs);
                return (
                  <div
                    key={r.key}
                    className={`rounded-xl border p-4 bg-surface-soft space-y-2.5 ${
                      isOk ? 'border-hairline' : 'border-[#D97706]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-ink truncate">
                          {r.pduName} · {r.prodName}{' '}
                          <span className="font-num font-normal text-ink-muted">
                            ({r.bulan.slice(0, 3)} {r.tahun})
                          </span>
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-bold shrink-0 ${
                          isOk
                            ? 'text-[#16A34A] dark:text-[#4ADE80]'
                            : 'text-[#D97706] dark:text-[#FBBF24]'
                        }`}
                      >
                        {isOk ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {isOk
                          ? 'Cocok'
                          : `Selisih ${r.selisihPcs > 0 ? '+' : ''}${fmtInt(r.selisihPcs)} PCS`}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-num text-ink-soft">
                      <span>Awal: <strong className="text-ink">{fmtInt(r.stokAwalPcs)}</strong></span>
                      <span>+ Masuk: <strong className="text-ink">{fmtInt(r.masukPcs)}</strong></span>
                      <span>− Keluar: <strong className="text-ink">{fmtInt(r.keluarPcs)}</strong></span>
                      {r.fileRusakPcs > 0 && (
                        <span className="text-[#DC2626]">− Rusak File: {fmtInt(r.fileRusakPcs)}</span>
                      )}
                      {r.manualReturPcs > 0 && (
                        <span className="text-[#0284C7]">+ Retur: {fmtInt(r.manualReturPcs)}</span>
                      )}
                      {r.manualRusakPcs > 0 && (
                        <span className="text-[#DC2626]">− Rusak: {fmtInt(r.manualRusakPcs)}</span>
                      )}
                      {r.manualEdPcs > 0 && (
                        <span className="text-[#B45309]">− ED: {fmtInt(r.manualEdPcs)}</span>
                      )}
                      {r.manualOpnamePcs !== 0 && (
                        <span className="text-[#7C3AED]">
                          Opname: {r.manualOpnamePcs > 0 ? '+' : ''}
                          {fmtInt(r.manualOpnamePcs)}
                        </span>
                      )}
                    </div>

                    <div className="pt-2 border-t border-divider flex flex-wrap items-center justify-between gap-2 text-xs font-num">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="text-ink-muted">
                          Hitungan: <strong className="text-ink">{fmtInt(r.expectedEndPcs)} PCS</strong>
                        </span>
                        <span className="text-ink-muted">
                          Tercatat: <strong className="text-accent-text">{fmtInt(r.recordedEndPcs)} PCS</strong>
                        </span>
                      </div>
                      {!isOk && (
                        <button
                          type="button"
                          onClick={() => handleQuickAdjust(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-accent-soft border border-accent-border text-[11px] font-sans font-semibold text-accent-text hover:bg-accent hover:text-on-accent transition-colors cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          Catat Selisih
                        </button>
                      )}
                    </div>

                    {totalManual > 0 && (
                      <div className="pt-1.5 space-y-1">
                        {r.notes.map((n) => (
                          <div
                            key={n.id}
                            className="flex items-center justify-between gap-2 text-[11px] text-ink-soft"
                          >
                            <span className="truncate">
                              <strong style={{ color: ADJUSTMENT_TYPE_META[n.tipe].color }}>
                                {ADJUSTMENT_TYPE_META[n.tipe].label} ({ADJUSTMENT_TYPE_META[n.tipe].signLabel}
                                {fmtInt(Math.abs(n.qtyPcs))})
                              </strong>{' '}
                              — {n.catatan}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteAdjustment(n.id)}
                              aria-label="Hapus catatan"
                              className="text-ink-muted hover:text-[#DC2626] cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}

        {auditTab === 'carryover' &&
          (filteredCarryOver.length === 0 ? (
            <div className="rounded-xl border border-dashed border-hairline bg-surface-soft py-8 px-4 text-center text-xs text-ink-muted">
              {statusFilter === 'selisih' ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#16A34A] dark:text-[#4ADE80]">
                  <CheckCircle2 className="w-4 h-4" />
                  Tidak ada selisih sambungan bulan — seluruh stok awal & akhir menyambung rapi.
                </span>
              ) : (
                'Tidak ada data sambungan antar bulan (akhir bulan lalu vs awal bulan ini) pada filter ini.'
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredCarryOver.map((r) => {
                const isOk = r.status === 'cocok';
                return (
                  <div
                    key={r.key}
                    className={`rounded-xl border p-4 bg-surface-soft space-y-2 ${
                      isOk ? 'border-hairline' : 'border-[#D97706]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink truncate">
                        {r.pduName} · {r.prodName}
                      </span>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          isOk
                            ? 'text-[#16A34A] dark:text-[#4ADE80]'
                            : 'text-[#D97706] dark:text-[#FBBF24]'
                        }`}
                      >
                        {isOk
                          ? 'Nyambung'
                          : `${r.selisihPcs > 0 ? '+' : ''}${fmtInt(r.selisihPcs)} PCS`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-num text-ink-soft pt-1 border-t border-divider">
                      <span>
                        Akhir {r.prevBulan.slice(0, 3)}: <strong className="text-ink">{fmtInt(r.prevEndingPcs)}</strong>
                      </span>
                      <span>
                        Awal {r.currBulan.slice(0, 3)}: <strong className="text-accent-text">{fmtInt(r.currOpeningPcs)}</strong>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

        {auditTab === 'flow' &&
          (filteredFlow.length === 0 ? (
            <div className="rounded-xl border border-dashed border-hairline bg-surface-soft py-8 px-4 text-center text-xs text-ink-muted">
              {statusFilter === 'selisih' && report.flowChecks.length > 0 ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#16A34A] dark:text-[#4ADE80]">
                  <CheckCircle2 className="w-4 h-4" />
                  Seluruh alur Selling-In vs Realisasi cocok tanpa selisih.
                </span>
              ) : (
                'Cek alur membutuhkan minimal 2 bulan stok serta data Selling-In & Realisasi pada PDU yang sama.'
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredFlow.map((f) => (
                <div
                  key={`${f.pduId}-${f.currBulan}`}
                  className={`rounded-xl border p-4 bg-surface-soft space-y-2 ${
                    Math.abs(f.selisihPcs) < 1 ? 'border-hairline' : 'border-[#D97706]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink">
                      {f.pduName} ({f.prevBulan.slice(0, 3)} → {f.currBulan.slice(0, 3)})
                    </span>
                    <span
                      className={`text-[11px] font-bold font-num ${
                        Math.abs(f.selisihPcs) < 1
                          ? 'text-[#16A34A] dark:text-[#4ADE80]'
                          : 'text-[#D97706] dark:text-[#FBBF24]'
                      }`}
                    >
                      {Math.abs(f.selisihPcs) < 1
                        ? 'Cocok'
                        : `Selisih ${f.selisihPcs > 0 ? '+' : ''}${fmtInt(f.selisihPcs)} PCS`}
                    </span>
                  </div>
                  <p className="text-[11px] font-num text-ink-soft">
                    Stok {f.prevBulan.slice(0, 3)} ({fmtInt(f.prevEndingPcs)}) + SI {f.currBulan.slice(0, 3)} ({fmtInt(f.siMasukPcs)}) − Realisasi ({fmtInt(f.realisasiKeluarPcs)}) = <strong className="text-ink">{fmtInt(f.expectedEndPcs)} PCS</strong>
                  </p>
                  <p className="text-[11px] font-num text-ink-muted">
                    Stok akhir {f.currBulan.slice(0, 3)} tercatat <strong className="text-accent-text">{fmtInt(f.recordedEndPcs)} PCS</strong> (selisih wajar jika beda jadwal kirim / tanggal terima DO).
                  </p>
                </div>
              ))}
            </div>
          ))}
      </div>
    </section>
  );
}
