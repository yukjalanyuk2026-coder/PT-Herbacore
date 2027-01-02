import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { fmtInt, fmtPct } from '../lib/format';
import { AnimatedNumber } from './Chart3DVisuals';

export interface GlossyFunnelStep {
  id: string;
  order: string;
  shortLabel: string;
  title: string;
  description: string;
  value: number;
  pct: number; // displayed % on funnel cup (relative to base)
  barPct: number; // 0..100 progress bar width on right card
  metaRight: string; // e.g. "100% basis" or "79% lanjut · -440"
  colorLight: string;
  colorMid: string;
  colorDark: string;
  colorRim: string;
  colorBarFrom: string;
  colorBarTo: string;
  icon: React.ReactNode;
  insight: string;
  actionHint?: string;
}

interface GlossyFunnel3DProps {
  steps: GlossyFunnelStep[];
  unitText?: string;
}

/**
 * Glossy 3D stacked conical funnel rendered as crisp vector SVG with hollow
 * inner openings, specular vertical highlights, ambient drop shadows,
 * mount cascade animation, and synchronized click/hover selection with the
 * paired numbered step cards on the right.
 */
export default function GlossyFunnel3D({
  steps,
  unitText = 'outlet',
}: GlossyFunnel3DProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const [hasSettled, setHasSettled] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    const timer = window.setTimeout(() => setHasSettled(true), 650);
    return () => {
      cancelAnimationFrame(id);
      window.clearTimeout(timer);
    };
  }, []);

  const focusIdx = selectedIdx !== null ? selectedIdx : hoveredIdx;
  const activeStep = focusIdx !== null ? steps[focusIdx] : null;

  // Geometry for a symmetric 5-cup glossy 3D conical funnel
  const svgW = 420;
  const svgH = 440;
  const cx = svgW / 2;

  // Precomputed tapered radii for crisp visual hierarchy like executive 3D glass funnels
  const count = Math.max(1, steps.length);
  const topYStart = 32;
  const usableHeight = 368;
  const cupGap = 2;
  const cupH = (usableHeight - cupGap * (count - 1)) / count;

  const cupGeometries = steps.map((_, idx) => {
    const t0 = idx / count;
    const t1 = (idx + 1) / count;
    // Smooth organic funnel taper from wide top bowl to compact base cup
    const ease = (t: number) => 1 - Math.pow(1 - t, 1.32);
    const maxR = 172;
    const minR = 54;
    const rTop = maxR - (maxR - minR) * ease(t0);
    const rBottom = Math.max(minR - 8, maxR - (maxR - minR) * ease(t1));
    const yTop = topYStart + idx * (cupH + cupGap);
    const yBottom = yTop + cupH;
    const ryTop = Math.max(9, rTop * 0.135);
    const ryBottom = Math.max(6.5, rBottom * 0.145);
    return { rTop, rBottom, yTop, yBottom, ryTop, ryBottom };
  });

  // Render from bottom to top so upper hollow bowls overlap cleanly over lower rims
  const drawOrder = steps
    .map((_, idx) => idx)
    .reverse();

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* LEFT: Soft Ambient Glossy 3D Funnel Stage */}
        <div className="lg:col-span-5 relative rounded-2xl border border-hairline bg-gradient-to-br from-[#F8F6FC] via-[#F4F9F7] to-[#EFFAF6] dark:from-[#16131D] dark:via-[#121615] dark:to-[#0F1716] p-4 sm:p-5 flex flex-col items-center justify-center overflow-hidden min-h-[420px]">
          {/* Soft ambient halo behind the 3D funnel */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute w-[300px] h-[300px] rounded-full blur-3xl opacity-55"
            style={{
              background: activeStep
                ? `radial-gradient(circle, ${activeStep.colorLight}44 0%, transparent 72%)`
                : 'radial-gradient(circle, rgba(192,38,211,0.16) 0%, rgba(16,185,129,0.14) 55%, transparent 75%)',
              transition: 'background 0.35s ease',
            }}
          />

          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="relative z-10 w-full max-w-[390px] h-auto select-none overflow-visible"
            role="img"
            aria-label="Funnel 3D penetrasi outlet PT Herbacore"
          >
            <defs>
              {steps.map((step, idx) => (
                <React.Fragment key={`defs-${step.id}`}>
                  {/* Outer curved glossy wall gradient */}
                  <linearGradient id={`funnel-wall-${idx}`} x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor={step.colorLight} />
                    <stop offset="18%" stopColor={step.colorMid} />
                    <stop offset="44%" stopColor={step.colorLight} />
                    <stop offset="68%" stopColor={step.colorMid} />
                    <stop offset="92%" stopColor={step.colorDark} />
                    <stop offset="100%" stopColor={step.colorDark} />
                  </linearGradient>

                  {/* Deep hollow inner bowl gradient */}
                  <linearGradient id={`funnel-inner-${idx}`} x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#09090B" stopOpacity="0.95" />
                    <stop offset="55%" stopColor={step.colorDark} />
                    <stop offset="100%" stopColor={step.colorMid} />
                  </linearGradient>

                  {/* Vertical glossy reflection highlight streak */}
                  <linearGradient id={`funnel-sheen-${idx}`} x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.58" />
                    <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.16" />
                    <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.02" />
                  </linearGradient>
                </React.Fragment>
              ))}

              <radialGradient id="funnel-floor-shadow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#14261E" stopOpacity="0.28" />
                <stop offset="62%" stopColor="#14261E" stopOpacity="0.09" />
                <stop offset="100%" stopColor="#14261E" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Ambient ground shadow below the bottom cup */}
            <ellipse
              cx={cx}
              cy={topYStart + usableHeight + 14}
              rx="66"
              ry="11"
              fill="url(#funnel-floor-shadow)"
            />

            {/* Stacked 3D glossy cups drawn bottom → top */}
            {drawOrder.map((idx) => {
              const step = steps[idx];
              const g = cupGeometries[idx];
              const isSelected = selectedIdx === idx;
              const isHovered = hoveredIdx === idx;
              const isActive = isSelected || (selectedIdx === null && isHovered);
              const isDimmed = focusIdx !== null && focusIdx !== idx;

              // Outer tapered frustum wall path (curved bottom edge for cylinder realism)
              const xTL = cx - g.rTop;
              const xTR = cx + g.rTop;
              const xBL = cx - g.rBottom;
              const xBR = cx + g.rBottom;

              const wallPath = [
                `M ${xTL.toFixed(1)} ${g.yTop.toFixed(1)}`,
                `L ${xBL.toFixed(1)} ${g.yBottom.toFixed(1)}`,
                `A ${g.rBottom.toFixed(1)} ${g.ryBottom.toFixed(1)} 0 0 0 ${xBR.toFixed(1)} ${g.yBottom.toFixed(1)}`,
                `L ${xTR.toFixed(1)} ${g.yTop.toFixed(1)}`,
                `A ${g.rTop.toFixed(1)} ${g.ryTop.toFixed(1)} 0 0 1 ${xTL.toFixed(1)} ${g.yTop.toFixed(1)}`,
                'Z',
              ].join(' ');

              // Specular vertical highlight band on right-front quadrant
              const sTL = cx + g.rTop * 0.24;
              const sTR = cx + g.rTop * 0.44;
              const sBL = cx + g.rBottom * 0.22;
              const sBR = cx + g.rBottom * 0.42;
              const sheenPath = [
                `M ${sTL.toFixed(1)} ${(g.yTop + g.ryTop * 0.52).toFixed(1)}`,
                `L ${sBL.toFixed(1)} ${(g.yBottom + g.ryBottom * 0.42).toFixed(1)}`,
                `L ${sBR.toFixed(1)} ${(g.yBottom + g.ryBottom * 0.36).toFixed(1)}`,
                `L ${sTR.toFixed(1)} ${(g.yTop + g.ryTop * 0.45).toFixed(1)}`,
                'Z',
              ].join(' ');

              // Subtle secondary left glint
              const lTL = cx - g.rTop * 0.72;
              const lTR = cx - g.rTop * 0.58;
              const lBL = cx - g.rBottom * 0.7;
              const lBR = cx - g.rBottom * 0.56;
              const leftGlintPath = [
                `M ${lTL.toFixed(1)} ${(g.yTop + g.ryTop * 0.45).toFixed(1)}`,
                `L ${lBL.toFixed(1)} ${(g.yBottom + g.ryBottom * 0.35).toFixed(1)}`,
                `L ${lBR.toFixed(1)} ${(g.yBottom + g.ryBottom * 0.4).toFixed(1)}`,
                `L ${lTR.toFixed(1)} ${(g.yTop + g.ryTop * 0.5).toFixed(1)}`,
                'Z',
              ].join(' ');

              const labelY = g.yTop + cupH * 0.56 + g.ryTop * 0.16;
              const titleSize = idx === 0 ? 17 : idx === 1 ? 15.5 : idx === 2 ? 14.5 : 13;
              const subSize = idx <= 1 ? 11.5 : 10.5;

              // Dynamic lift + mount cascade animation (compositor-only transform + opacity)
              const restY = mounted ? 0 : -18 - idx * 8;
              const liftY = isSelected ? -9 : isHovered ? -5 : 0;
              const scaleVal = isSelected ? 1.045 : isHovered ? 1.028 : mounted ? 1 : 0.94;

              return (
                <g
                  key={step.id}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => setSelectedIdx(isSelected ? null : idx)}
                  role="button"
                  tabIndex={0}
                  aria-label={`${step.title}: ${fmtInt(step.value)} ${unitText}`}
                  aria-pressed={isSelected}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedIdx(isSelected ? null : idx);
                    }
                  }}
                  className="cursor-pointer outline-none"
                  style={{
                    transformOrigin: `${cx}px ${(g.yTop + g.yBottom) / 2}px`,
                    transform: `translateY(${restY + liftY}px) scale(${scaleVal})`,
                    opacity: mounted ? (isDimmed ? 0.48 : 1) : 0,
                    filter: isActive
                      ? `drop-shadow(0 16px 20px ${step.colorDark}58)`
                      : 'drop-shadow(0 8px 10px rgba(20,38,30,0.22))',
                    transition: mounted
                      ? 'transform 0.34s cubic-bezier(0.22, 1.32, 0.36, 1), opacity 0.25s ease, filter 0.25s ease'
                      : 'none',
                    transitionDelay: mounted && !hasSettled ? `${idx * 55}ms` : '0ms',
                  }}
                >
                  {/* Deep hollow inner bowl opening */}
                  <ellipse
                    cx={cx}
                    cy={g.yTop}
                    rx={g.rTop}
                    ry={g.ryTop}
                    fill={`url(#funnel-inner-${idx})`}
                    stroke={step.colorDark}
                    strokeWidth="1.2"
                  />

                  {/* Subtle inner rim reflection line */}
                  <ellipse
                    cx={cx}
                    cy={g.yTop + 1}
                    rx={Math.max(8, g.rTop - 4)}
                    ry={Math.max(4, g.ryTop - 2.2)}
                    fill="none"
                    stroke={step.colorLight}
                    strokeOpacity="0.45"
                    strokeWidth="1"
                  />

                  {/* Glossy outer frustum wall */}
                  <path
                    d={wallPath}
                    fill={`url(#funnel-wall-${idx})`}
                    stroke={step.colorDark}
                    strokeWidth="1.25"
                    strokeLinejoin="round"
                  />

                  {/* Specular glass reflection streaks */}
                  <path d={sheenPath} fill={`url(#funnel-sheen-${idx})`} pointerEvents="none" />
                  <path d={leftGlintPath} fill="#FFFFFF" fillOpacity="0.24" pointerEvents="none" />

                  {/* Crisp front lip highlight curve */}
                  <path
                    d={`M ${xTL.toFixed(1)} ${g.yTop.toFixed(1)} A ${g.rTop.toFixed(1)} ${g.ryTop.toFixed(1)} 0 0 0 ${xTR.toFixed(1)} ${g.yTop.toFixed(1)}`}
                    fill="none"
                    stroke={step.colorRim}
                    strokeOpacity={isActive ? '0.95' : '0.72'}
                    strokeWidth={isActive ? '2.2' : '1.4'}
                    pointerEvents="none"
                  />

                  {/* Front bottom contour shadow */}
                  <path
                    d={`M ${xBL.toFixed(1)} ${g.yBottom.toFixed(1)} A ${g.rBottom.toFixed(1)} ${g.ryBottom.toFixed(1)} 0 0 0 ${xBR.toFixed(1)} ${g.yBottom.toFixed(1)}`}
                    fill="none"
                    stroke="#000000"
                    strokeOpacity="0.32"
                    strokeWidth="1.4"
                    pointerEvents="none"
                  />

                  {/* Bold centered label + value on curved cup face */}
                  <g pointerEvents="none" textAnchor="middle">
                    <text
                      x={cx}
                      y={labelY - 3}
                      fill="#FFFFFF"
                      fontSize={titleSize}
                      fontWeight="800"
                      className="font-display"
                      style={{ textShadow: '0 1px 4px rgba(0,0,0,0.42)' }}
                    >
                      {step.shortLabel}
                    </text>
                    <text
                      x={cx}
                      y={labelY + 12}
                      fill="#FFFFFF"
                      fillOpacity="0.95"
                      fontSize={subSize}
                      fontWeight="700"
                      className="font-num"
                      style={{ textShadow: '0 1px 3px rgba(0,0,0,0.4)' }}
                    >
                      {fmtInt(step.value)} · {fmtPct(step.pct, 0)}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>

          <p className="relative z-10 mt-1 text-[11px] text-ink-muted text-center">
            Klik bagian corong 3D atau kartu di samping untuk melihat penjelasan
          </p>
        </div>

        {/* RIGHT: 5 Numbered Interactive Step Cards matching Image 1 */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-3">
          {steps.map((step, idx) => {
            const isSelected = selectedIdx === idx;
            const isHovered = hoveredIdx === idx;
            const isActive = isSelected || (selectedIdx === null && isHovered);
            const isDimmed = focusIdx !== null && focusIdx !== idx;
            const clampedBar = Math.max(0, Math.min(100, step.barPct));

            return (
              <button
                key={step.id}
                type="button"
                onClick={() => setSelectedIdx(isSelected ? null : idx)}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                aria-pressed={isSelected}
                style={{
                  ['--reveal-delay' as string]: `${idx * 65}ms`,
                  opacity: isDimmed ? 0.56 : 1,
                  borderColor: isSelected ? step.colorMid : undefined,
                  boxShadow: isSelected
                    ? `0 14px 28px -12px ${step.colorDark}42, 0 0 0 1.5px ${step.colorMid}`
                    : undefined,
                }}
                className="report-reveal report-card-3d w-full text-left bg-surface rounded-2xl border border-hairline p-4 flex flex-col gap-3 cursor-pointer"
              >
                <div className="relative z-[2] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    {/* Vivid rounded-square icon tile matching funnel tier */}
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0 transition-transform duration-300"
                      style={{
                        background: `linear-gradient(135deg, ${step.colorLight} 0%, ${step.colorMid} 55%, ${step.colorDark} 100%)`,
                        boxShadow: `0 6px 14px -4px ${step.colorDark}55`,
                        transform: isActive ? 'scale(1.08) translateY(-1px)' : 'scale(1)',
                      }}
                    >
                      {step.icon}
                    </div>

                    <div className="min-w-0">
                      <h3 className="font-display text-sm sm:text-[15px] font-bold text-ink truncate">
                        {step.order}. {step.title}
                      </h3>
                      <p className="text-xs text-ink-muted mt-0.5 truncate sm:whitespace-normal">
                        {step.description}
                      </p>
                    </div>
                  </div>

                  {/* Right KPI numeral & subtle conversion metadata */}
                  <div className="text-right shrink-0 pl-2">
                    <p
                      className="stat-val-3d font-num text-2xl font-bold leading-none"
                      style={{ color: isActive ? step.colorMid : 'var(--theme-ink)' }}
                    >
                      <AnimatedNumber value={step.value} />
                    </p>
                    <p className="font-num text-[11px] text-ink-muted mt-1 whitespace-nowrap">
                      {step.metaRight}
                    </p>
                  </div>
                </div>

                {/* Smooth animated gradient progress bar */}
                <div className="relative z-[2] h-2 rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="report-bar-grow h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${clampedBar}%`,
                      background: `linear-gradient(90deg, ${step.colorBarFrom} 0%, ${step.colorBarTo} 100%)`,
                      ['--reveal-delay' as string]: `${160 + idx * 70}ms`,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Focused Executive Insight Strip (shown when a stage is clicked or hovered) */}
      {activeStep && (
        <div
          className="report-reveal rounded-2xl border bg-surface px-5 py-4 flex flex-wrap items-start justify-between gap-3"
          style={{
            borderColor: `${activeStep.colorMid}55`,
            boxShadow: `0 10px 26px -14px ${activeStep.colorDark}38`,
          }}
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0 mt-0.5"
              style={{
                background: `linear-gradient(135deg, ${activeStep.colorLight} 0%, ${activeStep.colorDark} 100%)`,
              }}
            >
              {activeStep.icon}
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-sm font-bold text-ink">
                  {activeStep.order}. {activeStep.title}
                </span>
                <span aria-hidden="true" className="text-[#CBD5D0]">·</span>
                <span className="font-num text-xs font-bold" style={{ color: activeStep.colorMid }}>
                  {fmtInt(activeStep.value)} {unitText} ({fmtPct(activeStep.pct, 1)})
                </span>
              </div>
              <p className="text-xs text-ink-soft leading-relaxed">{activeStep.insight}</p>
              {activeStep.actionHint && (
                <p className="text-[11px] font-semibold text-accent-text pt-0.5">
                  Rekomendasi: {activeStep.actionHint}
                </p>
              )}
            </div>
          </div>

          {selectedIdx !== null && (
            <button
              type="button"
              onClick={() => setSelectedIdx(null)}
              aria-label="Tutup detail tahap"
              className="inline-flex items-center gap-1 text-xs font-semibold text-ink-soft hover:text-ink cursor-pointer whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" /> Tutup
            </button>
          )}
        </div>
      )}
    </div>
  );
}
