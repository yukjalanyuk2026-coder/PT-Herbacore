import {
  CityCoverageRow,
  DormantOutletItem,
  MonthlySummaryRow,
  PduDataset,
  PduId,
  RepeatBucket,
  SalesmanMetric,
  SellingInMonthly,
  TopRepeatOutlet,
} from '../types/data';
import { PDU_PROFILES, PRODUCT_MAP } from '../data/masterData';

export const MONTH_NAMES_ID: { no: number; name: string; short: string }[] = [
  { no: 1, name: 'Januari', short: 'Jan' },
  { no: 2, name: 'Februari', short: 'Feb' },
  { no: 3, name: 'Maret', short: 'Mar' },
  { no: 4, name: 'April', short: 'Apr' },
  { no: 5, name: 'Mei', short: 'Mei' },
  { no: 6, name: 'Juni', short: 'Jun' },
  { no: 7, name: 'Juli', short: 'Jul' },
  { no: 8, name: 'Agustus', short: 'Agu' },
  { no: 9, name: 'September', short: 'Sep' },
  { no: 10, name: 'Oktober', short: 'Okt' },
  { no: 11, name: 'November', short: 'Nov' },
  { no: 12, name: 'Desember', short: 'Des' },
];

export interface MonthComparison {
  hasData: boolean;
  monthNo: number;
  monthName: string;
  prevMonthName: string | null;
  realisasiPcs: number;
  realisasiKarton: number;
  prevRealisasiPcs: number;
  prevRealisasiKarton: number;
  realisasiDeltaPct: number | null;
  sellingInPcs: number;
  sellingInKarton: number;
  prevSellingInKarton: number;
  sellingInDeltaPct: number | null;
  outletOrder: number;
  newOutlet: number;
}

export interface CombinedViewMetrics {
  selectedDatasets: PduDataset[];
  pdusWithSales: number;
  pdusWithStock: number;
  totalRealisasiPcs: number;
  totalRealisasiKarton: number;
  totalSellingInPcs: number;
  totalSellingInKarton: number;
  totalSellingInDpp: number;
  totalSellingInNetto: number;
  selisihSiPduKarton: number;
  outletResmi: number;
  outletTransaksi: number;
  outletGap: number;
  coveragePct: number | null;
  outletAktif: number;
  outletDormant: number;
  outletRepeat: number;
  outlet1x: number;
  repeatRatePct: number | null;
  totalStockNovPcs: number;
  totalStockNovKarton: number;
  totalStockOctPcs: number;
  totalStockOctKarton: number;
  stockDeltaPct: number | null;
  stockDeltaPctKarton: number | null;
  monthly: MonthlySummaryRow[];
  allMonthly: MonthlySummaryRow[];
  availableYears: number[];
  selectedYear: number | 'all';
  availableMonths: number[];
  selectedMonth: number | 'all';
  monthComparison: MonthComparison | null;
  cities: CityCoverageRow[];
  dormantTop: DormantOutletItem[];
  repeatTop: TopRepeatOutlet[];
  repeatBuckets: RepeatBucket[];
  salesmen: SalesmanMetric[];
  channelSplit: { label: string; outlet: number; pcs: number }[];
  productMix: {
    kode: string;
    shortCode: string;
    displayName: string;
    color: string;
    realisasiPcs: number;
    realisasiKarton: number;
    stockLatestPcs: number;
    stockLatestKarton: number;
    sellingInKarton: number;
  }[];
  stockByPdu: {
    pduId: PduId;
    nama: string;
    shortName: string;
    color: string;
    octPcs: number;
    octKarton: number;
    novPcs: number;
    novKarton: number;
    deltaPct: number | null;
    deltaPctKarton: number | null;
    bySkuPcs: Record<string, number>;
    bySkuKarton: Record<string, number>;
  }[];
  sellingInMonthlyAgg: SellingInMonthly[];
  periodLabel: string;
  latestStockMonth: number;
}

