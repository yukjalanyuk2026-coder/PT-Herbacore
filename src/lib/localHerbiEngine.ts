import { CombinedViewMetrics, MONTH_NAMES_ID } from './analytics';
import { DisplayUnit, NavTab, PduDataset, PduId, ProductMaster } from '../types/data';
import { PDU_PROFILES, PRODUCT_MAP, PRODUCT_MASTER } from '../data/masterData';
import { fmtCompact, fmtDec, fmtInt, fmtPct, fmtRupiahCompact } from './format';
import {
  buildPredictiveStockReport,
  ROP_DAYS,
  TARGET_COVER_DAYS,
} from './predictiveStock';

export type IntelligenceLevel = 'cepat' | 'seimbang' | 'pro' | 'ultra';

export interface LocalHerbiInput {
  query: string;
  datasets: Record<PduId, PduDataset>;
  metrics: CombinedViewMetrics;
  selectedPdu: PduId | 'all';
  activeTab: NavTab;
  unit: DisplayUnit;
  intelligenceLevel?: IntelligenceLevel;
}

const PDU_ALIASES: { id: PduId; patterns: RegExp[] }[] = [
  { id: 'bina-mitra', patterns: [/\bbina\s*mitra\b/, /\bbm\b/, /\bbinamitra\b/] },
  { id: 'binaya', patterns: [/\bbinaya\b/, /\bbn\b/] },
  { id: 'bouty', patterns: [/\bbouty\b/, /\bbty\b/] },
  { id: 'parama', patterns: [/\bparama\b/, /\bprm\b/] },
  { id: 'djs', patterns: [/\bdjs\b/] },
];

const SKU_ALIASES: { kode: string; patterns: RegExp[] }[] = [
  { kode: 'K09BT60', patterns: [/kapsida\s*hs\s*60/, /\bkhs\s*60\b/, /k09bt60/] },
  { kode: 'K09BL', patterns: [/kapsida\s*hs/, /\bkhs\b/, /k09bl/, /blister/] },
  { kode: 'K05BT', patterns: [/\bkapsida\b/, /\bksd\b/, /k05bt/] },
  { kode: 'H14BT50', patterns: [/nitasan\s*50/, /\bnts\s*50\b/, /h14bt50/] },
  { kode: 'H01BS', patterns: [/\bnitasan\b/, /\bnts\b/, /h01bs/] },
  { kode: 'K08BT24', patterns: [/ambesir\s*24/, /\bamb\s*24\b/, /k08bt24/] },
  { kode: 'K08BT12', patterns: [/\bambesir\b/, /\bamb\b/, /k08bt12/] },
  { kode: 'K07POT7', patterns: [/\bsalep\b/, /\bslp\b/, /k07pot7/, /kuning/] },
  { kode: 'K04BT', patterns: [/\bvelpo\b/, /\bvlp\b/, /k04bt/] },
];

const CATEGORY_MAP: Record<string, { label: string; codes: string[] }> = {
  kapsida: { label: 'Kapsida', codes: ['K05BT', 'K09BL', 'K09BT60'] },
  nitasan: { label: 'Nitasan', codes: ['H01BS', 'H14BT50'] },
  ambesir: { label: 'Ambesir', codes: ['K08BT12', 'K08BT24'] },
  salep: { label: 'Salep & Velpo', codes: ['K07POT7', 'K04BT'] },
};

const MONTH_PATTERNS: { no: number; re: RegExp }[] = [
  { no: 1, re: /\bjan(uari)?\b/ },
  { no: 2, re: /\bfeb(ruari)?\b/ },
  { no: 3, re: /\bmar(et)?\b/ },
  { no: 4, re: /\bapr(il)?\b/ },
  { no: 5, re: /\bmei\b/ },
  { no: 6, re: /\bjun(i)?\b/ },
  { no: 7, re: /\bjul(i)?\b/ },
  { no: 8, re: /\bagu(stus)?|aug\b/ },
  { no: 9, re: /\bsep(t|tember)?\b/ },
  { no: 10, re: /\bokt(ober)?|oct\b/ },
  { no: 11, re: /\bnov(ember)?\b/ },
  { no: 12, re: /\bdes(ember)?|dec\b/ },
];

function fmtQty(pcs: number, ktn: number, unit: DisplayUnit, dec = 1): string {
  return unit === 'karton' ? `${fmtDec(ktn, dec)} Ktn` : `${fmtInt(Math.round(pcs))} PCS`;
}

function fmtQtyBoth(pcs: number, ktn: number): string {
  return `**${fmtDec(ktn, 1)} Ktn** (${fmtInt(Math.round(pcs))} PCS)`;
}

function detectPdus(q: string): PduId[] {
  const found: PduId[] = [];
  for (const a of PDU_ALIASES) {
    if (a.patterns.some((re) => re.test(q))) {
      found.push(a.id);
    }
  }
  return found;
}

function detectSkus(q: string): ProductMaster[] {
  const found: string[] = [];
  // Avoid matching K05BT when user specifically said kapsida hs
  const hasKhs = /kapsida\s*hs|\bkhs\b|k09/.test(q);
  const hasNts50 = /nitasan\s*50|\bnts\s*50\b|h14bt50/.test(q);
  const hasAmb24 = /ambesir\s*24|\bamb\s*24\b|k08bt24/.test(q);

  for (const a of SKU_ALIASES) {
    if (a.kode === 'K05BT' && hasKhs && !/kapsida\s*botol|\bksd\b|k05bt/.test(q)) continue;
    if (a.kode === 'H01BS' && hasNts50 && !/nitasan\s*12|h01bs/.test(q)) continue;
    if (a.kode === 'K08BT12' && hasAmb24 && !/ambesir\s*12|k08bt12/.test(q)) continue;
    if (a.patterns.some((re) => re.test(q)) && !found.includes(a.kode)) {
      found.push(a.kode);
    }
  }
  return found.map((k) => PRODUCT_MAP[k]).filter(Boolean);
}

function detectMonths(q: string): number[] {
  const found: number[] = [];
  for (const m of MONTH_PATTERNS) {
    if (m.re.test(q)) found.push(m.no);
  }
  return found;
}

function getStockPair(d: PduDataset, targetMonth?: number) {
  const latestM = targetMonth ?? (d.stock.length > 0 ? Math.max(...d.stock.map((s) => s.bulanNo)) : 11);
  const prevM = latestM - 1;
  const curItems = d.stock.filter((s) => s.bulanNo === latestM);
  const prevItems = prevM >= 1 ? d.stock.filter((s) => s.bulanNo === prevM) : [];
  const curPcs = curItems.reduce((a, b) => a + b.qtyPcs, 0);
  const curKtn = curItems.reduce((a, b) => a + b.karton, 0);
  const prevPcs = prevItems.reduce((a, b) => a + b.qtyPcs, 0);
  const prevKtn = prevItems.reduce((a, b) => a + b.karton, 0);
  const deltaPct = prevPcs > 0 ? ((curPcs - prevPcs) / prevPcs) * 100 : null;
  return { latestM, prevM, curItems, prevItems, curPcs, curKtn, prevPcs, prevKtn, deltaPct };
}

