import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtInt, fmtPct } from '../lib/format';

/* -------------------------------------------------------------------------- */
/* Animated numeric counter (requestAnimationFrame, respects reduced motion)  */
/* -------------------------------------------------------------------------- */
interface AnimatedNumberProps {
  value: number;
  duration?: number;
  formatter?: (val: number) => string;
  className?: string;
}

export function AnimatedNumber({
  value,
  duration = 750,
  formatter = (v) => fmtInt(Math.round(v)),
  className = '',
}: AnimatedNumberProps) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !Number.isFinite(value)) {
      setDisplay(value);
      prevRef.current = value;
      return;
    }

    const from = prevRef.current === value ? 0 : prevRef.current;
    const to = value;
    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // easeOutExpo
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      const current = from + (to - from) * eased;
      setDisplay(current);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        prevRef.current = to;
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return <span className={className}>{formatter(display)}</span>;
}

/* -------------------------------------------------------------------------- */
/* 3D Extruded SVG Donut / Ring Chart (tilted cylinder depth + slice lift)    */
/* -------------------------------------------------------------------------- */
export interface Donut3DSlice {
  name: string;
  value: number;
  color: string;
  subLabel?: string;
}

interface Donut3DChartProps {
  data: Donut3DSlice[];
  centerValue: string;
  centerLabel: string;
  depth?: number;
  tiltRatio?: number; // y-squash factor (0.58 gives classic 3D isometric ring)
  height?: number;
  unitLabel?: string;
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

function buildArcPath(
  cx: number,
  cy: number,
  rxOuter: number,
  ryOuter: number,
  rxInner: number,
  ryInner: number,
  startRad: number,
  endRad: number
): string {
  const delta = endRad - startRad;
  const large = delta > Math.PI ? 1 : 0;

  const ox1 = cx + rxOuter * Math.cos(startRad);
  const oy1 = cy + ryOuter * Math.sin(startRad);
  const ox2 = cx + rxOuter * Math.cos(endRad);
  const oy2 = cy + ryOuter * Math.sin(endRad);

  const ix2 = cx + rxInner * Math.cos(endRad);
  const iy2 = cy + ryInner * Math.sin(endRad);
  const ix1 = cx + rxInner * Math.cos(startRad);
  const iy1 = cy + ryInner * Math.sin(startRad);

  return [
    `M ${ox1.toFixed(2)} ${oy1.toFixed(2)}`,
    `A ${rxOuter.toFixed(2)} ${ryOuter.toFixed(2)} 0 ${large} 1 ${ox2.toFixed(2)} ${oy2.toFixed(2)}`,
    `L ${ix2.toFixed(2)} ${iy2.toFixed(2)}`,
    `A ${rxInner.toFixed(2)} ${ryInner.toFixed(2)} 0 ${large} 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function buildSideWallPath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startRad: number,
  endRad: number,
  depth: number
): string {
  const x1 = cx + rx * Math.cos(startRad);
  const y1 = cy + ry * Math.sin(startRad);
  const x2 = cx + rx * Math.cos(endRad);
  const y2 = cy + ry * Math.sin(endRad);
  const large = endRad - startRad > Math.PI ? 1 : 0;

  return [
    `M ${x1.toFixed(2)} ${y1.toFixed(2)}`,
    `A ${rx.toFixed(2)} ${ry.toFixed(2)} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    `L ${x2.toFixed(2)} ${(y2 + depth).toFixed(2)}`,
    `A ${rx.toFixed(2)} ${ry.toFixed(2)} 0 ${large} 0 ${x1.toFixed(2)} ${(y1 + depth).toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function Donut3DChart({
  data,
  centerValue,
  centerLabel,
  depth = 20,
  tiltRatio = 0.58,
  height = 210,
  unitLabel = '',
}: Donut3DChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const total = useMemo(() => data.reduce((sum, d) => sum + Math.max(0, d.value), 0), [data]);

  const cx = 150;
  const cy = 88;
  const rxOuter = 112;
  const ryOuter = rxOuter * tiltRatio;
  const rxInner = 64;
  const ryInner = rxInner * tiltRatio;

  const slices = useMemo(() => {
    if (total <= 0) return [];
    let cursor = -Math.PI * 0.5;
    const gap = data.length > 1 ? 0.032 : 0;
    return data.map((item, idx) => {
      const share = Math.max(0, item.value) / total;
      const sweep = Math.max(0.02, share * Math.PI * 2 - gap);
      const start = cursor + gap * 0.5;
      const end = Math.min(start + sweep, cursor + share * Math.PI * 2);
      const mid = (start + end) * 0.5;
      cursor += share * Math.PI * 2;
      return {
        ...item,
        idx,
        share,
        start,
        end,
        mid,
        dx: Math.cos(mid) * 6,
        dy: Math.sin(mid) * 4,
      };
    });
  }, [data, total]);

  const activeSlice = hoveredIdx !== null ? slices[hoveredIdx] : null;

  // Front-half outer wall segments (0..PI) sorted by sin(mid) so painter's order is crisp
  const frontOuterWalls = useMemo(() => {
    const parts: {
      idx: number;
      path: string;
      fill: string;
      order: number;
    }[] = [];
    for (const s of slices) {
      // Split across 0..PI in 2-degree chunks? Simply sample normalized segments intersecting [0, PI]
      const samples = 24;
      const step = (s.end - s.start) / samples;
      for (let i = 0; i < samples; i++) {
        const a0 = s.start + i * step;
        const a1 = a0 + step;
        const m = (a0 + a1) * 0.5;
        if (Math.sin(m) > -0.02) {
          parts.push({
            idx: s.idx,
            path: buildSideWallPath(cx, cy, rxOuter, ryOuter, a0, a1 + 0.004, depth),
            fill: shadeHex(s.color, 0.56 + 0.16 * (1 - Math.abs(Math.cos(m)))),
            order: Math.sin(m),
          });
        }
      }
    }
    return parts.sort((a, b) => a.order - b.order);
  }, [slices, cx, cy, rxOuter, ryOuter, depth]);

  // Back-half inner wall segments (-PI..0) visible inside the donut hole
  const backInnerWalls = useMemo(() => {
    const parts: {
      idx: number;
      path: string;
      fill: string;
      order: number;
    }[] = [];
    for (const s of slices) {
      const samples = 18;
      const step = (s.end - s.start) / samples;
      for (let i = 0; i < samples; i++) {
        const a0 = s.start + i * step;
        const a1 = a0 + step;
        const m = (a0 + a1) * 0.5;
        if (Math.sin(m) <= 0.02) {
          parts.push({
            idx: s.idx,
            path: buildSideWallPath(cx, cy, rxInner, ryInner, a0, a1 + 0.004, depth),
            fill: shadeHex(s.color, 0.48),
            order: -Math.sin(m),
          });
        }
      }
    }
    return parts.sort((a, b) => a.order - b.order);
  }, [slices, cx, cy, rxInner, ryInner, depth]);

  if (total <= 0) return null;

  return (
    <div className="relative w-full select-none" style={{ height }}>
      <svg
        viewBox="0 0 300 198"
        className="w-full h-full overflow-visible"
        role="img"
        aria-label={`Diagram donat 3D: ${centerLabel}`}
      >
        <defs>
          <radialGradient id="donut3d-shadow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#14261E" stopOpacity="0.22" />
            <stop offset="68%" stopColor="#14261E" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#14261E" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Ground contact shadow */}
        <ellipse cx={cx} cy={cy + depth + 10} rx={rxOuter + 12} ry={ryOuter + 10} fill="url(#donut3d-shadow)" />

        {/* 3D Animated ring group */}
        <g
          style={{
            transform: mounted ? 'translateY(0px) scale(1)' : 'translateY(14px) scale(0.92)',
            opacity: mounted ? 1 : 0,
            transformOrigin: `${cx}px ${cy}px`,
            transition: 'transform 0.65s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.45s ease',
          }}
        >
          {/* Back inner cylinder walls */}
          {backInnerWalls.map((w, i) => {
            const isActive = hoveredIdx === w.idx;
            const s = slices[w.idx];
            return (
              <path
                key={`bi-${i}`}
                d={w.path}
                fill={w.fill}
                style={{
                  transform: isActive ? `translate(${s.dx}px, ${s.dy - 7}px)` : 'translate(0, 0)',
                  transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              />
            );
          })}

          {/* Front outer cylinder walls */}
          {frontOuterWalls.map((w, i) => {
            const isActive = hoveredIdx === w.idx;
            const s = slices[w.idx];
            return (
              <path
                key={`fo-${i}`}
                d={w.path}
                fill={w.fill}
                style={{
                  transform: isActive ? `translate(${s.dx}px, ${s.dy - 7}px)` : 'translate(0, 0)',
                  transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              />
            );
          })}

          {/* Top bevelled faces */}
          {slices.map((s) => {
            const isActive = hoveredIdx === s.idx;
            const isDimmed = hoveredIdx !== null && !isActive;
            const topPath = buildArcPath(cx, cy, rxOuter, ryOuter, rxInner, ryInner, s.start, s.end);
            return (
              <g
                key={s.name}
                className="donut-3d-slice"
                onMouseEnter={() => setHoveredIdx(s.idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                style={{
                  transform: isActive ? `translate(${s.dx}px, ${s.dy - 7}px)` : 'translate(0, 0)',
                  opacity: isDimmed ? 0.55 : 1,
                }}
              >
                <path
                  d={topPath}
                  fill={s.color}
                  stroke="#FFFFFF"
                  strokeWidth={1}
                  strokeOpacity={0.5}
                />
                {/* Soft inner highlight rim */}
                <path
                  d={buildArcPath(
                    cx,
                    cy,
                    rxOuter - 2,
                    ryOuter - 1.2,
                    rxOuter - 7,
                    ryOuter - 4,
                    s.start,
                    s.end
                  )}
                  fill="#FFFFFF"
                  fillOpacity={isActive ? 0.28 : 0.14}
                  pointerEvents="none"
                />
              </g>
            );
          })}
        </g>

        {/* Crisp Center Value */}
        <g pointerEvents="none" textAnchor="middle">
          <text
            x={cx}
            y={cy - 1}
            fill="#14261E"
            fontSize="24"
            fontWeight="700"
            className="font-num"
          >
            {activeSlice ? fmtPct(activeSlice.share * 100, 1) : centerValue}
          </text>
          <text x={cx} y={cy + 16} fill="#52655C" fontSize="11" fontWeight="600">
            {activeSlice ? activeSlice.name : centerLabel}
          </text>
        </g>
      </svg>

      {/* Interactive hover readout bar */}
      {activeSlice && (
        <div className="pointer-events-none absolute top-0 right-0 px-2.5 py-1.5 rounded-lg bg-[#14261E] text-white text-[11px] shadow-md">
          <div className="flex items-center gap-1.5 font-semibold">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: activeSlice.color }}
            />
            <span>{activeSlice.name}</span>
          </div>
          <p className="font-num text-emerald-200 mt-0.5">
            {fmtInt(activeSlice.value)}
            {unitLabel ? ` ${unitLabel}` : ''} · {fmtPct(activeSlice.share * 100, 1)}
          </p>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3D Perspective Funnel Stage (tapered isometric slabs with shadow depth)    */
/* -------------------------------------------------------------------------- */
export interface Funnel3DStep {
  label: string;
  value: number;
  pct: number;
  color: string;
  sideColor?: string;
}

interface Funnel3DStageProps {
  steps: Funnel3DStep[];
  unitText?: string;
}

export function Funnel3DStage({ steps, unitText = 'outlet' }: Funnel3DStageProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  return (
    <div className="relative py-2">
      <div className="flex flex-col items-center gap-2.5">
        {steps.map((step, idx) => {
          const widthPct = Math.max(36, Math.min(100, step.pct));
          const topRatio = Math.max(widthPct, 42);
          const nextStep = steps[idx + 1];
          const bottomRatio = nextStep ? Math.max(30, Math.min(topRatio - 2, nextStep.pct)) : Math.max(26, topRatio - 12);
          const isHovered = hoveredIdx === idx;
          const isLight = step.color === '#CBD5E1';
          const depthColor = step.sideColor || shadeHex(step.color, 0.72);

          // Inset percentages for trapezoid clip-path relative to own box width
          const bottomInsetPct = Math.max(0, Math.min(18, ((topRatio - bottomRatio) / topRatio) * 45));

          return (
            <div
              key={step.label}
              className="report-slab-enter w-full grid grid-cols-12 items-center gap-3 sm:gap-4"
              style={{ ['--reveal-delay' as string]: `${idx * 90}ms` }}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <div className="col-span-4 sm:col-span-3 text-right sm:text-left">
                <p className="text-xs sm:text-sm font-bold text-[#14261E]">{step.label}</p>
                <p className="text-[11px] text-[#64756D] font-num">
                  {fmtPct(step.pct, 1)} konversi
                </p>
              </div>

              <div className="col-span-6 sm:col-span-7 flex justify-center">
                <div
                  className="funnel-3d-tier relative flex flex-col items-center"
                  style={{
                    width: `${topRatio}%`,
                    filter: isHovered ? 'drop-shadow(0 12px 16px rgba(20,38,30,0.22))' : 'drop-shadow(0 6px 10px rgba(20,38,30,0.12))',
                  }}
                >
                  {/* Top bevel face */}
                  <div
                    className="w-full h-11 sm:h-12 flex items-center justify-center relative"
                    style={{
                      background: `linear-gradient(180deg, ${shadeHex(step.color, 1.12)} 0%, ${step.color} 100%)`,
                      clipPath: `polygon(0% 0%, 100% 0%, ${(100 - bottomInsetPct).toFixed(1)}% 100%, ${bottomInsetPct.toFixed(1)}% 100%)`,
                      borderRadius: '6px',
                    }}
                  >
                    <span
                      className={`font-num text-xs sm:text-sm font-bold tracking-tight ${
                        isLight ? 'text-[#14261E]' : 'text-white'
                      }`}
                    >
                      {fmtPct(step.pct, 1)}
                    </span>
                  </div>
                  {/* Extruded bottom lip for real 3D thickness */}
                  <div
                    className="h-2.5"
                    style={{
                      width: `${Math.max(55, 100 - bottomInsetPct * 2)}%`,
                      backgroundColor: depthColor,
                      borderBottomLeftRadius: '6px',
                      borderBottomRightRadius: '6px',
                    }}
                  />
                </div>
              </div>

              <div className="col-span-2 text-right">
                <p className="font-num text-sm sm:text-base font-bold text-[#14261E]">
                  {fmtInt(step.value)}
                </p>
                <p className="text-[10px] text-[#64756D]">{unitText}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
