import React, { useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  X,
  Send,
  Trash2,
  Copy,
  Check,
  GripHorizontal,
  BrainCircuit,
  FileText,
  ChevronRight,
  Paperclip,
  Image as ImageIcon,
  FileSpreadsheet,
} from 'lucide-react';
import { DisplayUnit, NavTab, PduDataset, PduId } from '../types/data';
import { CombinedViewMetrics } from '../lib/analytics';
import { buildAssistantContext } from '../lib/assistantContext';
import { generateLocalHerbiReply, IntelligenceLevel } from '../lib/localHerbiEngine';
import { buildExecutiveBriefing, formatExecutiveBriefingMarkdown } from '../lib/executiveBriefing';

interface FloatingAssistantProps {
  datasets: Record<PduId, PduDataset>;
  metrics: CombinedViewMetrics;
  selectedPdu: PduId | 'all';
  activeTab: NavTab;
  unit: DisplayUnit;
}

interface AttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'pdf' | 'text' | 'sheet';
  /** Raw base64 (without data:... prefix) for images and PDFs */
  data?: string;
  /** Data URL for rendering image thumbnails */
  previewUrl?: string;
  /** Extracted text content for TXT/CSV/JSON/MD/XLSX */
  textContent?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  error?: boolean;
  attachments?: {
    id: string;
    name: string;
    kind: AttachmentItem['kind'];
    previewUrl?: string;
  }[];
}

const MASCOT_FULL_SRC = '/assets/herbi-full.png';
const MASCOT_BODY_SRC = '/assets/herbi-body.png';
const MASCOT_ARM_SRC = '/assets/herbi-arm.png';
const POS_STORAGE_KEY = 'herbi_mascot_pos_v1';
const LEVEL_STORAGE_KEY = 'herbi_intelligence_level_v1';
const ORB_W = 92;
const ORB_H = 104;
const MAX_ATTACHMENTS = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

const INTELLIGENCE_LEVELS: { id: IntelligenceLevel; label: string; hint: string }[] = [
  { id: 'cepat', label: 'Cepat', hint: 'Ringkasan 1–2 poin inti & angka utama' },
  { id: 'seimbang', label: 'Seimbang', hint: 'Angka utama + perbandingan & prioritas teratas' },
  { id: 'pro', label: 'Pro', hint: 'Detail lengkap + cek anomali & saran aksi' },
  { id: 'ultra', label: 'Ultra', hint: 'Analisis penuh + prediksi stok 30–90 hari & realokasi' },
];

const QUICK_PROMPTS = [
  'Prediksi stok 30–90 hari & ROP',
  'Simulasi stok jika penjualan naik 25%',
  'Peluang realokasi stok antar PDU',
  'Kota mana wajib segera digarap?',
  'Outlet dormant mana harus dihubungi dulu?',
];

