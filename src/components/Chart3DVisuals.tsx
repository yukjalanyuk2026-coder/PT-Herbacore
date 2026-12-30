import { useEffect, useId, useMemo, useRef, useState } from 'react';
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
  duration = 720,
  formatter = (v) => fmtInt(Math.round(v)),
  className = '',
}: AnimatedNumberProps) {
  const [display, setDisplay] = useState(value);
  const currentRef = useRef(value);
  const hasMountedRef = useRef(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !Number.isFinite(value)) {
      currentRef.current = value;
      setDisplay(value);
      return;
    }

    const from = !hasMountedRef.current ? 0 : currentRef.current;
    hasMountedRef.current = true;
    const to = value;

    if (from === to) {
      currentRef.current = to;
      setDisplay(to);
      return;
    }

    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // Smooth easeOutQuart curve — responsive start, soft landing
      const eased = 1 - Math.pow(1 - t, 4);
      const next = from + (to - from) * eased;
      currentRef.current = next;
      setDisplay(next);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        currentRef.current = to;
        setDisplay(to);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return <span className={`tabular-nums ${className}`}>{formatter(display)}</span>;
}

/* -------------------------------------------------------------------------- */
/* 3D Extruded SVG Donut / Ring Chart (tilted cylinder depth + slice lift)    */
/* -------------------------------------------------------------------------- */
export interface Donut3DSlice {
  name: string;
  value: number;
  color: string;
  subLabel?: string;
  insight?: string;
}

