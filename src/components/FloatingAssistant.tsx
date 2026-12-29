import React, { useEffect, useRef, useState } from 'react';
import { X, Send, Trash2, Copy, Check, GripHorizontal } from 'lucide-react';
import { DisplayUnit, NavTab, PduDataset, PduId } from '../types/data';
import { CombinedViewMetrics } from '../lib/analytics';
import { buildAssistantContext } from '../lib/assistantContext';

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
const ORB_W = 92;
const ORB_H = 104;

const QUICK_PROMPTS = [
  'Ringkas temuan paling penting bulan ini',
  'Stok PDU mana yang paling kritis?',
  'Kota mana wajib segera digarap?',
  'Outlet dormant mana harus dihubungi dulu?',
  'Rekomendasi strategi PO & distribusi',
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
        <strong key={idx} className="font-semibold text-[#14261E]">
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
            <p key={idx} className="font-display text-[13px] font-bold text-[#14261E] pt-1">
              {renderInlineBold(line.replace(/^#{2,3}\s+/, ''))}
            </p>
          );
        }
        if (/^[-*•]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#0F766E] mt-2 shrink-0" />
              <p className="flex-1">{renderInlineBold(line.replace(/^[-*•]\s+/, ''))}</p>
            </div>
          );
        }
        const numMatch = line.match(/^(\d+)\.\s+(.*)/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="font-num text-xs font-bold text-[#0F766E] mt-0.5 shrink-0">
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
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Halo! Saya **Herbi**, asisten analis PT Herbacore. Tanyakan apa saja soal performa 5 PDU, stok akhir, kota yang belum tercover, atau prioritas dormant—saya jawab langsung dari angka dashboard aktif.',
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

    try {
      const context = buildAssistantContext(datasets, metrics, selectedPdu, activeTab, unit);
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          context,
          history: nextHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const data = (await response.json()) as { reply?: string; error?: string };
      if (!response.ok || !data.reply) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: data.error || 'Maaf, terjadi kendala saat menghubungi layanan AI.',
            error: true,
          },
        ]);
      } else {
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
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: 'Koneksi ke server AI terputus. Periksa jaringan lalu coba kirim ulang.',
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard error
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
            className={`absolute top-1/2 -translate-y-1/2 whitespace-nowrap px-3 py-1.5 rounded-xl bg-[#14261E] text-white text-xs font-medium shadow-lg pointer-events-none ${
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
          className={`group relative w-full h-full bg-transparent border-0 p-0 rounded-2xl transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 ${
            dragging ? 'cursor-grabbing scale-105' : 'cursor-grab hover:scale-105'
          }`}
        >
          <div
            className={`relative w-full h-full drop-shadow-[0_12px_18px_rgba(20,38,30,0.22)] ${
              loading
                ? 'animate-herbi-thinking'
                : dragging
                ? ''
                : 'animate-herbi-float'
            }`}
          >
            <img
              src={MASCOT_BODY_SRC}
              alt="Maskot Asisten AI Herbi PT Herbacore"
              draggable={false}
              className="w-full h-full object-contain pointer-events-none select-none"
            />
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
          className="fixed z-50 bg-white rounded-2xl border border-[#DCE4DF] shadow-[0_24px_60px_rgba(20,38,30,0.24)] flex flex-col overflow-hidden"
          style={{
            left: `${panelLeft}px`,
            top: `${panelTop}px`,
            width: `${panelWidth}px`,
            height: `${panelHeight}px`,
          }}
        >
          {/* Panel Header */}
          <div className="px-4 py-3 bg-[#14261E] text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#E6F4F1] flex items-center justify-center overflow-hidden shrink-0">
                <img
                  src={MASCOT_FULL_SRC}
                  alt="Herbi"
                  className={`w-[88%] h-[88%] object-contain ${
                    loading ? 'animate-herbi-thinking' : ''
                  }`}
                />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold leading-tight truncate">
                  Herbi · Analis Regional
                </h3>
                <p className="text-[11px] text-emerald-200/80 truncate">
                  {loading
                    ? 'Sedang menganalisis data...'
                    : `Terhubung ke ${selectedPdu === 'all' ? '5 PDU aktif' : selectedPdu}`}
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

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 bg-[#F7FAF8]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${
                    msg.role === 'user'
                      ? 'bg-[#14261E] text-white text-[13px] leading-relaxed rounded-br-sm'
                      : msg.error
                      ? 'bg-[#FEF2F2] border border-[#FCA5A5] text-[#B91C1C] text-[13px] rounded-bl-sm'
                      : 'bg-white border border-[#E2E8E5] rounded-bl-sm'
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
                        <div className="mt-2 pt-1.5 border-t border-[#EFF3F1] flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, msg.text)}
                            className="inline-flex items-center gap-1 text-[10px] font-medium text-[#64756D] hover:text-[#0F766E] cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3 h-3 text-[#0F766E]" />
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
                <div className="bg-white border border-[#E2E8E5] rounded-2xl rounded-bl-sm px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#52655C]">
                  <span className="inline-flex gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0F766E] animate-bounce [animation-delay:-0.2s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0F766E] animate-bounce [animation-delay:-0.1s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0F766E] animate-bounce" />
                  </span>
                  Menghitung & menganalisis data...
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Insight Prompts */}
          {messages.length <= 2 && !loading && (
            <div className="px-3 py-2 border-t border-[#E2E8E5] bg-white flex items-center gap-1.5 overflow-x-auto">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F1F5F3] hover:bg-[#E6F4F1] text-[11px] font-medium text-[#14261E] hover:text-[#0F766E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-3 border-t border-[#E2E8E5] bg-white flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Tanya analisis stok, kota, atau PDU..."
              disabled={loading}
              className="flex-1 rounded-xl border border-[#D4DDD8] px-3 py-2 text-[13px] text-[#14261E] placeholder:text-[#84958D] focus:outline-none focus:border-[#0F766E] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Kirim pertanyaan"
              className="p-2.5 rounded-xl bg-[#0F766E] text-white hover:bg-[#0D655E] transition-colors disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
