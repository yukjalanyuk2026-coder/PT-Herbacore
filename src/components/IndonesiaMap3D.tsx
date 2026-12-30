import { useMemo, useState } from 'react';
import {
  CITY_PINS,
  INDONESIA_PROVINCES,
  IslandRegion,
  MAP_VIEWBOX_H,
  MAP_VIEWBOX_W,
  ProvinceShape,
  REGION_ANCHORS,
} from '../data/indonesiaMapData';
import { CityCoverageRow, DisplayUnit } from '../types/data';
import { fmtCompact, fmtDec, fmtInt, fmtPct, unitSuffix } from '../lib/format';

interface IndonesiaMap3DProps {
  cities: CityCoverageRow[];
  unit: DisplayUnit;
  selectedProvince?: string;
  onSelectProvince?: (provName: string) => void;
}

type MapMode = 'sebaran' | 'status';

interface ProvinceAgg {
  outlet: number;
  outletResmi: number;
  pcs: number;
  karton: number;
  repeat: number;
  cityCount: number;
  topCity: string;
  topCityPcs: number;
  rawProvName: string;
}

function normalizeProvName(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^prov\.?\s+/, '')
    .replace(/^provinsi\s+/, '');
  if (s === 'jatim' || s.includes('jawa timur')) return 'jawa timur';
  if (s === 'jateng' || s.includes('jawa tengah')) return 'jawa tengah';
  if (s === 'jabar' || s.includes('jawa barat')) return 'jawa barat';
  if (s.includes('yogyakarta') || s === 'diy') return 'daerah istimewa yogyakarta';
  if (s.includes('jakarta') || s === 'dki') return 'dki jakarta';
  if (s === 'ntb' || s.includes('nusa tenggara barat')) return 'nusa tenggara barat';
  if (s === 'ntt' || s.includes('nusa tenggara timur')) return 'nusa tenggara timur';
  if (s === 'babel' || s.includes('bangka belitung')) return 'kepulauan bangka belitung';
  if (s === 'kepri' || s.includes('kepulauan riau')) return 'kepulauan riau';
  if (s === 'sumut' || s.includes('sumatera utara')) return 'sumatera utara';
  if (s === 'sumbar' || s.includes('sumatera barat')) return 'sumatera barat';
  if (s === 'sumsel' || s.includes('sumatera selatan')) return 'sumatera selatan';
  if (s === 'kalbar' || s.includes('kalimantan barat')) return 'kalimantan barat';
  if (s === 'kalteng' || s.includes('kalimantan tengah')) return 'kalimantan tengah';
  if (s === 'kalsel' || s.includes('kalimantan selatan')) return 'kalimantan selatan';
  if (s === 'kaltim' || s.includes('kalimantan timur')) return 'kalimantan timur';
  if (s === 'kaltara' || s.includes('kalimantan utara')) return 'kalimantan utara';
  if (s === 'sulut' || s.includes('sulawesi utara')) return 'sulawesi utara';
  if (s === 'sulteng' || s.includes('sulawesi tengah')) return 'sulawesi tengah';
  if (s === 'sulsel' || s.includes('sulawesi selatan')) return 'sulawesi selatan';
  if (s === 'sultra' || s.includes('sulawesi tenggara')) return 'sulawesi tenggara';
  if (s === 'sulbar' || s.includes('sulawesi barat')) return 'sulawesi barat';
  return s;
}

const REGION_TOTAL_PROVS: Record<IslandRegion, number> = {
  jawa: 6,
  sumatera: 10,
  kalimantan: 5,
  sulawesi: 6,
  balinusra: 3,
  malukupapua: 8,
};

// Map coordinate offset inside extended SVG viewBox so callout pins never clip
const EXT_W = 1120;
const EXT_H = 510;
const MAP_OFFSET_X = 60;
const MAP_OFFSET_Y = 122;
const MAP_SCALE_Y = 0.78;

function toStage(x: number, y: number): { sx: number; sy: number } {
  // Subtle isometric horizontal convergence based on vertical depth
  const ny = y / MAP_VIEWBOX_H; // 0 north -> 1 south
  const spread = 0.91 + ny * 0.11;
  const cx = MAP_VIEWBOX_W / 2;
  return {
    sx: MAP_OFFSET_X + cx + (x - cx) * spread,
    sy: MAP_OFFSET_Y + y * MAP_SCALE_Y,
  };
}

