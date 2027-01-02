export type PduId = 'bina-mitra' | 'binaya' | 'bouty' | 'parama' | 'djs';

export type NavTab = 'overview' | 'distributor' | 'wilayah' | 'prioritas' | 'stok' | 'outlet' | 'produk' | 'meta-ads';

export type DisplayUnit = 'pcs' | 'karton';

export interface ProductMaster {
  kode: string;
  shortCode: string;
  nama: string;
  displayName: string;
  satuan1: string;
  satuan2: string;
  satuan2Factor: number;
  isiKarton: number;
  kodePpic: string;
  aktif: boolean;
  color: string;
}

export interface PduProfile {
  id: PduId;
  nama: string;
  shortName: string;
  regionLabel: string;
  provinces: string[];
  color: string;
  accentBg: string;
  rawNotes: string;
  defaultUnitHints: string[];
}

export interface StandardTransaction {
  id: string;
  pduId: PduId;
  bulanNo: number; // 1..12
  bulan: string; // MEI, JUNI, ...
  tahun: number;
  tanggal: string; // YYYY-MM-DD or ''
  noFaktur: string;
  idOutlet: string;
  namaOutletAsli: string;
  namaOutletStandar: string;
  tipeOutlet: 'Apotek' | 'PBF/Grosir' | 'Klinik/RS' | 'Toko Obat' | 'Lainnya';
  kota: string;
  provinsi: string;
  sales: string;
  kodeProduk: string;
  satuanAsli: string;
  qtyAsli: number;
  konversiPcs: number;
  qtyPcs: number;
  karton: number;
  isRepeat: boolean;
}

export interface StockRecord {
  pduId: PduId;
  tahun?: number;
  bulanNo: number;
  bulan: string;
  kodeProduk: string;
  satuanAsli: string;
  qtyAsli: number;
  konversiPcs: number;
  qtyPcs: number;
  karton: number;
  stokAwalPcs?: number;
  masukPcs?: number;
  keluarPcs?: number;
  rusakPcs?: number;
}

export interface SellingInMonthly {
  pduId: PduId;
  tahun?: number;
  bulanNo: number;
  bulan: string;
  kodeProduk: string;
  qtyPcs: number;
  karton: number;
  dpp: number;
  ppn: number;
  netto: number;
}

export interface MonthlySummaryRow {
  tahun?: number;
  bulanNo: number;
  bulan: string;
  realisasiPcs: number;
  realisasiKarton: number;
  outletOrder: number;
  newOutlet: number;
  sellingInPcs: number;
  sellingInKarton: number;
  selisihSiPduKarton: number;
  byProductPcs: Record<string, number>;
  byProductKarton: Record<string, number>;
}

export interface CityCoverageRow {
  pduId: PduId;
  provinsi: string;
  kota: string;
  outletResmi: number;
  totalOutlet: number;
  outlet1x: number;
  outletRepeat: number;
  repeatPct: number;
  totalPcs: number;
  totalKarton: number;
  coveragePct: number | null; // null if outletResmi === 0
  ksdOutlet: number;
  khsOutlet: number;
  ntsOutlet: number;
  ksdPct: number | null;
  khsPct: number | null;
  ntsPct: number | null;
}

export type DormantPolicy = 'by-channel' | '3m' | '6m' | '12m';

export type OutletActivityTier = 'active' | 'slow' | 'dormant' | 'inactive';

export interface DormantOutletItem {
  pduId: PduId;
  idOutlet: string;
  namaOutlet: string;
  kota: string;
  tipe: 'Apotek' | 'PBF/Grosir' | 'Klinik/RS' | 'Toko Obat' | 'Lainnya';
  sales: string;
  bulanTerakhir: string;
  /** Exact months elapsed since last order relative to latest dataset month */
  bulanIdle?: number;
  totalPcs: number;
  totalKarton: number;
  prioritas: 'TINGGI' | 'SEDANG' | 'RENDAH';
}

export interface TopRepeatOutlet {
  pduId: PduId;
  idOutlet: string;
  namaOutlet: string;
  kota: string;
  tipe: 'Apotek' | 'PBF/Grosir' | 'Klinik/RS' | 'Toko Obat' | 'Lainnya';
  sales: string;
  jmlOrder: number;
  totalPcs: number;
  totalKarton: number;
}

export interface RepeatBucket {
  label: string;
  outletCount: number;
  totalPcs: number;
  totalKarton: number;
}

