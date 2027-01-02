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
  Lock,
  Unlock,
  Database,
  History,
} from 'lucide-react';
import {
  BackupEnvelope,
  MasterOutletStore,
  MasterProductUnitStore,
  PduDataset,
  PduId,
  ProductAliasRule,
  UnitOverrideRule,
  UploadedFileRecord,
  UploadParseResult,
} from '../types/data';
import { PDU_MAP, PDU_PROFILES, PRODUCT_MAP, PRODUCT_MASTER } from '../data/masterData';
import {
  ForcedFileKind,
  downloadMasterOutletTemplate,
  downloadMasterSatuanTemplate,
  exportConsolidatedMasterExcel,
  parseExcelFile,
} from '../lib/excelParser';
import { MONTH_NAMES_ID } from '../lib/analytics';
import {
  clearArchivedExcelFiles,
  deleteArchivedExcelFile,
  downloadArchivedExcelFile,
  exportBackupJson,
  loadUploadHistory,
  parseBackupJsonFile,
  saveUploadedFileArchive,
} from '../lib/storage';
import { auditSingleStockList } from '../lib/stockReconciliation';
import UploadHistoryPanel, {
  computeLatestRecordIds,
  formatUploadTime,
} from './UploadHistoryPanel';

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
  masterOutlets: MasterOutletStore | null;
  masterProductUnits: MasterProductUnitStore | null;
  onClose: () => void;
  onApplyUpload: (pduId: PduId, parsed: UploadParseResult) => void;
  onCommitComplete?: (uploadedPdus: PduId[]) => void;
  onSaveUnitRules: (rules: UnitOverrideRule[]) => void;
  onSaveProductAliases: (aliases: ProductAliasRule[]) => void;
  onSaveMasterOutlets: (store: MasterOutletStore | null) => void;
  onSaveMasterProductUnits: (store: MasterProductUnitStore | null) => void;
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
  masterOutlets,
  masterProductUnits,
  onClose,
  onApplyUpload,
  onCommitComplete,
  onSaveUnitRules,
  onSaveProductAliases,
  onSaveMasterOutlets,
  onSaveMasterProductUnits,
  onRestoreBackup,
  onResetSnapshot,
}: UploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const masterOutletInputRef = useRef<HTMLInputElement | null>(null);
  const masterUnitInputRef = useRef<HTMLInputElement | null>(null);
  const [modalTab, setModalTab] = useState<'upload' | 'history' | 'master' | 'rules'>('upload');
  const [targetPdu, setTargetPdu] = useState<PduId | 'auto'>(initialPdu || 'auto');
  const [forcedKind, setForcedKind] = useState<ForcedFileKind>('auto');
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [previewList, setPreviewList] = useState<PreviewEntry[]>([]);
  const [uploadHistory, setUploadHistory] = useState<UploadedFileRecord[]>([]);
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

  const latestHistoryIds = useMemo(() => computeLatestRecordIds(uploadHistory), [uploadHistory]);

  useEffect(() => {
    if (isOpen) {
      setTargetPdu(initialPdu || 'auto');
      setErrorMsg(null);
      setInfoMsg(null);
      setModalTab('upload');
      loadUploadHistory().then(setUploadHistory);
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
          productAliases,
          forcedKind,
          masterProductUnits?.entries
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

  const handleUploadMasterOutlet = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setParsing(true);
    try {
      const file = files[0];
      const res = await parseExcelFile(
        file,
        null,
        unitRules,
        productAliases,
        'master-resmi',
        masterProductUnits?.entries
      );
      if (!res.resmiOutlets || res.resmiOutlets.length === 0) {
        setErrorMsg('Tidak ada baris outlet resmi yang terbaca. Gunakan template Excel atau pastikan ada kolom Nama Outlet.');
        return;
      }
      const nextStore: MasterOutletStore = {
        locked: true,
        fileName: file.name,
        uploadedAt: new Date().toISOString(),
        entries: res.resmiOutlets,
      };
      onSaveMasterOutlets(nextStore);
      const updatedHist = await saveUploadedFileArchive(
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          fileName: file.name,
          fileSize: file.size,
          uploadedAt: nextStore.uploadedAt,
          kind: 'master-resmi',
          targetPdus: [],
          periods: [],
          salesRows: 0,
          stockRows: 0,
          sellingInRows: 0,
          masterRows: res.resmiOutlets.length,
          sheetsSummary: res.sheetsFound,
          hasFileBlob: false,
        },
        file
      );
      setUploadHistory(updatedHist);
      setInfoMsg(`Daftar Toko Resmi (${res.resmiOutlets.length} toko) berhasil diunggah, dikunci & disimpan.`);
    } catch {
      setErrorMsg('Gagal membaca file Daftar Toko Resmi.');
    } finally {
      setParsing(false);
      if (masterOutletInputRef.current) masterOutletInputRef.current.value = '';
    }
  };

  const handleUploadMasterSatuan = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setParsing(true);
    try {
      const file = files[0];
      const res = await parseExcelFile(
        file,
        null,
        unitRules,
        productAliases,
        'master-satuan',
        undefined
      );
      if (!res.masterProductUnits || res.masterProductUnits.length === 0) {
        setErrorMsg('Tidak ada baris produk/satuan yang terbaca. Gunakan template Excel Master Produk & Satuan.');
        return;
      }
      const nextStore: MasterProductUnitStore = {
        locked: true,
        fileName: file.name,
        uploadedAt: new Date().toISOString(),
        entries: res.masterProductUnits,
      };
      onSaveMasterProductUnits(nextStore);
      const updatedHist = await saveUploadedFileArchive(
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          fileName: file.name,
          fileSize: file.size,
          uploadedAt: nextStore.uploadedAt,
          kind: 'master-satuan',
          targetPdus: [],
          periods: [],
          salesRows: 0,
          stockRows: 0,
          sellingInRows: 0,
          masterRows: res.masterProductUnits.length,
          sheetsSummary: res.sheetsFound,
          hasFileBlob: false,
        },
        file
      );
      setUploadHistory(updatedHist);
      setInfoMsg(`Master Produk & Satuan (${res.masterProductUnits.length} SKU) berhasil diunggah, dikunci & diarsipkan.`);
    } catch {
      setErrorMsg('Gagal membaca file Master Produk & Satuan.');
    } finally {
      setParsing(false);
      if (masterUnitInputRef.current) masterUnitInputRef.current.value = '';
    }
  };

  const handleChangeEntryPdu = async (entryId: string, newPdu: PduId) => {
    const target = previewList.find((item) => item.id === entryId);
    if (!target) return;
    setParsing(true);
    setErrorMsg(null);
    try {
      const reparsed = await parseExcelFile(
        target.file,
        newPdu,
        unitRules,
        productAliases,
        target.parsed.fileKind === 'unknown' ? forcedKind : target.parsed.fileKind,
        masterProductUnits?.entries
      );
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

  const handleChangeEntryKind = async (entryId: string, newKind: ForcedFileKind) => {
    const target = previewList.find((item) => item.id === entryId);
    if (!target) return;
    setParsing(true);
    setErrorMsg(null);
    try {
      const activePdu = target.pduOverride || (targetPdu !== 'auto' ? targetPdu : null);
      const reparsed = await parseExcelFile(
        target.file,
        activePdu,
        unitRules,
        productAliases,
        newKind,
        masterProductUnits?.entries
      );
      setPreviewList((prev) =>
        prev.map((item) => (item.id === entryId ? { ...item, parsed: reparsed } : item))
      );
    } catch {
      setErrorMsg('Gagal membaca ulang file dengan jenis file baru.');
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
        const reparsed = await parseExcelFile(
          item.file,
          activePdu,
          unitRules,
          nextAliases,
          item.parsed.fileKind === 'unknown' ? forcedKind : item.parsed.fileKind,
          masterProductUnits?.entries
        );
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

  const handleCommitAll = async () => {
    const stockTouchedPdus: PduId[] = [];
    for (const entry of previewList) {
      const p = entry.parsed;
      const activePdu = getActivePdu(entry);
      const touchedForRecord = new Set<PduId>();

      if (p.resmiOutlets && p.resmiOutlets.length > 0) {
        onSaveMasterOutlets({
          locked: true,
          fileName: p.fileName,
          uploadedAt: new Date().toISOString(),
          entries: p.resmiOutlets,
        });
      }

      if (p.masterProductUnits && p.masterProductUnits.length > 0) {
        onSaveMasterProductUnits({
          locked: true,
          fileName: p.fileName,
          uploadedAt: new Date().toISOString(),
          entries: p.masterProductUnits,
        });
      }

      const hasTx = p.transactions.length > 0;
      const hasStock = p.stock.length > 0;
      const hasSi = Boolean(p.sellingIn && p.sellingIn.length > 0);

      if (hasTx || hasStock || hasSi) {
        if (p.multiPduSellingIn || p.multiPduTransactions || p.multiPduStock) {
          const txByPdu = new Map<PduId, typeof p.transactions>();
          const stockByPdu = new Map<PduId, typeof p.stock>();
          const siByPdu = new Map<PduId, NonNullable<typeof p.sellingIn>>();

          for (const row of p.transactions) {
            const target = p.multiPduTransactions ? row.pduId : activePdu;
            const list = txByPdu.get(target) || [];
            list.push({ ...row, pduId: target });
            txByPdu.set(target, list);
            touchedForRecord.add(target);
          }
          for (const row of p.stock) {
            const target = p.multiPduStock ? row.pduId : activePdu;
            const list = stockByPdu.get(target) || [];
            list.push({ ...row, pduId: target });
            stockByPdu.set(target, list);
            touchedForRecord.add(target);
          }
          for (const row of p.sellingIn || []) {
            const target = p.multiPduSellingIn ? row.pduId : activePdu;
            const list = siByPdu.get(target) || [];
            list.push({ ...row, pduId: target });
            siByPdu.set(target, list);
            touchedForRecord.add(target);
          }

          for (const pduId of touchedForRecord) {
            const pduTx = txByPdu.get(pduId) || [];
            const pduStock = stockByPdu.get(pduId) || [];
            const pduSi = siByPdu.get(pduId) || [];
            onApplyUpload(pduId, {
              ...p,
              detectedPdu: pduId,
              transactions: pduTx,
              stock: pduStock,
              sellingIn: pduSi,
              salesRowsParsed: pduTx.length,
              stockRowsParsed: pduStock.length,
            });
            if ((pduTx.length > 0 || pduStock.length > 0) && !stockTouchedPdus.includes(pduId)) {
              stockTouchedPdus.push(pduId);
            }
          }
        } else {
          touchedForRecord.add(activePdu);
          onApplyUpload(activePdu, p);
          if (p.stockRowsParsed > 0 || p.salesRowsParsed > 0) {
            if (!stockTouchedPdus.includes(activePdu)) stockTouchedPdus.push(activePdu);
          }
        }
      }

      // Archive original Excel file + metadata so user can compare new vs old filenames anytime
      const recordKind: UploadedFileRecord['kind'] =
        p.fileKind === 'unknown' ? 'pdu-sales-stock' : p.fileKind;
      const periodLabels = Array.from(
        new Set((p.detectedPeriods || []).map((dp) => formatYmLabel(dp.tahun * 100 + dp.bulanNo)))
      );
      const sheetSummaryLabels = (p.sheetSummaries || [])
        .filter((s) => s.kind !== 'skipped')
        .map((s) => `${s.sheetName} (${s.rowsParsed})`);
      const updatedHistory = await saveUploadedFileArchive(
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          fileName: entry.file.name,
          fileSize: entry.file.size,
          uploadedAt: new Date().toISOString(),
          kind: recordKind,
          targetPdus: Array.from(touchedForRecord),
          periods: periodLabels,
          salesRows: p.transactions.length,
          stockRows: p.stock.length,
          sellingInRows: p.sellingIn?.length || 0,
          masterRows: (p.resmiOutlets?.length || 0) + (p.masterProductUnits?.length || 0),
          sheetsSummary: sheetSummaryLabels,
          hasFileBlob: false,
        },
        entry.file
      );
      setUploadHistory(updatedHistory);
    }
    setPreviewList([]);
    setInfoMsg(null);
    onClose();
    if (stockTouchedPdus.length > 0 && onCommitComplete) {
      onCommitComplete(stockTouchedPdus);
    }
  };

  const handleDownloadArchivedFile = async (record: UploadedFileRecord) => {
    const ok = await downloadArchivedExcelFile(record);
    if (!ok) {
      setErrorMsg('File Excel asli tidak tersedia di penyimpanan browser ini.');
    }
  };

  const handleDeleteArchivedFile = async (id: string) => {
    const next = await deleteArchivedExcelFile(id);
    setUploadHistory(next);
  };

  const handleClearArchive = async () => {
    await clearArchivedExcelFiles();
    setUploadHistory([]);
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
              Upload Laporan Excel (5 Distributor)
            </h2>
            <p className="text-xs text-ink-muted">
              Upload laporan bulanan langsung di sini — bulan & tahun dipisah otomatis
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
              onClick={() => setModalTab('history')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                modalTab === 'history'
                  ? 'border-accent-text text-accent-text'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              File Tersimpan
              {uploadHistory.length > 0 && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-accent-soft text-accent-text text-[10px] font-bold font-num">
                  {uploadHistory.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setModalTab('master')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                modalTab === 'master'
                  ? 'border-accent-text text-accent-text'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              Data Master
              {(masterOutlets?.locked || masterProductUnits?.locked) && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-accent-soft text-accent-text text-[10px] font-bold">
                  {(masterOutlets?.locked ? 1 : 0) + (masterProductUnits?.locked ? 1 : 0)}/2
                </span>
              )}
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
              onClick={() =>
                exportBackupJson(
                  datasets,
                  unitRules,
                  productAliases,
                  masterOutlets,
                  masterProductUnits
                )
              }
              title="Simpan cadangan semua data 5 distributor, data acuan & aturan satuan ke file .json"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D4DDD8] text-ink text-xs font-semibold hover:border-accent-text hover:text-accent-text transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
              Simpan Cadangan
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
              title="Pulihkan semua data dashboard dari file cadangan .json"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D4DDD8] text-ink text-xs font-semibold hover:border-accent-text hover:text-accent-text transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderUp className="w-3.5 h-3.5" />
              Pulihkan Data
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
              {/* File Kind selector */}
              <div>
                <label className="block text-xs font-semibold text-ink-soft mb-2">
                  Jenis File (pilih manual bila nama file Selling-In / Master tidak standar)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'auto', label: 'Deteksi Otomatis' },
                      { id: 'pdu-sales-stock', label: 'Transaksi & Stok PDU' },
                      { id: 'selling-in', label: 'Selling-In (Faktur)' },
                      { id: 'master-resmi', label: 'Daftar Toko Resmi' },
                      { id: 'master-satuan', label: 'Daftar Satuan Produk' },
                    ] as const
                  ).map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setForcedKind(k.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        forcedKind === k.id
                          ? 'bg-accent text-on-accent'
                          : 'bg-canvas text-ink-soft hover:text-ink'
                      }`}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Target PDU selector */}
              <div>
                <label className="block text-xs font-semibold text-ink-soft mb-2">
                  Target Distributor (biarkan Otomatis jika nama file jelas / file multi-PDU)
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
                  Mendukung laporan mentah Bina Mitra, Binaya, Bouty, Parama, DJS, Selling-In &amp; Daftar Toko Resmi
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
                              <label className="text-ink-soft font-medium">Jenis:</label>
                              <select
                                aria-label={`Jenis file untuk ${p.fileName}`}
                                value={p.fileKind === 'unknown' ? 'pdu-sales-stock' : p.fileKind}
                                disabled={parsing}
                                onChange={(e) => handleChangeEntryKind(entry.id, e.target.value as ForcedFileKind)}
                                className="rounded-lg border border-hairline px-2 py-1 text-xs font-semibold bg-surface text-ink cursor-pointer"
                              >
                                <option value="pdu-sales-stock">Transaksi & Stok PDU</option>
                                <option value="selling-in">Selling-In (Faktur)</option>
                                <option value="master-resmi">Daftar Toko Resmi</option>
                                <option value="master-satuan">Daftar Satuan Produk</option>
                              </select>
                              {!p.multiPduSellingIn && p.fileKind !== 'master-satuan' && p.fileKind !== 'master-resmi' && (
                                <>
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
                                </>
                              )}
                              {p.multiPduSellingIn && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-accent-soft text-accent-text text-[11px] font-semibold">
                                  Multi-PDU otomatis terpisah
                                </span>
                              )}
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
                                  Cek Stok Otomatis ({stockAudit.matched}/{stockAudit.checked} cocok):
                                </strong>{' '}
                                {hasDiff
                                  ? `Ada ${stockAudit.mismatches.length} angka selisih (${stockAudit.mismatches
                                      .slice(0, 3)
                                      .map((m) => `${m.kodeProduk} ${m.selisihPcs > 0 ? '+' : ''}${m.selisihPcs}`)
                                      .join(', ')} PCS) — layar cek stok akan terbuka setelah Anda simpan.`
                                  : 'Semua baris Stok Awal + Masuk − Keluar cocok 100% dengan stok akhir.'}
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
                          {p.masterProductUnits && p.masterProductUnits.length > 0 && (
                            <span className="text-accent-text font-semibold">
                              {p.masterProductUnits.length} master satuan SKU
                            </span>
                          )}
                        </div>

                        {p.sheetSummaries && p.sheetSummaries.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="text-ink-muted font-medium mr-1">
                              Sheet terbaca ({p.sheetSummaries.filter((s) => s.kind !== 'skipped').length}/{p.sheetSummaries.length}):
                            </span>
                            {p.sheetSummaries.map((ss) => {
                              const labelMap: Record<typeof ss.kind, string> = {
                                'selling-in': 'Selling-In',
                                'selling-out': 'Selling-Out',
                                stock: 'Stok',
                                'master-resmi': 'Outlet Resmi',
                                'master-satuan': 'Master Satuan',
                                skipped: 'Dilewati',
                              };
                              const styleMap: Record<typeof ss.kind, string> = {
                                'selling-in': 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
                                'selling-out': 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]',
                                stock: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
                                'master-resmi': 'bg-[#F5F3FF] text-[#5B21B6] border-[#DDD6FE]',
                                'master-satuan': 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]',
                                skipped: 'bg-surface-soft text-ink-muted border-hairline',
                              };
                              return (
                                <span
                                  key={`${entry.id}-sh-${ss.sheetName}`}
                                  title={ss.note || `${labelMap[ss.kind]}: ${ss.rowsParsed} baris`}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold font-num border ${styleMap[ss.kind]}`}
                                >
                                  {ss.sheetName}: {labelMap[ss.kind]}
                                  {ss.kind !== 'skipped' ? ` (${ss.rowsParsed})` : ''}
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {p.multiPduSellingIn && p.sellingIn && p.sellingIn.length > 0 && (() => {
                          const byPdu = new Map<PduId, { rows: number; karton: number }>();
                          for (const si of p.sellingIn) {
                            const prev = byPdu.get(si.pduId) || { rows: 0, karton: 0 };
                            prev.rows += 1;
                            prev.karton += si.karton;
                            byPdu.set(si.pduId, prev);
                          }
                          return (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="text-ink-muted font-medium mr-1">
                                Pembagian per PDU:
                              </span>
                              {PDU_PROFILES.map((prof) => {
                                const info = byPdu.get(prof.id);
                                return (
                                  <span
                                    key={`${entry.id}-si-${prof.id}`}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold font-num border ${
                                      info
                                        ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                                        : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
                                    }`}
                                  >
                                    {prof.nama}:{' '}
                                    {info
                                      ? `${info.rows} brs (${info.karton.toFixed(1).replace('.', ',')} Ktn)`
                                      : 'kosong'}
                                  </span>
                                );
                              })}
                            </div>
                          );
                        })()}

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
                          <p
                            title={d.fileName || 'Data Awal'}
                            className="text-[10px] text-ink-muted mt-0.5 truncate"
                          >
                            {d.source === 'uploaded' && d.fileName ? d.fileName : 'Data Awal'}
                          </p>
                          {d.source === 'uploaded' && d.uploadedAt && (
                            <p className="text-[9px] text-ink-muted/80 font-num truncate">
                              {formatUploadTime(d.uploadedAt)}
                            </p>
                          )}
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

              {/* Quick glimpse of recently saved Excel files so user can verify old vs new filename */}
              {uploadHistory.length > 0 && (
                <div className="pt-1 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-ink">
                      File Excel Terakhir Disimpan
                    </p>
                    <button
                      type="button"
                      onClick={() => setModalTab('history')}
                      className="text-[11px] font-semibold text-accent-text hover:underline cursor-pointer"
                    >
                      Lihat semua ({uploadHistory.length}) →
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {uploadHistory.slice(0, 3).map((rec) => {
                      const isLatest = latestHistoryIds.has(rec.id);
                      return (
                        <div
                          key={rec.id}
                          className="rounded-lg border border-hairline bg-surface-soft px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2">
                            <FileSpreadsheet className="w-3.5 h-3.5 text-accent-text shrink-0" />
                            <span className="font-semibold text-ink truncate">
                              {rec.fileName}
                            </span>
                            <span
                              className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                isLatest
                                  ? 'bg-[#ECFDF5] text-[#065F46] border-[#6EE7B7]'
                                  : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                              }`}
                            >
                              {isLatest ? 'Terbaru' : 'Lama'}
                            </span>
                          </div>
                          <span className="text-ink-muted font-num shrink-0">
                            {formatUploadTime(rec.uploadedAt)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : modalTab === 'history' ? (
            <UploadHistoryPanel
              records={uploadHistory}
              onDownload={handleDownloadArchivedFile}
              onDelete={handleDeleteArchivedFile}
              onClearAll={handleClearArchive}
            />
          ) : modalTab === 'master' ? (
            <div className="space-y-4">
              <p className="text-xs text-ink-soft">
                Upload & kunci daftar acuan agar hitungan <strong>toko belum beli</strong> dan <strong>satuan (PCS/Karton)</strong> selalu sama di 5 distributor.
              </p>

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

              {/* Card 1: Master Outlet Resmi */}
              <div className="rounded-2xl border border-hairline bg-surface-soft p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-sm font-bold text-ink">
                        Daftar Toko Resmi (5 Distributor)
                      </h3>
                      {masterOutlets?.locked ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[10px] font-bold">
                          <Lock className="w-3 h-3" /> Terkunci · {masterOutlets.entries.length} outlet
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-canvas text-ink-muted text-[10px] font-semibold">
                          <Unlock className="w-3 h-3" /> Belum dikunci
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted mt-1">
                      Mengunci daftar toko resmi agar perhitungan jangkauan (%) dan toko yang belum beli selalu tepat.
                    </p>
                  </div>
                </div>

                {masterOutlets && masterOutlets.entries.length > 0 && (
                  <div className="rounded-xl bg-surface border border-hairline p-3 space-y-2">
                    <p className="text-[11px] text-ink-muted">
                      File aktif: <strong className="text-ink">{masterOutlets.fileName}</strong>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {PDU_PROFILES.map((p) => {
                        const cnt = masterOutlets.entries.filter((e) => e.pduId === p.id).length;
                        if (cnt === 0) return null;
                        return (
                          <span
                            key={p.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-soft border border-hairline text-[11px] font-num font-semibold text-ink"
                          >
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }} />
                            {p.shortName}: {cnt}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    ref={masterOutletInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={(e) => handleUploadMasterOutlet(e.target.files)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={parsing}
                    onClick={() => masterOutletInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-hero text-white text-xs font-semibold hover:bg-accent transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {masterOutlets?.locked ? 'Ganti & Kunci Ulang' : 'Upload & Kunci Excel'}
                  </button>
                  <button
                    type="button"
                    onClick={downloadMasterOutletTemplate}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-hairline bg-surface text-ink text-xs font-semibold hover:border-accent-text hover:text-accent-text transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Template
                  </button>
                  {masterOutlets && (
                    <button
                      type="button"
                      onClick={() => {
                        onSaveMasterOutlets(null);
                        setInfoMsg('Kunci Daftar Toko Resmi dibuka.');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold text-ink-muted hover:text-[#DC2626] cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5" /> Buka Kunci
                    </button>
                  )}
                </div>
              </div>

              {/* Card 2: Master Produk & Satuan */}
              <div className="rounded-2xl border border-hairline bg-surface-soft p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-sm font-bold text-ink">
                        Master Produk & Satuan
                      </h3>
                      {masterProductUnits?.locked ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-[10px] font-bold">
                          <Lock className="w-3 h-3" /> Terkunci · {masterProductUnits.entries.length} SKU
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-canvas text-ink-muted text-[10px] font-semibold">
                          <Unlock className="w-3 h-3" /> Menggunakan standar bawaan (9 SKU)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted mt-1">
                      Mengunci faktor konversi isi per karton & satuan tengah agar seluruh laporan 5 PDU selaras saat upload.
                    </p>
                  </div>
                </div>

                {masterProductUnits && masterProductUnits.entries.length > 0 && (
                  <div className="rounded-xl bg-surface border border-hairline p-3 space-y-2">
                    <p className="text-[11px] text-ink-muted">
                      File aktif: <strong className="text-ink">{masterProductUnits.fileName}</strong>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {masterProductUnits.entries.slice(0, 9).map((u) => (
                        <span
                          key={u.kodeProduk}
                          className="px-2.5 py-1 rounded-lg bg-surface-soft border border-hairline text-[11px] font-num text-ink"
                        >
                          <strong>{u.kodeProduk}</strong>: {u.isiKarton} pcs/Ktn
                          {u.satuan2 ? ` · 1 ${u.satuan2}=${u.satuan2Factor}` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    ref={masterUnitInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={(e) => handleUploadMasterSatuan(e.target.files)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={parsing}
                    onClick={() => masterUnitInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-hero text-white text-xs font-semibold hover:bg-accent transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {masterProductUnits?.locked ? 'Ganti & Kunci Ulang' : 'Upload & Kunci Excel'}
                  </button>
                  <button
                    type="button"
                    onClick={downloadMasterSatuanTemplate}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-hairline bg-surface text-ink text-xs font-semibold hover:border-accent-text hover:text-accent-text transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Template
                  </button>
                  {masterProductUnits && (
                    <button
                      type="button"
                      onClick={() => {
                        onSaveMasterProductUnits(null);
                        setInfoMsg('Master Produk & Satuan kembali ke standar bawaan.');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold text-ink-muted hover:text-[#DC2626] cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5" /> Buka Kunci
                    </button>
                  )}
                </div>
              </div>
            </div>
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
            Kembalikan ke Data Awal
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
