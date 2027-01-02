import { useMemo, useState } from 'react';
import { ArrowLeft, MapPin, ZoomIn } from 'lucide-react';
import {
  INDONESIA_PROVINCES,
  ProvinceShape,
} from '../data/indonesiaMapData';
import { HIGH_RES_PROVINCE_PATHS } from '../data/atlasHighResGeo';
import {
  LAT_MAX,
  LAT_SCALE,
  LNG_MIN,
  LNG_SCALE,
  formatCityDisplay,
  resolveCityMapPoint,
} from '../data/indonesiaCityCoords';
import { CityCoverageRow, DisplayUnit } from '../types/data';
import { fmtCompact, fmtDec, fmtInt, fmtPct, unitSuffix } from '../lib/format';

interface DistributorFocusMap3DProps {
  scopeLabel: string;
  cities: CityCoverageRow[];
  unit: DisplayUnit;
  selectedProvince: string;
  onSelectProvince: (provName: string) => void;
}

interface Pt {
  x: number;
  y: number;
}

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface ResolvedCityPin {
  key: string;
  row: CityCoverageRow;
  displayName: string;
  provKey: string;
  x: number;
  y: number;
  exact: boolean;
  fill: string;
  hoverFill: string;
  textTone: string;
  statusLabel: string;
}

interface VoronoiCell {
  pin: ResolvedCityPin;
  poly: Pt[];
  pathD: string;
  labelPt: Pt;
  area: number;
}

interface ProvinceLandData {
  shape: ProvinceShape;
  provKey: string;
  fullPathD: string;
  land: {
    bounds: Bounds;
    mainPathD: string;
    rings: Pt[][];
  };
}

interface ProvinceSliceGroup {
  data: ProvinceLandData;
  pins: ResolvedCityPin[];
  cells: VoronoiCell[];
}

