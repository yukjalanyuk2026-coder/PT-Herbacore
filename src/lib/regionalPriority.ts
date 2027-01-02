import { CityCoverageRow, PduDataset, PduId } from '../types/data';
import { PDU_MAP, PDU_PROFILES } from '../data/masterData';
import { INDONESIA_PROVINCES, IslandRegion } from '../data/indonesiaMapData';

export type ProvinceStatusKind =
  | 'needs-distributor' // Belum ada distributor resmi ditunjuk
  | 'assigned-empty'    // Sudah ada PDU resmi, tapi 0 outlet/penjualan (termasuk belum upload)
  | 'assigned-no-data'  // PDU resmi belum upload file penjualan sama sekali
  | 'covered';          // Sudah ada transaksi aktif

export interface ProvincePriorityItem {
  id: string;
  name: string;
  shortName: string;
  region: IslandRegion;
  regionLabel: string;
  status: ProvinceStatusKind;
  assignedPdus: { id: PduId; shortName: string; color: string; hasSalesData: boolean }[];
  activeOutlets: number;
  officialOutlets: number;
  totalPcs: number;
  totalKarton: number;
  cityCount: number;
  priorityTier: 'Tinggi' | 'Menengah' | 'Rendah';
  recommendation: string;
}

export interface CityPriorityItem extends CityCoverageRow {
  pduShortName: string;
  pduName: string;
  pduColor: string;
  outletGap: number;
  priorityScore: number;
  priorityTier: 'Kritis' | 'Tinggi' | 'Sedang' | 'Optimal' | 'Cek Master';
  actionLabel: string;
}

export interface PduPrioritySummary {
  pduId: PduId;
  nama: string;
  shortName: string;
  regionLabel: string;
  color: string;
  hasSalesData: boolean;
  outletResmi: number;
  outletAktif: number;
  outletGap: number;
  coveragePct: number | null;
  coveredProvinces: string[];
  emptyOfficialProvinces: string[];
  topPriorityCities: CityPriorityItem[];
  zeroNtsCount: number;
  anomalyCount: number;
  summaryAction: string;
}

export interface RegionalPriorityReport {
  totalProvinces: number;
  coveredProvinceCount: number;
  needsDistributorCount: number;
  assignedEmptyCount: number;
  assignedNoDataCount: number;
  totalCitiesActive: number;
  totalOutletGap: number;
  criticalCityCount: number;
  anomalyCityCount: number;
  zeroNtsCityCount: number;
  provinces: ProvincePriorityItem[];
  needsDistributorProvinces: ProvincePriorityItem[];
  assignedEmptyProvinces: ProvincePriorityItem[];
  cities: CityPriorityItem[];
  pduSummaries: PduPrioritySummary[];
  executiveHeadline: string;
  executiveActions: string[];
}

export const REGION_LABELS: Record<IslandRegion, string> = {
  sumatera: 'Sumatera',
  jawa: 'Jawa',
  kalimantan: 'Kalimantan',
  sulawesi: 'Sulawesi',
  balinusra: 'Bali & Nusa Tenggara',
  malukupapua: 'Maluku & Papua',
};

const REGION_PRIORITY_WEIGHT: Record<IslandRegion, number> = {
  jawa: 3,
  sumatera: 2,
  kalimantan: 2,
  sulawesi: 2,
  balinusra: 1,
  malukupapua: 1,
};

