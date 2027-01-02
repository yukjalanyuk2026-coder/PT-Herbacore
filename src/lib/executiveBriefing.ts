import { CombinedViewMetrics } from './analytics';
import { DisplayUnit, NavTab, PduDataset, PduId } from '../types/data';
import { PDU_PROFILES } from '../data/masterData';
import { fmtCompact, fmtDec, fmtInt, fmtPct, fmtRupiahCompact } from './format';
import { buildPredictiveStockReport } from './predictiveStock';
import {
  DORMANT_POLICY_OPTIONS,
  classifyDormantOutlet,
  loadDormantPolicy,
} from './dormantPolicy';
import { computeTargetProgress, loadMonthlyTargets } from './targets';

export type BriefingDepth = 'ringkas' | 'lengkap';
export type BriefingTone = 'positif' | 'waspada' | 'kritis' | 'info';

export interface BriefingPoint {
  id: string;
  label: string;
  tone: BriefingTone;
  metric: string;
  title: string;
  narrative: string;
  detailExtra: string;
  actionLabel?: string;
  actionTab?: NavTab;
  followUpPrompt: string;
}

export interface ExecutiveBriefing {
  scopeLabel: string;
  periodLabel: string;
  policyLabel: string;
  policyShortRule: string;
  overallTone: BriefingTone;
  headline: string;
  leadParagraph: string;
  leadParagraphExtra: string;
  points: BriefingPoint[];
  recommendations: { order: string; text: string; targetTab?: NavTab }[];
  missingSalesPdus: string[];
  targetSummaryLine?: string;
  plainText: string;
}

function fmtQty(pcs: number, ktn: number, unit: DisplayUnit, dec = 1): string {
  return unit === 'karton' ? `${fmtDec(ktn, dec)} Ktn` : `${fmtCompact(pcs)} PCS`;
}

