import { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import {
  PduDataset,
  PduId,
  UnitOverrideRule,
  UploadParseResult,
} from '../types/data';
import { PDU_MAP, PDU_PROFILES, PRODUCT_MASTER } from '../data/masterData';
import { exportConsolidatedMasterExcel, parseExcelFile } from '../lib/excelParser';

interface UploadModalProps {
  isOpen: boolean;
  initialPdu?: PduId;
  datasets: Record<PduId, PduDataset>;
  unitRules: UnitOverrideRule[];
  onClose: () => void;
  onApplyUpload: (pduId: PduId, parsed: UploadParseResult) => void;
  onSaveUnitRules: (rules: UnitOverrideRule[]) => void;
  onResetSnapshot: () => void;
}

export default function UploadModal({
  isOpen,
  initialPdu,
  datasets,
  unitRules,
  onClose,
  onApplyUpload,
  onSaveUnitRules,
  onResetSnapshot,
}: UploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [modalTab, setModalTab] = useState<'upload' | 'rules'>('upload');
  const [targetPdu, setTargetPdu] = useState<PduId | 'auto'>(initialPdu || 'auto');
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [previewList, setPreviewList] = useState<UploadParseResult[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTargetPdu(initialPdu || 'auto');
      setErrorMsg(null);
      setModalTab('upload');
    }
  }, [isOpen, initialPdu]);

  // Add custom rule inputs
  const [newRulePdu, setNewRulePdu] = useState<PduId | 'all'>('all');
  const [newRuleProd, setNewRuleProd] = useState<string>('K05BT');
  const [newRuleUnit, setNewRuleUnit] = useState<string>('');
  const [newRuleFactor, setNewRuleFactor] = useState<string>('12');

  if (!isOpen) return null;

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    setParsing(true);
    try {
      const results: UploadParseResult[] = [];
      for (const file of Array.from(files)) {
        const res = await parseExcelFile(
          file,
          targetPdu === 'auto' ? null : targetPdu,
          unitRules
        );
        results.push(res);
      }
      setPreviewList((prev) => [...prev, ...results]);
    } catch {
      setErrorMsg('Gagal membaca file Excel. Pastikan format file adalah .xlsx, .xls, atau .csv.');
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCommitAll = () => {
    for (const p of previewList) {
      const pid = (targetPdu !== 'auto' ? targetPdu : p.detectedPdu) || 'bina-mitra';
      onApplyUpload(pid, p);
    }
    setPreviewList([]);
    onClose();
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0D1A14]/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Pusat Upload & Konsolidasi Excel"
    >
      <div className="bg-white rounded-2xl border border-[#E2E8E5] w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E2E8E5] flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#14261E]">
              Pusat Upload & Konsolidasi 5 PDU
            </h2>
            <p className="text-xs text-[#64756D]">
              Baca file mentah .xlsx / .xls / .csv langsung di browser — data tersimpan lokal
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="p-2 rounded-lg text-[#52655C] hover:bg-[#F1F5F3] hover:text-[#14261E] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inner Tabs */}
        <div className="px-6 pt-3 border-b border-[#E2E8E5] flex items-center justify-between gap-4">
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setModalTab('upload')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                modalTab === 'upload'
                  ? 'border-[#0F766E] text-[#0F766E]'
                  : 'border-transparent text-[#64756D] hover:text-[#14261E]'
              }`}
            >
              Upload Excel
            </button>
            <button
              type="button"
              onClick={() => setModalTab('rules')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                modalTab === 'rules'
                  ? 'border-[#0F766E] text-[#0F766E]'
                  : 'border-transparent text-[#64756D] hover:text-[#14261E]'
              }`}
            >
              Aturan Konversi Satuan
            </button>
          </div>

          <button
            type="button"
            onClick={() => exportConsolidatedMasterExcel(datasets)}
            className="mb-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#0F766E] text-[#0F766E] text-xs font-semibold hover:bg-[#E6F4F1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Master Excel
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {modalTab === 'upload' ? (
            <>
              {/* Target PDU selector */}
              <div>
                <label className="block text-xs font-semibold text-[#52655C] mb-2">
                  Target Distributor (biarkan Otomatis jika nama file jelas)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTargetPdu('auto')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      targetPdu === 'auto'
                        ? 'bg-[#14261E] text-white'
                        : 'bg-[#F5F7F6] text-[#52655C] hover:text-[#14261E]'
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
                          ? 'bg-[#0F766E] text-white'
                          : 'bg-[#F5F7F6] text-[#52655C] hover:text-[#14261E]'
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
                className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
                  dragging
                    ? 'border-[#0F766E] bg-[#E6F4F1]/60'
                    : 'border-[#CBD5D0] bg-[#FAFCFB] hover:border-[#94A89E]'
                }`}
              >
                <FileSpreadsheet className="w-9 h-9 text-[#0F766E] mx-auto mb-3" />
                <p className="text-sm font-bold text-[#14261E]">
                  {parsing
                    ? 'Membaca sheet & mengonversi satuan...'
                    : 'Tarik & lepas file Excel ke sini (bisa 5 file sekaligus)'}
                </p>
                <p className="text-xs text-[#64756D] mt-1">
                  Mendukung file mentah Bina Mitra, Binaya, Bouty, Parama, DJS, Selling-In, & Master Outlet Resmi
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
                  className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#14261E] text-white text-xs font-semibold hover:bg-[#0F766E] transition-colors cursor-pointer disabled:opacity-50"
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

              {/* Live Parse Preview Cards */}
              {previewList.length > 0 && (
                <div className="space-y-3">
                  <p className="text-xs font-bold text-[#14261E]">
                    Hasil Pembacaan ({previewList.length} file siap dimasukkan)
                  </p>
                  {previewList.map((item, idx) => (
                    <div
                      key={`${item.fileName}-${idx}`}
                      className="rounded-xl border border-[#E2E8E5] bg-white p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#14261E] truncate">
                            {item.fileName}
                          </p>
                          <p className="text-xs text-[#52655C] mt-0.5">
                            Terdeteksi:{' '}
                            <strong className="text-[#0F766E]">
                              {item.detectedPdu ? PDU_MAP[item.detectedPdu].nama : 'Umum'}
                            </strong>{' '}
                            · {item.fileKind === 'selling-in' ? 'Faktur Selling-In' : item.fileKind === 'master-resmi' ? 'Master Outlet Resmi' : 'Transaksi & Stok PDU'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewList((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-xs text-[#64756D] hover:text-[#DC2626] cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-4 text-xs font-num pt-2 border-t border-[#EFF3F1]">
                        <span className="inline-flex items-center gap-1 text-[#0F766E] font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {item.salesRowsParsed} baris transaksi
                        </span>
                        <span className="text-[#14261E] font-semibold">
                          {item.stockRowsParsed} baris stok
                        </span>
                        {item.sellingIn && item.sellingIn.length > 0 && (
                          <span className="text-[#1D4ED8] font-semibold">
                            {item.sellingIn.length} baris Selling-In
                          </span>
                        )}
                        {item.resmiOutlets && item.resmiOutlets.length > 0 && (
                          <span className="text-[#14261E] font-semibold">
                            {item.resmiOutlets.length} outlet resmi
                          </span>
                        )}
                      </div>

                      {item.warnings.length > 0 && (
                        <div className="flex items-start gap-1.5 text-[11px] text-[#B45309]">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>
                            {item.warnings.join(' · ')}
                            {item.unknownProducts.length > 0 &&
                              ` (${item.unknownProducts.slice(0, 3).join(', ')})`}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Current Loaded Status per PDU */}
              <div className="pt-2">
                <p className="text-xs font-semibold text-[#52655C] mb-2.5">
                  Status Data Saat Ini
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  {PDU_PROFILES.map((p) => {
                    const d = datasets[p.id];
                    return (
                      <div
                        key={p.id}
                        className="rounded-lg border border-[#E2E8E5] p-2.5 bg-[#FAFCFB]"
                      >
                        <p className="text-xs font-bold text-[#14261E] truncate">{p.shortName}</p>
                        <p className="text-[10px] text-[#64756D] mt-0.5">
                          {d.source === 'uploaded' ? 'File Upload' : 'Snapshot Awal'}
                        </p>
                        <p
                          className={`text-[10px] font-semibold mt-1 ${
                            d.hasSalesData ? 'text-[#0F766E]' : 'text-[#D97706]'
                          }`}
                        >
                          {d.hasSalesData ? 'Penjualan + Stok' : 'Stok saja'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-5">
              <p className="text-xs text-[#52655C]">
                Aturan bawaan dari 5 PDU sudah aktif otomatis. Tambahkan aturan khusus di bawah bila ada satuan baru bulan depan.
              </p>

              {/* Built-in rules summary cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PDU_PROFILES.map((p) => (
                  <div key={p.id} className="rounded-xl border border-[#E2E8E5] bg-[#FAFCFB] p-3.5">
                    <p className="text-xs font-bold text-[#14261E]">{p.nama}</p>
                    <p className="text-[11px] text-[#52655C] mt-1">{p.rawNotes}</p>
                  </div>
                ))}
              </div>

              {/* Add new custom rule */}
              <div className="rounded-xl border border-[#E2E8E5] p-4 space-y-3">
                <p className="text-xs font-bold text-[#14261E]">Tambah Aturan Konversi Baru</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <select
                    value={newRulePdu}
                    onChange={(e) => setNewRulePdu(e.target.value as PduId | 'all')}
                    className="rounded-lg border border-[#D4DDD8] px-2.5 py-2 text-xs text-[#14261E] bg-white"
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
                    className="rounded-lg border border-[#D4DDD8] px-2.5 py-2 text-xs text-[#14261E] bg-white"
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
                    className="rounded-lg border border-[#D4DDD8] px-2.5 py-2 text-xs text-[#14261E]"
                  />
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    placeholder="Isi PCS"
                    value={newRuleFactor}
                    onChange={(e) => setNewRuleFactor(e.target.value)}
                    className="rounded-lg border border-[#D4DDD8] px-2.5 py-2 text-xs text-[#14261E] font-num"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddRule}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#0D655E] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Simpan Aturan
                </button>
              </div>

              {/* Saved custom rules */}
              {unitRules.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#14261E]">Aturan Tambahan Tersimpan</p>
                  {unitRules.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-lg border border-[#E2E8E5] px-3 py-2 text-xs"
                    >
                      <span className="text-[#14261E]">
                        <strong>{r.pduId === 'all' ? 'Semua PDU' : PDU_MAP[r.pduId].shortName}</strong> ·{' '}
                        {r.kodeProduk === '*' ? 'Semua Produk' : r.kodeProduk} · 1{' '}
                        <strong>{r.satuanRaw}</strong> = <strong className="font-num">{r.factorToPcs} PCS</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveRule(r.id)}
                        aria-label="Hapus aturan"
                        className="text-[#64756D] hover:text-[#DC2626] cursor-pointer"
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
        <div className="px-6 py-4 border-t border-[#E2E8E5] bg-[#FAFCFB] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onResetSnapshot}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64756D] hover:text-[#DC2626] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset ke Snapshot Awal
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#D4DDD8] text-xs font-semibold text-[#14261E] hover:bg-white cursor-pointer"
            >
              Tutup
            </button>
            {previewList.length > 0 && (
              <button
                type="button"
                onClick={handleCommitAll}
                className="px-5 py-2 rounded-lg bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#0D655E] cursor-pointer"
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
