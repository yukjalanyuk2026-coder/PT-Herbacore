import { useMemo, useState } from 'react';
import {
  Clock,
  Download,
  FileSpreadsheet,
  Search,
  Trash2,
} from 'lucide-react';
import { UploadedFileRecord } from '../types/data';
import { PDU_MAP } from '../data/masterData';

interface UploadHistoryPanelProps {
  records: UploadedFileRecord[];
  onDownload: (record: UploadedFileRecord) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

const KIND_LABELS: Record<UploadedFileRecord['kind'], string> = {
  'pdu-sales-stock': 'Transaksi & Stok',
  'selling-in': 'Selling-In',
  'master-resmi': 'Daftar Toko Resmi',
  'master-satuan': 'Daftar Satuan Produk',
};

const KIND_BADGE_STYLES: Record<UploadedFileRecord['kind'], string> = {
  'pdu-sales-stock': 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]',
  'selling-in': 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  'master-resmi': 'bg-[#F5F3FF] text-[#5B21B6] border-[#DDD6FE]',
  'master-satuan': 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]',
};

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

export function formatUploadTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

/**
 * Compute IDs of records that are the latest upload for each (kind + PDU) slot.
 * Any older upload in the same slot is automatically marked "File Lama".
 */
export function computeLatestRecordIds(records: UploadedFileRecord[]): Set<string> {
  const newestByKey = new Map<string, { id: string; time: number }>();
  for (const rec of records) {
    const t = new Date(rec.uploadedAt).getTime();
    const targets = rec.targetPdus.length > 0 ? rec.targetPdus : ['all'];
    for (const pduKey of targets) {
      const slot = `${rec.kind}::${pduKey}`;
      const prev = newestByKey.get(slot);
      if (!prev || t > prev.time) {
        newestByKey.set(slot, { id: rec.id, time: t });
      }
    }
  }
  return new Set(Array.from(newestByKey.values()).map((v) => v.id));
}

export default function UploadHistoryPanel({
  records,
  onDownload,
  onDelete,
  onClearAll,
}: UploadHistoryPanelProps) {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'pdu-sales-stock' | 'selling-in' | 'master'>('all');

  const latestIds = useMemo(() => computeLatestRecordIds(records), [records]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((r) => {
      if (kindFilter === 'pdu-sales-stock' && r.kind !== 'pdu-sales-stock') return false;
      if (kindFilter === 'selling-in' && r.kind !== 'selling-in') return false;
      if (kindFilter === 'master' && r.kind !== 'master-resmi' && r.kind !== 'master-satuan') return false;
      if (!q) return true;
      const pduNames = r.targetPdus.map((id) => PDU_MAP[id]?.nama || id).join(' ').toLowerCase();
      return (
        r.fileName.toLowerCase().includes(q) ||
        pduNames.includes(q) ||
        r.periods.join(' ').toLowerCase().includes(q)
      );
    });
  }, [records, query, kindFilter]);

  if (records.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-hairline bg-surface-soft py-12 px-6 text-center">
        <FileSpreadsheet className="w-10 h-10 text-ink-muted mx-auto mb-3 opacity-70" />
        <p className="text-sm font-bold text-ink">Belum ada file Excel tersimpan</p>
        <p className="text-xs text-ink-muted mt-1 max-w-md mx-auto">
          Setiap file Excel yang Anda terapkan akan otomatis disimpan di browser ini lengkap dengan
          nama file asli, tanggal upload, serta label <strong>Terbaru</strong> atau <strong>File Lama</strong>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-ink">
            Arsip File Excel Tersimpan ({records.length} file)
          </p>
          <p className="text-[11px] text-ink-muted">
            Bandingkan penamaan file baru vs lama & unduh kembali file Excel asli kapan saja.
          </p>
        </div>
        <button
          type="button"
          onClick={onClearAll}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted hover:text-[#DC2626] cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Bersihkan Riwayat
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama file, PDU, atau bulan..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#D4DDD8] bg-surface text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/25"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'pdu-sales-stock', label: 'Transaksi & Stok' },
              { id: 'selling-in', label: 'Selling-In' },
              { id: 'master', label: 'Data Acuan' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setKindFilter(f.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                kindFilter === f.id
                  ? 'bg-accent text-on-accent'
                  : 'bg-canvas text-ink-soft hover:text-ink'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* File Cards */}
      <div className="space-y-2.5">
        {filtered.map((rec) => {
          const isLatest = latestIds.has(rec.id);
          return (
            <div
              key={rec.id}
              className={`rounded-xl border p-3.5 bg-surface transition-colors ${
                isLatest ? 'border-accent-border' : 'border-hairline'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileSpreadsheet
                      className={`w-4 h-4 shrink-0 ${
                        isLatest ? 'text-accent-text' : 'text-ink-muted'
                      }`}
                    />
                    <span className="text-xs sm:text-sm font-bold text-ink break-all">
                      {rec.fileName}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                        isLatest
                          ? 'bg-[#ECFDF5] text-[#065F46] border-[#6EE7B7]'
                          : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                      }`}
                    >
                      {isLatest ? 'Terbaru · Aktif' : 'File Lama'}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${KIND_BADGE_STYLES[rec.kind]}`}
                    >
                      {KIND_LABELS[rec.kind]}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted font-num">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatUploadTime(rec.uploadedAt)}
                    </span>
                    <span>Ukuran: {formatFileSize(rec.fileSize)}</span>
                    {rec.targetPdus.length > 0 && (
                      <span className="text-ink font-medium">
                        PDU:{' '}
                        {rec.targetPdus.map((id) => PDU_MAP[id]?.shortName || id).join(', ')}
                      </span>
                    )}
                    {rec.periods.length > 0 && (
                      <span>Periode: {rec.periods.slice(0, 6).join(', ')}{rec.periods.length > 6 ? ` +${rec.periods.length - 6}` : ''}</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-num">
                    {rec.salesRows > 0 && (
                      <span className="text-[#065F46] font-semibold">
                        {rec.salesRows.toLocaleString('id-ID')} transaksi
                      </span>
                    )}
                    {rec.stockRows > 0 && (
                      <span className="text-[#92400E] font-semibold">
                        {rec.stockRows.toLocaleString('id-ID')} stok
                      </span>
                    )}
                    {rec.sellingInRows > 0 && (
                      <span className="text-[#1D4ED8] font-semibold">
                        {rec.sellingInRows.toLocaleString('id-ID')} Selling-In
                      </span>
                    )}
                    {rec.masterRows > 0 && (
                      <span className="text-[#5B21B6] font-semibold">
                        {rec.masterRows.toLocaleString('id-ID')} data acuan
                      </span>
                    )}
                    {rec.sheetsSummary.length > 0 && (
                      <span className="text-ink-muted truncate max-w-full">
                        Sheet: {rec.sheetsSummary.join(' · ')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {rec.hasFileBlob && (
                    <button
                      type="button"
                      onClick={() => onDownload(rec)}
                      title="Unduh kembali file Excel asli"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-hairline bg-surface-soft text-[11px] font-semibold text-ink hover:border-accent-text hover:text-accent-text transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Unduh Asli
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDelete(rec.id)}
                    aria-label={`Hapus riwayat ${rec.fileName}`}
                    title="Hapus dari arsip riwayat"
                    className="p-1.5 rounded-lg border border-hairline text-ink-muted hover:text-[#DC2626] hover:border-[#FCA5A5] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="rounded-xl border border-hairline bg-surface-soft py-6 text-center text-xs text-ink-muted">
            Tidak ada file yang cocok dengan pencarian atau filter.
          </div>
        )}
      </div>
    </div>
  );
}