export function buildExecutiveBriefing(
  datasets: Record<PduId, PduDataset>,
  metrics: CombinedViewMetrics,
  selectedPdu: PduId | 'all',
  unit: DisplayUnit
): ExecutiveBriefing {
  const policy = loadDormantPolicy();
  const policyOpt =
    DORMANT_POLICY_OPTIONS.find((o) => o.id === policy) ?? DORMANT_POLICY_OPTIONS[0];

  const activeProfile =
    selectedPdu === 'all' ? null : PDU_PROFILES.find((p) => p.id === selectedPdu) ?? null;
  const scopeLabel = activeProfile
    ? activeProfile.nama
    : '5 PDU PT Herbacore';

  // Sales ranking across all 5 PDUs (to highlight regional drivers even when scoped)
  const pduSalesRows = PDU_PROFILES.map((p) => {
    const d = datasets[p.id];
    const pcs = d.monthly.reduce((sum, m) => sum + m.realisasiPcs, 0);
    const ktn = d.monthly.reduce((sum, m) => sum + m.realisasiKarton, 0);
    return {
      id: p.id,
      nama: p.nama,
      shortName: p.shortName,
      hasSales: d.hasSalesData,
      hasStock: d.stock.length > 0,
      pcs,
      ktn,
    };
  });

  const withSales = pduSalesRows.filter((r) => r.hasSales && r.pcs > 0).sort((a, b) => b.pcs - a.pcs);
  const missingSalesPdus = pduSalesRows.filter((r) => !r.hasSales).map((r) => r.shortName);
  const totalAllSalesPcs = withSales.reduce((sum, r) => sum + r.pcs, 0);
  const topPdu = withSales[0] ?? null;
  const topPduShare =
    topPdu && totalAllSalesPcs > 0 ? (topPdu.pcs / totalAllSalesPcs) * 100 : 0;

  // Monthly MoM & peak/low insights
  const monthlyWithVol = metrics.allMonthly.filter((m) => m.realisasiPcs > 0);
  const latestMonth = monthlyWithVol[monthlyWithVol.length - 1] ?? null;
  const prevMonth = monthlyWithVol.length >= 2 ? monthlyWithVol[monthlyWithVol.length - 2] : null;
  const momPct =
    latestMonth && prevMonth && prevMonth.realisasiPcs > 0
      ? ((latestMonth.realisasiPcs - prevMonth.realisasiPcs) / prevMonth.realisasiPcs) * 100
      : null;
  const peakMonth =
    monthlyWithVol.length > 0
      ? [...monthlyWithVol].sort((a, b) => b.realisasiPcs - a.realisasiPcs)[0]
      : null;
  const lowMonth =
    monthlyWithVol.length > 1
      ? [...monthlyWithVol].sort((a, b) => a.realisasiPcs - b.realisasiPcs)[0]
      : null;

  // Stock forecast (respecting scoped or 5 PDU view)
  const stockReport = buildPredictiveStockReport(datasets, metrics.allMonthly, selectedPdu);
  const riskyPdus = stockReport.pduForecasts
    .filter((f) => f.riskLevel === 'HABIS' || f.riskLevel === 'KRITIS' || f.riskLevel === 'WASPADA')
    .sort((a, b) => (a.doiDays ?? 999) - (b.doiDays ?? 999));
  const topDropStock = [...metrics.stockByPdu]
    .filter((s) => s.deltaPct !== null)
    .sort((a, b) => (a.deltaPct ?? 0) - (b.deltaPct ?? 0))[0] ?? null;
  const topRebalance = stockReport.rebalanceOpportunities[0] ?? null;

  // Coverage & anomalies
  const lowCovCities = metrics.cities
    .filter((c) => c.coveragePct !== null && c.coveragePct < 30)
    .sort((a, b) => (a.coveragePct ?? 100) - (b.coveragePct ?? 100));
  const worstCity = lowCovCities[0] ?? null;
  const anomalyCities = metrics.cities.filter((c) => (c.coveragePct ?? 0) > 100);

  // Dormant classification under user's active policy
  const latestMonthNo = latestMonth?.bulanNo ?? 11;
  const latestYear = latestMonth?.tahun ?? 2026;
  const classifiedDormant = metrics.dormantTop.map((item) => ({
    item,
    status: classifyDormantOutlet(item, policy, latestMonthNo, latestYear),
  }));
  const realDormantCount = classifiedDormant.filter((c) => c.status.tier === 'dormant').length;
  const slowCount = classifiedDormant.filter((c) => c.status.tier === 'slow').length;
  const inactiveCount = classifiedDormant.filter((c) => c.status.tier === 'inactive').length;
  const topDormant = classifiedDormant.find(
    (c) => c.status.tier === 'dormant' && c.item.prioritas === 'TINGGI'
  ) ?? classifiedDormant.find((c) => c.status.tier === 'dormant') ?? classifiedDormant[0] ?? null;

  const repeatPct =
    metrics.outletTransaksi > 0
      ? (metrics.outletRepeat / metrics.outletTransaksi) * 100
      : 0;

  // Overall executive headline & tone
  const hasCriticalStock = stockReport.criticalCount > 0 || (metrics.stockDeltaPct !== null && metrics.stockDeltaPct < -25);
  const hasSharpDrop = momPct !== null && momPct < -15;
  const overallTone: BriefingTone =
    hasCriticalStock || hasSharpDrop
      ? 'kritis'
      : stockReport.warningCount > 0 || anomalyCities.length > 0 || missingSalesPdus.length >= 2
      ? 'waspada'
      : 'positif';

  const totalSalesStr = fmtQty(metrics.totalRealisasiPcs, metrics.totalRealisasiKarton, unit);
  const totalStockStr = fmtQty(metrics.totalStockNovPcs, metrics.totalStockNovKarton, unit);

  const headline =
    selectedPdu === 'all'
      ? hasCriticalStock
        ? `Realisasi ${totalSalesStr} berjalan solid, namun ${riskyPdus.length || 1} PDU butuh pengamanan stok segera.`
        : hasSharpDrop && latestMonth
        ? `Realisasi ${latestMonth.bulan} turun ${fmtPct(Math.abs(momPct ?? 0), 1)} dibanding bulan sebelumnya — perlu dorongan repeat order.`
        : topPdu
        ? `Kinerja ${metrics.pdusWithSales}/5 PDU mencapai ${totalSalesStr} dengan motor utama di ${topPdu.shortName} (${fmtPct(topPduShare, 0)}).`
        : `Data stok ${totalStockStr} siap dipantau; unggah laporan transaksi PDU untuk membuka analisis penjualan lengkap.`
      : `${scopeLabel} mencatat realisasi ${totalSalesStr} dan sisa stok akhir ${totalStockStr}.`;

  // Smooth lead paragraph
  const leadParts: string[] = [];
  if (metrics.totalRealisasiPcs > 0) {
    leadParts.push(
      `Selama periode ${metrics.periodLabel}, realisasi penjualan tercatat **${totalSalesStr}** dari **${metrics.pdusWithSales}/5 PDU** yang sudah mengunggah data transaksi.`
    );
  } else {
    leadParts.push(
      `Saat ini belum ada transaksi penjualan yang tercatat pada cakupan ${scopeLabel}, namun posisi stok akhir sebesar **${totalStockStr}** sudah terkonversi rapi.`
    );
  }

  if (metrics.totalSellingInNetto > 0) {
    const gapKtn = metrics.selisihSiPduKarton;
    leadParts.push(
      gapKtn >= 0
        ? `Nilai **barang masuk ke distributor** mencapai **${fmtRupiahCompact(metrics.totalSellingInNetto)}** (${fmtDec(metrics.totalSellingInKarton, 1)} Ktn), masih lebih banyak **+${fmtDec(gapKtn, 1)} Ktn** dari penjualan keluar sehingga stok perlu terus didorong.`
        : `Nilai **barang masuk ke distributor** mencapai **${fmtRupiahCompact(metrics.totalSellingInNetto)}** dan penjualan sangat lancar — barang terjual melebihi barang masuk sebesar **${fmtDec(Math.abs(gapKtn), 1)} Ktn**.`
    );
  }

  const leadExtraParts: string[] = [];
  if (topPdu && selectedPdu === 'all') {
    leadExtraParts.push(
      `Penyumbang penjualan terbesar adalah **${topPdu.nama}** sebesar **${fmtPct(topPduShare, 1)}** (${fmtQty(topPdu.pcs, topPdu.ktn, unit)}).`
    );
  }
  if (missingSalesPdus.length > 0 && selectedPdu === 'all') {
    leadExtraParts.push(
      `Catatan: laporan penjualan **${missingSalesPdus.join(', ')}** belum masuk sehingga total belum mewakili seluruh 5 distributor.`
    );
  }

  // Point 1: Sales & Momentum
  const p1Tone: BriefingTone =
    momPct === null ? 'info' : momPct >= 0 ? 'positif' : momPct < -15 ? 'kritis' : 'waspada';
  const p1Metric =
    momPct !== null
      ? `${momPct >= 0 ? '+' : ''}${fmtPct(momPct, 1)} vs bln lalu`
      : metrics.totalRealisasiPcs > 0
      ? totalSalesStr
      : 'Menunggu Data';
  const p1Narrative =
    latestMonth && prevMonth && momPct !== null
      ? `Penjualan **${latestMonth.bulan}** (${fmtQty(latestMonth.realisasiPcs, latestMonth.realisasiKarton, unit)}) **${momPct >= 0 ? 'naik' : 'turun'} ${fmtPct(Math.abs(momPct), 1)}** dibanding ${prevMonth.bulan}.`
      : metrics.totalRealisasiPcs > 0
      ? `Total penjualan mencapai **${totalSalesStr}** dari **${fmtInt(metrics.outletTransaksi)}** toko yang belanja.`
      : `Upload file Excel penjualan distributor untuk melihat naik-turun tiap bulan.`;
  const p1Extra = peakMonth
    ? `Puncak terjadi di **${peakMonth.bulan}** (${fmtQty(peakMonth.realisasiPcs, peakMonth.realisasiKarton, unit)})${
        lowMonth && lowMonth.bulanNo !== peakMonth.bulanNo
          ? `, sedangkan titik terendah di **${lowMonth.bulan}** (${fmtQty(lowMonth.realisasiPcs, lowMonth.realisasiKarton, unit)})`
          : ''
      }.`
    : 'Seluruh satuan otomatis disamakan ke PCS dan Karton sesuai Master SKU Herbacore.';

  // Point 2: Stock & PO Risk
  const p2Tone: BriefingTone =
    stockReport.criticalCount > 0
      ? 'kritis'
      : stockReport.warningCount > 0 || (topDropStock?.deltaPct ?? 0) < -20
      ? 'waspada'
      : 'positif';
  const p2Metric =
    metrics.stockDeltaPct !== null
      ? `${metrics.stockDeltaPct >= 0 ? '+' : ''}${fmtDec(metrics.stockDeltaPct, 1)}% stok`
      : totalStockStr;
  const p2Narrative =
    riskyPdus.length > 0
      ? `**${riskyPdus[0].shortName}** berada di status **${riskyPdus[0].riskLevel}**${
          riskyPdus[0].doiDays !== null ? ` (estimasi tahan **${Math.round(riskyPdus[0].doiDays)} hari**)` : ''
        } — rekomendasi PO sekitar **${fmtDec(riskyPdus[0].recommendedPoKarton, 1)} Ktn**.`
      : topDropStock && (topDropStock.deltaPct ?? 0) < 0
      ? `Sisa stok total **${totalStockStr}**, dengan penurunan terbesar di **${topDropStock.shortName}** (**${fmtDec(topDropStock.deltaPct ?? 0, 1)}%**).`
      : `Total sisa stok akhir tercatat **${totalStockStr}** dan seluruh PDU terpantau dalam kondisi cukup aman.`;
  const p2Extra = topRebalance
    ? `Peluang realokasi: pindahkan **${fmtDec(topRebalance.transferKarton, 1)} Ktn ${topRebalance.displayName}** dari **${topRebalance.donorPdu}** ke **${topRebalance.receiverPdu}** untuk mencegah kekosongan tanpa menunggu produksi baru.`
    : stockReport.totalRecommendedPoKarton > 0
    ? `Total estimasi kebutuhan pengisian ulang (PO) untuk cakupan ini mencapai **${fmtDec(stockReport.totalRecommendedPoKarton, 1)} Ktn** guna menjaga stok aman 60 hari.`
    : 'Tidak ada peringatan stok kritis pada data terbaru yang tersedia.';

  // Point 3: Territory Coverage & Master Sync
  const p3Tone: BriefingTone =
    anomalyCities.length > 0
      ? 'waspada'
      : metrics.coveragePct !== null && metrics.coveragePct < 35
      ? 'kritis'
      : metrics.coveragePct !== null && metrics.coveragePct >= 60
      ? 'positif'
      : 'info';
  const p3Metric =
    metrics.coveragePct !== null ? fmtPct(metrics.coveragePct, 1) : `${fmtInt(metrics.outletTransaksi)} outlet`;
  const p3Narrative =
    worstCity
      ? `Jangkauan terendah ada di **${worstCity.kota}** (**${fmtPct(worstCity.coveragePct, 1)}**) — paling berpeluang untuk ditambah kunjungan sales.`
      : metrics.coveragePct !== null
      ? `Jangkauan mencapai **${fmtInt(metrics.outletTransaksi)}** dari **${fmtInt(metrics.outletResmi)}** toko resmi (**${fmtPct(metrics.coveragePct, 1)}**).`
      : `Ada **${fmtInt(metrics.outletTransaksi)}** toko yang belanja, tapi belum ada daftar toko resmi pembanding.`;
  const p3Extra =
    anomalyCities.length > 0
      ? `Perlu cek data: **${anomalyCities.slice(0, 3).map((c) => `${c.kota} (${fmtPct(c.coveragePct, 0)})`).join(', ')}** melebihi 100% karena ada toko belanja yang belum tercatat di daftar resmi.`
      : lowCovCities.length > 1
      ? `Kota lain di bawah 30% yang perlu ditingkatkan: **${lowCovCities.slice(1, 4).map((c) => c.kota).join(', ')}**.`
      : 'Perbarui daftar toko resmi secara rutin agar angka jangkauan tetap tepat.';

  // Point 4: Loyalty & Dormant (Policy-aware!)
  const p4Tone: BriefingTone =
    realDormantCount >= 5 ? 'kritis' : realDormantCount > 0 ? 'waspada' : 'positif';
  const p4Metric = `${fmtPct(repeatPct, 1)} Beli Lagi`;
  const p4Narrative =
    classifiedDormant.length > 0
      ? `Dengan aturan **${policyOpt.label}** (${policyOpt.shortRule}), dari ${fmtInt(classifiedDormant.length)} toko yang dipantau terdapat **${fmtInt(realDormantCount)} Lama Tak Order**, **${fmtInt(slowCount)} Mulai Jarang Order**, dan **${fmtInt(inactiveCount)} Lama Berhenti**.`
      : metrics.outletTransaksi > 0
      ? `Sebanyak **${fmtInt(metrics.outletRepeat)}** toko (**${fmtPct(repeatPct, 1)}**) sudah beli lebih dari sekali (≥2x), sementara **${fmtInt(metrics.outlet1x)}** toko baru beli 1x.`
      : `Belum ada catatan pelanggan tetap dan lama tak order.`;
  const p4Extra = topDormant
    ? `Segera hubungi: **${topDormant.item.namaOutlet}** (${topDormant.item.kota}, ${topDormant.item.tipe}, terakhir ${topDormant.item.bulanTerakhir}, volume ${fmtQty(topDormant.item.totalPcs, topDormant.item.totalKarton, unit)}).`
    : `Ajak **${fmtInt(metrics.outlet1x)}** toko yang baru beli 1x agar jadi pelanggan tetap.`;

  const points: BriefingPoint[] = [
    {
      id: 'sales',
      label: 'Penjualan & Tren',
      tone: p1Tone,
      metric: p1Metric,
      title: momPct !== null && momPct >= 0 ? 'Penjualan naik' : momPct !== null ? 'Penjualan perlu didorong' : 'Ringkasan volume',
      narrative: p1Narrative,
      detailExtra: p1Extra,
      actionLabel: 'Lihat Produk',
      actionTab: 'produk',
      followUpPrompt: 'Analisis detail perbandingan penjualan tiap bulan dan produk utama',
    },
    {
      id: 'stock',
      label: 'Stok & Risiko Habis',
      tone: p2Tone,
      metric: p2Metric,
      title: riskyPdus.length > 0 ? `${riskyPdus.length} distributor perlu isi stok` : 'Stok akhir aman',
      narrative: p2Narrative,
      detailExtra: p2Extra,
      actionLabel: 'Cek Stok',
      actionTab: 'stok',
      followUpPrompt: 'Perkiraan stok 30–90 hari tiap distributor dan saran pindah stok',
    },
    {
      id: 'coverage',
      label: 'Jangkauan Wilayah',
      tone: p3Tone,
      metric: p3Metric,
      title: anomalyCities.length > 0 ? 'Ada data toko perlu dicek' : worstCity ? `Fokus perluas ${worstCity.kota}` : 'Jangkauan merata',
      narrative: p3Narrative,
      detailExtra: p3Extra,
      actionLabel: 'Peta 3D',
      actionTab: 'wilayah',
      followUpPrompt: 'Kota mana wajib segera digarap dan bagaimana solusinya?',
    },
    {
      id: 'dormant',
      label: `Pelanggan & Lama Tak Order (${policyOpt.label})`,
      tone: p4Tone,
      metric: p4Metric,
      title: realDormantCount > 0 ? `${realDormantCount} toko lama tidak order` : 'Pelanggan terjaga',
      narrative: p4Narrative,
      detailExtra: p4Extra,
      actionLabel: 'Detail Toko',
      actionTab: 'outlet',
      followUpPrompt: 'Toko lama tak order mana harus dihubungi dulu dan mana yang cukup cek stok?',
    },
  ];

  // Executive Recommendations (top 3 actionable)
  const recommendations: { order: string; text: string; targetTab?: NavTab }[] = [];
  if (riskyPdus.length > 0) {
    recommendations.push({
      order: '01',
      text: `Kawal PO pengisian ulang ${riskyPdus.slice(0, 2).map((r) => `${r.shortName} (${fmtDec(r.recommendedPoKarton, 1)} Ktn)`).join(' & ')} sebelum melewati titik aman.`,
      targetTab: 'stok',
    });
  } else if (topRebalance) {
    recommendations.push({
      order: '01',
      text: `Pertimbangkan mutasi ${fmtDec(topRebalance.transferKarton, 1)} Ktn ${topRebalance.displayName} dari ${topRebalance.donorPdu} ke ${topRebalance.receiverPdu}.`,
      targetTab: 'stok',
    });
  } else if (missingSalesPdus.length > 0 && selectedPdu === 'all') {
    recommendations.push({
      order: '01',
      text: `Lengkapi laporan transaksi Excel untuk ${missingSalesPdus.join(', ')} agar keputusan alokasi stok 5 PDU lebih presisi.`,
      targetTab: 'distributor',
    });
  } else {
    recommendations.push({
      order: '01',
      text: `Jaga kelancaran stok SKU utama agar momentum realisasi ${totalSalesStr} terus meningkat.`,
      targetTab: 'stok',
    });
  }

  if (topDormant) {
    recommendations.push({
      order: '02',
      text: `Minta tim sales hubungi lagi ${topDormant.item.namaOutlet} (${topDormant.item.kota}), dan cukup cek stok untuk toko yang mulai jarang order.`,
      targetTab: 'outlet',
    });
  } else {
    recommendations.push({
      order: '02',
      text: `Ajak ${fmtInt(metrics.outlet1x)} toko yang baru beli 1x agar jadi pelanggan tetap.`,
      targetTab: 'outlet',
    });
  }

  if (anomalyCities.length > 0) {
    recommendations.push({
      order: '03',
      text: `Perbarui daftar toko resmi di ${anomalyCities.slice(0, 2).map((c) => c.kota).join(', ')} agar persentase jangkauan (>100%) kembali tepat.`,
      targetTab: 'wilayah',
    });
  } else if (worstCity) {
    recommendations.push({
      order: '03',
      text: `Tambahkan kunjungan sales di ${worstCity.kota} (jangkauan baru ${fmtPct(worstCity.coveragePct, 1)}) untuk menggarap toko resmi yang belum beli.`,
      targetTab: 'wilayah',
    });
  } else {
    recommendations.push({
      order: '03',
      text: `Pantau konsistensi pelanggan beli lagi (${fmtPct(repeatPct, 1)}) serta perbandingan grosir vs apotek tiap akhir bulan.`,
      targetTab: 'outlet',
    });
  }

  const stripBold = (s: string) => s.replace(/\*\*/g, '');
  const plainText = [
    `RINGKASAN EKSEKUTIF — ${scopeLabel.toUpperCase()} (${metrics.periodLabel})`,
    `Aturan Dormant: ${policyOpt.label} (${policyOpt.shortRule})`,
    '',
    headline,
    stripBold(leadParagraphJoin(leadParts, leadExtraParts)),
    '',
    ...points.map((p) => `• ${p.label} [${p.metric}]: ${stripBold(p.narrative)}`),
    '',
    'PRIORITAS TINDAK LANJUT PIMPINAN:',
    ...recommendations.map((r) => `${r.order}. ${r.text}`),
  ].join('\n');

  const targetProgress = computeTargetProgress(
    datasets,
    loadMonthlyTargets(),
    'selling-in',
    selectedPdu,
    metrics.selectedYear,
    metrics.selectedMonth
  );
  const hitCount = targetProgress.pduRows.filter((r) => r.status === 'tercapai').length;
  const targetSummaryLine =
    targetProgress.overallAchievementPct !== null
      ? `Pencapaian target bulanan (**Pengambilan SI**): **${fmtPct(targetProgress.overallAchievementPct, 1)}** (${fmtDec(targetProgress.totalActualKtn, 1)} / ${fmtDec(targetProgress.totalActiveTargetKtn, 0)} Ktn · ${hitCount}/${targetProgress.pdusWithBasisData} PDU mencapai ≥100%).`
      : undefined;

  return {
    scopeLabel,
    periodLabel: metrics.periodLabel,
    policyLabel: policyOpt.label,
    policyShortRule: policyOpt.shortRule,
    overallTone,
    headline,
    leadParagraph: leadParts.join(' '),
    leadParagraphExtra: leadExtraParts.join(' '),
    points,
    recommendations,
    missingSalesPdus,
    targetSummaryLine,
    plainText,
  };
}