export function normalizeProvName(raw: string): string {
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

const HIGH_MARKET_PROVS = new Set([
  'dki jakarta',
  'jawa barat',
  'banten',
  'jawa tengah',
  'jawa timur',
  'daerah istimewa yogyakarta',
  'sumatera utara',
  'sumatera selatan',
  'lampung',
  'riau',
  'sumatera barat',
  'kalimantan timur',
  'kalimantan selatan',
  'kalimantan barat',
  'sulawesi selatan',
  'bali',
]);

/**
 * Compute consolidated 5-PDU regional priority report across all 38 Indonesian provinces
 * and every tracked city.
 */
export function computeRegionalPriorityReport(
  datasets: Record<PduId, PduDataset>
): RegionalPriorityReport {
  // 1. Gather all city records across all 5 PDUs combined
  const allRawCities: CityCoverageRow[] = PDU_PROFILES.flatMap(
    (p) => datasets[p.id]?.cities ?? []
  );

  // 2. Map normalized province -> official PDUs assigned
  const provOwners = new Map<
    string,
    { id: PduId; shortName: string; color: string; hasSalesData: boolean }[]
  >();
  for (const p of PDU_PROFILES) {
    const ds = datasets[p.id];
    const hasSales = Boolean(ds && (ds.hasSalesData || ds.cities.length > 0));
    for (const prov of p.provinces) {
      const key = normalizeProvName(prov);
      const list = provOwners.get(key) ?? [];
      list.push({ id: p.id, shortName: p.shortName, color: p.color, hasSalesData: hasSales });
      provOwners.set(key, list);
    }
  }

  // 3. Aggregate active city metrics per normalized province
  const provAgg = new Map<
    string,
    { activeOutlets: number; officialOutlets: number; pcs: number; karton: number; cityCount: number }
  >();
  for (const c of allRawCities) {
    const key = normalizeProvName(c.provinsi);
    const cur = provAgg.get(key) ?? {
      activeOutlets: 0,
      officialOutlets: 0,
      pcs: 0,
      karton: 0,
      cityCount: 0,
    };
    cur.activeOutlets += c.totalOutlet;
    cur.officialOutlets += c.outletResmi;
    cur.pcs += c.totalPcs;
    cur.karton += c.totalKarton;
    cur.cityCount += 1;
    provAgg.set(key, cur);
  }

  // 4. Build 38-province priority list
  const provinces: ProvincePriorityItem[] = INDONESIA_PROVINCES.map((shape) => {
    const key = normalizeProvName(shape.name);
    const owners = provOwners.get(key) ?? [];
    const agg = provAgg.get(key) ?? {
      activeOutlets: 0,
      officialOutlets: 0,
      pcs: 0,
      karton: 0,
      cityCount: 0,
    };
    const isHighMarket = HIGH_MARKET_PROVS.has(key);
    const regionWeight = REGION_PRIORITY_WEIGHT[shape.region] ?? 1;

    let status: ProvinceStatusKind;
    let priorityTier: 'Tinggi' | 'Menengah' | 'Rendah';
    let recommendation: string;

    if (agg.activeOutlets > 0) {
      status = 'covered';
      const covPct =
        agg.officialOutlets > 0 ? (agg.activeOutlets / agg.officialOutlets) * 100 : null;
      priorityTier = covPct !== null && covPct < 30 ? 'Tinggi' : covPct !== null && covPct < 60 ? 'Menengah' : 'Rendah';
      recommendation =
        covPct !== null && covPct < 30
          ? `Perluas toko aktif (${agg.activeOutlets}/${agg.officialOutlets} toko) lewat ${owners.map((o) => o.shortName).join(', ') || 'distributor aktif'}.`
          : covPct === null
          ? `Sudah ada ${agg.activeOutlets} toko aktif — lengkapi daftar toko resmi agar % jangkauan bisa dihitung.`
          : `Jaga pelanggan tetap & tawarkan produk lain di ${agg.cityCount} kota aktif.`;
    } else if (owners.length > 0) {
      const anyUploaded = owners.some((o) => o.hasSalesData);
      status = anyUploaded ? 'assigned-empty' : 'assigned-no-data';
      priorityTier = isHighMarket ? 'Tinggi' : 'Menengah';
      recommendation = anyUploaded
        ? `Sudah jadi wilayah ${owners.map((o) => o.shortName).join(', ')} tapi belum ada penjualan — jadwalkan kunjungan toko pertama.`
        : `Upload file Excel penjualan ${owners.map((o) => o.shortName).join(', ')} agar hasil di provinsi ini terlihat.`;
    } else {
      status = 'needs-distributor';
      priorityTier = isHighMarket || regionWeight >= 3 ? 'Tinggi' : regionWeight === 2 ? 'Menengah' : 'Rendah';
      recommendation = isHighMarket
        ? `Pasar besar dan belum ada distributor resmi — utamakan cari distributor baru.`
        : `Belum ada distributor resmi — pertimbangkan cari mitra atau cabang distributor baru.`;
    }

    return {
      id: shape.id,
      name: shape.name,
      shortName: shape.shortName,
      region: shape.region,
      regionLabel: REGION_LABELS[shape.region],
      status,
      assignedPdus: owners,
      activeOutlets: agg.activeOutlets,
      officialOutlets: agg.officialOutlets,
      totalPcs: agg.pcs,
      totalKarton: agg.karton,
      cityCount: agg.cityCount,
      priorityTier,
      recommendation,
    };
  });

  // Sort provinces: needs-distributor (Tinggi -> Menengah -> Rendah), assigned-empty, assigned-no-data, covered
  const statusRank: Record<ProvinceStatusKind, number> = {
    'needs-distributor': 0,
    'assigned-empty': 1,
    'assigned-no-data': 2,
    covered: 3,
  };
  const tierRank = { Tinggi: 0, Menengah: 1, Rendah: 2 };
  provinces.sort((a, b) => {
    if (statusRank[a.status] !== statusRank[b.status]) return statusRank[a.status] - statusRank[b.status];
    if (tierRank[a.priorityTier] !== tierRank[b.priorityTier]) return tierRank[a.priorityTier] - tierRank[b.priorityTier];
    return a.name.localeCompare(b.name, 'id');
  });

  // 5. Build consolidated city priority list across all 5 PDUs
  const cities: CityPriorityItem[] = allRawCities
    .map((c) => {
      const pdu = PDU_MAP[c.pduId];
      const outletGap = c.outletResmi > 0 ? Math.max(0, c.outletResmi - c.totalOutlet) : 0;
      const isAnomaly = c.coveragePct !== null && c.coveragePct > 100;
      const isZeroNts = c.outletResmi >= 10 && c.ntsOutlet === 0;

      // Priority score emphasizes large untapped official outlet gap & low coverage %
      let score = 0;
      if (c.outletResmi > 0 && c.coveragePct !== null && c.coveragePct <= 100) {
        score = outletGap * (1.2 + Math.max(0, (100 - c.coveragePct) / 100));
        if (isZeroNts) score += 10;
      } else if (isAnomaly) {
        score = 5;
      } else {
        score = 1;
      }

      let priorityTier: CityPriorityItem['priorityTier'];
      let actionLabel: string;

      if (isAnomaly) {
        priorityTier = 'Cek Master';
        actionLabel = 'Cek ulang daftar toko (>100%)';
      } else if (c.coveragePct === null) {
        priorityTier = 'Cek Master';
        actionLabel = 'Tambahkan ke daftar toko resmi';
      } else if (c.coveragePct < 30 && outletGap >= 10) {
        priorityTier = 'Kritis';
        actionLabel = `Sasar ${outletGap} toko yang belum beli`;
      } else if (c.coveragePct < 65 && outletGap >= 5) {
        priorityTier = 'Tinggi';
        actionLabel = isZeroNts
          ? `Sasar ${outletGap} toko + paket Nitasan`
          : `Tambah penjualan ke ${outletGap} toko`;
      } else if (c.coveragePct < 65) {
        priorityTier = 'Sedang';
        actionLabel = isZeroNts ? 'Tawarkan Nitasan (belum ada)' : 'Ajak toko beli lagi';
      } else {
        priorityTier = 'Optimal';
        actionLabel = isZeroNts ? 'Pertahankan & tambah Nitasan' : 'Jaga langganan & stok aman';
      }

      return {
        ...c,
        pduShortName: pdu?.shortName ?? c.pduId,
        pduName: pdu?.nama ?? c.pduId,
        pduColor: pdu?.color ?? '#0F766E',
        outletGap,
        priorityScore: Math.round(score),
        priorityTier,
        actionLabel,
      };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore || b.outletGap - a.outletGap);

  // 6. Per-PDU combined recommendation cards
  const pduSummaries: PduPrioritySummary[] = PDU_PROFILES.map((p) => {
    const ds = datasets[p.id];
    const hasSalesData = Boolean(ds && (ds.hasSalesData || ds.cities.length > 0));
    const pduCities = cities.filter((c) => c.pduId === p.id);
    const cityResmiSum = pduCities.reduce((s, c) => s + c.outletResmi, 0);
    const cityAktifSum = pduCities.reduce((s, c) => s + c.totalOutlet, 0);
    const outletResmi = ds.outletResmi > 0 ? ds.outletResmi : cityResmiSum;
    const outletAktif = ds.totalOutletTransaksi > 0 ? ds.totalOutletTransaksi : cityAktifSum;
    const outletGap = Math.max(0, outletResmi - outletAktif);
    const coveragePct =
      outletResmi > 0 ? Number(((outletAktif / outletResmi) * 100).toFixed(1)) : null;

    const coveredSet = new Set(
      pduCities
        .filter((c) => c.totalOutlet > 0 || c.totalPcs > 0)
        .map((c) => normalizeProvName(c.provinsi))
    );
    const coveredProvinces = p.provinces.filter((prov) => coveredSet.has(normalizeProvName(prov)));
    const emptyOfficialProvinces = p.provinces.filter(
      (prov) => !coveredSet.has(normalizeProvName(prov))
    );

    const topPriorityCities = pduCities
      .filter((c) => c.priorityTier === 'Kritis' || c.priorityTier === 'Tinggi')
      .slice(0, 3);
    const zeroNtsCount = pduCities.filter((c) => c.outletResmi >= 10 && c.ntsOutlet === 0).length;
    const anomalyCount = pduCities.filter((c) => c.coveragePct !== null && c.coveragePct > 100).length;

    let summaryAction: string;
    if (!hasSalesData) {
      summaryAction = `Upload Excel penjualan ${p.shortName} untuk melihat kota prioritas di ${p.regionLabel}.`;
    } else if (topPriorityCities.length > 0) {
      summaryAction = `Fokuskan kunjungan ke ${topPriorityCities.map((c) => c.kota).join(', ')} (${outletGap.toLocaleString('id-ID')} toko belum beli).`;
    } else if (emptyOfficialProvinces.length > 0) {
      summaryAction = `Mulai buka penjualan di provinsi yang masih kosong: ${emptyOfficialProvinces.join(', ')}.`;
    } else {
      summaryAction = `Jangkauan sudah bagus — jaga pelanggan tetap & tawarkan produk lain.`;
    }

    return {
      pduId: p.id,
      nama: p.nama,
      shortName: p.shortName,
      regionLabel: p.regionLabel,
      color: p.color,
      hasSalesData,
      outletResmi,
      outletAktif,
      outletGap,
      coveragePct,
      coveredProvinces,
      emptyOfficialProvinces,
      topPriorityCities,
      zeroNtsCount,
      anomalyCount,
      summaryAction,
    };
  });

  const needsDistributorProvinces = provinces.filter((p) => p.status === 'needs-distributor');
  const assignedEmptyProvinces = provinces.filter(
    (p) => p.status === 'assigned-empty' || p.status === 'assigned-no-data'
  );
  const coveredProvinceCount = provinces.filter((p) => p.status === 'covered').length;
  const totalOutletGap = cities.reduce((s, c) => s + c.outletGap, 0);
  const criticalCityCount = cities.filter((c) => c.priorityTier === 'Kritis').length;
  const anomalyCityCount = cities.filter((c) => c.coveragePct !== null && c.coveragePct > 100).length;
  const zeroNtsCityCount = cities.filter((c) => c.outletResmi >= 10 && c.ntsOutlet === 0).length;

  const top3Cities = cities
    .filter((c) => c.priorityTier === 'Kritis' || c.priorityTier === 'Tinggi')
    .slice(0, 3);
  const top3NewProvs = needsDistributorProvinces
    .filter((p) => p.priorityTier === 'Tinggi')
    .slice(0, 3);
  const missingUploadPdus = pduSummaries.filter((p) => !p.hasSalesData);

  const executiveHeadline = `${needsDistributorProvinces.length} provinsi belum ada distributor resmi, ${assignedEmptyProvinces.length} provinsi belum ada penjualan, dan ${totalOutletGap.toLocaleString('id-ID')} toko resmi belum pernah beli.`;

  const executiveActions: string[] = [];
  if (top3Cities.length > 0) {
    executiveActions.push(
      `Utamakan kota ini dulu: ${top3Cities.map((c) => `${c.kota} (${c.outletGap} toko belum beli · ${c.pduShortName})`).join(', ')}.`
    );
  }
  if (top3NewProvs.length > 0) {
    executiveActions.push(
      `Cari distributor baru di pasar besar yang masih kosong: ${top3NewProvs.map((p) => p.shortName).join(', ')}.`
    );
  }
  if (missingUploadPdus.length > 0) {
    executiveActions.push(
      `Upload laporan penjualan ${missingUploadPdus.map((p) => p.shortName).join(', ')} agar peta prioritas 5 distributor lengkap.`
    );
  } else if (assignedEmptyProvinces.length > 0) {
    executiveActions.push(
      `Mulai penjualan di provinsi resmi yang masih kosong: ${assignedEmptyProvinces.slice(0, 3).map((p) => p.shortName).join(', ')}.`
    );
  }

  return {
    totalProvinces: provinces.length,
    coveredProvinceCount,
    needsDistributorCount: needsDistributorProvinces.length,
    assignedEmptyCount: provinces.filter((p) => p.status === 'assigned-empty').length,
    assignedNoDataCount: provinces.filter((p) => p.status === 'assigned-no-data').length,
    totalCitiesActive: cities.length,
    totalOutletGap,
    criticalCityCount,
    anomalyCityCount,
    zeroNtsCityCount,
    provinces,
    needsDistributorProvinces,
    assignedEmptyProvinces,
    cities,
    pduSummaries,
    executiveHeadline,
    executiveActions,
  };
}

// Authentic major Indonesian city & regency reference list per province (38 provinces)
// Used strictly to detect unfilled white-space cities across the consolidated 5 PDU datasets.
const REFERENCE_CITIES_BY_PROVINCE: Record<string, { city: string; tier: 'Tinggi' | 'Menengah' | 'Standar' }[]> = {
  // JAWA
  'dki jakarta': [
    { city: 'Jakarta Pusat', tier: 'Tinggi' },
    { city: 'Jakarta Selatan', tier: 'Tinggi' },
    { city: 'Jakarta Barat', tier: 'Tinggi' },
    { city: 'Jakarta Timur', tier: 'Tinggi' },
    { city: 'Jakarta Utara', tier: 'Tinggi' },
  ],
  'jawa barat': [
    { city: 'Bandung', tier: 'Tinggi' },
    { city: 'Bekasi', tier: 'Tinggi' },
    { city: 'Bogor', tier: 'Tinggi' },
    { city: 'Depok', tier: 'Tinggi' },
    { city: 'Cirebon', tier: 'Menengah' },
    { city: 'Sukabumi', tier: 'Menengah' },
    { city: 'Tasikmalaya', tier: 'Menengah' },
    { city: 'Karawang', tier: 'Menengah' },
    { city: 'Garut', tier: 'Standar' },
    { city: 'Cianjur', tier: 'Standar' },
    { city: 'Indramayu', tier: 'Standar' },
    { city: 'Cimahi', tier: 'Menengah' },
    { city: 'Sumedang', tier: 'Standar' },
    { city: 'Purwakarta', tier: 'Standar' },
    { city: 'Subang', tier: 'Standar' },
    { city: 'Majalengka', tier: 'Standar' },
    { city: 'Kuningan', tier: 'Standar' },
    { city: 'Ciamis', tier: 'Standar' },
  ],
  banten: [
    { city: 'Tangerang', tier: 'Tinggi' },
    { city: 'Tangerang Selatan', tier: 'Tinggi' },
    { city: 'Serang', tier: 'Menengah' },
    { city: 'Cilegon', tier: 'Menengah' },
    { city: 'Pandeglang', tier: 'Standar' },
    { city: 'Lebak', tier: 'Standar' },
  ],
  'jawa tengah': [
    { city: 'Semarang', tier: 'Tinggi' },
    { city: 'Surakarta', tier: 'Tinggi' },
    { city: 'Sukoharjo', tier: 'Menengah' },
    { city: 'Kudus', tier: 'Menengah' },
    { city: 'Tegal', tier: 'Menengah' },
    { city: 'Pekalongan', tier: 'Menengah' },
    { city: 'Purwokerto', tier: 'Menengah' },
    { city: 'Magelang', tier: 'Menengah' },
    { city: 'Cilacap', tier: 'Menengah' },
    { city: 'Klaten', tier: 'Standar' },
    { city: 'Salatiga', tier: 'Standar' },
    { city: 'Pati', tier: 'Standar' },
    { city: 'Jepara', tier: 'Standar' },
    { city: 'Kendal', tier: 'Standar' },
    { city: 'Demak', tier: 'Standar' },
    { city: 'Brebes', tier: 'Standar' },
    { city: 'Kebumen', tier: 'Standar' },
    { city: 'Boyolali', tier: 'Standar' },
    { city: 'Sragen', tier: 'Standar' },
    { city: 'Karanganyar', tier: 'Standar' },
    { city: 'Wonogiri', tier: 'Standar' },
  ],
  'daerah istimewa yogyakarta': [
    { city: 'Yogyakarta', tier: 'Tinggi' },
    { city: 'Sleman', tier: 'Tinggi' },
    { city: 'Bantul', tier: 'Menengah' },
    { city: 'Kulon Progo', tier: 'Standar' },
    { city: 'Gunung Kidul', tier: 'Standar' },
  ],
  'jawa timur': [
    { city: 'Surabaya', tier: 'Tinggi' },
    { city: 'Sidoarjo', tier: 'Tinggi' },
    { city: 'Malang', tier: 'Tinggi' },
    { city: 'Jember', tier: 'Tinggi' },
    { city: 'Gresik', tier: 'Menengah' },
    { city: 'Kediri', tier: 'Menengah' },
    { city: 'Banyuwangi', tier: 'Menengah' },
    { city: 'Mojokerto', tier: 'Menengah' },
    { city: 'Pasuruan', tier: 'Menengah' },
    { city: 'Probolinggo', tier: 'Menengah' },
    { city: 'Batu', tier: 'Menengah' },
    { city: 'Ponorogo', tier: 'Menengah' },
    { city: 'Pacitan', tier: 'Standar' },
    { city: 'Lamongan', tier: 'Standar' },
    { city: 'Tuban', tier: 'Standar' },
    { city: 'Bojonegoro', tier: 'Standar' },
    { city: 'Jombang', tier: 'Standar' },
    { city: 'Nganjuk', tier: 'Standar' },
    { city: 'Madiun', tier: 'Standar' },
    { city: 'Magetan', tier: 'Standar' },
    { city: 'Ngawi', tier: 'Standar' },
    { city: 'Blitar', tier: 'Standar' },
    { city: 'Tulungagung', tier: 'Standar' },
    { city: 'Trenggalek', tier: 'Standar' },
    { city: 'Lumajang', tier: 'Standar' },
    { city: 'Bondowoso', tier: 'Standar' },
    { city: 'Situbondo', tier: 'Standar' },
    { city: 'Bangkalan', tier: 'Standar' },
    { city: 'Sampang', tier: 'Standar' },
    { city: 'Pamekasan', tier: 'Standar' },
    { city: 'Sumenep', tier: 'Standar' },
  ],
  // BALI & NUSRA
  bali: [
    { city: 'Denpasar', tier: 'Tinggi' },
    { city: 'Badung', tier: 'Tinggi' },
    { city: 'Gianyar', tier: 'Menengah' },
    { city: 'Tabanan', tier: 'Standar' },
    { city: 'Buleleng', tier: 'Standar' },
    { city: 'Karangasem', tier: 'Standar' },
    { city: 'Klungkung', tier: 'Standar' },
    { city: 'Jembrana', tier: 'Standar' },
  ],
  'nusa tenggara barat': [
    { city: 'Mataram', tier: 'Tinggi' },
    { city: 'Lombok Barat', tier: 'Menengah' },
    { city: 'Lombok Tengah', tier: 'Standar' },
    { city: 'Lombok Timur', tier: 'Menengah' },
    { city: 'Bima', tier: 'Menengah' },
    { city: 'Sumbawa', tier: 'Standar' },
    { city: 'Dompu', tier: 'Standar' },
  ],
  'nusa tenggara timur': [
    { city: 'Kupang', tier: 'Tinggi' },
    { city: 'Maumere', tier: 'Menengah' },
    { city: 'Ende', tier: 'Standar' },
    { city: 'Labuan Bajo', tier: 'Menengah' },
    { city: 'Waingapu', tier: 'Standar' },
    { city: 'Atambua', tier: 'Standar' },
  ],
  // SUMATERA
  aceh: [
    { city: 'Banda Aceh', tier: 'Menengah' },
    { city: 'Lhokseumawe', tier: 'Standar' },
    { city: 'Langsa', tier: 'Standar' },
  ],
  'sumatera utara': [
    { city: 'Medan', tier: 'Tinggi' },
    { city: 'Binjai', tier: 'Menengah' },
    { city: 'Pematang Siantar', tier: 'Menengah' },
    { city: 'Deli Serdang', tier: 'Menengah' },
  ],
  'sumatera barat': [
    { city: 'Padang', tier: 'Tinggi' },
    { city: 'Bukittinggi', tier: 'Menengah' },
    { city: 'Payakumbuh', tier: 'Standar' },
  ],
  riau: [
    { city: 'Pekanbaru', tier: 'Tinggi' },
    { city: 'Dumai', tier: 'Menengah' },
    { city: 'Kampar', tier: 'Standar' },
  ],
  'kepulauan riau': [
    { city: 'Batam', tier: 'Tinggi' },
    { city: 'Tanjungpinang', tier: 'Menengah' },
  ],
  jambi: [
    { city: 'Jambi', tier: 'Menengah' },
    { city: 'Sungai Penuh', tier: 'Standar' },
  ],
  'sumatera selatan': [
    { city: 'Palembang', tier: 'Tinggi' },
    { city: 'Lubuklinggau', tier: 'Standar' },
    { city: 'Prabumulih', tier: 'Standar' },
  ],
  'kepulauan bangka belitung': [
    { city: 'Pangkal Pinang', tier: 'Menengah' },
    { city: 'Tanjung Pandan', tier: 'Standar' },
  ],
  bengkulu: [
    { city: 'Bengkulu', tier: 'Menengah' },
    { city: 'Curup', tier: 'Standar' },
  ],
  lampung: [
    { city: 'Bandar Lampung', tier: 'Tinggi' },
    { city: 'Metro', tier: 'Menengah' },
    { city: 'Lampung Tengah', tier: 'Standar' },
  ],
  // KALIMANTAN
  'kalimantan barat': [
    { city: 'Pontianak', tier: 'Tinggi' },
    { city: 'Singkawang', tier: 'Menengah' },
    { city: 'Kubu Raya', tier: 'Standar' },
  ],
  'kalimantan tengah': [
    { city: 'Palangka Raya', tier: 'Menengah' },
    { city: 'Sampit', tier: 'Menengah' },
  ],
  'kalimantan selatan': [
    { city: 'Banjarmasin', tier: 'Tinggi' },
    { city: 'Banjarbaru', tier: 'Menengah' },
    { city: 'Martapura', tier: 'Standar' },
  ],
  'kalimantan timur': [
    { city: 'Balikpapan', tier: 'Tinggi' },
    { city: 'Samarinda', tier: 'Tinggi' },
    { city: 'Bontang', tier: 'Menengah' },
  ],
  'kalimantan utara': [
    { city: 'Tarakan', tier: 'Menengah' },
    { city: 'Tanjung Selor', tier: 'Standar' },
  ],
  // SULAWESI
  'sulawesi selatan': [
    { city: 'Makassar', tier: 'Tinggi' },
    { city: 'Gowa', tier: 'Menengah' },
    { city: 'Maros', tier: 'Menengah' },
    { city: 'Parepare', tier: 'Menengah' },
    { city: 'Palopo', tier: 'Menengah' },
    { city: 'Bone', tier: 'Standar' },
    { city: 'Bulukumba', tier: 'Standar' },
    { city: 'Pinrang', tier: 'Standar' },
    { city: 'Wajo', tier: 'Standar' },
    { city: 'Tana Toraja', tier: 'Standar' },
  ],
  'sulawesi barat': [
    { city: 'Mamuju', tier: 'Menengah' },
    { city: 'Polewali Mandar', tier: 'Menengah' },
    { city: 'Majene', tier: 'Standar' },
    { city: 'Pasangkayu', tier: 'Standar' },
  ],
  'sulawesi tenggara': [
    { city: 'Kendari', tier: 'Tinggi' },
    { city: 'Baubau', tier: 'Menengah' },
    { city: 'Kolaka', tier: 'Standar' },
    { city: 'Konawe', tier: 'Standar' },
  ],
  'sulawesi tengah': [
    { city: 'Palu', tier: 'Menengah' },
    { city: 'Luwuk', tier: 'Standar' },
    { city: 'Poso', tier: 'Standar' },
  ],
  'sulawesi utara': [
    { city: 'Manado', tier: 'Tinggi' },
    { city: 'Bitung', tier: 'Menengah' },
    { city: 'Tomohon', tier: 'Standar' },
    { city: 'Kotamobagu', tier: 'Standar' },
  ],
  gorontalo: [
    { city: 'Gorontalo', tier: 'Menengah' },
  ],
  // MALUKU & PAPUA
  maluku: [
    { city: 'Ambon', tier: 'Menengah' },
    { city: 'Tual', tier: 'Standar' },
    { city: 'Maluku Tengah', tier: 'Standar' },
  ],
  'maluku utara': [
    { city: 'Ternate', tier: 'Menengah' },
    { city: 'Tidore', tier: 'Standar' },
    { city: 'Halmahera', tier: 'Standar' },
  ],
  papua: [
    { city: 'Jayapura', tier: 'Menengah' },
    { city: 'Biak', tier: 'Standar' },
  ],
  'papua barat': [
    { city: 'Manokwari', tier: 'Menengah' },
  ],
  'papua barat daya': [
    { city: 'Sorong', tier: 'Menengah' },
  ],
  'papua selatan': [
    { city: 'Merauke', tier: 'Standar' },
  ],
  'papua tengah': [
    { city: 'Timika', tier: 'Menengah' },
    { city: 'Nabire', tier: 'Standar' },
  ],
  'papua pegunungan': [
    { city: 'Wamena', tier: 'Standar' },
  ],
};

function normalizeCityKey(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\./g, ' ')
    .replace(/^(kota\s+adm\s+|kabupaten\s+|kab\s+|kota\s+)/, '')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned === 'solo') return 'surakarta';
  if (cleaned === 'pare pare') return 'parepare';
  if (cleaned === 'bau bau') return 'baubau';
  if (cleaned === 'kulonprogo') return 'kulon progo';
  if (cleaned === 'gunungkidul') return 'gunung kidul';
  if (cleaned === 'palangkaraya') return 'palangka raya';
  if (cleaned === 'labuanbajo') return 'labuan bajo';
  if (cleaned === 'pangkalpinang') return 'pangkal pinang';
  if (cleaned === 'bandarlampung') return 'bandar lampung';
  if (cleaned === 'tanjungpinang') return 'tanjungpinang';
  if (cleaned === 'tanjung pinang') return 'tanjungpinang';
  if (cleaned === 'mimika') return 'timika';
  return cleaned;
}