/**
 * Built-in unit conversion calculator: e.g. "10 slop nitasan berapa pcs", "5 box kapsida ke karton"
 */
function tryUnitCalculator(q: string): string | null {
  const asksConv = /berapa\s+(pcs|karton|ktn|botol|btl|lusin|box|pak|pack|slop)|konversi|hitung|jadi\s+(pcs|karton|ktn)/.test(q);
  const numMatch = q.match(/(\d+(?:[.,]\d+)?)\s*(karton|ktn|box|dus|slop|lusin|dz|dzn|pack|pak|pcs|botol|btl|pot|pls)/);
  if (!asksConv && !numMatch) return null;
  if (!numMatch) return null;

  const qty = parseFloat(numMatch[1].replace(',', '.'));
  if (!Number.isFinite(qty) || qty <= 0) return null;
  const rawUnit = numMatch[2];
  const skus = detectSkus(q);
  const sku = skus[0] || PRODUCT_MASTER[0]; // default Kapsida Botol

  let factorToPcs = 1;
  let note = '';
  if (rawUnit === 'karton' || rawUnit === 'ktn' || rawUnit === 'dus') {
    factorToPcs = sku.isiKarton;
    note = `1 karton ${sku.displayName} = ${sku.isiKarton} PCS`;
  } else if (rawUnit === 'slop') {
    if (sku.kode === 'H01BS' || sku.kode === 'H14BT50') {
      factorToPcs = 6;
      note = 'Pada laporan Bouty, 1 SLOP Nitasan = 6 botol; pada Bina Mitra kadang 12 PCS (sesuaikan aturan upload).';
    } else {
      factorToPcs = sku.satuan2Factor || 12;
      note = `Acuan ${sku.displayName}: 1 ${rawUnit.toUpperCase()} ≈ ${factorToPcs} PCS`;
    }
  } else if (rawUnit === 'lusin' || rawUnit === 'dz' || rawUnit === 'dzn') {
    factorToPcs = 12;
    note = '1 lusin = 12 PCS';
  } else if (rawUnit === 'box') {
    factorToPcs = sku.kode === 'K09BL' ? 1 : sku.kode === 'K09BT60' ? 1 : 12;
    note =
      sku.kode === 'K09BL'
        ? 'KHS Blister biasanya satuan 1 BOX = 1 PCS ecer (cek aturan tiap PDU).'
        : 'Umumnya 1 BOX = 12 PCS (cek aturan khusus Bouty/Bina Mitra jika berbeda).';
  } else if (rawUnit === 'pack' || rawUnit === 'pak') {
    factorToPcs = sku.satuan2Factor || 6;
    note = `Acuan Master ${sku.displayName}: ${sku.satuan2}`;
  } else {
    factorToPcs = 1;
    note = 'Satuan dasar ecer';
  }

  const totalPcs = qty * factorToPcs;
  const totalKtn = totalPcs / sku.isiKarton;

  return [
    `### Kalkulator Konversi · ${sku.displayName} (${sku.kode})`,
    `- Input: **${fmtDec(qty, 2)} ${rawUnit.toUpperCase()}**`,
    `- Hasil PCS: **${fmtInt(Math.round(totalPcs))} PCS**`,
    `- Hasil Karton: **${fmtDec(totalKtn, 3)} Ktn** (isi ${sku.isiKarton} PCS/ktn)`,
    `- Catatan: ${note}`,
  ].join('\n');
}

function buildHealthScore(datasets: Record<PduId, PduDataset>, metrics: CombinedViewMetrics): number {
  let score = 50;
  // Coverage bonus
  if (metrics.coveragePct !== null) {
    score += Math.min(18, (metrics.coveragePct / 100) * 24);
  }
  // Repeat bonus
  if (metrics.repeatRatePct !== null) {
    score += Math.min(15, (metrics.repeatRatePct / 100) * 20);
  }
  // Data completeness bonus (sales reports across 5 PDU)
  const salesCount = Object.values(datasets).filter((d) => d.hasSalesData).length;
  score += salesCount * 3;
  // Stock health penalty
  if (metrics.stockDeltaPct !== null) {
    if (metrics.stockDeltaPct < -25) score -= 12;
    else if (metrics.stockDeltaPct < -10) score -= 5;
    else if (metrics.stockDeltaPct > 0) score += 4;
  }
  return Math.max(25, Math.min(98, Math.round(score)));
}

function buildExecutiveBriefing(input: LocalHerbiInput): string {
  const { datasets, metrics, unit } = input;
  const health = buildHealthScore(datasets, metrics);
  const salesCount = Object.values(datasets).filter((d) => d.hasSalesData).length;
  const stockAlerts = metrics.stockByPdu
    .filter((s) => s.deltaPct !== null && s.deltaPct < -15)
    .sort((a, b) => (a.deltaPct ?? 0) - (b.deltaPct ?? 0));

  const sortedCitiesByVol = [...metrics.cities].sort((a, b) => b.totalPcs - a.totalPcs);
  const topCity = sortedCitiesByVol[0];
  const topCityShare =
    topCity && metrics.totalRealisasiPcs > 0
      ? (topCity.totalPcs / metrics.totalRealisasiPcs) * 100
      : 0;

  const untappedTop = [...metrics.cities]
    .filter((c) => c.outletResmi > 0 && c.coveragePct !== null && c.coveragePct < 35)
    .map((c) => ({ ...c, gap: Math.max(0, c.outletResmi - c.totalOutlet) }))
    .sort((a, b) => b.gap - a.gap)[0];

  const lines: string[] = [
    `### Briefing Eksekutif · ${metrics.periodLabel}`,
    `- Skor Kesehatan Distribusi: **${health}/100** (${salesCount}/5 PDU lengkap laporan transaksi)`,
    `- Realisasi: ${fmtQtyBoth(metrics.totalRealisasiPcs, metrics.totalRealisasiKarton)} · Selling-In: **${fmtDec(metrics.totalSellingInKarton, 1)} Ktn** (${fmtRupiahCompact(metrics.totalSellingInNetto)})`,
    `- Stok Akhir: ${fmtQtyBoth(metrics.totalStockNovPcs, metrics.totalStockNovKarton)}${metrics.stockDeltaPct !== null ? ` (**${metrics.stockDeltaPct >= 0 ? '+' : ''}${fmtPct(metrics.stockDeltaPct, 1)}** vs bulan lalu)` : ''}`,
    `- Cakupan Outlet: **${fmtInt(metrics.outletTransaksi)} / ${fmtInt(metrics.outletResmi)}** (${fmtPct(metrics.coveragePct, 1)}) · Repeat: **${fmtPct(metrics.repeatRatePct, 1)}** · Dormant: **${fmtInt(metrics.outletDormant)}**`,
  ];

  lines.push('\n### 3 Temuan Kritis');
  if (stockAlerts.length > 0) {
    const worst = stockAlerts[0];
    lines.push(
      `1. **Risiko Stok Tercepat:** ${worst.shortName} turun **${fmtPct(worst.deltaPct, 1)}** (${fmtQty(worst.octPcs, worst.octKarton, unit)} → ${fmtQty(worst.novPcs, worst.novKarton, unit)}).`
    );
  } else {
    lines.push('1. **Posisi Stok Stabil:** Tidak ada PDU dengan penurunan stok ekstrem >15% pada filter aktif.');
  }

  if (topCity && topCityShare >= 35) {
    lines.push(
      `2. **Konsentrasi Tinggi:** **${topCity.kota}** menyumbang **${fmtPct(topCityShare, 1)}** total volume — rawan bila order PBF besar di kota ini melambat.`
    );
  } else if (metrics.outletDormant > 0) {
    lines.push(
      `2. **Potensi Reaktivasi:** Ada **${fmtInt(metrics.outletDormant)} outlet dormant** yang sudah pernah order namun terhenti 3 bulan terakhir.`
    );
  } else {
    lines.push('2. **Kelengkapan Data:** Fokus utama berikutnya adalah mengupload file transaksi penuh 4 PDU lain (Binaya, Bouty, Parama, DJS).');
  }

  if (untappedTop) {
    lines.push(
      `3. **Gap Pasar Terbesar:** **${untappedTop.kota}** baru tergarap **${fmtPct(untappedTop.coveragePct, 0)}** — masih ada **${fmtInt(untappedTop.gap)} outlet resmi** belum order.`
    );
  } else {
    lines.push('3. **Ekspansi Wilayah:** Buka tab **Wilayah** dan cek provinsi belum tergarap pada peta 3D Indonesia.');
  }

  lines.push(
    `\n**Langkah Tercepat:** Prioritaskan PO buffer untuk ${stockAlerts[0]?.shortName || 'SKU KSD/KHS'} dan tarik laporan transaksi lengkap dari **${5 - salesCount} PDU** yang baru mengirim stok.`
  );
  return lines.join('\n');
}

