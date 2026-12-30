import * as XLSX from 'xlsx';
import {
  CityCoverageRow,
  DormantOutletItem,
  DetectedPeriodItem,
  MonthlySummaryRow,
  PduDataset,
  PduId,
  ProductAliasRule,
  RepeatBucket,
  SalesmanMetric,
  SellingInMonthly,
  StandardTransaction,
  StockRecord,
  TopRepeatOutlet,
  UnitOverrideRule,
  UploadParseResult,
} from '../types/data';
import { PDU_MAP, PRODUCT_MAP, PRODUCT_MASTER } from '../data/masterData';
import { MONTH_SHORT, normalizeMonth } from './format';

function cleanStr(val: unknown): string {
  return String(val ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function toNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  let s = cleanStr(val);
  if (!s) return 0;
  // Handle Indonesian formats like 2.135 or 1.452,50
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+,\d+$/.test(s)) {
    s = s.replace(',', '.');
  } else {
    s = s.replace(/[^\d.-]/g, '');
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

function excelSerialToIso(val: unknown): string {
  if (typeof val === 'number' && val > 25000 && val < 70000) {
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    return d.toISOString().slice(0, 10);
  }
  const s = cleanStr(val);
  if (!s) return '';
  // DD/MM/YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yy = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yy}-${mm}-${dd}`;
  }
  // YYYY-MM-DD
  const ymd = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }
  return '';
}

export function detectPduFromFile(fileName: string, sheetNames: string[], sampleText: string): PduId | null {
  const hay = `${fileName} ${sheetNames.join(' ')} ${sampleText}`.toUpperCase();
  if (hay.includes('BINA MITRA') || hay.includes('BINAMITRA') || hay.includes('_BM') || hay.includes('PDU-BM')) {
    return 'bina-mitra';
  }
  if (hay.includes('BINAYA') || hay.includes('PKB-BD')) {
    return 'binaya';
  }
  if (hay.includes('BOUTY') || hay.includes('JAMU114') || hay.includes('HU/114') || hay.includes('HU/073')) {
    return 'bouty';
  }
  if (hay.includes('PARAMA') || hay.includes('BRG0000319') || hay.includes('BRG0003228')) {
    return 'parama';
  }
  if (hay.includes('DJS') || hay.includes('NOJNL') || hay.includes('KODESAL') || hay.includes('KAPSI-002')) {
    return 'djs';
  }
  return null;
}

export function detectYearFromText(text: string, fallback = 2026): number {
  const m = (text || '').match(/\b(202[0-9]|203[0-5])\b/);
  if (m) {
    const y = parseInt(m[1], 10);
    if (y >= 2020 && y <= 2035) return y;
  }
  return fallback;
}

export function matchProductCode(
  rawName: string,
  rawCode = '',
  aliases: ProductAliasRule[] = [],
  pduId?: PduId
): string | null {
  const combined = `${rawCode} ${rawName}`.toUpperCase().trim();
  if (!combined) return null;

  // User-saved product aliases always win
  if (aliases.length > 0) {
    const rawUpper = cleanStr(rawName).toUpperCase();
    const codeUpper = cleanStr(rawCode).toUpperCase();
    const matched = aliases.find((a) => {
      if (pduId && a.pduId !== 'all' && a.pduId !== pduId) return false;
      const target = cleanStr(a.rawName).toUpperCase();
      if (!target) return false;
      return rawUpper === target || codeUpper === target || combined.includes(target);
    });
    if (matched) return matched.kodeProduk;
  }

  // Direct official / distributor SKU codes
  if (combined.includes('K09BL') || combined.includes('PKB-BD01') || combined.includes('BRG0003228') || combined.includes('HU/114') || combined.includes('JAMU114') || combined.includes('KAPSI-003')) {
    return 'K09BL';
  }
  if (combined.includes('K09BT60')) return 'K09BT60';
  if (combined.includes('K05BT') || combined.includes('PKB-BD02') || combined.includes('BRG0000319') || combined.includes('HU/073') || combined.includes('JAMU073') || combined.includes('KAPSI-002')) {
    return 'K05BT';
  }
  if (combined.includes('H14BT50')) return 'H14BT50';
  if (combined.includes('H01BS') || combined.includes('HU/082') || combined.includes('HU/07') || combined.includes('JAMU082') || combined.includes('NITAS-001')) {
    return 'H01BS';
  }
  if (combined.includes('K08BT24') || combined.includes('BRG0003851')) return 'K08BT24';
  if (combined.includes('K08BT12') || combined.includes('BRG0003742')) return 'K08BT12';
  if (combined.includes('K07POT7') || combined.includes('BRG0003743') || combined.includes('HU/115')) return 'K07POT7';
  if (combined.includes('K04BT') || combined.includes('VELPO')) return 'K04BT';

  // Fuzzy name matching (handles typos like "nitasa", "kembang bln", "salef kuning")
  if (combined.includes('SALEP') || combined.includes('SALEF') || combined.includes('KUNING')) {
    return 'K07POT7';
  }
  if (combined.includes('AMBESIR')) {
    return combined.includes('24') ? 'K08BT24' : 'K08BT12';
  }
  if (combined.includes('NITAS')) {
    return combined.includes('50') ? 'H14BT50' : 'H01BS';
  }
  if (combined.includes('KAPSIDA HS') || combined.includes('KHS') || /\bHS\b/.test(combined)) {
    return combined.includes('60') ? 'K09BT60' : 'K09BL';
  }
  if (combined.includes('KAPSIDA') || combined.includes('KEMBANG BULAN') || combined.includes('KEMBANG BLN') || combined.includes('K.BULAN') || combined.includes('KSD') || /\bKAP\b/.test(combined)) {
    return 'K05BT';
  }
  return null;
}

export function resolveUnitFactor(
  pduId: PduId,
  kodeProduk: string,
  rawUnit: string,
  rawName: string,
  overrides: UnitOverrideRule[]
): number {
  const u = cleanStr(rawUnit).toUpperCase();
  const product = PRODUCT_MAP[kodeProduk];
  const isiKarton = product?.isiKarton || 288;

  // User custom overrides always win
  const override = overrides.find(
    (r) =>
      (r.pduId === pduId || r.pduId === 'all') &&
      (r.kodeProduk === kodeProduk || r.kodeProduk === '*') &&
      r.satuanRaw.toUpperCase() === u
  );
  if (override) return override.factorToPcs;

  // Universal carton & dozen rules
  if (u.includes('KTN') || u.includes('KARTON') || u.includes('CARTON') || u.includes('CRT')) {
    return isiKarton;
  }
  if (u === 'DZN' || u === 'DZ' || u.includes('LUSIN') || u.includes('LSN')) {
    return 12;
  }
  if (u.includes('SLOP') && rawName.toUpperCase().includes('6 FLS')) {
    return 6;
  }

  // Distributor-specific unit normalization learned from screenshots
  if (pduId === 'bina-mitra') {
    if (kodeProduk === 'K05BT' && (u.includes('BOX') || u.includes('SLOP') || u === 'PACK')) return 12;
    return 1; // PAK, BTL, PCS
  }
  if (pduId === 'binaya') {
    if (kodeProduk === 'K05BT' && u.includes('PACK')) return 12; // 24 PACK = 1 Ktn (288 pcs)
    return 1; // BOX/BLISTER for KHS = 1 pcs (144/Ktn)
  }
  if (pduId === 'bouty') {
    if (kodeProduk === 'K07POT7' && u.includes('BOX')) return 12;
    if (kodeProduk === 'H01BS' && u.includes('SLOP')) return 6;
    return 1; // BOX ecer, PLS
  }
  if (pduId === 'parama') {
    if (kodeProduk === 'K07POT7' && u.includes('BOX')) return 12;
    return 1; // BTL, PACK
  }
  if (pduId === 'djs') {
    if (kodeProduk === 'K07POT7' && (u.includes('DZN') || u.includes('BOX'))) return 12;
    return 1; // POT, PACK, BTL
  }

  if (kodeProduk === 'K07POT7' && u.includes('BOX')) return 12;
  return 1;
}