export function computeCombinedMetrics(
  datasets: Record<PduId, PduDataset>,
  selectedPdu: PduId | 'all',
  selectedMonth: number | 'all' = 'all',
  selectedYear: number | 'all' = 'all'
): CombinedViewMetrics {
  const selectedDatasets =
    selectedPdu === 'all' ? Object.values(datasets) : [datasets[selectedPdu]];

  const pdusWithSales = selectedDatasets.filter((d) => d.hasSalesData).length;
  const pdusWithStock = selectedDatasets.filter((d) => d.hasStockData).length;

  // Discover all available years across monthly, stock, and selling-in data
  const yearSet = new Set<number>();
  for (const d of selectedDatasets) {
    for (const m of d.monthly) yearSet.add(m.tahun || 2026);
    for (const s of d.stock) yearSet.add(s.tahun || 2026);
    for (const s of d.sellingInMonthly) yearSet.add(s.tahun || 2026);
  }
  const availableYears = Array.from(yearSet).sort((a, b) => a - b);
  const effectiveYear =
    selectedYear !== 'all' && availableYears.includes(selectedYear) ? selectedYear : 'all';

  const matchesYear = (y: number | undefined) =>
    effectiveYear === 'all' ? true : (y || 2026) === effectiveYear;

  const showYearSuffix = effectiveYear === 'all' && availableYears.length > 1;

  // Monthly merge keyed by (tahun, bulanNo) so multi-year months never collide
  const monthMap = new Map<number, MonthlySummaryRow>();
  for (const d of selectedDatasets) {
    for (const m of d.monthly) {
      const yr = m.tahun || 2026;
      if (!matchesYear(yr)) continue;
      const key = yr * 100 + m.bulanNo;
      let row = monthMap.get(key);
      if (!row) {
        const shortBase = (MONTH_NAMES_ID.find((x) => x.no === m.bulanNo)?.short || m.bulan).toUpperCase();
        row = {
          tahun: yr,
          bulanNo: m.bulanNo,
          bulan: showYearSuffix ? `${shortBase} ${String(yr).slice(-2)}` : shortBase,
          realisasiPcs: 0,
          realisasiKarton: 0,
          outletOrder: 0,
          newOutlet: 0,
          sellingInPcs: 0,
          sellingInKarton: 0,
          selisihSiPduKarton: 0,
          byProductPcs: {},
          byProductKarton: {},
        };
        monthMap.set(key, row);
      }
      row.realisasiPcs += m.realisasiPcs;
      row.realisasiKarton = Number((row.realisasiKarton + m.realisasiKarton).toFixed(2));
      row.outletOrder += m.outletOrder;
      row.newOutlet += m.newOutlet;
      row.sellingInPcs += m.sellingInPcs;
      row.sellingInKarton = Number((row.sellingInKarton + m.sellingInKarton).toFixed(2));
      row.selisihSiPduKarton = Number((row.sellingInKarton - row.realisasiKarton).toFixed(2));
      for (const [k, v] of Object.entries(m.byProductPcs)) {
        row.byProductPcs[k] = (row.byProductPcs[k] || 0) + v;
      }
      for (const [k, v] of Object.entries(m.byProductKarton)) {
        row.byProductKarton[k] = Number(((row.byProductKarton[k] || 0) + v).toFixed(2));
      }
    }
  }
  const allMonthly = Array.from(monthMap.values()).sort(
    (a, b) => (a.tahun || 2026) * 100 + a.bulanNo - ((b.tahun || 2026) * 100 + b.bulanNo)
  );
  const filteredStockAll = selectedDatasets.flatMap((d) =>
    d.stock.filter((s) => matchesYear(s.tahun))
  );
  const allStockMonths = filteredStockAll.map((s) => s.bulanNo);
  const availableMonths = Array.from(
    new Set([...allMonthly.map((m) => m.bulanNo), ...allStockMonths])
  ).sort((a, b) => a - b);

  const monthly =
    selectedMonth === 'all'
      ? allMonthly
      : allMonthly.filter((m) => m.bulanNo === selectedMonth);

  // Month-over-month comparison when a specific month is chosen
  let monthComparison: MonthComparison | null = null;
  if (selectedMonth !== 'all') {
    const matchingRows = allMonthly.filter((m) => m.bulanNo === selectedMonth);
    const curRow = matchingRows[matchingRows.length - 1];
    const curYm = curRow ? (curRow.tahun || 2026) * 100 + curRow.bulanNo : null;
    const prevRow =
      curYm !== null
        ? [...allMonthly].filter((m) => (m.tahun || 2026) * 100 + m.bulanNo < curYm).pop()
        : [...allMonthly].filter((m) => m.bulanNo < selectedMonth).pop();
    const monthMeta = MONTH_NAMES_ID.find((x) => x.no === selectedMonth);
    const prevMeta = prevRow ? MONTH_NAMES_ID.find((x) => x.no === prevRow.bulanNo) : null;
    const hasMonthStock = allStockMonths.includes(selectedMonth);
    const curPcs = curRow?.realisasiPcs || 0;
    const curKtn = curRow?.realisasiKarton || 0;
    const prevPcs = prevRow?.realisasiPcs || 0;
    const prevKtn = prevRow?.realisasiKarton || 0;
    const curSiKtn = curRow?.sellingInKarton || 0;
    const prevSiKtn = prevRow?.sellingInKarton || 0;

    monthComparison = {
      hasData: Boolean(curRow) || hasMonthStock,
      monthNo: selectedMonth,
      monthName: monthMeta?.name || `Bulan ${selectedMonth}`,
      prevMonthName: prevMeta
        ? showYearSuffix && prevRow
          ? `${prevMeta.name} ${prevRow.tahun || 2026}`
          : prevMeta.name
        : null,
      realisasiPcs: curPcs,
      realisasiKarton: curKtn,
      prevRealisasiPcs: prevPcs,
      prevRealisasiKarton: prevKtn,
      realisasiDeltaPct:
        prevPcs > 0 && curRow ? Number((((curPcs - prevPcs) / prevPcs) * 100).toFixed(1)) : null,
      sellingInPcs: curRow?.sellingInPcs || 0,
      sellingInKarton: curSiKtn,
      prevSellingInKarton: prevSiKtn,
      sellingInDeltaPct:
        prevSiKtn > 0 && curRow ? Number((((curSiKtn - prevSiKtn) / prevSiKtn) * 100).toFixed(1)) : null,
      outletOrder: curRow?.outletOrder || 0,
      newOutlet: curRow?.newOutlet || 0,
    };
  }

  const sellingInMonthlyAggRaw = selectedDatasets.flatMap((d) =>
    d.sellingInMonthly.filter((s) => matchesYear(s.tahun))
  );
  const sellingInMonthlyAgg =
    selectedMonth === 'all'
      ? sellingInMonthlyAggRaw
      : sellingInMonthlyAggRaw.filter((s) => s.bulanNo === selectedMonth);

  const totalRealisasiPcs = monthly.reduce((a, b) => a + b.realisasiPcs, 0);
  const totalRealisasiKarton = Number(monthly.reduce((a, b) => a + b.realisasiKarton, 0).toFixed(2));
  const totalSellingInPcs = monthly.reduce((a, b) => a + b.sellingInPcs, 0);
  const totalSellingInKarton = Number(monthly.reduce((a, b) => a + b.sellingInKarton, 0).toFixed(2));

  const hasSiLineItems = sellingInMonthlyAggRaw.length > 0;
  const totalSellingInDpp = hasSiLineItems
    ? sellingInMonthlyAgg.reduce((a, b) => a + b.dpp, 0)
    : selectedDatasets.reduce((a, b) => a + b.sellingInDpp, 0);
  const totalSellingInNetto = hasSiLineItems
    ? sellingInMonthlyAgg.reduce((a, b) => a + b.netto, 0)
    : selectedDatasets.reduce((a, b) => a + b.sellingInNetto, 0);
  const selisihSiPduKarton = Number((totalSellingInKarton - totalRealisasiKarton).toFixed(2));

  const outletResmi = selectedDatasets.reduce((a, b) => a + b.outletResmi, 0);
  const outletTransaksi = selectedDatasets.reduce((a, b) => a + b.totalOutletTransaksi, 0);
  const outletGap = Math.max(0, outletResmi - outletTransaksi);
  const coveragePct = outletResmi > 0 ? Number(((outletTransaksi / outletResmi) * 100).toFixed(1)) : null;

  const outletAktif = selectedDatasets.reduce((a, b) => a + b.outletAktif, 0);
  const outletDormant = selectedDatasets.reduce((a, b) => a + b.outletDormant, 0);
  const outletRepeat = selectedDatasets.reduce((a, b) => a + b.outletRepeat, 0);
  const outlet1x = selectedDatasets.reduce((a, b) => a + b.outlet1x, 0);
  const repeatRatePct =
    outletTransaksi > 0 ? Number(((outletRepeat / outletTransaksi) * 100).toFixed(1)) : null;

  // Stock target period: either selectedMonth or latest available (tahun, bulanNo)
  const latestStockYm =
    filteredStockAll.length > 0
      ? Math.max(...filteredStockAll.map((s) => (s.tahun || 2026) * 100 + s.bulanNo))
      : 202611;
  const latestStockMonth = selectedMonth !== 'all' ? selectedMonth : latestStockYm % 100;
  const prevStockMonth = latestStockMonth > 1 ? latestStockMonth - 1 : 0;

  let totalStockNovPcs = 0;
  let totalStockNovKarton = 0;
  let totalStockOctPcs = 0;
  let totalStockOctKarton = 0;

  const stockByPdu = PDU_PROFILES.filter((p) => selectedPdu === 'all' || p.id === selectedPdu).map((p) => {
    const d = datasets[p.id];
    const pduStock = d.stock.filter((s) => matchesYear(s.tahun));
    const pduStockYms = Array.from(new Set(pduStock.map((s) => (s.tahun || 2026) * 100 + s.bulanNo))).sort(
      (a, b) => a - b
    );
    const matchingSelectedYm =
      selectedMonth !== 'all'
        ? pduStockYms.filter((ym) => ym % 100 === selectedMonth).pop()
        : undefined;
    const latestYm =
      selectedMonth !== 'all'
        ? matchingSelectedYm ?? null
        : pduStockYms[pduStockYms.length - 1] ?? null;
    const prevYm =
      latestYm !== null
        ? pduStockYms.filter((ym) => ym < latestYm).pop() ?? null
        : null;

    const novItems =
      latestYm !== null ? pduStock.filter((s) => (s.tahun || 2026) * 100 + s.bulanNo === latestYm) : [];
    const octItems =
      prevYm !== null ? pduStock.filter((s) => (s.tahun || 2026) * 100 + s.bulanNo === prevYm) : [];
    const novPcs = novItems.reduce((a, b) => a + b.qtyPcs, 0);
    const novKarton = Number(novItems.reduce((a, b) => a + b.karton, 0).toFixed(2));
    const octPcs = octItems.reduce((a, b) => a + b.qtyPcs, 0);
    const octKarton = Number(octItems.reduce((a, b) => a + b.karton, 0).toFixed(2));
    totalStockNovPcs += novPcs;
    totalStockNovKarton += novKarton;
    totalStockOctPcs += octPcs;
    totalStockOctKarton += octKarton;

    const bySkuPcs: Record<string, number> = {};
    const bySkuKarton: Record<string, number> = {};
    for (const s of novItems) {
      bySkuPcs[s.kodeProduk] = (bySkuPcs[s.kodeProduk] || 0) + s.qtyPcs;
      bySkuKarton[s.kodeProduk] = Number(((bySkuKarton[s.kodeProduk] || 0) + s.karton).toFixed(2));
    }

    return {
      pduId: p.id,
      nama: p.nama,
      shortName: p.shortName,
      color: p.color,
      octPcs: Math.round(octPcs),
      octKarton,
      novPcs: Math.round(novPcs),
      novKarton,
      deltaPct: octPcs > 0 ? Number((((novPcs - octPcs) / octPcs) * 100).toFixed(1)) : null,
      deltaPctKarton:
        octKarton > 0 ? Number((((novKarton - octKarton) / octKarton) * 100).toFixed(1)) : null,
      bySkuPcs,
      bySkuKarton,
    };
  });

  const stockDeltaPct =
    totalStockOctPcs > 0
      ? Number((((totalStockNovPcs - totalStockOctPcs) / totalStockOctPcs) * 100).toFixed(1))
      : null;
  const stockDeltaPctKarton =
    totalStockOctKarton > 0
      ? Number((((totalStockNovKarton - totalStockOctKarton) / totalStockOctKarton) * 100).toFixed(1))
      : null;

  // Product mix merge
  const skuKeys = new Set<string>();
  allMonthly.forEach((m) => Object.keys(m.byProductPcs).forEach((k) => skuKeys.add(k)));
  selectedDatasets.forEach((d) =>
    d.stock.filter((s) => matchesYear(s.tahun)).forEach((s) => skuKeys.add(s.kodeProduk))
  );

  const productMix = Array.from(skuKeys)
    .map((kode) => {
      const meta = PRODUCT_MAP[kode];
      const realisasiPcs = monthly.reduce((a, b) => a + (b.byProductPcs[kode] || 0), 0);
      const realisasiKarton = Number(
        monthly.reduce((a, b) => a + (b.byProductKarton[kode] || 0), 0).toFixed(2)
      );
      const getLatestItemsForPdu = (d: PduDataset) => {
        const pduStock = d.stock.filter((s) => matchesYear(s.tahun));
        const pduYms = Array.from(new Set(pduStock.map((s) => (s.tahun || 2026) * 100 + s.bulanNo))).sort(
          (a, b) => a - b
        );
        const targetYm =
          selectedMonth !== 'all'
            ? pduYms.filter((ym) => ym % 100 === selectedMonth).pop()
            : pduYms[pduYms.length - 1];
        if (!targetYm) return [];
        return pduStock.filter(
          (s) => (s.tahun || 2026) * 100 + s.bulanNo === targetYm && s.kodeProduk === kode
        );
      };
      const stockLatestPcs = selectedDatasets.reduce(
        (sum, d) => sum + getLatestItemsForPdu(d).reduce((a, b) => a + b.qtyPcs, 0),
        0
      );
      const stockLatestKarton = Number(
        selectedDatasets
          .reduce((sum, d) => sum + getLatestItemsForPdu(d).reduce((a, b) => a + b.karton, 0), 0)
          .toFixed(2)
      );
      const sellingInKarton = Number(
        sellingInMonthlyAgg
          .filter((s) => s.kodeProduk === kode)
          .reduce((a, b) => a + b.karton, 0)
          .toFixed(2)
      );
      return {
        kode,
        shortCode: meta?.shortCode || kode,
        displayName: meta?.displayName || kode,
        color: meta?.color || '#64748B',
        realisasiPcs: Math.round(realisasiPcs),
        realisasiKarton,
        stockLatestPcs: Math.round(stockLatestPcs),
        stockLatestKarton,
        sellingInKarton,
      };
    })
    .sort((a, b) => b.realisasiPcs + b.stockLatestPcs - (a.realisasiPcs + a.stockLatestPcs));

  // Merge repeat buckets
  const bucketMap = new Map<string, RepeatBucket>();
  for (const d of selectedDatasets) {
    for (const b of d.repeatBuckets) {
      const prev = bucketMap.get(b.label) || {
        label: b.label,
        outletCount: 0,
        totalPcs: 0,
        totalKarton: 0,
      };
      prev.outletCount += b.outletCount;
      prev.totalPcs += b.totalPcs;
      prev.totalKarton = Number((prev.totalKarton + b.totalKarton).toFixed(2));
      bucketMap.set(b.label, prev);
    }
  }

  // Merge channel split
  const chanMap = new Map<string, { label: string; outlet: number; pcs: number }>();
  for (const d of selectedDatasets) {
    for (const c of d.channelSplit) {
      const prev = chanMap.get(c.label) || { label: c.label, outlet: 0, pcs: 0 };
      prev.outlet += c.outlet;
      prev.pcs += c.pcs;
      chanMap.set(c.label, prev);
    }
  }

  const monthNameSelected =
    selectedMonth === 'all'
      ? null
      : MONTH_NAMES_ID.find((x) => x.no === selectedMonth)?.name || `Bulan ${selectedMonth}`;

  const firstRow = allMonthly[0];
  const lastRow = allMonthly[allMonthly.length - 1];
  const yearLabel =
    effectiveYear !== 'all'
      ? String(effectiveYear)
      : availableYears.length > 1
      ? `${availableYears[0]}–${availableYears[availableYears.length - 1]}`
      : String(availableYears[0] || 2026);
  const scopePrefix =
    selectedPdu === 'all'
      ? 'Regional 5 PDU'
      : PDU_PROFILES.find((p) => p.id === selectedPdu)?.nama || selectedPdu;
  const periodRangeLabel =
    firstRow && lastRow
      ? firstRow.bulanNo === lastRow.bulanNo && (firstRow.tahun || 2026) === (lastRow.tahun || 2026)
        ? `${MONTH_NAMES_ID.find((x) => x.no === firstRow.bulanNo)?.short || firstRow.bulan} ${firstRow.tahun || 2026}`
        : `${MONTH_NAMES_ID.find((x) => x.no === firstRow.bulanNo)?.short || firstRow.bulan} ${firstRow.tahun || 2026} – ${MONTH_NAMES_ID.find((x) => x.no === lastRow.bulanNo)?.short || lastRow.bulan} ${lastRow.tahun || 2026}`
      : yearLabel;

  const periodLabel = monthNameSelected
    ? `${scopePrefix} · ${monthNameSelected} ${yearLabel}`
    : selectedPdu === 'all'
    ? `Regional 5 PDU · ${periodRangeLabel}`
    : effectiveYear !== 'all'
    ? `${scopePrefix} · ${periodRangeLabel}`
    : datasets[selectedPdu].periodLabel;

  return {
    selectedDatasets,
    pdusWithSales,
    pdusWithStock,
    totalRealisasiPcs: Math.round(totalRealisasiPcs),
    totalRealisasiKarton,
    totalSellingInPcs: Math.round(totalSellingInPcs),
    totalSellingInKarton,
    totalSellingInDpp,
    totalSellingInNetto,
    selisihSiPduKarton,
    outletResmi,
    outletTransaksi,
    outletGap,
    coveragePct,
    outletAktif,
    outletDormant,
    outletRepeat,
    outlet1x,
    repeatRatePct,
    totalStockNovPcs: Math.round(totalStockNovPcs),
    totalStockNovKarton: Number(totalStockNovKarton.toFixed(2)),
    totalStockOctPcs: Math.round(totalStockOctPcs),
    totalStockOctKarton: Number(totalStockOctKarton.toFixed(2)),
    stockDeltaPct,
    stockDeltaPctKarton,
    monthly,
    allMonthly,
    availableYears,
    selectedYear: effectiveYear,
    availableMonths,
    selectedMonth,
    monthComparison,
    cities: selectedDatasets.flatMap((d) => d.cities).sort((a, b) => b.totalPcs - a.totalPcs),
    dormantTop: selectedDatasets.flatMap((d) => d.dormantTop).sort((a, b) => b.totalPcs - a.totalPcs),
    repeatTop: selectedDatasets.flatMap((d) => d.repeatTop).sort((a, b) => b.totalPcs - a.totalPcs),
    repeatBuckets: Array.from(bucketMap.values()),
    salesmen: selectedDatasets.flatMap((d) => d.salesmen).sort((a, b) => b.totalPcs - a.totalPcs),
    channelSplit: Array.from(chanMap.values()).sort((a, b) => b.pcs - a.pcs),
    productMix,
    stockByPdu,
    sellingInMonthlyAgg,
    periodLabel,
    latestStockMonth: prevStockMonth ? latestStockMonth : 11,
  };
}