function buildStockAnalysis(input: LocalHerbiInput, mentionedPdus: PduId[]): string {
  const { metrics, unit, datasets, selectedPdu } = input;
  const report = buildPredictiveStockReport(datasets, metrics.allMonthly, selectedPdu);
  const rows = report.pduForecasts.filter(
    (s) => mentionedPdus.length === 0 || mentionedPdus.includes(s.pduId)
  );

  const mName = MONTH_NAMES_ID.find((m) => m.no === metrics.latestStockMonth)?.name || 'Terakhir';
  const prevName =
    metrics.latestStockMonth > 1
      ? MONTH_NAMES_ID.find((m) => m.no === metrics.latestStockMonth - 1)?.name || 'Sebelumnya'
      : 'Sebelumnya';

  const lines: string[] = [
    `### Prediksi & Audit Stok Mendalam (${prevName} → ${mName})`,
    `- Total Stok Akhir: ${fmtQtyBoth(metrics.totalStockNovPcs, metrics.totalStockNovKarton)}${metrics.stockDeltaPct !== null ? ` (**${metrics.stockDeltaPct >= 0 ? '+' : ''}${fmtPct(metrics.stockDeltaPct, 1)}** vs ${prevName})` : ''}`,
    `- Status Risiko: **${report.criticalCount} Kritis/Habis** · **${report.warningCount} Waspada** · Total saran PO buffer: **+${report.totalRecommendedPoKarton} Ktn** (target cover ${TARGET_COVER_DAYS} hr, ROP ${ROP_DAYS} hr)`,
  ];

  // PDU-level predictive forecast with DOI & 30/60/90 day projections
  lines.push('\n### Proyeksi 30 / 60 / 90 Hari per PDU');
  for (const f of rows) {
    const dText = f.deltaPct !== null ? ` (${f.deltaPct >= 0 ? '+' : ''}${fmtPct(f.deltaPct, 1)})` : '';
    const basisNote = f.velocityBasis === 'depletion' ? ' · est. turun stok' : '';
    const poNote = f.recommendedPoKarton > 0 ? ` → **PO +${f.recommendedPoKarton} Ktn**` : '';
    lines.push(
      `- **${f.shortName}** [${f.riskLevel}]: **${fmtQty(f.novPcs, f.novKarton, unit)}**${dText} · tahan **${f.stockoutLabel}**${basisNote}`
    );
    if (f.dailyBurnPcs > 0) {
      const p30 = f.proj30Karton <= 0 ? 'HABIS' : `${f.proj30Karton} Ktn`;
      const p60 = f.proj60Karton <= 0 ? 'HABIS' : `${f.proj60Karton} Ktn`;
      const p90 = f.proj90Karton <= 0 ? 'HABIS' : `${f.proj90Karton} Ktn`;
      lines.push(
        `  - Proyeksi sisa: 30hr **${p30}** · 60hr **${p60}** · 90hr **${p90}** · ROP **${f.ropKarton} Ktn**${poNote}`
      );
    }
  }

  // SKU-level forecast (with winsorized spike protection)
  const skuRisks = report.skuForecasts.filter((r) => r.doiDays !== null && r.doiDays < 90).slice(0, 4);
  if (skuRisks.length > 0) {
    lines.push('\n### Prediksi Stok per SKU (WMA Normalisasi Outlier)');
    for (const r of skuRisks) {
      const spikeTag = r.hasOutlierSpike ? ` · lonjakan ${r.outlierMonth || ''} dinormalisasi` : '';
      const poText = r.recommendedPoKarton > 0 ? ` → **PO +${r.recommendedPoKarton} Ktn**` : '';
      lines.push(
        `- **${r.displayName}** [${r.riskLevel}]: stok ${fmtQty(r.stockPcs, r.stockKarton, unit)} · DOI **±${Math.round(r.doiDays ?? 0)} hr** · tren ${r.trendLabel}${spikeTag}${poText}`
      );
    }
  }

  // Specific SKU detail if one PDU is mentioned
  if (mentionedPdus.length === 1) {
    const d = datasets[mentionedPdus[0]];
    const pair = getStockPair(d);
    if (pair.curItems.length > 0) {
      lines.push(`\n### Rincian Fisik SKU ${PDU_PROFILES.find((p) => p.id === mentionedPdus[0])?.shortName}`);
      for (const item of pair.curItems) {
        const meta = PRODUCT_MAP[item.kodeProduk];
        lines.push(
          `- **${meta?.displayName || item.kodeProduk}:** ${fmtDec(item.karton, 2)} Ktn (${fmtInt(item.qtyPcs)} PCS) · asli: ${item.qtyAsli} ${item.satuanAsli}`
        );
      }
    }
  }

  return lines.join('\n');
}