function clampPos(x: number, y: number): { x: number; y: number } {
  const pad = 12;
  const maxX = Math.max(pad, window.innerWidth - ORB_W - pad);
  const maxY = Math.max(pad, window.innerHeight - ORB_H - pad);
  return {
    x: Math.min(Math.max(pad, x), maxX),
    y: Math.min(Math.max(pad, y), maxY),
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}

async function parseFileAttachment(file: File): Promise<AttachmentItem> {
  const name = file.name || 'lampiran';
  const lower = name.toLowerCase();
  const mime = (file.type || '').toLowerCase();

  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`"${name}" melebihi batas 5 MB.`);
  }

  // Images (PNG, JPG, JPEG, WEBP, GIF)
  if (
    mime.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif)$/.test(lower)
  ) {
    const normalizedMime =
      mime === 'image/jpg' || lower.endsWith('.jpg') || lower.endsWith('.jpeg')
        ? 'image/jpeg'
        : mime === 'image/png' || lower.endsWith('.png')
        ? 'image/png'
        : mime === 'image/webp' || lower.endsWith('.webp')
        ? 'image/webp'
        : mime === 'image/gif' || lower.endsWith('.gif')
        ? 'image/gif'
        : '';
    if (!normalizedMime) {
      throw new Error(`Format gambar "${name}" belum didukung. Gunakan PNG, JPG, atau WEBP.`);
    }
    const dataUrl = await readFileAsDataUrl(file);
    const base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
    return {
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      mimeType: normalizedMime,
      size: file.size,
      kind: 'image',
      data: base64,
      previewUrl: dataUrl,
    };
  }

  // PDF
  if (mime === 'application/pdf' || lower.endsWith('.pdf')) {
    const dataUrl = await readFileAsDataUrl(file);
    const base64 = dataUrl.includes(',') ? dataUrl.slice(dataUrl.indexOf(',') + 1) : dataUrl;
    return {
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      mimeType: 'application/pdf',
      size: file.size,
      kind: 'pdf',
      data: base64,
    };
  }

  // Excel (.xlsx, .xls)
  if (/\.(xlsx|xls)$/.test(lower)) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const sheetTexts: string[] = [];
    for (const sheetName of workbook.SheetNames.slice(0, 4)) {
      const sheet = workbook.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
      if (csv.trim()) {
        sheetTexts.push(`[Sheet: ${sheetName}]\n${csv.slice(0, 6000)}`);
      }
    }
    const combined = sheetTexts.join('\n\n').slice(0, 18000);
    if (!combined.trim()) {
      throw new Error(`File Excel "${name}" tampak kosong.`);
    }
    return {
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      mimeType: 'text/csv',
      size: file.size,
      kind: 'sheet',
      textContent: combined,
    };
  }

  // Plain text / CSV / JSON / MD
  if (mime.startsWith('text/') || /\.(txt|csv|json|md)$/.test(lower)) {
    const text = (await file.text()).slice(0, 18000);
    if (!text.trim()) {
      throw new Error(`Dokumen "${name}" tampak kosong.`);
    }
    return {
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      mimeType: mime || 'text/plain',
      size: file.size,
      kind: 'text',
      textContent: text,
    };
  }

  throw new Error(`Format "${name}" belum didukung. Gunakan PNG, JPG, WEBP, PDF, Excel, CSV, atau TXT.`);
}

/**
 * Safe minimal Markdown renderer using pure React elements (no raw HTML injection).
 */
function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SafeMessageText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed text-[#24362E]">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith('### ') || line.startsWith('## ')) {
          return (
            <p key={idx} className="font-display text-[13px] font-bold text-ink pt-1">
              {renderInlineBold(line.replace(/^#{2,3}\s+/, ''))}
            </p>
          );
        }
        if (/^[-*•]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-accent mt-2 shrink-0" />
              <p className="flex-1">{renderInlineBold(line.replace(/^[-*•]\s+/, ''))}</p>
            </div>
          );
        }
        const numMatch = line.match(/^(\d+)\.\s+(.*)/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="font-num text-xs font-bold text-accent-text mt-0.5 shrink-0">
                {numMatch[1]}.
              </span>
              <p className="flex-1">{renderInlineBold(numMatch[2])}</p>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(line)}</p>;
      })}
    </div>
  );
}