export interface SalesmanMetric {
  pduId: PduId;
  sales: string;
  totalPcs: number;
  totalKarton: number;
  outletCount: number;
  dormantCount: number;
}

export interface PduDataset {
  pduId: PduId;
  source: 'snapshot' | 'uploaded';
  fileName?: string;
  uploadedAt?: string;
  hasSalesData: boolean;
  hasStockData: boolean;
  hasSellingInData: boolean;
  hasMasterResmi: boolean;
  periodLabel: string;
  outletResmi: number;
  totalOutletTransaksi: number;
  outletAktif: number;
  outletDormant: number;
  outletRepeat: number;
  outlet1x: number;
  sellingInDpp: number;
  sellingInNetto: number;
  monthly: MonthlySummaryRow[];
  cities: CityCoverageRow[];
  stock: StockRecord[];
  sellingInMonthly: SellingInMonthly[];
  repeatBuckets: RepeatBucket[];
  dormantTop: DormantOutletItem[];
  repeatTop: TopRepeatOutlet[];
  salesmen: SalesmanMetric[];
  channelSplit: { label: string; outlet: number; pcs: number }[];
  rawTransactions?: StandardTransaction[];
  warnings?: string[];
  rowCount?: number;
}

export interface UnitOverrideRule {
  id: string;
  pduId: PduId | 'all';
  kodeProduk: string;
  satuanRaw: string;
  factorToPcs: number;
}

export interface ProductAliasRule {
  id: string;
  pduId: PduId | 'all';
  rawName: string;
  kodeProduk: string;
}

export interface MasterOutletEntry {
  pduId: PduId | 'all';
  kota: string;
  provinsi: string;
  nama: string;
  kodeOutlet?: string;
  kanal?: string;
}

export interface MasterOutletStore {
  locked: boolean;
  fileName: string;
  uploadedAt: string;
  entries: MasterOutletEntry[];
}

export interface MasterProductUnitEntry {
  kodeProduk: string;
  namaProduk: string;
  isiKarton: number;
  satuan1: string;
  satuan2: string;
  satuan2Factor: number;
  kategori?: string;
}

export interface MasterProductUnitStore {
  locked: boolean;
  fileName: string;
  uploadedAt: string;
  entries: MasterProductUnitEntry[];
}

export interface DetectedPeriodItem {
  tahun: number;
  bulanNo: number;
  label: string;
  kind: 'tx' | 'stock' | 'selling-in';
}

export type SheetKind =
  | 'selling-in'
  | 'selling-out'
  | 'stock'
  | 'master-resmi'
  | 'master-satuan'
  | 'skipped';

export interface SheetParseSummary {
  sheetName: string;
  kind: SheetKind;
  rowsParsed: number;
  pduHint?: PduId;
  note?: string;
}

export interface UploadParseResult {
  fileName: string;
  detectedPdu: PduId | null;
  pduAutoMatched?: boolean;
  fileKind: 'pdu-sales-stock' | 'selling-in' | 'master-resmi' | 'master-satuan' | 'unknown';
  sheetsFound: string[];
  sheetSummaries?: SheetParseSummary[];
  salesRowsParsed: number;
  stockRowsParsed: number;
  detectedPeriods?: DetectedPeriodItem[];
  unknownProducts: string[];
  unknownUnits: string[];
  warnings: string[];
  transactions: StandardTransaction[];
  stock: StockRecord[];
  sellingIn?: SellingInMonthly[];
  resmiOutlets?: MasterOutletEntry[];
  masterProductUnits?: MasterProductUnitEntry[];
  multiPduSellingIn?: boolean;
  multiPduTransactions?: boolean;
  multiPduStock?: boolean;
}

export interface UploadedFileRecord {
  id: string;
  fileName: string;
  fileSize: number;
  uploadedAt: string;
  kind: 'pdu-sales-stock' | 'selling-in' | 'master-resmi' | 'master-satuan';
  targetPdus: PduId[];
  periods: string[];
  salesRows: number;
  stockRows: number;
  sellingInRows: number;
  masterRows: number;
  sheetsSummary: string[];
  hasFileBlob: boolean;
}

export interface BackupEnvelope {
  app: 'herbacore-regional-pulse';
  version: 1;
  exportedAt: string;
  datasets: Record<PduId, PduDataset>;
  unitRules: UnitOverrideRule[];
  productAliases: ProductAliasRule[];
  masterOutlets?: MasterOutletStore | null;
  masterProductUnits?: MasterProductUnitStore | null;
}