function buildStockScenarioReply(input: LocalHerbiInput, q: string): string {
  const { datasets, metrics, selectedPdu } = input;
  const report = buildPredictiveStockReport(datasets, metrics.allMonthly, selectedPdu);

  // Extract percentage from query, default +25% for optimis or -15% for konservatif
  const pctMatch = q.match(/(\d+(?:[.,]\d+)?)\s*%/);
  const isDown = /turun|melambat|lesu|konservatif|minus|-/.test(q);
  const rawPct = pctMatch ? parseFloat(pctMatch[1].replace(',', '.')) : isDown ? 15 : 25;
  const shiftPct = isDown ? -Math.min(70, rawPct) : Math.min(200, rawPct);
  const mult = 1 + shiftPct / 100;
  const sign = shiftPct >= 0 ? '+' : '';

  const lines: string[] = [
    `### Simulasi Skenario Stok (Permintaan ${sign}${shiftPct}%)`,
    `- Asumsi: laju konsumsi dikalikan **${fmtDec(mult, 2)}x** terhadap baseline terkini (ROP ${ROP_DAYS} hr, Target Cover ${TARGET_COVER_DAYS} hr).`,
  ];

  let totalExtraPo = 0;
  for (const f of report.pduForecasts) {
    if (f.dailyBurnPcs <= 0) {
      lines.push(`- **${f.shortName}:** stok **${fmtDec(f.novKarton, 1)} Ktn** (burn rate belum tersedia — upload transaksi penuh).`);
      continue;
    }
    const simDailyBurn = f.dailyBurnPcs * mult;
    const simDoi = simDailyBurn > 0 ? f.novPcs / simDailyBurn : 999;
    const simTargetPcs = simDailyBurn * TARGET_COVER_DAYS;
    const simPo =
      f.novPcs < simTargetPcs ? Math.max(1, Math.ceil((simTargetPcs - f.novPcs) / f.avgIsiKarton)) : 0;
    totalExtraPo += simPo;
    const sev = simDoi < 21 ? 'BAHAYA' : simDoi < 45 ? 'WASPADA' : 'AMAN';
    lines.push(
      `- **${f.shortName}** [${sev}]: ketahanan turun/berubah ke **±${Math.round(simDoi)} hr** (~${fmtDec(simDoi / 30, 1)} bln) · PO aman: **+${simPo} Ktn**`
    );
  }

  lines.push(
    `\n**Kesimpulan Skenario:** Pada laju permintaan **${sign}${shiftPct}%**, total kebutuhan PO buffer adalah **+${totalExtraPo} Ktn** agar seluruh distribusi tetap aman 60 hari ke depan.`
  );
  return lines.join('\n');
}

function buildRebalanceReply(input: LocalHerbiInput): string {
  const { datasets, metrics } = input;
  const report = buildPredictiveStockReport(datasets, metrics.allMonthly, 'all');

  if (report.rebalanceOpportunities.length === 0) {
    return [
      '### Realokasi Stok Antar PDU',
      'Saat ini distribusi stok antar 5 PDU relatif seimbang dan belum menunjukkan ketimpangan ekstrem yang memerlukan transfer silang SKU yang sama.',
      '- **Saran:** Upload file stok & transaksi bulan terbaru untuk memeriksa peluang efisiensi modal kerja antar gudang.',
    ].join('\n');
  }

  const lines: string[] = [
    '### Peluang Realokasi Stok Antar PDU (Hemat PO Pabrik)',
    'Sebelum menerbitkan PO tambahan ke pabrik, pindahkan buffer berlebih dari PDU surplus ke PDU yang stoknya tergerus:',
  ];

  for (const r of report.rebalanceOpportunities) {
    lines.push(
      `- **${r.displayName}:** pindah **±${r.transferKarton} Ktn** dari **${r.donorPdu}** (${r.donorKarton} Ktn) → **${r.receiverPdu}** (${r.receiverKarton} Ktn · ${r.reason})`
    );
  }

  lines.push(
    '\n*Catatan: Pastikan sisa masa kedaluwarsa (ED) minimal >12 bulan sebelum realokasi antar distributor.*'
  );
  return lines.join('\n');
}

function buildCityCoverageAnalysis(input: LocalHerbiInput, q: string): string {
  const { metrics, unit } = input;
  if (metrics.cities.length === 0) {
    return [
      '### Analisis Kota & Wilayah',
      'Belum ada data sebaran kota pada filter aktif.',
      '- **Langkah:** Upload file transaksi Excel PDU (Binaya, Bouty, Parama, atau DJS) lewat tombol **Upload Excel** di kanan atas agar Peta 3D Indonesia dan prioritas kota terisi otomatis.',
    ].join('\n');
  }

  // Check if user asks about a specific city
  const matchedCities = metrics.cities.filter((c) => {
    const ck = c.kota.toLowerCase();
    return ck.length >= 4 && q.includes(ck);
  });

  if (matchedCities.length > 0) {
    const lines = [`### Detail Kota Terdeteksi (${matchedCities.length})`];
    for (const c of matchedCities.slice(0, 4)) {
      lines.push(
        `- **${c.kota}** (${c.provinsi}): **${c.totalOutlet}**${c.outletResmi > 0 ? ` / ${c.outletResmi}` : ''} outlet (${c.coveragePct !== null ? fmtPct(c.coveragePct, 1) : 'luar master resmi'}) · Volume ${fmtQtyBoth(c.totalPcs, c.totalKarton)} · Repeat **${fmtPct(c.repeatPct, 0)}**`
      );
      lines.push(
        `  - Availability: KSD **${c.ksdPct !== null ? fmtPct(c.ksdPct, 0) : `${c.ksdOutlet} out`}** · KHS **${c.khsPct !== null ? fmtPct(c.khsPct, 0) : `${c.khsOutlet} out`}** · NTS **${c.ntsPct !== null ? fmtPct(c.ntsPct, 0) : `${c.ntsOutlet} out`}**`
      );
      if (c.coveragePct !== null && c.coveragePct < 30) {
        lines.push(`  - Aksi: Tambah penetrasi ke **${Math.max(0, c.outletResmi - c.totalOutlet)} outlet resmi** yang belum order.`);
      } else if (c.coveragePct !== null && c.coveragePct > 100) {
        lines.push('  - Peringatan: Cakupan **>100%** — ada outlet aktif di luar Master Outlet Resmi yang perlu diverifikasi.');
      }
    }
    return lines.join('\n');
  }

  // Opportunity-weighted priority cities: low coverage * huge official outlet gap!
  const lowPriority = metrics.cities
    .filter((c) => c.coveragePct !== null && c.coveragePct < 35 && c.outletResmi >= 10)
    .map((c) => ({ ...c, gap: Math.max(0, c.outletResmi - c.totalOutlet) }))
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 5);

  const topVol = [...metrics.cities].sort((a, b) => b.totalPcs - a.totalPcs).slice(0, 4);
  const anomalies = metrics.cities.filter((c) => c.coveragePct !== null && c.coveragePct > 100);
  const zeroNts = metrics.cities.filter((c) => c.outletResmi >= 15 && c.ntsOutlet === 0).slice(0, 5);

  const lines: string[] = [
    `### Strategi Kota & Cakupan Wilayah (${metrics.cities.length} kota aktif)`,
    '\n### Kota Prioritas Wajib Digarap (Gap Terbesar)',
  ];

  if (lowPriority.length > 0) {
    for (const c of lowPriority) {
      lines.push(
        `- **${c.kota}:** baru **${c.totalOutlet}/${c.outletResmi}** outlet (**${fmtPct(c.coveragePct, 1)}**) — potensi **${fmtInt(c.gap)} outlet belum order**`
      );
    }
  } else {
    lines.push('- Tidak ada kota dengan cakupan <35% pada filter ini.');
  }

  lines.push('\n### Penopang Volume Terbesar');
  for (const c of topVol) {
    const share = metrics.totalRealisasiPcs > 0 ? (c.totalPcs / metrics.totalRealisasiPcs) * 100 : 0;
    lines.push(
      `- **${c.kota}:** ${fmtQty(c.totalPcs, c.totalKarton, unit)} (**${fmtPct(share, 1)}** total) · Repeat **${fmtPct(c.repeatPct, 0)}**`
    );
  }

  if (anomalies.length > 0) {
    lines.push(
      `\n**Anomali Master Outlet (>100%):** ${anomalies.map((a) => `**${a.kota}** (${fmtPct(a.coveragePct, 0)})`).join(', ')} — sinkronkan outlet baru ke Master Resmi.`
    );
  }
  if (zeroNts.length > 0) {
    lines.push(
      `**Peluang Cross-Sell Nitasan (0 outlet):** ${zeroNts.map((z) => z.kota).join(', ')} — dorong paket bundling bersama KSD/KHS.`
    );
  }

  return lines.join('\n');
}