// Compute static extruded depth offsets
const EXTRUDE_DEPTHS = [14, 11, 8, 5, 2.5];

export default function IndonesiaMap3D({
  cities,
  unit,
  selectedProvince = 'all',
  onSelectProvince,
}: IndonesiaMap3DProps) {
  const [mode, setMode] = useState<MapMode>('sebaran');
  const [hoveredProv, setHoveredProv] = useState<ProvinceShape | null>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const suffix = unitSuffix(unit);

  const {
    provStats,
    regionStats,
    jawaOutlets,
    luarOutlets,
    totalOutlets,
    totalPcs,
    coveredProvCount,
    topProvName,
    topCityLabel,
    topCityCoord,
  } = useMemo(() => {
    const pMap = new Map<string, ProvinceAgg>();

    for (const c of cities) {
      const key = normalizeProvName(c.provinsi);
      const existing = pMap.get(key) ?? {
        outlet: 0,
        outletResmi: 0,
        pcs: 0,
        karton: 0,
        repeat: 0,
        cityCount: 0,
        topCity: '',
        topCityPcs: -1,
        rawProvName: c.provinsi,
      };
      existing.outlet += c.totalOutlet;
      existing.outletResmi += c.outletResmi;
      existing.pcs += c.totalPcs;
      existing.karton = Number((existing.karton + c.totalKarton).toFixed(2));
      existing.repeat += c.outletRepeat;
      existing.cityCount += 1;
      if (c.totalPcs > existing.topCityPcs) {
        existing.topCityPcs = c.totalPcs;
        existing.topCity = c.kota;
      }
      pMap.set(key, existing);
    }

    const rStats: Record<
      IslandRegion,
      { outlet: number; pcs: number; karton: number; provCovered: number; topProv: string; topProvOutlet: number }
    > = {
      jawa: { outlet: 0, pcs: 0, karton: 0, provCovered: 0, topProv: '', topProvOutlet: 0 },
      sumatera: { outlet: 0, pcs: 0, karton: 0, provCovered: 0, topProv: '', topProvOutlet: 0 },
      kalimantan: { outlet: 0, pcs: 0, karton: 0, provCovered: 0, topProv: '', topProvOutlet: 0 },
      sulawesi: { outlet: 0, pcs: 0, karton: 0, provCovered: 0, topProv: '', topProvOutlet: 0 },
      balinusra: { outlet: 0, pcs: 0, karton: 0, provCovered: 0, topProv: '', topProvOutlet: 0 },
      malukupapua: { outlet: 0, pcs: 0, karton: 0, provCovered: 0, topProv: '', topProvOutlet: 0 },
    };

    let covered = 0;
    let bestProv = '';
    let bestProvOutlet = -1;

    for (const p of INDONESIA_PROVINCES) {
      const agg = pMap.get(normalizeProvName(p.name));
      if (agg && agg.outlet > 0) {
        covered += 1;
        const rs = rStats[p.region];
        rs.outlet += agg.outlet;
        rs.pcs += agg.pcs;
        rs.karton = Number((rs.karton + agg.karton).toFixed(2));
        rs.provCovered += 1;
        if (agg.outlet > rs.topProvOutlet) {
          rs.topProvOutlet = agg.outlet;
          rs.topProv = p.shortName;
        }
        if (agg.outlet > bestProvOutlet) {
          bestProvOutlet = agg.outlet;
          bestProv = p.name;
        }
      }
    }

    const jOut = rStats.jawa.outlet;
    const totalOut = Object.values(rStats).reduce((a, b) => a + b.outlet, 0);
    const totalP = Object.values(rStats).reduce((a, b) => a + b.pcs, 0);

    // Beacon pin sits on Surabaya if Jatim dominates, else Jawa centroid
    const surabaya = CITY_PINS.find((c) => c.label === 'Surabaya');
    const hubPin = surabaya ? toStage(surabaya.x, surabaya.y) : toStage(REGION_ANCHORS.jawa.x, REGION_ANCHORS.jawa.y);

    const topCityObj = [...cities].sort((a, b) => b.totalPcs - a.totalPcs)[0];
    const cityLabel = topCityObj
      ? `${topCityObj.kota.charAt(0).toUpperCase()}${topCityObj.kota.slice(1).toLowerCase()}`
      : 'Surabaya';

    return {
      provStats: pMap,
      regionStats: rStats,
      jawaOutlets: jOut,
      luarOutlets: Math.max(0, totalOut - jOut),
      totalOutlets: totalOut,
      totalPcs: totalP,
      coveredProvCount: covered,
      topProvName: bestProv || 'Jawa Timur',
      topCityLabel: cityLabel,
      topCityCoord: hubPin,
    };
  }, [cities]);

  const jawaPct = totalOutlets > 0 ? Math.round((jawaOutlets / totalOutlets) * 100) : 0;
  const luarPct = totalOutlets > 0 ? 100 - jawaPct : 0;
  const normalizedSelectedProv =
    selectedProvince === 'all' ? '' : normalizeProvName(selectedProvince);

  const getProvinceColors = (p: ProvinceShape, agg: ProvinceAgg | undefined) => {
    const hasData = Boolean(agg && agg.outlet > 0);
    const isSelected = normalizedSelectedProv !== '' && normalizeProvName(p.name) === normalizedSelectedProv;
    const isTop = p.name === topProvName && hasData;

    if (mode === 'status') {
      if (agg && agg.outlet >= 20) {
        return {
          top: isSelected ? '#6EE7B7' : '#10B981',
          side: '#065F46',
          stroke: '#D1FAE5',
        };
      }
      if (hasData) {
        return {
          top: isSelected ? '#FDE68A' : '#F59E0B',
          side: '#92400E',
          stroke: '#FEF3C7',
        };
      }
      return {
        top: '#243B32',
        side: '#11201A',
        stroke: '#3D5B4E',
      };
    }

    // Sebaran mode: Jawa (Herbacore Emerald/Teal) vs Luar Pulau (Warm Amber Gold)
    if (p.region === 'jawa') {
      if (isTop) {
        return {
          top: isSelected ? '#6EE7B7' : '#14B8A6',
          side: '#064E3B',
          stroke: '#D1FAE5',
        };
      }
      if (hasData) {
        return {
          top: isSelected ? '#6EE7B7' : '#0F766E',
          side: '#083D38',
          stroke: '#99F6E4',
        };
      }
      return {
        top: '#184A44',
        side: '#0A2724',
        stroke: '#2F6F67',
      };
    }

    // Luar Pulau regions
    if (hasData) {
      return {
        top: isSelected ? '#FCD34D' : '#F59E0B',
        side: '#92400E',
        stroke: '#FEF3C7',
      };
    }
    return {
      top: '#A15A1C',
      side: '#582C09',
      stroke: '#E4A86B',
    };
  };

  const hoveredAgg = hoveredProv ? provStats.get(normalizeProvName(hoveredProv.name)) : undefined;
  const selectedProvShape =
    normalizedSelectedProv !== ''
      ? INDONESIA_PROVINCES.find((p) => normalizeProvName(p.name) === normalizedSelectedProv) || null
      : null;
  const selectedAgg =
    normalizedSelectedProv !== '' ? provStats.get(normalizedSelectedProv) : undefined;

  // Stage anchor points for region leader lines
  const stageAnchors = useMemo(
    () => ({
      sumatera: toStage(REGION_ANCHORS.sumatera.x, REGION_ANCHORS.sumatera.y),
      jawa: toStage(REGION_ANCHORS.jawa.x, REGION_ANCHORS.jawa.y),
      kalimantan: toStage(REGION_ANCHORS.kalimantan.x, REGION_ANCHORS.kalimantan.y),
      sulawesi: toStage(REGION_ANCHORS.sulawesi.x, REGION_ANCHORS.sulawesi.y),
      balinusra: toStage(REGION_ANCHORS.balinusra.x, REGION_ANCHORS.balinusra.y),
      malukupapua: toStage(REGION_ANCHORS.malukupapua.x, REGION_ANCHORS.malukupapua.y),
    }),
    []
  );

  // Subtle projected path transform matching toStage()
  const mapTransform = `translate(${MAP_OFFSET_X}, ${MAP_OFFSET_Y}) scale(1, ${MAP_SCALE_Y})`;

  return (
    <section
      aria-label="Peta sebaran distribusi Indonesia 3D"
      className="relative overflow-hidden rounded-2xl bg-[#102019] border border-[#243E32] text-white shadow-[0_18px_40px_rgba(16,32,25,0.18)]"
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        setPointer({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      }}
      onMouseLeave={() => setHoveredProv(null)}
    >
      {/* Subtle botanical & amber radial atmospheric depth */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 36% 62%, rgba(20, 184, 166, 0.22) 0%, transparent 45%), radial-gradient(circle at 74% 58%, rgba(217, 119, 6, 0.16) 0%, transparent 42%)',
        }}
      />

      {/* Header bar */}
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-4 px-5 pt-5 sm:px-7 sm:pt-6">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white uppercase">
            Peta Sebaran Distribusi Indonesia
          </h2>
          <p className="text-xs sm:text-sm text-emerald-100/70 mt-0.5 tabular-nums">
            {fmtInt(totalOutlets)} outlet aktif ({jawaPct}% Jawa vs {luarPct}% Luar Pulau ·{' '}
            {coveredProvCount}/38 Provinsi tercover)
          </p>
        </div>

        {/* Toggle Sebaran / Status 38 Prov. */}
        <div className="inline-flex items-center p-1 rounded-xl bg-[#0B1712]/80 border border-white/15">
          <button
            type="button"
            onClick={() => setMode('sebaran')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'sebaran'
                ? 'bg-accent text-on-accent shadow-sm'
                : 'text-emerald-100/70 hover:text-white'
            }`}
          >
            Sebaran
          </button>
          <button
            type="button"
            onClick={() => setMode('status')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'status'
                ? 'bg-accent text-on-accent shadow-sm'
                : 'text-emerald-100/70 hover:text-white'
            }`}
          >
            Status 38 Prov.
          </button>
        </div>
      </div>

      {/* 3D Extruded SVG Map Stage */}
      <div className="relative w-full px-1 sm:px-3 pb-4 -mt-2 sm:-mt-4">
        <svg
          viewBox={`0 0 ${EXT_W} ${EXT_H}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Peta 3D kepulauan Indonesia dengan status distribusi per provinsi"
        >
          <defs>
            <filter id="hubGlow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <linearGradient id="haloGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#14B8A6" stopOpacity="0.18" />
              <stop offset="50%" stopColor="#34D399" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#D97706" stopOpacity="0.22" />
            </linearGradient>
          </defs>

          {/* Subtle orbital ellipse ring */}
          <ellipse
            cx={EXT_W / 2}
            cy={290}
            rx={485}
            ry={148}
            fill="none"
            stroke="url(#haloGrad)"
            strokeWidth="1"
            opacity="0.7"
          />

          {/* Soft floor shadow beneath archipelago */}
          <g transform={`translate(${MAP_OFFSET_X}, ${MAP_OFFSET_Y + 18}) scale(1, ${MAP_SCALE_Y})`} opacity="0.35">
            {INDONESIA_PROVINCES.map((p) => (
              <path key={`sh-${p.id}`} d={p.d} fill="#040A07" />
            ))}
          </g>

          {/* 3D Extruded side walls (stacked painter layers) */}
          {EXTRUDE_DEPTHS.map((dy, layerIdx) => (
            <g
              key={`ext-${layerIdx}`}
              transform={`translate(${MAP_OFFSET_X}, ${MAP_OFFSET_Y + dy}) scale(1, ${MAP_SCALE_Y})`}
            >
              {INDONESIA_PROVINCES.map((p) => {
                const agg = provStats.get(normalizeProvName(p.name));
                const colors = getProvinceColors(p, agg);
                return (
                  <path
                    key={`e-${layerIdx}-${p.id}`}
                    d={p.d}
                    fill={colors.side}
                    stroke={colors.side}
                    strokeWidth={0.6}
                  />
                );
              })}
            </g>
          ))}

          {/* Interactive Top Faces */}
          <g transform={mapTransform}>
            {INDONESIA_PROVINCES.map((p) => {
              const agg = provStats.get(normalizeProvName(p.name));
              const colors = getProvinceColors(p, agg);
              const isHovered = hoveredProv?.id === p.id;
              const isSelected = normalizedSelectedProv !== '' && normalizeProvName(p.name) === normalizedSelectedProv;
              const clickable = Boolean(agg && agg.outlet > 0 && onSelectProvince);
              return (
                <path
                  key={`top-${p.id}`}
                  d={p.d}
                  fill={colors.top}
                  stroke={isHovered || isSelected ? '#FFFFFF' : colors.stroke}
                  strokeWidth={isHovered || isSelected ? 1.8 : 0.7}
                  strokeLinejoin="round"
                  transform={isHovered || isSelected ? 'translate(0, -6)' : undefined}
                  className={`transition-all duration-200 ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
                  style={{
                    filter: isSelected
                      ? 'brightness(1.24) drop-shadow(0 6px 10px rgba(0,0,0,0.45))'
                      : isHovered
                      ? 'brightness(1.18)'
                      : undefined,
                  }}
                  onMouseEnter={() => setHoveredProv(p)}
                  onMouseLeave={() => setHoveredProv(null)}
                  onClick={() => {
                    if (!onSelectProvince) return;
                    if (!agg || agg.outlet === 0) return;
                    onSelectProvince(isSelected ? 'all' : agg.rawProvName);
                  }}
                />
              );
            })}
          </g>

          {/* Subtle reference city labels */}
          <g className="pointer-events-none">
            {CITY_PINS.filter((c) => c.label !== 'Surabaya').map((city) => {
              const { sx, sy } = toStage(city.x, city.y);
              return (
                <text
                  key={city.label}
                  x={sx}
                  y={sy - 6}
                  textAnchor="middle"
                  fill="rgba(236, 253, 245, 0.85)"
                  fontSize="11"
                  fontWeight="600"
                  style={{ textShadow: '0 2px 6px rgba(0,0,0,0.9)' }}
                >
                  {city.label}
                </text>
              );
            })}
          </g>

          {/* Pulsing Hub Beacon on Top Performing Area */}
          {totalOutlets > 0 && (
            <g className="pointer-events-none" transform={`translate(${topCityCoord.sx}, ${topCityCoord.sy})`}>
              <circle r="15" fill="#34D399" opacity="0.22">
                <animate attributeName="r" values="8;22;8" dur="2.6s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.4;0.05;0.4" dur="2.6s" repeatCount="indefinite" />
              </circle>
              <circle r="6" fill="#34D399" filter="url(#hubGlow)" />
              <circle r="3" fill="#FFFFFF" />
            </g>
          )}

          {/* Callout Leader Lines & Floating KPI Cards (desktop-optimized in SVG coordinates) */}
          {mode === 'sebaran' && (
            <g className="pointer-events-none">
              {/* Kalimantan (top center-left) */}
              <g>
                <line
                  x1={stageAnchors.kalimantan.sx}
                  y1={stageAnchors.kalimantan.sy - 4}
                  x2={stageAnchors.kalimantan.sx}
                  y2={108}
                  stroke="#34D399"
                  strokeWidth="1.5"
                  opacity="0.8"
                />
                <circle cx={stageAnchors.kalimantan.sx} cy={stageAnchors.kalimantan.sy - 4} r="3.5" fill="#A7F3D0" />
                <rect
                  x={stageAnchors.kalimantan.sx - 70}
                  y={52}
                  width="140"
                  height="56"
                  rx="10"
                  fill="#0B1914"
                  fillOpacity="0.92"
                  stroke="#10B981"
                  strokeWidth="1.2"
                />
                <text
                  x={stageAnchors.kalimantan.sx}
                  y={76}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="13"
                  fontWeight="700"
                >
                  Kalimantan ({regionStats.kalimantan.outlet})
                </text>
                <text
                  x={stageAnchors.kalimantan.sx}
                  y={95}
                  textAnchor="middle"
                  fill="#6EE7B7"
                  fontSize="11"
                  fontWeight="500"
                >
                  {regionStats.kalimantan.provCovered}/{REGION_TOTAL_PROVS.kalimantan} Prov. Terisi
                </text>
              </g>

              {/* Sulawesi (top center-right) */}
              <g>
                <line
                  x1={stageAnchors.sulawesi.sx + 8}
                  y1={stageAnchors.sulawesi.sy - 4}
                  x2={stageAnchors.sulawesi.sx + 8}
                  y2={108}
                  stroke="#F59E0B"
                  strokeWidth="1.5"
                  opacity="0.85"
                />
                <circle cx={stageAnchors.sulawesi.sx + 8} cy={stageAnchors.sulawesi.sy - 4} r="3.5" fill="#FDE68A" />
                <rect
                  x={stageAnchors.sulawesi.sx - 56}
                  y={52}
                  width="128"
                  height="56"
                  rx="10"
                  fill="#191309"
                  fillOpacity="0.92"
                  stroke="#D97706"
                  strokeWidth="1.2"
                />
                <text
                  x={stageAnchors.sulawesi.sx + 8}
                  y={76}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="13"
                  fontWeight="700"
                >
                  Sulawesi ({regionStats.sulawesi.outlet})
                </text>
                <text
                  x={stageAnchors.sulawesi.sx + 8}
                  y={95}
                  textAnchor="middle"
                  fill="#FCD34D"
                  fontSize="11"
                  fontWeight="500"
                >
                  {regionStats.sulawesi.provCovered}/{REGION_TOTAL_PROVS.sulawesi} Prov. Terisi
                </text>
              </g>

              {/* Hero Callout: Luar Pulau (top-right) */}
              <g>
                <line
                  x1={890}
                  y1={232}
                  x2={890}
                  y2={114}
                  stroke="#F59E0B"
                  strokeWidth="1.6"
                  opacity="0.9"
                />
                <circle cx={890} cy={232} r="4" fill="#FCD34D" />
                <rect
                  x={822}
                  y={38}
                  width="136"
                  height="76"
                  rx="12"
                  fill="#1B1308"
                  fillOpacity="0.94"
                  stroke="#F59E0B"
                  strokeWidth="1.6"
                />
                <text x={890} y={67} textAnchor="middle" fill="#FBBF24" fontSize="22" fontWeight="800">
                  {luarPct}%
                </text>
                <text x={890} y={85} textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="700">
                  LUAR PULAU
                </text>
                <text x={890} y={102} textAnchor="middle" fill="#FDE68A" fontSize="10.5">
                  ({fmtInt(luarOutlets)} Outlet)
                </text>
              </g>

              {/* Sumatera (bottom-left) */}
              <g>
                <line
                  x1={stageAnchors.sumatera.sx}
                  y1={stageAnchors.sumatera.sy}
                  x2={stageAnchors.sumatera.sx}
                  y2={382}
                  stroke="#94A3B8"
                  strokeWidth="1.4"
                  opacity="0.7"
                />
                <circle cx={stageAnchors.sumatera.sx} cy={stageAnchors.sumatera.sy} r="3.5" fill="#E2E8F0" />
                <rect
                  x={stageAnchors.sumatera.sx - 64}
                  y={382}
                  width="128"
                  height="42"
                  rx="10"
                  fill="#0B1914"
                  fillOpacity="0.92"
                  stroke="rgba(255,255,255,0.28)"
                  strokeWidth="1.1"
                />
                <text
                  x={stageAnchors.sumatera.sx}
                  y={408}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="12.5"
                  fontWeight="700"
                >
                  Sumatera ({regionStats.sumatera.outlet})
                </text>
              </g>

              {/* Hero Callout: Pulau Jawa (bottom center-left) */}
              <g>
                <line
                  x1={stageAnchors.jawa.sx - 18}
                  y1={stageAnchors.jawa.sy + 4}
                  x2={stageAnchors.jawa.sx - 18}
                  y2={402}
                  stroke="#14B8A6"
                  strokeWidth="1.6"
                  opacity="0.9"
                />
                <circle cx={stageAnchors.jawa.sx - 18} cy={stageAnchors.jawa.sy + 4} r="4" fill="#6EE7B7" />
                <rect
                  x={stageAnchors.jawa.sx - 86}
                  y={402}
                  width="136"
                  height="76"
                  rx="12"
                  fill="#091D19"
                  fillOpacity="0.95"
                  stroke="#14B8A6"
                  strokeWidth="1.6"
                />
                <text
                  x={stageAnchors.jawa.sx - 18}
                  y={431}
                  textAnchor="middle"
                  fill="#34D399"
                  fontSize="22"
                  fontWeight="800"
                >
                  {jawaPct}%
                </text>
                <text
                  x={stageAnchors.jawa.sx - 18}
                  y={449}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="11"
                  fontWeight="700"
                >
                  PULAU JAWA
                </text>
                <text
                  x={stageAnchors.jawa.sx - 18}
                  y={466}
                  textAnchor="middle"
                  fill="#A7F3D0"
                  fontSize="10.5"
                >
                  ({fmtInt(jawaOutlets)} Outlet)
                </text>
              </g>

              {/* Bali-Nusra (bottom center) */}
              <g>
                <line
                  x1={stageAnchors.balinusra.sx}
                  y1={stageAnchors.balinusra.sy + 4}
                  x2={stageAnchors.balinusra.sx}
                  y2={406}
                  stroke="#F59E0B"
                  strokeWidth="1.4"
                  opacity="0.85"
                />
                <circle cx={stageAnchors.balinusra.sx} cy={stageAnchors.balinusra.sy + 4} r="3.5" fill="#FDE68A" />
                <rect
                  x={stageAnchors.balinusra.sx - 66}
                  y={406}
                  width="132"
                  height="42"
                  rx="10"
                  fill="#191309"
                  fillOpacity="0.92"
                  stroke="#D97706"
                  strokeWidth="1.2"
                />
                <text
                  x={stageAnchors.balinusra.sx}
                  y={432}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="12.5"
                  fontWeight="700"
                >
                  Bali–Nusra ({regionStats.balinusra.outlet})
                </text>
              </g>

              {/* Maluku & Papua (bottom right) */}
              <g>
                <line
                  x1={stageAnchors.malukupapua.sx - 18}
                  y1={stageAnchors.malukupapua.sy + 2}
                  x2={stageAnchors.malukupapua.sx - 18}
                  y2={394}
                  stroke="#F59E0B"
                  strokeWidth="1.4"
                  opacity="0.85"
                />
                <circle
                  cx={stageAnchors.malukupapua.sx - 18}
                  cy={stageAnchors.malukupapua.sy + 2}
                  r="3.5"
                  fill="#FDE68A"
                />
                <rect
                  x={stageAnchors.malukupapua.sx - 92}
                  y={394}
                  width="148"
                  height="42"
                  rx="10"
                  fill="#191309"
                  fillOpacity="0.92"
                  stroke="#D97706"
                  strokeWidth="1.2"
                />
                <text
                  x={stageAnchors.malukupapua.sx - 18}
                  y={420}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="12.5"
                  fontWeight="700"
                >
                  Maluku &amp; Papua ({regionStats.malukupapua.outlet})
                </text>
              </g>

              {/* Hub badge over top city */}
              <g transform={`translate(${topCityCoord.sx}, ${topCityCoord.sy - 56})`}>
                <rect
                  x="-68"
                  y="0"
                  width="136"
                  height="44"
                  rx="10"
                  fill="#081611"
                  fillOpacity="0.95"
                  stroke="#34D399"
                  strokeWidth="1.3"
                />
                <text x="0" y="18" textAnchor="middle" fill="#FFFFFF" fontSize="11.5" fontWeight="700">
                  Pusat: {topCityLabel}
                </text>
                <text x="0" y="34" textAnchor="middle" fill="#6EE7B7" fontSize="10.5">
                  {jawaPct}% Outlet · {fmtCompact(totalPcs)} PCS
                </text>
              </g>
            </g>
          )}
        </svg>

        {/* Legend strip at bottom */}
        <div className="relative z-10 px-4 sm:px-6 pt-2 flex flex-wrap items-center justify-between gap-3 text-[11px] text-emerald-100/75">
          {mode === 'sebaran' ? (
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#14B8A6]" />
                Pulau Jawa (Utama)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#F59E0B]" />
                Luar Pulau (Aktif)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#A15A1C]" />
                Luar Pulau (Potensi)
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" />
                Kuat (≥20 outlet)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#F59E0B]" />
                Terisi Awal (1–19)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#243B32] border border-[#3D5B4E]" />
                Belum Tergarap ({38 - coveredProvCount} prov.)
              </span>
            </div>
          )}
          <span className="text-emerald-200/60">
            Klik provinsi aktif untuk mengangkat & melihat detail wilayah
          </span>
        </div>

        {/* Click-to-inspect Selected Province Executive Card */}
        {selectedProvShape && selectedAgg && selectedAgg.outlet > 0 && (
          <div className="relative z-10 mx-4 sm:mx-6 mt-3 rounded-xl bg-[#0B1914]/95 border border-emerald-400/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
              <div>
                <p className="text-[10px] text-emerald-300/80 uppercase tracking-wide font-semibold">
                  Provinsi Terpilih
                </p>
                <p className="font-display text-sm font-bold text-white">
                  {selectedProvShape.name}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-emerald-200/70">Outlet Aktif</p>
                <p className="font-num font-bold text-white">
                  {fmtInt(selectedAgg.outlet)}
                  {selectedAgg.outletResmi > 0 ? ` / ${fmtInt(selectedAgg.outletResmi)}` : ''}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-emerald-200/70">Volume</p>
                <p className="font-num font-bold text-[#6EE7B7]">
                  {unit === 'karton'
                    ? `${fmtDec(selectedAgg.karton, 1)} ${suffix}`
                    : `${fmtCompact(selectedAgg.pcs)} ${suffix}`}
                </p>
              </div>
              {selectedAgg.outletResmi > 0 && (
                <div>
                  <p className="text-[10px] text-emerald-200/70">Cakupan</p>
                  <p className="font-num font-bold text-amber-300">
                    {fmtPct((selectedAgg.outlet / selectedAgg.outletResmi) * 100, 1)}
                  </p>
                </div>
              )}
              <div>
                <p className="text-[10px] text-emerald-200/70">Repeat Order</p>
                <p className="font-num font-bold text-white">
                  {fmtInt(selectedAgg.repeat)} ({selectedAgg.outlet > 0 ? fmtPct((selectedAgg.repeat / selectedAgg.outlet) * 100, 0) : '0%'})
                </p>
              </div>
              <div>
                <p className="text-[10px] text-emerald-200/70">Kota Terkuat</p>
                <p className="font-bold text-white">{selectedAgg.topCity}</p>
              </div>
            </div>
            {onSelectProvince && (
              <button
                type="button"
                onClick={() => onSelectProvince('all')}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Tampilkan Semua
              </button>
            )}
          </div>
        )}
      </div>

      {/* Dynamic Hover Tooltip */}
      {hoveredProv && (
        <div
          className="pointer-events-none absolute z-30 w-52 rounded-xl bg-[#0B1712]/95 border border-emerald-400/35 px-3.5 py-2.5 shadow-2xl backdrop-blur-sm text-xs"
          style={{
            left: `min(calc(100% - 220px), ${Math.max(12, pointer.x + 14)}px)`,
            top: `${Math.max(12, pointer.y - 10)}px`,
          }}
        >
          <p className="font-display font-bold text-white text-[13px] leading-tight">
            {hoveredProv.shortName}
          </p>
          {hoveredAgg && hoveredAgg.outlet > 0 ? (
            <div className="mt-1.5 space-y-1 text-emerald-100/85 tabular-nums">
              <div className="flex justify-between">
                <span className="text-emerald-200/65">Outlet aktif</span>
                <span className="font-num font-semibold text-white">
                  {fmtInt(hoveredAgg.outlet)}
                  {hoveredAgg.outletResmi > 0 ? ` / ${fmtInt(hoveredAgg.outletResmi)}` : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-emerald-200/65">Volume</span>
                <span className="font-num font-semibold text-[#6EE7B7]">
                  {unit === 'karton'
                    ? `${fmtDec(hoveredAgg.karton, 1)} ${suffix}`
                    : `${fmtCompact(hoveredAgg.pcs)} ${suffix}`}
                </span>
              </div>
              {hoveredAgg.outletResmi > 0 && (
                <div className="flex justify-between">
                  <span className="text-emerald-200/65">Cakupan</span>
                  <span className="font-num font-semibold text-amber-300">
                    {fmtPct((hoveredAgg.outlet / hoveredAgg.outletResmi) * 100, 1)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-emerald-200/65">Kota utama</span>
                <span className="font-medium text-white truncate max-w-[100px]">
                  {hoveredAgg.topCity}
                </span>
              </div>
            </div>
          ) : (
            <p className="mt-1 text-emerald-200/60">Belum ada transaksi PDU terhubung</p>
          )}
        </div>
      )}
    </section>
  );
}