export default function FloatingAssistant({
  datasets,
  metrics,
  selectedPdu,
  activeTab,
  unit,
}: FloatingAssistantProps) {
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 24, y: 24 };
    try {
      const saved = localStorage.getItem(POS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { x: number; y: number };
        if (Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
          return clampPos(parsed.x, parsed.y);
        }
      }
    } catch {
      // ignore storage read error
    }
    return clampPos(window.innerWidth - ORB_W - 24, window.innerHeight - ORB_H - 24);
  });

  const [isOpen, setIsOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showTip, setShowTip] = useState(true);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [engineMode, setEngineMode] = useState<'auto' | 'local' | 'cloud'>('auto');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [intelligenceLevel, setIntelligenceLevel] = useState<IntelligenceLevel>(() => {
    if (typeof window === 'undefined') return 'seimbang';
    try {
      const saved = localStorage.getItem(LEVEL_STORAGE_KEY);
      if (saved === 'cepat' || saved === 'seimbang' || saved === 'pro' || saved === 'ultra') {
        return saved;
      }
    } catch {
      // ignore storage error
    }
    return 'seimbang';
  });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Halo! Saya **Herbi**, asisten analis PT Herbacore. Tanyakan soal stok, penjualan, kota prioritas, atau **lampirkan screenshot (PNG/JPG), PDF, Excel, atau dokumen** lewat tombol klip / tempel langsung (`Ctrl+V`) agar saya bantu jelaskan.',
    },
  ]);

  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Keep inside viewport on window resize
  useEffect(() => {
    const onResize = () => {
      setPos((prev) => clampPos(prev.x, prev.y));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Auto-hide quiet tooltip after 6 seconds
  useEffect(() => {
    const timer = window.setTimeout(() => setShowTip(false), 6000);
    return () => window.clearTimeout(timer);
  }, []);

  // Scroll to newest message
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, isOpen]);

  useEffect(() => {
    if (isOpen) {
      window.setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [isOpen]);

  const addFiles = async (fileList: FileList | File[]) => {
    setAttachError(null);
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const remaining = MAX_ATTACHMENTS - attachments.length;
    if (remaining <= 0) {
      setAttachError(`Maksimal ${MAX_ATTACHMENTS} lampiran per pesan.`);
      return;
    }

    const toProcess = incoming.slice(0, remaining);
    const parsed: AttachmentItem[] = [];
    const errors: string[] = [];

    for (const file of toProcess) {
      try {
        const item = await parseFileAttachment(file);
        parsed.push(item);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'Gagal membaca file.');
      }
    }

    if (incoming.length > remaining) {
      errors.push(`Hanya ${remaining} file pertama yang ditambahkan (maks. ${MAX_ATTACHMENTS}).`);
    }

    if (parsed.length > 0) {
      setAttachments((prev) => [...prev, ...parsed].slice(0, MAX_ATTACHMENTS));
    }
    if (errors.length > 0) {
      setAttachError(errors[0]);
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await addFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (it.kind === 'file') {
        const f = it.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      await addFiles(files);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      await addFiles(e.dataTransfer.files);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
    setAttachError(null);
  };

  const sendMessageRef = useRef<(textOverride?: string) => void>(() => {});
  useEffect(() => {
    const onAsk = (evt: Event) => {
      const customEvt = evt as CustomEvent<{ prompt?: string }>;
      setShowTip(false);
      setIsOpen(true);
      const prompt = customEvt.detail?.prompt?.trim();
      if (prompt) {
        window.setTimeout(() => sendMessageRef.current(prompt), 120);
      }
    };
    window.addEventListener('herbi:ask', onAsk);
    return () => window.removeEventListener('herbi:ask', onAsk);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    if (Math.hypot(dx, dy) > 6) {
      dragStateRef.current.moved = true;
      setDragging(true);
      setShowTip(false);
    }
    const next = clampPos(dragStateRef.current.origX + dx, dragStateRef.current.origY + dy);
    setPos(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragStateRef.current.active) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    const wasMoved = dragStateRef.current.moved;
    dragStateRef.current.active = false;
    setDragging(false);

    if (wasMoved) {
      try {
        localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
      } catch {
        // ignore storage error
      }
    } else {
      setShowTip(false);
      setIsOpen((prev) => !prev);
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const rawQuery = (textOverride ?? input).trim();
    const pendingAttachments = textOverride ? [] : attachments;
    const hasAttachments = pendingAttachments.length > 0;

    if ((!rawQuery && !hasAttachments) || loading) return;

    const displayQuery =
      rawQuery || 'Tolong jelaskan dan analisis lampiran ini.';

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: displayQuery,
      attachments: hasAttachments
        ? pendingAttachments.map((a) => ({
            id: a.id,
            name: a.name,
            kind: a.kind,
            previewUrl: a.previewUrl,
          }))
        : undefined,
    };

    const nextHistory = [...messages, userMsg].filter((m) => !m.error);
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    if (!textOverride) {
      setAttachments([]);
      setAttachError(null);
    }
    setLoading(true);

    const normalized = displayQuery.toLowerCase();
    const isExecutiveSummaryQuery =
      !hasAttachments &&
      (normalized.includes('ringkasan eksekutif herbi') ||
        normalized === 'ringkasan eksekutif' ||
        normalized.startsWith('ringkasan eksekutif '));

    if (isExecutiveSummaryQuery) {
      await new Promise((resolve) => window.setTimeout(resolve, 180));
      const briefing = buildExecutiveBriefing(datasets, metrics, selectedPdu, unit);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: formatExecutiveBriefingMarkdown(briefing),
        },
      ]);
      setLoading(false);
      return;
    }

    const runLocalUltra = async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 260));
      const reply = generateLocalHerbiReply({
        query: displayQuery,
        datasets,
        metrics,
        selectedPdu,
        activeTab,
        unit,
        intelligenceLevel,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: reply,
        },
      ]);
    };

    try {
      if (!hasAttachments && engineMode === 'local') {
        await runLocalUltra();
        return;
      }

      const context = buildAssistantContext(datasets, metrics, selectedPdu, activeTab, unit);
      const controller = new AbortController();
      const timeoutMs = hasAttachments ? 45000 : 12000;
      const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: displayQuery,
          context,
          intelligenceLevel,
          history: nextHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          attachments: hasAttachments
            ? pendingAttachments.map((a) => ({
                name: a.name,
                mimeType: a.mimeType,
                data: a.data,
                textContent: a.textContent,
              }))
            : undefined,
        }),
      });
      window.clearTimeout(timeoutId);

      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !contentType.includes('application/json')) {
        if (hasAttachments) {
          let errMsg =
            'Gagal membaca lampiran. Pastikan layanan AI sedang aktif dan ukuran file di bawah 5 MB.';
          if (contentType.includes('application/json')) {
            try {
              const errBody = (await response.json()) as { error?: string };
              if (errBody.error) errMsg = errBody.error;
            } catch {
              // keep fallback error
            }
          }
          setMessages((prev) => [
            ...prev,
            {
              id: `e-${Date.now()}`,
              role: 'assistant',
              text: errMsg,
              error: true,
            },
          ]);
          return;
        }
        setEngineMode('local');
        await runLocalUltra();
        return;
      }

      const data = (await response.json()) as { reply?: string; error?: string };
      if (!data.reply) {
        if (hasAttachments) {
          setMessages((prev) => [
            ...prev,
            {
              id: `e-${Date.now()}`,
              role: 'assistant',
              text: data.error || 'Asisten belum bisa membaca lampiran ini. Silakan coba kirim ulang.',
              error: true,
            },
          ]);
        } else {
          setEngineMode('local');
          await runLocalUltra();
        }
      } else {
        setEngineMode('cloud');
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: data.reply as string,
          },
        ]);
      }
    } catch {
      if (hasAttachments) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: 'Koneksi ke layanan AI terputus atau waktu habis saat membaca lampiran. Coba ulangi beberapa saat lagi atau perkecil ukuran file.',
            error: true,
          },
        ]);
      } else {
        setEngineMode('local');
        await runLocalUltra();
      }
    } finally {
      setLoading(false);
    }
  };
  sendMessageRef.current = sendMessage;

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const handleChangeLevel = (lvl: IntelligenceLevel) => {
    setIntelligenceLevel(lvl);
    try {
      localStorage.setItem(LEVEL_STORAGE_KEY, lvl);
    } catch {
      // ignore storage error
    }
  };

  const handleResetChat = () => {
    setAttachments([]);
    setAttachError(null);
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        text: 'Obrolan dibersihkan. Siap menganalisis data 5 PDU atau membaca lampiran dokumen/gambar Anda!',
      },
    ]);
  };

  // Smart side-aware chat panel positioning so it never clips outside viewport
  const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const winH = typeof window !== 'undefined' ? window.innerHeight : 720;
  const panelWidth = Math.min(400, winW - 24);
  const panelHeight = Math.min(580, winH - 104);
  const openLeft = pos.x > winW / 2;
  const openUp = pos.y > winH / 2;

  const panelLeft = Math.min(
    Math.max(12, openLeft ? pos.x + ORB_W - panelWidth : pos.x),
    Math.max(12, winW - panelWidth - 12)
  );
  const panelTop = Math.min(
    Math.max(12, openUp ? pos.y - panelHeight - 10 : pos.y + ORB_H + 10),
    Math.max(12, winH - panelHeight - 12)
  );

  return (
    <>
      {/* Draggable Free-Floating Mascot (No Circle) */}
      <div
        className="fixed z-40 select-none touch-none"
        style={{
          left: `${pos.x}px`,
          top: `${pos.y}px`,
          width: `${ORB_W}px`,
          height: `${ORB_H}px`,
        }}
      >
        {/* Quiet greeting tooltip on initial load */}
        {showTip && !isOpen && !dragging && (
          <div
            className={`absolute top-1/2 -translate-y-1/2 whitespace-nowrap px-3 py-1.5 rounded-xl bg-hero text-white text-xs font-medium shadow-lg pointer-events-none ${
              openLeft ? 'right-[102px]' : 'left-[102px]'
            }`}
          >
            Halo! Tanya Herbi · Geser bebas
          </div>
        )}

        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          aria-label={isOpen ? 'Tutup asisten AI Herbi' : 'Buka asisten AI Herbi (bisa digeser)'}
          title="Klik untuk buka Herbi · Tarik untuk pindah posisi"
          className={`group relative w-full h-full bg-transparent border-0 p-0 rounded-2xl transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 ${
            dragging ? 'cursor-grabbing scale-105' : 'cursor-grab hover:scale-105'
          }`}
        >
          <div className="relative w-full h-full drop-shadow-[0_12px_18px_rgba(20,38,30,0.22)]">
            <img
              src={MASCOT_BODY_SRC}
              alt="Maskot Asisten AI Herbi PT Herbacore"
              draggable={false}
              className="w-full h-full object-contain pointer-events-none select-none"
            />
            {/* Blinking visor eyelid overlay aligned precisely to Herbi's eyes (442x502) */}
            <svg
              viewBox="0 0 442 502"
              aria-hidden="true"
              className="absolute inset-0 w-full h-full pointer-events-none select-none"
            >
              <defs>
                <filter id="herbiLidSoft" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="1.4" />
                </filter>
              </defs>
              <ellipse
                cx="212"
                cy="100"
                rx="18.5"
                ry="10.5"
                transform="rotate(-3 212 100)"
                fill="#030604"
                filter="url(#herbiLidSoft)"
                className="animate-herbi-blink"
              />
              <ellipse
                cx="259"
                cy="103.5"
                rx="11"
                ry="7"
                transform="rotate(6 259 103.5)"
                fill="#030604"
                filter="url(#herbiLidSoft)"
                className="animate-herbi-blink"
              />
            </svg>
            <img
              src={MASCOT_ARM_SRC}
              alt=""
              aria-hidden="true"
              draggable={false}
              className={`absolute inset-0 w-full h-full object-contain pointer-events-none select-none ${
                loading ? 'animate-herbi-wave-fast' : 'animate-herbi-wave'
              }`}
            />
          </div>
        </button>
      </div>

      {/* Smart Anchored Chat Window */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Herbi Asisten Analis PT Herbacore"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) setIsDragOver(false);
          }}
          onDrop={handleDrop}
          className={`fixed z-50 bg-surface rounded-2xl border shadow-[0_24px_60px_rgba(20,38,30,0.24)] flex flex-col overflow-hidden transition-colors ${
            isDragOver ? 'border-accent ring-2 ring-accent/40' : 'border-hairline'
          }`}
          style={{
            left: `${panelLeft}px`,
            top: `${panelTop}px`,
            width: `${panelWidth}px`,
            height: `${panelHeight}px`,
          }}
        >
          {/* Drag-and-drop overlay */}
          {isDragOver && (
            <div className="pointer-events-none absolute inset-0 z-20 bg-hero/80 backdrop-blur-[2px] flex flex-col items-center justify-center text-white px-6 text-center gap-2">
              <Paperclip className="w-8 h-8 text-emerald-300" />
              <p className="font-display text-sm font-bold">Lepaskan file di sini</p>
              <p className="text-xs text-emerald-100/85">Mendukung PNG, JPG, WEBP, PDF, Excel, CSV, TXT</p>
            </div>
          )}

          {/* Panel Header */}
          <div className="px-4 py-3 bg-hero text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-accent-soft flex items-center justify-center overflow-hidden shrink-0">
                <img
                  src={MASCOT_FULL_SRC}
                  alt="Herbi"
                  className="w-[88%] h-[88%] object-contain"
                />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold leading-tight truncate">
                  Herbi · Analis Regional
                </h3>
                <p className="text-[11px] text-emerald-200/80 truncate">
                  {loading
                    ? 'Sedang menganalisis...'
                    : engineMode === 'cloud'
                    ? `Gemini AI · Bisa baca gambar & dokumen`
                    : `Siap · Bisa lampirkan gambar & dokumen`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <span
                title="Ikon Herbi bisa digeser ke mana saja"
                className="p-1.5 text-emerald-200/60"
              >
                <GripHorizontal className="w-4 h-4" />
              </span>
              <button
                type="button"
                onClick={handleResetChat}
                aria-label="Bersihkan obrolan"
                title="Bersihkan obrolan"
                className="p-1.5 rounded-lg text-emerald-100/80 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Tutup panel asisten"
                className="p-1.5 rounded-lg text-emerald-100/80 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 4-Level Intelligence Depth Selector (genuinely affects analysis depth) */}
          <div className="px-3 py-2 bg-[#0F1F18] border-b border-white/10 flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-emerald-200/85 shrink-0">
              <BrainCircuit className="w-3.5 h-3.5 text-emerald-400" />
              Kecerdasan:
            </span>
            <div className="grid grid-cols-4 gap-1 flex-1">
              {INTELLIGENCE_LEVELS.map((lvl) => {
                const active = intelligenceLevel === lvl.id;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    title={lvl.hint}
                    onClick={() => handleChangeLevel(lvl.id)}
                    aria-pressed={active}
                    className={`py-1 px-1.5 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer text-center ${
                      active
                        ? 'bg-accent text-on-accent shadow-xs'
                        : 'bg-white/5 text-emerald-100/75 hover:bg-white/15 hover:text-white'
                    }`}
                  >
                    {lvl.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ringkasan Eksekutif Herbi Trigger */}
          <div className="px-3 py-2 bg-surface border-b border-hairline">
            <button
              type="button"
              onClick={() => sendMessage('Ringkasan Eksekutif Herbi')}
              disabled={loading}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-accent-soft/70 hover:bg-accent-soft border border-accent-border/70 text-left transition-colors cursor-pointer disabled:opacity-60"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-accent-text shrink-0" />
                <span className="font-display text-xs font-bold text-ink truncate">
                  Ringkasan Eksekutif Herbi
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-accent-text shrink-0" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 bg-surface-soft">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${
                    msg.role === 'user'
                      ? 'bg-hero text-white text-[13px] leading-relaxed rounded-br-sm'
                      : msg.error
                      ? 'bg-[#FEF2F2] border border-[#FCA5A5] text-[#B91C1C] text-[13px] rounded-bl-sm'
                      : 'bg-surface border border-hairline rounded-bl-sm'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <div className="space-y-2">
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {msg.attachments.map((att) =>
                            att.kind === 'image' && att.previewUrl ? (
                              <div
                                key={att.id}
                                className="rounded-lg overflow-hidden border border-white/20 bg-black/20 max-w-[200px]"
                              >
                                <img
                                  src={att.previewUrl}
                                  alt={att.name}
                                  className="block max-h-32 w-auto object-cover"
                                />
                              </div>
                            ) : (
                              <span
                                key={att.id}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/15 text-[11px] font-medium max-w-full"
                              >
                                {att.kind === 'sheet' ? (
                                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 text-emerald-200" />
                                ) : (
                                  <FileText className="w-3.5 h-3.5 shrink-0 text-emerald-200" />
                                )}
                                <span className="truncate max-w-[170px]">{att.name}</span>
                              </span>
                            )
                          )}
                        </div>
                      )}
                      <p>{msg.text}</p>
                    </div>
                  ) : msg.error ? (
                    <p>{msg.text}</p>
                  ) : (
                    <>
                      <SafeMessageText text={msg.text} />
                      {msg.id !== 'welcome' && (
                        <div className="mt-2 pt-1.5 border-t border-divider flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, msg.text)}
                            className="inline-flex items-center gap-1 text-[10px] font-medium text-ink-muted hover:text-accent-text cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3 h-3 text-accent-text" />
                                Disalin
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Salin
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="bg-surface border border-hairline rounded-2xl rounded-bl-sm px-3.5 py-2.5 flex items-center gap-2 text-xs text-ink-soft">
                  <span className="inline-flex gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-accent animate-bounce [animation-delay:-0.2s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-accent animate-bounce [animation-delay:-0.1s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-accent animate-bounce" />
                  </span>
                  Menganalisis data & lampiran...
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Insight Prompts (vertical stack) */}
          {messages.length <= 2 && !loading && attachments.length === 0 && (
            <div className="px-3 py-2.5 border-t border-hairline bg-surface max-h-[156px] overflow-y-auto">
              <p className="text-[10px] font-semibold text-ink-muted uppercase tracking-wide mb-1.5 px-1">
                Pertanyaan Cepat
              </p>
              <div className="flex flex-col gap-1.5">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendMessage(q)}
                    className="w-full text-left px-3 py-2 rounded-lg bg-[#F4F8F6] hover:bg-accent-soft border border-divider hover:border-[#99D6CB] text-[11.5px] font-medium text-ink hover:text-accent-text transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Pending Attachments Preview Strip */}
          {(attachments.length > 0 || attachError) && (
            <div className="px-3 pt-2.5 pb-1 border-t border-hairline bg-surface space-y-1.5">
              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-1.5 pl-1.5 pr-1 py-1 rounded-lg bg-[#F4F8F6] border border-divider text-[11px] text-ink max-w-full"
                    >
                      {att.kind === 'image' && att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          className="w-6 h-6 rounded object-cover shrink-0 border border-hairline"
                        />
                      ) : att.kind === 'sheet' ? (
                        <FileSpreadsheet className="w-4 h-4 text-accent-text shrink-0" />
                      ) : att.kind === 'image' ? (
                        <ImageIcon className="w-4 h-4 text-accent-text shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-accent-text shrink-0" />
                      )}
                      <span className="truncate max-w-[130px] font-medium">{att.name}</span>
                      <span className="text-[10px] text-ink-muted shrink-0">
                        {formatBytes(att.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeAttachment(att.id)}
                        aria-label={`Hapus ${att.name}`}
                        className="p-0.5 rounded hover:bg-[#E5ECE8] text-ink-muted hover:text-[#B91C1C] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {attachError && (
                <p className="text-[11px] text-[#B91C1C] font-medium">{attachError}</p>
              )}
            </div>
          )}

          {/* Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            onPaste={handlePaste}
            className="p-3 border-t border-hairline bg-surface flex items-center gap-1.5"
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.txt,.csv,.json,.md,.xlsx,.xls"
              onChange={handleFileInputChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading || attachments.length >= MAX_ATTACHMENTS}
              aria-label="Lampirkan gambar atau dokumen"
              title="Lampirkan PNG, JPG, WEBP, PDF, Excel, CSV, atau TXT (maks. 3 file, 5 MB)"
              className="p-2 rounded-xl border border-[#D4DDD8] text-ink-soft hover:text-accent-text hover:border-accent-text hover:bg-accent-soft/50 transition-colors disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                attachments.length > 0
                  ? 'Tambahkan catatan untuk lampiran...'
                  : 'Tanya atau lampirkan file/foto...'
              }
              disabled={loading}
              className="flex-1 min-w-0 rounded-xl border border-[#D4DDD8] px-3 py-2 text-[13px] text-ink placeholder:text-[#84958D] focus:outline-none focus:border-accent-text disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={loading || (!input.trim() && attachments.length === 0)}
              aria-label="Kirim pertanyaan"
              className="p-2.5 rounded-xl bg-accent text-on-accent hover:bg-[#0D655E] transition-colors disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