function buildDormantAndRepeatAnalysis(input: LocalHerbiInput): string {
  const { metrics, unit } = input;
  const totalOut = metrics.outletTransaksi;
  const dormantPct = totalOut > 0 ? (metrics.outletDormant / totalOut) * 100 : 0;

  const lines: string[] = [
    '### Analisis Outlet Dormant, Repeat & Retensi',
    `- Outlet Aktif (3 bln terakhir): **${fmtInt(metrics.outletAktif)}**`,
    `- Outlet Dormant (berhenti order): **${fmtInt(metrics.outletDormant)}** (**${fmtPct(dormantPct, 1)}** dari total transaksi)`,
    `- Outlet Repeat (≥2x): **${fmtInt(metrics.outletRepeat)}** (**${fmtPct(metrics.repeatRatePct, 1)}**) vs 1x Order: **${fmtInt(metrics.outlet1x)}**`,
  ];

  // Upside estimate if 25% of 1x / dormant convert
  const avgPcsPerOutlet = totalOut > 0 ? metrics.totalRealisasiPcs / totalOut : 0;
  if (metrics.outletDormant > 0 && avgPcsPerOutlet > 0) {
    const reactivate25 = Math.round(metrics.outletDormant * 0.25);
    const avgPcsPerKarton =
      metrics.totalRealisasiKarton > 0
        ? metrics.totalRealisasiPcs / metrics.totalRealisasiKarton
        : 288;
    const estKtn = Math.round((reactivate25 * avgPcsPerOutlet) / avgPcsPerKarton);
    lines.push(
      `- Potensi Reaktivasi: jika **25% dormant (${reactivate25} outlet)** aktif kembali, estimasi tambahan volume ±**${estKtn} Ktn**.`
    );
  }

  if (metrics.dormantTop.length > 0) {
    lines.push('\n### Prioritas Utama Hubungi Minggu Ini');
    for (const d of metrics.dormantTop.slice(0, 5)) {
      lines.push(
        `- **${d.namaOutlet}** (${d.kota}) — terakhir **${d.bulanTerakhir}**, historis ${fmtQty(d.totalPcs, d.totalKarton, unit)} · Sales: ${d.sales || '—'}`
      );
    }
  }

  if (metrics.repeatTop.length > 0) {
    lines.push('\n### Outlet Loyal (Repeat Tertinggi)');
    for (const r of metrics.repeatTop.slice(0, 3)) {
      lines.push(
        `- **${r.namaOutlet}** (${r.kota}): **${r.jmlOrder}x** order · ${fmtQty(r.totalPcs, r.totalKarton, unit)}`
      );
    }
  }

  if (metrics.channelSplit.length > 0) {
    const topChan = metrics.channelSplit[0];
    const share = metrics.totalRealisasiPcs > 0 ? (topChan.pcs / metrics.totalRealisasiPcs) * 100 : 0;
    lines.push(
      `\n**Channel Dominan:** **${topChan.label}** (${fmtInt(topChan.outlet)} outlet · **${fmtPct(share, 1)}** volume).`
    );
  }

  return lines.join('\n');
}

function buildProductAnalysis(input: LocalHerbiInput, q: string): string {
  const { metrics, unit } = input;
  const skus = detectSkus(q);

  // Check category mention
  const catKey = Object.keys(CATEGORY_MAP).find((k) => q.includes(k));
  const targetCodes =
    skus.length > 0
      ? new Set(skus.map((s) => s.kode))
      : catKey
      ? new Set(CATEGORY_MAP[catKey].codes)
      : null;

  const list = metrics.productMix.filter((p) => !targetCodes || targetCodes.has(p.kode));
  const totalSales = Math.max(1, metrics.productMix.reduce((a, b) => a + b.realisasiPcs, 0));

  const title =
    skus.length === 1
      ? `Analisis Produk · ${skus[0].displayName} (${skus[0].kode})`
      : catKey
      ? `Analisis Kategori ${CATEGORY_MAP[catKey].label}`
      : 'Bauran & Performa 9 Master SKU';

  const lines: string[] = [`### ${title}`];

  if (skus.length === 1) {
    const meta = skus[0];
    const mix = metrics.productMix.find((m) => m.kode === meta.kode);
    lines.push(`- Standar konversi: **${meta.satuan1}** · ${meta.satuan2} · **${meta.isiKarton} PCS/Karton**`);
    if (mix) {
      const share = (mix.realisasiPcs / totalSales) * 100;
      lines.push(`- Realisasi: ${fmtQtyBoth(mix.realisasiPcs, mix.realisasiKarton)} (**${fmtPct(share, 1)}** share)`);
      lines.push(`- Stok Akhir: ${fmtQtyBoth(mix.stockLatestPcs, mix.stockLatestKarton)}`);
      lines.push(`- Selling-In: **${fmtDec(mix.sellingInKarton, 2)} Ktn**`);
    } else {
      lines.push('- Belum ada pergerakan tercatat untuk SKU ini pada filter aktif.');
    }
    return lines.join('\n');
  }

  for (const p of list.slice(0, 6)) {
    const share = p.realisasiPcs > 0 ? ` (**${fmtPct((p.realisasiPcs / totalSales) * 100, 1)}**)` : '';
    lines.push(
      `- **${p.displayName}** (${p.kode}): jual **${fmtQty(p.realisasiPcs, p.realisasiKarton, unit)}**${share} · stok **${fmtQty(p.stockLatestPcs, p.stockLatestKarton, unit)}**`
    );
  }

  const weak = metrics.productMix.filter((p) => p.realisasiPcs === 0 && p.stockLatestPcs === 0);
  if (weak.length > 0 && !targetCodes) {
    lines.push(
      `\n**SKU Belum Tercatat Pergerakan:** ${weak.map((w) => w.shortCode).join(', ')} — cek apakah varian ini sudah masuk file Excel PDU lain.`
    );
  }

  return lines.join('\n');
}