function getHighResPath(shape: ProvinceShape): string {
  return HIGH_RES_PROVINCE_PATHS[shape.id] ?? shape.d;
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

function parseMainLand(d: string, keepRatio = 0.04): {
  bounds: Bounds;
  mainPathD: string;
  rings: Pt[][];
} {
  const subPaths = d.split('Z').filter((seg) => seg.trim().length > 0);
  const parsed: { seg: string; ring: Pt[]; b: Bounds; area: number }[] = [];

  for (const seg of subPaths) {
    const nums = seg.match(/-?\d+(?:\.\d+)?/g);
    if (!nums || nums.length < 6) continue;
    const ring: Pt[] = [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < nums.length - 1; i += 2) {
      const x = Number(nums[i]);
      const y = Number(nums[i + 1]);
      ring.push({ x, y });
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const area = Math.max(0.01, (maxX - minX) * (maxY - minY));
    parsed.push({ seg: `${seg.trim()}Z`, ring, b: { minX, minY, maxX, maxY }, area });
  }

  if (parsed.length === 0) {
    return {
      bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 },
      mainPathD: d,
      rings: [],
    };
  }

  const maxArea = Math.max(...parsed.map((s) => s.area));
  const kept = parsed.filter((s) => s.area >= maxArea * keepRatio);
  const useList = kept.length > 0 ? kept : parsed;

  return {
    bounds: {
      minX: Math.min(...useList.map((s) => s.b.minX)),
      minY: Math.min(...useList.map((s) => s.b.minY)),
      maxX: Math.max(...useList.map((s) => s.b.maxX)),
      maxY: Math.max(...useList.map((s) => s.b.maxY)),
    },
    mainPathD: useList.map((s) => s.seg).join(''),
    rings: useList.map((s) => s.ring),
  };
}

function pointInRing(pt: Pt, ring: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const yi = ring[i].y;
    const xj = ring[j].x;
    const yj = ring[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInRings(pt: Pt, rings: Pt[][]): boolean {
  for (const ring of rings) {
    if (pointInRing(pt, ring)) return true;
  }
  return false;
}

function getCityColorInfo(pct: number | null): {
  fill: string;
  hoverFill: string;
  textTone: string;
  label: string;
} {
  if (pct === null) {
    return {
      fill: '#94A3B8',
      hoverFill: '#64748B',
      textTone: '#1E293B',
      label: 'Luar Resmi',
    };
  }
  if (pct > 100) {
    return {
      fill: '#60A5FA',
      hoverFill: '#3B82F6',
      textTone: '#1E3A8A',
      label: '>100% Cek',
    };
  }
  if (pct >= 65) {
    return {
      fill: '#2EBD6B',
      hoverFill: '#22C55E',
      textTone: '#14532D',
      label: 'Kuat',
    };
  }
  if (pct >= 30) {
    return {
      fill: '#F4C94E',
      hoverFill: '#EAB308',
      textTone: '#713F12',
      label: 'Sedang',
    };
  }
  return {
    fill: '#E55A52',
    hoverFill: '#DC2626',
    textTone: '#7F1D1D',
    label: 'Rendah',
  };
}

// Slightly translucent fills so Encarta topographic relief shows gracefully through every city slice
function getSliceOpacity(pct: number | null): number {
  if (pct === null) return 0.72;
  if (pct < 30) return 0.68 + Math.min(0.18, (pct / 30) * 0.18);
  if (pct < 65) return 0.7 + Math.min(0.16, ((pct - 30) / 35) * 0.16);
  if (pct <= 100) return 0.72 + Math.min(0.16, ((pct - 65) / 35) * 0.16);
  return 0.8;
}

function expandViewBox(
  bounds: Bounds,
  padPct: number,
  targetAspect: number
): { vx: number; vy: number; vw: number; vh: number } {
  const rawW = Math.max(18, bounds.maxX - bounds.minX);
  const rawH = Math.max(12, bounds.maxY - bounds.minY);
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;

  let vw = rawW * (1 + padPct * 2);
  let vh = rawH * (1 + padPct * 2);

  if (vw / vh < targetAspect) {
    vw = vh * targetAspect;
  } else {
    vh = vw / targetAspect;
  }

  return { vx: cx - vw / 2, vy: cy - vh / 2, vw, vh };
}

function clipHalfPlane(poly: Pt[], a: Pt, b: Pt): Pt[] {
  if (poly.length === 0) return poly;
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const nx = b.x - a.x;
  const ny = b.y - a.y;

  const inside = (p: Pt) => (p.x - mx) * nx + (p.y - my) * ny <= 0;
  const intersect = (p1: Pt, p2: Pt): Pt => {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const denom = dx * nx + dy * ny;
    if (Math.abs(denom) < 1e-9) return p1;
    const t = ((mx - p1.x) * nx + (my - p1.y) * ny) / denom;
    return { x: p1.x + t * dx, y: p1.y + t * dy };
  };

  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const cIn = inside(curr);
    const pIn = inside(prev);
    if (cIn) {
      if (!pIn) out.push(intersect(prev, curr));
      out.push(curr);
    } else if (pIn) {
      out.push(intersect(prev, curr));
    }
  }
  return out;
}

function polygonAreaAndCentroid(poly: Pt[]): { area: number; centroid: Pt } {
  if (poly.length < 3) {
    return { area: 0, centroid: poly[0] ?? { x: 0, y: 0 } };
  }
  let doubleArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const cross = p.x * q.y - q.x * p.y;
    doubleArea += cross;
    cx += (p.x + q.x) * cross;
    cy += (p.y + q.y) * cross;
  }
  const area = Math.abs(doubleArea) / 2;
  if (Math.abs(doubleArea) < 1e-6) {
    const sx = poly.reduce((a, p) => a + p.x, 0) / poly.length;
    const sy = poly.reduce((a, p) => a + p.y, 0) / poly.length;
    return { area: 0, centroid: { x: sx, y: sy } };
  }
  return {
    area,
    centroid: { x: cx / (3 * doubleArea), y: cy / (3 * doubleArea) },
  };
}

function findInteriorLabelPoint(poly: Pt[], pin: Pt, rings: Pt[][]): Pt {
  if (poly.length < 3 || rings.length === 0) {
    return polygonAreaAndCentroid(poly).centroid;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  let sumX = 0;
  let sumY = 0;
  let count = 0;
  const steps = 10;
  for (let ix = 0; ix < steps; ix++) {
    const gx = minX + ((ix + 0.5) / steps) * (maxX - minX);
    for (let iy = 0; iy < steps; iy++) {
      const gy = minY + ((iy + 0.5) / steps) * (maxY - minY);
      const pt = { x: gx, y: gy };
      if (pointInRing(pt, poly) && pointInRings(pt, rings)) {
        sumX += gx;
        sumY += gy;
        count += 1;
      }
    }
  }
  if (count > 0) return { x: sumX / count, y: sumY / count };
  if (pointInRings(pin, rings)) return pin;
  return polygonAreaAndCentroid(poly).centroid;
}

function buildVoronoiCells(
  pins: ResolvedCityPin[],
  clipBox: Bounds,
  rings: Pt[][]
): VoronoiCell[] {
  const baseBox: Pt[] = [
    { x: clipBox.minX, y: clipBox.minY },
    { x: clipBox.maxX, y: clipBox.minY },
    { x: clipBox.maxX, y: clipBox.maxY },
    { x: clipBox.minX, y: clipBox.maxY },
  ];

  const sites: Pt[] = pins.map((p, idx) => ({
    x: p.x + Math.cos(idx * 2.1) * 0.02,
    y: p.y + Math.sin(idx * 2.1) * 0.02,
  }));

  return pins.map((pin, i) => {
    let poly = baseBox;
    for (let j = 0; j < sites.length; j++) {
      if (i === j) continue;
      poly = clipHalfPlane(poly, sites[i], sites[j]);
      if (poly.length === 0) break;
    }
    const pathD =
      poly.length >= 3
        ? `M${poly.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join('L')}Z`
        : '';
    const { area } = polygonAreaAndCentroid(poly);
    const labelPt = findInteriorLabelPoint(poly, pin, rings);
    return { pin, poly, pathD, labelPt, area };
  });
}

function splitMainClusterAndOutliers(
  provs: ProvinceShape[],
  provStats: Map<string, { outlet: number }>
): { mainProvs: ProvinceShape[]; outlierProvs: ProvinceShape[] } {
  if (provs.length <= 1) return { mainProvs: provs, outlierProvs: [] };
  const threshold = 115;
  const visited = new Set<string>();
  const clusters: ProvinceShape[][] = [];

  for (const start of provs) {
    if (visited.has(start.id)) continue;
    const queue = [start];
    const cluster: ProvinceShape[] = [];
    visited.add(start.id);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      cluster.push(curr);
      for (const next of provs) {
        if (visited.has(next.id)) continue;
        if (Math.hypot(curr.cx - next.cx, curr.cy - next.cy) <= threshold) {
          visited.add(next.id);
          queue.push(next);
        }
      }
    }
    clusters.push(cluster);
  }

  if (clusters.length <= 1) return { mainProvs: provs, outlierProvs: [] };

  clusters.sort((a, b) => {
    const outA = a.reduce((s, p) => s + (provStats.get(normalizeProvName(p.name))?.outlet ?? 0), 0);
    const outB = b.reduce((s, p) => s + (provStats.get(normalizeProvName(p.name))?.outlet ?? 0), 0);
    if (outB !== outA) return outB - outA;
    return b.length - a.length;
  });

  return { mainProvs: clusters[0], outlierProvs: clusters.slice(1).flat() };
}

// Authentic Encarta Atlas geographic context labels (real lat/lng!)
const ATLAS_GEO_LABELS: {
  text: string;
  lng: number;
  lat: number;
  kind: 'sea' | 'ocean' | 'country' | 'region';
  size?: number;
}[] = [
  { text: 'Java Sea', lng: 111.5, lat: -5.65, kind: 'sea', size: 11.5 },
  { text: 'Java Sea', lng: 108.4, lat: -5.3, kind: 'sea', size: 11 },
  { text: 'Bali Sea', lng: 115.6, lat: -7.55, kind: 'sea', size: 9.8 },
  { text: 'Flores Sea', lng: 119.2, lat: -7.4, kind: 'sea', size: 10 },
  { text: 'INDIAN OCEAN', lng: 110.2, lat: -9.3, kind: 'ocean', size: 12 },
  { text: 'INDIAN OCEAN', lng: 114.6, lat: -9.9, kind: 'ocean', size: 11.5 },
  { text: 'Banda Sea', lng: 127.8, lat: -5.2, kind: 'sea', size: 11 },
  { text: 'Makassar Strait', lng: 118.4, lat: -2.8, kind: 'sea', size: 10.5 },
  { text: 'INDONESIA', lng: 112.1, lat: -6.15, kind: 'country', size: 11.5 },
  { text: 'JAWA BARAT', lng: 107.6, lat: -6.9, kind: 'region', size: 9 },
  { text: 'DI YOGYAKARTA', lng: 110.42, lat: -7.95, kind: 'region', size: 7.4 },
  { text: 'LAMPUNG', lng: 105.2, lat: -4.9, kind: 'region', size: 9 },
  { text: 'SUMATRA', lng: 104.3, lat: -4.0, kind: 'region', size: 9.5 },
  { text: 'BORNEO', lng: 113.8, lat: -2.5, kind: 'region', size: 9.5 },
  { text: 'NTT', lng: 121.0, lat: -8.65, kind: 'region', size: 9 },
];

export default function DistributorFocusMap3D({
  scopeLabel,
  cities,
  unit,
  selectedProvince,
  onSelectProvince,
}: DistributorFocusMap3DProps) {
  const [hoveredCityKey, setHoveredCityKey] = useState<string | null>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const suffix = unitSuffix(unit);

  const normalizedSelected =
    selectedProvince === 'all' ? '' : normalizeProvName(selectedProvince);
  const isProvinceZoomed = normalizedSelected !== '';

  const {
    coveredProvinces,
    outlierProvs,
    provStats,
    topProvKey,
    totalOutlets,
    activeCities,
    visibleProvinces,
  } = useMemo(() => {
    const pMap = new Map<
      string,
      {
        rawName: string;
        outlet: number;
        outletResmi: number;
        resmiOutletCovered: number;
        pcs: number;
        cityCount: number;
      }
    >();

    for (const c of cities) {
      if (c.totalOutlet <= 0 && c.totalPcs <= 0 && c.outletResmi <= 0) continue;
      const key = normalizeProvName(c.provinsi);
      const ex = pMap.get(key) ?? {
        rawName: c.provinsi,
        outlet: 0,
        outletResmi: 0,
        resmiOutletCovered: 0,
        pcs: 0,
        cityCount: 0,
      };
      ex.outlet += c.totalOutlet;
      ex.outletResmi += c.outletResmi;
      if (c.outletResmi > 0) ex.resmiOutletCovered += c.totalOutlet;
      ex.pcs += c.totalPcs;
      ex.cityCount += 1;
      pMap.set(key, ex);
    }

    const covProvs: ProvinceShape[] = [];
    let bestKey = '';
    let bestOutlet = -1;
    let sumOutlet = 0;

    for (const p of INDONESIA_PROVINCES) {
      const k = normalizeProvName(p.name);
      const agg = pMap.get(k);
      if (agg && (agg.outlet > 0 || agg.pcs > 0)) {
        covProvs.push(p);
        sumOutlet += agg.outlet;
        if (agg.outlet > bestOutlet) {
          bestOutlet = agg.outlet;
          bestKey = k;
        }
      }
    }

    const { mainProvs: mp, outlierProvs: op } = splitMainClusterAndOutliers(covProvs, pMap);
    const visProvs =
      normalizedSelected !== ''
        ? covProvs.filter((p) => normalizeProvName(p.name) === normalizedSelected)
        : mp;
    const filtCities =
      normalizedSelected !== ''
        ? cities.filter((c) => normalizeProvName(c.provinsi) === normalizedSelected)
        : cities;

    return {
      coveredProvinces: covProvs,
      outlierProvs: op,
      provStats: pMap,
      topProvKey: bestKey,
      totalOutlets: sumOutlet,
      activeCities: filtCities,
      visibleProvinces: visProvs.length > 0 ? visProvs : covProvs,
    };
  }, [cities, normalizedSelected]);

  const cityPins = useMemo<ResolvedCityPin[]>(() => {
    const provLookup = new Map<string, ProvinceShape>();
    for (const p of INDONESIA_PROVINCES) {
      provLookup.set(normalizeProvName(p.name), p);
    }
    const fallbackCounters = new Map<string, number>();

    return [...activeCities]
      .sort((a, b) => b.totalOutlet - a.totalOutlet || b.totalPcs - a.totalPcs)
      .map((row) => {
        const pk = normalizeProvName(row.provinsi);
        const shape = provLookup.get(pk);
        const fbIdx = fallbackCounters.get(pk) ?? 0;
        const pos = resolveCityMapPoint(
          row.kota,
          shape?.cx ?? 390,
          shape?.cy ?? 275,
          fbIdx
        );
        if (!pos.exact) fallbackCounters.set(pk, fbIdx + 1);
        const info = getCityColorInfo(row.coveragePct);
        return {
          key: `${row.pduId}-${pk}-${row.kota}`,
          row,
          displayName: formatCityDisplay(row.kota),
          provKey: pk,
          x: pos.x,
          y: pos.y,
          exact: pos.exact,
          fill: info.fill,
          hoverFill: info.hoverFill,
          textTone: info.textTone,
          statusLabel: info.label,
        };
      });
  }, [activeCities]);

  const mainProvKeys = useMemo(
    () => new Set(visibleProvinces.map((p) => normalizeProvName(p.name))),
    [visibleProvinces]
  );
  const mainCityPins = useMemo(
    () => cityPins.filter((c) => mainProvKeys.has(c.provKey)),
    [cityPins, mainProvKeys]
  );

  // High-resolution GeoJSON coastlines for ALL visible provinces!
  const visibleLandData = useMemo<ProvinceLandData[]>(
    () =>
      visibleProvinces.map((p) => {
        const fullPathD = getHighResPath(p);
        return {
          shape: p,
          provKey: normalizeProvName(p.name),
          fullPathD,
          land: parseMainLand(fullPathD, 0.03),
        };
      }),
    [visibleProvinces]
  );

  const { viewBox } = useMemo(() => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const item of visibleLandData) {
      const b = item.land.bounds;
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }

    if (!Number.isFinite(minX)) {
      return { viewBox: { vx: 0, vy: 0, vw: 1000, vh: 370 } };
    }

    const vb = expandViewBox(
      { minX, minY, maxX, maxY },
      isProvinceZoomed ? 0.12 : 0.14,
      isProvinceZoomed ? 2.15 : 2.32
    );

    return { viewBox: vb };
  }, [visibleLandData, isProvinceZoomed]);

  const u = viewBox.vw / 1000;

  // Surrounding Indonesian provinces as authentic Encarta sage-tan context land!
  const contextProvinces = useMemo(() => {
    return INDONESIA_PROVINCES.filter((p) => !mainProvKeys.has(normalizeProvName(p.name))).map(
      (p) => ({
        id: p.id,
        name: p.shortName,
        d: getHighResPath(p),
      })
    );
  }, [mainProvKeys]);

  // Build Voronoi city slices ("irisan kota") IMMEDIATELY for EVERY visible province (no 2x click needed!)
  const provinceSliceGroups = useMemo<ProvinceSliceGroup[]>(() => {
    return visibleLandData.map((data) => {
      const pins = mainCityPins.filter((c) => c.provKey === data.provKey);
      const b = data.land.bounds;
      const clipBox: Bounds = {
        minX: b.minX - 4,
        minY: b.minY - 4,
        maxX: b.maxX + 4,
        maxY: b.maxY + 4,
      };
      const cells = pins.length > 0 ? buildVoronoiCells(pins, clipBox, data.land.rings) : [];
      return { data, pins, cells };
    });
  }, [visibleLandData, mainCityPins]);

  const allVoronoiCells = useMemo(
    () => provinceSliceGroups.flatMap((g) => g.cells),
    [provinceSliceGroups]
  );

  // Real degree latitude / longitude graticule lines matching Encarta Atlas
  const graticule = useMemo(() => {
    const lonStep = viewBox.vw < 150 ? 1 : 2;
    const latStep = viewBox.vw < 150 ? 0.5 : 1;

    const minLon = Math.floor((viewBox.vx / LNG_SCALE + LNG_MIN) / lonStep) * lonStep;
    const maxLon = Math.ceil(((viewBox.vx + viewBox.vw) / LNG_SCALE + LNG_MIN) / lonStep) * lonStep;
    const lons: { deg: number; x: number }[] = [];
    for (let deg = minLon; deg <= maxLon; deg += lonStep) {
      const x = (deg - LNG_MIN) * LNG_SCALE;
      if (x > viewBox.vx + 4 * u && x < viewBox.vx + viewBox.vw - 4 * u) {
        lons.push({ deg, x });
      }
    }

    const maxLat = Math.ceil((LAT_MAX - viewBox.vy / LAT_SCALE) / latStep) * latStep;
    const minLat = Math.floor((LAT_MAX - (viewBox.vy + viewBox.vh) / LAT_SCALE) / latStep) * latStep;
    const lats: { deg: number; y: number }[] = [];
    for (let deg = minLat; deg <= maxLat; deg += latStep) {
      const y = (LAT_MAX - deg) * LAT_SCALE;
      if (y > viewBox.vy + 4 * u && y < viewBox.vy + viewBox.vh - 4 * u) {
        lats.push({ deg, y });
      }
    }

    return { lons, lats };
  }, [viewBox, u]);

  // Collision-free white-haloed city labels inside every irisan across ALL visible provinces!
  const inSliceLabels = useMemo(() => {
    const placed: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const shown = new Set<string>();
    const ordered = [...allVoronoiCells].sort(
      (a, b) => b.pin.row.totalOutlet - a.pin.row.totalOutlet || b.area - a.area
    );
    const fontSize = (isProvinceZoomed ? 11.2 : 9.8) * u;
    for (const cell of ordered) {
      const w = Math.max(40 * u, cell.pin.displayName.length * fontSize * 0.56);
      const h = fontSize * 2.05;
      const box = {
        x1: cell.labelPt.x - w / 2,
        y1: cell.labelPt.y - h / 2,
        x2: cell.labelPt.x + w / 2,
        y2: cell.labelPt.y + h / 2,
      };
      const overlaps = placed.some(
        (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
      );
      if (!overlaps) {
        placed.push(box);
        shown.add(cell.pin.key);
      }
    }
    return shown;
  }, [allVoronoiCells, isProvinceZoomed, u]);

  const activeProvShape = isProvinceZoomed ? visibleLandData[0]?.shape ?? null : null;
  const activeProvAgg = activeProvShape
    ? provStats.get(normalizeProvName(activeProvShape.name))
    : undefined;

  const hoveredPin = hoveredCityKey
    ? cityPins.find((p) => p.key === hoveredCityKey) ?? null
    : null;

  // Show ALL cities in the breakdown panel IMMEDIATELY on first click of Bina Mitra!
  const cityBreakdown = useMemo(() => {
    return [...mainCityPins].sort((a, b) => {
      if (a.provKey !== b.provKey) {
        const outA = provStats.get(a.provKey)?.outlet ?? 0;
        const outB = provStats.get(b.provKey)?.outlet ?? 0;
        if (outB !== outA) return outB - outA;
      }
      return b.row.totalOutlet - a.row.totalOutlet || (b.row.coveragePct ?? -1) - (a.row.coveragePct ?? -1);
    });
  }, [mainCityPins, provStats]);

  // High-res satellite inset card for distant provinces (e.g., Maluku for Bina Mitra)
  const outlierInsets = useMemo(() => {
    if (isProvinceZoomed || outlierProvs.length === 0) return [];
    return outlierProvs.map((p) => {
      const land = parseMainLand(getHighResPath(p), 0.03);
      const vb = expandViewBox(land.bounds, 0.16, 1.55);
      const agg = provStats.get(normalizeProvName(p.name));
      const pins = cityPins.filter((c) => c.provKey === normalizeProvName(p.name));
      return { shape: p, land, viewBox: vb, agg, pins };
    });
  }, [isProvinceZoomed, outlierProvs, provStats, cityPins]);

  // Clean province corner tags placed neatly above/below each island (never covering city slices!)
  const provinceTags = useMemo(() => {
    if (isProvinceZoomed) return [];
    return visibleLandData.map((d, idx) => {
      const agg = provStats.get(d.provKey);
      const isTop = d.provKey === topProvKey;
      const cx = (d.land.bounds.minX + d.land.bounds.maxX) / 2;
      const goAbove = idx % 2 === 0;
      const y = goAbove ? d.land.bounds.minY - 18 * u : d.land.bounds.maxY + 20 * u;
      return { shape: d.shape, agg, isTop, cx, y, goAbove, anchorY: goAbove ? d.land.bounds.minY + 3 * u : d.land.bounds.maxY - 3 * u };
    });
  }, [isProvinceZoomed, visibleLandData, provStats, topProvKey, u]);

  // Filter geographic context labels to those visible inside current viewport
  const visibleGeoLabels = useMemo(() => {
    return ATLAS_GEO_LABELS.map((lbl) => ({
      ...lbl,
      x: (lbl.lng - LNG_MIN) * LNG_SCALE,
      y: (LAT_MAX - lbl.lat) * LAT_SCALE,
    })).filter(
      (lbl) =>
        lbl.x > viewBox.vx + 22 * u &&
        lbl.x < viewBox.vx + viewBox.vw - 22 * u &&
        lbl.y > viewBox.vy + 14 * u &&
        lbl.y < viewBox.vy + viewBox.vh - 14 * u
    );
  }, [viewBox, u]);

  return (
    <section
      aria-label={`Peta atlas fokus wilayah ${scopeLabel}`}
      className="relative overflow-hidden rounded-2xl border border-[#8FB2D1] bg-[#B4D0E8] text-slate-900 shadow-[0_14px_34px_rgba(30,58,95,0.14)]"
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        setPointer({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      }}
      onMouseLeave={() => setHoveredCityKey(null)}
    >
      {/* Header bar on clean frosted atlas strip */}
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-3 px-5 py-4 sm:px-6 bg-white/85 backdrop-blur-sm border-b border-[#9AB7D4]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[#14261E] uppercase">
              {isProvinceZoomed && activeProvShape
                ? `${scopeLabel} — Irisan Kota ${activeProvShape.name}`
                : `Peta Atlas & Irisan Kota — ${scopeLabel}`}
            </h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E6F4EE] border border-[#86EFAC] text-[10px] font-bold text-[#166534]">
              <ZoomIn className="w-3 h-3" />
              {mainCityPins.length} Irisan Kota
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#355068] mt-0.5 tabular-nums font-medium">
            {isProvinceZoomed && activeProvShape && activeProvAgg ? (
              <>
                {fmtInt(mainCityPins.length)} kota ditangani · {fmtInt(activeProvAgg.outlet)} outlet aktif
                {activeProvAgg.outletResmi > 0
                  ? ` (${fmtInt(activeProvAgg.resmiOutletCovered)} / ${fmtInt(activeProvAgg.outletResmi)} resmi · ${fmtPct((activeProvAgg.resmiOutletCovered / activeProvAgg.outletResmi) * 100, 1)})`
                  : ''}
              </>
            ) : (
              <>
                Langsung menampilkan {fmtInt(mainCityPins.length)} irisan kota di {visibleLandData.length} provinsi ({fmtInt(totalOutlets)} outlet aktif) — klik provinsi untuk zoom lebih dekat
              </>
            )}
          </p>
        </div>

        {isProvinceZoomed ? (
          <button
            type="button"
            onClick={() => onSelectProvince('all')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#14261E] hover:bg-[#0F766E] text-xs font-semibold text-white transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Semua Area {scopeLabel}
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {coveredProvinces.map((p) => {
              const agg = provStats.get(normalizeProvName(p.name));
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProvince(agg?.rawName ?? p.name)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[#E6F4EE] border border-[#9AB7D4] text-[11px] font-semibold text-[#14261E] transition-colors cursor-pointer"
                >
                  <MapPin className="w-3 h-3 text-[#16A34A]" />
                  {p.shortName}
                  {agg ? ` (${fmtInt(agg.outlet)})` : ''}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Authentic High-Resolution Microsoft Encarta Atlas Stage */}
      <div className="relative z-10 w-full">
        <div className="relative w-full overflow-hidden">
          <svg
            viewBox={`${viewBox.vx} ${viewBox.vy} ${viewBox.vw} ${viewBox.vh}`}
            className={`w-full block select-none ${
              isProvinceZoomed ? 'h-[390px] sm:h-[470px]' : 'h-[360px] sm:h-[440px]'
            }`}
            role="img"
            aria-label={`Peta atlas irisan wilayah ${scopeLabel}`}
          >
            <defs>
              {provinceSliceGroups.map(({ data }) => (
                <clipPath key={`cp-${data.shape.id}`} id={`atlas-clip-${data.shape.id}`}>
                  <path d={data.land.mainPathD} />
                </clipPath>
              ))}
              {/* Bathymetric Encarta Ocean */}
              <linearGradient id="encartaOceanGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#93B7DD" />
                <stop offset="48%" stopColor="#B6CFE8" />
                <stop offset="100%" stopColor="#96B8DC" />
              </linearGradient>
              {/* Soft olive-sage -> highland tan topographic context terrain */}
              <linearGradient id="encartaContextLand" x1="0" y1="0" x2="0.4" y2="1">
                <stop offset="0%" stopColor="#C1D2A3" />
                <stop offset="52%" stopColor="#D7CFA2" />
                <stop offset="100%" stopColor="#AFC48E" />
              </linearGradient>
              {/* Pale relief terrain underneath semi-transparent city availability slices */}
              <linearGradient id="encartaActiveBase" x1="0" y1="0" x2="0.3" y2="1">
                <stop offset="0%" stopColor="#D9E2C2" />
                <stop offset="50%" stopColor="#ECE3C1" />
                <stop offset="100%" stopColor="#C9D7B0" />
              </linearGradient>
              {/* Subtle organic terrain paper texture */}
              <filter id="encartaGrain" x="0%" y="0%" width="100%" height="100%">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.14"
                  numOctaves="3"
                  seed="7"
                  result="noise"
                />
                <feColorMatrix
                  in="noise"
                  type="matrix"
                  values="0 0 0 0 0.45  0 0 0 0 0.42  0 0 0 0 0.3  0 0 0 0.16 0"
                />
              </filter>
              {/* Signature shallow continental shelf cyan-white halo around all islands */}
              <filter id="encartaShelf" x="-12%" y="-12%" width="124%" height="124%">
                <feMorphology in="SourceAlpha" operator="dilate" radius={4.5 * u} result="wide" />
                <feGaussianBlur in="wide" stdDeviation={3.6 * u} result="blurred" />
                <feFlood floodColor="#E4F0FB" floodOpacity="0.92" result="shelfColor" />
                <feComposite in="shelfColor" in2="blurred" operator="in" />
              </filter>
              <filter id="encartaLandShadow" x="-8%" y="-8%" width="116%" height="118%">
                <feDropShadow
                  dx="0"
                  dy={1.6 * u}
                  stdDeviation={1.6 * u}
                  floodColor="#1E3A5F"
                  floodOpacity="0.3"
                />
              </filter>
            </defs>

            {/* Bathymetric ocean background */}
            <rect
              x={viewBox.vx}
              y={viewBox.vy}
              width={viewBox.vw}
              height={viewBox.vh}
              fill="url(#encartaOceanGrad)"
            />

            {/* Shallow continental shelf glow under both context & active islands */}
            <g filter="url(#encartaShelf)" className="pointer-events-none">
              {contextProvinces.map((cp) => (
                <path key={`csh-${cp.id}`} d={cp.d} fill="#000000" />
              ))}
              {visibleLandData.map(({ shape, land }) => (
                <path key={`ash-${shape.id}`} d={land.mainPathD} fill="#000000" />
              ))}
            </g>

            {/* Fine Latitude / Longitude Atlas Graticule Lines */}
            <g className="pointer-events-none">
              {graticule.lons.map(({ deg, x }) => (
                <g key={`flon-${deg}`}>
                  <line
                    x1={x}
                    y1={viewBox.vy}
                    x2={x}
                    y2={viewBox.vy + viewBox.vh}
                    stroke="#527AA3"
                    strokeWidth={0.6 * u}
                    opacity="0.45"
                  />
                  <text
                    x={x}
                    y={viewBox.vy + viewBox.vh - 5.5 * u}
                    textAnchor="middle"
                    fill="#264769"
                    fontSize={9 * u}
                    fontWeight="600"
                    opacity="0.85"
                  >
                    {deg % 1 === 0 ? `${deg}°E` : `${deg.toFixed(1)}°E`}
                  </text>
                </g>
              ))}
              {graticule.lats.map(({ deg, y }) => {
                const lbl = deg === 0 ? '0°' : deg > 0 ? `${deg}°N` : `${Math.abs(deg)}°S`;
                return (
                  <g key={`flat-${deg}`}>
                    <line
                      x1={viewBox.vx}
                      y1={y}
                      x2={viewBox.vx + viewBox.vw}
                      y2={y}
                      stroke="#527AA3"
                      strokeWidth={0.6 * u}
                      opacity="0.45"
                    />
                    <text
                      x={viewBox.vx + viewBox.vw - 6.5 * u}
                      y={y - 3 * u}
                      textAnchor="end"
                      fill="#264769"
                      fontSize={9 * u}
                      fontWeight="600"
                      opacity="0.86"
                    >
                      {lbl}
                    </text>
                  </g>
                );
              })}
            </g>

            {/* Surrounding Context Landmasses in muted Encarta sage-tan topographic relief */}
            <g className="pointer-events-none">
              {contextProvinces.map((cp) => (
                <path
                  key={`ctx-${cp.id}`}
                  d={cp.d}
                  fill="url(#encartaContextLand)"
                  stroke="#5F7556"
                  strokeWidth={0.65 * u}
                  strokeLinejoin="round"
                  opacity="0.92"
                />
              ))}
            </g>

            {/* Authentic Italic Sea Labels, Ocean Name & Country Stamp */}
            <g className="pointer-events-none">
              {visibleGeoLabels.map((lbl, i) => {
                if (lbl.kind === 'country') {
                  return (
                    <text
                      key={`gl-${i}`}
                      x={lbl.x}
                      y={lbl.y}
                      textAnchor="middle"
                      fill="#991B1B"
                      fontSize={(lbl.size ?? 11.5) * u}
                      fontWeight="800"
                      letterSpacing="0.16em"
                      paintOrder="stroke"
                      stroke="rgba(255,255,255,0.7)"
                      strokeWidth={2.5 * u}
                    >
                      {lbl.text}
                    </text>
                  );
                }
                if (lbl.kind === 'region') {
                  return (
                    <text
                      key={`gl-${i}`}
                      x={lbl.x}
                      y={lbl.y}
                      textAnchor="middle"
                      fill="#4B5D44"
                      fontSize={(lbl.size ?? 8.5) * u}
                      fontWeight="700"
                      letterSpacing="0.12em"
                      opacity="0.72"
                    >
                      {lbl.text}
                    </text>
                  );
                }
                return (
                  <text
                    key={`gl-${i}`}
                    x={lbl.x}
                    y={lbl.y}
                    textAnchor="middle"
                    fill="#2D557E"
                    fontSize={(lbl.size ?? 10.5) * u}
                    fontStyle="italic"
                    fontWeight="600"
                    letterSpacing={lbl.kind === 'ocean' ? '0.18em' : '0.06em'}
                    opacity="0.75"
                  >
                    {lbl.text}
                  </text>
                );
              })}
            </g>

            {/* ACTIVE HIGH-RES PROVINCES WITH IMMEDIATE CITY VORONOI SLICES ("IRISAN KOTA") */}
            <g filter="url(#encartaLandShadow)">
              {provinceSliceGroups.map(({ data, cells }) => {
                const clipId = `atlas-clip-${data.shape.id}`;
                return (
                  <g key={`pgrp-${data.shape.id}`}>
                    {/* Warm topographic terrain base underneath slices */}
                    <path d={data.land.mainPathD} fill="url(#encartaActiveBase)" />

                    {/* Clipped city territory slices with classic Encarta dotted borders! */}
                    <g clipPath={`url(#${clipId})`}>
                      {cells.map((cell) => {
                        const isHovered = hoveredCityKey === cell.pin.key;
                        const opacity = isHovered ? 0.96 : getSliceOpacity(cell.pin.row.coveragePct);
                        return (
                          <path
                            key={`slice-${cell.pin.key}`}
                            d={cell.pathD}
                            fill={isHovered ? cell.pin.hoverFill : cell.pin.fill}
                            fillOpacity={opacity}
                            stroke="rgba(15, 23, 42, 0.54)"
                            strokeWidth={(isHovered ? 1.7 : 0.95) * u}
                            strokeDasharray={isHovered ? undefined : `${2.6 * u} ${1.8 * u}`}
                            strokeLinejoin="round"
                            className="cursor-pointer transition-colors duration-150"
                            onMouseEnter={() => setHoveredCityKey(cell.pin.key)}
                            onMouseLeave={() => setHoveredCityKey(null)}
                            onClick={() => {
                              if (!isProvinceZoomed) {
                                const agg = provStats.get(data.provKey);
                                onSelectProvince(agg?.rawName ?? data.shape.name);
                              }
                            }}
                          />
                        );
                      })}

                      {/* Subtle Encarta paper/relief grain texture across island */}
                      <rect
                        x={data.land.bounds.minX - 4}
                        y={data.land.bounds.minY - 4}
                        width={data.land.bounds.maxX - data.land.bounds.minX + 8}
                        height={data.land.bounds.maxY - data.land.bounds.minY + 8}
                        filter="url(#encartaGrain)"
                        className="pointer-events-none"
                      />
                    </g>

                    {/* Highlight border for hovered city slice */}
                    {hoveredPin && hoveredPin.provKey === data.provKey && (() => {
                      const hc = cells.find((c) => c.pin.key === hoveredPin.key);
                      if (!hc) return null;
                      return (
                        <g clipPath={`url(#${clipId})`} className="pointer-events-none">
                          <path
                            d={hc.pathD}
                            fill="none"
                            stroke="#0F172A"
                            strokeWidth={2 * u}
                            strokeLinejoin="round"
                          />
                        </g>
                      );
                    })()}

                    {/* Crisp dark Atlas coastline stroke */}
                    <path
                      d={data.land.mainPathD}
                      fill="none"
                      stroke="#2D4635"
                      strokeWidth={1.15 * u}
                      strokeLinejoin="round"
                      className="pointer-events-none"
                    />

                    {/* Signature Encarta burnt-orange dashed province boundary! */}
                    <path
                      d={data.land.mainPathD}
                      fill="none"
                      stroke="#C2410C"
                      strokeWidth={0.75 * u}
                      strokeDasharray={`${4 * u} ${2.4 * u}`}
                      strokeOpacity="0.65"
                      className="pointer-events-none"
                    />
                  </g>
                );
              })}
            </g>

            {/* Authentic Encarta City Markers (red square hub + crisp ringed white dots) */}
            <g className="pointer-events-none">
              {allVoronoiCells.map((cell, idx) => {
                const isHovered = hoveredCityKey === cell.pin.key;
                const isMajor = idx === 0;
                if (isMajor) {
                  const s = (isHovered ? 7 : 4.8) * u;
                  return (
                    <rect
                      key={`mk-${cell.pin.key}`}
                      x={cell.pin.x - s / 2}
                      y={cell.pin.y - s / 2}
                      width={s}
                      height={s}
                      fill="#DC2626"
                      stroke="#0F172A"
                      strokeWidth={0.95 * u}
                    />
                  );
                }
                return (
                  <circle
                    key={`mk-${cell.pin.key}`}
                    cx={cell.pin.x}
                    cy={cell.pin.y}
                    r={(isHovered ? 4 : 2.15) * u}
                    fill="#FFFFFF"
                    stroke="#0F172A"
                    strokeWidth={0.95 * u}
                  />
                );
              })}
            </g>

            {/* Crisp white-haloed City Names & Availability % directly inside slices */}
            <g className="pointer-events-none">
              {allVoronoiCells.map((cell) => {
                const isHovered = hoveredCityKey === cell.pin.key;
                if (!inSliceLabels.has(cell.pin.key) && !isHovered) return null;
                const pct = cell.pin.row.coveragePct;
                const pctText = pct !== null ? fmtPct(pct, 0) : 'Luar';
                const nameSize = (isHovered ? 11.8 : isProvinceZoomed ? 10.6 : 8.8) * u;
                const pctSize = (isHovered ? 10.2 : isProvinceZoomed ? 9.4 : 7.8) * u;
                return (
                  <g
                    key={`slbl-${cell.pin.key}`}
                    transform={`translate(${cell.labelPt.x}, ${cell.labelPt.y})`}
                  >
                    <text
                      y={-1.3 * u}
                      textAnchor="middle"
                      fill="#0F172A"
                      fontSize={nameSize}
                      fontWeight="800"
                      paintOrder="stroke"
                      stroke="rgba(255, 255, 255, 0.94)"
                      strokeWidth={2.9 * u}
                      strokeLinejoin="round"
                    >
                      {cell.pin.displayName}
                    </text>
                    <text
                      y={pctSize * 1.05}
                      textAnchor="middle"
                      fill={cell.pin.textTone}
                      fontSize={pctSize}
                      fontWeight="800"
                      paintOrder="stroke"
                      stroke="rgba(255, 255, 255, 0.94)"
                      strokeWidth={2.5 * u}
                      strokeLinejoin="round"
                    >
                      {pctText}
                    </text>
                  </g>
                );
              })}
            </g>

            {/* Compact corner province tags placed outside islands (so zero overlap with slices!) */}
            {!isProvinceZoomed && (
              <g>
                {provinceTags.map(({ shape, agg, isTop, cx, y, anchorY }) => {
                  if (!agg) return null;
                  const accent = isTop ? '#15803D' : '#B45309';
                  const tagW = Math.max(108 * u, (shape.shortName.length * 6.8 + 46) * u);
                  const tagH = 21 * u;
                  const pctText =
                    agg.outletResmi > 0
                      ? ` · ${fmtPct((agg.resmiOutletCovered / agg.outletResmi) * 100, 1)}`
                      : '';
                  return (
                    <g
                      key={`ptag-${shape.id}`}
                      className="cursor-pointer"
                      onClick={() => onSelectProvince(agg.rawName)}
                    >
                      <line
                        x1={cx}
                        y1={anchorY}
                        x2={cx}
                        y2={y}
                        stroke={accent}
                        strokeWidth={1.1 * u}
                        strokeDasharray={`${2.2 * u} ${1.6 * u}`}
                      />
                      <g transform={`translate(${cx - tagW / 2}, ${y - tagH / 2})`}>
                        <rect
                          width={tagW}
                          height={tagH}
                          rx={5 * u}
                          fill="rgba(255, 255, 255, 0.92)"
                          stroke={accent}
                          strokeWidth={1.1 * u}
                        />
                        <text
                          x={tagW / 2}
                          y={14 * u}
                          textAnchor="middle"
                          fill="#0F172A"
                          fontSize={8.8 * u}
                          fontWeight="800"
                        >
                          {shape.shortName} ({fmtInt(agg.outlet)}){pctText}
                        </text>
                      </g>
                    </g>
                  );
                })}
              </g>
            )}
          </svg>

          {/* Frosted Atlas satellite inset card for distant islands (e.g., Maluku) */}
          {outlierInsets.length > 0 && (
            <div className="m-3 sm:m-0 sm:absolute sm:top-3 sm:right-3 flex flex-wrap sm:flex-col gap-2 z-20">
              {outlierInsets.map(({ shape, land, viewBox: ivb, agg, pins }) => (
                <button
                  key={`inset-${shape.id}`}
                  type="button"
                  onClick={() => onSelectProvince(agg?.rawName ?? shape.name)}
                  className="text-left rounded-xl bg-white/93 hover:bg-white border border-[#C2410C] p-2.5 w-[166px] transition-colors cursor-pointer shadow-md backdrop-blur-sm"
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#9A3412]">
                      Area Terpisah
                    </span>
                    <ZoomIn className="w-3 h-3 text-[#C2410C]" />
                  </div>
                  <div className="rounded-md bg-[#B6CFE8] border border-[#8FB2D1] overflow-hidden">
                    <svg
                      viewBox={`${ivb.vx} ${ivb.vy} ${ivb.vw} ${ivb.vh}`}
                      className="w-full h-[62px] block"
                    >
                      <path
                        d={land.mainPathD}
                        fill="#F4C94E"
                        stroke="#713F12"
                        strokeWidth={ivb.vw * 0.008}
                        strokeLinejoin="round"
                      />
                      {pins.map((pin) => (
                        <circle
                          key={`ip-${pin.key}`}
                          cx={pin.x}
                          cy={pin.y}
                          r={ivb.vw * 0.032}
                          fill={pin.hoverFill}
                          stroke="#0F172A"
                          strokeWidth={ivb.vw * 0.008}
                        />
                      ))}
                    </svg>
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-1">
                    <span className="text-xs font-bold text-[#0F172A] truncate">
                      {shape.shortName}
                    </span>
                    <span className="font-num text-[10px] font-bold text-[#9A3412]">
                      {fmtInt(agg?.outlet ?? 0)} outlet
                    </span>
                  </div>
                  {pins.length > 0 && (
                    <p className="text-[10px] text-[#475569] truncate">
                      {pins.map((p) => p.displayName).slice(0, 2).join(', ')}
                    </p>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Clean Atlas legend strip */}
        <div className="px-4 sm:px-6 py-2.5 bg-white/88 backdrop-blur-sm border-t border-[#9AB7D4] flex flex-wrap items-center justify-between gap-3 text-[11px] font-medium text-[#1E3A5F]">
          <div className="flex flex-wrap items-center gap-3.5">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#2EBD6B] border border-[#14532D]" />
              Kuat (≥65%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#F4C94E] border border-[#854D0E]" />
              Sedang (30–64%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#E55A52] border border-[#7F1D1D]" />
              Rendah (&lt;30%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#60A5FA] border border-[#1E3A8A]" />
              &gt;100% Cek Data
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#94A3B8] border border-[#334155]" />
              Di Luar Daftar
            </span>
          </div>
          <span className="text-[#355068]">
            {isProvinceZoomed
              ? 'Arahkan kursor ke irisan kota atau daftar di bawah untuk detail'
              : 'Klik salah satu provinsi atau tag untuk zoom lebih dekat'}
          </span>
        </div>

        {/* Immediate Per-City Availability Breakdown (shown right on first click of distributor!) */}
        {cityBreakdown.length > 0 && (
          <div className="px-4 sm:px-6 py-4 bg-[#EDF4FA] border-t border-[#9AB7D4]">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#1E3A5F]">
                Jangkauan per Kota —{' '}
                {isProvinceZoomed && activeProvShape ? activeProvShape.name : scopeLabel} (
                {cityBreakdown.length} kota)
              </p>
              <span className="text-[11px] text-[#475569]">
                Arahkan kursor ke kartu untuk menyorot kota di peta
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 max-h-[260px] overflow-y-auto pr-1">
              {cityBreakdown.map((pin) => {
                const isActive = hoveredCityKey === pin.key;
                const pct = pin.row.coveragePct;
                const barW = pct === null ? 0 : Math.min(100, Math.max(4, pct));
                return (
                  <div
                    key={`card-${pin.key}`}
                    onMouseEnter={() => setHoveredCityKey(pin.key)}
                    onMouseLeave={() => setHoveredCityKey(null)}
                    className={`rounded-lg border px-3 py-2 transition-colors cursor-default bg-white ${
                      isActive
                        ? 'border-[#0F172A] shadow-sm ring-1 ring-[#0F172A]/20'
                        : 'border-[#CBD8E6] hover:border-[#6488AC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F172A] truncate">
                        {pin.displayName}
                      </span>
                      <span
                        className="font-num text-xs font-extrabold shrink-0"
                        style={{ color: pin.textTone }}
                      >
                        {pct !== null ? fmtPct(pct, 1) : '—'}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[10px] text-[#475569] font-num">
                      <span className="truncate max-w-[115px]">
                        {!isProvinceZoomed ? `${pin.row.provinsi} · ` : ''}
                        {fmtInt(pin.row.totalOutlet)}
                        {pin.row.outletResmi > 0 ? `/${fmtInt(pin.row.outletResmi)}` : ''}
                      </span>
                      <span className="shrink-0">
                        {unit === 'karton'
                          ? `${fmtDec(pin.row.totalKarton, 1)} Ktn`
                          : `${fmtCompact(pin.row.totalPcs)} PCS`}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-[#E6EFF7] overflow-hidden">
                      {pct !== null && (
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${barW}%`,
                            backgroundColor: pin.fill,
                          }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Atlas Hover Tooltip */}
      {hoveredPin && (
        <div
          className="pointer-events-none absolute z-30 w-56 rounded-xl bg-white/96 border border-[#8FB2D1] px-3.5 py-2.5 shadow-xl backdrop-blur-sm text-xs text-[#0F172A]"
          style={{
            left: `min(calc(100% - 236px), ${Math.max(12, pointer.x + 14)}px)`,
            top: `${Math.max(12, pointer.y - 10)}px`,
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-display font-bold text-[#0F172A] text-[13px] leading-tight">
                {hoveredPin.displayName}
              </p>
              <p className="text-[10px] text-[#475569]">{hoveredPin.row.provinsi}</p>
            </div>
            <span
              className="px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0"
              style={{
                backgroundColor: `${hoveredPin.fill}28`,
                color: hoveredPin.textTone,
              }}
            >
              {hoveredPin.statusLabel}
            </span>
          </div>
          <div className="mt-2 space-y-1 tabular-nums">
            <div className="flex justify-between">
              <span className="text-[#475569]">Outlet aktif</span>
              <span className="font-num font-bold text-[#0F172A]">
                {fmtInt(hoveredPin.row.totalOutlet)}
                {hoveredPin.row.outletResmi > 0 ? ` / ${fmtInt(hoveredPin.row.outletResmi)}` : ''}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">Jangkauan</span>
              <span className="font-num font-bold" style={{ color: hoveredPin.textTone }}>
                {hoveredPin.row.coveragePct !== null
                  ? fmtPct(hoveredPin.row.coveragePct, 1)
                  : 'Di Luar Daftar'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">Volume</span>
              <span className="font-num font-bold text-[#15803D]">
                {unit === 'karton'
                  ? `${fmtDec(hoveredPin.row.totalKarton, 1)} ${suffix}`
                  : `${fmtCompact(hoveredPin.row.totalPcs)} ${suffix}`}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">Repeat order</span>
              <span className="font-num font-bold text-[#0F172A]">
                {fmtInt(hoveredPin.row.outletRepeat)} ({fmtPct(hoveredPin.row.repeatPct, 0)})
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
