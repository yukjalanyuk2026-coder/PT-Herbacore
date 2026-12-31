import { DisplayUnit, PduDataset, PduId } from '../types/data';
import { CombinedViewMetrics } from './analytics';
import { PDU_MAP, PDU_PROFILES } from '../data/masterData';
import { fmtDec, fmtInt, fmtPct, fmtRupiahCompact, unitSuffix } from './format';

export type AdsQuadrant = 'ekspansi' | 'repeat' | 'cross-sell';

export type ProductCategoryId = 'all' | 'kapsida' | 'nitasan' | 'ambesir' | 'salep-velpo';

export interface MetaAdsProductFilter {
  category: ProductCategoryId;
  skuKode: string | 'all';
}

export const PRODUCT_CATEGORY_OPTIONS: { id: ProductCategoryId; label: string }[] = [
  { id: 'all', label: 'Semua Kategori' },
  { id: 'kapsida', label: 'Kapsida' },
  { id: 'nitasan', label: 'Nitasan' },
  { id: 'ambesir', label: 'Ambesir' },
  { id: 'salep-velpo', label: 'Salep & Velpo' },
];

export function getProductCategory(kode: string): Exclude<ProductCategoryId, 'all'> {
  if (kode === 'K05BT' || kode === 'K09BL' || kode === 'K09BT60') return 'kapsida';
  if (kode === 'H01BS' || kode === 'H14BT50') return 'nitasan';
  if (kode === 'K08BT12' || kode === 'K08BT24') return 'ambesir';
  return 'salep-velpo';
}

export interface CityAdsRecommendation {
  key: string;
  pduId: PduId;
  pduShortName: string;
  pduName: string;
  pduColor: string;
  kota: string;
  provinsi: string;
  outletResmi: number;
  totalOutlet: number;
  outletGap: number;
  outlet1x: number;
  outletRepeat: number;
  coveragePct: number | null;
  repeatPct: number;
  totalPcs: number;
  totalKarton: number;
  quadrant: AdsQuadrant;
  quadrantLabel: string;
  priorityScore: number; // 0..100
  recommendedSku: string;
  recommendedReason: string;
  campaignObjective: string;
  audienceHint: string;
  hookIdea: string;
  hasSalesData: boolean;
}

export type SkuAdsStatus = 'siap-gas' | 'dorong-stok' | 'tahan-stok' | 'pantau';

export interface ProductAdsReadiness {
  kode: string;
  shortCode: string;
  displayName: string;
  color: string;
  realisasiVal: number;
  stockVal: number;
  sharePct: number;
  stockToSalesMonths: number | null;
  status: SkuAdsStatus;
  statusLabel: string;
  actionNote: string;
}

export interface CampaignBlueprint {
  id: AdsQuadrant;
  title: string;
  badge: string;
  objective: string;
  color: string;
  budgetSharePct: number;
  targetCities: string[];
  targetCityCount: number;
  targetOutletCount: number;
  focusProducts: string[];
  audience: string;
  placements: string;
  contentAngle: string;
  copyHook: string;
  cta: string;
  kpiFocus: string;
}

export interface GuardrailAlert {
  level: 'warning' | 'info' | 'ready';
  title: string;
  detail: string;
}

export interface CityBudgetAllocation {
  key: string;
  kota: string;
  provinsi: string;
  pduShortName: string;
  pduColor: string;
  quadrant: AdsQuadrant;
  quadrantLabel: string;
  priorityScore: number;
  outletGap: number;
  coveragePct: number | null;
  sharePct: number;
  targetSku: string;
  skuReadyStatus: SkuAdsStatus;
  ageRange: string;
  geoRadius: string;
  audienceInterests: string;
  rationale: string;
}

export interface BudgetRecommendationMeta {
  recommendedTotalRp: number;
  recommendedMonthlyJt: number;
  recommendedDailyRp: number;
  ekspansiWeightPct: number;
  repeatWeightPct: number;
  crossSellWeightPct: number;
  breakdownReason: string;
}