export type UnfilledCityStatus =
  | 'no-distributor'     // Tidak ada satupun PDU resmi & 0 transaksi
  | 'assigned-zero-tx'   // PDU resmi sudah upload transaksi tapi 0 outlet di kota ini
  | 'assigned-no-upload' // PDU resmi belum upload file penjualan sama sekali
  | 'covered';           // Sudah terisi minimal 1 outlet di gabungan 5 PDU

export interface UnfilledCityEntry {
  id: string;
  city: string;
  province: string;
  provinceShort: string;
  region: IslandRegion;
  regionLabel: string;
  marketTier: 'Tinggi' | 'Menengah' | 'Standar';
  status: UnfilledCityStatus;
  assignedPdus: { id: PduId; shortName: string; color: string; hasSalesData: boolean }[];
  activePdus: { id: PduId; shortName: string; outlets: number; pcs: number }[];
  totalActiveOutlets: number;
  nearbyIslandPdus: { id: PduId; shortName: string; color: string; hasSalesData: boolean }[];
  reason: string;
  recommendation: string;
}

export interface IslandCoverageStat {
  region: IslandRegion;
  label: string;
  totalCities: number;
  coveredCities: number;
  unfilledCities: number;
  noDistributorCities: number;
  assignedZeroTxCities: number;
  assignedNoUploadCities: number;
  coveragePct: number;
}

