import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardCheck, X } from 'lucide-react';
import { PduDataset, PduId } from '../types/data';
import { PDU_MAP } from '../data/masterData';
import { computeCombinedMetrics } from '../lib/analytics';
import { fmtInt } from '../lib/format';
import {
  StockAdjustmentEntry,
  computeStockReconciliation,
  loadStockAdjustments,
} from '../lib/stockReconciliation';
import { AnimatedNumber } from './Chart3DVisuals';
import StockReconciliationPanel from './StockReconciliationPanel';

interface PostUploadAuditModalProps {
  isOpen: boolean;
  mode?: 'upload' | 'manual';
  uploadedPdus: PduId[];
  datasets: Record<PduId, PduDataset>;
  onClose: () => void;
  onGoToStock: () => void;
}

export default function PostUploadAuditModal({
  isOpen,
  mode = 'upload',
  uploadedPdus,
  datasets,
  onClose,
  onGoToStock,
}: PostUploadAuditModalProps) {
  const [viewAllScope, setViewAllScope] = useState(false);
  const [adjustments, setAdjustments] = useState<StockAdjustmentEntry[]>(() =>
    loadStockAdjustments()
  );

  useEffect(() => {
    if (!isOpen) return;
    setViewAllScope(false);
    setAdjustments(loadStockAdjustments());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onSync = () => setAdjustments(loadStockAdjustments());
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('herbacore:adjustments-updated', onSync);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('herbacore:adjustments-updated', onSync);
    };
  }, [isOpen, onClose]);

  const canToggleScope = uploadedPdus.length === 1;
  const scopedPdu: PduId | 'all' =
    viewAllScope || uploadedPdus.length !== 1 ? 'all' : uploadedPdus[0];

  const auditMetrics = useMemo(
    () => computeCombinedMetrics(datasets, scopedPdu, 'all', 'all'),
    [datasets, scopedPdu]
  );

  const equationTotals = useMemo(() => {
    const rec = computeStockReconciliation(datasets, adjustments, scopedPdu, 'all', 'all');
    let awal = 0;
    let masuk = 0;
    let keluar = 0;
    let penyesuaian = 0;
    let hitungan = 0;
    let tercatat = 0;

    for (const r of rec.movementRows) {
      awal += r.stokAwalPcs;
      masuk += r.masukPcs;
      keluar += r.keluarPcs;
      penyesuaian +=
        -r.fileRusakPcs +
        r.manualReturPcs -
        r.manualRusakPcs -
        r.manualEdPcs +
        r.manualOpnamePcs;
      hitungan += r.expectedEndPcs;
      tercatat += r.recordedEndPcs;
    }

    return {
      rows: rec.totalChecked,
      matched: rec.matchedCount,
      mismatchCount: rec.mismatchCount,
      carryOverMismatchCount: rec.carryOverMismatchCount,
      awal,
      masuk,
      keluar,
      penyesuaian,
      hitungan,
      tercatat,
      selisihBersih: tercatat - hitungan,
    };
  }, [datasets, adjustments, scopedPdu]);

  if (!isOpen) return null;

  const pduNames =
    scopedPdu === 'all'
      ? 'Semua 5 PDU'
      : uploadedPdus.map((id) => PDU_MAP[id]?.shortName || id).join(', ');
  const isAllClean =
    equationTotals.mismatchCount === 0 && equationTotals.carryOverMismatchCount === 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Layar Rekonsiliasi & Audit Selisih Stok"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl bg-canvas border border-hairline shadow-2xl overflow-hidden">
        {/* Sticky Modal Header */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 bg-surface border-b border-hairline shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                isAllClean
                  ? 'bg-accent-soft border-accent-border'
                  : 'bg-[#FFFBEB] border-[#FCD34D] dark:bg-[#78350F]/30 dark:border-[#B45309]'
              }`}
            >
              <ClipboardCheck
                className={`w-5 h-5 ${
                  isAllClean ? 'text-accent-text' : 'text-[#D97706] dark:text-[#FBBF24]'
                }`}
              />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-ink leading-snug">
                {mode === 'upload'
                  ? 'Excel Berhasil Diperbarui — Audit Selisih Stok Otomatis'
                  : 'Rekonsiliasi & Audit Selisih Stok (Awal + Masuk − Keluar)'}
              </h2>
              <p className="text-xs text-ink-muted mt-0.5 truncate">
                Cakupan: <strong className="text-ink">{pduNames}</strong> · Cek otomatis hasil hitungan vs stok akhir tercatat
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canToggleScope && (
              <div className="hidden sm:flex items-center gap-0.5 p-0.5 rounded-lg bg-canvas border border-hairline">
                <button
                  type="button"
                  onClick={() => setViewAllScope(false)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    !viewAllScope ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {PDU_MAP[uploadedPdus[0]]?.shortName}
                </button>
                <button
                  type="button"
                  onClick={() => setViewAllScope(true)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    viewAllScope ? 'bg-hero text-white' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Semua 5 PDU
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup layar rekonsiliasi"
              className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-soft transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Full Interactive Reconciliation Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* Aggregate Equation Banner: Awal + Masuk - Keluar vs Akhir */}
          {equationTotals.rows > 0 && (
            <div
              className={`rounded-2xl border p-4 sm:p-5 ${
                isAllClean
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] dark:bg-[#064E3B]/25 dark:border-[#065F46]'
                  : 'bg-[#FFFBEB] border-[#FCD34D] dark:bg-[#78350F]/20 dark:border-[#B45309]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  {isAllClean ? (
                    <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-[#34D399] shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-[#D97706] dark:text-[#FBBF24] shrink-0" />
                  )}
                  <span className="font-display text-sm font-bold text-ink">
                    {isAllClean
                      ? `Seluruh ${fmtInt(equationTotals.rows)} baris stok cocok 100%`
                      : `Terdeteksi ${fmtInt(equationTotals.mismatchCount)} selisih mutasi & ${fmtInt(equationTotals.carryOverMismatchCount)} selisih sambungan bulan`}
                  </span>
                </div>
                <span className="text-[11px] font-semibold font-num text-ink-soft">
                  Rumus: Awal + Masuk − Keluar {equationTotals.penyesuaian !== 0 ? '± Penyesuaian ' : ''}= Akhir
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center">
                <div className="rounded-xl bg-surface/90 border border-hairline px-3 py-2">
                  <p className="text-[10.5px] text-ink-muted">Stok Awal</p>
                  <p className="font-num text-sm sm:text-base font-bold text-ink">
                    <AnimatedNumber value={equationTotals.awal} />
                  </p>
                </div>
                <div className="rounded-xl bg-surface/90 border border-hairline px-3 py-2">
                  <p className="text-[10.5px] text-accent-text">+ Masuk</p>
                  <p className="font-num text-sm sm:text-base font-bold text-accent-text">
                    <AnimatedNumber value={equationTotals.masuk} />
                  </p>
                </div>
                <div className="rounded-xl bg-surface/90 border border-hairline px-3 py-2">
                  <p className="text-[10.5px] text-ink-muted">− Keluar</p>
                  <p className="font-num text-sm sm:text-base font-bold text-ink">
                    <AnimatedNumber value={equationTotals.keluar} />
                  </p>
                </div>
                <div className="rounded-xl bg-surface/90 border border-hairline px-3 py-2">
                  <p className="text-[10.5px] text-ink-muted">= Hitungan</p>
                  <p className="font-num text-sm sm:text-base font-bold text-ink">
                    <AnimatedNumber value={equationTotals.hitungan} />
                  </p>
                </div>
                <div className="rounded-xl bg-surface/90 border border-hairline px-3 py-2">
                  <p className="text-[10.5px] text-accent-text">Stok Akhir</p>
                  <p className="font-num text-sm sm:text-base font-bold text-accent-text">
                    <AnimatedNumber value={equationTotals.tercatat} />
                  </p>
                </div>
                <div className="rounded-xl bg-surface/90 border border-hairline px-3 py-2">
                  <p className="text-[10.5px] font-medium text-ink-muted">Selisih Bersih</p>
                  <p
                    className={`font-num text-sm sm:text-base font-bold ${
                      equationTotals.selisihBersih === 0
                        ? 'text-[#16A34A] dark:text-[#4ADE80]'
                        : 'text-[#D97706] dark:text-[#FBBF24]'
                    }`}
                  >
                    {equationTotals.selisihBersih > 0 ? '+' : ''}
                    <AnimatedNumber value={equationTotals.selisihBersih} />
                  </p>
                </div>
              </div>
            </div>
          )}

          <StockReconciliationPanel metrics={auditMetrics} autoFocusMismatches />
        </div>

        {/* Sticky Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3.5 bg-surface border-t border-hairline shrink-0">
          <p className="text-[11px] text-ink-muted">
            Catatan Retur, Rusak, ED, atau Opname langsung tersimpan dan otomatis disinkronkan ke menu Stok.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onGoToStock}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-hairline bg-surface-soft text-xs font-semibold text-ink hover:border-accent-border transition-colors cursor-pointer"
            >
              Buka Menu Stok <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              Selesai & Lihat Dashboard
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

