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
  Sparkles,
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
  source?: 'cloud' | 'local' | 'briefing';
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
  { id: 'ultra', label: 'Ultra', hint: 'Analisis penuh & prediksi mendalam sesuai topik' },
];

const QUICK_PROMPTS = [
  'Perkiraan stok cukup berapa hari lagi?',
  'Simulasi stok jika penjualan naik 25%',
  'Saran pindah stok antar distributor',
  'Kota mana wajib segera digarap?',
  'Dimana cek file Excel lama vs terbaru?',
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
 * Safe rich Markdown renderer using pure React elements (no raw HTML injection).
 * Handles bold, italic, inline code, headings, dividers, nested bullets, numbered lists, and simple tables.
 */
function renderInlineFormatted(rawText: string): React.ReactNode[] {
  // Clean accidental unmatched trailing asterisk while preserving paired markdown
  const text = rawText.replace(/(^|\s)\*(\S[^*\n]*?)\*(?!\*)/g, '$1*$2*');
  const tokenRegex = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {renderInlineFormatted(part.slice(2, -2))}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-[1px] rounded bg-surface-soft border border-hairline font-mono text-[11.5px] text-accent-text break-words"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-ink-soft">
          {part.slice(1, -1)}
        </em>
      );
    }
    // Strip stray lone trailing asterisk after punctuation (e.g., "distributor.*")
    const cleaned = part.replace(/([.!?])\*(?=\s|$)/g, '$1');
    return <React.Fragment key={idx}>{cleaned}</React.Fragment>;
  });
}

function isTableSeparator(line: string): boolean {
  return /^\|?[\s:-]+\|[\s|:-]+\|?$/.test(line.trim());
}

function splitTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function SafeMessageText({ text }: { text: string }) {
  const rawLines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < rawLines.length) {
    const rawLine = rawLines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      blocks.push(<div key={`sp-${i}`} className="h-1.5" />);
      i += 1;
      continue;
    }

    // Horizontal divider
    if (/^[-*_]{3,}$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="my-2 border-hairline" />);
      i += 1;
      continue;
    }

    // Simple markdown table block
    if (
      trimmed.includes('|') &&
      i + 1 < rawLines.length &&
      isTableSeparator(rawLines[i + 1])
    ) {
      const headers = splitTableCells(trimmed);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < rawLines.length && rawLines[j].trim().includes('|')) {
        rows.push(splitTableCells(rawLines[j]));
        j += 1;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-1.5 overflow-x-auto rounded-lg border border-hairline bg-surface-soft/60"
        >
          <table className="w-full text-left border-collapse text-[11.5px]">
            <thead>
              <tr className="border-b border-hairline bg-surface-soft">
                {headers.map((h, hi) => (
                  <th key={hi} className="px-2.5 py-1.5 font-semibold text-ink whitespace-nowrap">
                    {renderInlineFormatted(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-divider">
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((cell, ci) => (
                    <td key={ci} className="px-2.5 py-1.5 text-ink-soft">
                      {renderInlineFormatted(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      i = j;
      continue;
    }

    // Section heading (## or ###)
    if (/^#{2,4}\s+/.test(trimmed)) {
      const isFirstBlock = blocks.length === 0;
      blocks.push(
        <div
          key={`h-${i}`}
          className={`flex items-center gap-2 ${isFirstBlock ? 'pt-0.5' : 'pt-2.5 mt-1 border-t border-divider'} pb-0.5`}
        >
          <span aria-hidden="true" className="w-1 h-3.5 rounded-full bg-accent shrink-0" />
          <p className="font-display text-[13px] font-bold tracking-tight text-ink leading-snug">
            {renderInlineFormatted(trimmed.replace(/^#{2,4}\s+/, ''))}
          </p>
        </div>
      );
      i += 1;
      continue;
    }

    // Nested / indented bullet
    const leadingSpaces = rawLine.match(/^(\s*)/)?.[1].length || 0;
    if (/^[-*•]\s+/.test(trimmed)) {
      const isNested = leadingSpaces >= 2;
      blocks.push(
        <div
          key={`ul-${i}`}
          className={`flex items-start gap-2 ${isNested ? 'pl-5 text-[12.25px] text-ink-soft' : 'pl-0.5'}`}
        >
          {isNested ? (
            <span
              aria-hidden="true"
              className="w-1.5 h-1.5 rounded-full border border-accent-text/70 mt-[7px] shrink-0"
            />
          ) : (
            <span
              aria-hidden="true"
              className="w-1.5 h-1.5 rounded-full bg-accent mt-[7px] shrink-0"
            />
          )}
          <p className="flex-1 min-w-0 break-words">
            {renderInlineFormatted(trimmed.replace(/^[-*•]\s+/, ''))}
          </p>
        </div>
      );
      i += 1;
      continue;
    }

    // Numbered list
    const numMatch = trimmed.match(/^(\d+)\.\s+(.*)/);
    if (numMatch) {
      blocks.push(
        <div key={`ol-${i}`} className="flex items-start gap-2 pl-0.5">
          <span className="font-num text-[11.5px] font-bold text-accent-text mt-[2px] w-4 shrink-0 text-right">
            {numMatch[1]}.
          </span>
          <p className="flex-1 min-w-0 break-words">{renderInlineFormatted(numMatch[2])}</p>
        </div>
      );
      i += 1;
      continue;
    }

    // Standard paragraph
    blocks.push(
      <p key={`p-${i}`} className="break-words">
        {renderInlineFormatted(trimmed)}
      </p>
    );
    i += 1;
  }

  return (
    <div className="space-y-1 text-[13px] leading-[1.6] text-ink">
      {blocks}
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
          source: 'briefing',
        },
      ]);
      setLoading(false);
      return;
    }

    const isNarrativeSummaryQuery =
      !hasAttachments &&
      (normalized.includes('ringkasan naratif ai') ||
        normalized === 'ringkasan naratif' ||
        normalized.startsWith('ringkasan naratif '));

    if (isNarrativeSummaryQuery) {
      try {
        const context = buildAssistantContext(datasets, metrics, selectedPdu, activeTab, unit);
        const scopeLabel =
          selectedPdu === 'all'
            ? 'Semua 5 PDU'
            : selectedPdu.toUpperCase();
        const controller = new AbortController();
        const tid = window.setTimeout(() => controller.abort(), 30000);
        let res: Response;
        try {
          res = await fetch('/api/narrative', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              context,
              scopeLabel,
              periodLabel: metrics.periodLabel,
              unit,
            }),
          });
        } finally {
          window.clearTimeout(tid);
        }

        if (!res.ok) {
          throw new Error('narrative_unavailable');
        }
        const json = (await res.json()) as {
          narrative?: {
            status: 'positif' | 'waspada' | 'kritis';
            headline: string;
            summary: string;
            achievements: { title: string; metric: string; detail: string }[];
            anomalies: { title: string; severity: 'tinggi' | 'sedang'; detail: string }[];
            actions: string[];
          };
        };
        if (!json.narrative) throw new Error('empty_narrative');
        const n = json.narrative;
        const statusText =
          n.status === 'kritis'
            ? 'Perhatian Segera'
            : n.status === 'waspada'
            ? 'Perlu Waspada'
            : 'Kinerja Stabil';

        const md: string[] = [
          `### Ringkasan Naratif AI · ${statusText}`,
          `**${n.headline}**`,
          n.summary,
        ];
        if (n.achievements.length > 0) {
          md.push('', '### Pencapaian Utama');
          for (const a of n.achievements) {
            md.push(`- **${a.title}**${a.metric ? ` (\`${a.metric}\`)` : ''}: ${a.detail}`);
          }
        }
        if (n.anomalies.length > 0) {
          md.push('', '### Hal yang Perlu Dicek');
          for (const a of n.anomalies) {
            const sev = a.severity === 'tinggi' ? 'Prioritas Tinggi' : 'Pantau';
            md.push(`- **${a.title}** *(${sev})*: ${a.detail}`);
          }
        }
        if (n.actions.length > 0) {
          md.push('', '### Langkah Prioritas');
          n.actions.forEach((act, idx) => md.push(`${idx + 1}. ${act}`));
        }
        setEngineMode('cloud');
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: md.join('\n'),
            source: 'cloud',
          },
        ]);
      } catch {
        const briefing = buildExecutiveBriefing(datasets, metrics, selectedPdu, unit);
        const stripMd = (s: string) => s.replace(/\*\*/g, '').trim();
        const wins = briefing.points.filter((p) => p.tone === 'positif' || p.tone === 'info');
        const risks = briefing.points.filter((p) => p.tone === 'waspada' || p.tone === 'kritis');
        const md: string[] = [
          `### Ringkasan Naratif · ${briefing.scopeLabel}`,
          `**${stripMd(briefing.headline)}**`,
          stripMd(briefing.leadParagraph),
        ];
        md.push('', '### Pencapaian Utama');
        if (wins.length > 0) {
          for (const w of wins) md.push(`- **${w.label}** (\`${w.metric}\`): ${stripMd(w.narrative)}`);
        } else {
          md.push(`- **Penjualan Terpantau** (\`${metrics.pdusWithSales}/5 PDU\`): ${stripMd(briefing.leadParagraph)}`);
        }
        md.push('', '### Hal yang Perlu Dicek');
        if (risks.length > 0) {
          for (const r of risks) {
            md.push(`- **${r.title}** *(${r.tone === 'kritis' ? 'Prioritas Tinggi' : 'Pantau'})*: ${stripMd(r.narrative)}`);
          }
        } else {
          md.push('- Tidak ada masalah besar pada tampilan saat ini.');
        }
        md.push('', '### Langkah Prioritas');
        briefing.recommendations.slice(0, 3).forEach((rec, i) => md.push(`${i + 1}. ${rec.text}`));

        setEngineMode('local');
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: md.join('\n'),
            source: 'local',
          },
        ]);
      } finally {
        setLoading(false);
      }
      return;
    }

    const runLocalFallback = async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 220));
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
          source: 'local',
        },
      ]);
    };

    try {
      const context = buildAssistantContext(datasets, metrics, selectedPdu, activeTab, unit);
      const controller = new AbortController();
      // Generous timeouts so Gemini thinking levels (Pro/Ultra) never abort prematurely
      const timeoutMs = hasAttachments
        ? 95000
        : intelligenceLevel === 'ultra'
        ? 95000
        : intelligenceLevel === 'pro'
        ? 65000
        : 45000;
      const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

      let response: Response;
      try {
        response = await fetch('/api/assistant', {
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
      } finally {
        window.clearTimeout(timeoutId);
      }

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
        // Temporarily fall back locally WITHOUT locking future turns to local
        setEngineMode('local');
        await runLocalFallback();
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
          await runLocalFallback();
        }
      } else {
        setEngineMode('cloud');
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: data.reply as string,
            source: 'cloud',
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
        await runLocalFallback();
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
  const panelWidth = Math.min(440, winW - 24);
  const panelHeight = Math.min(600, winH - 96);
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
                <p className="text-[11px] text-emerald-200/85 truncate">
                  {loading
                    ? 'Sedang menganalisis...'
                    : engineMode === 'cloud'
                    ? 'Gemini AI · Bisa baca gambar & dokumen'
                    : engineMode === 'local'
                    ? 'Mode lokal cadangan · Akan coba AI lagi otomatis'
                    : 'Gemini AI · Siap baca data, gambar & dokumen'}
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

          {/* Quick Report Triggers inside Herbi Menu */}
          <div className="px-3 py-2 bg-surface border-b border-hairline grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => sendMessage('Ringkasan Eksekutif Herbi')}
              disabled={loading}
              title="Ringkasan eksekutif cepat dari data dashboard"
              className="flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl bg-accent-soft/70 hover:bg-accent-soft border border-accent-border/70 text-left transition-colors cursor-pointer disabled:opacity-60 min-w-0"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <FileText className="w-3.5 h-3.5 text-accent-text shrink-0" />
                <span className="font-display text-[11px] font-bold text-ink truncate">
                  Ringkasan Eksekutif
                </span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-accent-text shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => sendMessage('Ringkasan Naratif AI')}
              disabled={loading}
              title="Soroti pencapaian & hal yang perlu dicek dengan AI"
              className="flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl bg-surface-soft hover:bg-accent-soft border border-hairline hover:border-accent-border/70 text-left transition-colors cursor-pointer disabled:opacity-60 min-w-0"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Sparkles className="w-3.5 h-3.5 text-accent-text shrink-0" />
                <span className="font-display text-[11px] font-bold text-ink truncate">
                  Cek Masalah AI
                </span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-accent-text shrink-0" />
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
                        <div className="mt-2.5 pt-1.5 border-t border-divider flex items-center justify-between gap-2">
                          <span className="text-[10px] text-ink-muted truncate">
                            {msg.source === 'local'
                              ? 'Mode lokal (koneksi AI sementara sibuk)'
                              : msg.source === 'briefing'
                              ? 'Ringkasan otomatis dashboard'
                              : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, msg.text)}
                            className="inline-flex items-center gap-1 text-[10px] font-medium text-ink-muted hover:text-accent-text cursor-pointer shrink-0"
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
                    className="w-full text-left px-3 py-2 rounded-lg bg-surface-soft hover:bg-accent-soft border border-divider hover:border-accent-border text-[11.5px] font-medium text-ink hover:text-accent-text transition-colors cursor-pointer"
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
                      className="flex items-center gap-1.5 pl-1.5 pr-1 py-1 rounded-lg bg-surface-soft border border-divider text-[11px] text-ink max-w-full"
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
              className="flex-1 min-w-0 rounded-xl border border-hairline bg-surface px-3 py-2 text-[13px] text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent-text disabled:opacity-60"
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