function classifyOutletType(name: string): StandardTransaction['tipeOutlet'] {
  const n = name.toUpperCase();
  if (n.includes('PT ') || n.includes('CV ') || n.includes('PBF') || n.includes('FARMA, PT') || n.includes('GROSIR') || n.includes('DISTRIBUSI') || n.includes('FARMAMART') || n.includes('SEJATI') || n.includes('PERKASA') || n.includes('SENTOSA') || n.includes('NUSANTARA')) {
    return 'PBF/Grosir';
  }
  if (n.includes('RS ') || n.includes('RUMAH SAKIT') || n.includes('KLINIK') || n.includes('PUSKESMAS')) {
    return 'Klinik/RS';
  }
  if (n.includes('TOKO OBAT') || n.startsWith('TO-') || n.startsWith('TO ')) {
    return 'Toko Obat';
  }
  return 'Apotek';
}

function normalizeCity(raw: string): string {
  return cleanStr(raw)
    .toUpperCase()
    .replace(/^KAB\.?\s*/i, '')
    .replace(/^KOTA\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim() || 'TIDAK TERCATAT';
}

function normalizeProvince(raw: string, pduId: PduId): string {
  const s = cleanStr(raw).toUpperCase();
  if (s.includes('TIMUR') && s.includes('JAWA')) return 'Jawa Timur';
  if (s.includes('TENGAH') && s.includes('JAWA')) return 'Jawa Tengah';
  if (s.includes('BARAT') && s.includes('JAWA')) return 'Jawa Barat';
  if (s.includes('YOGYA') || s.includes('DIY')) return 'DI Yogyakarta';
  if (s.includes('BALI')) return 'Bali';
  if (s.includes('NTB') || s.includes('TENGGARA BARAT')) return 'NTB';
  if (s.includes('MALUKU')) return 'Maluku';
  if (s.includes('SULAWESI SELATAN') || s.includes('SULSEL')) return 'Sulawesi Selatan';
  if (s.includes('SULAWESI BARAT') || s.includes('SULBAR')) return 'Sulawesi Barat';
  if (s.includes('SULAWESI TENGGARA') || s.includes('SULTRA')) return 'Sulawesi Tenggara';
  if (s) return s.charAt(0) + s.slice(1).toLowerCase();
  return PDU_MAP[pduId].provinces[0] || 'Regional';
}

function findHeaderCol(headers: string[], candidates: string[]): number {
  const norm = headers.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  for (const c of candidates) {
    const target = c.toLowerCase().replace(/[^a-z0-9]/g, '');
    const exact = norm.findIndex((h) => h === target);
    if (exact >= 0) return exact;
  }
  for (const c of candidates) {
    const target = c.toLowerCase().replace(/[^a-z0-9]/g, '');
    const partial = norm.findIndex((h) => h.includes(target));
    if (partial >= 0) return partial;
  }
  return -1;
}

function parseStackedStockSheet(
  rows: unknown[][],
  pduId: PduId,
  defaultYear: number,
  overrides: UnitOverrideRule[],
  aliases: ProductAliasRule[],
  unknownProducts: Set<string>,
  unknownUnits: Set<string>
): StockRecord[] {
  const results: StockRecord[] = [];
  let activeMonth = { bulanNo: 11, bulan: 'NOVEMBER' };
  let activeYear = defaultYear;
  let colMap: {
    kode: number;
    nama: number;
    satuan: number;
    awal: number;
    masuk: number;
    keluar: number;
    akhir: number;
    rusak: number;
  } | null = null;

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];
    const cells = row.map(cleanStr);
    const joined = cells.filter(Boolean).join(' ').toUpperCase();
    if (!joined) continue;

    // Detect section title like "SISA STOK NOVEMBER 2026" / "STOCK JANUARI 2027"
    if (
      cells.filter(Boolean).length <= 3 &&
      (joined.includes('STOK') || joined.includes('STOCK') || normalizeMonth(joined))
    ) {
      const m = normalizeMonth(joined);
      if (m) {
        activeMonth = m;
        activeYear = detectYearFromText(joined, defaultYear);
        colMap = null;
        continue;
      }
    }

    // Detect table header row inside stock sheet
    const lowerJoined = joined.toLowerCase();
    if (
      (lowerJoined.includes('nama barang') || lowerJoined.includes('nama') || lowerJoined.includes('produk')) &&
      (lowerJoined.includes('akhir') || lowerJoined.includes('stok') || lowerJoined.includes('saldo') || lowerJoined.includes('unit'))
    ) {
      colMap = {
        kode: findHeaderCol(cells, ['kode barang', 'kode']),
        nama: findHeaderCol(cells, ['nama barang', 'nama', 'produk']),
        satuan: findHeaderCol(cells, ['satuan', 'unit']),
        awal: findHeaderCol(cells, ['stok awal', 'saldoawal', 'awal']),
        masuk: findHeaderCol(cells, ['masuk', 'selling in']),
        keluar: findHeaderCol(cells, ['keluar', 'penjualan']),
        akhir: findHeaderCol(cells, ['saldoakhir', 'saldo akhir', 'stok akhir', 'sisa stok', 'akhir', 'stok', 'stok netto']),
        rusak: findHeaderCol(cells, ['rusak', 'retur']),
      };
      continue;
    }

    if (joined.startsWith('TOTAL') || joined.includes('TOTAL :') || joined.includes('TOTAL STOK')) {
      continue;
    }

    // Bina Mitra freeform line style: "kapsida HS = 2.048 pak"
    if (joined.includes('=')) {
      const [lhs, rhs] = joined.split('=');
      const code = matchProductCode(lhs, '', aliases, pduId);
      const mNum = rhs?.match(/([\d.,]+)\s*([A-Z/]+)?/i);
      if (code && mNum) {
        const qtyAsli = toNumber(mNum[1]);
        const unitRaw = cleanStr(mNum[2] || 'PCS').toUpperCase();
        const factor = resolveUnitFactor(pduId, code, unitRaw, lhs, overrides);
        const qtyPcs = qtyAsli * factor;
        const isiKarton = PRODUCT_MAP[code]?.isiKarton || 288;
        results.push({
          pduId,
          tahun: activeYear,
          bulanNo: activeMonth.bulanNo,
          bulan: activeMonth.bulan,
          kodeProduk: code,
          satuanAsli: unitRaw,
          qtyAsli,
          konversiPcs: factor,
          qtyPcs,
          karton: Number((qtyPcs / isiKarton).toFixed(2)),
        });
      }
      continue;
    }

    // Structured row inside stacked stock block
    if (colMap && colMap.nama >= 0) {
      const rawName = cells[colMap.nama] || '';
      const rawCode = colMap.kode >= 0 ? cells[colMap.kode] || '' : '';
      const prodCode = matchProductCode(rawName, rawCode, aliases, pduId);
      if (!prodCode) {
        if (rawName && !rawName.toUpperCase().includes('NAMA') && !rawName.toUpperCase().includes('TOTAL')) {
          unknownProducts.add(rawName);
        }
        continue;
      }
      const rawUnit = colMap.satuan >= 0 ? cells[colMap.satuan] || 'PCS' : 'PCS';
      const awalVal = colMap.awal >= 0 ? toNumber(row[colMap.awal]) : 0;
      const masukVal = colMap.masuk >= 0 ? toNumber(row[colMap.masuk]) : 0;
      const keluarVal = colMap.keluar >= 0 ? toNumber(row[colMap.keluar]) : 0;
      let akhirVal = colMap.akhir >= 0 ? toNumber(row[colMap.akhir]) : 0;
      if (!akhirVal && colMap.awal >= 0 && colMap.keluar >= 0) {
        akhirVal = awalVal + masukVal - keluarVal;
      }
      if (akhirVal <= 0 && !awalVal && !masukVal) continue;

      const factor = resolveUnitFactor(pduId, prodCode, rawUnit, rawName, overrides);
      const qtyPcs = akhirVal * factor;
      const isiKarton = PRODUCT_MAP[prodCode]?.isiKarton || 288;
      if (!rawUnit || !/[A-Z]/i.test(rawUnit)) {
        unknownUnits.add(`${prodCode}: ${rawUnit || '(kosong)'}`);
      }
      results.push({
        pduId,
        tahun: activeYear,
        bulanNo: activeMonth.bulanNo,
        bulan: activeMonth.bulan,
        kodeProduk: prodCode,
        satuanAsli: rawUnit.toUpperCase() || 'PCS',
        qtyAsli: akhirVal,
        konversiPcs: factor,
        qtyPcs,
        karton: Number((qtyPcs / isiKarton).toFixed(2)),
        stokAwalPcs: awalVal ? awalVal * factor : undefined,
        masukPcs: masukVal ? masukVal * factor : undefined,
        keluarPcs: keluarVal ? keluarVal * factor : undefined,
        rusakPcs: colMap.rusak >= 0 ? toNumber(row[colMap.rusak]) * factor : undefined,
      });
    } else if (cells.filter(Boolean).length >= 2 && cells.filter(Boolean).length <= 4) {
      // Compact 2–4 column block like Bina Mitra June/Sept or Binaya Oct: "HS | 1038 | BOX | 7.21"
      const prodCode = matchProductCode(cells[0], '', aliases, pduId);
      if (prodCode) {
        const qtyAsli = toNumber(row[1]);
        if (qtyAsli > 0) {
          const rawUnit = cleanStr(cells[2] || 'PCS').toUpperCase();
          const factor = resolveUnitFactor(pduId, prodCode, rawUnit, cells[0], overrides);
          const qtyPcs = qtyAsli * factor;
          const isiKarton = PRODUCT_MAP[prodCode]?.isiKarton || 288;
          results.push({
            pduId,
            tahun: activeYear,
            bulanNo: activeMonth.bulanNo,
            bulan: activeMonth.bulan,
            kodeProduk: prodCode,
            satuanAsli: rawUnit,
            qtyAsli,
            konversiPcs: factor,
            qtyPcs,
            karton: Number((qtyPcs / isiKarton).toFixed(2)),
          });
        }
      }
    }
  }

  // Merge duplicate (tahun, bulanNo, kodeProduk) records by summing PCS
  const merged = new Map<string, StockRecord>();
  for (const s of results) {
    const yr = s.tahun || defaultYear;
    const key = `${yr}-${s.bulanNo}|${s.kodeProduk}`;
    const prev = merged.get(key);
    if (!prev) {
      merged.set(key, { ...s, tahun: yr });
    } else {
      const isiKarton = PRODUCT_MAP[s.kodeProduk]?.isiKarton || 288;
      prev.qtyPcs += s.qtyPcs;
      prev.karton = Number((prev.qtyPcs / isiKarton).toFixed(2));
      prev.satuanAsli = prev.satuanAsli === s.satuanAsli ? prev.satuanAsli : `${prev.satuanAsli}+${s.satuanAsli}`;
      if (s.stokAwalPcs) prev.stokAwalPcs = (prev.stokAwalPcs || 0) + s.stokAwalPcs;
      if (s.masukPcs) prev.masukPcs = (prev.masukPcs || 0) + s.masukPcs;
      if (s.keluarPcs) prev.keluarPcs = (prev.keluarPcs || 0) + s.keluarPcs;
    }
  }
  return Array.from(merged.values());
}

