import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  LabelList,
} from 'recharts';
import {
  Megaphone,
  Target,
  Copy,
  Check,
  AlertTriangle,
  CheckCircle2,
  Info,
  Package,
  Upload,
  Wallet,
  Sparkles,
} from 'lucide-react';
import { DisplayUnit, PduDataset, PduId } from '../types/data';
import { CombinedViewMetrics } from '../lib/analytics';
import {
  AdsQuadrant,
  CampaignBlueprint,
  PRODUCT_CATEGORY_OPTIONS,
  ProductCategoryId,
  computeMetaAdsStrategy,
  getProductCategory,
} from '../lib/metaAdsStrategy';
import { fmtDec, fmtInt, fmtPct, fmtRupiahCompact, unitSuffix } from '../lib/format';
import { AnimatedNumber, Donut3DChart } from './Chart3DVisuals';
import MetaAdsRoiCalculator from './MetaAdsRoiCalculator';

interface MetaAdsViewProps {
  metrics: CombinedViewMetrics;
  datasets: Record<PduId, PduDataset>;
  unit: DisplayUnit;
  onOpenUpload: (pduId?: PduId) => void;
  presentationMode?: boolean;
}

type MetaAdsTab = 'prioritas' | 'simulasi' | 'panduan';

const QUADRANT_META: Record<
  AdsQuadrant,
  { label: string; color: string; bgSoft: string; border: string; text: string }
> = {
  ekspansi: {
    label: 'Area Kosong',
    color: '#DC2626',
    bgSoft: 'bg-[#FEF2F2]',
    border: 'border-[#FECACA]',
    text: 'text-[#B91C1C]',
  },
  repeat: {
    label: 'Ajak Beli Lagi',
    color: '#D97706',
    bgSoft: 'bg-[#FFFBEB]',
    border: 'border-[#FDE68A]',
    text: 'text-[#B45309]',
  },
  'cross-sell': {
    label: 'Tawarkan Produk Lain',
    color: '#0F766E',
    bgSoft: 'bg-accent-soft',
    border: 'border-accent-border',
    text: 'text-accent-text',
  },
};

