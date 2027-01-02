import { useMemo, useState } from 'react';
import {
  CITY_PINS,
  INDONESIA_PROVINCES,
  IslandRegion,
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
  scopeLabel?: string;
}

type MapMode = 'sebaran' | 'status';

interface ProvinceAgg {
  outlet: number;
  outletResmi: number;
  resmiOutletCovered: number;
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
  if (s === 'dki' || s.includes('jakarta')) return 'dki jakarta';
  if (s === 'ntb' || s.includes('nusa tenggara barat')) return 'nusa tenggara barat';
  if (s === 'ntt' || s.includes('nusa tenggara timur')) return 'nusa tenggara timur';
  if (s.includes('bangka') || s === 'babel') return 'kepulauan bangka belitung';
  if (s.includes('kepulauan riau') || s === 'kepri') return 'kepulauan riau';
  if (s === 'sumut' || s.includes('sumatera utara')) return 'sumatera utara';
  if (s === 'sumbar' || s.includes('sumatera barat')) return 'sumatera barat';
  if (s === 'sumsel' || s.includes('sumatera selatan')) return 'sumatera selatan';
  if (s === 'kalbar' || s.includes('kalimantan barat')) return 'kalimantan barat';
  if (s === 'kalteng' || s.includes('kalimantan tengah')) return 'kalimantan tengah';
  if (s === 'kalsel' || s.includes('kalimantan selatan')) return 'kalimantan selatan';
  if (s === 'kaltim' || s.includes('kalimantan timur')) return 'kalimantan timur';
  if (s === 'kalut' || s.includes('kalimantan utara')) return 'kalimantan utara';
  if (s === 'sulsel' || s.includes('sulawesi selatan')) return 'sulawesi selatan';
  if (s === 'sulbar' || s.includes('sulawesi barat')) return 'sulawesi barat';
  if (s === 'sulteng' || s.includes('sulawesi tengah')) return 'sulawesi tengah';
  if (s === 'sultra' || s.includes('sulawesi tenggara')) return 'sulawesi tenggara';
  if (s === 'sulut' || s.includes('sulawesi utara')) return 'sulawesi utara';
  if (s === 'malut' || s.includes('maluku utara')) return 'maluku utara';
  return s;
}

const STAGE_W = 1120;
const STAGE_H = 490;
const MAP_OFFSET_X = 68;
const MAP_OFFSET_Y = 128;
const SCALE_X = 0.985;
const SCALE_Y = 0.78;
const EXTRUDE_LAYERS = 10;
const EXTRUDE_DX = 0.25;
const EXTRUDE_DY = 1.65;

function toStage(x: number, y: number): { sx: number; sy: number } {
  return {
    sx: MAP_OFFSET_X + x * SCALE_X,
    sy: MAP_OFFSET_Y + y * SCALE_Y,
  };
}

