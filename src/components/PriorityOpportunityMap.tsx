import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Compass,
  Layers,
  MapPin,
  Maximize2,
  Upload,
  X,
} from 'lucide-react';
import { NavTab, PduId } from '../types/data';
import {
  INDONESIA_PROVINCES,
  IslandRegion,
  MAP_VIEWBOX_H,
  MAP_VIEWBOX_W,
  REGION_LABELS,
} from '../data/indonesiaMapData';
import { LAT_MAX, LAT_SCALE, resolveCityMapPoint } from '../data/indonesiaCityCoords';
import {
  normalizeProvName,
  ProvincePriorityItem,
  RegionalPriorityReport,
  UnfilledCityEntry,
  UnfilledTerritoryReport,
} from '../lib/regionalPriority';
import { fmtInt } from '../lib/format';

interface PriorityOpportunityMapProps {
  report: RegionalPriorityReport;
  unfilledReport: UnfilledTerritoryReport;
  onSelectPduAndNavigate: (pdu: PduId | 'all', tab: NavTab) => void;
  onOpenUpload: (pduId?: PduId) => void;
  onFocusProvince?: (provinceName: string, region: IslandRegion) => void;
}

type MapLayerMode = 'strategic' | 'cities' | 'whitespace';
type ZoomRegion = IslandRegion | 'all';

const ZOOM_VIEWBOX: Record<ZoomRegion, { x: number; y: number; w: number; h: number }> = {
  all: { x: -16, y: -12, w: MAP_VIEWBOX_W + 32, h: MAP_VIEWBOX_H + 30 },
  sumatera: { x: 24, y: 12, w: 256, h: 256 },
  jawa: { x: 222, y: 220, w: 218, h: 112 },
  kalimantan: { x: 292, y: 20, w: 246, h: 216 },
  sulawesi: { x: 468, y: 68, w: 218, h: 210 },
  balinusra: { x: 416, y: 256, w: 256, h: 112 },
  malukupapua: { x: 642, y: 58, w: 356, h: 274 },
};

const EQUATOR_Y = LAT_MAX * LAT_SCALE; // ~138.15 in 1000x370 space

// Clean callout offsets so high-market empty provinces never overlap
const PRIORITY_CALLOUTS: {
  normName: string;
  label: string;
  dx: number;
  dy: number;
  anchor: 'start' | 'middle' | 'end';
}[] = [
  { normName: 'sumatera utara', label: 'Sumatera Utara', dx: -4, dy: -26, anchor: 'middle' },
  { normName: 'riau', label: 'Riau', dx: 36, dy: -26, anchor: 'start' },
  { normName: 'sumatera selatan', label: 'Sumsel', dx: -32, dy: 28, anchor: 'end' },
  { normName: 'dki jakarta', label: 'DKI Jakarta', dx: -24, dy: -34, anchor: 'end' },
  { normName: 'jawa barat', label: 'Jawa Barat', dx: -12, dy: 42, anchor: 'end' },
  { normName: 'banten', label: 'Banten', dx: -52, dy: 12, anchor: 'end' },
  { normName: 'kalimantan timur', label: 'Kaltim', dx: 44, dy: -34, anchor: 'start' },
  { normName: 'kalimantan selatan', label: 'Kalsel', dx: 2, dy: 34, anchor: 'middle' },
  { normName: 'sulawesi utara', label: 'Sulut', dx: 34, dy: -24, anchor: 'start' },
  { normName: 'papua', label: 'Papua', dx: -16, dy: -40, anchor: 'middle' },
];

// Strategic expansion corridors from active distributor hubs to major empty markets
const EXPANSION_CORRIDORS: {
  fromProv: string;
  toProv: string;
  label: string;
  curveY: number;
}[] = [
  { fromProv: 'jawa timur', toProv: 'jawa barat', label: 'Ekspansi Barat Jawa', curveY: -36 },
  { fromProv: 'jawa barat', toProv: 'sumatera selatan', label: 'Lintas Selat Sunda', curveY: -22 },
  { fromProv: 'jawa timur', toProv: 'kalimantan selatan', label: 'Koridor Kalimantan', curveY: -24 },
  { fromProv: 'kalimantan selatan', toProv: 'kalimantan timur', label: 'Hub IKN / Kaltim', curveY: -18 },
  { fromProv: 'sulawesi selatan', toProv: 'sulawesi utara', label: 'Utara Sulawesi', curveY: -18 },
  { fromProv: 'maluku', toProv: 'papua', label: 'Koridor Timur', curveY: -28 },
];

