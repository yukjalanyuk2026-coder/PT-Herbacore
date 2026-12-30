import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Plus,
  Trash2,
  Archive,
  FolderUp,
  Sparkles,
  Calendar,
} from 'lucide-react';
import {
  BackupEnvelope,
  PduDataset,
  PduId,
  ProductAliasRule,
  UnitOverrideRule,
  UploadParseResult,
} from '../types/data';
import { PDU_MAP, PDU_PROFILES, PRODUCT_MAP, PRODUCT_MASTER } from '../data/masterData';
import { exportConsolidatedMasterExcel, parseExcelFile } from '../lib/excelParser';
import { MONTH_NAMES_ID } from '../lib/analytics';
import { exportBackupJson, parseBackupJsonFile } from '../lib/storage';
import { auditSingleStockList } from '../lib/stockReconciliation';

interface PreviewEntry {
  id: string;
  file: File;
  pduOverride: PduId | null;
  parsed: UploadParseResult;
}

interface UploadModalProps {
  isOpen: boolean;
  initialPdu?: PduId;
  datasets: Record<PduId, PduDataset>;
  unitRules: UnitOverrideRule[];
  productAliases: ProductAliasRule[];
  onClose: () => void;
  onApplyUpload: (pduId: PduId, parsed: UploadParseResult) => void;
  onCommitComplete?: (uploadedPdus: PduId[]) => void;
  onSaveUnitRules: (rules: UnitOverrideRule[]) => void;
  onSaveProductAliases: (aliases: ProductAliasRule[]) => void;
  onRestoreBackup: (envelope: BackupEnvelope) => void;
  onResetSnapshot: () => void;
}

const formatYmLabel = (ym: number): string => {
  const y = Math.floor(ym / 100);
  const m = ym % 100;
  const meta = MONTH_NAMES_ID.find((x) => x.no === m);
  return `${meta?.short || m} ${y}`;
};

const formatYmFull = (ym: number): string => {
  const y = Math.floor(ym / 100);
  const m = ym % 100;
  const meta = MONTH_NAMES_ID.find((x) => x.no === m);
  return `${meta?.name || m} ${y}`;
};