export interface MetaAdsStrategyResult {
  conclusionHeadline: string;
  conclusionSummary: string;
  totalGapOutlet: number;
  totalDormantOutlet: number;
  ekspansiCities: CityAdsRecommendation[];
  repeatCities: CityAdsRecommendation[];
  crossSellCities: CityAdsRecommendation[];
  allCities: CityAdsRecommendation[];
  topOpportunityCities: CityAdsRecommendation[];
  cityAllocations: CityBudgetAllocation[];
  budgetRecommendation: BudgetRecommendationMeta;
  productReadiness: ProductAdsReadiness[];
  readySkus: ProductAdsReadiness[];
  holdSkus: ProductAdsReadiness[];
  pdusReadyCount: number;
  blueprints: CampaignBlueprint[];
  guardrails: GuardrailAlert[];
}

export function getMetaTargetingForSku(skuName: string): {
  ageRange: string;
  interests: string;
  geoHint: string;
} {
  const lower = skuName.toLowerCase();
  if (lower.includes('nitasan')) {
    return {
      ageRange: '24–50 th',
      interests: 'Kesehatan tubuh, obat herbal alami, apotek & toko obat, gaya hidup sehat',
      geoHint: 'Kota + radius 15 km',
    };
  }
  if (lower.includes('ambesir')) {
    return {
      ageRange: '28–55 th',
      interests: 'Klinik kesehatan, obat herbal tradisional, perawatan pencernaan, farmasi',
      geoHint: 'Kota + radius 15 km',
    };
  }
  if (lower.includes('salep') || lower.includes('velpo')) {
    return {
      ageRange: '22–50 th',
      interests: 'Perawatan kulit keluarga, P3K rumah tangga, toko obat & ritel kesehatan',
      geoHint: 'Kota + radius 12 km',
    };
  }
  // Default: Kapsida Botol / HS 12
  return {
    ageRange: '20–45 th',
    interests: 'Perawatan kulit & wajah, kesehatan herbal, apotek/toko obat lokal, UMKM kesehatan',
    geoHint: 'Kota + radius 15 km',
  };
}

const SKU_SHORT_TO_LABEL: Record<string, string> = {
  ksd: 'Kapsida Botol',
  khs: 'Kapsida HS 12',
  nts: 'Nitasan 12',
};

function pickWeakestCoreProduct(city: {
  ksdPct: number | null;
  khsPct: number | null;
  ntsPct: number | null;
  totalOutlet: number;
}): { name: string; reason: string } {
  const candidates: { key: 'ksd' | 'khs' | 'nts'; pct: number }[] = [];
  if (city.ksdPct !== null) candidates.push({ key: 'ksd', pct: city.ksdPct });
  if (city.khsPct !== null) candidates.push({ key: 'khs', pct: city.khsPct });
  if (city.ntsPct !== null) candidates.push({ key: 'nts', pct: city.ntsPct });

  if (city.totalOutlet === 0) {
    return {
      name: 'Kapsida Botol (Hero SKU)',
      reason: 'Belum ada transaksi di kota ini — gunakan produk paling dikenal untuk membuka pintu awal.',
    };
  }
  if (candidates.length === 0) {
    return {
      name: 'Kapsida Botol & Nitasan 12',
      reason: 'Bangun awareness dari lini utama berputar cepat agar mudah diterima outlet.',
    };
  }
  candidates.sort((a, b) => a.pct - b.pct);
  const weakest = candidates[0];
  const label = SKU_SHORT_TO_LABEL[weakest.key] || 'Kapsida Botol';
  return {
    name: label,
    reason: `Penetrasi ${label} baru ${fmtPct(weakest.pct, 0)} di kota ini — ruang tumbuh paling besar.`,
  };
}