export async function parseExcelFile(
  file: File,
  forcedPdu: PduId | null,
  overrides: UnitOverrideRule[],
  aliases: ProductAliasRule[] = []
): Promise<UploadParseResult> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetNames = wb.SheetNames;

  // Build sample text for auto-detection
  const sampleParts: string[] = [];
  for (const sName of sheetNames.slice(0, 3)) {
    const ws = wb.Sheets[sName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 }).slice(0, 12);
    sampleParts.push(rows.flat().slice(0, 40).map(cleanStr).join(' '));
  }
  const sampleText = sampleParts.join(' ');
  const upperName = file.name.toUpperCase();
  const defaultYear = detectYearFromText(`${file.name} ${sheetNames.join(' ')} ${sampleText}`, 2026);

  // Detect file kind
  let fileKind: UploadParseResult['fileKind'] = 'pdu-sales-stock';
  if (upperName.includes('SELLING') || sampleText.toUpperCase().includes('FAKTUR PAJAK') || sampleText.toUpperCase().includes('DPP / SUBTOTAL')) {
    fileKind = 'selling-in';
  } else if (upperName.includes('RESMI') || sampleText.toUpperCase().includes('DAFTAR OUTLET RESMI')) {
    fileKind = 'master-resmi';
  }

  const autoMatchedPdu = detectPduFromFile(file.name, sheetNames, sampleText);
  const pduAutoMatched = Boolean(forcedPdu || autoMatchedPdu);
  const detectedPdu = forcedPdu || autoMatchedPdu || 'bina-mitra';
  const transactions: StandardTransaction[] = [];
  const stock: StockRecord[] = [];
  const sellingIn: SellingInMonthly[] = [];
  const resmiOutlets: { kota: string; provinsi: string; nama: string }[] = [];
  const unknownProducts = new Set<string>();
  const unknownUnits = new Set<string>();
  const warnings: string[] = [];

  for (const sName of sheetNames) {
    const ws = wb.Sheets[sName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
    if (rows.length < 2) continue;

    const upperSheet = sName.toUpperCase();

    if (fileKind === 'master-resmi') {
      const hIdx = rows.findIndex((r) => r.map(cleanStr).join(' ').toLowerCase().includes('outlet'));
      if (hIdx >= 0) {
        const headers = rows[hIdx].map(cleanStr);
        const cNama = findHeaderCol(headers, ['nama outlet resmi', 'nama outlet', 'outlet', 'nama']);
        const cKota = findHeaderCol(headers, ['kota/kabupaten', 'kota', 'kab']);
        const cProv = findHeaderCol(headers, ['provinsi', 'prov']);
        for (let i = hIdx + 1; i < rows.length; i++) {
          const nama = cNama >= 0 ? cleanStr(rows[i][cNama]) : '';
          if (!nama) continue;
          resmiOutlets.push({
            nama,
            kota: cKota >= 0 ? normalizeCity(cleanStr(rows[i][cKota])) : 'TIDAK TERCATAT',
            provinsi: cProv >= 0 ? normalizeProvince(cleanStr(rows[i][cProv]), detectedPdu) : PDU_MAP[detectedPdu].provinces[0],
          });
        }
      }
      continue;
    }

    if (fileKind === 'selling-in') {
      const hIdx = rows.findIndex((r) => {
        const j = r.map(cleanStr).join(' ').toLowerCase();
        return j.includes('qty') && (j.includes('dpp') || j.includes('netto') || j.includes('faktur'));
      });
      if (hIdx >= 0) {
        const headers = rows[hIdx].map(cleanStr);
        const cBulan = findHeaderCol(headers, ['bulan']);
        const cProd = findHeaderCol(headers, ['grup produk', 'nama produk', 'produk', 'kode produk']);
        const cCode = findHeaderCol(headers, ['kode produk']);
        const cQty = findHeaderCol(headers, ['qty (pcs)', 'qty pcs', 'total qty', 'qty']);
        const cKtn = findHeaderCol(headers, ['qty (karton)', 'total karton', 'karton']);
        const cDpp = findHeaderCol(headers, ['dpp', 'subtotal']);
        const cPpn = findHeaderCol(headers, ['ppn']);
        const cNetto = findHeaderCol(headers, ['total netto', 'netto']);
        for (let i = hIdx + 1; i < rows.length; i++) {
          const r = rows[i];
          const prodCode = matchProductCode(
            cProd >= 0 ? cleanStr(r[cProd]) : '',
            cCode >= 0 ? cleanStr(r[cCode]) : '',
            aliases,
            detectedPdu
          );
          if (!prodCode) continue;
          const m = normalizeMonth(cBulan >= 0 ? cleanStr(r[cBulan]) : sName) || { bulanNo: 11, bulan: 'NOVEMBER' };
          const siYear = detectYearFromText(
            `${cBulan >= 0 ? cleanStr(r[cBulan]) : ''} ${sName}`,
            defaultYear
          );
          const qtyPcs = cQty >= 0 ? toNumber(r[cQty]) : 0;
          const isi = PRODUCT_MAP[prodCode]?.isiKarton || 288;
          const karton = cKtn >= 0 ? toNumber(r[cKtn]) : qtyPcs / isi;
          const dpp = cDpp >= 0 ? toNumber(r[cDpp]) : 0;
          const ppn = cPpn >= 0 ? toNumber(r[cPpn]) : Math.round(dpp * 0.11);
          const netto = cNetto >= 0 ? toNumber(r[cNetto]) : dpp + ppn;
          sellingIn.push({
            pduId: detectedPdu,
            tahun: siYear,
            bulanNo: m.bulanNo,
            bulan: m.bulan,
            kodeProduk: prodCode,
            qtyPcs,
            karton: Number(karton.toFixed(2)),
            dpp,
            ppn,
            netto,
          });
        }
      }
      continue;
    }

    // Stock sheets (multi-block vertical layouts)
    if (upperSheet.includes('STOK') || upperSheet.includes('STOCK')) {
      const sheetYear = detectYearFromText(sName, defaultYear);
      const parsedStock = parseStackedStockSheet(
        rows,
        detectedPdu,
        sheetYear,
        overrides,
        aliases,
        unknownProducts,
        unknownUnits
      );
      stock.push(...parsedStock);
      continue;
    }

    // Skip summary/dashboard sheets if user uploads an already processed workbook
    if (
      upperSheet.includes('DASHBOARD') ||
      upperSheet.includes('REKAP') ||
      upperSheet.includes('AVAILABILITY') ||
      upperSheet.includes('DORMANT') ||
      upperSheet.includes('REPEAT') ||
      upperSheet.includes('NEWOUTLET')
    ) {
      continue;
    }

    // Monthly sales transaction sheet
    const sheetMonth = normalizeMonth(sName);
    let headerRowIdx = -1;
    for (let i = 0; i < Math.min(8, rows.length); i++) {
      const line = rows[i].map(cleanStr).join(' ').toLowerCase();
      if (
        (line.includes('outlet') || line.includes('customer') || line.includes('apotek')) &&
        (line.includes('barang') || line.includes('produk') || line.includes('stock'))
      ) {
        headerRowIdx = i;
        break;
      }
    }
    if (headerRowIdx < 0) continue;

    const headers = rows[headerRowIdx].map(cleanStr);
    const cDate = findHeaderCol(headers, ['tanggal', 'date', 'kode']);
    const cBulan = findHeaderCol(headers, ['bulan']);
    const cFaktur = findHeaderCol(headers, ['no faktur', 'nofaktur', 'nojnl', 'notransaksi', 'noacuan']);
    const cIdCust = findHeaderCol(headers, ['kodecustomer', 'kodecust', 'id_cust', 'id outlet']);
    const cOutlet = findHeaderCol(headers, ['nama customer', 'nama outlet', 'nama apotek', 'customer', 'outlet']);
    const cSales = findHeaderCol(headers, ['nama sales', 'sales', 'kodesal']);
    const cKota = findHeaderCol(headers, ['kota/kabupaten', 'kota/kabup', 'kota/kab', 'kota']);
    const cProv = findHeaderCol(headers, ['provinsi', 'prov']);
    const cCode = findHeaderCol(headers, ['kodebarang', 'kode barang', 'kode produk']);
    const cProd = findHeaderCol(headers, ['nama barang', 'nama stock', 'namabarang', 'produk']);
    const cSatuan = findHeaderCol(headers, ['satuan', 'sat']);
    const cQty = findHeaderCol(headers, ['jumlah', 'qty', 'quantity']);

    // Check Bouty quirk: column labeled "Satuan" contains numeric quantities!
    let boutySatuanIsQty = false;
    if (cQty < 0 && cSatuan >= 0) {
      let numCount = 0;
      const sampleEnd = Math.min(rows.length, headerRowIdx + 12);
      for (let i = headerRowIdx + 1; i < sampleEnd; i++) {
        if (toNumber(rows[i][cSatuan]) > 0) numCount++;
      }
      if (numCount >= 3) boutySatuanIsQty = true;
    }

    for (let i = headerRowIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      const rawOutlet = cOutlet >= 0 ? cleanStr(r[cOutlet]) : '';
      const rawProd = cProd >= 0 ? cleanStr(r[cProd]) : '';
      const rawCode = cCode >= 0 ? cleanStr(r[cCode]) : '';
      if (!rawOutlet && !rawProd) continue;

      const prodCode = matchProductCode(rawProd, rawCode, aliases, detectedPdu);
      if (!prodCode) {
        if (rawProd && !rawProd.toUpperCase().includes('TOTAL')) {
          unknownProducts.add(rawProd);
        }
        continue;
      }

      const qtyCol = cQty >= 0 ? cQty : boutySatuanIsQty ? cSatuan : -1;
      const qtyAsli = qtyCol >= 0 ? toNumber(r[qtyCol]) : 0;
      if (qtyAsli <= 0) continue;

      const rawUnit = boutySatuanIsQty ? 'BOX' : cSatuan >= 0 ? cleanStr(r[cSatuan]).toUpperCase() || 'PCS' : 'PCS';
      const factor = resolveUnitFactor(detectedPdu, prodCode, rawUnit, rawProd, overrides);
      const qtyPcs = qtyAsli * factor;
      const isiKarton = PRODUCT_MAP[prodCode]?.isiKarton || 288;

      const dateIso = cDate >= 0 ? excelSerialToIso(r[cDate]) : '';
      const dateYear = dateIso ? parseInt(dateIso.slice(0, 4), 10) : 0;
      const dateMonth = dateIso ? { bulanNo: parseInt(dateIso.slice(5, 7), 10), bulan: MONTH_SHORT[parseInt(dateIso.slice(5, 7), 10)]?.toUpperCase() || 'NOV' } : null;
      const cellMonthStr = cBulan >= 0 ? cleanStr(r[cBulan]) : '';
      const cellMonth = cellMonthStr ? normalizeMonth(cellMonthStr) : null;
      const finalMonth =
        cellMonth ||
        sheetMonth ||
        (dateMonth ? normalizeMonth(dateMonth.bulan) : null) ||
        { bulanNo: 11, bulan: 'NOVEMBER' };
      const finalYear =
        (dateYear >= 2020 && dateYear <= 2035 ? dateYear : 0) ||
        detectYearFromText(`${cellMonthStr} ${sName}`, defaultYear);

      const stdOutlet = rawOutlet.toUpperCase().replace(/\s+/g, ' ').trim();
      const idCust = cIdCust >= 0 && cleanStr(r[cIdCust]) ? cleanStr(r[cIdCust]) : `${detectedPdu.slice(0, 2).toUpperCase()}-${stdOutlet.slice(0, 12)}`;

      transactions.push({
        id: `${detectedPdu}-${finalYear}-${finalMonth.bulanNo}-${i}`,
        pduId: detectedPdu,
        bulanNo: finalMonth.bulanNo,
        bulan: finalMonth.bulan,
        tahun: finalYear,
        tanggal: dateIso,
        noFaktur: cFaktur >= 0 ? cleanStr(r[cFaktur]) : '',
        idOutlet: idCust,
        namaOutletAsli: rawOutlet,
        namaOutletStandar: stdOutlet,
        tipeOutlet: classifyOutletType(rawOutlet),
        kota: cKota >= 0 ? normalizeCity(cleanStr(r[cKota])) : 'TIDAK TERCATAT',
        provinsi: cProv >= 0 ? normalizeProvince(cleanStr(r[cProv]), detectedPdu) : PDU_MAP[detectedPdu].provinces[0],
        sales: cSales >= 0 && cleanStr(r[cSales]) ? cleanStr(r[cSales]).toUpperCase() : 'TIDAK TERCATAT',
        kodeProduk: prodCode,
        satuanAsli: rawUnit,
        qtyAsli,
        konversiPcs: factor,
        qtyPcs,
        karton: Number((qtyPcs / isiKarton).toFixed(2)),
        isRepeat: false,
      });
    }
  }

  // Build deduplicated list of detected (tahun, bulanNo) periods for preview & overwrite checks
  const periodMap = new Map<string, DetectedPeriodItem>();
  for (const t of transactions) {
    const k = `tx|${t.tahun}|${t.bulanNo}`;
    if (!periodMap.has(k)) {
      periodMap.set(k, {
        tahun: t.tahun,
        bulanNo: t.bulanNo,
        label: `${MONTH_SHORT[t.bulanNo] || t.bulan} ${t.tahun}`,
        kind: 'tx',
      });
    }
  }
  for (const s of stock) {
    const yr = s.tahun || defaultYear;
    const k = `stock|${yr}|${s.bulanNo}`;
    if (!periodMap.has(k)) {
      periodMap.set(k, {
        tahun: yr,
        bulanNo: s.bulanNo,
        label: `${MONTH_SHORT[s.bulanNo] || s.bulan} ${yr}`,
        kind: 'stock',
      });
    }
  }
  for (const si of sellingIn) {
    const yr = si.tahun || defaultYear;
    const k = `si|${yr}|${si.bulanNo}`;
    if (!periodMap.has(k)) {
      periodMap.set(k, {
        tahun: yr,
        bulanNo: si.bulanNo,
        label: `${MONTH_SHORT[si.bulanNo] || si.bulan} ${yr}`,
        kind: 'selling-in',
      });
    }
  }
  const detectedPeriods = Array.from(periodMap.values()).sort(
    (a, b) => a.tahun * 100 + a.bulanNo - (b.tahun * 100 + b.bulanNo)
  );

  if (!pduAutoMatched) {
    warnings.push('Nama distributor tidak terdeteksi otomatis — mohon cek pilihan PDU pada kartu pratinjau.');
  }
  if (unknownProducts.size > 0) {
    warnings.push(`${unknownProducts.size} nama produk belum dikenali di Master PT Herbacore`);
  }
  if (transactions.length === 0 && stock.length === 0 && sellingIn.length === 0 && resmiOutlets.length === 0) {
    warnings.push('Tidak ada baris data valid terdeteksi. Pastikan format file sesuai atau pilih PDU secara manual.');
  }

  return {
    fileName: file.name,
    detectedPdu,
    pduAutoMatched,
    fileKind,
    sheetsFound: sheetNames,
    salesRowsParsed: transactions.length,
    stockRowsParsed: stock.length,
    detectedPeriods,
    unknownProducts: Array.from(unknownProducts).slice(0, 15),
    unknownUnits: Array.from(unknownUnits).slice(0, 10),
    warnings,
    transactions,
    stock,
    sellingIn,
    resmiOutlets,
  };
}

