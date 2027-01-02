import {
  DisplayUnit,
  NavTab,
  PduDataset,
  PduId,
} from '../types/data';
import { PDU_MAP, PDU_PROFILES, PRODUCT_MAP } from '../data/masterData';
import { CombinedViewMetrics, MONTH_NAMES_ID } from './analytics';
import { computeMetaAdsStrategy, getProductCategory, PRODUCT_CATEGORY_OPTIONS } from './metaAdsStrategy';
import { computeRegionalPriorityReport } from './regionalPriority';

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsvContent(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  // UTF-8 BOM ensures Microsoft Excel & Google Sheets preserve Indonesian text cleanly
  return `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}`;
}

function triggerCsvDownload(csv: string, fileName: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'all';
}

export interface CsvExportOptions {
  activeTab: NavTab;
  metrics: CombinedViewMetrics;
  datasets: Record<PduId, PduDataset>;
  selectedPdu: PduId | 'all';
  selectedYear: number | 'all';
  selectedMonth: number | 'all';
  unit: DisplayUnit;
}

export interface CsvExportResult {
  fileName: string;
  rowCount: number;
}

export function exportCurrentTableToCsv(options: CsvExportOptions): CsvExportResult {
  const { activeTab, metrics, datasets, selectedPdu, selectedYear, selectedMonth, unit } = options;

  const pduSlug =
    activeTab === 'distributor' || selectedPdu === 'all' ? '5pdu' : slugify(selectedPdu);
  const monthMeta =
    selectedMonth !== 'all'
      ? MONTH_NAMES_ID.find((m) => m.no === selectedMonth)?.short || String(selectedMonth)
      : '';
  const periodSlug = monthMeta
    ? `${slugify(monthMeta)}${selectedYear !== 'all' ? `-${selectedYear}` : ''}`
    : selectedYear !== 'all'
    ? String(selectedYear)
    : 'semua-bulan';
  const dateStamp = new Date().toISOString().slice(0, 10);

  let headers: string[] = [];
  let rows: unknown[][] = [];

  if (activeTab === 'overview') {
    headers = [
      'Tahun',
      'Bulan',
      'Realisasi (PCS)',
      'Realisasi (Karton)',
      'Selling-In (PCS)',
      'Selling-In (Karton)',
      'Selisih SI vs Realisasi (Karton)',
      'Outlet Order',
      'Outlet Baru',
    ];
    rows = metrics.monthly.map((m) => [
      m.tahun || 2026,
      m.bulan,
      Math.round(m.realisasiPcs),
      Number(m.realisasiKarton.toFixed(2)),
      Math.round(m.sellingInPcs),
      Number(m.sellingInKarton.toFixed(2)),
      Number(m.selisihSiPduKarton.toFixed(2)),
      m.outletOrder,
      m.newOutlet,
    ]);
  } else if (activeTab === 'distributor') {
    headers = [
      'Distributor (PDU)',
      'Wilayah',
      'Periode',
      'Realisasi (PCS)',
      'Realisasi (Karton)',
      'Selling-In (PCS)',
      'Selling-In (Karton)',
      'Selling-In DPP (Rp)',
      'Selling-In Netto (Rp)',
      'Outlet Resmi',
      'Outlet Transaksi',
      'Outlet Aktif',
      'Outlet Dormant',
      'Outlet Repeat',
      'Sisa Stok Akhir (PCS)',
      'Sisa Stok Akhir (Karton)',
      'File Sumber',
    ];
    rows = PDU_PROFILES.map((prof) => {
      const d = datasets[prof.id];
      const matchesYr = (y?: number) => selectedYear === 'all' || (y || 2026) === selectedYear;
      const matchesMo = (m: number) => selectedMonth === 'all' || m === selectedMonth;
      const mRows = d.monthly.filter((r) => matchesYr(r.tahun) && matchesMo(r.bulanNo));
      const siRows = d.sellingInMonthly.filter((r) => matchesYr(r.tahun) && matchesMo(r.bulanNo));
      const stPool = d.stock.filter((r) => matchesYr(r.tahun) && matchesMo(r.bulanNo));
      const latestStYm = stPool.reduce((mx, r) => Math.max(mx, (r.tahun || 2026) * 100 + r.bulanNo), 0);
      const latestStock = latestStYm > 0 ? stPool.filter((r) => (r.tahun || 2026) * 100 + r.bulanNo === latestStYm) : [];

      const realisasiPcs = mRows.reduce((s, r) => s + r.realisasiPcs, 0);
      const realisasiKtn = mRows.reduce((s, r) => s + r.realisasiKarton, 0);
      const siPcs = siRows.length > 0 ? siRows.reduce((s, r) => s + r.qtyPcs, 0) : mRows.reduce((s, r) => s + r.sellingInPcs, 0);
      const siKtn = siRows.length > 0 ? siRows.reduce((s, r) => s + r.karton, 0) : mRows.reduce((s, r) => s + r.sellingInKarton, 0);
      const siDpp = siRows.length > 0 ? siRows.reduce((s, r) => s + r.dpp, 0) : selectedMonth === 'all' && selectedYear === 'all' ? d.sellingInDpp : 0;
      const siNetto = siRows.length > 0 ? siRows.reduce((s, r) => s + r.netto, 0) : selectedMonth === 'all' && selectedYear === 'all' ? d.sellingInNetto : 0;

      return [
        prof.nama,
        prof.regionLabel,
        d.periodLabel,
        Math.round(realisasiPcs),
        Number(realisasiKtn.toFixed(2)),
        Math.round(siPcs),
        Number(siKtn.toFixed(2)),
        Math.round(siDpp),
        Math.round(siNetto),
        d.outletResmi,
        d.totalOutletTransaksi,
        d.outletAktif,
        d.outletDormant,
        d.outletRepeat,
        Math.round(latestStock.reduce((s, r) => s + r.qtyPcs, 0)),
        Number(latestStock.reduce((s, r) => s + r.karton, 0).toFixed(2)),
        d.fileName || 'Snapshot Awal',
      ];
    });
  } else if (activeTab === 'wilayah') {
    headers = [
      'Distributor',
      'Provinsi',
      'Kota/Kabupaten',
      'Outlet Resmi',
      'Total Outlet',
      '1x Order',
      'Repeat Order',
      '% Repeat',
      '% Cakupan',
      'Total PCS',
      'Total Karton',
      'Avail KSD (%)',
      'Avail KHS (%)',
      'Avail NTS (%)',
    ];
    rows = metrics.cities.map((c) => [
      PDU_MAP[c.pduId]?.nama || c.pduId,
      c.provinsi,
      c.kota,
      c.outletResmi,
      c.totalOutlet,
      c.outlet1x,
      c.outletRepeat,
      c.repeatPct,
      c.coveragePct ?? '',
      Math.round(c.totalPcs),
      Number(c.totalKarton.toFixed(2)),
      c.ksdPct ?? '',
      c.khsPct ?? '',
      c.ntsPct ?? '',
    ]);
  } else if (activeTab === 'stok') {
    headers = [
      'Distributor',
      'Tahun',
      'Bulan',
      'Kode Produk',
      'Nama Produk',
      'Satuan Asli',
      'Qty Asli',
      'Konversi PCS',
      'Stok Akhir (PCS)',
      'Stok Akhir (Karton)',
      'Stok Awal (PCS)',
      'Masuk (PCS)',
      'Keluar (PCS)',
      'Rusak (PCS)',
    ];
    const matchesYr = (y?: number) => selectedYear === 'all' || (y || 2026) === selectedYear;
    const matchesMo = (m: number) => selectedMonth === 'all' || m === selectedMonth;
    rows = metrics.selectedDatasets.flatMap((d) =>
      d.stock
        .filter((s) => matchesYr(s.tahun) && matchesMo(s.bulanNo))
        .map((s) => [
          PDU_MAP[s.pduId]?.nama || s.pduId,
          s.tahun || 2026,
          s.bulan,
          s.kodeProduk,
          PRODUCT_MAP[s.kodeProduk]?.displayName || s.kodeProduk,
          s.satuanAsli,
          s.qtyAsli,
          s.konversiPcs,
          Math.round(s.qtyPcs),
          Number(s.karton.toFixed(2)),
          s.stokAwalPcs !== undefined ? Math.round(s.stokAwalPcs) : '',
          s.masukPcs !== undefined ? Math.round(s.masukPcs) : '',
          s.keluarPcs !== undefined ? Math.round(s.keluarPcs) : '',
          s.rusakPcs !== undefined ? Math.round(s.rusakPcs) : '',
        ])
    );
  } else if (activeTab === 'outlet') {
    headers = [
      'Status',
      'Distributor',
      'Kota',
      'Nama Outlet',
      'Tipe',
      'Sales',
      'Jumlah Order',
      'Total PCS',
      'Total Karton',
      'Keterangan',
    ];
    const repeatRows = metrics.repeatTop.map((o) => [
      'Top Repeat',
      PDU_MAP[o.pduId]?.nama || o.pduId,
      o.kota,
      o.namaOutlet,
      o.tipe,
      o.sales,
      o.jmlOrder,
      Math.round(o.totalPcs),
      Number(o.totalKarton.toFixed(2)),
      `ID: ${o.idOutlet}`,
    ]);
    const dormantRows = metrics.dormantTop.map((o) => [
      'Dormant',
      PDU_MAP[o.pduId]?.nama || o.pduId,
      o.kota,
      o.namaOutlet,
      o.tipe,
      o.sales,
      '',
      Math.round(o.totalPcs),
      Number(o.totalKarton.toFixed(2)),
      `Terakhir: ${o.bulanTerakhir}${o.bulanIdle ? ` (${o.bulanIdle} bln idle)` : ''} · Prioritas: ${o.prioritas}`,
    ]);
    rows = [...repeatRows, ...dormantRows];
  } else if (activeTab === 'produk') {
    headers = [
      'Kode SKU',
      'Singkatan',
      'Nama Produk',
      'Kategori Produk',
      'Realisasi (PCS)',
      'Realisasi (Karton)',
      'Selling-In (Karton)',
      'Stok Akhir (PCS)',
      'Stok Akhir (Karton)',
    ];
    const catLabelMap = new Map(PRODUCT_CATEGORY_OPTIONS.map((c) => [c.id, c.label]));
    rows = metrics.productMix.map((p) => [
      p.kode,
      p.shortCode,
      p.displayName,
      catLabelMap.get(getProductCategory(p.kode)) || 'Lainnya',
      Math.round(p.realisasiPcs),
      Number(p.realisasiKarton.toFixed(2)),
      Number(p.sellingInKarton.toFixed(2)),
      Math.round(p.stockLatestPcs),
      Number(p.stockLatestKarton.toFixed(2)),
    ]);
  } else if (activeTab === 'meta-ads') {
    const strategy = computeMetaAdsStrategy(metrics, datasets, unit);
    headers = [
      'Kota/Kabupaten',
      'Provinsi',
      'Distributor',
      'Pilar Strategi',
      'Skor Prioritas',
      'Gap Outlet Resmi',
      '% Cakupan',
      'Porsi Budget (%)',
      'Estimasi Budget/Bulan (Rp)',
      'Produk Fokus',
      'Status Stok SKU',
      'Radius Geo',
      'Rentang Usia',
    ];
    rows = strategy.cityAllocations.map((c) => [
      c.kota,
      c.provinsi,
      c.pduShortName,
      c.quadrantLabel,
      c.priorityScore,
      c.outletGap,
      c.coveragePct ?? '',
      c.sharePct,
      Math.round((strategy.budgetRecommendation.recommendedTotalRp * c.sharePct) / 100),
      c.targetSku,
      c.skuReadyStatus,
      c.geoRadius,
      c.ageRange,
    ]);
  } else if (activeTab === 'prioritas') {
    const prio = computeRegionalPriorityReport(datasets);
    headers = [
      'Jenis',
      'Nama',
      'Provinsi / Pulau',
      'Distributor',
      'Status / Prioritas',
      'Outlet Aktif',
      'Outlet Resmi',
      'Gap Belum Order',
      '% Cakupan',
      'Rekomendasi Aksi',
    ];
    const provRows = prio.provinces.map((p) => [
      'Provinsi',
      p.name,
      p.regionLabel,
      p.assignedPdus.map((o) => o.shortName).join(', ') || 'Belum ada PDU',
      p.status === 'needs-distributor'
        ? `Butuh Distributor (${p.priorityTier})`
        : p.status === 'assigned-empty'
        ? 'Ada PDU · 0 Transaksi'
        : p.status === 'assigned-no-data'
        ? 'PDU Belum Upload'
        : 'Sudah Aktif',
      p.activeOutlets,
      p.officialOutlets,
      Math.max(0, p.officialOutlets - p.activeOutlets),
      p.officialOutlets > 0 ? Number(((p.activeOutlets / p.officialOutlets) * 100).toFixed(1)) : '',
      p.recommendation,
    ]);
    const cityRows = prio.cities.map((c) => [
      'Kota',
      c.kota,
      c.provinsi,
      c.pduShortName,
      c.priorityTier,
      c.totalOutlet,
      c.outletResmi,
      c.outletGap,
      c.coveragePct ?? '',
      c.actionLabel,
    ]);
    rows = [...provRows, ...cityRows];
  }

  const fileName = `Herbacore_${activeTab}_${pduSlug}_${periodSlug}_${dateStamp}.csv`;
  const csv = buildCsvContent(headers, rows);
  triggerCsvDownload(csv, fileName);

  return { fileName, rowCount: rows.length };
}