function buildSalesmanAnalysis(input: LocalHerbiInput): string {
  const { metrics, unit } = input;
  if (metrics.salesmen.length === 0) {
    return '### Peringkat Salesman\nBelum ada data salesman pada filter aktif. Upload file transaksi Excel PDU untuk melihat peringkat, rata-rata volume per outlet, dan jumlah dormant per salesman.';
  }

  const sorted = [...metrics.salesmen].sort((a, b) => b.totalPcs - a.totalPcs);
  const lines: string[] = ['### Peringkat & Coaching Salesman'];

  for (let i = 0; i < Math.min(6, sorted.length); i++) {
    const s = sorted[i];
    const avg = s.outletCount > 0 ? s.totalPcs / s.outletCount : 0;
    const dNote = s.dormantCount > 0 ? ` · **${s.dormantCount} dormant**` : '';
    lines.push(
      `${i + 1}. **${s.sales}:** ${fmtQty(s.totalPcs, s.totalKarton, unit)} · ${s.outletCount} outlet (rata-rata ${fmtCompact(avg)} PCS/out)${dNote}`
    );
  }

  const highestDormant = [...sorted].sort((a, b) => b.dormantCount - a.dormantCount)[0];
  if (highestDormant && highestDormant.dormantCount >= 3) {
    lines.push(
      `\n**Fokus Coaching:** **${highestDormant.sales}** memiliki outlet dormant terbanyak (**${highestDormant.dormantCount} outlet**) — jadwalkan follow-up daftar kunjungan minggu ini.`
    );
  }
  return lines.join('\n');
}

function buildPduComparison(input: LocalHerbiInput, mentionedPdus: PduId[]): string {
  const { datasets, unit } = input;
  const targets =
    mentionedPdus.length >= 2
      ? PDU_PROFILES.filter((p) => mentionedPdus.includes(p.id))
      : PDU_PROFILES;

  const lines: string[] = [
    mentionedPdus.length >= 2
      ? `### Perbandingan ${targets.map((t) => t.shortName).join(' vs ')}`
      : '### Perbandingan 5 Distributor (PDU)',
  ];

  for (const p of targets) {
    const d = datasets[p.id];
    const salesPcs = d.monthly.reduce((a, b) => a + b.realisasiPcs, 0);
    const salesKtn = d.monthly.reduce((a, b) => a + b.realisasiKarton, 0);
    const st = getStockPair(d);
    const delta = st.deltaPct !== null ? ` (${st.deltaPct >= 0 ? '+' : ''}${fmtPct(st.deltaPct, 1)})` : '';
    const status = d.hasSalesData ? 'Lengkap' : 'Baru Stok';
    lines.push(
      `- **${p.nama}** [${status} · ${p.regionLabel}]: Realisasi **${d.hasSalesData ? fmtQty(salesPcs, salesKtn, unit) : '—'}** · Stok Akhir **${fmtQty(st.curPcs, st.curKtn, unit)}**${delta}`
    );
  }

  const missingSales = PDU_PROFILES.filter((p) => !datasets[p.id].hasSalesData);
  if (missingSales.length > 0 && mentionedPdus.length < 2) {
    lines.push(
      `\n**Catatan Kelengkapan:** **${missingSales.map((m) => m.shortName).join(', ')}** belum memiliki file transaksi penjualan lengkap — upload Excel asli untuk membuka analisis kota, outlet, dan salesman mereka.`
    );
  }
  return lines.join('\n');
}

function buildMonthlyTrendAnalysis(input: LocalHerbiInput, months: number[]): string {
  const { metrics, unit } = input;
  const list = metrics.allMonthly;
  if (list.length === 0) {
    return '### Tren Bulanan\nBelum ada data penjualan bulanan untuk filter aktif.';
  }

  // Specific 2-month comparison
  if (months.length >= 2) {
    const [m1, m2] = months.slice(0, 2).sort((a, b) => a - b);
    const r1 = list.find((m) => m.bulanNo === m1);
    const r2 = list.find((m) => m.bulanNo === m2);
    const n1 = MONTH_NAMES_ID.find((x) => x.no === m1)?.name || `Bln ${m1}`;
    const n2 = MONTH_NAMES_ID.find((x) => x.no === m2)?.name || `Bln ${m2}`;
    if (!r1 || !r2) {
      return `### Perbandingan ${n1} vs ${n2}\nSalah satu bulan belum memiliki data transaksi (${!r1 ? n1 : n2}). Pilih bulan lain di pemilih atas atau upload file Excel bulan tersebut.`;
    }
    const diffPcs = r2.realisasiPcs - r1.realisasiPcs;
    const pct = r1.realisasiPcs > 0 ? (diffPcs / r1.realisasiPcs) * 100 : null;
    return [
      `### Perbandingan ${n1} vs ${n2}`,
      `- **${n1}:** ${fmtQtyBoth(r1.realisasiPcs, r1.realisasiKarton)} · Selling-In **${fmtDec(r1.sellingInKarton, 1)} Ktn** · ${r1.outletOrder} outlet order`,
      `- **${n2}:** ${fmtQtyBoth(r2.realisasiPcs, r2.realisasiKarton)} · Selling-In **${fmtDec(r2.sellingInKarton, 1)} Ktn** · ${r2.outletOrder} outlet order`,
      `- Perubahan Realisasi: **${diffPcs >= 0 ? '+' : ''}${fmtPct(pct, 1)}** (${diffPcs >= 0 ? 'naik' : 'turun'} ${fmtQty(Math.abs(diffPcs), Math.abs(r2.realisasiKarton - r1.realisasiKarton), unit)})`,
    ].join('\n');
  }

  const best = [...list].sort((a, b) => b.realisasiPcs - a.realisasiPcs)[0];
  const worst = [...list].sort((a, b) => a.realisasiPcs - b.realisasiPcs)[0];
  const avgPcs = list.reduce((a, b) => a + b.realisasiPcs, 0) / list.length;
  const avgKtn = list.reduce((a, b) => a + b.realisasiKarton, 0) / list.length;

  const lines: string[] = [
    `### Tren & Perbandingan Bulanan (${list.length} bulan tercatat)`,
    `- Bulan Tertinggi: **${best.bulan}** — ${fmtQtyBoth(best.realisasiPcs, best.realisasiKarton)}`,
    `- Bulan Terendah: **${worst.bulan}** — ${fmtQtyBoth(worst.realisasiPcs, worst.realisasiKarton)}`,
    `- Rata-rata / Bulan: ${fmtQtyBoth(avgPcs, avgKtn)}`,
    `- Total Selisih Selling-In vs Realisasi: **${metrics.selisihSiPduKarton >= 0 ? '+' : ''}${fmtDec(metrics.selisihSiPduKarton, 2)} Ktn**`,
  ];

  // Flag outlier month (>2x average)
  if (avgPcs > 0 && best.realisasiPcs > avgPcs * 2) {
    lines.push(
      `\n**Anomali Lonjakan:** **${best.bulan}** mencapai **${fmtDec(best.realisasiPcs / avgPcs, 1)}x** rata-rata bulanan — cek apakah ada pembelian besar satu kali (PBF/grosir) atau penggeseran faktur.`
    );
  }
  lines.push('\n*Tips: Gunakan dropdown **Semua Bulan** di bagian atas dashboard untuk memfilter satu bulan tertentu (Jan–Des).*');
  return lines.join('\n');
}