export interface UnfilledTerritoryReport {
  totalReferenceCities: number;
  coveredCityCount: number;
  unfilledCityCount: number;
  noDistributorCityCount: number;
  assignedZeroTxCityCount: number;
  assignedNoUploadCityCount: number;
  highPriorityUnfilledCount: number;
  entries: UnfilledCityEntry[];
  unfilledEntries: UnfilledCityEntry[];
  islandStats: IslandCoverageStat[];
}

/**
 * Automatically cross-matches all 5 PDU datasets against the national 38-province
 * city directory to detect every unfilled city/territory (white-space, assigned zero-tx,
 * or pending Excel upload).
 */
export function detectUnfilledTerritories(
  datasets: Record<PduId, PduDataset>
): UnfilledTerritoryReport {
  // 1. Index active cities consolidated across all 5 PDUs
  const cityCoverageMap = new Map<
    string,
    { activePdus: { id: PduId; shortName: string; outlets: number; pcs: number }[]; totalOutlets: number }
  >();
  const provOwners = new Map<
    string,
    { id: PduId; shortName: string; color: string; hasSalesData: boolean }[]
  >();
  const islandOwners = new Map<
    IslandRegion,
    Map<PduId, { id: PduId; shortName: string; color: string; hasSalesData: boolean }>
  >();

  const provRegionMap = new Map<string, { region: IslandRegion; name: string; shortName: string }>();
  for (const pShape of INDONESIA_PROVINCES) {
    provRegionMap.set(normalizeProvName(pShape.name), {
      region: pShape.region,
      name: pShape.name,
      shortName: pShape.shortName,
    });
  }

  for (const pdu of PDU_PROFILES) {
    const ds = datasets[pdu.id];
    const hasSales = Boolean(ds && (ds.hasSalesData || ds.cities.length > 0));
    const ownerInfo = { id: pdu.id, shortName: pdu.shortName, color: pdu.color, hasSalesData: hasSales };

    for (const prov of pdu.provinces) {
      const pKey = normalizeProvName(prov);
      const list = provOwners.get(pKey) ?? [];
      list.push(ownerInfo);
      provOwners.set(pKey, list);

      const meta = provRegionMap.get(pKey);
      if (meta) {
        let iMap = islandOwners.get(meta.region);
        if (!iMap) {
          iMap = new Map();
          islandOwners.set(meta.region, iMap);
        }
        iMap.set(pdu.id, ownerInfo);
      }
    }

    for (const c of ds?.cities ?? []) {
      if (c.totalOutlet <= 0 && c.totalPcs <= 0) continue;
      const pKey = normalizeProvName(c.provinsi);
      const cKey = normalizeCityKey(c.kota);
      const key = `${pKey}::${cKey}`;
      const existing = cityCoverageMap.get(key) ?? { activePdus: [], totalOutlets: 0 };
      const existingPdu = existing.activePdus.find((x) => x.id === pdu.id);
      if (existingPdu) {
        existingPdu.outlets += c.totalOutlet;
        existingPdu.pcs += c.totalPcs;
      } else {
        existing.activePdus.push({
          id: pdu.id,
          shortName: pdu.shortName,
          outlets: c.totalOutlet,
          pcs: c.totalPcs,
        });
      }
      existing.totalOutlets += c.totalOutlet;
      cityCoverageMap.set(key, existing);
    }
  }

  const entries: UnfilledCityEntry[] = [];
  const tierRank = { Tinggi: 0, Menengah: 1, Standar: 2 };
  const statusRank: Record<UnfilledCityStatus, number> = {
    'no-distributor': 0,
    'assigned-zero-tx': 1,
    'assigned-no-upload': 2,
    covered: 3,
  };

  for (const pShape of INDONESIA_PROVINCES) {
    const pKey = normalizeProvName(pShape.name);
    const refCities = REFERENCE_CITIES_BY_PROVINCE[pKey] ?? [];
    const owners = provOwners.get(pKey) ?? [];
    const nearbyIslandPdus = Array.from(islandOwners.get(pShape.region)?.values() ?? []);

    for (const rc of refCities) {
      const cKey = normalizeCityKey(rc.city);
      const lookupKey = `${pKey}::${cKey}`;
      let cov = cityCoverageMap.get(lookupKey);

      // Soft match for partial city names like "Jakarta" covering "Jakarta Pusat" or "Lombok"
      if (!cov && cKey.startsWith('jakarta ')) {
        cov = cityCoverageMap.get(`${pKey}::jakarta`);
      }

      let status: UnfilledCityStatus;
      let reason: string;
      let recommendation: string;

      if (cov && cov.totalOutlets > 0) {
        status = 'covered';
        reason = `Sudah diisi oleh ${cov.activePdus.map((a) => a.shortName).join(', ')} (${cov.totalOutlets} toko aktif).`;
        recommendation = `Jaga langganan & cek ketersediaan semua 9 produk di ${rc.city}.`;
      } else if (owners.length > 0) {
        const uploadedOwners = owners.filter((o) => o.hasSalesData);
        if (uploadedOwners.length > 0) {
          status = 'assigned-zero-tx';
          reason = `Masuk wilayah ${uploadedOwners.map((o) => o.shortName).join(', ')}, tapi belum ada toko yang belanja.`;
          recommendation = `Jadwalkan kunjungan pertama ke apotek/grosir di ${rc.city} bersama tim ${uploadedOwners[0].shortName}.`;
        } else {
          status = 'assigned-no-upload';
          reason = `Masuk wilayah ${owners.map((o) => o.shortName).join(', ')}, tapi file penjualan belum diupload.`;
          recommendation = `Upload file Excel penjualan ${owners[0].shortName} untuk memastikan kondisi kota ${rc.city}.`;
        }
      } else {
        status = 'no-distributor';
        reason = `Belum ada distributor resmi di ${pShape.shortName} dan belum ada penjualan dari 5 distributor.`;
        recommendation =
          nearbyIslandPdus.length > 0
            ? `Cari distributor baru di ${rc.city} atau perluas pengiriman dari ${nearbyIslandPdus[0].shortName}.`
            : `Cari distributor baru untuk membuka pasar pertama di ${rc.city} (${pShape.shortName}).`;
      }

      entries.push({
        id: lookupKey,
        city: rc.city,
        province: pShape.name,
        provinceShort: pShape.shortName,
        region: pShape.region,
        regionLabel: REGION_LABELS[pShape.region],
        marketTier: rc.tier,
        status,
        assignedPdus: owners,
        activePdus: cov?.activePdus ?? [],
        totalActiveOutlets: cov?.totalOutlets ?? 0,
        nearbyIslandPdus,
        reason,
        recommendation,
      });
    }
  }

  entries.sort((a, b) => {
    if (statusRank[a.status] !== statusRank[b.status]) return statusRank[a.status] - statusRank[b.status];
    if (tierRank[a.marketTier] !== tierRank[b.marketTier]) return tierRank[a.marketTier] - tierRank[b.marketTier];
    return a.city.localeCompare(b.city, 'id');
  });

  const islandOrder: IslandRegion[] = [
    'jawa',
    'sumatera',
    'kalimantan',
    'sulawesi',
    'balinusra',
    'malukupapua',
  ];
  const islandStats: IslandCoverageStat[] = islandOrder.map((region) => {
    const items = entries.filter((e) => e.region === region);
    const covered = items.filter((e) => e.status === 'covered').length;
    const unfilled = items.length - covered;
    return {
      region,
      label: REGION_LABELS[region],
      totalCities: items.length,
      coveredCities: covered,
      unfilledCities: unfilled,
      noDistributorCities: items.filter((e) => e.status === 'no-distributor').length,
      assignedZeroTxCities: items.filter((e) => e.status === 'assigned-zero-tx').length,
      assignedNoUploadCities: items.filter((e) => e.status === 'assigned-no-upload').length,
      coveragePct: items.length > 0 ? Number(((covered / items.length) * 100).toFixed(1)) : 0,
    };
  });

  const unfilledEntries = entries.filter((e) => e.status !== 'covered');

  return {
    totalReferenceCities: entries.length,
    coveredCityCount: entries.length - unfilledEntries.length,
    unfilledCityCount: unfilledEntries.length,
    noDistributorCityCount: entries.filter((e) => e.status === 'no-distributor').length,
    assignedZeroTxCityCount: entries.filter((e) => e.status === 'assigned-zero-tx').length,
    assignedNoUploadCityCount: entries.filter((e) => e.status === 'assigned-no-upload').length,
    highPriorityUnfilledCount: unfilledEntries.filter((e) => e.marketTier === 'Tinggi').length,
    entries,
    unfilledEntries,
    islandStats,
  };
}