interface SelectionState {
  kind: 'province' | 'city';
  province?: ProvincePriorityItem;
  city?: UnfilledCityEntry;
}

export default function PriorityOpportunityMap({
  report,
  unfilledReport,
  onSelectPduAndNavigate,
  onOpenUpload,
  onFocusProvince,
}: PriorityOpportunityMapProps) {
  const [layerMode, setLayerMode] = useState<MapLayerMode>('strategic');
  const [zoomRegion, setZoomRegion] = useState<ZoomRegion>('all');
  const [hoveredProvId, setHoveredProvId] = useState<string | null>(null);
  const [hoveredCityId, setHoveredCityId] = useState<string | null>(null);
  const [selection, setSelection] = useState<SelectionState | null>(null);

  const provByNorm = useMemo(() => {
    const m = new Map<string, ProvincePriorityItem>();
    for (const p of report.provinces) {
      m.set(normalizeProvName(p.name), p);
    }
    return m;
  }, [report.provinces]);

  const shapeByNorm = useMemo(() => {
    const m = new Map<string, (typeof INDONESIA_PROVINCES)[number]>();
    for (const s of INDONESIA_PROVINCES) {
      m.set(normalizeProvName(s.name), s);
    }
    return m;
  }, []);

  const unfilledCountByProv = useMemo(() => {
    const m = new Map<string, { total: number; noDist: number; zeroTx: number; noUpload: number; list: UnfilledCityEntry[] }>();
    for (const e of unfilledReport.unfilledEntries) {
      const key = normalizeProvName(e.province);
      const cur = m.get(key) ?? { total: 0, noDist: 0, zeroTx: 0, noUpload: 0, list: [] };
      cur.total += 1;
      if (e.status === 'no-distributor') cur.noDist += 1;
      else if (e.status === 'assigned-zero-tx') cur.zeroTx += 1;
      else if (e.status === 'assigned-no-upload') cur.noUpload += 1;
      cur.list.push(e);
      m.set(key, cur);
    }
    return m;
  }, [unfilledReport.unfilledEntries]);

  // Pre-project every reference city dot onto the exact 1000x370 map coordinates
  const projectedCities = useMemo(() => {
    return unfilledReport.entries
      .map((entry, idx) => {
        const pShape = shapeByNorm.get(normalizeProvName(entry.province));
        if (!pShape) return null;
        const pt = resolveCityMapPoint(entry.city, pShape.cx, pShape.cy, idx);
        return { entry, x: pt.x, y: pt.y };
      })
      .filter((x): x is { entry: UnfilledCityEntry; x: number; y: number } => Boolean(x));
  }, [unfilledReport.entries, shapeByNorm]);

  const vb = ZOOM_VIEWBOX[zoomRegion];
  const isZoomed = zoomRegion !== 'all';

  const getFillAndStroke = (prov: ProvincePriorityItem | undefined, isHovered: boolean, isSelected: boolean) => {
    if (!prov) {
      return { fill: '#1B2D26', stroke: '#2F473E', opacity: 1 };
    }
    if (layerMode === 'whitespace' && prov.status === 'covered') {
      return {
        fill: '#13241D',
        stroke: isHovered ? '#476A5C' : '#1E342B',
        opacity: 0.72,
      };
    }
    if (prov.status === 'needs-distributor') {
      const isHigh = prov.priorityTier === 'Tinggi';
      return {
        fill: isSelected || isHovered ? '#EF4444' : isHigh ? '#DC2626' : '#991B1B',
        stroke: isSelected ? '#FFFFFF' : isHovered ? '#FCA5A5' : isHigh ? '#FCA5A5' : '#450A0A',
        opacity: layerMode === 'cities' ? 0.55 : 0.96,
      };
    }
    if (prov.status === 'assigned-empty' || prov.status === 'assigned-no-data') {
      return {
        fill: isSelected || isHovered ? '#F59E0B' : '#D97706',
        stroke: isSelected ? '#FFFFFF' : isHovered ? '#FDE68A' : '#78350F',
        opacity: layerMode === 'cities' ? 0.58 : 0.95,
      };
    }
    return {
      fill: isSelected || isHovered ? '#10B981' : '#0F766E',
      stroke: isSelected ? '#FFFFFF' : isHovered ? '#6EE7B7' : '#064E3B',
      opacity: layerMode === 'cities' ? 0.48 : 0.92,
    };
  };

  const activeHoverProv = hoveredProvId
    ? INDONESIA_PROVINCES.find((p) => p.id === hoveredProvId)
    : null;
  const activeHoverProvItem = activeHoverProv
    ? provByNorm.get(normalizeProvName(activeHoverProv.name))
    : undefined;
  const activeHoverCity = hoveredCityId
    ? projectedCities.find((c) => c.entry.id === hoveredCityId)?.entry ?? null
    : null;

  // Compute callouts to display (only show empty/assigned-empty ones in strategic/whitespace overview)
  const visibleCallouts = useMemo(() => {
    if (isZoomed || layerMode === 'cities') return [];
    return PRIORITY_CALLOUTS.map((co) => {
      const shape = shapeByNorm.get(co.normName);
      const prov = provByNorm.get(co.normName);
      if (!shape || !prov) return null;
      if (prov.status === 'covered') return null;
      return {
        ...co,
        x: shape.cx,
        y: shape.cy,
        tx: shape.cx + co.dx,
        ty: shape.cy + co.dy,
        prov,
      };
    }).filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [isZoomed, layerMode, shapeByNorm, provByNorm]);

  const visibleCorridors = useMemo(() => {
    if (layerMode !== 'strategic' || isZoomed) return [];
    return EXPANSION_CORRIDORS.map((c) => {
      const fromShape = shapeByNorm.get(c.fromProv);
      const toShape = shapeByNorm.get(c.toProv);
      const toProv = provByNorm.get(c.toProv);
      if (!fromShape || !toShape || !toProv || toProv.status === 'covered') return null;
      const mx = (fromShape.cx + toShape.cx) / 2;
      const my = (fromShape.cy + toShape.cy) / 2 + c.curveY;
      return {
        ...c,
        d: `M ${fromShape.cx} ${fromShape.cy} Q ${mx} ${my} ${toShape.cx} ${toShape.cy}`,
        toX: toShape.cx,
        toY: toShape.cy,
      };
    }).filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [layerMode, isZoomed, shapeByNorm, provByNorm]);

  return (
    <section
      aria-label="Peta strategis ekspansi dan kekosongan distributor Indonesia"
      className="report-reveal rounded-2xl overflow-hidden border border-[#1E3B31] bg-[#081511] text-white shadow-xl"
    >
      {/* Top Bar */}
      <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-white/10 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
            <Compass className="w-3.5 h-3.5" />
            <span>Peta Gabungan 5 Distributor · 38 Provinsi</span>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-white">
            Peta Wilayah Kosong &amp; Arah Ekspansi Indonesia
          </h2>
          <p className="text-xs text-emerald-100/70">
            Menampilkan <strong className="text-red-300">{report.needsDistributorCount} provinsi belum ada distributor</strong>,{' '}
            <strong className="text-amber-300">{report.assignedEmptyProvinces.length} provinsi belum aktif jualan</strong>, dan{' '}
            <strong className="text-emerald-300">{fmtInt(unfilledReport.unfilledCityCount)} kota belum terisi</strong>.
          </p>
        </div>

        {/* Layer Switcher */}
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-black/35 border border-white/10">
          <span className="px-2 text-[10px] font-semibold text-emerald-100/50 hidden sm:inline-flex items-center gap-1">
            <Layers className="w-3 h-3" /> Tampilan
          </span>
          {[
            { id: 'strategic', label: 'Status & Arah' },
            { id: 'cities', label: 'Titik Kota Kosong' },
            { id: 'whitespace', label: 'Hanya Area Kosong' },
          ].map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setLayerMode(mode.id as MapLayerMode)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                layerMode === mode.id
                  ? 'bg-emerald-500 text-[#052319] shadow-sm'
                  : 'text-emerald-100/75 hover:text-white'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Map Stage + Docked Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div
          className={`relative bg-[radial-gradient(ellipse_at_50%_40%,#102B22_0%,#081511_65%,#050E0B_100%)] ${
            selection ? 'lg:col-span-8 xl:col-span-9' : 'lg:col-span-12'
          }`}
        >
          {/* Floating Hover Tooltip (top-left) */}
          {(activeHoverCity || activeHoverProvItem) && !selection && (
            <div className="pointer-events-none absolute top-4 left-4 z-10 max-w-xs rounded-xl bg-[#071510]/92 backdrop-blur-md border border-white/15 px-3.5 py-2.5 shadow-lg">
              {activeHoverCity ? (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    {activeHoverCity.provinceShort} · {activeHoverCity.regionLabel}
                  </p>
                  <p className="text-sm font-bold text-white mt-0.5">{activeHoverCity.city}</p>
                  <p className="text-[11px] text-emerald-50/80 mt-0.5">{activeHoverCity.reason}</p>
                </>
              ) : activeHoverProvItem ? (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    {activeHoverProvItem.regionLabel}
                  </p>
                  <p className="text-sm font-bold text-white mt-0.5">{activeHoverProvItem.name}</p>
                  <p
                    className={`text-[11px] font-semibold mt-0.5 ${
                      activeHoverProvItem.status === 'needs-distributor'
                        ? 'text-red-300'
                        : activeHoverProvItem.status === 'covered'
                        ? 'text-emerald-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {activeHoverProvItem.status === 'needs-distributor'
                      ? `Butuh Distributor Baru · Prioritas ${activeHoverProvItem.priorityTier}`
                      : activeHoverProvItem.status === 'covered'
                      ? `Aktif · ${fmtInt(activeHoverProvItem.activeOutlets)} outlet (${activeHoverProvItem.cityCount} kota)`
                      : `Ada PDU (${activeHoverProvItem.assignedPdus.map((o) => o.shortName).join(', ')}) · Belum Aktif`}
                  </p>
                  <p className="text-[10px] text-emerald-100/60 mt-1">
                    Klik provinsi untuk detail kota kosong
                  </p>
                </>
              ) : null}
            </div>
          )}

          {/* Reset Zoom Button */}
          {isZoomed && (
            <button
              type="button"
              onClick={() => setZoomRegion('all')}
              className="absolute top-4 right-4 z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#081511]/90 border border-white/20 text-xs font-semibold text-white hover:border-emerald-400 transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5 text-emerald-300" />
              <span>Zoom Nasional</span>
            </button>
          )}

          {/* SVG Presentation Map */}
          <div className="w-full px-2 pt-3 pb-1">
            <svg
              viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
              role="img"
              aria-label="Peta sebaran kekosongan distributor Indonesia 38 provinsi"
              className="w-full h-auto max-h-[470px] select-none transition-all duration-300"
            >
              <defs>
                <filter id="prioLandShadow" x="-10%" y="-10%" width="120%" height="130%">
                  <feDropShadow dx="0" dy="5" stdDeviation="4" floodColor="#020806" floodOpacity="0.65" />
                </filter>
                <filter id="prioRedGlow" x="-25%" y="-25%" width="150%" height="150%">
                  <feGaussianBlur stdDeviation="2.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
                <linearGradient id="corridorGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#34D399" stopOpacity="0.9" />
                  <stop offset="100%" stopColor="#F87171" stopOpacity="0.95" />
                </linearGradient>
                <marker
                  id="corridorArrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#FCA5A5" />
                </marker>
              </defs>

              {/* Subtle Nautical Latitude/Longitude Grid */}
              <g opacity="0.12" stroke="#6EE7B7" strokeWidth="0.6">
                {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((gx) => (
                  <line key={`v-${gx}`} x1={gx} y1={-10} x2={gx} y2={MAP_VIEWBOX_H + 10} />
                ))}
                {[60, 120, 180, 240, 300].map((gy) => (
                  <line key={`h-${gy}`} x1={-10} y1={gy} x2={MAP_VIEWBOX_W + 10} y2={gy} />
                ))}
              </g>

              {/* Equator Reference Line (0°) */}
              <g>
                <line
                  x1={-10}
                  y1={EQUATOR_Y}
                  x2={MAP_VIEWBOX_W + 10}
                  y2={EQUATOR_Y}
                  stroke="#6EE7B7"
                  strokeWidth="0.7"
                  strokeDasharray="4 4"
                  opacity="0.32"
                />
                {!isZoomed && (
                  <text
                    x={10}
                    y={EQUATOR_Y - 4}
                    fill="#A7F3D0"
                    opacity="0.45"
                    fontSize="8"
                    fontStyle="italic"
                    letterSpacing="0.06em"
                  >
                    0° Khatulistiwa
                  </text>
                )}
              </g>

              {/* Subtle Ocean Watermark Labels */}
              {!isZoomed && (
                <g
                  fill="#6EE7B7"
                  opacity="0.16"
                  fontSize="10"
                  fontStyle="italic"
                  letterSpacing="0.16em"
                  textAnchor="middle"
                >
                  <text x={300} y={198}>LAUT JAWA</text>
                  <text x={515} y={325}>SAMUDRA HINDIA</text>
                  <text x={715} y={132}>LAUT MALUKU</text>
                  <text x={855} y={66}>SAMUDRA PASIFIK</text>
                </g>
              )}

              {/* 38 Indonesian Provinces Choropleth Layer */}
              <g filter="url(#prioLandShadow)">
                {INDONESIA_PROVINCES.map((shape) => {
                  const prov = provByNorm.get(normalizeProvName(shape.name));
                  const isHovered = hoveredProvId === shape.id;
                  const isSelected =
                    selection?.kind === 'province' && selection.province?.id === shape.id;
                  const style = getFillAndStroke(prov, isHovered, isSelected);
                  return (
                    <path
                      key={shape.id}
                      d={shape.d}
                      fill={style.fill}
                      fillOpacity={style.opacity}
                      stroke={style.stroke}
                      strokeWidth={isSelected ? 1.8 : isHovered ? 1.3 : 0.65}
                      strokeLinejoin="round"
                      className="cursor-pointer transition-colors duration-150"
                      onMouseEnter={() => setHoveredProvId(shape.id)}
                      onMouseLeave={() => setHoveredProvId(null)}
                      onClick={() => {
                        if (prov) {
                          setSelection({ kind: 'province', province: prov });
                        }
                      }}
                    />
                  );
                })}
              </g>

              {/* Strategic Expansion Corridors Layer */}
              {visibleCorridors.length > 0 && (
                <g className="pointer-events-none">
                  {visibleCorridors.map((c) => (
                    <path
                      key={`${c.fromProv}-${c.toProv}`}
                      d={c.d}
                      fill="none"
                      stroke="url(#corridorGrad)"
                      strokeWidth="1.4"
                      strokeDasharray="4 4"
                      opacity="0.78"
                      markerEnd="url(#corridorArrow)"
                    />
                  ))}
                </g>
              )}

              {/* Projected City Dots Layer (in 'cities' mode, or zoomed) */}
              {(layerMode === 'cities' || isZoomed) && (
                <g>
                  {projectedCities.map(({ entry, x, y }) => {
                    const isHovered = hoveredCityId === entry.id;
                    const isSelected =
                      selection?.kind === 'city' && selection.city?.id === entry.id;
                    if (layerMode === 'whitespace' && entry.status === 'covered') return null;

                    const isHighEmpty =
                      entry.status === 'no-distributor' && entry.marketTier === 'Tinggi';
                    const fill =
                      entry.status === 'no-distributor'
                        ? '#EF4444'
                        : entry.status === 'assigned-zero-tx' ||
                          entry.status === 'assigned-no-upload'
                        ? '#F59E0B'
                        : '#34D399';
                    const baseR = isZoomed
                      ? isHighEmpty
                        ? 3.2
                        : 2.3
                      : isHighEmpty
                      ? 4.0
                      : entry.status === 'covered'
                      ? 2.0
                      : 2.7;

                    return (
                      <g
                        key={entry.id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredCityId(entry.id)}
                        onMouseLeave={() => setHoveredCityId(null)}
                        onClick={() => setSelection({ kind: 'city', city: entry })}
                      >
                        {(isHighEmpty || isSelected || isHovered) && (
                          <circle
                            cx={x}
                            cy={y}
                            r={isSelected ? baseR + 4.5 : baseR + 3}
                            fill="none"
                            stroke={fill}
                            strokeWidth={isSelected ? 1.4 : 0.9}
                            opacity={isSelected ? 0.95 : 0.55}
                          />
                        )}
                        <circle
                          cx={x}
                          cy={y}
                          r={isSelected || isHovered ? baseR + 1.2 : baseR}
                          fill={fill}
                          stroke={isSelected ? '#FFFFFF' : '#050E0B'}
                          strokeWidth={isSelected ? 1.1 : 0.6}
                          filter={isHighEmpty ? 'url(#prioRedGlow)' : undefined}
                        />
                        {isZoomed && (isHighEmpty || isHovered || isSelected || entry.marketTier === 'Tinggi') && (
                          <text
                            x={x}
                            y={y - baseR - 3.5}
                            textAnchor="middle"
                            fill="#FFFFFF"
                            fontSize={zoomRegion === 'jawa' ? 4.4 : 5.6}
                            fontWeight="600"
                            className="pointer-events-none"
                            style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}
                          >
                            {entry.city}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Strategic Callout Pins for Major Empty Provinces (Overview) */}
              {visibleCallouts.map((co) => (
                <g
                  key={co.normName}
                  className="cursor-pointer"
                  onClick={() => setSelection({ kind: 'province', province: co.prov })}
                >
                  <line
                    x1={co.x}
                    y1={co.y}
                    x2={co.tx}
                    y2={co.ty}
                    stroke="#FCA5A5"
                    strokeWidth="0.9"
                    opacity="0.75"
                  />
                  <circle cx={co.x} cy={co.y} r="2.6" fill="#FFFFFF" stroke="#DC2626" strokeWidth="1.2" />
                  <circle
                    cx={co.x}
                    cy={co.y}
                    r="5.2"
                    fill="none"
                    stroke="#FCA5A5"
                    strokeWidth="0.8"
                    opacity="0.5"
                  />
                  <text
                    x={co.tx + (co.anchor === 'start' ? 3 : co.anchor === 'end' ? -3 : 0)}
                    y={co.ty + 3}
                    textAnchor={co.anchor}
                    fill="#FEE2E2"
                    fontSize="9.2"
                    fontWeight="700"
                    style={{ textShadow: '0 1px 4px rgba(0,0,0,0.95)' }}
                  >
                    {co.label}
                  </text>
                </g>
              ))}

              {/* Subtle Compass Rose (bottom-left national view) */}
              {!isZoomed && (
                <g transform="translate(38, 326)" opacity="0.55">
                  <circle cx="0" cy="0" r="14" fill="none" stroke="#6EE7B7" strokeWidth="0.6" />
                  <polygon points="0,-12 2.5,-2 0,-4 -2.5,-2" fill="#34D399" />
                  <polygon points="0,12 2.5,2 0,4 -2.5,2" fill="#6EE7B7" opacity="0.45" />
                  <text x="0" y="-16" textAnchor="middle" fill="#A7F3D0" fontSize="6.5" fontWeight="700">
                    U
                  </text>
                </g>
              )}
            </svg>
          </div>

          {/* Bottom Controls: Island Zoom & Crisp Legend */}
          <div className="px-5 py-3.5 border-t border-white/10 bg-black/25 flex flex-wrap items-center justify-between gap-3">
            {/* Island Zoom Buttons */}
            <div className="flex flex-wrap items-center gap-1">
              {[
                { id: 'all', label: 'Nasional' },
                { id: 'jawa', label: 'Jawa' },
                { id: 'sumatera', label: 'Sumatera' },
                { id: 'kalimantan', label: 'Kalimantan' },
                { id: 'sulawesi', label: 'Sulawesi' },
                { id: 'balinusra', label: 'Bali–Nusra' },
                { id: 'malukupapua', label: 'Maluku & Papua' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setZoomRegion(item.id as ZoomRegion)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    zoomRegion === item.id
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                      : 'text-emerald-100/65 hover:text-white border border-transparent'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Clean Inline Legend */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-emerald-100/80">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#DC2626]" />
                Butuh Distributor ({report.needsDistributorCount})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#D97706]" />
                Ada Distributor · Belum Jual ({report.assignedEmptyProvinces.length})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#0F766E]" />
                Aktif ({report.coveredProvinceCount})
              </span>
              {layerMode === 'strategic' && !isZoomed && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 border-t-2 border-dashed border-red-300" />
                  Arah Ekspansi
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Docked Interactive Province / City Inspector */}
        {selection && (
          <aside className="lg:col-span-4 xl:col-span-3 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#0B1C16] p-5 flex flex-col justify-between gap-4">
            {selection.kind === 'province' && selection.province && (() => {
              const p = selection.province;
              const stats = unfilledCountByProv.get(normalizeProvName(p.name));
              const owner = p.assignedPdus[0];
              return (
                <>
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
                      <div>
                        <p
                          className={`text-[10px] font-bold uppercase tracking-wider ${
                            p.status === 'needs-distributor'
                              ? 'text-red-300'
                              : p.status === 'covered'
                              ? 'text-emerald-300'
                              : 'text-amber-300'
                          }`}
                        >
                          {p.status === 'needs-distributor'
                            ? 'Butuh Distributor Baru'
                            : p.status === 'covered'
                            ? 'Provinsi Aktif'
                            : p.status === 'assigned-no-data'
                            ? 'PDU Belum Upload'
                            : 'Ada Distributor · Belum Jual'}
                        </p>
                        <h3 className="font-display text-lg font-bold text-white mt-0.5">
                          {p.name}
                        </h3>
                        <p className="text-xs text-emerald-100/65">
                          {p.regionLabel} · Prioritas {p.priorityTier}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelection(null)}
                        aria-label="Tutup detail provinsi"
                        className="p-1.5 rounded-md text-emerald-100/60 hover:text-white hover:bg-white/10 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-lg bg-white/5 border border-white/10 p-3">
                        <p className="text-[10px] text-emerald-100/60">Outlet Aktif</p>
                        <p className="font-num text-lg font-bold text-white mt-0.5">
                          {fmtInt(p.activeOutlets)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-white/5 border border-white/10 p-3">
                        <p className="text-[10px] text-red-200/80">Kota Belum Terisi</p>
                        <p className="font-num text-lg font-bold text-red-300 mt-0.5">
                          {fmtInt(stats?.total ?? 0)}
                        </p>
                      </div>
                    </div>

                    <p className="text-xs text-emerald-50/85 leading-relaxed">
                      {p.recommendation}
                    </p>

                    {stats && stats.list.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-100/60">
                          Kota Kosong Terdeteksi ({stats.total})
                        </p>
                        <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                          {stats.list.map((city) => (
                            <button
                              key={city.id}
                              type="button"
                              onClick={() => setSelection({ kind: 'city', city })}
                              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-left text-xs transition-colors cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-1.5 font-medium text-white truncate">
                                <MapPin className="w-3 h-3 text-red-300 shrink-0" />
                                {city.city}
                              </span>
                              <span className="text-[10px] text-emerald-100/60 shrink-0 ml-2">
                                {city.marketTier}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-3 border-t border-white/10">
                    {onFocusProvince && (
                      <button
                        type="button"
                        onClick={() => onFocusProvince(p.name, p.region)}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-500 text-[#052319] text-xs font-bold hover:bg-emerald-400 transition-colors cursor-pointer"
                      >
                        <span>Lihat Daftar Kota Kosongnya</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {p.status === 'assigned-no-data' && owner ? (
                      <button
                        type="button"
                        onClick={() => onOpenUpload(owner.id)}
                        className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-white/10 text-white text-xs font-semibold hover:bg-white/15 transition-colors cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Excel {owner.shortName}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onSelectPduAndNavigate(owner ? owner.id : 'all', 'wilayah')
                        }
                        className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-white/10 text-white text-xs font-semibold hover:bg-white/15 transition-colors cursor-pointer"
                      >
                        <span>Buka Peta 3D Wilayah</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </>
              );
            })()}

            {selection.kind === 'city' && selection.city && (() => {
              const c = selection.city;
              return (
                <>
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
                      <div>
                        <p
                          className={`text-[10px] font-bold uppercase tracking-wider ${
                            c.status === 'no-distributor'
                              ? 'text-red-300'
                              : c.status === 'covered'
                              ? 'text-emerald-300'
                              : 'text-amber-300'
                          }`}
                        >
                          {c.status === 'no-distributor'
                            ? 'Kota Tanpa Distributor'
                            : c.status === 'covered'
                            ? 'Kota Terisi Aktif'
                            : c.status === 'assigned-no-upload'
                            ? 'Menunggu Upload PDU'
                            : 'Ada Distributor · Belum Jual'}
                        </p>
                        <h3 className="font-display text-lg font-bold text-white mt-0.5">
                          {c.city}
                        </h3>
                        <p className="text-xs text-emerald-100/65">
                          {c.province} · Pasar {c.marketTier}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelection(null)}
                        aria-label="Tutup detail kota"
                        className="p-1.5 rounded-md text-emerald-100/60 hover:text-white hover:bg-white/10 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      <div>
                        <p className="font-bold text-emerald-200 mb-1">Status Deteksi 5 PDU</p>
                        <p className="text-emerald-50/85 leading-relaxed">{c.reason}</p>
                      </div>
                      <div>
                        <p className="font-bold text-emerald-200 mb-1">Rekomendasi Aksi</p>
                        <p className="text-emerald-50/85 leading-relaxed">{c.recommendation}</p>
                      </div>
                      {c.nearbyIslandPdus.length > 0 && c.status === 'no-distributor' && (
                        <div>
                          <p className="font-bold text-emerald-200 mb-1">
                            PDU Terdekat di {REGION_LABELS[c.region]}
                          </p>
                          <p className="text-emerald-50/80">
                            {c.nearbyIslandPdus.map((p) => p.shortName).join(' · ')}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-white/10">
                    {c.status === 'assigned-no-upload' && c.assignedPdus[0] ? (
                      <button
                        type="button"
                        onClick={() => onOpenUpload(c.assignedPdus[0].id)}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-500 text-[#052319] text-xs font-bold hover:bg-emerald-400 transition-colors cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Excel {c.assignedPdus[0].shortName}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onSelectPduAndNavigate(
                            c.activePdus[0]?.id ?? c.assignedPdus[0]?.id ?? 'all',
                            'wilayah'
                          )
                        }
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-500 text-[#052319] text-xs font-bold hover:bg-emerald-400 transition-colors cursor-pointer"
                      >
                        <span>Lihat Peta Wilayah</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const parent = provByNorm.get(normalizeProvName(c.province));
                        if (parent) setSelection({ kind: 'province', province: parent });
                      }}
                      className="w-full py-2 px-4 rounded-lg bg-white/10 text-white text-xs font-semibold hover:bg-white/15 transition-colors cursor-pointer"
                    >
                      Kembali ke Provinsi {c.provinceShort}
                    </button>
                  </div>
                </>
              );
            })()}
          </aside>
        )}
      </div>
    </section>
  );
}