function buildAnomalyAudit(input: LocalHerbiInput): string {
  const { datasets, metrics } = input;
  const findings: string[] = [];

  const missingSales = PDU_PROFILES.filter((p) => !datasets[p.id].hasSalesData);
  if (missingSales.length > 0) {
    findings.push(
      `- **Data Penjualan Belum Lengkap (${missingSales.length}/5 PDU):** ${missingSales.map((p) => p.shortName).join(', ')} baru berisi stok akhir.`
    );
  }

  const over100 = metrics.cities.filter((c) => c.coveragePct !== null && c.coveragePct > 100);
  if (over100.length > 0) {
    findings.push(
      `- **Cakupan >100% (Master Outlet Belum Sinkron):** ${over100.map((c) => `**${c.kota}** (${fmtPct(c.coveragePct, 0)})`).join(', ')}.`
    );
  }

  const sharpDrops = metrics.stockByPdu.filter((s) => (s.deltaPct ?? 0) <= -20);
  if (sharpDrops.length > 0) {
    findings.push(
      `- **Stok Turun Tajam (≥20%):** ${sharpDrops.map((s) => `**${s.shortName}** (${fmtPct(s.deltaPct, 1)})`).join(', ')}.`
    );
  }

  if (metrics.allMonthly.length >= 3) {
    const avg = metrics.allMonthly.reduce((a, b) => a + b.realisasiPcs, 0) / metrics.allMonthly.length;
    const spike = metrics.allMonthly.find((m) => m.realisasiPcs > avg * 2.2);
    if (spike) {
      findings.push(
        `- **Lonjakan Volume Tidak Wajar:** **${spike.bulan}** (${fmtInt(spike.realisasiPcs)} PCS) **${fmtDec(spike.realisasiPcs / avg, 1)}x** rata-rata.`
      );
    }
  }

  const zeroStockPdu = metrics.stockByPdu.filter((s) => s.novPcs === 0);
  if (zeroStockPdu.length > 0) {
    findings.push(
      `- **Stok Kosong:** ${zeroStockPdu.map((s) => s.shortName).join(', ')} — cek laporan gudang bulan terbaru.`
    );
  }

  if (findings.length === 0) {
    return '### Audit Anomali & Kualitas Data\nTidak ditemukan anomali besar pada filter aktif — struktur stok, cakupan kota, dan tren bulanan terlihat wajar.';
  }

  return ['### Audit Anomali & Kualitas Data', ...findings, '\n**Rekomendasi:** Selesaikan poin teratas lebih dulu agar keputusan PO dan target salesman akurat.'].join('\n');
}

function buildActionPlan(input: LocalHerbiInput): string {
  const { datasets, metrics } = input;
  const actions: string[] = [];

  const worstStock = [...metrics.stockByPdu]
    .filter((s) => s.deltaPct !== null)
    .sort((a, b) => (a.deltaPct ?? 0) - (b.deltaPct ?? 0))[0];
  if (worstStock) {
    actions.push(
      `1. **Minggu 1 (Stok & PO):** Audit stok fisik **${worstStock.shortName}** (${fmtPct(worstStock.deltaPct, 1)}) dan siapkan PO buffer SKU fast-moving (KSD/KHS) agar tidak stockout.`
    );
  }

  const gapCity = [...metrics.cities]
    .filter((c) => c.coveragePct !== null && c.coveragePct < 35 && c.outletResmi >= 15)
    .sort((a, b) => (b.outletResmi - b.totalOutlet) - (a.outletResmi - a.totalOutlet))[0];
  if (gapCity) {
    actions.push(
      `2. **Minggu 2 (Penetrasi Wilayah):** Fokus kunjungan kanvas di **${gapCity.kota}** (baru ${fmtPct(gapCity.coveragePct, 0)}, sisa **${gapCity.outletResmi - gapCity.totalOutlet} outlet resmi**).`
    );
  }

  if (metrics.dormantTop.length > 0) {
    const dNames = metrics.dormantTop.slice(0, 2).map((d) => d.namaOutlet).join(' & ');
    actions.push(
      `3. **Minggu 3 (Reaktivasi Dormant):** Hubungi **${dNames}** dan terapkan promo repeat order untuk mengangkat rasio repeat dari **${fmtPct(metrics.repeatRatePct, 1)}**.`
    );
  }

  const missing = PDU_PROFILES.filter((p) => !datasets[p.id].hasSalesData);
  if (missing.length > 0) {
    actions.push(
      `4. **Rutin Bulanan (Konsolidasi Data):** Minta file transaksi lengkap Desember dari **${missing.map((m) => m.shortName).join(', ')}** lalu upload ke **Upload Excel** — bulan sebelumnya tetap tersimpan aman.`
    );
  }

  return ['### Rencana Aksi Strategis 30 Hari', ...actions].join('\n');
}

function buildUploadGuide(): string {
  return [
    '### Panduan Upload Excel & Update Desember',
    '- Klik tombol **Upload Excel** di kanan atas → pilih file `.xlsx`/`.xls`/`.csv` dari salah satu 5 PDU.',
    '- Sistem otomatis **menggabungkan per bulan**: saat file **Desember** diupload nanti, data Mei–November tetap utuh dan tidak hilang.',
    '- Format khusus yang sudah ditangani otomatis:',
    '  - **Bina Mitra:** kolom tanggal tertukar & typo `nitasa`, `BOX/DZ/SLOP=12` (KSD).',
    '  - **Binaya:** `BOX=1` (KHS), `PACK=12` (KSD).',
    '  - **Bouty:** kolom `Satuan` berisi angka qty, `SLOP=6` (NTS).',
    '  - **Parama:** kode `BRG000xxxx` & typo `SEPTEBER`.',
    '  - **DJS:** `NOJNL`, `KODECUST`, `KODESAL`, `POT=1`, `DZN=12`.',
    '- Cek status tersimpan di **footer bawah halaman** (`Tersimpan di browser: X/5 PDU dari Excel`) dan download cadangan lewat **Master Excel**.',
  ].join('\n');
}

/**
 * Trim or enrich sections based on selected intelligence depth so every mode genuinely changes output.
 */