export default function IndonesiaMap3D({
  cities,
  unit,
  selectedProvince = 'all',
  onSelectProvince,
  scopeLabel,
}: IndonesiaMap3DProps) {
  const [mode, setMode] = useState<MapMode>('sebaran');
  const [hoveredProv, setHoveredProv] = useState<ProvinceShape | null>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const suffix = unitSuffix(unit);

  const {
    provStats,
    regionStats,
    subRegionStats,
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
        resmiOutletCovered: 0,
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
      if (c.outletResmi > 0) {
        existing.resmiOutletCovered += c.totalOutlet;
      }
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

    const subStats = {
      maluku: { outlet: 0, provCovered: 0 },
      malukuUtara: { outlet: 0, provCovered: 0 },
      papua: { outlet: 0, provCovered: 0 },
      ntt: { outlet: 0, provCovered: 0 },
      baliNtb: { outlet: 0, provCovered: 0 },
    };

    let covered = 0;
    let bestProv = '';
    let bestProvOutlet = -1;

    for (const p of INDONESIA_PROVINCES) {
      const agg = pMap.get(normalizeProvName(p.name));
      if (agg && (agg.outlet > 0 || agg.pcs > 0)) {
        covered += 1;
        const rs = rStats[p.region];
        rs.outlet += agg.outlet;
        rs.pcs += agg.pcs;
        rs.karton = Number((rs.karton + agg.karton).toFixed(2));
        rs.provCovered += 1;

        if (p.id === 'maluku') {
          subStats.maluku.outlet += agg.outlet;
          subStats.maluku.provCovered += 1;
        } else if (p.id === 'maluku-utara') {
          subStats.malukuUtara.outlet += agg.outlet;
          subStats.malukuUtara.provCovered += 1;
        } else if (p.id.startsWith('papua')) {
          subStats.papua.outlet += agg.outlet;
          subStats.papua.provCovered += 1;
        } else if (p.id === 'nusa-tenggara-timur') {
          subStats.ntt.outlet += agg.outlet;
          subStats.ntt.provCovered += 1;
        } else if (p.id === 'bali' || p.id === 'nusa-tenggara-barat') {
          subStats.baliNtb.outlet += agg.outlet;
          subStats.baliNtb.provCovered += 1;
        }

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

    const surabaya = CITY_PINS.find((c) => c.label === 'Surabaya');
    const hub = surabaya ? toStage(surabaya.x, surabaya.y) : toStage(REGION_ANCHORS.jawa.x, REGION_ANCHORS.jawa.y);

    const topCityObj = [...cities].sort((a, b) => b.totalPcs - a.totalPcs)[0];
    const cityLabel = topCityObj
      ? `${topCityObj.kota.charAt(0).toUpperCase()}${topCityObj.kota.slice(1).toLowerCase()}`
      : 'Surabaya';

    return {
      provStats: pMap,
      regionStats: rStats,
      subRegionStats: subStats,
      jawaOutlets: jOut,
      luarOutlets: Math.max(0, totalOut - jOut),
      totalOutlets: totalOut,
      totalPcs: totalP,
      coveredProvCount: covered,
      topProvName: bestProv || 'Jawa Timur',
      topCityLabel: cityLabel,
      topCityCoord: hub,
    };
  }, [cities]);

  const jawaPct = totalOutlets > 0 ? Math.round((jawaOutlets / totalOutlets) * 100) : 0;
  const luarPct = totalOutlets > 0 ? 100 - jawaPct : 0;
  const normalizedSelectedProv =
    selectedProvince === 'all' ? '' : normalizeProvName(selectedProvince);

  // Restored 3D palette: vibrant green (Utama/Kuat), golden yellow (Aktif/Terisi Awal), true red (Belum Ada Penjualan)
  const getProvinceColors = (p: ProvinceShape, agg: ProvinceAgg | undefined) => {
    const hasData = Boolean(agg && (agg.outlet > 0 || agg.pcs > 0));
    const isSelected =
      normalizedSelectedProv !== '' &&
      normalizeProvName(p.name) === normalizedSelectedProv;
    const isTop = p.name === topProvName && hasData;

    if (isSelected && hasData) {
      return {
        top: '#FEFCE8',
        wall: '#B45309',
        wallDeep: '#78350F',
        stroke: '#FFFFFF',
      };
    }

    if (mode === 'status') {
      if (agg && agg.outlet >= 20) {
        return {
          top: '#22C55E',
          wall: '#15803D',
          wallDeep: '#0B4D25',
          stroke: 'rgba(220,252,231,0.68)',
        };
      }
      if (hasData) {
        return {
          top: '#FACC15',
          wall: '#CA8A04',
          wallDeep: '#713F12',
          stroke: 'rgba(254,249,195,0.62)',
        };
      }
      return {
        top: '#EF4444',
        wall: '#991B1B',
        wallDeep: '#6B1212',
        stroke: 'rgba(255,255,255,0.5)',
      };
    }

    if (hasData) {
      if (isTop) {
        return {
          top: '#22C55E',
          wall: '#15803D',
          wallDeep: '#0B4D25',
          stroke: 'rgba(220,252,231,0.72)',
        };
      }
      return {
        top: '#FACC15',
        wall: '#CA8A04',
        wallDeep: '#713F12',
        stroke: 'rgba(254,249,195,0.62)',
      };
    }

    return {
      top: '#EF4444',
      wall: '#991B1B',
      wallDeep: '#6B1212',
      stroke: 'rgba(255,255,255,0.48)',
    };
  };

  const hoveredAgg = hoveredProv ? provStats.get(normalizeProvName(hoveredProv.name)) : undefined;
  const selectedProvShape =
    normalizedSelectedProv !== ''
      ? INDONESIA_PROVINCES.find((p) => normalizeProvName(p.name) === normalizedSelectedProv) || null
      : null;
  const selectedAgg =
    normalizedSelectedProv !== '' ? provStats.get(normalizedSelectedProv) : undefined;

  const stageAnchors = useMemo(
    () => ({
      sumatera: toStage(REGION_ANCHORS.sumatera.x, REGION_ANCHORS.sumatera.y),
      jawa: toStage(REGION_ANCHORS.jawa.x, REGION_ANCHORS.jawa.y),
      kalimantan: toStage(REGION_ANCHORS.kalimantan.x, REGION_ANCHORS.kalimantan.y),
      sulawesi: toStage(REGION_ANCHORS.sulawesi.x, REGION_ANCHORS.sulawesi.y),
      baliNtb: toStage(475, 298),
      ntt: toStage(563.9, 299.4),
      malukuUtara: toStage(705.7, 121.6),
      maluku: toStage(735.6, 198.2),
      papua: toStage(882, 204),
    }),
    []
  );

  // Subtle city labels shown directly on the 3D archipelago
  const displayCities = useMemo(
    () =>
      CITY_PINS.filter((c) =>
        ['Medan', 'Palembang', 'Jakarta', 'Makassar', 'Manado', 'Jayapura'].includes(c.label)
      ),
    []
  );

  return (
    <section
      aria-label="Peta sebaran distribusi 3D Indonesia"
      className="relative overflow-hidden rounded-2xl border border-[#143628] bg-[#061812] text-white shadow-[0_18px_46px_rgba(3,14,10,0.42)]"
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        setPointer({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      }}
      onMouseLeave={() => setHoveredProv(null)}
    >
      {/* Header strip */}
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-4 px-5 pt-4 pb-2 sm:px-6">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white uppercase">
            {scopeLabel
              ? `Peta Sebaran Distribusi — ${scopeLabel}`
              : 'Peta Sebaran Distribusi Indonesia'}
          </h2>
          <p className="text-xs sm:text-sm text-[#9CB8AA] mt-0.5 tabular-nums">
            {fmtInt(totalOutlets)} toko aktif ({jawaPct}% Jawa vs {luarPct}% Luar Pulau ·{' '}
            {coveredProvCount}/38 provinsi terisi)
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-[#0C261D] border border-[#1C4535]">
          <button
            type="button"
            onClick={() => setMode('sebaran')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'sebaran'
                ? 'bg-[#10B981]/90 text-white shadow-sm'
                : 'text-[#9CB8AA] hover:text-white'
            }`}
          >
            Sebaran
          </button>
          <button
            type="button"
            onClick={() => setMode('status')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'status'
                ? 'bg-[#10B981]/90 text-white shadow-sm'
                : 'text-[#9CB8AA] hover:text-white'
            }`}
          >
            Status 38 Prov.
          </button>
        </div>
      </div>

      {/* 3D Extruded Indonesia SVG Stage */}
      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Peta 3D Indonesia 38 provinsi"
        >
          <defs>
            <radialGradient id="stageGlow3D" cx="50%" cy="54%" r="55%">
              <stop offset="0%" stopColor="#123D2D" stopOpacity="0.58" />
              <stop offset="65%" stopColor="#082018" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#05130E" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="topSheen3D" x1="0" y1="0" x2="0.2" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
              <stop offset="60%" stopColor="#FFFFFF" stopOpacity="0.0" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.16" />
            </linearGradient>
            <filter id="liftShadow3D" x="-10%" y="-10%" width="120%" height="130%">
              <feDropShadow dx="0" dy="7" stdDeviation="4" floodColor="#000000" floodOpacity="0.55" />
            </filter>
          </defs>

          {/* Subtle ambient stage glow & orbital ellipse */}
          <rect x="0" y="0" width={STAGE_W} height={STAGE_H} fill="url(#stageGlow3D)" />
          <ellipse
            cx={STAGE_W / 2 - 8}
            cy={STAGE_H / 2 + 12}
            rx={510}
            ry={148}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />

          {/* Stacked 3D extrusion walls for all 38 provinces (back to front) */}
          <g className="pointer-events-none">
            {Array.from({ length: EXTRUDE_LAYERS }, (_, idx) => {
              const step = EXTRUDE_LAYERS - idx;
              const ox = MAP_OFFSET_X + step * EXTRUDE_DX;
              const oy = MAP_OFFSET_Y + step * EXTRUDE_DY;
              const isDeep = step >= EXTRUDE_LAYERS - 3;
              return (
                <g
                  key={`ext-${step}`}
                  transform={`translate(${ox}, ${oy}) scale(${SCALE_X}, ${SCALE_Y})`}
                >
                  {INDONESIA_PROVINCES.map((p) => {
                    const agg = provStats.get(normalizeProvName(p.name));
                    const colors = getProvinceColors(p, agg);
                    return (
                      <path
                        key={`w-${step}-${p.id}`}
                        d={p.d}
                        fill={isDeep ? colors.wallDeep : colors.wall}
                        stroke={isDeep ? 'rgba(0,0,0,0.35)' : 'rgba(0,0,0,0.18)'}
                        strokeWidth="0.6"
                      />
                    );
                  })}
                </g>
              );
            })}
          </g>

          {/* Interactive Top Faces */}
          <g transform={`translate(${MAP_OFFSET_X}, ${MAP_OFFSET_Y}) scale(${SCALE_X}, ${SCALE_Y})`}>
            {INDONESIA_PROVINCES.map((p) => {
              const agg = provStats.get(normalizeProvName(p.name));
              const colors = getProvinceColors(p, agg);
              const isHovered = hoveredProv?.id === p.id;
              const isSelected =
                normalizedSelectedProv !== '' &&
                normalizeProvName(p.name) === normalizedSelectedProv;
              const clickable = Boolean(agg && agg.outlet > 0 && onSelectProvince);
              const liftY = isSelected ? -9 : isHovered && clickable ? -4 : 0;

              return (
                <g
                  key={`top-${p.id}`}
                  style={{
                    transform: `translateY(${liftY}px)`,
                    transition: 'transform 160ms ease, filter 160ms ease',
                  }}
                  filter={isSelected ? 'url(#liftShadow3D)' : undefined}
                >
                  <path
                    d={p.d}
                    fill={colors.top}
                    stroke={isHovered || isSelected ? '#FFFFFF' : colors.stroke}
                    strokeWidth={isSelected ? 2 : isHovered ? 1.5 : 0.75}
                    strokeLinejoin="round"
                    className={clickable ? 'cursor-pointer' : 'cursor-default'}
                    style={{
                      filter: isHovered && !isSelected ? 'brightness(1.12)' : undefined,
                    }}
                    onMouseEnter={() => setHoveredProv(p)}
                    onMouseLeave={() => setHoveredProv(null)}
                    onClick={() => {
                      if (!onSelectProvince) return;
                      if (!agg || agg.outlet === 0) return;
                      onSelectProvince(isSelected ? 'all' : agg.rawProvName);
                    }}
                  />
                  {/* Soft specular relief sheen */}
                  <path
                    d={p.d}
                    fill="url(#topSheen3D)"
                    className="pointer-events-none"
                  />
                </g>
              );
            })}
          </g>

          {/* Subtle white city labels directly on the 3D map */}
          <g className="pointer-events-none">
            {displayCities.map((city) => {
              const { sx, sy } = toStage(city.x, city.y);
              return (
                <text
                  key={city.label}
                  x={sx}
                  y={sy - 6}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="11.5"
                  fontWeight="700"
                  paintOrder="stroke"
                  stroke="rgba(6,24,18,0.85)"
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                >
                  {city.label}
                </text>
              );
            })}
          </g>

          {/* Separated Callout Boxes (exact layout restored!) */}
          {mode === 'sebaran' && (() => {
            const GREEN = {
              bg: 'rgba(10, 34, 24, 0.88)',
              border: '#22C55E',
              line: '#22C55E',
              dot: '#4ADE80',
              sub: '#4ADE80',
            };
            const RED = {
              bg: 'rgba(38, 12, 14, 0.88)',
              border: '#EF4444',
              line: '#F87171',
              dot: '#FCA5A5',
              sub: '#FCA5A5',
            };
            const pick = (active: boolean) => (active ? GREEN : RED);

            const kalT = pick(regionStats.kalimantan.outlet > 0);
            const sulT = pick(regionStats.sulawesi.outlet > 0);
            const malUtT = pick(subRegionStats.malukuUtara.outlet > 0);
            const luarT = pick(luarOutlets > 0);
            const sumT = pick(regionStats.sumatera.outlet > 0);
            const jawaT = pick(jawaOutlets > 0);
            const baliNtbT = pick(subRegionStats.baliNtb.outlet > 0);
            const nttT = pick(subRegionStats.ntt.outlet > 0);
            const malT = pick(subRegionStats.maluku.outlet > 0);
            const papT = pick(subRegionStats.papua.outlet > 0);

            return (
              <g className="pointer-events-none">
                {/* Kalimantan */}
                <line x1={stageAnchors.kalimantan.sx} y1={stageAnchors.kalimantan.sy} x2={455} y2={114} stroke={kalT.line} strokeWidth="1.4" />
                <circle cx={stageAnchors.kalimantan.sx} cy={stageAnchors.kalimantan.sy} r="3.6" fill={kalT.dot} />
                <g transform="translate(385, 56)">
                  <rect width="140" height="58" rx="9" fill={kalT.bg} stroke={kalT.border} strokeWidth="1.4" />
                  <text x="70" y="25" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="800">
                    Kalimantan ({fmtInt(regionStats.kalimantan.outlet)})
                  </text>
                  <text x="70" y="43" textAnchor="middle" fill={kalT.sub} fontSize="10.8" fontWeight="600">
                    {regionStats.kalimantan.provCovered}/5 Prov. Terisi
                  </text>
                </g>

                {/* Sulawesi */}
                <line x1={stageAnchors.sulawesi.sx} y1={stageAnchors.sulawesi.sy} x2={606} y2={114} stroke={sulT.line} strokeWidth="1.4" />
                <circle cx={stageAnchors.sulawesi.sx} cy={stageAnchors.sulawesi.sy} r="3.6" fill={sulT.dot} />
                <g transform="translate(539, 56)">
                  <rect width="134" height="58" rx="9" fill={sulT.bg} stroke={sulT.border} strokeWidth="1.4" />
                  <text x="67" y="25" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="800">
                    Sulawesi ({fmtInt(regionStats.sulawesi.outlet)})
                  </text>
                  <text x="67" y="43" textAnchor="middle" fill={sulT.sub} fontSize="10.8" fontWeight="600">
                    {regionStats.sulawesi.provCovered}/6 Prov. Terisi
                  </text>
                </g>

                {/* Maluku Utara */}
                <line x1={stageAnchors.malukuUtara.sx} y1={stageAnchors.malukuUtara.sy} x2={758} y2={114} stroke={malUtT.line} strokeWidth="1.4" />
                <circle cx={stageAnchors.malukuUtara.sx} cy={stageAnchors.malukuUtara.sy} r="3.6" fill={malUtT.dot} />
                <g transform="translate(688, 56)">
                  <rect width="140" height="58" rx="9" fill={malUtT.bg} stroke={malUtT.border} strokeWidth="1.4" />
                  <text x="70" y="25" textAnchor="middle" fill="#FFFFFF" fontSize="12.5" fontWeight="800">
                    Maluku Utara ({fmtInt(subRegionStats.malukuUtara.outlet)})
                  </text>
                  <text x="70" y="43" textAnchor="middle" fill={malUtT.sub} fontSize="10.8" fontWeight="600">
                    {subRegionStats.malukuUtara.provCovered}/1 Prov. Terisi
                  </text>
                </g>

                {/* Luar Pulau % */}
                <line x1={stageAnchors.papua.sx} y1={stageAnchors.papua.sy - 6} x2={934} y2={122} stroke={luarT.line} strokeWidth="1.5" />
                <circle cx={stageAnchors.papua.sx} cy={stageAnchors.papua.sy - 6} r="3.6" fill={luarT.dot} />
                <g transform="translate(866, 40)">
                  <rect width="136" height="82" rx="10" fill={luarT.bg} stroke={luarT.border} strokeWidth="1.6" />
                  <text x="68" y="32" textAnchor="middle" fill={luarT.sub} fontSize="24" fontWeight="800">
                    {luarPct}%
                  </text>
                  <text x="68" y="50" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontWeight="800" letterSpacing="0.06em">
                    LUAR PULAU
                  </text>
                  <text x="68" y="67" textAnchor="middle" fill="#B8D4C5" fontSize="10.5" fontWeight="600">
                    ({fmtInt(luarOutlets)} Outlet)
                  </text>
                </g>

                {/* Pusat callout near Surabaya */}
                <g transform={`translate(${topCityCoord.sx}, ${topCityCoord.sy - 56})`}>
                  <line x1="0" y1="45" x2="0" y2="57" stroke="#22C55E" strokeWidth="1.4" />
                  <circle cx="0" cy="57" r="3.2" fill="#4ADE80" />
                  <rect
                    x="-78"
                    y="0"
                    width="156"
                    height="45"
                    rx="9"
                    fill="rgba(10,34,24,0.92)"
                    stroke="#22C55E"
                    strokeWidth="1.4"
                  />
                  <text x="0" y="19" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="800">
                    Pusat: {topCityLabel}
                  </text>
                  <text x="0" y="35" textAnchor="middle" fill="#4ADE80" fontSize="10.2" fontWeight="700">
                    {jawaPct}% Outlet · {fmtCompact(totalPcs)} PCS
                  </text>
                </g>

                {/* Sumatera */}
                <line x1={stageAnchors.sumatera.sx} y1={stageAnchors.sumatera.sy} x2={228} y2={402} stroke={sumT.line} strokeWidth="1.4" />
                <circle cx={stageAnchors.sumatera.sx} cy={stageAnchors.sumatera.sy} r="3.6" fill={sumT.dot} />
                <g transform="translate(160, 402)">
                  <rect width="136" height="44" rx="9" fill={sumT.bg} stroke={sumT.border} strokeWidth="1.4" />
                  <text x="68" y="27" textAnchor="middle" fill="#FFFFFF" fontSize="12.5" fontWeight="800">
                    Sumatera ({fmtInt(regionStats.sumatera.outlet)})
                  </text>
                </g>

                {/* Pulau Jawa % */}
                <line x1={stageAnchors.jawa.sx} y1={stageAnchors.jawa.sy} x2={382} y2={394} stroke={jawaT.line} strokeWidth="1.5" />
                <circle cx={stageAnchors.jawa.sx} cy={stageAnchors.jawa.sy} r="3.6" fill={jawaT.dot} />
                <g transform="translate(314, 394)">
                  <rect width="136" height="82" rx="10" fill={jawaT.bg} stroke={jawaT.border} strokeWidth="1.6" />
                  <text x="68" y="32" textAnchor="middle" fill={jawaT.sub} fontSize="24" fontWeight="800">
                    {jawaPct}%
                  </text>
                  <text x="68" y="50" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontWeight="800" letterSpacing="0.06em">
                    PULAU JAWA
                  </text>
                  <text x="68" y="67" textAnchor="middle" fill="#B8D4C5" fontSize="10.5" fontWeight="600">
                    ({fmtInt(jawaOutlets)} Outlet)
                  </text>
                </g>

                {/* Bali–NTB */}
                <line x1={stageAnchors.baliNtb.sx} y1={stageAnchors.baliNtb.sy} x2={528} y2={402} stroke={baliNtbT.line} strokeWidth="1.4" />
                <circle cx={stageAnchors.baliNtb.sx} cy={stageAnchors.baliNtb.sy} r="3.6" fill={baliNtbT.dot} />
                <g transform="translate(469, 402)">
                  <rect width="118" height="44" rx="9" fill={baliNtbT.bg} stroke={baliNtbT.border} strokeWidth="1.4" />
                  <text x="59" y="27" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="800">
                    Bali–NTB ({fmtInt(subRegionStats.baliNtb.outlet)})
                  </text>
                </g>

                {/* NTT */}
                <line x1={stageAnchors.ntt.sx} y1={stageAnchors.ntt.sy} x2={656} y2={402} stroke={nttT.line} strokeWidth="1.4" />
                <circle cx={stageAnchors.ntt.sx} cy={stageAnchors.ntt.sy} r="3.6" fill={nttT.dot} />
                <g transform="translate(604, 402)">
                  <rect width="104" height="44" rx="9" fill={nttT.bg} stroke={nttT.border} strokeWidth="1.4" />
                  <text x="52" y="27" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="800">
                    NTT ({fmtInt(subRegionStats.ntt.outlet)})
                  </text>
                </g>

                {/* Maluku */}
                <line x1={stageAnchors.maluku.sx} y1={stageAnchors.maluku.sy} x2={785} y2={402} stroke={malT.line} strokeWidth="1.4" />
                <circle cx={stageAnchors.maluku.sx} cy={stageAnchors.maluku.sy} r="3.6" fill={malT.dot} />
                <g transform="translate(725, 402)">
                  <rect width="120" height="44" rx="9" fill={malT.bg} stroke={malT.border} strokeWidth="1.4" />
                  <text x="60" y="27" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="800">
                    Maluku ({fmtInt(subRegionStats.maluku.outlet)})
                  </text>
                </g>

                {/* Papua */}
                <line x1={stageAnchors.papua.sx} y1={stageAnchors.papua.sy + 14} x2={934} y2={402} stroke={papT.line} strokeWidth="1.4" />
                <circle cx={stageAnchors.papua.sx} cy={stageAnchors.papua.sy + 14} r="3.6" fill={papT.dot} />
                <g transform="translate(866, 402)">
                  <rect width="136" height="58" rx="9" fill={papT.bg} stroke={papT.border} strokeWidth="1.4" />
                  <text x="68" y="25" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="800">
                    Papua ({fmtInt(subRegionStats.papua.outlet)})
                  </text>
                  <text x="68" y="43" textAnchor="middle" fill={papT.sub} fontSize="10.8" fontWeight="600">
                    {subRegionStats.papua.provCovered}/6 Prov. Terisi
                  </text>
                </g>
              </g>
            );
          })()}
        </svg>

        {/* Legend Strip */}
        <div className="px-4 sm:px-6 pb-3.5 flex flex-wrap items-center justify-between gap-3 text-[11px] font-medium text-[#9CB8AA]">
          {mode === 'sebaran' ? (
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#22C55E]" />
                Utama (Outlet Terbanyak)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FACC15]" />
                Aktif (Ada Penjualan)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444]" />
                Belum Ada Penjualan ({38 - coveredProvCount} prov.)
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#22C55E]" />
                Kuat (≥20 outlet)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FACC15]" />
                Terisi Awal (1–19)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444]" />
                Belum Tergarap ({38 - coveredProvCount} prov.)
              </span>
            </div>
          )}
          <span className="text-[#7FA191]">
            Klik provinsi aktif untuk mengangkat & melihat detail wilayah
          </span>
        </div>

        {/* Selected Province Quick Strip */}
        {selectedProvShape && selectedAgg && selectedAgg.outlet > 0 && (
          <div className="mx-4 sm:mx-6 mb-4 px-4 py-3 rounded-xl bg-[#0B261C] border border-[#1E5C43] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
              <div>
                <p className="text-[10px] text-[#4ADE80] uppercase tracking-wide font-semibold">
                  Provinsi Terpilih
                </p>
                <p className="font-display text-sm font-bold text-white">
                  {selectedProvShape.name}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-[#8FB1A1]">Outlet Aktif</p>
                <p className="font-num font-bold text-white">
                  {fmtInt(selectedAgg.outlet)}
                  {selectedAgg.outletResmi > 0
                    ? ` (${fmtInt(selectedAgg.resmiOutletCovered)} / ${fmtInt(selectedAgg.outletResmi)} resmi)`
                    : ''}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-[#8FB1A1]">Volume</p>
                <p className="font-num font-bold text-[#4ADE80]">
                  {unit === 'karton'
                    ? `${fmtDec(selectedAgg.karton, 1)} ${suffix}`
                    : `${fmtCompact(selectedAgg.pcs)} ${suffix}`}
                </p>
              </div>
              {selectedAgg.outletResmi > 0 && (
                <div>
                  <p className="text-[10px] text-[#8FB1A1]">
                    {selectedAgg.resmiOutletCovered !== selectedAgg.outlet
                      ? 'Cakupan (Ber-Master)'
                      : 'Cakupan'}
                  </p>
                  <p className="font-num font-bold text-[#FACC15]">
                    {fmtPct((selectedAgg.resmiOutletCovered / selectedAgg.outletResmi) * 100, 1)}
                  </p>
                </div>
              )}
              <div>
                <p className="text-[10px] text-[#8FB1A1]">Repeat Order</p>
                <p className="font-num font-bold text-white">
                  {fmtInt(selectedAgg.repeat)} (
                  {selectedAgg.outlet > 0
                    ? fmtPct((selectedAgg.repeat / selectedAgg.outlet) * 100, 0)
                    : '0%'}
                  )
                </p>
              </div>
              <div>
                <p className="text-[10px] text-[#8FB1A1]">Kota Terkuat</p>
                <p className="font-bold text-white">{selectedAgg.topCity}</p>
              </div>
            </div>
            {onSelectProvince && (
              <button
                type="button"
                onClick={() => onSelectProvince('all')}
                className="px-3.5 py-1.5 rounded-lg bg-[#143D2E] hover:bg-[#1A523E] border border-[#2C7A59] text-white font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Tampilkan Semua
              </button>
            )}
          </div>
        )}
      </div>

      {/* Hover Tooltip */}
      {hoveredProv && (
        <div
          className="pointer-events-none absolute z-30 w-52 rounded-xl bg-[#071D15]/95 border border-[#1E5C43] px-3.5 py-2.5 shadow-2xl backdrop-blur-sm text-xs text-white"
          style={{
            left: `min(calc(100% - 220px), ${Math.max(12, pointer.x + 14)}px)`,
            top: `${Math.max(12, pointer.y - 10)}px`,
          }}
        >
          <p className="font-display font-bold text-white text-[13px] leading-tight">
            {hoveredProv.shortName}
          </p>
          {hoveredAgg && hoveredAgg.outlet > 0 ? (
            <div className="mt-1.5 space-y-1 tabular-nums">
              <div className="flex justify-between gap-2">
                <span className="text-[#9CB8AA]">Outlet aktif</span>
                <span className="font-num font-bold text-white text-right">
                  {fmtInt(hoveredAgg.outlet)}
                  {hoveredAgg.outletResmi > 0
                    ? hoveredAgg.resmiOutletCovered !== hoveredAgg.outlet
                      ? ` (${fmtInt(hoveredAgg.resmiOutletCovered)}/${fmtInt(hoveredAgg.outletResmi)})`
                      : ` / ${fmtInt(hoveredAgg.outletResmi)}`
                    : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9CB8AA]">Volume</span>
                <span className="font-num font-bold text-[#4ADE80]">
                  {unit === 'karton'
                    ? `${fmtDec(hoveredAgg.karton, 1)} ${suffix}`
                    : `${fmtCompact(hoveredAgg.pcs)} ${suffix}`}
                </span>
              </div>
              {hoveredAgg.outletResmi > 0 && (
                <div className="flex justify-between">
                  <span className="text-[#9CB8AA]">
                    {hoveredAgg.resmiOutletCovered !== hoveredAgg.outlet
                      ? 'Cakupan Resmi'
                      : 'Cakupan'}
                  </span>
                  <span className="font-num font-bold text-[#FACC15]">
                    {fmtPct((hoveredAgg.resmiOutletCovered / hoveredAgg.outletResmi) * 100, 1)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-[#9CB8AA]">Kota utama</span>
                <span className="font-semibold text-white truncate max-w-[100px]">
                  {hoveredAgg.topCity}
                </span>
              </div>
            </div>
          ) : (
            <p className="mt-1 font-semibold text-[#FCA5A5]">Belum ada penjualan / distributor</p>
          )}
        </div>
      )}
    </section>
  );
}
