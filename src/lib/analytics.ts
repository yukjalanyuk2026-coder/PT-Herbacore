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
  monthly: MonthlySummaryRow[];
  allMonthly: MonthlySummaryRow[];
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
  selectedMonth: number | 'all' = 'all'
): CombinedViewMetrics {
  const selectedDatasets =
    selectedPdu === 'all' ? Object.values(datasets) : [datasets[selectedPdu]];

  const pdusWithSales = selectedDatasets.filter((d) => d.hasSalesData).length;
  const pdusWithStock = selectedDatasets.filter((d) => d.hasStockData).length;

  // Monthly merge
  const monthMap = new Map<number, MonthlySummaryRow>();
  for (const d of selectedDatasets) {
    for (const m of d.monthly) {
      let row = monthMap.get(m.bulanNo);
      if (!row) {
        row = {
          bulanNo: m.bulanNo,
          bulan: m.bulan,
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
        monthMap.set(m.bulanNo, row);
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
  const allMonthly = Array.from(monthMap.values()).sort((a, b) => a.bulanNo - b.bulanNo);
  const allStockMonths = selectedDatasets.flatMap((d) => d.stock.map((s) => s.bulanNo));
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
    const curRow = allMonthly.find((m) => m.bulanNo === selectedMonth);
    const prevRow =
      selectedMonth > 1
        ? allMonthly.find((m) => m.bulanNo === selectedMonth - 1) ||
          [...allMonthly].filter((m) => m.bulanNo < selectedMonth).pop()
        : undefined;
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
      prevMonthName: prevMeta?.name || null,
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

  const sellingInMonthlyAggRaw = selectedDatasets.flatMap((d) => d.sellingInMonthly);
  const sellingInMonthlyAgg =
    selectedMonth === 'all'
      ? sellingInMonthlyAggRaw
      : sellingInMonthlyAggRaw.filter((s) => s.bulanNo === selectedMonth);

  const totalRealisasiPcs = monthly.reduce((a, b) => a + b.realisasiPcs, 0);
  const totalRealisasiKarton = Number(monthly.reduce((a, b) => a + b.realisasiKarton, 0).toFixed(2));
  const totalSellingInPcs = monthly.reduce((a, b) => a + b.sellingInPcs, 0);
  const totalSellingInKarton = Number(monthly.reduce((a, b) => a + b.sellingInKarton, 0).toFixed(2));

  const totalSellingInDpp =
    selectedMonth === 'all'
      ? selectedDatasets.reduce((a, b) => a + b.sellingInDpp, 0)
      : sellingInMonthlyAgg.reduce((a, b) => a + b.dpp, 0);
  const totalSellingInNetto =
    selectedMonth === 'all'
      ? selectedDatasets.reduce((a, b) => a + b.sellingInNetto, 0)
      : sellingInMonthlyAgg.reduce((a, b) => a + b.netto, 0);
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

  // Stock target month: either selectedMonth or latest available month
  const latestStockMonth =
    selectedMonth !== 'all'
      ? selectedMonth
      : allStockMonths.length > 0
      ? Math.max(...allStockMonths)
      : 11;
  const prevStockMonth = latestStockMonth > 1 ? latestStockMonth - 1 : 0;

  let totalStockNovPcs = 0;
  let totalStockNovKarton = 0;
  let totalStockOctPcs = 0;
  let totalStockOctKarton = 0;

  const stockByPdu = PDU_PROFILES.filter((p) => selectedPdu === 'all' || p.id === selectedPdu).map((p) => {
    const d = datasets[p.id];
    const latestMonth =
      selectedMonth !== 'all'
        ? selectedMonth
        : d.stock.length > 0
        ? Math.max(...d.stock.map((s) => s.bulanNo))
        : 11;
    const prevMonth = latestMonth - 1;
    const novItems = d.stock.filter((s) => s.bulanNo === latestMonth);
    const octItems = prevMonth >= 1 ? d.stock.filter((s) => s.bulanNo === prevMonth) : [];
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
      bySkuPcs,
      bySkuKarton,
    };
  });

  const stockDeltaPct =
    totalStockOctPcs > 0
      ? Number((((totalStockNovPcs - totalStockOctPcs) / totalStockOctPcs) * 100).toFixed(1))
      : null;

  // Product mix merge
  const skuKeys = new Set<string>();
  allMonthly.forEach((m) => Object.keys(m.byProductPcs).forEach((k) => skuKeys.add(k)));
  selectedDatasets.forEach((d) => d.stock.forEach((s) => skuKeys.add(s.kodeProduk)));

  const productMix = Array.from(skuKeys)
    .map((kode) => {
      const meta = PRODUCT_MAP[kode];
      const realisasiPcs = monthly.reduce((a, b) => a + (b.byProductPcs[kode] || 0), 0);
      const realisasiKarton = Number(
        monthly.reduce((a, b) => a + (b.byProductKarton[kode] || 0), 0).toFixed(2)
      );
      const stockLatestPcs = selectedDatasets.reduce((sum, d) => {
        const m =
          selectedMonth !== 'all'
            ? selectedMonth
            : d.stock.length > 0
            ? Math.max(...d.stock.map((s) => s.bulanNo))
            : latestStockMonth;
        return (
          sum +
          d.stock
            .filter((s) => s.bulanNo === m && s.kodeProduk === kode)
            .reduce((a, b) => a + b.qtyPcs, 0)
        );
      }, 0);
      const stockLatestKarton = Number(
        selectedDatasets
          .reduce((sum, d) => {
            const m =
              selectedMonth !== 'all'
                ? selectedMonth
                : d.stock.length > 0
                ? Math.max(...d.stock.map((s) => s.bulanNo))
                : latestStockMonth;
            return (
              sum +
              d.stock
                .filter((s) => s.bulanNo === m && s.kodeProduk === kode)
                .reduce((a, b) => a + b.karton, 0)
            );
          }, 0)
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

  const periodLabel = monthNameSelected
    ? `${selectedPdu === 'all' ? 'Regional 5 PDU' : PDU_PROFILES.find((p) => p.id === selectedPdu)?.nama || selectedPdu} · ${monthNameSelected} 2026`
    : selectedPdu === 'all'
    ? `Regional 5 PDU · Mei – Nov 2026`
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
    monthly,
    allMonthly,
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