function leadParagraphJoin(a: string[], b: string[]): string {
  return [...a, ...b].filter(Boolean).join(' ');
}

export function formatExecutiveBriefingMarkdown(briefing: ExecutiveBriefing): string {
  const toneLabel =
    briefing.overallTone === 'kritis'
      ? 'Perlu Perhatian Segera'
      : briefing.overallTone === 'waspada'
      ? 'Waspada'
      : 'Stabil';

  const lines: string[] = [
    `### Ringkasan Eksekutif Herbi`,
    `${briefing.scopeLabel} · ${briefing.periodLabel} · Status: **${toneLabel}**`,
    '',
    `**${briefing.headline}**`,
    briefing.leadParagraph,
  ];

  if (briefing.leadParagraphExtra) {
    lines.push(briefing.leadParagraphExtra);
  }
  if (briefing.targetSummaryLine) {
    lines.push(briefing.targetSummaryLine);
  }

  lines.push('', '### 4 Poin Utama');
  for (const p of briefing.points) {
    lines.push(`- **${p.label} (${p.metric})** — ${p.narrative}`);
    if (p.detailExtra) {
      lines.push(`  ${p.detailExtra}`);
    }
  }

  lines.push('', '### Prioritas Keputusan Pimpinan');
  for (const r of briefing.recommendations) {
    lines.push(`${r.order}. ${r.text}`);
  }

  lines.push('', `Aturan lama tak order aktif: **${briefing.policyLabel}** (${briefing.policyShortRule}).`);

  return lines.join('\n');
}

