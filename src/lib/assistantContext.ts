import { CombinedViewMetrics } from './analytics';
import { DisplayUnit, NavTab, PduDataset, PduId } from '../types/data';
import { PDU_PROFILES, PRODUCT_MAP, PRODUCT_MASTER } from '../data/masterData';
import { fmtDec, fmtInt, fmtPct, fmtRupiahCompact } from './format';
import { buildPredictiveStockReport } from './predictiveStock';
import { computeRegionalPriorityReport } from './regionalPriority';

export function buildAssistantContext(
  datasets: Record<PduId, PduDataset>,
  metrics: CombinedViewMetrics,
  selectedPdu: PduId | 'all',
  activeTab: NavTab,
  unit: DisplayUnit
): string {
  const lines: string[] = [];

  const TAB_LABELS: Record<NavTab, string> = {
    overview: 'Ringkasan',
    distributor: 'Distributor',
    wilayah: 'Wilayah',
    prioritas: 'Wilayah Prioritas',
    stok: 'Stok',
    outlet: 'Outlet',
    produk: 'Produk',
    'meta-ads': 'Meta Ads',
  };
  const uploadedPdus = PDU_PROFILES.filter((p) => datasets[p.id]?.source === 'uploaded');

  lines.push(
    `Filter aktif: ${selectedPdu === 'all' ? 'Semua 5 PDU' : datasets[selectedPdu]?.periodLabel + ' - ' + selectedPdu} | Menu aktif: ${TAB_LABELS[activeTab] || activeTab} | Satuan tampilan: ${unit.toUpperCase()} | Tersimpan di browser: ${uploadedPdus.length}/5 PDU dari Excel`
  );
  lines.push(`Periode: ${metrics.periodLabel}`);
  lines.push(
    `Ringkasan Angka: Realisasi=${fmtInt(metrics.totalRealisasiPcs)} PCS (${fmtDec(metrics.totalRealisasiKarton, 2)} Ktn), Selling-In=${fmtInt(metrics.totalSellingInPcs)} PCS (${fmtDec(metrics.totalSellingInKarton, 2)} Ktn, DPP ${fmtRupiahCompact(metrics.totalSellingInDpp)}, Netto ${fmtRupiahCompact(metrics.totalSellingInNetto)}, Selisih SI-PDU=${fmtDec(metrics.selisihSiPduKarton, 2)} Ktn)`
  );
  lines.push(
    `Outlet: Resmi=${fmtInt(metrics.outletResmi)}, Transaksi=${fmtInt(metrics.outletTransaksi)} (${fmtPct(metrics.coveragePct, 1)}), Belum Order=${fmtInt(metrics.outletGap)}, OA Aktif 3 bln=${fmtInt(metrics.outletAktif)}, Dormant=${fmtInt(metrics.outletDormant)}, Repeat (>=2x)=${fmtInt(metrics.outletRepeat)} (${fmtPct(metrics.repeatRatePct, 1)}), 1x Order=${fmtInt(metrics.outlet1x)}`
  );
  lines.push(
    `Stok Akhir: Okt=${fmtInt(metrics.totalStockOctPcs)} PCS (${fmtDec(metrics.totalStockOctKarton, 2)} Ktn) -> Nov=${fmtInt(metrics.totalStockNovPcs)} PCS (${fmtDec(metrics.totalStockNovKarton, 2)} Ktn), Perubahan=${metrics.stockDeltaPct !== null ? `${fmtDec(metrics.stockDeltaPct, 1)}%` : 'N/A'}`
  );

  lines.push('\nSTATUS & STOK PER PDU:');
  for (const p of PDU_PROFILES) {
    const d = datasets[p.id];
    const latestM = d.stock.length > 0 ? Math.max(...d.stock.map((s) => s.bulanNo)) : 11;
    const prevM = latestM - 1;
    const novItems = d.stock.filter((s) => s.bulanNo === latestM);
    const octItems = d.stock.filter((s) => s.bulanNo === prevM);
    const novPcs = novItems.reduce((a, b) => a + b.qtyPcs, 0);
    const novKtn = novItems.reduce((a, b) => a + b.karton, 0);
    const octPcs = octItems.reduce((a, b) => a + b.qtyPcs, 0);
    const delta = octPcs > 0 ? (((novPcs - octPcs) / octPcs) * 100).toFixed(1) : 'N/A';
    const skuText = novItems
      .map((s) => `${PRODUCT_MAP[s.kodeProduk]?.shortCode || s.kodeProduk}=${fmtInt(s.qtyPcs)}pcs/${fmtDec(s.karton, 2)}ktn (${s.qtyAsli} ${s.satuanAsli})`)
      .join(', ');
    const fileInfo =
      d.source === 'uploaded' && d.fileName
        ? `, File=${d.fileName}${d.uploadedAt ? ` (${d.uploadedAt.slice(0, 16).replace('T', ' ')})` : ''}`
        : '';
    lines.push(
      `- ${p.nama} [${p.regionLabel}]: Sumber=${d.source}${fileInfo}, Sales=${d.hasSalesData ? 'LENGKAP' : 'BELUM DIUPLOAD'}, StokOkt=${fmtInt(octPcs)}pcs -> StokNov=${fmtInt(novPcs)}pcs/${fmtDec(novKtn, 2)}ktn (delta ${delta}%). DetailNov: ${skuText || '-'}`
    );
  }

  if (metrics.monthly.length > 0) {
    lines.push('\nTREN BULANAN:');
    for (const m of metrics.monthly) {
      lines.push(
        `- ${m.bulan}: Realisasi ${fmtInt(m.realisasiPcs)} PCS (${fmtDec(m.realisasiKarton, 2)} Ktn), Selling-In ${fmtInt(m.sellingInPcs)} PCS (${fmtDec(m.sellingInKarton, 2)} Ktn), Outlet Order ${m.outletOrder}, New Outlet ${m.newOutlet}`
      );
    }
  }

  if (metrics.cities.length > 0) {
    const topCities = [...metrics.cities].sort((a, b) => b.totalPcs - a.totalPcs).slice(0, 8);
    const lowCities = metrics.cities
      .filter((c) => c.coveragePct !== null && c.coveragePct < 30)
      .sort((a, b) => (a.coveragePct ?? 100) - (b.coveragePct ?? 100))
      .slice(0, 8);
    const anomalies = metrics.cities.filter((c) => (c.coveragePct ?? 0) > 100);
    lines.push('\nTOP KOTA VOLUME:');
    topCities.forEach((c) => {
      lines.push(
        `- ${c.kota} (${c.provinsi}): ${fmtInt(c.totalPcs)} PCS (${fmtDec(c.totalKarton, 2)} Ktn), Outlet ${c.totalOutlet}/${c.outletResmi} (${fmtPct(c.coveragePct, 1)}), Repeat ${fmtPct(c.repeatPct, 1)}, Avail KSD=${fmtPct(c.ksdPct, 0)} KHS=${fmtPct(c.khsPct, 0)} NTS=${fmtPct(c.ntsPct, 0)}`
      );
    });
    if (lowCities.length > 0) {
      lines.push('\nKOTA CAKUPAN RENDAH (<30%):');
      lowCities.forEach((c) => {
        lines.push(
          `- ${c.kota}: ${c.totalOutlet}/${c.outletResmi} (${fmtPct(c.coveragePct, 1)}), KSD=${fmtPct(c.ksdPct, 0)} KHS=${fmtPct(c.khsPct, 0)} NTS=${fmtPct(c.ntsPct, 0)}`
        );
      });
    }
    if (anomalies.length > 0) {
      lines.push(
        `\nANOMALI CAKUPAN >100%: ${anomalies.map((c) => `${c.kota} ${c.totalOutlet}/${c.outletResmi} (${fmtPct(c.coveragePct, 1)})`).join(', ')}`
      );
    }
  }

  if (metrics.dormantTop.length > 0) {
    lines.push('\nOUTLET DORMANT PRIORITAS TINGGI:');
    metrics.dormantTop.slice(0, 8).forEach((d) => {
      lines.push(
        `- ${d.namaOutlet} (${d.kota}, ${d.tipe}, Sales: ${d.sales}, terakhir ${d.bulanTerakhir}): ${fmtInt(d.totalPcs)} PCS / ${fmtDec(d.totalKarton, 2)} Ktn`
      );
    });
  }

  if (metrics.repeatTop.length > 0) {
    lines.push('\nTOP OUTLET LOYAL:');
    metrics.repeatTop.slice(0, 6).forEach((r) => {
      lines.push(
        `- ${r.namaOutlet} (${r.kota}, Sales: ${r.sales}): ${r.jmlOrder}x order, ${fmtInt(r.totalPcs)} PCS (${fmtDec(r.totalKarton, 2)} Ktn)`
      );
    });
  }

  if (metrics.salesmen.length > 0) {
    lines.push('\nPERINGKAT SALESMAN:');
    metrics.salesmen.slice(0, 8).forEach((s) => {
      lines.push(
        `- ${s.sales}: ${fmtInt(s.totalPcs)} PCS (${fmtDec(s.totalKarton, 2)} Ktn), ${s.outletCount} outlet (${s.dormantCount} dormant)`
      );
    });
  }

  if (metrics.channelSplit.length > 0) {
    lines.push(
      `\nKOMPOSISI KANAL: ${metrics.channelSplit.map((c) => `${c.label}: ${fmtInt(c.pcs)} PCS (${c.outlet} outlet)`).join(', ')}`
    );
  }

  // Predictive Stock Intelligence (DOI, ROP, PO, Rebalancing)
  const pred = buildPredictiveStockReport(datasets, metrics.allMonthly, selectedPdu);
  lines.push('\nANALISIS PREDIKTIF STOK (ROP 28 hr, Target Cover 60 hr):');
  for (const f of pred.pduForecasts) {
    lines.push(
      `- ${f.shortName} [${f.riskLevel}]: Stok=${fmtDec(f.novKarton, 1)} Ktn, DOI=${f.doiDays !== null ? Math.round(f.doiDays) + ' hr' : 'N/A'} (${f.velocityBasis}), ROP=${fmtDec(f.ropKarton, 1)} Ktn, Saran PO=${f.recommendedPoKarton} Ktn, Proj30/60/90=${f.proj30Karton}/${f.proj60Karton}/${f.proj90Karton} Ktn`
    );
  }
  if (pred.rebalanceOpportunities.length > 0) {
    lines.push('PELUANG REALOKASI ANTAR PDU:');
    for (const r of pred.rebalanceOpportunities) {
      lines.push(
        `- ${r.displayName}: pindah ±${r.transferKarton} Ktn dari ${r.donorPdu} (${r.donorKarton} Ktn) ke ${r.receiverPdu} (${r.receiverKarton} Ktn, ${r.reason})`
      );
    }
  }

  const prio = computeRegionalPriorityReport(datasets);
  const needDistNames = prio.needsDistributorProvinces.map((p) => p.shortName);
  const assignedEmptyNames = prio.assignedEmptyProvinces.map(
    (p) => `${p.shortName} (${p.assignedPdus.map((o) => o.shortName).join('/')}${p.status === 'assigned-no-data' ? ', belum upload' : ', 0 tx'})`
  );
  const topGapCities = prio.cities
    .filter((c) => c.priorityTier === 'Kritis' || c.priorityTier === 'Tinggi')
    .slice(0, 8);
  lines.push(
    `\nRINGKASAN PRIORITAS WILAYAH & PROVINSI KOSONG (GABUNGAN 5 PDU, ${prio.coveredProvinceCount}/${prio.totalProvinces} PROVINSI AKTIF):`
  );
  lines.push(
    `- Provinsi KOSONG belum punya distributor resmi (${needDistNames.length}): ${needDistNames.join(', ') || 'tidak ada'}`
  );
  lines.push(
    `- Provinsi SUDAH punya PDU tapi 0 transaksi / belum upload (${assignedEmptyNames.length}): ${assignedEmptyNames.join(', ') || 'tidak ada'}`
  );
  if (topGapCities.length > 0) {
    lines.push(
      `- Kota Prioritas Gap Terbesar (5 PDU): ${topGapCities.map((c) => `${c.kota} [${c.pduShortName}] ${c.totalOutlet}/${c.outletResmi} (${fmtPct(c.coveragePct, 1)}, gap ${c.outletGap})`).join('; ')}`
    );
  }

  lines.push(
    `\nMASTER 9 SKU HERBACORE: ${PRODUCT_MASTER.map((p) => `${p.kode} ${p.displayName} (1 Ktn=${p.isiKarton} PCS)`).join('; ')}`
  );

  return lines.join('\n');
}
