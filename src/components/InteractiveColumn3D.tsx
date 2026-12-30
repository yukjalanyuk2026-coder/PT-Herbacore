import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { X, MousePointerClick } from 'lucide-react';
import { fmtCompact, fmtDec, fmtInt, fmtPct } from '../lib/format';

export interface Column3DSeries {
  key: string;
  label: string;
  color: string;
}

export interface Column3DDatum {
  label: string;
  fullLabel?: string;
  values: Record<string, number>;
  highlight?: boolean;
  /** Optional rich insight sentence shown when this column is clicked */
  insight?: string;
  /** Optional extra key-value badges shown in the clicked info panel */
  meta?: { label: string; value: string; tone?: 'teal' | 'amber' | 'slate' | 'rose' }[];
}

interface InteractiveColumn3DProps {
  data: Column3DDatum[];
  series: Column3DSeries[];
  mode?: 'grouped' | 'stacked';
  unitLabel?: string;
  isDecimal?: boolean;
  height?: number;
  title?: string;
  subtitle?: string;
  /** Default selected index (optional) */
  initialSelectedIdx?: number | null;
  /** Callback when user clicks a column */
  onSelectItem?: (item: Column3DDatum | null, idx: number | null) => void;
}

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

/** Gentle overshoot curve for lively 3D bar settle without distorting proportions */
function easeOutSoftSpring(t: number): number {
  const c1 = 0.62;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

/** Draw an isometric extruded rectangular prism (front face + top cap + right side face) */
function Prism3D({
  x,
  yBottom,
  width,
  height,
  depthX,
  depthY,
  color,
  isTopSegment = true,
  dimmed = false,
  lifted = false,
  glint = 0,
}: {
  x: number;
  yBottom: number;
  width: number;
  height: number;
  depthX: number;
  depthY: number;
  color: string;
  isTopSegment?: boolean;
  dimmed?: boolean;
  lifted?: boolean;
  glint?: number;
}) {
  if (height <= 0.5) return null;
  const yTop = yBottom - height;
  const frontFill = lifted ? shadeHex(color, 1.08) : color;
  const topFill = shadeHex(color, lifted ? 1.24 : 1.16 + glint * 0.14);
  const sideFill = shadeHex(color, lifted ? 0.72 : 0.64);

  const frontPoints = `${x},${yTop} ${x + width},${yTop} ${x + width},${yBottom} ${x},${yBottom}`;
  const topPoints = `${x},${yTop} ${x + depthX},${yTop - depthY} ${x + width + depthX},${yTop - depthY} ${x + width},${yTop}`;
  const sidePoints = `${x + width},${yTop} ${x + width + depthX},${yTop - depthY} ${x + width + depthX},${yBottom - depthY} ${x + width},${yBottom}`;

  return (
    <g
      style={{
        opacity: dimmed ? 0.38 : 1,
        transition: 'opacity 0.22s ease',
      }}
    >
      {/* Front face */}
      <polygon
        points={frontPoints}
        fill={frontFill}
        stroke="#FFFFFF"
        strokeWidth={0.85}
        strokeOpacity={0.55}
        strokeLinejoin="round"
      />
      {/* Subtle vertical glossy highlight on left front edge */}
      <line
        x1={x + 1.5}
        y1={yTop + 2}
        x2={x + 1.5}
        y2={Math.max(yTop + 2, yBottom - 2)}
        stroke="#FFFFFF"
        strokeWidth={1.2}
        strokeOpacity={lifted ? 0.42 : 0.2 + glint * 0.22}
      />
      {/* Right extruded side face */}
      <polygon
        points={sidePoints}
        fill={sideFill}
        stroke="#FFFFFF"
        strokeWidth={0.75}
        strokeOpacity={0.4}
        strokeLinejoin="round"
      />
      {/* Top bevelled cap */}
      {isTopSegment && (
        <polygon
          points={topPoints}
          fill={topFill}
          stroke="#FFFFFF"
          strokeWidth={0.9}
          strokeOpacity={Math.min(0.92, 0.68 + glint * 0.22)}
          strokeLinejoin="round"
        />
      )}
    </g>
  );
}

export default function InteractiveColumn3D({
  data,
  series,
  mode = 'grouped',
  unitLabel = '',
  isDecimal = false,
  height = 250,
  title,
  subtitle,
  initialSelectedIdx = null,
  onSelectItem,
}: InteractiveColumn3DProps) {
  const uid = useId().replace(/:/g, '');
  const floorGradId = `col3d-floor-${uid}`;
  const shadowFilterId = `col3d-lift-shadow-${uid}`;

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(initialSelectedIdx);

  const formatVal = (v: number) => (isDecimal ? fmtDec(v, 1) : fmtInt(Math.round(v)));

  const targetMaxValue = useMemo(() => {
    if (data.length === 0) return 1;
    let max = 0;
    for (const d of data) {
      if (mode === 'stacked') {
        const sum = series.reduce((acc, s) => acc + Math.max(0, d.values[s.key] || 0), 0);
        if (sum > max) max = sum;
      } else {
        for (const s of series) {
          const val = Math.max(0, d.values[s.key] || 0);
          if (val > max) max = val;
        }
      }
    }
    return max > 0 ? max : 1;
  }, [data, series, mode]);

  // Unique signature that changes whenever values, labels, series, or mode change (e.g. PDU filter)
  const dataSignature = useMemo(
    () =>
      `${mode}|${series.map((s) => s.key).join(',')}|${data
        .map(
          (d) =>
            `${d.label}:${series
              .map((s) => Math.max(0, d.values[s.key] || 0).toFixed(3))
              .join(',')}`
        )
        .join(';')}`,
    [data, series, mode]
  );

  // Live interpolated state for 60fps 3D morphing
  const currentValsRef = useRef<Map<string, number>>(new Map());
  const currentMaxRef = useRef<number>(targetMaxValue);
  const hasMountedRef = useRef<boolean>(false);

  const [animState, setAnimState] = useState<{
    vals: Map<string, number>;
    max: number;
    wave: number[]; // per-column subtle 0..1..0 impulse for living feel
    settled: boolean;
  }>(() => ({
    vals: new Map(),
    max: targetMaxValue,
    wave: data.map(() => 0),
    settled: false,
  }));

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const targetMap = new Map<string, number>();
    data.forEach((d, idx) => {
      series.forEach((s) => {
        targetMap.set(`${idx}:${s.key}`, Math.max(0, d.values[s.key] || 0));
      });
    });

    if (prefersReduced || data.length === 0) {
      currentValsRef.current = new Map(targetMap);
      currentMaxRef.current = targetMaxValue;
      setAnimState({
        vals: new Map(targetMap),
        max: targetMaxValue,
        wave: data.map(() => 0),
        settled: true,
      });
      hasMountedRef.current = true;
      return;
    }

    const fromMap = new Map<string, number>();
    targetMap.forEach((targetVal, k) => {
      if (!hasMountedRef.current) {
        fromMap.set(k, 0);
      } else {
        fromMap.set(k, currentValsRef.current.get(k) ?? 0);
      }
    });
    const fromMax = !hasMountedRef.current ? targetMaxValue : currentMaxRef.current;
    hasMountedRef.current = true;

    const baseDuration = 680;
    const staggerStep = data.length > 1 ? Math.min(46, 260 / (data.length - 1)) : 0;
    const maxDelay = (data.length - 1) * staggerStep;
    const totalDuration = baseDuration + maxDelay;
    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const nextVals = new Map<string, number>();
      const nextWave: number[] = [];

      data.forEach((_, idx) => {
        const delay = idx * staggerStep;
        const localT = Math.min(1, Math.max(0, (elapsed - delay) / baseDuration));
        const eased = easeOutSoftSpring(localT);
        // Smooth bell curve peaking at 38% of local column animation for gentle 3D wave pop
        const wave = Math.sin(localT * Math.PI) * (1 - localT * 0.45);
        nextWave.push(wave);

        series.forEach((s) => {
          const k = `${idx}:${s.key}`;
          const from = fromMap.get(k) ?? 0;
          const to = targetMap.get(k) ?? 0;
          const interp = Math.max(0, from + (to - from) * eased);
          nextVals.set(k, interp);
        });
      });

      const globalT = Math.min(1, elapsed / totalDuration);
      const nextMax = Math.max(
        1,
        fromMax + (targetMaxValue - fromMax) * easeOutQuart(globalT)
      );

      currentValsRef.current = nextVals;
      currentMaxRef.current = nextMax;

      setAnimState({
        vals: nextVals,
        max: nextMax,
        wave: nextWave,
        settled: globalT >= 1,
      });

      if (globalT < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        currentValsRef.current = new Map(targetMap);
        currentMaxRef.current = targetMaxValue;
        setAnimState({
          vals: new Map(targetMap),
          max: targetMaxValue,
          wave: data.map(() => 0),
          settled: true,
        });
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dataSignature, targetMaxValue]);

  const maxValue = animState.max;

  // Keep selectedIdx within bounds if data shrinks due to filter change
  useEffect(() => {
    if (selectedIdx !== null && selectedIdx >= data.length) {
      setSelectedIdx(null);
    }
  }, [data.length, selectedIdx]);

  const grandTotal = useMemo(
    () =>
      data.reduce(
        (acc, d) => acc + series.reduce((sAcc, s) => sAcc + Math.max(0, d.values[s.key] || 0), 0),
        0
      ),
    [data, series]
  );

  // Determine active focus index (selected takes precedence over hover for the info strip)
  const focusIdx = selectedIdx !== null ? selectedIdx : hoveredIdx;
  const activeItem = focusIdx !== null && data[focusIdx] ? data[focusIdx] : null;
  const activeTotal = activeItem
    ? series.reduce((acc, s) => acc + Math.max(0, activeItem.values[s.key] || 0), 0)
    : 0;
  const activeSharePct = grandTotal > 0 ? (activeTotal / grandTotal) * 100 : 0;

  const handleToggleSelect = (idx: number) => {
    const next = selectedIdx === idx ? null : idx;
    setSelectedIdx(next);
    if (onSelectItem) onSelectItem(next !== null ? data[next] : null, next);
  };

  // Dynamic SVG coordinate system tailored to item count
  const viewW = Math.max(460, data.length * 76 + 110);
  const viewH = 260;
  const padLeft = 58;
  const padRight = 32;
  const padTop = 36;
  const padBottom = 46;
  const plotW = viewW - padLeft - padRight;
  const plotH = viewH - padTop - padBottom;
  const yBase = padTop + plotH;

  const slotW = data.length > 0 ? plotW / data.length : plotW;
  const depthX = Math.max(7, Math.min(13, slotW * 0.14));
  const depthY = depthX * 0.62;

  const yTicks = [0, 0.25, 0.5, 0.75, 1];

  // Auto-generate a useful Bahasa Indonesia summary sentence when caller didn't pass one
  const derivedInsight = useMemo(() => {
    if (!activeItem) return null;
    if (activeItem.insight) return activeItem.insight;
    if (mode === 'grouped' && series.length === 2) {
      const a = activeItem.values[series[0].key] || 0;
      const b = activeItem.values[series[1].key] || 0;
      if (a > 0) {
        const diff = b - a;
        const pct = (diff / a) * 100;
        const dir = diff >= 0 ? 'naik' : 'turun';
        return `${series[1].label} ${dir} ${fmtPct(Math.abs(pct), 1)} (${diff >= 0 ? '+' : ''}${formatVal(diff)} ${unitLabel}) dibandingkan ${series[0].label}.`;
      }
      return `${series[1].label} tercatat ${formatVal(b)} ${unitLabel}.`;
    }
    if (mode === 'stacked' && series.length > 0) {
      const topSeg = [...series]
        .map((s) => ({ ...s, val: activeItem.values[s.key] || 0 }))
        .sort((a, b) => b.val - a.val)[0];
      if (topSeg && topSeg.val > 0 && activeTotal > 0) {
        return `Penyumbang terbesar adalah ${topSeg.label} sebesar ${formatVal(topSeg.val)} ${unitLabel} (${fmtPct((topSeg.val / activeTotal) * 100, 1)} dari total ${activeItem.fullLabel || activeItem.label}).`;
      }
    }
    if (series.length === 1 && grandTotal > 0) {
      return `Menyumbang ${fmtPct(activeSharePct, 1)} dari keseluruhan ${formatVal(grandTotal)} ${unitLabel} pada tampilan ini.`;
    }
    return null;
  }, [activeItem, activeTotal, activeSharePct, grandTotal, mode, series, unitLabel]);

  if (data.length === 0 || series.length === 0) {
    return (
      <div className="bg-surface rounded-2xl border border-hairline p-8 text-center text-xs text-ink-muted">
        Belum ada data untuk ditampilkan dalam grafik 3D.
      </div>
    );
  }

  return (
    <div className="bg-surface rounded-2xl border border-hairline p-5 sm:p-6 flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          {title && (
            <h3 className="font-display text-base sm:text-lg font-bold text-ink">{title}</h3>
          )}
          <p className="text-xs text-ink-muted mt-0.5 flex items-center gap-1.5">
            <MousePointerClick className="w-3.5 h-3.5 text-accent-text shrink-0" />
            <span>{subtitle || 'Klik batang 3D untuk mengangkat & menampilkan detail informasi'}</span>
          </p>
        </div>

        {/* Series Legend */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-soft">
          {series.slice(0, 6).map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      {/* Isometric Extruded SVG 3D Stage */}
      <div className="relative w-full select-none" style={{ minHeight: Math.min(height, 260) }}>
        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="w-full h-auto max-h-[290px] overflow-visible"
          role="img"
          aria-label={title || 'Grafik kolom 3D interaktif'}
        >
          <defs>
            <linearGradient id={floorGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#E6F0EC" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#F5F7F6" stopOpacity="0.2" />
            </linearGradient>
            <filter id={shadowFilterId} x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="8" stdDeviation="5" floodColor="#14261E" floodOpacity="0.2" />
            </filter>
          </defs>

          {/* Subtle Isometric Floor Plane */}
          <polygon
            points={`${padLeft},${yBase} ${padLeft + depthX},${yBase - depthY} ${padLeft + plotW + depthX},${yBase - depthY} ${padLeft + plotW},${yBase}`}
            fill={`url(#${floorGradId})`}
          />

          {/* Horizontal Grid Lines + Y-Axis ticks */}
          {yTicks.map((t) => {
            const y = yBase - t * plotH;
            const val = maxValue * t;
            return (
              <g key={t}>
                <line
                  x1={padLeft + depthX}
                  y1={y - depthY}
                  x2={padLeft + plotW + depthX}
                  y2={y - depthY}
                  stroke={t === 0 ? 'var(--theme-border)' : 'var(--theme-divider)'}
                  strokeDasharray={t === 0 ? undefined : '4 4'}
                  strokeWidth={t === 0 ? 1.1 : 1}
                />
                <line
                  x1={padLeft}
                  y1={y}
                  x2={padLeft + depthX}
                  y2={y - depthY}
                  stroke={t === 0 ? 'var(--theme-border)' : 'var(--theme-divider)'}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--theme-ink-muted)"
                  fontSize="10.5"
                  className="font-num"
                >
                  {fmtCompact(val)}
                </text>
              </g>
            );
          })}

          {/* 3D Extruded Columns */}
          {data.map((item, idx) => {
            const groupCenterX = padLeft + idx * slotW + slotW * 0.5;
            const isSelected = selectedIdx === idx;
            const isHovered = hoveredIdx === idx;
            const isActive = isSelected || (selectedIdx === null && isHovered);
            const isDimmed = focusIdx !== null && focusIdx !== idx;
            const liftY = isSelected ? -12 : isHovered ? -7 : 0;

            const groupGap = 4;
            const usableW = Math.min(slotW * 0.64, mode === 'stacked' ? 42 : Math.max(24, series.length * 24));
            const singleBarW =
              mode === 'stacked'
                ? usableW
                : Math.max(11, (usableW - groupGap * (series.length - 1)) / Math.max(1, series.length));

            const startX =
              mode === 'stacked'
                ? groupCenterX - usableW * 0.5
                : groupCenterX - (series.length * singleBarW + (series.length - 1) * groupGap) * 0.5;

            const getAnimVal = (sKey: string) =>
              animState.vals.get(`${idx}:${sKey}`) ?? Math.max(0, item.values[sKey] || 0);
            const waveAmount = animState.wave[idx] ?? 0;
            const totalVal = series.reduce((acc, s) => acc + Math.max(0, item.values[s.key] || 0), 0);
            const animTotalVal = series.reduce((acc, s) => acc + getAnimVal(s.key), 0);
            const animPeakVal =
              mode === 'stacked'
                ? animTotalVal
                : Math.max(0, ...series.map((s) => getAnimVal(s.key)));
            const peakHeight = Math.min(plotH * 1.06, (animPeakVal / maxValue) * plotH);
            const heightPresence = Math.min(1, peakHeight / Math.max(1, plotH * 0.14));
            const waveLift = -waveAmount * 3.5;

            return (
              <g
                key={`${item.label}-${idx}`}
                role="button"
                tabIndex={0}
                aria-label={`${item.fullLabel || item.label}: ${formatVal(totalVal)} ${unitLabel}`}
                aria-pressed={isSelected}
                onClick={() => handleToggleSelect(idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleToggleSelect(idx);
                  }
                }}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer outline-none"
                style={{
                  transform: `translateY(${liftY + waveLift}px)`,
                  transition: animState.settled
                    ? 'transform 0.28s cubic-bezier(0.16, 1, 0.3, 1)'
                    : 'none',
                  filter: isActive ? `url(#${shadowFilterId})` : undefined,
                }}
              >
                {/* Invisible generous hit area for effortless clicking */}
                <rect
                  x={padLeft + idx * slotW + 2}
                  y={padTop - 16}
                  width={Math.max(12, slotW - 4)}
                  height={plotH + 46}
                  fill="transparent"
                />

                {/* Ground contact shadow under column */}
                <ellipse
                  cx={groupCenterX + depthX * 0.45}
                  cy={yBase + 3}
                  rx={usableW * (0.42 + 0.18 * heightPresence)}
                  ry={4.5}
                  fill="#000000"
                  opacity={(isActive ? 0.28 : isDimmed ? 0.06 : 0.14) * (0.3 + 0.7 * heightPresence)}
                  style={{
                    transform: `translateY(${-(liftY + waveLift)}px) scale(${isActive ? 0.94 : 1})`,
                    transformOrigin: `${groupCenterX}px ${yBase + 3}px`,
                    transition: animState.settled
                      ? 'all 0.28s cubic-bezier(0.16, 1, 0.3, 1)'
                      : 'none',
                  }}
                />

                {/* Prisms smoothly morphed in height per frame */}
                <g>
                  {mode === 'stacked'
                    ? (() => {
                        let cursorY = yBase;
                        // Determine topmost visible non-zero series index so only it gets the top bevel cap
                        const nonZeroKeys = series.filter((s) => getAnimVal(s.key) > 0.001);
                        const topKey = nonZeroKeys[nonZeroKeys.length - 1]?.key;
                        return series.map((s) => {
                          const v = getAnimVal(s.key);
                          const h = Math.min(plotH * 1.06, (v / maxValue) * plotH);
                          const segBottom = cursorY;
                          cursorY -= h;
                          return (
                            <Prism3D
                              key={s.key}
                              x={startX}
                              yBottom={segBottom}
                              width={singleBarW}
                              height={h}
                              depthX={depthX}
                              depthY={depthY}
                              color={item.highlight && series.length === 1 ? '#D97706' : s.color}
                              isTopSegment={s.key === topKey}
                              dimmed={isDimmed}
                              lifted={isActive}
                              glint={waveAmount}
                            />
                          );
                        });
                      })()
                    : series.map((s, sIdx) => {
                        const v = getAnimVal(s.key);
                        const h = Math.min(plotH * 1.06, (v / maxValue) * plotH);
                        const bx = startX + sIdx * (singleBarW + groupGap);
                        const barColor =
                          item.highlight && series.length === 1 ? '#D97706' : s.color;
                        return (
                          <Prism3D
                            key={s.key}
                            x={bx}
                            yBottom={yBase}
                            width={singleBarW}
                            height={h}
                            depthX={depthX * 0.8}
                            depthY={depthY * 0.8}
                            color={barColor}
                            isTopSegment
                            dimmed={isDimmed}
                            lifted={isActive}
                            glint={waveAmount}
                          />
                        );
                      })}
                </g>

                {/* Active value badge floating crisply above lifted column */}
                {(isActive || item.highlight) && (
                  <g pointerEvents="none">
                    <text
                      x={groupCenterX + depthX * 0.35}
                      y={Math.max(14, yBase - peakHeight - depthY - 8)}
                      textAnchor="middle"
                      fill={isSelected ? 'var(--theme-accent)' : 'var(--theme-ink)'}
                      fontSize="11"
                      fontWeight="700"
                      className="font-num"
                    >
                      {fmtCompact(animPeakVal)}
                    </text>
                  </g>
                )}

                {/* X-Axis label */}
                <text
                  x={groupCenterX}
                  y={yBase + 20}
                  textAnchor="middle"
                  fill={isActive ? 'var(--theme-accent)' : 'var(--theme-ink-soft)'}
                  fontSize="11.5"
                  fontWeight={isActive || item.highlight ? '700' : '600'}
                  style={{
                    transform: `translateY(${-(liftY + waveLift)}px)`,
                    transition: 'fill 0.2s ease',
                  }}
                >
                  {item.label}
                </text>
                {isSelected && (
                  <circle
                    cx={groupCenterX}
                    cy={yBase + 30}
                    r={2.5}
                    fill="var(--theme-accent)"
                    style={{ transform: `translateY(${-(liftY + waveLift)}px)` }}
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Live Click-to-Inspect Info Panel (useful executive breakdown!) */}
      <div className="mt-3 pt-4 border-t border-divider">
        {activeItem ? (
          <div className="rounded-xl bg-accent-soft border border-accent-border p-3.5 transition-all duration-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-accent shrink-0" />
                <span className="font-display text-sm font-bold text-ink truncate">
                  {activeItem.fullLabel || activeItem.label}
                </span>
                {selectedIdx !== null && (
                  <span className="text-[10px] font-semibold text-accent-text bg-surface px-2 py-0.5 rounded-md border border-accent-border">
                    Dikunci
                  </span>
                )}
              </div>
              {selectedIdx !== null && (
                <button
                  type="button"
                  onClick={() => handleToggleSelect(selectedIdx)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-soft hover:text-ink cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Tampilkan Ringkasan
                </button>
              )}
            </div>

            {/* Series breakdown numbers */}
            <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-2">
              {series.map((s) => {
                const v = activeItem.values[s.key] || 0;
                const share = mode === 'stacked' && activeTotal > 0 ? (v / activeTotal) * 100 : null;
                return (
                  <div key={s.key} className="min-w-[88px]">
                    <p className="text-[10.5px] font-medium flex items-center gap-1.5" style={{ color: shadeHex(s.color, 0.78) }}>
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                      {s.label}
                    </p>
                    <p className="font-num text-sm sm:text-base font-bold text-ink">
                      {formatVal(v)}
                      {unitLabel ? (
                        <span className="ml-1 text-[11px] font-medium text-ink-muted">{unitLabel}</span>
                      ) : null}
                      {share !== null && (
                        <span className="ml-1.5 text-[11px] font-semibold text-ink-soft">
                          ({fmtPct(share, 1)})
                        </span>
                      )}
                    </p>
                  </div>
                );
              })}

              {mode === 'stacked' && (
                <div className="min-w-[92px]">
                  <p className="text-[10.5px] font-medium text-ink-muted">Total</p>
                  <p className="font-num text-sm sm:text-base font-bold text-accent-text">
                    {formatVal(activeTotal)}
                    {unitLabel ? (
                      <span className="ml-1 text-[11px] font-medium text-ink-muted">{unitLabel}</span>
                    ) : null}
                  </p>
                </div>
              )}

              {activeItem.meta &&
                activeItem.meta.map((m) => (
                  <div key={m.label} className="min-w-[80px]">
                    <p className="text-[10.5px] font-medium text-ink-muted">{m.label}</p>
                    <p
                      className={`font-num text-sm font-bold ${
                        m.tone === 'teal'
                          ? 'text-accent-text'
                          : m.tone === 'amber'
                          ? 'text-[#D97706]'
                          : m.tone === 'rose'
                          ? 'text-[#DC2626]'
                          : 'text-ink'
                      }`}
                    >
                      {m.value}
                    </p>
                  </div>
                ))}
            </div>

            {/* Plain-language actionable insight */}
            {derivedInsight && (
              <p className="mt-2.5 pt-2 border-t border-[#D2EAE5] text-xs text-ink-soft leading-relaxed">
                {derivedInsight}
              </p>
            )}
          </div>
        ) : (
          /* Default idle clickable quick-select summary strip (mirrors Status Cakupan Outlet 3D style) */
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-ink-soft">
                Total gabungan grafik:{' '}
                <strong className="font-num text-ink">
                  {formatVal(grandTotal)} {unitLabel}
                </strong>
              </span>
              <span className="text-[11px] text-accent-text font-medium">
                Klik batang atau label di bawah untuk bedah detail
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {data.map((d, idx) => {
                const v =
                  mode === 'stacked'
                    ? series.reduce((a, s) => a + Math.max(0, d.values[s.key] || 0), 0)
                    : Math.max(...series.map((s) => Math.max(0, d.values[s.key] || 0)));
                return (
                  <button
                    key={`chip-${d.label}-${idx}`}
                    type="button"
                    onClick={() => handleToggleSelect(idx)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-canvas hover:bg-accent-soft border border-transparent hover:border-[#99D6CB] text-[11px] font-semibold text-ink transition-colors cursor-pointer"
                  >
                    <span>{d.label}</span>
                    <span className="font-num text-accent-text">{fmtCompact(v)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