export default function MetaAdsView({
  metrics,
  datasets,
  unit,
  onOpenUpload,
  presentationMode = false,
}: MetaAdsViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<MetaAdsTab>('prioritas');
  const [useAutoBudget, setUseAutoBudget] = useState<boolean>(true);
  const [manualBudgetJt, setManualBudgetJt] = useState<number>(10);
  const [categoryFilter, setCategoryFilter] = useState<ProductCategoryId>('all');
  const [skuFilter, setSkuFilter] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const suffix = unitSuffix(unit);
  const isKarton = unit === 'karton';

  const availableSkus = useMemo(
    () =>
      metrics.productMix.filter((p) =>
        categoryFilter === 'all' ? true : getProductCategory(p.kode) === categoryFilter
      ),
    [metrics.productMix, categoryFilter]
  );

  const strategy = useMemo(
    () =>
      computeMetaAdsStrategy(metrics, datasets, unit, {
        category: categoryFilter,
        skuKode: skuFilter,
      }),
    [metrics, datasets, unit, categoryFilter, skuFilter]
  );

  const activeBudgetJt = useAutoBudget
    ? strategy.budgetRecommendation.recommendedMonthlyJt
    : manualBudgetJt;
  const totalBudgetRp = activeBudgetJt * 1_000_000;
  const totalDailyRp = Math.round(totalBudgetRp / 30);

  const handleCopyTargetingPlan = async () => {
    const lines = [
      `RENCANA ANGGARAN & PENARGETAN META ADS OTOMATIS — PT HERBACORE`,
      `Total Anggaran: ${fmtRupiahCompact(totalBudgetRp)}/bulan (~${fmtRupiahCompact(totalDailyRp)}/hari)`,
      `Dasar Perhitungan: ${strategy.budgetRecommendation.breakdownReason}`,
      ``,
      `ALOKASI PER KOTA PRIORITAS:`,
      ...strategy.cityAllocations.map((c, idx) => {
        const monthlyRp = Math.round((totalBudgetRp * c.sharePct) / 100);
        const dailyRp = Math.round(monthlyRp / 30);
        return [
          `${idx + 1}. ${c.kota} (${c.pduShortName}) — ${c.quadrantLabel} [${c.sharePct}%]`,
          `   Budget: ${fmtRupiahCompact(monthlyRp)}/bln (${fmtRupiahCompact(dailyRp)}/hari)`,
          `   Produk Fokus: ${c.targetSku}`,
          `   Targeting: ${c.geoRadius} | Usia ${c.ageRange}`,
          `   Minat: ${c.audienceInterests}`,
        ].join('\n');
      }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedId('targeting-plan');
      window.setTimeout(() => setCopiedId((prev) => (prev === 'targeting-plan' ? null : prev)), 2200);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  const budgetDonutSlices = useMemo(
    () =>
      strategy.blueprints.map((bp) => ({
        name: bp.id === 'ekspansi' ? 'Area Kosong' : bp.id === 'repeat' ? 'Beli Lagi' : 'Produk Lain',
        value: Math.round((totalBudgetRp * bp.budgetSharePct) / 100),
        color: bp.color,
        subLabel: `${bp.budgetSharePct}% · ${fmtRupiahCompact((totalBudgetRp * bp.budgetSharePct) / 100)}`,
        insight: `${bp.objective} untuk ${bp.targetCityCount} kota (${bp.focusProducts.join(', ')}).`,
      })),
    [strategy.blueprints, totalBudgetRp]
  );

  const cityChartData = useMemo(
    () =>
      strategy.topOpportunityCities.map((c) => ({
        name: c.kota.length > 14 ? `${c.kota.slice(0, 13)}…` : c.kota,
        fullKota: c.kota,
        pdu: c.pduShortName,
        gap: c.outletGap,
        resmi: c.outletResmi,
        aktif: c.totalOutlet,
        coveragePct: c.coveragePct,
        sku: c.recommendedSku,
        quadrant: c.quadrant,
        quadrantLabel: c.quadrantLabel,
        score: c.priorityScore,
        color: QUADRANT_META[c.quadrant].color,
      })),
    [strategy.topOpportunityCities]
  );

  const handleCopyBrief = async (bp: CampaignBlueprint) => {
    const allocatedRp = Math.round((totalBudgetRp * bp.budgetSharePct) / 100);
    const brief = [
      `RENCANA KAMPANYE META ADS — PT HERBACORE`,
      `Strategi: ${bp.title} (${bp.badge})`,
      `Tujuan Iklan: ${bp.objective}`,
      `Perkiraan Anggaran: ${fmtRupiahCompact(allocatedRp)} / bulan (${bp.budgetSharePct}%)`,
      `Kota Sasaran Utama: ${bp.targetCities.length > 0 ? bp.targetCities.join(', ') : 'Seluruh area aktif'}`,
      `Produk Fokus: ${bp.focusProducts.join(', ')}`,
      `Target Penonton: ${bp.audience}`,
      `Tempat Tayang: ${bp.placements}`,
      `Ide Konten: ${bp.contentAngle}`,
      `Kalimat Pembuka: ${bp.copyHook}`,
      `Tombol Ajakan: ${bp.cta}`,
      `Target Dipantau: ${bp.kpiFocus}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(brief);
      setCopiedId(bp.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === bp.id ? null : prev)), 2200);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="report-reveal flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Kesimpulan & Strategi Meta Ads
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Saran area kosong, prioritas produk, dan rencana iklan berdasarkan gabungan 5 distributor
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
          <Sparkles className="w-3.5 h-3.5 text-accent-text" />
          Dihitung otomatis dari data laporan aktif ({metrics.periodLabel})
        </span>
      </div>

      {/* Product Category & Specific SKU Focus Filter Bar */}
      <div
        className="report-reveal flex flex-wrap items-center justify-between gap-3 bg-surface rounded-2xl border border-hairline px-3.5 py-2.5"
        style={{ ['--reveal-delay' as string]: '25ms' }}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-ink-muted inline-flex items-center gap-1.5 mr-1">
            <Package className="w-3.5 h-3.5 text-accent-text" />
            Kategori Produk:
          </span>
          {PRODUCT_CATEGORY_OPTIONS.map((opt) => {
            const active = categoryFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setCategoryFilter(opt.id);
                  setSkuFilter('all');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-accent text-on-accent shadow-xs'
                    : 'bg-surface-soft text-ink-soft hover:text-ink hover:bg-surface-muted'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Pilih produk tertentu"
            value={skuFilter}
            onChange={(e) => setSkuFilter(e.target.value)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent/30 ${
              skuFilter !== 'all'
                ? 'bg-accent-soft border-accent-border text-accent-text'
                : 'bg-surface border-hairline text-ink hover:border-accent-text'
            }`}
          >
            <option value="all">
              {categoryFilter === 'all' ? 'Semua Produk' : 'Semua Produk di Kategori'}
            </option>
            {availableSkus.map((sku) => (
              <option key={sku.kode} value={sku.kode}>
                {sku.displayName}
              </option>
            ))}
          </select>

          {(categoryFilter !== 'all' || skuFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('all');
                setSkuFilter('all');
              }}
              className="text-xs font-semibold text-accent-text hover:underline cursor-pointer whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Executive Strategic Conclusion Hero Banner */}
      <section
        className="report-reveal report-hero-shimmer report-card-3d-subtle rounded-2xl bg-hero text-white p-6 sm:p-7 space-y-5"
        style={{ ['--reveal-delay' as string]: '45ms' }}
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <Megaphone className="w-4 h-4 shrink-0" />
              Kesimpulan Otomatis 5 Distributor
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white leading-snug">
              {strategy.conclusionHeadline}
            </h2>
            <p className="text-sm text-white/80 leading-relaxed">
              {strategy.conclusionSummary}
            </p>
          </div>
          <div className="shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white/90">
            <Target className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>
              Kesiapan data: <strong className="font-num text-white">{strategy.pdusReadyCount}/5 PDU</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-white/15">
          <div className="rounded-xl bg-white/8 border border-white/10 px-4 py-3">
            <p className="text-[11px] text-white/70">Toko Belum Beli</p>
            <p className="font-num text-2xl font-bold text-white mt-0.5">
              <AnimatedNumber value={strategy.totalGapOutlet} />
            </p>
          </div>
          <div className="rounded-xl bg-white/8 border border-white/10 px-4 py-3">
            <p className="text-[11px] text-white/70">Kota Area Kosong (&lt;30%)</p>
            <p className="font-num text-2xl font-bold text-amber-300 mt-0.5">
              <AnimatedNumber value={strategy.ekspansiCities.length} />
            </p>
          </div>
          <div className="rounded-xl bg-white/8 border border-white/10 px-4 py-3">
            <p className="text-[11px] text-white/70">Produk Siap Diiklankan</p>
            <p className="font-num text-2xl font-bold text-emerald-300 mt-0.5">
              <AnimatedNumber value={strategy.readySkus.length} />
            </p>
          </div>
          <div className="rounded-xl bg-white/8 border border-white/10 px-4 py-3">
            <p className="text-[11px] text-white/70">Toko Lama Tak Order</p>
            <p className="font-num text-2xl font-bold text-white mt-0.5">
              <AnimatedNumber value={strategy.totalDormantOutlet} />
            </p>
          </div>
        </div>
      </section>

      {/* 3-Tab Sub Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-surface border border-hairline rounded-2xl w-fit max-w-full">
        {(
          [
            { id: 'prioritas', label: 'Kota & Produk Prioritas' },
            { id: 'simulasi', label: 'Simulasi Anggaran & Untung' },
            { id: 'panduan', label: 'Panduan Iklan Siap Salin' },
          ] as { id: MetaAdsTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSubTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeSubTab === tab.id
                ? 'bg-hero text-white shadow-xs'
                : 'text-ink-soft hover:text-ink hover:bg-canvas'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Simulation Notice Banner when on Simulasi tab */}
      {activeSubTab === 'simulasi' && (
        <div className="rounded-xl bg-[#FFFBEB] dark:bg-amber-950/35 border border-[#FCD34D] dark:border-amber-500/45 px-4 py-3 flex items-start gap-2.5 text-xs text-[#92400E] dark:text-amber-200">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
          <p className="leading-relaxed">
            <strong>Simulasi Perkiraan — bukan data penjualan asli.</strong> Angka anggaran, pembagian biaya, dan proyeksi hasil di bawah digunakan untuk membantu perencanaan iklan sebelum dijalankan.
          </p>
        </div>
      )}

      {/* TAB 1: Kota & Produk Prioritas */}
      {activeSubTab === 'prioritas' && (
      <div className="space-y-6">
        {/* Top 10 Opportunity Cities Bar Chart */}
        <div
          className="report-reveal report-card-3d bg-surface rounded-2xl border border-hairline p-5 sm:p-6 flex flex-col justify-between"
          style={{ ['--reveal-delay' as string]: '90ms' }}
        >
          <div className="mb-4">
            <h2 className="font-display text-lg font-bold text-ink">
              10 Kota Prioritas Iklan (Toko Belum Beli Terbanyak)
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Jumlah toko resmi yang belum pernah membeli · warna menunjukkan jenis iklan
            </p>
          </div>

          {cityChartData.length === 0 ? (
            <div className="h-[290px] flex flex-col items-center justify-center rounded-xl border border-dashed border-hairline bg-surface-soft text-center px-4">
              <p className="text-sm font-semibold text-ink">
                Belum ada data kota &amp; toko resmi
              </p>
              <p className="text-xs text-ink-muted mt-1">
                Upload Daftar Toko Resmi &amp; laporan penjualan distributor agar prioritas iklan muncul.
              </p>
              <button
                type="button"
                onClick={() => onOpenUpload()}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-on-accent text-xs font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Excel
              </button>
            </div>
          ) : (
            <div data-chart-stage="true" className="h-[310px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={cityChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 34, left: 8, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" horizontal={false} />
                  <XAxis
                    type="number"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#64756D' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={108}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11.5, fill: '#14261E', fontWeight: 600 }}
                  />
                  <Tooltip
                    cursor={{ fill: '#F1F5F3', opacity: 0.65 }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const d = payload[0]?.payload as (typeof cityChartData)[number] | undefined;
                      if (!d) return null;
                      return (
                        <div className="rounded-xl bg-[#14261E] text-white border border-white/15 shadow-xl px-3.5 py-2.5 text-xs space-y-1 min-w-[210px]">
                          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
                            <span className="font-display font-bold text-white">{d.fullKota}</span>
                            <span className="text-[10px] text-white/65">{d.pdu}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-white/75">Strategi</span>
                            <span className="font-semibold text-amber-300">{d.quadrantLabel}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-white/75">Toko Resmi / Beli</span>
                            <span className="font-num font-semibold text-white">
                              {fmtInt(d.resmi)} / {fmtInt(d.aktif)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-white/75">Belum Beli</span>
                            <span className="font-num font-bold text-rose-300">
                              {fmtInt(d.gap)} toko
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-white/75">Jangkauan</span>
                            <span className="font-num font-semibold text-emerald-300">
                              {fmtPct(d.coveragePct, 1)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4 pt-1 border-t border-white/10">
                            <span className="text-white/75">Produk Fokus</span>
                            <span className="font-semibold text-[#5EEAD4]">{d.sku}</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="gap" radius={[0, 6, 6, 0]} barSize={19} animationDuration={680}>
                    {cityChartData.map((entry) => (
                      <Cell key={`${entry.pdu}-${entry.fullKota}`} fill={entry.color} />
                    ))}
                    <LabelList
                      dataKey="gap"
                      position="right"
                      formatter={(v: unknown) => `${fmtInt(Number(v))}`}
                      style={{ fontSize: '10.5px', fontWeight: 700, fill: '#14261E' }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 mt-4 pt-3 border-t border-divider text-xs text-ink-soft">
            {(['ekspansi', 'repeat', 'cross-sell'] as AdsQuadrant[]).map((q) => (
              <span key={q} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: QUADRANT_META[q].color }}
                />
                {QUADRANT_META[q].label}
              </span>
            ))}
          </div>
        </div>

        {/* SKU Stock Readiness for Meta Ads */}
        <section className="report-reveal space-y-3" style={{ ['--reveal-delay' as string]: '140ms' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-ink inline-flex items-center gap-2">
                <Package className="w-4 h-4 text-accent-text" />
                Kesiapan Stok Produk untuk Iklan ({suffix})
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Membandingkan sisa stok gudang 5 distributor dengan rata-rata penjualan agar biaya iklan tidak habis di barang yang hampir kosong
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {strategy.productReadiness.map((sku) => {
              const toneClasses =
                sku.status === 'siap-gas'
                  ? 'bg-accent-soft border-accent-border text-accent-text'
                  : sku.status === 'dorong-stok'
                  ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]'
                  : sku.status === 'tahan-stok'
                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                  : 'bg-surface-soft border-hairline text-ink-muted';

              return (
                <div
                  key={sku.kode}
                  className="report-card-3d bg-surface rounded-xl border border-hairline p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: sku.color }}
                      />
                      <h3 className="font-display text-sm font-bold text-ink truncate">
                        {sku.displayName}
                      </h3>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${toneClasses}`}
                    >
                      {sku.statusLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="text-[11px] text-ink-muted">Stok Gudang</p>
                      <p className="font-num text-base font-bold text-ink">
                        {fmtDec(sku.stockVal, isKarton ? 1 : 0)}{' '}
                        <span className="text-[10px] font-normal text-ink-muted">{suffix}</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-ink-muted">Realisasi ({fmtPct(sku.sharePct, 0)})</p>
                      <p className="font-num text-base font-bold text-accent-text">
                        {fmtDec(sku.realisasiVal, isKarton ? 1 : 0)}{' '}
                        <span className="text-[10px] font-normal text-ink-muted">{suffix}</span>
                      </p>
                    </div>
                  </div>

                  <p className="text-[11px] text-ink-muted leading-snug pt-2 border-t border-divider">
                    {sku.actionNote}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </div>
      )}

      {/* TAB 2: Simulasi Anggaran & Untung */}
      {activeSubTab === 'simulasi' && (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Budget Allocation Simulator + Donut 3D */}
        <div
          className="report-reveal report-card-3d lg:col-span-5 bg-surface rounded-2xl border border-hairline p-5 sm:p-6 flex flex-col justify-between gap-4"
          style={{ ['--reveal-delay' as string]: '100ms' }}
        >
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-ink inline-flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-accent-text" />
                  Rekomendasi Anggaran Otomatis
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  {useAutoBudget
                    ? 'Dihitung otomatis dari area kosong & kesiapan stok 5 distributor'
                    : `Atur sendiri · Saran sistem: ${fmtRupiahCompact(strategy.budgetRecommendation.recommendedTotalRp)}/bln`}
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="block font-num text-base font-bold text-accent-text">
                  {fmtRupiahCompact(totalBudgetRp)}/bln
                </span>
                <span className="block font-num text-[11px] text-ink-muted">
                  ~{fmtRupiahCompact(totalDailyRp)}/hari
                </span>
              </div>
            </div>

            {/* Auto / Reset action + breakdown */}
            <div className="mt-3 rounded-xl bg-surface-soft border border-hairline px-3 py-2 flex items-start justify-between gap-2 text-[11px]">
              <p className="text-ink-soft leading-snug">
                {strategy.budgetRecommendation.breakdownReason}
              </p>
              {!useAutoBudget && (
                <button
                  type="button"
                  onClick={() => setUseAutoBudget(true)}
                  className="shrink-0 font-semibold text-accent-text hover:underline cursor-pointer whitespace-nowrap"
                >
                  Pakai Otomatis
                </button>
              )}
            </div>

            {/* Range Slider */}
            <div className="mt-3.5">
              <input
                type="range"
                min={3}
                max={50}
                step={1}
                value={activeBudgetJt}
                onChange={(e) => {
                  setUseAutoBudget(false);
                  setManualBudgetJt(Number(e.target.value));
                }}
                aria-label="Sesuaikan anggaran Meta Ads bulanan dalam juta rupiah"
                className="w-full accent-[#0F766E] cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-num text-ink-muted mt-1">
                <span>Rp 3 jt</span>
                <span>Rp 15 jt</span>
                <span>Rp 30 jt</span>
                <span>Rp 50 jt</span>
              </div>
            </div>
          </div>

          <div data-chart-stage="true" className="my-1">
            <Donut3DChart
              data={budgetDonutSlices}
              centerValue={fmtRupiahCompact(totalBudgetRp)}
              centerLabel="Budget / Bln"
              height={190}
              depth={18}
              unitLabel="Rp"
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-divider">
            {strategy.blueprints.map((bp) => {
              const rp = Math.round((totalBudgetRp * bp.budgetSharePct) / 100);
              const daily = Math.round(rp / 30);
              return (
                <div key={bp.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 text-ink-soft font-medium truncate">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: bp.color }}
                    />
                    {bp.title.replace(/^\d+\.\s*/, '')}
                  </span>
                  <span className="font-num font-bold text-ink shrink-0 text-right">
                    {fmtRupiahCompact(rp)}{' '}
                    <span className="text-ink-muted font-medium">
                      ({bp.budgetSharePct}% · {fmtRupiahCompact(daily)}/hr)
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7">
          {/* Interactive ROI & Sales Conversion Projection Calculator */}
          <MetaAdsRoiCalculator
            totalBudgetRp={totalBudgetRp}
            blueprints={strategy.blueprints}
            sellingInAvgPerKarton={
              metrics.totalSellingInKarton > 0 && metrics.totalSellingInNetto > 0
                ? metrics.totalSellingInNetto / metrics.totalSellingInKarton
                : null
            }
          />
        </div>
        </div>

        {/* Automated Per-City Budget & Targeting Plan */}
        {strategy.cityAllocations.length > 0 && (
          <section
            className="report-reveal bg-surface rounded-2xl border border-hairline p-5 sm:p-6 space-y-4"
            style={{ ['--reveal-delay' as string]: '145ms' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-ink">
                  Pembagian Anggaran &amp; Sasaran Iklan per Kota ({strategy.cityAllocations.length} Kota Utama)
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Saran anggaran harian, jarak jangkauan kota, usia, minat, dan produk berstok aman siap dipakai di Meta Ads
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyTargetingPlan}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  copiedId === 'targeting-plan'
                    ? 'bg-accent text-on-accent'
                    : 'bg-hero text-white hover:bg-accent'
                }`}
              >
                {copiedId === 'targeting-plan' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedId === 'targeting-plan' ? 'Rencana Tersalin' : 'Salin Rencana Sasaran'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {strategy.cityAllocations.map((alloc) => {
                const monthlyRp = Math.round((totalBudgetRp * alloc.sharePct) / 100);
                const dailyRp = Math.round(monthlyRp / 30);
                const qMeta = QUADRANT_META[alloc.quadrant];
                return (
                  <div
                    key={alloc.key}
                    className="report-card-3d rounded-xl bg-surface-soft border border-hairline p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-display text-sm font-bold text-ink truncate">
                            {alloc.kota}
                          </h3>
                          <p className="text-[11px] text-ink-muted inline-flex items-center gap-1.5 mt-0.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: alloc.pduColor }}
                            />
                            {alloc.pduShortName} · {fmtInt(alloc.outletGap)} toko belum beli
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${qMeta.bgSoft} ${qMeta.border} ${qMeta.text}`}
                        >
                          {alloc.sharePct}% Anggaran
                        </span>
                      </div>

                      <div className="rounded-lg bg-surface border border-hairline px-3 py-2 flex items-baseline justify-between gap-2">
                        <span className="font-num text-sm font-bold text-accent-text">
                          {fmtRupiahCompact(monthlyRp)}/bln
                        </span>
                        <span className="font-num text-[11px] font-semibold text-ink-soft">
                          {fmtRupiahCompact(dailyRp)}/hari
                        </span>
                      </div>

                      <div className="space-y-1.5 text-[11.5px]">
                        <p className="text-ink">
                          <span className="text-ink-muted">Produk:</span>{' '}
                          <strong className="font-semibold">{alloc.targetSku}</strong>
                        </p>
                        <p className="text-ink">
                          <span className="text-ink-muted">Area &amp; Usia:</span>{' '}
                          <span className="font-medium">{alloc.geoRadius} · {alloc.ageRange}</span>
                        </p>
                        <p className="text-ink-soft leading-snug">
                          <span className="text-ink-muted">Minat:</span> {alloc.audienceInterests}
                        </p>
                      </div>
                    </div>

                    <p className="pt-2 border-t border-divider text-[10.5px] text-ink-muted leading-snug">
                      {alloc.rationale}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
      )}

      {/* TAB 3: Panduan Iklan Siap Salin */}
      {activeSubTab === 'panduan' && (
      <div className="space-y-6">
      <section className="space-y-3">
        <div className="report-reveal" style={{ ['--reveal-delay' as string]: '160ms' }}>
          <h2 className="font-display text-lg font-bold text-ink">
            Rancangan 3 Kampanye Meta Ads Siap Dipakai
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Klik &ldquo;Salin Panduan&rdquo; untuk langsung mengirim arahan iklan ke tim kreatif atau pengelola iklan
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {strategy.blueprints.map((bp, idx) => {
            const allocatedRp = Math.round((totalBudgetRp * bp.budgetSharePct) / 100);
            const isCopied = copiedId === bp.id;
            return (
              <div
                key={bp.id}
                style={{ ['--reveal-delay' as string]: `${180 + idx * 60}ms` }}
                className="report-reveal report-card-3d bg-surface rounded-2xl border border-hairline p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span
                        className="inline-block text-[10px] font-bold uppercase tracking-wider mb-1"
                        style={{ color: bp.color }}
                      >
                        {bp.badge}
                      </span>
                      <h3 className="font-display text-base font-bold text-ink">{bp.title}</h3>
                      <p className="text-xs text-ink-muted mt-0.5">Tujuan Iklan: {bp.objective}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-num text-sm font-bold text-ink">
                        {fmtRupiahCompact(allocatedRp)}
                      </p>
                      <p className="text-[11px] font-num text-ink-muted">{bp.budgetSharePct}%</p>
                    </div>
                  </div>

                  {/* Color Accent Bar */}
                  <div className="h-1.5 rounded-full bg-surface-muted overflow-hidden">
                    <div
                      className="report-bar-grow h-full rounded-full"
                      style={{ width: `${bp.budgetSharePct}%`, backgroundColor: bp.color }}
                    />
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <div>
                      <p className="text-[11px] font-semibold text-ink-muted">Kota Sasaran Utama</p>
                      <p className="text-ink font-medium mt-0.5">
                        {bp.targetCities.length > 0
                          ? bp.targetCities.join(', ')
                          : 'Seluruh kota aktif saat ini'}
                        {bp.targetCityCount > bp.targetCities.length && (
                          <span className="text-ink-muted">
                            {' '}
                            (+{bp.targetCityCount - bp.targetCities.length} kota lain)
                          </span>
                        )}
                      </p>
                    </div>

                    <div>
                      <p className="text-[11px] font-semibold text-ink-muted">Produk Fokus</p>
                      <p className="text-ink font-semibold mt-0.5">{bp.focusProducts.join(' · ')}</p>
                    </div>

                    <div>
                      <p className="text-[11px] font-semibold text-ink-muted">Audiens & Penempatan</p>
                      <p className="text-ink-soft mt-0.5">{bp.audience}</p>
                      <p className="text-[11px] text-ink-muted mt-0.5">{bp.placements}</p>
                    </div>

                    <div className="rounded-xl bg-surface-soft border border-hairline p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted mb-1">
                        Contoh Kalimat Pembuka
                      </p>
                      <p className="text-xs text-ink leading-relaxed italic">{bp.copyHook}</p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-ink-muted">
                      <span>Tombol Ajakan: <strong className="text-ink">{bp.cta}</strong></span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-divider flex items-center justify-between gap-3">
                  <p className="text-[11px] text-ink-muted leading-tight">Target: {bp.kpiFocus}</p>
                  <button
                    type="button"
                    onClick={() => handleCopyBrief(bp)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                      isCopied
                        ? 'bg-accent text-on-accent'
                        : 'bg-hero text-white hover:bg-accent'
                    }`}
                  >
                    {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {isCopied ? 'Tersalin' : 'Salin Panduan'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pre-launch Guardrail Checklist */}
      {strategy.guardrails.length > 0 && (
        <section
          className="report-reveal bg-surface rounded-2xl border border-hairline p-5 sm:p-6 space-y-3"
          style={{ ['--reveal-delay' as string]: '220ms' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-ink">
              Hal yang Perlu Dicek Sebelum Iklan Dijalankan
            </h2>
            {!presentationMode && (
              <button
                type="button"
                onClick={() => onOpenUpload()}
                className="text-xs font-semibold text-accent-text hover:underline cursor-pointer"
              >
                Lengkapi Data Excel →
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {strategy.guardrails.map((g, i) => {
              const Icon =
                g.level === 'warning'
                  ? AlertTriangle
                  : g.level === 'ready'
                  ? CheckCircle2
                  : Info;
              const style =
                g.level === 'warning'
                  ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                  : g.level === 'ready'
                  ? 'bg-accent-soft border-accent-border text-ink'
                  : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]';
              const iconColor =
                g.level === 'warning'
                  ? 'text-[#D97706]'
                  : g.level === 'ready'
                  ? 'text-accent-text'
                  : 'text-[#2563EB]';
              return (
                <div
                  key={`${g.level}-${i}`}
                  className={`rounded-xl border px-4 py-3 flex items-start gap-3 ${style}`}
                >
                  <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
                  <div className="text-xs space-y-0.5">
                    <p className="font-bold">{g.title}</p>
                    <p className="opacity-85 leading-relaxed">{g.detail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      </div>
      )}
    </div>
  );
}
