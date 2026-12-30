import React, { useEffect, useRef, useState } from 'react';
import { X, Send, Trash2, Copy, Check, GripHorizontal, BrainCircuit, FileText, ChevronRight } from 'lucide-react';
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

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  error?: boolean;
}

const MASCOT_FULL_SRC = '/assets/herbi-full.png';
const MASCOT_BODY_SRC = '/assets/herbi-body.png';
const MASCOT_ARM_SRC = '/assets/herbi-arm.png';
const POS_STORAGE_KEY = 'herbi_mascot_pos_v1';
const LEVEL_STORAGE_KEY = 'herbi_intelligence_level_v1';
const ORB_W = 92;
const ORB_H = 104;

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
      text: 'Halo! Saya **Herbi**, asisten analis PT Herbacore. Sekarang saya bisa bekerja **100% gratis langsung dari data dashboard** (tanpa perlu API key). Tanyakan soal prediksi stok 30–90 hari, simulasi kenaikan penjualan, realokasi antar PDU, kota prioritas, outlet dormant, atau konversi satuan.',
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
    const query = (textOverride ?? input).trim();
    if (!query || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: query,
    };

    const nextHistory = [...messages, userMsg].filter((m) => !m.error);
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    const normalized = query.toLowerCase();
    const isExecutiveSummaryQuery =
      normalized.includes('ringkasan eksekutif herbi') ||
      normalized === 'ringkasan eksekutif' ||
      normalized.startsWith('ringkasan eksekutif ');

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
        query,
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
      if (engineMode === 'local') {
        await runLocalUltra();
        return;
      }

      const context = buildAssistantContext(datasets, metrics, selectedPdu, activeTab, unit);
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 4500);
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: query,
          context,
          intelligenceLevel,
          history: nextHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      window.clearTimeout(timeoutId);

      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !contentType.includes('application/json')) {
        // Static hosting (Vercel/Netlify/GH Pages) or missing API key -> switch smoothly to Ultra Local Engine
        setEngineMode('local');
        await runLocalUltra();
        return;
      }

      const data = (await response.json()) as { reply?: string; error?: string };
      if (!data.reply) {
        setEngineMode('local');
        await runLocalUltra();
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
      // Zero error popups: seamlessly power Herbi via Ultra Local Brain
      setEngineMode('local');
      await runLocalUltra();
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
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        text: 'Obrolan dibersihkan. Siap menganalisis data 5 PDU berikutnya!',
      },
    ]);
  };

  // Smart side-aware chat panel positioning so it never clips outside viewport
  const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const winH = typeof window !== 'undefined' ? window.innerHeight : 720;
  const panelWidth = Math.min(390, winW - 24);
  const panelHeight = Math.min(540, winH - 110);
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
          className="fixed z-50 bg-surface rounded-2xl border border-hairline shadow-[0_24px_60px_rgba(20,38,30,0.24)] flex flex-col overflow-hidden"
          style={{
            left: `${panelLeft}px`,
            top: `${panelTop}px`,
            width: `${panelWidth}px`,
            height: `${panelHeight}px`,
          }}
        >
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
                    ? 'Sedang menganalisis data...'
                    : engineMode === 'cloud'
                    ? `Gemini AI · ${selectedPdu === 'all' ? '5 PDU aktif' : selectedPdu}`
                    : `Herbi Lokal (Gratis) · ${selectedPdu === 'all' ? '5 PDU' : selectedPdu}`}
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
                    <p>{msg.text}</p>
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
                  Menghitung & menganalisis data...
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Insight Prompts (vertical stack) */}
          {messages.length <= 2 && !loading && (
            <div className="px-3 py-2.5 border-t border-hairline bg-surface max-h-[168px] overflow-y-auto">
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

          {/* Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-3 border-t border-hairline bg-surface flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Tanya analisis stok, kota, atau PDU..."
              disabled={loading}
              className="flex-1 rounded-xl border border-[#D4DDD8] px-3 py-2 text-[13px] text-ink placeholder:text-[#84958D] focus:outline-none focus:border-accent-text disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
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