/**
 * Rebuild a complete PduDataset from parsed standardized transactions + stock + optional sellingIn/masterResmi
 */
export function aggregatePduDataset(
  pduId: PduId,
  base: PduDataset,
  parsed: UploadParseResult
): PduDataset {
  // Merge by (tahun, bulanNo) so uploading a single-month file (e.g., Jan 2027) keeps
  // prior months and prior years intact while re-uploading the exact same period replaces it.
  const ymKey = (y: number | undefined, m: number) => `${y || 2026}-${m}`;
  const baseTx = base.rawTransactions || [];
  const uploadedTxKeys = new Set(parsed.transactions.map((t) => ymKey(t.tahun, t.bulanNo)));
  const tx =
    parsed.transactions.length > 0
      ? [...baseTx.filter((t) => !uploadedTxKeys.has(ymKey(t.tahun, t.bulanNo))), ...parsed.transactions]
      : baseTx;

  const uploadedStockKeys = new Set(parsed.stock.map((s) => ymKey(s.tahun, s.bulanNo)));
  const stock =
    parsed.stock.length > 0
      ? [...base.stock.filter((s) => !uploadedStockKeys.has(ymKey(s.tahun, s.bulanNo))), ...parsed.stock]
      : base.stock;

  const uploadedSi = parsed.sellingIn || [];
  const uploadedSiKeys = new Set(uploadedSi.map((s) => ymKey(s.tahun, s.bulanNo)));
  const sellingIn =
    uploadedSi.length > 0
      ? [...base.sellingInMonthly.filter((s) => !uploadedSiKeys.has(ymKey(s.tahun, s.bulanNo))), ...uploadedSi]
      : base.sellingInMonthly;

  const hasSales = tx.length > 0;
  if (!hasSales) {
    // Only stock / selling-in / master resmi uploaded
    const nextResmi = parsed.resmiOutlets && parsed.resmiOutlets.length > 0 ? parsed.resmiOutlets.length : base.outletResmi;
    return {
      ...base,
      source: 'uploaded',
      fileName: parsed.fileName,
      uploadedAt: new Date().toISOString(),
      hasStockData: stock.length > 0,
      hasSellingInData: sellingIn.length > 0,
      hasMasterResmi: nextResmi > 0,
      outletResmi: nextResmi,
      stock,
      sellingInMonthly: sellingIn,
      sellingInDpp: sellingIn.reduce((a, b) => a + b.dpp, 0) || base.sellingInDpp,
      sellingInNetto: sellingIn.reduce((a, b) => a + b.netto, 0) || base.sellingInNetto,
      warnings: parsed.warnings,
    };
  }

  // Group outlets by standardized key
  const outletMap = new Map<
    string,
    {
      id: string;
      nama: string;
      kota: string;
      provinsi: string;
      tipe: StandardTransaction['tipeOutlet'];
      sales: string;
      months: Set<number>;
      fakturSet: Set<string>;
      orderRows: number;
      firstMonth: number;
      lastMonth: number;
      totalPcs: number;
      totalKarton: number;
      products: Set<string>;
    }
  >();

  const ymSet = new Set<number>();
  for (const row of tx) {
    ymSet.add((row.tahun || 2026) * 100 + row.bulanNo);
    const key = `${row.kota}|${row.namaOutletStandar}`;
    let o = outletMap.get(key);
    if (!o) {
      o = {
        id: row.idOutlet,
        nama: row.namaOutletStandar,
        kota: row.kota,
        provinsi: row.provinsi,
        tipe: row.tipeOutlet,
        sales: row.sales,
        months: new Set(),
        fakturSet: new Set(),
        orderRows: 0,
        firstMonth: (row.tahun || 2026) * 100 + row.bulanNo,
        lastMonth: (row.tahun || 2026) * 100 + row.bulanNo,
        totalPcs: 0,
        totalKarton: 0,
        products: new Set(),
      };
      outletMap.set(key, o);
    }
    const rowYm = (row.tahun || 2026) * 100 + row.bulanNo;
    o.months.add(rowYm);
    if (row.noFaktur) o.fakturSet.add(row.noFaktur);
    o.orderRows += 1;
    o.firstMonth = Math.min(o.firstMonth, rowYm);
    o.lastMonth = Math.max(o.lastMonth, rowYm);
    o.totalPcs += row.qtyPcs;
    o.totalKarton += row.karton;
    o.products.add(row.kodeProduk);
  }

  const ymSorted = Array.from(ymSet).sort((a, b) => a - b);
  const maxYm = ymSorted[ymSorted.length - 1] || 202611;
  const maxMonth = maxYm % 100;
  const activeCutoffYm = (() => {
    const y = Math.floor(maxYm / 100);
    const m = maxYm % 100;
    const totalM = y * 12 + (m - 1) - 2; // 3 months window = OA
    return Math.floor(totalM / 12) * 100 + (totalM % 12) + 1;
  })();

  const siByYm = new Map<number, { pcs: number; karton: number }>();
  for (const s of sellingIn) {
    const k = (s.tahun || 2026) * 100 + s.bulanNo;
    const prev = siByYm.get(k) || { pcs: 0, karton: 0 };
    prev.pcs += s.qtyPcs;
    prev.karton += s.karton;
    siByYm.set(k, prev);
  }

  const uniqueYearsCount = new Set(ymSorted.map((x) => Math.floor(x / 100))).size;

  const rebuiltMonthly: MonthlySummaryRow[] = ymSorted.map((ym) => {
    const yr = Math.floor(ym / 100);
    const mNo = ym % 100;
    const mTx = tx.filter((t) => (t.tahun || 2026) === yr && t.bulanNo === mNo);
    const byProductPcs: Record<string, number> = {};
    const byProductKarton: Record<string, number> = {};
    const outletInMonth = new Set<string>();
    let pcs = 0;
    let ktn = 0;
    for (const r of mTx) {
      pcs += r.qtyPcs;
      ktn += r.karton;
      outletInMonth.add(`${r.kota}|${r.namaOutletStandar}`);
      byProductPcs[r.kodeProduk] = (byProductPcs[r.kodeProduk] || 0) + r.qtyPcs;
      byProductKarton[r.kodeProduk] = Number(((byProductKarton[r.kodeProduk] || 0) + r.karton).toFixed(2));
    }
    const newCount = Array.from(outletMap.values()).filter((o) => o.firstMonth === ym).length;
    const si = siByYm.get(ym) || { pcs: 0, karton: 0 };
    const monthBaseLabel = (MONTH_SHORT[mNo] || String(mNo)).toUpperCase();
    return {
      tahun: yr,
      bulanNo: mNo,
      bulan: monthBaseLabel,
      realisasiPcs: Math.round(pcs),
      realisasiKarton: Number(ktn.toFixed(2)),
      outletOrder: outletInMonth.size,
      newOutlet: newCount,
      sellingInPcs: Math.round(si.pcs),
      sellingInKarton: Number(si.karton.toFixed(2)),
      selisihSiPduKarton: Number((si.karton - ktn).toFixed(2)),
      byProductPcs,
      byProductKarton,
    };
  });

  // Keep snapshot/prior monthly summary rows whose (tahun, bulanNo) were not uploaded in this batch
  const mergedMonthlyMap = new Map<number, MonthlySummaryRow>();
  for (const m of base.monthly) {
    const keyStr = ymKey(m.tahun, m.bulanNo);
    if (baseTx.length === 0 && !uploadedTxKeys.has(keyStr)) {
      const yr = m.tahun || 2026;
      mergedMonthlyMap.set(yr * 100 + m.bulanNo, { ...m, tahun: yr });
    }
  }
  for (const m of rebuiltMonthly) {
    const yr = m.tahun || 2026;
    mergedMonthlyMap.set(yr * 100 + m.bulanNo, { ...m, tahun: yr });
  }
  const allMergedYm = Array.from(mergedMonthlyMap.keys()).sort((a, b) => a - b);
  const allYearsCount = new Set(allMergedYm.map((x) => Math.floor(x / 100))).size;
  const monthly: MonthlySummaryRow[] = allMergedYm.map((ym) => {
    const row = mergedMonthlyMap.get(ym)!;
    const yr = Math.floor(ym / 100);
    const mNo = ym % 100;
    const monthBaseLabel = (MONTH_SHORT[mNo] || String(mNo)).toUpperCase();
    return {
      ...row,
      tahun: yr,
      bulan: allYearsCount > 1 ? `${monthBaseLabel} ${String(yr).slice(-2)}` : monthBaseLabel,
    };
  });

  // Outlet Resmi per city from upload or snapshot
  const resmiByCity = new Map<string, number>();
  if (parsed.resmiOutlets && parsed.resmiOutlets.length > 0) {
    for (const r of parsed.resmiOutlets) {
      resmiByCity.set(r.kota, (resmiByCity.get(r.kota) || 0) + 1);
    }
  } else {
    for (const c of base.cities) {
      if (c.outletResmi > 0) resmiByCity.set(c.kota, c.outletResmi);
    }
  }

  // City aggregation
  const cityMap = new Map<string, CityCoverageRow>();
  for (const o of outletMap.values()) {
    const key = `${o.provinsi}|${o.kota}`;
    let c = cityMap.get(key);
    if (!c) {
      const resmi = resmiByCity.get(o.kota) || 0;
      c = {
        pduId,
        provinsi: o.provinsi,
        kota: o.kota,
        outletResmi: resmi,
        totalOutlet: 0,
        outlet1x: 0,
        outletRepeat: 0,
        repeatPct: 0,
        totalPcs: 0,
        totalKarton: 0,
        coveragePct: resmi > 0 ? 0 : null,
        ksdOutlet: 0,
        khsOutlet: 0,
        ntsOutlet: 0,
        ksdPct: resmi > 0 ? 0 : null,
        khsPct: resmi > 0 ? 0 : null,
        ntsPct: resmi > 0 ? 0 : null,
      };
      cityMap.set(key, c);
    }
    const ordersCount = Math.max(o.fakturSet.size, o.months.size);
    c.totalOutlet += 1;
    if (ordersCount >= 2) c.outletRepeat += 1;
    else c.outlet1x += 1;
    c.totalPcs += Math.round(o.totalPcs);
    c.totalKarton = Number((c.totalKarton + o.totalKarton).toFixed(2));
    if (o.products.has('K05BT')) c.ksdOutlet += 1;
    if (o.products.has('K09BL')) c.khsOutlet += 1;
    if (o.products.has('H01BS')) c.ntsOutlet += 1;
  }

  const cities = Array.from(cityMap.values())
    .map((c) => {
      const repeatPct = c.totalOutlet > 0 ? Number(((c.outletRepeat / c.totalOutlet) * 100).toFixed(1)) : 0;
      return {
        ...c,
        repeatPct,
        coveragePct: c.outletResmi > 0 ? Number(((c.totalOutlet / c.outletResmi) * 100).toFixed(1)) : null,
        ksdPct: c.outletResmi > 0 ? Number(((c.ksdOutlet / c.outletResmi) * 100).toFixed(1)) : null,
        khsPct: c.outletResmi > 0 ? Number(((c.khsOutlet / c.outletResmi) * 100).toFixed(1)) : null,
        ntsPct: c.outletResmi > 0 ? Number(((c.ntsOutlet / c.outletResmi) * 100).toFixed(1)) : null,
      };
    })
    .sort((a, b) => b.totalPcs - a.totalPcs);

  // OA / Dormant / Repeat stats
  const allOutlets = Array.from(outletMap.values());
  const oaCount = allOutlets.filter((o) => o.lastMonth >= activeCutoffYm).length;
  const dormantList = allOutlets.filter((o) => o.lastMonth < activeCutoffYm);
  const repeatList = allOutlets.filter((o) => Math.max(o.fakturSet.size, o.months.size) >= 2);

  const bucketsDef = [
    { label: '1x Order', min: 1, max: 1 },
    { label: '2x Order', min: 2, max: 2 },
    { label: '3x Order', min: 3, max: 3 },
    { label: '4x Order', min: 4, max: 4 },
    { label: '5–6x Order', min: 5, max: 6 },
    { label: '≥7x Loyal', min: 7, max: Infinity },
  ];
  const repeatBuckets: RepeatBucket[] = bucketsDef.map((b) => {
    const items = allOutlets.filter((o) => {
      const cnt = Math.max(o.fakturSet.size, o.months.size);
      return cnt >= b.min && cnt <= b.max;
    });
    return {
      label: b.label,
      outletCount: items.length,
      totalPcs: Math.round(items.reduce((acc, x) => acc + x.totalPcs, 0)),
      totalKarton: Number(items.reduce((acc, x) => acc + x.totalKarton, 0).toFixed(2)),
    };
  });

  const dormantTop: DormantOutletItem[] = dormantList
    .sort((a, b) => b.totalPcs - a.totalPcs)
    .slice(0, 18)
    .map((o) => {
      const lastM = o.lastMonth % 100;
      const lastY = Math.floor(o.lastMonth / 100);
      const maxY = Math.floor(maxYm / 100);
      const maxM = maxYm % 100;
      const bulanIdle = Math.max(0, (maxY - lastY) * 12 + (maxM - lastM));
      return {
        pduId,
        idOutlet: o.id,
        namaOutlet: o.nama,
        kota: o.kota,
        tipe: o.tipe,
        sales: o.sales,
        bulanTerakhir:
          uniqueYearsCount > 1
            ? `${MONTH_SHORT[lastM] || lastM} ${String(lastY).slice(-2)}`
            : MONTH_SHORT[lastM] || String(lastM),
        bulanIdle,
        totalPcs: Math.round(o.totalPcs),
        totalKarton: Number(o.totalKarton.toFixed(2)),
        prioritas: o.totalPcs >= 120 || o.tipe === 'PBF/Grosir' ? 'TINGGI' : o.totalPcs >= 24 ? 'SEDANG' : 'RENDAH',
      };
    });

  const repeatTop: TopRepeatOutlet[] = repeatList
    .sort((a, b) => b.totalPcs - a.totalPcs)
    .slice(0, 12)
    .map((o) => ({
      pduId,
      idOutlet: o.id,
      namaOutlet: o.nama,
      kota: o.kota,
      tipe: o.tipe,
      sales: o.sales,
      jmlOrder: Math.max(o.fakturSet.size, o.months.size),
      totalPcs: Math.round(o.totalPcs),
      totalKarton: Number(o.totalKarton.toFixed(2)),
    }));

  // Salesman metrics
  const salesMap = new Map<string, SalesmanMetric>();
  for (const o of allOutlets) {
    const key = o.sales || 'TIDAK TERCATAT';
    let s = salesMap.get(key);
    if (!s) {
      s = { pduId, sales: key, totalPcs: 0, totalKarton: 0, outletCount: 0, dormantCount: 0 };
      salesMap.set(key, s);
    }
    s.totalPcs += Math.round(o.totalPcs);
    s.totalKarton = Number((s.totalKarton + o.totalKarton).toFixed(2));
    s.outletCount += 1;
    if (o.lastMonth < activeCutoffYm) s.dormantCount += 1;
  }

  // Channel split
  const chanMap = new Map<string, { label: string; outlet: number; pcs: number }>();
  for (const o of allOutlets) {
    const label = o.tipe;
    const prev = chanMap.get(label) || { label, outlet: 0, pcs: 0 };
    prev.outlet += 1;
    prev.pcs += Math.round(o.totalPcs);
    chanMap.set(label, prev);
  }

  const totalResmi =
    parsed.resmiOutlets && parsed.resmiOutlets.length > 0
      ? parsed.resmiOutlets.length
      : base.outletResmi;

  const firstYm = allMergedYm[0] || ymSorted[0] || maxYm;
  const lastYm = allMergedYm[allMergedYm.length - 1] || maxYm;
  const firstYear = Math.floor(firstYm / 100);
  const firstMonthLabel = MONTH_SHORT[firstYm % 100] || '';
  const lastYear = Math.floor(lastYm / 100);
  const lastMonthLabel = MONTH_SHORT[lastYm % 100] || MONTH_SHORT[maxMonth] || '';

  const periodLabel =
    firstYm === lastYm
      ? `${firstMonthLabel} ${firstYear}`
      : firstYear === lastYear
      ? `${firstMonthLabel} – ${lastMonthLabel} ${lastYear}`
      : `${firstMonthLabel} ${firstYear} – ${lastMonthLabel} ${lastYear}`;

  return {
    pduId,
    source: 'uploaded',
    fileName: parsed.fileName,
    uploadedAt: new Date().toISOString(),
    hasSalesData: true,
    hasStockData: stock.length > 0,
    hasSellingInData: sellingIn.length > 0,
    hasMasterResmi: totalResmi > 0,
    periodLabel,
    outletResmi: totalResmi,
    totalOutletTransaksi: allOutlets.length,
    outletAktif: oaCount,
    outletDormant: dormantList.length,
    outletRepeat: repeatList.length,
    outlet1x: allOutlets.length - repeatList.length,
    sellingInDpp: sellingIn.reduce((a, b) => a + b.dpp, 0),
    sellingInNetto: sellingIn.reduce((a, b) => a + b.netto, 0),
    monthly,
    cities,
    stock,
    sellingInMonthly: sellingIn,
    repeatBuckets,
    dormantTop,
    repeatTop,
    salesmen: Array.from(salesMap.values()).sort((a, b) => b.totalPcs - a.totalPcs).slice(0, 12),
    channelSplit: Array.from(chanMap.values()).sort((a, b) => b.pcs - a.pcs),
    rawTransactions: tx,
    warnings: parsed.warnings,
    rowCount: tx.length,
  };
}