function shapeByIntelligenceLevel(
  level: IntelligenceLevel,
  sections: string[],
  input: LocalHerbiInput,
  flags: {
    wantsStock: boolean;
    wantsScenario: boolean;
    wantsRebalance: boolean;
    wantsAnomaly: boolean;
    wantsStrategy: boolean;
  }
): string {
  if (level === 'cepat') {
    const primary = sections[0] || buildExecutiveBriefing(input);
    const lines = primary
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    // Keep heading + max 2 most informative lines for instant executive scan
    const compact = lines.slice(0, 3);
    return `${compact.join('\n')}\n\n*Mode **Cepat** · pilih **Pro/Ultra** untuk bedah lengkap & prediksi.*`;
  }

  if (level === 'seimbang') {
    const primary = sections.slice(0, 2);
    if (primary.length === 0) return buildExecutiveBriefing(input);
    // Keep up to 6 lines per section for clean balanced length
    const trimmed = primary.map((sec) => {
      const lines = sec.split('\n').filter((l) => l.trim().length > 0);
      return lines.slice(0, 7).join('\n');
    });
    return trimmed.join('\n\n');
  }

  if (level === 'pro') {
    const enriched = [...sections];
    if (enriched.length === 0) enriched.push(buildExecutiveBriefing(input));
    if (!flags.wantsAnomaly && enriched.length < 3) {
      enriched.push(buildAnomalyAudit(input));
    }
    if (!flags.wantsStrategy && enriched.length < 3) {
      enriched.push(buildActionPlan(input));
    }
    return enriched.slice(0, 3).join('\n\n');
  }

  // 'ultra': full predictive intelligence briefing (adds 30–90d stock forecast, rebalance & action plan)
  const ultraSections = [...sections];
  if (ultraSections.length === 0) ultraSections.push(buildExecutiveBriefing(input));
  if (!flags.wantsStock && !flags.wantsScenario && !flags.wantsRebalance) {
    ultraSections.push(buildStockAnalysis(input, []));
  }
  if (!flags.wantsRebalance && ultraSections.length < 4) {
    ultraSections.push(buildRebalanceReply(input));
  }
  if (!flags.wantsAnomaly && ultraSections.length < 4) {
    ultraSections.push(buildAnomalyAudit(input));
  }
  if (!flags.wantsStrategy && ultraSections.length < 5) {
    ultraSections.push(buildActionPlan(input));
  }

  return ultraSections.slice(0, 4).join('\n\n');
}

/**
 * Main Local Analytical Engine — runs 100% client-side with zero API keys or billing.
 */
export function generateLocalHerbiReply(input: LocalHerbiInput): string {
  const q = input.query.toLowerCase().trim();
  const level: IntelligenceLevel = input.intelligenceLevel || 'seimbang';

  // 1. Unit conversion calculator takes priority when user types qty + unit
  const calc = tryUnitCalculator(q);
  if (calc) return calc;

  // 2. Greeting / capability inquiry
  if (/^(halo|hai|hi|hello|pagi|siang|sore|malam|assalam|tes|test)\b/.test(q) && q.split(/\s+/).length <= 4) {
    const modeLabel =
      level === 'cepat' ? 'Cepat' : level === 'seimbang' ? 'Seimbang' : level === 'pro' ? 'Pro' : 'Ultra';
    return [
      `Halo! Saya **Herbi** (mode **${modeLabel}** · analis lokal gratis tanpa API key).`,
      `- Pantauan aktif: **${input.metrics.periodLabel}** · Realisasi ${fmtQtyBoth(input.metrics.totalRealisasiPcs, input.metrics.totalRealisasiKarton)} · Stok Akhir **${fmtDec(input.metrics.totalStockNovKarton, 1)} Ktn**.`,
      `- Coba tanya: **"prediksi stok 30-90 hari & ROP"**, **"simulasi stok jika naik 25%"**, **"realokasi stok antar PDU"**, **"kota wajib digarap"**, atau **"5 slop nitasan berapa pcs"**.`,
    ].join('\n');
  }

  const mentionedPdus = detectPdus(q);
  const mentionedMonths = detectMonths(q);
  const sections: string[] = [];

  const wantsScenario = /simulasi|skenario|jika.*(naik|turun)|optimis|konservatif|proyeksi.*\d+%|forecast.*(naik|turun)/.test(q);
  const wantsRebalance = /realokasi|transfer|pindah.*stok|rebalance|surplus|silang/.test(q);
  const wantsExec = /ringkas|summary|temuan|ikhtisar|insight|gambaran|kondisi|overview|penting|highlight/.test(q);
  const wantsStock = /stok|stock|kritis|habis|kosong|po\b|buffer|ketahanan|doi|sisa|prediksi|forecast|rop|reorder/.test(q);
  const wantsCity = /kota|wilayah|provinsi|cakupan|coverage|area|garap|peta|surabaya|malang|jember|gresik|sidoarjo|kediri|banyuwangi|lumajang|blitar|bondowoso|jombang|pasuruan|mojokerto|pamekasan|situbondo|sumenep|tuban|tulungagung|lamongan|madiun|magetan|nganjuk|ngawi|probolinggo|sampang|trenggalek|bangkalan|denpasar|sukoharjo|ambon|lombok/.test(q);
  const wantsDormant = /dormant|pasif|berhenti|reaktivasi|repeat|loyal|retensi|channel|apotek|pbf|toko obat|klinik/.test(q);
  const wantsProduct = /produk|sku|kapsida|ksd|khs|nitasan|nts|ambesir|salep|velpo|bauran|varian|herbal|kategori|availability/.test(q);
  const wantsSalesman = /sales|salesman|tenaga penjual|peringkat|ranking|top sales|coaching|tim/.test(q);
  const wantsComparePdu = mentionedPdus.length >= 2 || /banding.*pdu|5\s*pdu|semua\s*distributor|distributor\s*mana/.test(q);
  const wantsTrend = mentionedMonths.length >= 2 || /tren|trend|bulanan|bulan\s*terbaik|terlemah|tertinggi|terendah|peak|naik\s*turun|selisih\s*si|selling[\s-]*in/.test(q);
  const wantsAnomaly = /anomali|error|aneh|janggal|kualitas\s*data|belum\s*lengkap|cek\s*data|audit/.test(q);
  const wantsStrategy = /strategi|rekomendasi|aksi|action\s*plan|rencana|saran|solusi|harus\s*apa|prioritas/.test(q);
  const wantsUpload = /upload|excel|desember|format|simpan|tersimpan|konversi|satuan|master\s*excel/.test(q);

  if (wantsScenario) sections.push(buildStockScenarioReply(input, q));
  if (wantsRebalance) sections.push(buildRebalanceReply(input));
  if (wantsComparePdu) sections.push(buildPduComparison(input, mentionedPdus));
  if (wantsTrend) sections.push(buildMonthlyTrendAnalysis(input, mentionedMonths));
  if (wantsStock && !wantsScenario && !wantsRebalance) sections.push(buildStockAnalysis(input, mentionedPdus));
  if (wantsCity) sections.push(buildCityCoverageAnalysis(input, q));
  if (wantsDormant) sections.push(buildDormantAndRepeatAnalysis(input));
  if (wantsProduct) sections.push(buildProductAnalysis(input, q));
  if (wantsSalesman) sections.push(buildSalesmanAnalysis(input));
  if (wantsAnomaly) sections.push(buildAnomalyAudit(input));
  if (wantsStrategy && !wantsStock && !wantsCity && !wantsScenario && !wantsRebalance) {
    sections.push(buildActionPlan(input));
  }
  if (wantsUpload) sections.push(buildUploadGuide());
  if (wantsExec && sections.length === 0) sections.push(buildExecutiveBriefing(input));

  if (wantsUpload && sections.length === 1) return sections[0];

  return shapeByIntelligenceLevel(level, sections, input, {
    wantsStock,
    wantsScenario,
    wantsRebalance,
    wantsAnomaly,
    wantsStrategy,
  });
}