interface Donut3DChartProps {
  data: Donut3DSlice[];
  centerValue: string;
  centerLabel: string;
  depth?: number;
  tiltRatio?: number; // y-squash factor (0.58 gives classic 3D isometric ring)
  height?: number;
  unitLabel?: string;
  enableClickInfo?: boolean;
  onSliceSelect?: (slice: Donut3DSlice | null) => void;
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
  enableClickInfo = false,
  onSliceSelect,
}: Donut3DChartProps) {
  const uid = useId().replace(/:/g, '');
  const shadowGradId = `donut3d-shadow-${uid}`;

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const total = useMemo(() => data.reduce((sum, d) => sum + Math.max(0, d.value), 0), [data]);

  // Keep selected slice valid if data changes across PDU filters
  useEffect(() => {
    if (selectedIdx !== null && selectedIdx >= data.length) {
      setSelectedIdx(null);
    }
  }, [data.length, selectedIdx]);

  const dataSignature = useMemo(
    () => data.map((d) => `${d.name}:${Math.max(0, d.value).toFixed(3)}:${d.color}`).join('|'),
    [data]
  );

  const currentValuesRef = useRef<Map<string, { value: number; color: string }>>(new Map());
  const hasMountedRef = useRef(false);

  const [animFrame, setAnimFrame] = useState<{
    items: (Donut3DSlice & { origIdx: number })[];
    spinOffset: number;
    liftOffset: number;
    scale: number;
    shadowScale: number;
    opacity: number;
    progress: number;
  }>(() => ({
    items: data.map((d, i) => ({ ...d, origIdx: i })),
    spinOffset: 0,
    liftOffset: 0,
    scale: 1,
    shadowScale: 1,
    opacity: 1,
    progress: 1,
  }));

  // Animate center numeric value cleanly when centerValue is a percentage or integer
  const parsedCenter = useMemo(() => {
    const clean = centerValue.trim();
    const isPct = clean.endsWith('%');
    const numericStr = clean.replace(/%/g, '').replace(/\./g, '').replace(',', '.');
    const num = Number(numericStr);
    if (!Number.isFinite(num) || clean === '—' || clean === '') return null;
    const decMatch = clean.match(/,(\d+)/);
    const decimals = decMatch ? decMatch[1].length : 0;
    return { num, isPct, decimals };
  }, [centerValue]);

  const currentCenterNumRef = useRef<number>(parsedCenter?.num ?? 0);
  const [animCenterDisplay, setAnimCenterDisplay] = useState<string>(centerValue);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const targetMap = new Map<string, { value: number; color: string; slice: Donut3DSlice; origIdx: number }>();
    data.forEach((d, idx) => {
      targetMap.set(d.name, { value: Math.max(0, d.value), color: d.color, slice: d, origIdx: idx });
    });

    if (prefersReduced || total <= 0) {
      currentValuesRef.current = new Map(
        Array.from(targetMap.entries()).map(([k, v]) => [k, { value: v.value, color: v.color }])
      );
      setAnimFrame({
        items: data.map((d, i) => ({ ...d, origIdx: i })),
        spinOffset: 0,
        liftOffset: 0,
        scale: 1,
        shadowScale: 1,
        opacity: 1,
        progress: 1,
      });
      if (parsedCenter) {
        currentCenterNumRef.current = parsedCenter.num;
        setAnimCenterDisplay(centerValue);
      } else {
        setAnimCenterDisplay(centerValue);
      }
      hasMountedRef.current = true;
      return;
    }

    const isInitial = !hasMountedRef.current;
    const mergedKeys = new Set<string>([
      ...Array.from(currentValuesRef.current.keys()),
      ...Array.from(targetMap.keys()),
    ]);

    const transitions = Array.from(mergedKeys).map((name) => {
      const target = targetMap.get(name);
      const prev = currentValuesRef.current.get(name);
      const fromVal = isInitial ? 0 : prev?.value ?? 0;
      const toVal = target?.value ?? 0;
      const baseSlice: Donut3DSlice = target?.slice ?? {
        name,
        value: 0,
        color: prev?.color ?? '#CBD5E1',
      };
      return {
        name,
        baseSlice,
        color: target?.color ?? prev?.color ?? '#CBD5E1',
        origIdx: target?.origIdx ?? -1,
        fromVal,
        toVal,
      };
    });

    const fromCenterNum = isInitial ? 0 : currentCenterNumRef.current;
    const toCenterNum = parsedCenter?.num ?? 0;

    hasMountedRef.current = true;
    const duration = isInitial ? 820 : 720;
    const spinStart = isInitial ? -0.45 : -0.11;
    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // Smooth easeOutQuart for ring angles
      const eased = 1 - Math.pow(1 - t, 4);
      // Delicate breath curve (0 -> peak -> 0) on filter change so 3D ring feels alive
      const breath = isInitial ? 0 : Math.sin(t * Math.PI) * (1 - t * 0.35);

      const nextMap = new Map<string, { value: number; color: string }>();
      const nextItems: (Donut3DSlice & { origIdx: number })[] = [];

      for (const tr of transitions) {
        const val = Math.max(0, tr.fromVal + (tr.toVal - tr.fromVal) * eased);
        if (val > 0.001 || tr.toVal > 0) {
          nextMap.set(tr.name, { value: val, color: tr.color });
          nextItems.push({
            ...tr.baseSlice,
            value: isInitial ? Math.max(0.01, tr.toVal * eased) : val,
            color: tr.color,
            origIdx: tr.origIdx,
          });
        }
      }

      // Preserve target order for deterministic painter ordering
      nextItems.sort((a, b) => {
        if (a.origIdx >= 0 && b.origIdx >= 0) return a.origIdx - b.origIdx;
        if (a.origIdx >= 0) return -1;
        if (b.origIdx >= 0) return 1;
        return 0;
      });

      currentValuesRef.current = nextMap;

      if (parsedCenter) {
        const nextNum = fromCenterNum + (toCenterNum - fromCenterNum) * eased;
        currentCenterNumRef.current = nextNum;
        setAnimCenterDisplay(
          parsedCenter.isPct
            ? fmtPct(nextNum, parsedCenter.decimals)
            : fmtInt(Math.round(nextNum))
        );
      } else {
        setAnimCenterDisplay(centerValue);
      }

      setAnimFrame({
        items: nextItems,
        spinOffset: spinStart * (1 - eased),
        liftOffset: isInitial ? 14 * (1 - eased) : -4.5 * breath,
        scale: isInitial ? 0.91 + 0.09 * eased : 1 + 0.025 * breath,
        shadowScale: isInitial ? 0.88 + 0.12 * eased : 1 - 0.03 * breath,
        opacity: isInitial ? Math.min(1, t * 2.2) : 1,
        progress: t,
      });

      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        currentValuesRef.current = new Map(
          Array.from(targetMap.entries()).map(([k, v]) => [k, { value: v.value, color: v.color }])
        );
        setAnimFrame({
          items: data.map((d, i) => ({ ...d, origIdx: i })),
          spinOffset: 0,
          liftOffset: 0,
          scale: 1,
          shadowScale: 1,
          opacity: 1,
          progress: 1,
        });
        if (parsedCenter) {
          currentCenterNumRef.current = parsedCenter.num;
        }
        setAnimCenterDisplay(centerValue);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dataSignature, total, centerValue]);

  const cx = 150;
  const cy = 88;
  const rxOuter = 112;
  const ryOuter = rxOuter * tiltRatio;
  const rxInner = 64;
  const ryInner = rxInner * tiltRatio;

  const animTotal = useMemo(
    () => animFrame.items.reduce((sum, d) => sum + Math.max(0, d.value), 0),
    [animFrame.items]
  );

  const slices = useMemo(() => {
    if (animTotal <= 0) return [];
    let cursor = -Math.PI * 0.5 + animFrame.spinOffset;
    const gap = animFrame.items.length > 1 ? 0.032 : 0;
    return animFrame.items.map((item, idx) => {
      const share = Math.max(0, item.value) / animTotal;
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
  }, [animFrame.items, animFrame.spinOffset, animTotal]);

  const focusOrigIdx = enableClickInfo && selectedIdx !== null ? selectedIdx : hoveredIdx;
  const activeSlice =
    focusOrigIdx !== null ? slices.find((s) => s.origIdx === focusOrigIdx) ?? null : null;

  const handleSliceClick = (origIdx: number) => {
    if (!enableClickInfo || origIdx < 0) return;
    const next = selectedIdx === origIdx ? null : origIdx;
    setSelectedIdx(next);
    if (onSliceSelect) onSliceSelect(next !== null ? data[next] : null);
  };

  // Front-half outer wall segments (0..PI) sorted by sin(mid) so painter's order is crisp
  const frontOuterWalls = useMemo(() => {
    const parts: {
      origIdx: number;
      idx: number;
      path: string;
      fill: string;
      order: number;
    }[] = [];
    for (const s of slices) {
      const samples = 24;
      const step = (s.end - s.start) / samples;
      for (let i = 0; i < samples; i++) {
        const a0 = s.start + i * step;
        const a1 = a0 + step;
        const m = (a0 + a1) * 0.5;
        if (Math.sin(m) > -0.02) {
          parts.push({
            origIdx: s.origIdx,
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
      origIdx: number;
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
            origIdx: s.origIdx,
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
          <radialGradient id={shadowGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#14261E" stopOpacity="0.22" />
            <stop offset="68%" stopColor="#14261E" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#14261E" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Ground contact shadow */}
        <ellipse
          cx={cx}
          cy={cy + depth + 10}
          rx={(rxOuter + 12) * animFrame.shadowScale}
          ry={(ryOuter + 10) * animFrame.shadowScale}
          fill={`url(#${shadowGradId})`}
        />

        {/* 3D Animated ring group */}
        <g
          style={{
            transform: `translateY(${animFrame.liftOffset}px) scale(${animFrame.scale})`,
            opacity: animFrame.opacity,
            transformOrigin: `${cx}px ${cy}px`,
          }}
        >
          {/* Back inner cylinder walls */}
          {backInnerWalls.map((w, i) => {
            const isActive = focusOrigIdx !== null && focusOrigIdx === w.origIdx;
            const s = slices[w.idx];
            return (
              <path
                key={`bi-${i}`}
                d={w.path}
                fill={w.fill}
                style={{
                  transform: isActive && s ? `translate(${s.dx}px, ${s.dy - 7}px)` : 'translate(0, 0)',
                  transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              />
            );
          })}

          {/* Front outer cylinder walls */}
          {frontOuterWalls.map((w, i) => {
            const isActive = focusOrigIdx !== null && focusOrigIdx === w.origIdx;
            const s = slices[w.idx];
            return (
              <path
                key={`fo-${i}`}
                d={w.path}
                fill={w.fill}
                style={{
                  transform: isActive && s ? `translate(${s.dx}px, ${s.dy - 7}px)` : 'translate(0, 0)',
                  transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              />
            );
          })}

          {/* Top bevelled faces */}
          {slices.map((s) => {
            const isActive = focusOrigIdx !== null && focusOrigIdx === s.origIdx;
            const isDimmed = focusOrigIdx !== null && !isActive;
            const topPath = buildArcPath(cx, cy, rxOuter, ryOuter, rxInner, ryInner, s.start, s.end);
            return (
              <g
                key={s.name}
                className={`donut-3d-slice ${enableClickInfo ? 'cursor-pointer' : ''}`}
                onMouseEnter={() => {
                  if (s.origIdx >= 0) setHoveredIdx(s.origIdx);
                }}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => handleSliceClick(s.origIdx)}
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
        <g
          pointerEvents="none"
          textAnchor="middle"
          style={{
            transform: `translateY(${animFrame.liftOffset * 0.4}px)`,
          }}
        >
          <text
            x={cx}
            y={cy - 1}
            fill="var(--theme-ink)"
            fontSize="24"
            fontWeight="700"
            className="font-num"
          >
            {activeSlice ? fmtPct(activeSlice.share * 100, 1) : animCenterDisplay}
          </text>
          <text x={cx} y={cy + 16} fill="var(--theme-ink-soft)" fontSize="11" fontWeight="600">
            {activeSlice ? activeSlice.name : centerLabel}
          </text>
        </g>
      </svg>

      {/* Interactive hover readout bar */}
      {activeSlice && activeSlice.origIdx >= 0 && data[activeSlice.origIdx] && (
        <div className="pointer-events-none absolute top-0 right-0 px-2.5 py-1.5 rounded-lg bg-hero text-white text-[11px] shadow-md">
          <div className="flex items-center gap-1.5 font-semibold">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: activeSlice.color }}
            />
            <span>{activeSlice.name}</span>
          </div>
          <p className="font-num text-emerald-200 mt-0.5">
            {fmtInt(data[activeSlice.origIdx].value)}
            {unitLabel ? ` ${unitLabel}` : ''} · {fmtPct(activeSlice.share * 100, 1)}
          </p>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3D Perspective Funnel Stage (tapered isometric slabs + click-to-inspect)   */
/* -------------------------------------------------------------------------- */
export interface Funnel3DStep {
  label: string;
  value: number;
  pct: number;
  color: string;
  sideColor?: string;
  insight?: string;
}

interface Funnel3DStageProps {
  steps: Funnel3DStep[];
  unitText?: string;
}

export function Funnel3DStage({ steps, unitText = 'outlet' }: Funnel3DStageProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const focusIdx = selectedIdx !== null ? selectedIdx : hoveredIdx;
  const activeStep = focusIdx !== null ? steps[focusIdx] : null;
  const prevStep = focusIdx !== null && focusIdx > 0 ? steps[focusIdx - 1] : null;
  const stageConversion =
    activeStep && prevStep && prevStep.value > 0
      ? (activeStep.value / prevStep.value) * 100
      : null;
  const gapCount =
    activeStep && prevStep ? Math.max(0, prevStep.value - activeStep.value) : 0;

  return (
    <div className="relative py-2 space-y-4">
      <div className="flex flex-col items-center gap-2.5">
        {steps.map((step, idx) => {
          const widthPct = Math.max(36, Math.min(100, step.pct));
          const topRatio = Math.max(widthPct, 42);
          const nextStep = steps[idx + 1];
          const bottomRatio = nextStep ? Math.max(30, Math.min(topRatio - 2, nextStep.pct)) : Math.max(26, topRatio - 12);
          const isSelected = selectedIdx === idx;
          const isHovered = hoveredIdx === idx;
          const isActive = isSelected || (selectedIdx === null && isHovered);
          const isDimmed = focusIdx !== null && focusIdx !== idx;
          const isLight = step.color === '#CBD5E1';
          const depthColor = step.sideColor || shadeHex(step.color, 0.72);

          // Inset percentages for trapezoid clip-path relative to own box width
          const bottomInsetPct = Math.max(0, Math.min(18, ((topRatio - bottomRatio) / topRatio) * 45));

          return (
            <button
              key={step.label}
              type="button"
              onClick={() => setSelectedIdx(isSelected ? null : idx)}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              aria-pressed={isSelected}
              className="report-slab-enter w-full grid grid-cols-12 items-center gap-3 sm:gap-4 text-left cursor-pointer rounded-xl px-2 py-1 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-accent/30"
              style={{
                ['--reveal-delay' as string]: `${idx * 90}ms`,
                opacity: isDimmed ? 0.48 : 1,
                backgroundColor: isSelected ? '#F4F9F7' : 'transparent',
              }}
            >
              <div className="col-span-4 sm:col-span-3 text-right sm:text-left">
                <p className={`text-xs sm:text-sm font-bold ${isActive ? 'text-accent-text' : 'text-ink'}`}>
                  {step.label}
                </p>
                <p className="text-[11px] text-ink-muted font-num">
                  {fmtPct(step.pct, 1)} dari populasi
                </p>
              </div>

              <div className="col-span-6 sm:col-span-7 flex justify-center">
                <div
                  className="funnel-3d-tier relative flex flex-col items-center transition-transform duration-200"
                  style={{
                    width: `${topRatio}%`,
                    transform: isSelected
                      ? 'translateY(-4px) scale(1.03)'
                      : isHovered
                      ? 'translateY(-2px) scale(1.015)'
                      : 'translateY(0) scale(1)',
                    filter: isActive
                      ? 'drop-shadow(0 12px 18px rgba(20,38,30,0.24))'
                      : 'drop-shadow(0 6px 10px rgba(20,38,30,0.12))',
                  }}
                >
                  {/* Top bevel face */}
                  <div
                    className="w-full h-11 sm:h-12 flex items-center justify-center relative"
                    style={{
                      background: `linear-gradient(180deg, ${shadeHex(step.color, isActive ? 1.18 : 1.12)} 0%, ${step.color} 100%)`,
                      clipPath: `polygon(0% 0%, 100% 0%, ${(100 - bottomInsetPct).toFixed(1)}% 100%, ${bottomInsetPct.toFixed(1)}% 100%)`,
                      borderRadius: '6px',
                    }}
                  >
                    <span
                      className={`font-num text-xs sm:text-sm font-bold tracking-tight ${
                        isLight ? 'text-ink' : 'text-white'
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
                <p className={`font-num text-sm sm:text-base font-bold ${isActive ? 'text-accent-text' : 'text-ink'}`}>
                  {fmtInt(step.value)}
                </p>
                <p className="text-[10px] text-ink-muted">{unitText}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive click info strip */}
      <div className="pt-3 border-t border-divider">
        {activeStep ? (
          <div className="rounded-xl bg-accent-soft border border-accent-border px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: activeStep.color }}
                />
                <span className="font-display text-sm font-bold text-ink">
                  {activeStep.label}
                </span>
                <span className="font-num text-xs font-bold text-accent-text">
                  {fmtInt(activeStep.value)} {unitText}
                </span>
                {stageConversion !== null && prevStep && (
                  <span className="text-[11px] font-medium text-ink-soft">
                    · Konversi {fmtPct(stageConversion, 1)} dari {prevStep.label}
                  </span>
                )}
                {gapCount > 0 && (
                  <span className="text-[11px] font-semibold text-[#D97706]">
                    · Selisih {fmtInt(gapCount)} {unitText}
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-soft">
                {activeStep.insight ||
                  (prevStep
                    ? `Dari ${fmtInt(prevStep.value)} ${unitText} di tahap ${prevStep.label}, sebanyak ${fmtInt(activeStep.value)} berhasil melaju ke tahap ini.`
                    : `Merupakan populasi acuan awal (${fmtInt(activeStep.value)} ${unitText}) untuk menghitung penetrasi distribusi.`)}
              </p>
            </div>
            {selectedIdx !== null && (
              <button
                type="button"
                onClick={() => setSelectedIdx(null)}
                className="text-[11px] font-semibold text-ink-soft hover:text-ink cursor-pointer whitespace-nowrap"
              >
                Tutup detail
              </button>
            )}
          </div>
        ) : (
          <p className="text-xs text-accent-text font-medium text-center">
            Klik salah satu lapisan funnel 3D di atas untuk melihat angka konversi dan peluang peningkatan
          </p>
        )}
      </div>
    </div>
  );
}
