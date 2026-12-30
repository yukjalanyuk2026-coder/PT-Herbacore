import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Play, SkipForward } from 'lucide-react';

interface IntroBumperProps {
  onFinish: () => void;
  pduCount?: number;
  skuCount?: number;
}

const BRAND_LETTERS = ['H', 'E', 'R', 'B', 'A', 'C', 'O', 'R', 'E'];
const LOGO_SRC = '/assets/aistudio/images__2__bcd6864d.jpeg';
const TOTAL_DURATION_MS = 8400;

type Stage = 0 | 1 | 2;

const STAGE_STARTS = [0, 3200, 5600] as const;

/**
 * High-DPI 3D rotating dotted halftone globe rendered on Canvas (mirrors scene 00:14–00:16).
 */
function DottedGlobeCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 520;
    const height = 340;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    // Precompute Fibonacci sphere points for uniform organic globe
    const numPoints = 620;
    const points: { x: number; y: number; z: number; highlight: boolean }[] = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < numPoints; i += 1) {
      const y = 1 - (i / (numPoints - 1)) * 2;
      const radius = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      const x = Math.cos(theta) * radius;
      const z = Math.sin(theta) * radius;
      // Sparse organic continent-like clustering using trig mask
      const mask =
        Math.sin(theta * 2.1 + y * 3.0) +
        Math.cos(theta * 3.2 - y * 2.2) * 0.7;
      if (mask > -0.35) {
        points.push({ x, y, z, highlight: mask > 1.25 });
      }
    }

    // 5 glowing PDU pins on the sphere
    const pins = [
      { lat: 0.35, lon: -0.7, label: 'Bina Mitra' },
      { lat: 0.12, lon: 0.25, label: 'Binaya' },
      { lat: -0.18, lon: -0.15, label: 'Bouty' },
      { lat: 0.42, lon: 0.65, label: 'Parama' },
      { lat: -0.1, lon: 0.95, label: 'DJS' },
    ];

    const cx = width / 2;
    const cy = height / 2 + 12;
    const R = 132;
    const tiltX = 0.32;
    const cosTilt = Math.cos(tiltX);
    const sinTilt = Math.sin(tiltX);

    let raf = 0;
    const start = performance.now();

    const draw = (now: number) => {
      const t = (now - start) / 1000;
      const rotY = t * 0.55;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);

      ctx.clearRect(0, 0, width, height);

      // Ambient radial halo behind the dotted sphere
      const halo = ctx.createRadialGradient(cx, cy, R * 0.25, cx, cy, R * 1.45);
      halo.addColorStop(0, 'rgba(79, 70, 229, 0.34)');
      halo.addColorStop(0.55, 'rgba(56, 189, 248, 0.14)');
      halo.addColorStop(1, 'rgba(3, 3, 11, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // Subtle horizon arc rim under sphere
      ctx.strokeStyle = 'rgba(129, 140, 248, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R + 6, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();

      // Project & depth-sort dots
      const projected: { px: number; py: number; pz: number; highlight: boolean }[] = [];
      for (const p of points) {
        const x1 = p.x * cosY - p.z * sinY;
        const z1 = p.x * sinY + p.z * cosY;
        const y2 = p.y * cosTilt - z1 * sinTilt;
        const z2 = p.y * sinTilt + z1 * cosTilt;
        projected.push({
          px: cx + x1 * R,
          py: cy + y2 * R,
          pz: z2,
          highlight: p.highlight,
        });
      }
      projected.sort((a, b) => a.pz - b.pz);

      for (const d of projected) {
        const depthNorm = (d.pz + 1) / 2; // 0 back, 1 front
        const alpha = 0.08 + depthNorm * 0.85;
        const dotR = 0.9 + depthNorm * (d.highlight ? 2.1 : 1.55);
        if (d.highlight && depthNorm > 0.55) {
          ctx.fillStyle = `rgba(196, 181, 253, ${alpha.toFixed(2)})`;
        } else if (depthNorm > 0.72) {
          ctx.fillStyle = `rgba(96, 165, 250, ${alpha.toFixed(2)})`;
        } else {
          ctx.fillStyle = `rgba(79, 70, 229, ${(alpha * 0.78).toFixed(2)})`;
        }
        ctx.beginPath();
        ctx.arc(d.px, d.py, dotR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw pulsing network pins
      pins.forEach((pin, idx) => {
        const x0 = Math.cos(pin.lat) * Math.sin(pin.lon);
        const y0 = -Math.sin(pin.lat);
        const z0 = Math.cos(pin.lat) * Math.cos(pin.lon);

        const x1 = x0 * cosY - z0 * sinY;
        const z1 = x0 * sinY + z0 * cosY;
        const y2 = y0 * cosTilt - z1 * sinTilt;
        const z2 = y0 * sinTilt + z1 * cosTilt;
        if (z2 < -0.1) return;

        const px = cx + x1 * R;
        const py = cy + y2 * R;
        const pulse = (Math.sin(t * 4.2 + idx * 1.4) + 1) / 2;

        ctx.strokeStyle = `rgba(167, 243, 208, ${(0.25 + pulse * 0.45).toFixed(2)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(px, py, 5 + pulse * 7, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      });

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="w-full max-w-[520px] h-auto mx-auto block"
      aria-label="Animasi bola dunia titik 3D jaringan 5 PDU Herbacore"
    />
  );
}

export default function IntroBumper({
  onFinish,
  pduCount = 5,
  skuCount = 9,
}: IntroBumperProps) {
  const [stage, setStage] = useState<Stage>(0);
  const [progress, setProgress] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [timerSec, setTimerSec] = useState(1);
  const finishedRef = useRef(false);
  const elapsedOffsetRef = useRef(0);
  const startTimeRef = useRef<number>(performance.now());

  const triggerExit = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setExiting(true);
    window.setTimeout(() => {
      onFinish();
    }, 520);
  }, [onFinish]);

  const jumpToStage = (target: Stage) => {
    elapsedOffsetRef.current = STAGE_STARTS[target];
    startTimeRef.current = performance.now();
    setStage(target);
    setProgress(STAGE_STARTS[target] / TOTAL_DURATION_MS);
  };

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      onFinish();
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    startTimeRef.current = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      if (finishedRef.current) return;
      const elapsed = elapsedOffsetRef.current + (now - startTimeRef.current);
      const ratio = Math.min(1, elapsed / TOTAL_DURATION_MS);
      setProgress(ratio);

      if (elapsed < STAGE_STARTS[1]) setStage(0);
      else if (elapsed < STAGE_STARTS[2]) setStage(1);
      else setStage(2);

      // Update mini device counter in stage 2
      setTimerSec(Math.min(5, Math.max(1, Math.floor((elapsed - STAGE_STARTS[1]) / 360) + 1)));

      if (elapsed >= TOTAL_DURATION_MS) {
        triggerExit();
        return;
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onFinish, triggerExit]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Intro sinematik PT Herbacore Regional Pulse"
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
            'radial-gradient(65% 50% at 50% 10%, rgba(55, 48, 163, 0.34) 0%, rgba(15, 23, 42, 0.22) 48%, rgba(3, 3, 11, 1) 100%)',
        }}
      />

      {/* Minimal Top Bar mirroring reference video */}
      <div className="relative z-30 max-w-[1320px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 px-2 rounded-lg bg-white flex items-center justify-center shadow-[0_0_20px_rgba(99,102,241,0.45)] shrink-0">
            <img
              src={LOGO_SRC}
              alt="Logo PT Herbacore"
              className="h-6 w-auto object-contain"
            />
          </div>
          <span className="font-display text-xs sm:text-sm font-bold tracking-[0.18em] text-white/95 truncate">
            HERBACORE
          </span>
        </div>

        {/* Clickable subtle stage navigation dots */}
        <div className="hidden sm:flex items-center gap-6 text-[11px] font-medium text-white/55">
          {(
            [
              { idx: 0 as Stage, label: 'Pembuka' },
              { idx: 1 as Stage, label: 'Ringkasan' },
              { idx: 2 as Stage, label: 'Jaringan 5 PDU' },
            ] as const
          ).map((item) => (
            <button
              key={item.idx}
              type="button"
              onClick={() => jumpToStage(item.idx)}
              className={`inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                stage === item.idx ? 'text-white' : 'hover:text-white/85'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full transition-all ${
                  stage === item.idx
                    ? 'bg-[#818CF8] shadow-[0_0_10px_#818CF8] scale-125'
                    : 'bg-white/30'
                }`}
              />
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={triggerExit}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white text-[#07071A] text-xs font-bold hover:bg-white/90 transition-colors shadow-[0_0_24px_rgba(255,255,255,0.28)] cursor-pointer shrink-0"
        >
          <span>Lewati Intro</span>
          <SkipForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* ============================ SCENE 1: ECLIPSE ARC + H E R B A C O R E ============================ */}
      <section
        aria-hidden={stage !== 0}
        className={`absolute inset-0 flex flex-col items-center justify-center px-4 pt-12 transition-all duration-700 ease-out ${
          stage === 0
            ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
            : 'opacity-0 -translate-y-12 scale-95 pointer-events-none'
        }`}
      >
        {/* Giant Top-Anchored Glowing Eclipse Horizon Arc (exact tribute to 00:00–00:03) */}
        <div
          aria-hidden="true"
          className="bumper-eclipse pointer-events-none absolute left-1/2 -top-[42vw] sm:-top-[33vw] lg:-top-[27vw] -translate-x-1/2 w-[142vw] sm:w-[104vw] lg:w-[82vw] aspect-square rounded-full"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, #03030B 56%, rgba(16, 18, 56, 0.92) 72%, rgba(59, 66, 246, 0.52) 92%, rgba(99, 102, 241, 0.85) 100%)',
            boxShadow:
              '0 0 0 2px rgba(255, 255, 255, 0.92), 0 0 22px 4px rgba(129, 140, 248, 0.95), 0 0 85px 24px rgba(67, 56, 202, 0.72), 0 0 150px 44px rgba(56, 189, 248, 0.25), inset 0 -18px 65px rgba(99, 102, 241, 0.58)',
          }}
        >
          {/* Bright travelling light flare along bottom rim */}
          <span
            className="bumper-rim-flare absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-56 sm:w-80 h-16 rounded-full"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(255,255,255,0.98) 0%, rgba(147,197,253,0.75) 28%, rgba(79,70,229,0.28) 60%, transparent 80%)',
              filter: 'blur(8px)',
            }}
          />
        </div>

        {/* Wide-tracked Kinetic Letter Sweep (H E R B A C O R E) */}
        <div className="relative z-10 w-full max-w-[1160px] flex flex-col items-center text-center mt-8 sm:mt-14">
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
                    animationDelay: `${380 + idx * 85}ms`,
                    ['--letter-dx' as string]: `${offset}px`,
                  }}
                >
                  {letter}
                </span>
              );
            })}
          </div>

          {/* Official PT Herbacore Logo Crest */}
          <div
            className="bumper-fade-up mt-8 sm:mt-10 rounded-2xl bg-white px-5 py-2.5 sm:px-7 sm:py-3.5 shadow-[0_0_55px_rgba(99,102,241,0.5),0_0_24px_rgba(16,185,129,0.3)]"
            style={{ animationDelay: '1050ms' }}
          >
            <img
              src={LOGO_SRC}
              alt="PT Herbacore Official Logo"
              className="h-12 sm:h-16 w-auto object-contain"
            />
          </div>

          <p
            className="bumper-fade-up mt-6 text-xs sm:text-sm font-medium tracking-[0.28em] text-indigo-100/80 uppercase"
            style={{ animationDelay: '1220ms' }}
          >
            Regional Pulse · Executive Analytics
          </p>

          <button
            type="button"
            onClick={triggerExit}
            className="bumper-fade-up mt-7 inline-flex items-center gap-2 px-7 py-3 rounded-full bg-white text-[#07071A] text-sm font-bold hover:bg-indigo-50 transition-all shadow-[0_0_38px_rgba(165,180,252,0.55)] cursor-pointer"
            style={{ animationDelay: '1380ms' }}
          >
            <span>Masuk ke Dashboard</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <p
            className="bumper-fade-up mt-4 text-[11px] sm:text-xs text-white/50 tracking-wide"
            style={{ animationDelay: '1500ms' }}
          >
            Bina Mitra · Binaya · Bouty · Parama · DJS
          </p>
        </div>
      </section>

      {/* ============================ SCENE 2: CEPAT. AKURAT. TERKENDALI. (00:04–00:06) ============================ */}
      <section
        aria-hidden={stage !== 1}
        className={`absolute inset-0 flex items-center justify-center px-4 sm:px-8 pt-12 transition-all duration-700 ease-out ${
          stage === 1
            ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
            : stage < 1
            ? 'opacity-0 translate-y-20 scale-95 pointer-events-none'
            : 'opacity-0 -translate-y-16 scale-95 pointer-events-none'
        }`}
      >
        <div
          className="relative w-full max-w-[1040px] rounded-[28px] border border-indigo-400/25 overflow-hidden p-7 sm:p-12 grid grid-cols-1 md:grid-cols-12 gap-8 items-center shadow-[0_32px_90px_rgba(0,0,0,0.65)]"
          style={{
            background:
              'linear-gradient(155deg, rgba(16, 18, 48, 0.94) 0%, rgba(12, 13, 35, 0.96) 55%, rgba(67, 56, 202, 0.34) 100%)',
          }}
        >
          {/* Neon perspective grid floor accent */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 inset-x-0 h-36 opacity-35"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(129,140,248,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(129,140,248,0.35) 1px, transparent 1px)',
              backgroundSize: '36px 22px',
              transform: 'perspective(300px) rotateX(55deg)',
              transformOrigin: 'bottom center',
            }}
          />

          <div
            key={stage === 1 ? 's2-on' : 's2-off'}
            className="relative z-10 md:col-span-6 space-y-5"
          >
            <div className="space-y-1 font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.04]">
              <p
                className={stage === 1 ? 'bumper-fade-up text-white' : 'opacity-0 text-white'}
                style={{ animationDelay: '180ms' }}
              >
                Cepat.
              </p>
              <p
                className={stage === 1 ? 'bumper-fade-up text-indigo-200' : 'opacity-0 text-indigo-200'}
                style={{ animationDelay: '340ms' }}
              >
                Akurat.
              </p>
              <p
                className={stage === 1 ? 'bumper-fade-up text-emerald-300' : 'opacity-0 text-emerald-300'}
                style={{ animationDelay: '500ms' }}
              >
                Terkendali.
              </p>
            </div>
            <p className="text-xs sm:text-sm text-indigo-100/75 max-w-sm leading-relaxed">
              Konsolidasi otomatis laporan Excel 5 distributor ke satu layar grafik 3D eksekutif, lengkap dengan audit selisih stok otomatis.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={triggerExit}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-white text-[#07071A] text-xs sm:text-sm font-bold hover:bg-indigo-50 transition-colors cursor-pointer"
              >
                Buka Dashboard Sekarang
              </button>
              <span className="text-[11px] text-white/55 font-num">
                {pduCount} PDU · {skuCount} SKU Master
              </span>
            </div>
          </div>

          {/* Glowing Device Mockup Card (tribute to 00:05 phone graphic) */}
          <div className="relative z-10 md:col-span-6 flex justify-center">
            <div className="w-[240px] sm:w-[270px] rounded-[30px] border border-white/20 bg-[#07081C]/92 p-5 shadow-[0_0_70px_rgba(99,102,241,0.45)] relative overflow-hidden">
              <div className="flex items-center justify-between mb-5">
                <div className="bg-white rounded-md px-2 py-0.5">
                  <img src={LOGO_SRC} alt="Herbacore" className="h-4 w-auto object-contain" />
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
                  <CheckCircle2 className="w-3 h-3" /> Siap
                </span>
              </div>

              <div className="text-center mb-4">
                <p className="font-num text-2xl sm:text-3xl font-bold tracking-wider text-white">
                  0{timerSec}:0{pduCount}
                </p>
                <p className="text-[11px] text-indigo-200/70 mt-1">
                  {timerSec} / {pduCount} Distributor Tersambung
                </p>
              </div>

              {/* Luminous eclipse power ring */}
              <div className="relative w-32 h-32 mx-auto my-2 flex items-center justify-center">
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full animate-ping"
                  style={{
                    border: '2px solid rgba(129, 140, 248, 0.35)',
                    animationDuration: '1.8s',
                  }}
                />
                <div
                  className="w-28 h-28 rounded-full flex flex-col items-center justify-center border-2 border-indigo-300/80"
                  style={{
                    background:
                      'radial-gradient(circle at 50% 35%, rgba(99,102,241,0.42) 0%, rgba(7,8,28,0.92) 72%)',
                    boxShadow: '0 0 38px rgba(99, 102, 241, 0.6)',
                  }}
                >
                  <Play className="w-5 h-5 text-white mb-1 fill-white" />
                  <span className="text-[10px] font-semibold tracking-wider text-emerald-200 uppercase">
                    Terkoneksi
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============================ SCENE 3: DOTTED 3D GLOBE (00:14–00:16) ============================ */}
      <section
        aria-hidden={stage !== 2}
        className={`absolute inset-0 flex flex-col items-center justify-center px-4 sm:px-8 pt-12 transition-all duration-700 ease-out ${
          stage === 2
            ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
            : 'opacity-0 translate-y-16 scale-95 pointer-events-none'
        }`}
      >
        <div className="relative w-full max-w-[1040px] flex flex-col items-center">
          <div className="relative w-full grid grid-cols-1 md:grid-cols-12 items-center gap-4">
            <div className="md:col-span-3 text-center md:text-right order-2 md:order-1">
              <p className="font-num text-4xl sm:text-5xl font-bold text-white drop-shadow-[0_0_24px_rgba(129,140,248,0.7)]">
                {pduCount}
              </p>
              <p className="text-sm font-semibold text-indigo-200">Distributor PDU</p>
              <p className="text-[11px] text-white/50 mt-0.5">
                Bina Mitra · Binaya · Bouty · Parama · DJS
              </p>
            </div>

            <div className="md:col-span-6 order-1 md:order-2">
              <DottedGlobeCanvas />
            </div>

            <div className="md:col-span-3 text-center md:text-left order-3">
              <p className="font-num text-4xl sm:text-5xl font-bold text-emerald-300 drop-shadow-[0_0_24px_rgba(52,211,153,0.55)]">
                {skuCount}
              </p>
              <p className="text-sm font-semibold text-indigo-200">Master SKU Herbal</p>
              <p className="text-[11px] text-white/50 mt-0.5">
                Konversi otomatis PCS & Karton
              </p>
            </div>
          </div>

          <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-white tracking-tight text-center">
            Satu Jaringan Terpadu
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-indigo-100/70 text-center max-w-md">
            Seluruh penjualan, sisa stok, cakupan wilayah, dan asisten AI Herbi siap digunakan.
          </p>

          <button
            type="button"
            onClick={triggerExit}
            className="mt-6 inline-flex items-center gap-2 px-7 py-3 rounded-full bg-white text-[#07071A] text-sm font-bold hover:bg-indigo-50 transition-all shadow-[0_0_38px_rgba(165,180,252,0.55)] cursor-pointer"
          >
            <span>Mulai Eksplorasi Dashboard</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Bottom Cinematic Progress Line */}
      <div className="fixed bottom-0 inset-x-0 z-30 h-1 bg-white/10">
        <div
          className="h-full transition-[width] duration-75 ease-linear"
          style={{
            width: `${Math.round(progress * 100)}%`,
            background:
              'linear-gradient(90deg, #6366F1 0%, #38BDF8 55%, #34D399 100%)',
            boxShadow: '0 0 14px rgba(129, 140, 248, 0.9)',
          }}
        />
      </div>
    </div>
  );
}
