import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';

interface IntroBumperProps {
  onFinish: () => void;
  pduCount?: number;
  skuCount?: number;
}

const BRAND_LETTERS = ['H', 'E', 'R', 'B', 'A', 'C', 'O', 'R', 'E'];
const LOGO_SRC = '/assets/aistudio/images__2__bcd6864d.jpeg';

export default function IntroBumper({ onFinish }: IntroBumperProps) {
  const [exiting, setExiting] = useState(false);
  const finishedRef = useRef(false);

  const triggerExit = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setExiting(true);
    window.setTimeout(() => {
      onFinish();
    }, 480);
  }, [onFinish]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerExit]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pembuka PT Herbacore Regional Pulse"
      className={`fixed inset-0 z-[100] bg-[#03030B] text-white overflow-hidden select-none transition-all duration-500 ${
        exiting ? 'opacity-0 scale-[1.035] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Subtle deep-space radial background aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(65% 52% at 50% 8%, rgba(55, 48, 163, 0.36) 0%, rgba(15, 23, 42, 0.22) 48%, rgba(3, 3, 11, 1) 100%)',
        }}
      />

      {/* Minimal Top Bar */}
      <div className="relative z-30 max-w-[1320px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-16 rounded-lg bg-white overflow-hidden flex items-center justify-center shadow-[0_0_20px_rgba(99,102,241,0.45)] shrink-0">
            <img
              src={LOGO_SRC}
              alt="Logo PT Herbacore"
              className="w-full h-full object-contain scale-[1.5]"
            />
          </div>
          <span className="font-display text-xs sm:text-sm font-bold tracking-[0.18em] text-white/95 truncate">
            HERBACORE
          </span>
        </div>
      </div>

      {/* Centered Single-Scene Eclipse Arc + H E R B A C O R E */}
      <section className="absolute inset-0 flex flex-col items-center justify-center px-4 pt-8 overflow-hidden">
        {/* Perfectly centered top-anchored glowing Eclipse Horizon Arc (symmetric bowl curve) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-[68vw] sm:-top-[48vw] lg:-top-[38vw] flex justify-center"
        >
          <div
            className="bumper-eclipse relative w-[150vw] sm:w-[106vw] lg:w-[82vw] aspect-square rounded-full shrink-0"
            style={{
              background:
                'radial-gradient(circle at 50% 50%, #03030B 56%, rgba(16, 18, 56, 0.92) 72%, rgba(59, 66, 246, 0.5) 92%, rgba(99, 102, 241, 0.85) 100%)',
              boxShadow:
                '0 0 0 2px rgba(255, 255, 255, 0.94), 0 0 22px 4px rgba(129, 140, 248, 0.95), 0 0 90px 26px rgba(67, 56, 202, 0.72), 0 0 160px 44px rgba(56, 189, 248, 0.25), inset 0 -18px 65px rgba(99, 102, 241, 0.55)',
            }}
          >
            {/* Bright travelling light flare along bottom rim */}
            <span
              className="bumper-rim-flare absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-60 sm:w-96 h-16 rounded-full"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(255,255,255,0.98) 0%, rgba(147,197,253,0.75) 28%, rgba(79,70,229,0.28) 60%, transparent 80%)',
                filter: 'blur(9px)',
              }}
            />
          </div>
        </div>

        {/* Wide-tracked Kinetic Letter Sweep (H E R B A C O R E) */}
        <div className="relative z-10 w-full max-w-[1160px] flex flex-col items-center text-center mt-10 sm:mt-16">
          <div className="w-full flex items-center justify-between px-2 sm:px-6">
            {BRAND_LETTERS.map((letter, idx) => {
              const offset = (idx - 4) * 32;
              return (
                <span
                  key={`${letter}-${idx}`}
                  className="bumper-letter font-display font-bold text-white leading-none"
                  style={{
                    fontSize: 'clamp(1.75rem, 6.2vw, 5.2rem)',
                    textShadow:
                      '0 0 26px rgba(165, 180, 252, 0.85), 0 0 60px rgba(79, 70, 229, 0.65)',
                    animationDelay: `${360 + idx * 80}ms`,
                    ['--letter-dx' as string]: `${offset}px`,
                  }}
                >
                  {letter}
                </span>
              );
            })}
          </div>

          {/* Official PT Herbacore Logo Crest (tight crop to remove excess square JPEG margin) */}
          <div
            className="bumper-fade-up mt-9 sm:mt-11 w-[190px] sm:w-[230px] h-[72px] sm:h-[86px] rounded-2xl bg-white overflow-hidden flex items-center justify-center shadow-[0_0_55px_rgba(99,102,241,0.5),0_0_24px_rgba(16,185,129,0.3)]"
            style={{ animationDelay: '980ms' }}
          >
            <img
              src={LOGO_SRC}
              alt="PT Herbacore Official Logo"
              className="w-full h-full object-cover object-center scale-[1.08]"
            />
          </div>

          <p
            className="bumper-fade-up mt-6 text-xs sm:text-sm font-medium tracking-[0.28em] text-indigo-100/85 uppercase"
            style={{ animationDelay: '1140ms' }}
          >
            Regional Pulse · Executive Analytics
          </p>

          <button
            type="button"
            onClick={triggerExit}
            className="bumper-fade-up mt-7 inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-white text-[#07071A] text-sm font-bold hover:bg-indigo-50 hover:scale-[1.03] active:scale-[0.98] transition-all shadow-[0_0_40px_rgba(165,180,252,0.62)] cursor-pointer"
            style={{ animationDelay: '1280ms' }}
          >
            <span>Masuk ke Dashboard</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <p
            className="bumper-fade-up mt-4 text-[11px] sm:text-xs text-white/55 tracking-wide"
            style={{ animationDelay: '1400ms' }}
          >
            Bina Mitra · Binaya · Bouty · Parama · DJS
          </p>
        </div>
      </section>
    </div>
  );
}