export function computeMetaAdsStrategy(
  metrics: CombinedViewMetrics,
  datasets: Record<PduId, PduDataset>,
  unit: DisplayUnit,
  productFilter?: MetaAdsProductFilter
): MetaAdsStrategyResult {
  const suffix = unitSuffix(unit);
  const isKarton = unit === 'karton';
  const monthCount = Math.max(1, metrics.monthly.length);
  const activeCat: ProductCategoryId = productFilter?.category ?? 'all';
  const activeSku: string = productFilter?.skuKode ?? 'all';
  const isProductFiltered = activeCat !== 'all' || activeSku !== 'all';

  // Filter product mix strictly to chosen category / SKU (keep full total for share %)
  const totalRealisasiAll = metrics.productMix.reduce(
    (s, p) => s + (isKarton ? p.realisasiKarton : p.realisasiPcs),
    0
  );
  const scopedMixRaw = metrics.productMix.filter((p) => {
    if (activeSku !== 'all') return p.kode === activeSku;
    if (activeCat !== 'all') return getProductCategory(p.kode) === activeCat;
    return true;
  });
  const filterLabel =
    activeSku !== 'all'
      ? scopedMixRaw[0]?.displayName || activeSku
      : activeCat !== 'all'
      ? PRODUCT_CATEGORY_OPTIONS.find((x) => x.id === activeCat)?.label || activeCat
      : 'Semua Kategori';

  // Helper to read category-specific city penetration percentage when available
  const getFocusedCityPenetration = (c: {
    ksdPct: number | null;
    khsPct: number | null;
    ntsPct: number | null;
  }): { pct: number | null; label: string } => {
    if (activeSku === 'K05BT') return { pct: c.ksdPct, label: 'Kapsida Botol' };
    if (activeSku === 'K09BL') return { pct: c.khsPct, label: 'Kapsida HS 12' };
    if (activeSku === 'H01BS') return { pct: c.ntsPct, label: 'Nitasan 12' };
    if (activeCat === 'kapsida') {
      const vals = [c.ksdPct, c.khsPct].filter((v): v is number => v !== null);
      return {
        pct: vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null,
        label: 'Kapsida',
      };
    }
    if (activeCat === 'nitasan') return { pct: c.ntsPct, label: 'Nitasan' };
    return { pct: null, label: filterLabel };
  };

  // 1. Score & categorize every city from real 5-PDU coverage reports
  const allCities: CityAdsRecommendation[] = metrics.cities
    .filter((c) => c.outletResmi > 0 || c.totalOutlet > 0)
    .map((c) => {
      const pduProfile = PDU_MAP[c.pduId];
      const d = datasets[c.pduId];
      const outletGap = Math.max(0, c.outletResmi - c.totalOutlet);
      const cov = c.coveragePct;

      let quadrant: AdsQuadrant = 'repeat';
      let quadrantLabel = 'Dorong Repeat';
      let campaignObjective = 'Engagement & Pesan WhatsApp';
      let audienceHint = 'Pemilik Apotek/Toko Obat & konsumen lokal sekitar outlet aktif';
      let hookIdea = 'Edukasi manfaat berulang & promo re-order untuk outlet/pelanggan lama.';

      if (c.outletResmi > 0 && ((cov !== null && cov < 30) || (cov === null && c.totalOutlet === 0))) {
        quadrant = 'ekspansi';
        quadrantLabel = 'Area Kosong';
        campaignObjective = 'Leads / Click-to-WhatsApp';
        audienceHint = 'Target geo-radius kota: Pemilik Toko Obat, Apotek, & konsumen usia 25–54';
        hookIdea = 'Kenalkan produk resmi & arahkan pemesanan pertama lewat CS / distributor wilayah.';
      } else if (c.outletResmi > 0 && cov !== null && cov >= 65 && c.repeatPct >= 35) {
        quadrant = 'cross-sell';
        quadrantLabel = 'Cross-Sell & Scale';
        campaignObjective = 'Sales / Katalog Multi-SKU';
        audienceHint = 'Lookalike pelanggan aktif & audiens hangat di kota dengan jaringan kuat';
        hookIdea = 'Paket bundling lintas kategori agar outlet & pelanggan mencoba varian pendamping.';
      } else if (c.outlet1x > c.outletRepeat && c.totalOutlet > 0) {
        quadrant = 'repeat';
        quadrantLabel = 'Dorong Repeat';
        campaignObjective = 'Engagement & Retargeting';
        audienceHint = 'Retargeting interaksi lokal & audiens sekitar outlet yang baru order 1x';
        hookIdea = 'Testimoni lokal & pengingat stok ulang untuk mengubah order 1x menjadi langganan.';
      }

      // Compute weighted opportunity score (0..100) using real gap, coverage & focused product deficiency
      const focusedPen = getFocusedCityPenetration(c);
      const gapScore = Math.min(55, outletGap * 0.9);
      const effectiveDeficiency =
        isProductFiltered && focusedPen.pct !== null ? 100 - focusedPen.pct : cov !== null ? 100 - cov : 52;
      const deficiencyScore = Math.max(0, effectiveDeficiency * 0.35);
      const repeatRoomScore = c.totalOutlet > 0 ? Math.max(0, (100 - c.repeatPct) * 0.1) : 5;
      const priorityScore = Math.min(99, Math.round(gapScore + deficiencyScore + repeatRoomScore));

      const recProd = isProductFiltered
        ? {
            name: scopedMixRaw[0]?.displayName || filterLabel,
            reason:
              focusedPen.pct !== null
                ? `Penetrasi ${focusedPen.label} di kota ini baru ${fmtPct(focusedPen.pct, 0)} — ruang tumbuh kuat.`
                : `Difokuskan ke kategori ${filterLabel} pada ${fmtInt(outletGap)} outlet yang belum order.`,
          }
        : pickWeakestCoreProduct(c);

      return {
        key: `${c.pduId}-${c.kota}`,
        pduId: c.pduId,
        pduShortName: pduProfile?.shortName || c.pduId,
        pduName: pduProfile?.nama || c.pduId,
        pduColor: pduProfile?.color || '#0F766E',
        kota: c.kota,
        provinsi: c.provinsi,
        outletResmi: c.outletResmi,
        totalOutlet: c.totalOutlet,
        outletGap,
        outlet1x: c.outlet1x,
        outletRepeat: c.outletRepeat,
        coveragePct: c.coveragePct,
        repeatPct: c.repeatPct,
        totalPcs: c.totalPcs,
        totalKarton: c.totalKarton,
        quadrant,
        quadrantLabel,
        priorityScore,
        recommendedSku: recProd.name,
        recommendedReason: recProd.reason,
        campaignObjective,
        audienceHint,
        hookIdea,
        hasSalesData: Boolean(d?.hasSalesData),
      };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore || b.outletGap - a.outletGap);

  const ekspansiCities = allCities.filter((c) => c.quadrant === 'ekspansi');
  const repeatCities = allCities.filter((c) => c.quadrant === 'repeat');
  const crossSellCities = allCities.filter((c) => c.quadrant === 'cross-sell');
  const topOpportunityCities = allCities.slice(0, 10);

  // 2. Analyze SKU Stock Readiness vs Sales Velocity (scoped to active filter)
  const productReadiness: ProductAdsReadiness[] = scopedMixRaw
    .map((p) => {
      const realVal = isKarton ? p.realisasiKarton : p.realisasiPcs;
      const stockVal = isKarton ? p.stockLatestKarton : p.stockLatestPcs;
      const avgMonthly = realVal / monthCount;
      const stockMonths = avgMonthly > 0 ? stockVal / avgMonthly : stockVal > 0 ? 99 : null;
      const sharePct = totalRealisasiAll > 0 ? (realVal / totalRealisasiAll) * 100 : 0;

      let status: SkuAdsStatus = 'pantau';
      let statusLabel = 'Pantau';
      let actionNote = 'Kumpulkan data penjualan lebih banyak sebelum alokasi anggaran besar.';

      if (stockVal <= 0 && realVal > 0) {
        status = 'tahan-stok';
        statusLabel = 'Tahan · Stok Habis';
        actionNote = 'Jangan nyalakan ads sebelum restok (Selling-In) agar tidak kehabisan barang.';
      } else if (stockMonths !== null && stockMonths < 1.0 && realVal > 0) {
        status = 'tahan-stok';
        statusLabel = 'Isi Stok Dulu';
        actionNote = `Estimasi stok <1 bulan (${fmtDec(stockMonths, 1)} bln) — prioritaskan restok gudang dulu.`;
      } else if (stockMonths !== null && stockMonths >= 3.0 && stockVal > 0) {
        status = 'dorong-stok';
        statusLabel = 'Dorong Perputaran';
        actionNote =
          stockMonths >= 90
            ? 'Ada stok mengendap tanpa penjualan keluar — cocok untuk kampanye pengenalan & promo.'
            : `Stok cukup ${fmtDec(stockMonths, 1)} bulan — ideal didorong ads promo agar kas berputar lebih cepat.`;
      } else if (stockVal > 0 && realVal > 0) {
        status = 'siap-gas';
        statusLabel = 'Siap Gas Ads';
        actionNote = `Stok sehat (~${fmtDec(stockMonths ?? 0, 1)} bln) dan permintaan pasar sudah terbukti.`;
      }

      return {
        kode: p.kode,
        shortCode: p.shortCode,
        displayName: p.displayName,
        color: p.color,
        realisasiVal: Number(realVal.toFixed(isKarton ? 1 : 0)),
        stockVal: Number(stockVal.toFixed(isKarton ? 1 : 0)),
        sharePct: Number(sharePct.toFixed(1)),
        stockToSalesMonths: stockMonths !== null && stockMonths < 90 ? Number(stockMonths.toFixed(1)) : stockMonths,
        status,
        statusLabel,
        actionNote,
      };
    })
    .sort((a, b) => {
      const rank: Record<SkuAdsStatus, number> = {
        'siap-gas': 0,
        'dorong-stok': 1,
        'tahan-stok': 2,
        pantau: 3,
      };
      return rank[a.status] - rank[b.status] || b.stockVal - a.stockVal;
    });

  const readySkus = productReadiness.filter(
    (s) => s.status === 'siap-gas' || s.status === 'dorong-stok'
  );
  const holdSkus = productReadiness.filter((s) => s.status === 'tahan-stok');

  // 3. Build 3 actionable Meta Ads Campaign Blueprints
  const ekspansiTop = ekspansiCities.slice(0, 5);
  const repeatTop = repeatCities.slice(0, 5);
  const crossSellTop = crossSellCities.slice(0, 5);

  const ekspansiSkus = productReadiness
    .filter((s) => s.status === 'siap-gas')
    .slice(0, 2)
    .map((s) => s.displayName);
  const pushStockSkus = productReadiness
    .filter((s) => s.status === 'dorong-stok')
    .slice(0, 2)
    .map((s) => s.displayName);
  const fallbackHero = productReadiness[0]?.displayName || 'Kapsida Botol';

  const ekspansiGapSum = ekspansiCities.reduce((s, c) => s + c.outletGap, 0);
  const repeatTargetSum = repeatCities.reduce((s, c) => s + c.outlet1x, 0);
  const crossTargetSum = crossSellCities.reduce((s, c) => s + c.totalOutlet, 0);

  // Dynamic data-driven budget recommendation (clamped Rp 3 jt – Rp 50 jt / bulan)
  // Scale down proportionally when focused on a specific product category/SKU so budget stays realistic
  const focusRealisasi = scopedMixRaw.reduce(
    (s, p) => s + (isKarton ? p.realisasiKarton : p.realisasiPcs),
    0
  );
  const focusShareRatio =
    !isProductFiltered
      ? 1
      : totalRealisasiAll > 0 && focusRealisasi > 0
      ? Math.max(0.35, Math.min(1, focusRealisasi / totalRealisasiAll + 0.25))
      : 0.45;
  const rawMonthlyJt =
    (3 +
      ekspansiGapSum * 0.014 +
      (repeatTargetSum + metrics.outletDormant) * 0.009 +
      crossSellCities.length * 0.55 +
      readySkus.length * 0.35) *
    focusShareRatio;
  const recommendedMonthlyJt = Math.max(3, Math.min(50, Math.round(rawMonthlyJt)));
  const recommendedTotalRp = recommendedMonthlyJt * 1_000_000;
  const recommendedDailyRp = Math.round(recommendedTotalRp / 30);

  // Proportional pillar split strictly summing to 100%
  const wEkspansiRaw = Math.max(
    ekspansiCities.length > 0 ? 15 : 0,
    ekspansiGapSum * 1.15 + ekspansiCities.length * 6
  );
  const wRepeatRaw = Math.max(
    repeatCities.length > 0 || metrics.outletDormant > 0 ? 15 : 0,
    (repeatTargetSum + metrics.outletDormant) * 0.75 + repeatCities.length * 4
  );
  const wCrossRaw = Math.max(
    crossSellCities.length > 0 || pushStockSkus.length > 0 ? 12 : 0,
    crossSellCities.length * 10 + pushStockSkus.length * 18
  );
  const wSum = wEkspansiRaw + wRepeatRaw + wCrossRaw;

  let ekspansiSharePct = 45;
  let repeatSharePct = 30;
  let crossSellSharePct = 25;
  if (wSum > 0) {
    ekspansiSharePct = Math.round((wEkspansiRaw / wSum) * 100);
    repeatSharePct = Math.round((wRepeatRaw / wSum) * 100);
    crossSellSharePct = Math.max(0, 100 - ekspansiSharePct - repeatSharePct);
  }

  const budgetRecommendation: BudgetRecommendationMeta = {
    recommendedTotalRp,
    recommendedMonthlyJt,
    recommendedDailyRp,
    ekspansiWeightPct: ekspansiSharePct,
    repeatWeightPct: repeatSharePct,
    crossSellWeightPct: crossSellSharePct,
    breakdownReason: isProductFiltered
      ? `Fokus ${filterLabel}: dihitung otomatis dari ${fmtInt(ekspansiGapSum)} gap outlet area kosong, ${fmtInt(
          repeatTargetSum + metrics.outletDormant
        )} outlet 1x/dormant, dan ${readySkus.length} SKU siap iklan di kategori ini.`
      : `Dihitung otomatis dari ${fmtInt(ekspansiGapSum)} gap outlet area kosong (${ekspansiCities.length} kota), ${fmtInt(
          repeatTargetSum + metrics.outletDormant
        )} outlet 1x/dormant, dan ${readySkus.length} SKU dengan stok siap iklan.`,
  };

  // Auto-build top 6 priority city budget & targeting allocations
  const topSixForAlloc = allCities.slice(0, 6);
  const totalAllocWeight = topSixForAlloc.reduce(
    (sum, c) => sum + Math.max(10, c.priorityScore + Math.min(40, c.outletGap * 0.4)),
    0
  );
  const skuStatusMap = new Map<string, SkuAdsStatus>();
  for (const s of productReadiness) {
    skuStatusMap.set(s.displayName.toLowerCase(), s.status);
  }
  let usedPct = 0;
  const cityAllocations: CityBudgetAllocation[] = topSixForAlloc.map((c, idx) => {
    const rawW = Math.max(10, c.priorityScore + Math.min(40, c.outletGap * 0.4));
    const sharePct =
      idx === topSixForAlloc.length - 1
        ? Math.max(1, 100 - usedPct)
        : Math.max(5, Math.round((rawW / Math.max(1, totalAllocWeight)) * 100));
    usedPct += sharePct;

    // Pick ready SKU if recommended SKU is out-of-stock / thin
    const rawSkuStatus = skuStatusMap.get(c.recommendedSku.toLowerCase().replace(/\s*\(hero sku\)/i, '')) ?? 'pantau';
    const isThin = rawSkuStatus === 'tahan-stok';
    const targetSku = isThin && readySkus[0] ? readySkus[0].displayName : c.recommendedSku.replace(/\s*\(Hero SKU\)/i, '');
    const targeting = getMetaTargetingForSku(targetSku);

    return {
      key: c.key,
      kota: c.kota,
      provinsi: c.provinsi,
      pduShortName: c.pduShortName,
      pduColor: c.pduColor,
      quadrant: c.quadrant,
      quadrantLabel: c.quadrantLabel,
      priorityScore: c.priorityScore,
      outletGap: c.outletGap,
      coveragePct: c.coveragePct,
      sharePct,
      targetSku,
      skuReadyStatus: isThin && readySkus[0] ? readySkus[0].status : rawSkuStatus,
      ageRange: targeting.ageRange,
      geoRadius: c.outletGap >= 25 ? 'Kota + radius 20 km' : targeting.geoHint,
      audienceInterests: targeting.interests,
      rationale: isThin && readySkus[0]
        ? `Dialihkan ke ${readySkus[0].displayName} karena stok SKU awal tipis · fokus tutup ${fmtInt(c.outletGap)} gap outlet.`
        : c.recommendedReason,
    };
  });

  const blueprints: CampaignBlueprint[] = [
    {
      id: 'ekspansi',
      title: '1. Akuisisi Area Kosong',
      badge: 'Cold · Prioritas Utama',
      objective: 'Leads / Click-to-WhatsApp',
      color: '#DC2626',
      budgetSharePct: ekspansiSharePct,
      targetCities: ekspansiTop.map((c) => c.kota),
      targetCityCount: ekspansiCities.length,
      targetOutletCount: ekspansiGapSum,
      focusProducts: ekspansiSkus.length > 0 ? ekspansiSkus : [fallbackHero],
      audience: 'Pemilik Apotek/Toko Obat & konsumen lokal di kota cakupan <30%',
      placements: 'Instagram Reels, Facebook Feed & WhatsApp Status',
      contentAngle: 'Video singkat pengenalan produk resmi + kemudahan suplai melalui PDU wilayah setempat.',
      copyHook:
        ekspansiTop.length > 0
          ? `"Stok herbal laris ${ekspansiSkus[0] || fallbackHero} kini siap kirim di ${ekspansiTop
              .slice(0, 3)
              .map((c) => c.kota)
              .join(', ')}. Klik WhatsApp untuk katalog & info agen resmi!"`
          : `"Dapatkan pasokan resmi ${ekspansiSkus[0] || fallbackHero} langsung dari distributor area Anda."`,
      cta: 'Kirim Pesan WhatsApp',
      kpiFocus: 'Biaya per Lead (CPL) & Outlet Baru yang mulai order pertama',
    },
    {
      id: 'repeat',
      title: '2. Aktivasi Ulang & Repeat Order',
      badge: 'Warm · Retargeting',
      objective: 'Engagement & Pesan (Messages)',
      color: '#D97706',
      budgetSharePct: repeatSharePct,
      targetCities: repeatTop.map((c) => c.kota),
      targetCityCount: repeatCities.length,
      targetOutletCount: repeatTargetSum + metrics.outletDormant,
      focusProducts:
        pushStockSkus.length > 0
          ? [ekspansiSkus[0] || fallbackHero, pushStockSkus[0]]
          : [fallbackHero],
      audience: 'Pengunjung profil/video IG & area dengan dominasi order 1x serta outlet dormant',
      placements: 'Facebook & Instagram Stories, Feed Carousel',
      contentAngle: 'Testimoni pelanggan lokal, edukasi manfaat pemakaian rutin & promo restok berkala.',
      copyHook: `"Sudah pernah coba ${(ekspansiSkus[0] || fallbackHero)}? Banyak toko & pelanggan di ${
        repeatTop.slice(0, 2).map((c) => c.kota).join(' & ') || 'area Anda'
      } sudah repeat order bulan ini. Cek stok terbaru sekarang!"`,
      cta: 'Tanya Promo Restok',
      kpiFocus: 'Persentase Repeat Order & Reaktivasi Outlet Dormant',
    },
    {
      id: 'cross-sell',
      title: '3. Cross-Sell & Perputaran Stok',
      badge: 'Hot · Scale SKU',
      objective: 'Sales / Traffic Katalog',
      color: '#0F766E',
      budgetSharePct: crossSellSharePct,
      targetCities: crossSellTop.map((c) => c.kota),
      targetCityCount: crossSellCities.length,
      targetOutletCount: crossTargetSum,
      focusProducts:
        pushStockSkus.length > 0
          ? pushStockSkus
          : productReadiness.slice(0, 2).map((s) => s.displayName),
      audience: 'Lookalike audiens pembeli & area dengan cakupan outlet sudah tinggi (>=65%)',
      placements: 'Reels, Carousel Multi-Produk & Advantage+ Placements',
      contentAngle: 'Bundling SKU utama dengan SKU stok besar agar perputaran gudang lebih sehat.',
      copyHook: `"Lengkapkan etalase Anda dengan paket ${
        (pushStockSkus[0] || productReadiness[1]?.displayName || 'varian Herbacore lainnya')
      } — stok gudang melimpah, siap kirim hari ini!"`,
      cta: 'Lihat Paket & Pesan',
      kpiFocus: 'Penambahan SKU per Outlet & Penurunan Umur Stok',
    },
  ];

  // 4. Pre-launch Stock & Data Guardrails
  const guardrails: GuardrailAlert[] = [];
  const missingSalesPdus = PDU_PROFILES.filter((p) => !datasets[p.id]?.hasSalesData);
  const missingResmiPdus = PDU_PROFILES.filter((p) => (datasets[p.id]?.outletResmi || 0) === 0);

  if (missingSalesPdus.length > 0) {
    guardrails.push({
      level: 'warning',
      title: `${missingSalesPdus.length} PDU belum memiliki data transaksi`,
      detail: `${missingSalesPdus
        .map((p) => p.shortName)
        .join(', ')} masih berstatus Stok Saja — unggah Excel penjualan agar rekomendasi kota di wilayah tersebut akurat.`,
    });
  }

  if (holdSkus.length > 0) {
    guardrails.push({
      level: 'warning',
      title: `${holdSkus.length} produk perlu restok sebelum ads berat`,
      detail: `${holdSkus
        .slice(0, 3)
        .map((s) => `${s.displayName} (${fmtDec(s.stockVal, isKarton ? 1 : 0)} ${suffix})`)
        .join(', ')} — tahan promosi agresif untuk SKU ini hingga Selling-In masuk.`,
    });
  }

  if (missingResmiPdus.length > 0) {
    guardrails.push({
      level: 'info',
      title: `${missingResmiPdus.length} PDU belum punya daftar Master Outlet Resmi`,
      detail: `Unggah Master Outlet Resmi di menu Upload agar gap area kosong di ${missingResmiPdus
        .map((p) => p.shortName)
        .join(', ')} terbaca otomatis.`,
    });
  }

  if (readySkus.length > 0) {
    guardrails.push({
      level: 'ready',
      title: `${readySkus.length} produk stok aman & siap didorong Meta Ads`,
      detail: `${readySkus
        .slice(0, 4)
        .map((s) => s.displayName)
        .join(', ')} siap menjadi ujung tombak materi iklan bulan ini.`,
    });
  }

  // 5. Dynamic Executive Conclusion Narrative
  const topCity = ekspansiCities[0] || topOpportunityCities[0] || null;
  const topProduct = readySkus[0]?.displayName || productReadiness[0]?.displayName || 'Kapsida Botol';

  const conclusionHeadline = isProductFiltered
    ? holdSkus.length > 0 && readySkus.length === 0
      ? `Tahan iklan ${filterLabel} dulu — stok tipis, prioritaskan restok sebelum eksekusi`
      : `Fokus ${filterLabel}: rekomendasi ${fmtRupiahCompact(recommendedTotalRp)}/bln (${ekspansiSharePct}% ke area kosong)`
    : topCity
    ? `Rekomendasi otomatis ${fmtRupiahCompact(recommendedTotalRp)}/bln — alokasi terbesar (${ekspansiSharePct}%) ke ${ekspansiCities.length} kota area kosong`
    : `Rekomendasi otomatis ${fmtRupiahCompact(recommendedTotalRp)}/bln untuk repeat order & cross-sell di ${allCities.length} kota aktif`;

  const conclusionSummary = topCity
    ? `Dari konsolidasi laporan 5 PDU${isProductFiltered ? ` (fokus ${filterLabel})` : ''}, tercatat ${fmtInt(metrics.outletGap)} outlet resmi belum pernah order (${fmtInt(
        metrics.outletDormant
      )} dormant). Prioritas tercepat adalah mengaktifkan Meta Ads Click-to-WhatsApp di ${topCity.kota} (${
        topCity.pduShortName
      }, gap ${fmtInt(topCity.outletGap)} outlet) dengan produk utama ${topProduct}, sambil mendorong repeat order di ${
        repeatCities.length
      } kota bertumbuh.`
    : `Seluruh kota berdata saat ini sudah memiliki transaksi aktif. Gunakan Meta Ads untuk menaikkan frekuensi repeat order dan mempercepat perputaran stok ${topProduct}.`;

  return {
    conclusionHeadline,
    conclusionSummary,
    totalGapOutlet: metrics.outletGap,
    totalDormantOutlet: metrics.outletDormant,
    ekspansiCities,
    repeatCities,
    crossSellCities,
    allCities,
    topOpportunityCities,
    cityAllocations,
    budgetRecommendation,
    productReadiness,
    readySkus,
    holdSkus,
    pdusReadyCount: PDU_PROFILES.filter((p) => datasets[p.id]?.hasSalesData).length,
    blueprints,
    guardrails,
  };
}