/**
 * Export consolidated Master Data Excel across all 5 PDUs
 */
export function exportConsolidatedMasterExcel(datasets: Record<PduId, PduDataset>): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Ringkasan 5 PDU
  const summaryRows = Object.values(datasets).map((d) => {
    const totalPcs = d.monthly.reduce((a, b) => a + b.realisasiPcs, 0);
    const totalKtn = d.monthly.reduce((a, b) => a + b.realisasiKarton, 0);
    const latestStockMonth = Math.max(0, ...d.stock.map((s) => s.bulanNo));
    const stokPcs = d.stock.filter((s) => s.bulanNo === latestStockMonth).reduce((a, b) => a + b.qtyPcs, 0);
    const stokKtn = d.stock.filter((s) => s.bulanNo === latestStockMonth).reduce((a, b) => a + b.karton, 0);
    return {
      Distributor: PDU_MAP[d.pduId].nama,
      Wilayah: PDU_MAP[d.pduId].regionLabel,
      Periode: d.periodLabel,
      'Realisasi (PCS)': totalPcs,
      'Realisasi (Karton)': Number(totalKtn.toFixed(2)),
      'Outlet Resmi': d.outletResmi,
      'Outlet Transaksi': d.totalOutletTransaksi,
      'Outlet Aktif (OA)': d.outletAktif,
      'Outlet Dormant': d.outletDormant,
      'Outlet Repeat (>=2x)': d.outletRepeat,
      'Selling In Netto (Rp)': d.sellingInNetto,
      'Sisa Stok Akhir (PCS)': Math.round(stokPcs),
      'Sisa Stok Akhir (Karton)': Number(stokKtn.toFixed(2)),
      Sumber: d.source === 'uploaded' ? d.fileName || 'Upload Excel' : 'Snapshot Awal',
    };
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'RINGKASAN_5_PDU');

  // Sheet 2: Master Stok Konversi
  const stockRows = Object.values(datasets).flatMap((d) =>
    d.stock.map((s) => ({
      Distributor: PDU_MAP[d.pduId].nama,
      Tahun: s.tahun || 2026,
      Bulan: s.bulan,
      'Kode Produk': s.kodeProduk,
      'Nama Produk': PRODUCT_MAP[s.kodeProduk]?.nama || s.kodeProduk,
      'Satuan Asli': s.satuanAsli,
      'Qty Asli': s.qtyAsli,
      'Konversi ke PCS': s.konversiPcs,
      'Stok (PCS)': Math.round(s.qtyPcs),
      'Isi Karton': PRODUCT_MAP[s.kodeProduk]?.isiKarton || 288,
      'Stok (Karton)': Number(s.karton.toFixed(2)),
    }))
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stockRows), 'MASTER_STOK');

  // Sheet 3: Cakupan Kota & Availability
  const cityRows = Object.values(datasets).flatMap((d) =>
    d.cities.map((c) => ({
      Distributor: PDU_MAP[c.pduId].nama,
      Provinsi: c.provinsi,
      'Kota/Kabupaten': c.kota,
      'Outlet Resmi': c.outletResmi,
      'Total Outlet': c.totalOutlet,
      '1x Order': c.outlet1x,
      'Repeat Order': c.outletRepeat,
      '% Repeat': c.repeatPct,
      'Total PCS': c.totalPcs,
      'Total Karton': c.totalKarton,
      '% Terjangkau': c.coveragePct ?? '-',
      'Avail KSD (%)': c.ksdPct ?? '-',
      'Avail KHS (%)': c.khsPct ?? '-',
      'Avail NTS (%)': c.ntsPct ?? '-',
    }))
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cityRows), 'CAKUPAN_KOTA');

  // Sheet 4: Master Produk PT Herbacore
  const prodRows = PRODUCT_MASTER.map((p) => ({
    Kode: p.kode,
    Singkatan: p.shortCode,
    'Nama Produk': p.nama,
    'Satuan 1': p.satuan1,
    'Satuan 2': p.satuan2,
    'Isi Karton': p.isiKarton,
    'Kode PPIC': p.kodePpic,
    Status: p.aktif ? 'Aktif' : 'Non-Aktif',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(prodRows), 'MASTER_PRODUK');

  // Sheet 5: Transaksi Standar (jika ada upload file transaksi penuh)
  const txRows = Object.values(datasets).flatMap((d) =>
    (d.rawTransactions || []).slice(0, 30000).map((t) => ({
      Distributor: PDU_MAP[t.pduId].nama,
      Tahun: t.tahun || 2026,
      Bulan: t.bulan,
      Tanggal: t.tanggal,
      'No Faktur': t.noFaktur,
      'ID Outlet': t.idOutlet,
      'Nama Outlet': t.namaOutletStandar,
      Tipe: t.tipeOutlet,
      'Kota/Kabupaten': t.kota,
      Provinsi: t.provinsi,
      Sales: t.sales,
      'Kode Produk': t.kodeProduk,
      Produk: PRODUCT_MAP[t.kodeProduk]?.displayName || t.kodeProduk,
      'Satuan Asli': t.satuanAsli,
      'Qty Asli': t.qtyAsli,
      'Konversi PCS': t.konversiPcs,
      'Qty PCS': Math.round(t.qtyPcs),
      Karton: t.karton,
    }))
  );
  if (txRows.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txRows), 'DATA_MASTER_TX');
  }

  XLSX.writeFile(wb, `Herbacore_Master_5PDU_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