export default function UploadModal({
  isOpen,
  initialPdu,
  datasets,
  unitRules,
  productAliases,
  onClose,
  onApplyUpload,
  onCommitComplete,
  onSaveUnitRules,
  onSaveProductAliases,
  onRestoreBackup,
  onResetSnapshot,
}: UploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [modalTab, setModalTab] = useState<'upload' | 'rules'>('upload');
  const [targetPdu, setTargetPdu] = useState<PduId | 'auto'>(initialPdu || 'auto');
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [previewList, setPreviewList] = useState<PreviewEntry[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [aliasDrafts, setAliasDrafts] = useState<Record<string, string>>({});
  const [checklistYm, setChecklistYm] = useState<number | null>(null);

  // Add custom unit rule inputs
  const [newRulePdu, setNewRulePdu] = useState<PduId | 'all'>('all');
  const [newRuleProd, setNewRuleProd] = useState<string>('K05BT');
  const [newRuleUnit, setNewRuleUnit] = useState<string>('');
  const [newRuleFactor, setNewRuleFactor] = useState<string>('12');

  // Collect all available (tahun, bulanNo) across all 5 PDUs for the checklist
  const availableChecklistYms = useMemo(() => {
    const set = new Set<number>();
    for (const p of PDU_PROFILES) {
      const d = datasets[p.id];
      for (const m of d.monthly) set.add((m.tahun || 2026) * 100 + m.bulanNo);
      for (const s of d.stock) set.add((s.tahun || 2026) * 100 + s.bulanNo);
      for (const s of d.sellingInMonthly) set.add((s.tahun || 2026) * 100 + s.bulanNo);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [datasets]);

  const activeChecklistYm =
    checklistYm && availableChecklistYms.includes(checklistYm)
      ? checklistYm
      : availableChecklistYms[0] || 202611;

  useEffect(() => {
    if (isOpen) {
      setTargetPdu(initialPdu || 'auto');
      setErrorMsg(null);
      setInfoMsg(null);
      setModalTab('upload');
    }
  }, [isOpen, initialPdu]);

  if (!isOpen) return null;

  const getActivePdu = (entry: PreviewEntry): PduId =>
    entry.pduOverride || (targetPdu !== 'auto' ? targetPdu : entry.parsed.detectedPdu) || 'bina-mitra';

  const periodExistsInDataset = (pduId: PduId, tahun: number, bulanNo: number, kind: 'tx' | 'stock' | 'selling-in') => {
    const d = datasets[pduId];
    if (kind === 'tx') {
      return d.monthly.some((m) => (m.tahun || 2026) === tahun && m.bulanNo === bulanNo);
    }
    if (kind === 'stock') {
      return d.stock.some((s) => (s.tahun || 2026) === tahun && s.bulanNo === bulanNo);
    }
    return d.sellingInMonthly.some((s) => (s.tahun || 2026) === tahun && s.bulanNo === bulanNo);
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setParsing(true);
    try {
      const results: PreviewEntry[] = [];
      for (const file of Array.from(files)) {
        const res = await parseExcelFile(
          file,
          targetPdu === 'auto' ? null : targetPdu,
          unitRules,
          productAliases
        );
        results.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          pduOverride: targetPdu === 'auto' ? null : targetPdu,
          parsed: res,
        });
      }
      setPreviewList((prev) => [...prev, ...results]);
    } catch {
      setErrorMsg('Gagal membaca file Excel. Pastikan format file adalah .xlsx, .xls, atau .csv.');
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleChangeEntryPdu = async (entryId: string, newPdu: PduId) => {
    const target = previewList.find((item) => item.id === entryId);
    if (!target) return;
    setParsing(true);
    setErrorMsg(null);
    try {
      const reparsed = await parseExcelFile(target.file, newPdu, unitRules, productAliases);
      setPreviewList((prev) =>
        prev.map((item) =>
          item.id === entryId ? { ...item, pduOverride: newPdu, parsed: reparsed } : item
        )
      );
    } catch {
      setErrorMsg('Gagal membaca ulang file dengan distributor baru.');
    } finally {
      setParsing(false);
    }
  };

  const handleSaveInlineAlias = async (rawName: string, pduId: PduId, draftKey: string) => {
    const kodeProduk = aliasDrafts[draftKey];
    if (!kodeProduk) return;
    const cleaned = rawName.trim().toUpperCase();
    const existingIdx = productAliases.findIndex(
      (a) => a.rawName.trim().toUpperCase() === cleaned && (a.pduId === 'all' || a.pduId === pduId)
    );
    const nextAliases: ProductAliasRule[] =
      existingIdx >= 0
        ? productAliases.map((a, idx) =>
            idx === existingIdx ? { ...a, kodeProduk, pduId: a.pduId } : a
          )
        : [
            ...productAliases,
            {
              id: `alias-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              pduId: 'all',
              rawName: cleaned,
              kodeProduk,
            },
          ];

    onSaveProductAliases(nextAliases);
    setParsing(true);
    setErrorMsg(null);
    try {
      const refreshed: PreviewEntry[] = [];
      for (const item of previewList) {
        const activePdu = item.pduOverride || (targetPdu !== 'auto' ? targetPdu : null);
        const reparsed = await parseExcelFile(item.file, activePdu, unitRules, nextAliases);
        refreshed.push({ ...item, parsed: reparsed });
      }
      setPreviewList(refreshed);
      setAliasDrafts((prev) => {
        const copy = { ...prev };
        delete copy[draftKey];
        return copy;
      });
      setInfoMsg(`Alias "${rawName}" tersimpan ke ${PRODUCT_MAP[kodeProduk]?.displayName || kodeProduk} & file dibaca ulang.`);
    } catch {
      setErrorMsg('Alias disimpan, namun gagal membaca ulang file.');
    } finally {
      setParsing(false);
    }
  };

  const handleCommitAll = () => {
    const uploadedPdus: PduId[] = [];
    for (const entry of previewList) {
      const activePdu = getActivePdu(entry);
      onApplyUpload(activePdu, entry.parsed);
      if (!uploadedPdus.includes(activePdu)) uploadedPdus.push(activePdu);
    }
    setPreviewList([]);
    setInfoMsg(null);
    onClose();
    if (uploadedPdus.length > 0 && onCommitComplete) {
      onCommitComplete(uploadedPdus);
    }
  };

  const handleAddRule = () => {
    const unitTrim = newRuleUnit.trim().toUpperCase();
    const factorNum = parseFloat(newRuleFactor);
    if (!unitTrim || !Number.isFinite(factorNum) || factorNum <= 0) return;
    const rule: UnitOverrideRule = {
      id: `${Date.now()}`,
      pduId: newRulePdu,
      kodeProduk: newRuleProd,
      satuanRaw: unitTrim,
      factorToPcs: factorNum,
    };
    onSaveUnitRules([...unitRules, rule]);
    setNewRuleUnit('');
  };

  const handleRemoveRule = (id: string) => {
    onSaveUnitRules(unitRules.filter((r) => r.id !== id));
  };

  const handleRemoveAlias = (id: string) => {
    onSaveProductAliases(productAliases.filter((a) => a.id !== id));
  };

  const handleRestoreFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const envelope = await parseBackupJsonFile(files[0]);
      onRestoreBackup(envelope);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat file backup JSON.');
    } finally {
      if (backupInputRef.current) backupInputRef.current.value = '';
    }
  };

  const checklistStats = PDU_PROFILES.map((p) => {
    const d = datasets[p.id];
    const y = Math.floor(activeChecklistYm / 100);
    const m = activeChecklistYm % 100;
    const hasTx = d.monthly.some((row) => (row.tahun || 2026) === y && row.bulanNo === m);
    const hasStock = d.stock.some((row) => (row.tahun || 2026) === y && row.bulanNo === m);
    const hasSi = d.sellingInMonthly.some((row) => (row.tahun || 2026) === y && row.bulanNo === m);
    const status =
      hasTx && hasStock ? 'lengkap' : hasTx ? 'tx-only' : hasStock ? 'stock-only' : hasSi ? 'si-only' : 'belum';
    return { profile: p, dataset: d, status, hasTx, hasStock, hasSi };
  });
  const submittedCount = checklistStats.filter((c) => c.status !== 'belum').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0D1A14]/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Pusat Upload & Konsolidasi Excel"
    >
      <div className="bg-surface rounded-2xl border border-hairline w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-hairline flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              Pusat Upload & Konsolidasi 5 PDU
            </h2>
            <p className="text-xs text-ink-muted">
              Upload laporan mentah bulanan langsung di browser — periode & tahun dipisah otomatis
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="p-2 rounded-lg text-ink-soft hover:bg-[#F1F5F3] hover:text-ink transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inner Tabs & Export/Backup actions */}
        <div className="px-6 pt-3 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setModalTab('upload')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                modalTab === 'upload'
                  ? 'border-accent-text text-accent-text'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              Upload Excel
            </button>
            <button
              type="button"
              onClick={() => setModalTab('rules')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                modalTab === 'rules'
                  ? 'border-accent-text text-accent-text'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              Aturan & Alias ({unitRules.length + productAliases.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 mb-2">
            <button
              type="button"
              onClick={() => exportBackupJson(datasets, unitRules, productAliases)}
              title="Simpan cadangan seluruh data 5 PDU, aturan satuan & alias produk ke file .json"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D4DDD8] text-ink text-xs font-semibold hover:border-accent-text hover:text-accent-text transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
              Backup (.json)
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => handleRestoreFile(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              title="Pulihkan snapshot dashboard dari file backup .json"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D4DDD8] text-ink text-xs font-semibold hover:border-accent-text hover:text-accent-text transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderUp className="w-3.5 h-3.5" />
              Restore (.json)
            </button>
            <button
              type="button"
              onClick={() => exportConsolidatedMasterExcel(datasets)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-accent-text text-accent-text text-xs font-semibold hover:bg-accent-soft transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Master Excel
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {modalTab === 'upload' ? (
            <>
              {/* Target PDU selector */}
              <div>
                <label className="block text-xs font-semibold text-ink-soft mb-2">
                  Target Distributor (biarkan Otomatis jika nama file jelas)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTargetPdu('auto')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      targetPdu === 'auto'
                        ? 'bg-hero text-white'
                        : 'bg-canvas text-ink-soft hover:text-ink'
                    }`}
                  >
                    Deteksi Otomatis
                  </button>
                  {PDU_PROFILES.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setTargetPdu(p.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        targetPdu === p.id
                          ? 'bg-accent text-on-accent'
                          : 'bg-canvas text-ink-soft hover:text-ink'
                      }`}
                    >
                      {p.shortName}
                    </button>
                  ))}
                </div>
              </div>

              {/* Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  handleFiles(e.dataTransfer.files);
                }}
                className={`rounded-2xl border-2 border-dashed p-7 text-center transition-colors ${
                  dragging
                    ? 'border-accent-text bg-accent-soft/60'
                    : 'border-hairline bg-surface-soft hover:border-accent-border'
                }`}
              >
                <FileSpreadsheet className="w-9 h-9 text-accent-text mx-auto mb-2.5" />
                <p className="text-sm font-bold text-ink">
                  {parsing
                    ? 'Membaca sheet, mendeteksi tahun & mengonversi satuan...'
                    : 'Tarik & lepas file Excel mentah ke sini (bisa 5 file sekaligus)'}
                </p>
                <p className="text-xs text-ink-muted mt-1">
                  Mendukung laporan mentah Bina Mitra, Binaya, Bouty, Parama, DJS, Selling-In & Master Outlet Resmi
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => handleFiles(e.target.files)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-hero text-white text-xs font-semibold hover:bg-accent transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-4 h-4" />
                  Pilih File Excel
                </button>
              </div>

              {errorMsg && (
                <div className="rounded-xl bg-[#FEF2F2] border border-[#FCA5A5] p-3 text-xs text-[#B91C1C]">
                  {errorMsg}
                </div>
              )}

              {infoMsg && (
                <div className="rounded-xl bg-accent-soft border border-[#99D6CB] p-3 text-xs text-accent-text flex items-center gap-2">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>{infoMsg}</span>
                </div>
              )}

              {/* Live Parse Preview Cards */}
              {previewList.length > 0 && (
                <div className="space-y-3">
                  <p className="text-xs font-bold text-ink">
                    Pratinjau & Koreksi ({previewList.length} file siap diterapkan)
                  </p>
                  {previewList.map((entry) => {
                    const activePdu = getActivePdu(entry);
                    const p = entry.parsed;
                    const needsAttention = !p.pduAutoMatched && !entry.pduOverride;

                    // Deduplicate detected periods by (tahun, bulanNo) for compact Tambah Baru / Timpa badges
                    const periodBadges = new Map<
                      number,
                      { tahun: number; bulanNo: number; label: string; isOverwrite: boolean }
                    >();
                    for (const dp of p.detectedPeriods || []) {
                      const key = dp.tahun * 100 + dp.bulanNo;
                      const exists = periodExistsInDataset(activePdu, dp.tahun, dp.bulanNo, dp.kind);
                      const prev = periodBadges.get(key);
                      periodBadges.set(key, {
                        tahun: dp.tahun,
                        bulanNo: dp.bulanNo,
                        label: formatYmLabel(key),
                        isOverwrite: Boolean(prev?.isOverwrite || exists),
                      });
                    }
                    const badgeList = Array.from(periodBadges.values()).sort(
                      (a, b) => a.tahun * 100 + a.bulanNo - (b.tahun * 100 + b.bulanNo)
                    );

                    return (
                      <div
                        key={entry.id}
                        className={`rounded-xl border p-4 space-y-3 bg-surface ${
                          needsAttention ? 'border-[#F59E0B]' : 'border-hairline'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-ink truncate">
                              {p.fileName}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                              <label className="text-ink-soft font-medium">Distributor:</label>
                              <select
                                aria-label={`Pilih distributor untuk ${p.fileName}`}
                                value={activePdu}
                                disabled={parsing}
                                onChange={(e) => handleChangeEntryPdu(entry.id, e.target.value as PduId)}
                                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold bg-surface cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent/30 ${
                                  needsAttention
                                    ? 'border-[#F59E0B] text-[#B45309]'
                                    : 'border-hairline text-accent-text'
                                }`}
                              >
                                {PDU_PROFILES.map((prof) => (
                                  <option key={prof.id} value={prof.id}>
                                    {prof.nama}
                                  </option>
                                ))}
                              </select>
                              <span className="text-ink-muted">
                                ·{' '}
                                {p.fileKind === 'selling-in'
                                  ? 'Faktur Selling-In'
                                  : p.fileKind === 'master-resmi'
                                  ? 'Master Outlet Resmi'
                                  : 'Transaksi & Stok PDU'}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewList((prev) => prev.filter((item) => item.id !== entry.id))
                            }
                            className="text-xs text-ink-muted hover:text-[#DC2626] cursor-pointer shrink-0"
                          >
                            Hapus
                          </button>
                        </div>

                        {needsAttention && (
                          <div className="rounded-lg bg-[#FFFBEB] border border-[#FCD34D] px-3 py-2 flex items-center gap-2 text-[11px] text-[#92400E]">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Nama distributor tidak terdeteksi otomatis. Pastikan pilihan dropdown di atas sudah sesuai sebelum diterapkan.
                            </span>
                          </div>
                        )}

                        {(() => {
                          const stockAudit = auditSingleStockList(p.stock);
                          if (stockAudit.checked === 0) return null;
                          const hasDiff = stockAudit.mismatches.length > 0;
                          return (
                            <div
                              className={`rounded-lg border px-3 py-2 flex items-start gap-2 text-[11px] ${
                                hasDiff
                                  ? 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                                  : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                              }`}
                            >
                              {hasDiff ? (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              )}
                              <span>
                                <strong>
                                  Audit Stok Otomatis ({stockAudit.matched}/{stockAudit.checked} cocok):
                                </strong>{' '}
                                {hasDiff
                                  ? `Terdeteksi ${stockAudit.mismatches.length} selisih (${stockAudit.mismatches
                                      .slice(0, 3)
                                      .map((m) => `${m.kodeProduk} ${m.selisihPcs > 0 ? '+' : ''}${m.selisihPcs}`)
                                      .join(', ')} PCS) — layar rekonsiliasi otomatis akan terbuka setelah Anda menerapkan update ini.`
                                  : 'Seluruh baris Stok Awal + Masuk − Keluar cocok 100% dengan stok akhir.'}
                              </span>
                            </div>
                          );
                        })()}

                        {/* Detected period list with Tambah Baru / Timpa status */}
                        {badgeList.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-ink-muted mr-1">
                              Periode terdeteksi:
                            </span>
                            {badgeList.map((b) => (
                              <span
                                key={`${entry.id}-${b.tahun}-${b.bulanNo}`}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold font-num ${
                                  b.isOverwrite
                                    ? 'bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]'
                                    : 'bg-accent-soft text-accent-text border border-accent-border'
                                }`}
                              >
                                {b.label} · {b.isOverwrite ? 'Timpa Bulan Lama' : 'Tambah Baru'}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Parsed row counts */}
                        <div className="flex flex-wrap gap-4 text-xs font-num pt-2 border-t border-divider">
                          <span className="inline-flex items-center gap-1 text-accent-text font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {p.salesRowsParsed} baris transaksi
                          </span>
                          <span className="text-ink font-semibold">
                            {p.stockRowsParsed} baris stok
                          </span>
                          {p.sellingIn && p.sellingIn.length > 0 && (
                            <span className="text-[#1D4ED8] font-semibold">
                              {p.sellingIn.length} baris Selling-In
                            </span>
                          )}
                          {p.resmiOutlets && p.resmiOutlets.length > 0 && (
                            <span className="text-ink font-semibold">
                              {p.resmiOutlets.length} outlet resmi
                            </span>
                          )}
                        </div>

                        {/* 1-Click Product Alias Mapping for unrecognized product names */}
                        {p.unknownProducts.length > 0 && (
                          <div className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] p-3 space-y-2">
                            <p className="text-[11px] font-bold text-[#92400E] flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              Petakan Produk Baru (sekali klik, otomatis diingat bulan depan)
                            </p>
                            <div className="space-y-1.5">
                              {p.unknownProducts.slice(0, 6).map((rawName) => {
                                const draftKey = `${entry.id}::${rawName}`;
                                return (
                                  <div
                                    key={draftKey}
                                    className="flex flex-wrap items-center gap-2 text-xs"
                                  >
                                    <span className="font-semibold text-ink min-w-[140px] flex-1 truncate">
                                      "{rawName}"
                                    </span>
                                    <select
                                      aria-label={`Petakan ${rawName} ke SKU resmi`}
                                      value={aliasDrafts[draftKey] || ''}
                                      onChange={(e) =>
                                        setAliasDrafts((prev) => ({
                                          ...prev,
                                          [draftKey]: e.target.value,
                                        }))
                                      }
                                      className="rounded-lg border border-[#D4DDD8] bg-surface px-2 py-1 text-[11px] text-ink"
                                    >
                                      <option value="">Pilih SKU Resmi...</option>
                                      {PRODUCT_MASTER.map((prod) => (
                                        <option key={prod.kode} value={prod.kode}>
                                          {prod.shortCode} — {prod.displayName}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={!aliasDrafts[draftKey] || parsing}
                                      onClick={() => handleSaveInlineAlias(rawName, activePdu, draftKey)}
                                      className="px-2.5 py-1 rounded-lg bg-accent text-on-accent text-[11px] font-semibold hover:bg-[#0D655E] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                                    >
                                      Simpan & Baca Ulang
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {p.warnings.filter(
                          (w) =>
                            !w.includes('tidak terdeteksi otomatis') &&
                            !w.includes('nama produk belum dikenali')
                        ).length > 0 && (
                          <div className="flex items-start gap-1.5 text-[11px] text-[#B45309]">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>
                              {p.warnings
                                .filter(
                                  (w) =>
                                    !w.includes('tidak terdeteksi otomatis') &&
                                    !w.includes('nama produk belum dikenali')
                                )
                                .join(' · ')}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Checklist Setor 5 PDU per Bulan */}
              <div className="pt-2 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-ink">
                      Checklist Setor 5 PDU ({submittedCount}/5 sudah masuk)
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      Pantau distributor mana yang sudah setor data penjualan & stok untuk bulan pilihan
                    </p>
                  </div>
                  <div className="relative inline-flex items-center">
                    <Calendar className="w-3.5 h-3.5 text-accent-text absolute left-2.5 pointer-events-none" />
                    <select
                      aria-label="Pilih bulan checklist setor 5 PDU"
                      value={String(activeChecklistYm)}
                      onChange={(e) => setChecklistYm(Number(e.target.value))}
                      className="pl-7 pr-6 py-1.5 rounded-lg border border-[#D4DDD8] bg-surface text-xs font-semibold text-ink cursor-pointer"
                    >
                      {availableChecklistYms.map((ym) => (
                        <option key={ym} value={String(ym)}>
                          {formatYmFull(ym)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  {checklistStats.map(({ profile: p, dataset: d, status }) => {
                    const badgeStyle =
                      status === 'lengkap'
                        ? 'text-accent-text bg-accent-soft border-accent-border'
                        : status === 'tx-only'
                        ? 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]'
                        : status === 'stock-only'
                        ? 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]'
                        : status === 'si-only'
                        ? 'text-[#6D28D9] bg-[#F5F3FF] border-[#DDD6FE]'
                        : 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]';
                    const statusLabel =
                      status === 'lengkap'
                        ? 'Penjualan + Stok'
                        : status === 'tx-only'
                        ? 'Penjualan saja'
                        : status === 'stock-only'
                        ? 'Stok saja'
                        : status === 'si-only'
                        ? 'Selling-In saja'
                        : 'Belum setor';

                    return (
                      <div
                        key={p.id}
                        className="rounded-xl border border-hairline p-2.5 bg-surface-soft flex flex-col justify-between"
                      >
                        <div>
                          <p className="text-xs font-bold text-ink truncate">{p.shortName}</p>
                          <p className="text-[10px] text-ink-muted mt-0.5 truncate">
                            {d.source === 'uploaded' ? 'File Upload' : 'Snapshot Awal'}
                          </p>
                        </div>
                        <span
                          className={`mt-2 inline-block px-2 py-0.5 rounded-md border text-[10px] font-semibold text-center ${badgeStyle}`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-5">
              <p className="text-xs text-ink-soft">
                Aturan bawaan dari 5 PDU sudah aktif otomatis. Kelola konversi satuan tambahan dan alias nama produk yang Anda simpan agar upload bulan berikutnya langsung terbaca rapi.
              </p>

              {/* Built-in rules summary cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PDU_PROFILES.map((p) => (
                  <div key={p.id} className="rounded-xl border border-hairline bg-surface-soft p-3.5">
                    <p className="text-xs font-bold text-ink">{p.nama}</p>
                    <p className="text-[11px] text-ink-soft mt-1">{p.rawNotes}</p>
                  </div>
                ))}
              </div>

              {/* Saved Product Aliases */}
              <div className="rounded-xl border border-hairline p-4 space-y-2.5">
                <p className="text-xs font-bold text-ink">
                  Alias Nama Produk Tersimpan ({productAliases.length})
                </p>
                {productAliases.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    Belum ada alias tambahan. Saat upload file Excel dengan nama produk baru, Anda dapat memetakannya langsung dari kartu pratinjau.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {productAliases.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between rounded-lg border border-hairline px-3 py-2 text-xs bg-surface-soft"
                      >
                        <span className="text-ink">
                          <strong>"{a.rawName}"</strong> →{' '}
                          <strong className="text-accent-text">
                            {PRODUCT_MAP[a.kodeProduk]?.displayName || a.kodeProduk}
                          </strong>{' '}
                          <span className="text-ink-muted">
                            ({a.pduId === 'all' ? 'Semua PDU' : PDU_MAP[a.pduId].shortName})
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveAlias(a.id)}
                          aria-label="Hapus alias produk"
                          className="text-ink-muted hover:text-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Add new custom rule */}
              <div className="rounded-xl border border-hairline p-4 space-y-3">
                <p className="text-xs font-bold text-ink">Tambah Aturan Konversi Satuan</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <select
                    value={newRulePdu}
                    onChange={(e) => setNewRulePdu(e.target.value as PduId | 'all')}
                    className="rounded-lg border border-[#D4DDD8] px-2.5 py-2 text-xs text-ink bg-surface"
                  >
                    <option value="all">Semua PDU</option>
                    {PDU_PROFILES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.shortName}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newRuleProd}
                    onChange={(e) => setNewRuleProd(e.target.value)}
                    className="rounded-lg border border-[#D4DDD8] px-2.5 py-2 text-xs text-ink bg-surface"
                  >
                    <option value="*">Semua Produk</option>
                    {PRODUCT_MASTER.map((p) => (
                      <option key={p.kode} value={p.kode}>
                        {p.shortCode} ({p.displayName})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Satuan (mis. SLOP)"
                    value={newRuleUnit}
                    onChange={(e) => setNewRuleUnit(e.target.value)}
                    className="rounded-lg border border-[#D4DDD8] px-2.5 py-2 text-xs text-ink"
                  />
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    placeholder="Isi PCS"
                    value={newRuleFactor}
                    onChange={(e) => setNewRuleFactor(e.target.value)}
                    className="rounded-lg border border-[#D4DDD8] px-2.5 py-2 text-xs text-ink font-num"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddRule}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-accent text-on-accent text-xs font-semibold hover:bg-[#0D655E] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Simpan Aturan
                </button>
              </div>

              {/* Saved custom rules */}
              {unitRules.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-ink">Aturan Satuan Tersimpan</p>
                  {unitRules.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-lg border border-hairline px-3 py-2 text-xs"
                    >
                      <span className="text-ink">
                        <strong>{r.pduId === 'all' ? 'Semua PDU' : PDU_MAP[r.pduId].shortName}</strong> ·{' '}
                        {r.kodeProduk === '*' ? 'Semua Produk' : r.kodeProduk} · 1{' '}
                        <strong>{r.satuanRaw}</strong> = <strong className="font-num">{r.factorToPcs} PCS</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveRule(r.id)}
                        aria-label="Hapus aturan"
                        className="text-ink-muted hover:text-[#DC2626] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-hairline bg-surface-soft flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onResetSnapshot}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-[#DC2626] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset ke Snapshot Awal
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#D4DDD8] text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
            >
              Tutup
            </button>
            {previewList.length > 0 && (
              <button
                type="button"
                disabled={parsing}
                onClick={handleCommitAll}
                className="px-5 py-2 rounded-lg bg-accent text-on-accent text-xs font-semibold hover:bg-[#0D655E] cursor-pointer disabled:opacity-50"
              >
                Terapkan {previewList.length} File ke Dashboard
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
