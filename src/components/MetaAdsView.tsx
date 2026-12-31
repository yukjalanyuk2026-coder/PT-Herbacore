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
  MapPin,
  Copy,
  Check,
  AlertTriangle,
  CheckCircle2,
  Info,
  Package,
  Search,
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
}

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
    label: 'Dorong Repeat',
    color: '#D97706',
    bgSoft: 'bg-[#FFFBEB]',
    border: 'border-[#FDE68A]',
    text: 'text-[#B45309]',
  },
  'cross-sell': {
    label: 'Cross-Sell',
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
}: MetaAdsViewProps) {
  const [useAutoBudget, setUseAutoBudget] = useState<boolean>(true);
  const [manualBudgetJt, setManualBudgetJt] = useState<number>(10);
  const [categoryFilter, setCategoryFilter] = useState<ProductCategoryId>('all');
  const [skuFilter, setSkuFilter] = useState<string>('all');
  const [quadrantFilter, setQuadrantFilter] = useState<'all' | AdsQuadrant>('all');
  const [citySearch, setCitySearch] = useState('');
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
        name: bp.id === 'ekspansi' ? 'Area Kosong' : bp.id === 'repeat' ? 'Repeat & Retarget' : 'Cross-Sell SKU',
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

  const filteredCities = useMemo(() => {
    const q = citySearch.trim().toLowerCase();
    return strategy.allCities.filter((c) => {
      if (quadrantFilter !== 'all' && c.quadrant !== quadrantFilter) return false;
      if (!q) return true;
      return (
        c.kota.toLowerCase().includes(q) ||
        c.pduShortName.toLowerCase().includes(q) ||
        c.pduName.toLowerCase().includes(q) ||
        c.recommendedSku.toLowerCase().includes(q) ||
        c.provinsi.toLowerCase().includes(q)
      );
    });
  }, [strategy.allCities, quadrantFilter, citySearch]);

  const handleCopyBrief = async (bp: CampaignBlueprint) => {
    const allocatedRp = Math.round((totalBudgetRp * bp.budgetSharePct) / 100);
    const brief = [
      `BRIEF KAMPANYE META ADS — PT HERBACORE`,
      `Strategi: ${bp.title} (${bp.badge})`,
      `Objective: ${bp.objective}`,
      `Estimasi Anggaran: ${fmtRupiahCompact(allocatedRp)} / bulan (${bp.budgetSharePct}%)`,
      `Target Kota Utama: ${bp.targetCities.length > 0 ? bp.targetCities.join(', ') : 'Seluruh area aktif'}`,
      `Produk Fokus: ${bp.focusProducts.join(', ')}`,
      `Target Audiens: ${bp.audience}`,
      `Placement: ${bp.placements}`,
      `Angle Konten: ${bp.contentAngle}`,
      `Contoh Hook Copy: ${bp.copyHook}`,
      `CTA: ${bp.cta}`,
      `KPI Pantauan: ${bp.kpiFocus}`,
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
            Rekomendasi area kosong, prioritas produk, dan rencana kampanye berdasarkan konsolidasi 5 PDU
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
            aria-label="Filter produk SKU spesifik"
            value={skuFilter}
            onChange={(e) => setSkuFilter(e.target.value)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent/30 ${
              skuFilter !== 'all'
                ? 'bg-accent-soft border-accent-border text-accent-text'
                : 'bg-surface border-hairline text-ink hover:border-accent-text'
            }`}
          >
            <option value="all">
              {categoryFilter === 'all' ? 'Semua SKU' : 'Semua SKU di Kategori'}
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
            <p className="text-[11px] text-white/70">Outlet Gap (Belum Order)</p>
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
            <p className="text-[11px] text-white/70">SKU Siap Gas / Dorong</p>
            <p className="font-num text-2xl font-bold text-emerald-300 mt-0.5">
              <AnimatedNumber value={strategy.readySkus.length} />
            </p>
          </div>
          <div className="rounded-xl bg-white/8 border border-white/10 px-4 py-3">
            <p className="text-[11px] text-white/70">Outlet Dormant (Retarget)</p>
            <p className="font-num text-2xl font-bold text-white mt-0.5">
              <AnimatedNumber value={strategy.totalDormantOutlet} />
            </p>
          </div>
        </div>
      </section>

      {/* Row 2: Priority City Chart + Interactive Budget Allocation Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Top 10 Opportunity Cities Bar Chart */}
        <div
          className="report-reveal report-card-3d lg:col-span-7 bg-surface rounded-2xl border border-hairline p-5 sm:p-6 flex flex-col justify-between"
          style={{ ['--reveal-delay' as string]: '90ms' }}
        >
          <div className="mb-4">
            <h2 className="font-display text-lg font-bold text-ink">
              Top 10 Kota Prioritas Iklan (Berdasarkan Gap Outlet)
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Jumlah outlet resmi yang belum pernah order · warna menunjukkan strategi kampanye
            </p>
          </div>

          {cityChartData.length === 0 ? (
            <div className="h-[290px] flex flex-col items-center justify-center rounded-xl border border-dashed border-hairline bg-surface-soft text-center px-4">
              <p className="text-sm font-semibold text-ink">
                Belum ada data kota & outlet resmi
              </p>
              <p className="text-xs text-ink-muted mt-1">
                Unggah Master Outlet Resmi & laporan transaksi PDU agar peta prioritas iklan terbentuk.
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
                            <span className="text-white/75">Outlet Resmi / Order</span>
                            <span className="font-num font-semibold text-white">
                              {fmtInt(d.resmi)} / {fmtInt(d.aktif)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-white/75">Belum Order (Gap)</span>
                            <span className="font-num font-bold text-rose-300">
                              {fmtInt(d.gap)} outlet
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-white/75">Cakupan</span>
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

        {/* Budget Allocation Simulator + Donut 3D */}
        <div
          className="report-reveal report-card-3d lg:col-span-5 bg-surface rounded-2xl border border-hairline p-5 sm:p-6 flex flex-col justify-between gap-4"
          style={{ ['--reveal-delay' as string]: '130ms' }}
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
                    ? 'Dihitung otomatis dari area kosong & kesiapan produk 5 PDU'
                    : `Mode manual · Rekomendasi sistem: ${fmtRupiahCompact(strategy.budgetRecommendation.recommendedTotalRp)}/bln`}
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
      </div>

      {/* Row 2B: Automated Per-City Budget & Targeting Plan */}
      {strategy.cityAllocations.length > 0 && (
        <section
          className="report-reveal bg-surface rounded-2xl border border-hairline p-5 sm:p-6 space-y-4"
          style={{ ['--reveal-delay' as string]: '145ms' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-ink">
                Alokasi Anggaran & Penargetan Otomatis per Kota (Top {strategy.cityAllocations.length})
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Rekomendasi budget harian, radius geo, rentang usia, minat, dan produk stok aman siap tempel ke Meta Ads Manager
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
              {copiedId === 'targeting-plan' ? 'Rencana Tersalin' : 'Salin Rencana Targeting'}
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
                          {alloc.pduShortName} · Gap {fmtInt(alloc.outletGap)} outlet
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${qMeta.bgSoft} ${qMeta.border} ${qMeta.text}`}
                      >
                        {alloc.sharePct}% Budget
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
                        <span className="text-ink-muted">Geo & Usia:</span>{' '}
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

      {/* Row 2C: Interactive ROI & Sales Conversion Projection Calculator */}
      <MetaAdsRoiCalculator
        totalBudgetRp={totalBudgetRp}
        blueprints={strategy.blueprints}
        sellingInAvgPerKarton={
          metrics.totalSellingInKarton > 0 && metrics.totalSellingInNetto > 0
            ? metrics.totalSellingInNetto / metrics.totalSellingInKarton
            : null
        }
      />

      {/* Row 3: 3 Actionable Meta Ads Campaign Blueprint Cards */}
      <section className="space-y-3">
        <div className="report-reveal" style={{ ['--reveal-delay' as string]: '160ms' }}>
          <h2 className="font-display text-lg font-bold text-ink">
            Rancangan 3 Kampanye Meta Ads Siap Eksekusi
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Klik &ldquo;Salin Brief&rdquo; untuk langsung mengirim panduan iklan ke tim kreatif / pengelola Meta Ads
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
                      <p className="text-xs text-ink-muted mt-0.5">Objective: {bp.objective}</p>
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
                        Contoh Hook Copy
                      </p>
                      <p className="text-xs text-ink leading-relaxed italic">{bp.copyHook}</p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-ink-muted">
                      <span>CTA: <strong className="text-ink">{bp.cta}</strong></span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-divider flex items-center justify-between gap-3">
                  <p className="text-[11px] text-ink-muted leading-tight">KPI: {bp.kpiFocus}</p>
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
                    {isCopied ? 'Tersalin' : 'Salin Brief'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Row 4: SKU Stock Readiness for Meta Ads */}
      <section className="report-reveal space-y-3" style={{ ['--reveal-delay' as string]: '220ms' }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-ink inline-flex items-center gap-2">
              <Package className="w-4 h-4 text-accent-text" />
              Kesiapan Produk untuk Didorong Iklan ({suffix})
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Membandingkan sisa stok gudang 5 PDU vs rata-rata laju jual agar anggaran ads tidak terbuang di stok tipis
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

      {/* Row 5: Filterable City Action Explorer (No Table!) */}
      <section className="report-reveal space-y-3" style={{ ['--reveal-delay' as string]: '260ms' }}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-ink inline-flex items-center gap-2">
              <MapPin className="w-4 h-4 text-accent-text" />
              Peta Kota Sasaran Iklan ({filteredCities.length} kota)
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Rincian strategi per kota berdasarkan cakupan outlet resmi, repeat order & produk yang masih lemah
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={citySearch}
                onChange={(e) => setCitySearch(e.target.value)}
                placeholder="Cari kota, PDU, produk…"
                className="pl-8 pr-3 py-1.5 rounded-xl bg-surface border border-hairline text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/30 w-48"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-surface border border-hairline rounded-xl">
              {([
                { id: 'all', label: 'Semua' },
                { id: 'ekspansi', label: 'Area Kosong' },
                { id: 'repeat', label: 'Repeat' },
                { id: 'cross-sell', label: 'Cross-Sell' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setQuadrantFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    quadrantFilter === opt.id
                      ? 'bg-hero text-white'
                      : 'text-ink-soft hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredCities.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-hairline bg-surface-soft py-10 px-4 text-center">
            <p className="text-sm font-semibold text-ink">Tidak ada kota yang cocok dengan filter ini</p>
            <p className="text-xs text-ink-muted mt-1">Ubah kata kunci pencarian atau pilih kategori strategi lain.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredCities.slice(0, 12).map((city) => {
              const qMeta = QUADRANT_META[city.quadrant];
              const covWidth = city.coveragePct !== null ? Math.max(2, Math.min(100, city.coveragePct)) : 0;
              return (
                <div
                  key={city.key}
                  className="report-card-3d bg-surface rounded-2xl border border-hairline p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-bold text-ink truncate">
                          {city.kota}
                        </h3>
                        <p className="text-[11px] text-ink-muted inline-flex items-center gap-1.5 mt-0.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: city.pduColor }}
                          />
                          {city.pduShortName} · Skor {city.priorityScore}/100
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${qMeta.bgSoft} ${qMeta.border} ${qMeta.text}`}
                      >
                        {qMeta.label}
                      </span>
                    </div>

                    {/* Coverage Bar */}
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="text-ink-muted">
                          Cakupan {fmtInt(city.totalOutlet)} / {fmtInt(city.outletResmi)} outlet
                        </span>
                        <span className="font-num font-bold text-ink">
                          {fmtPct(city.coveragePct, 0)}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-surface-muted overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${covWidth}%`, backgroundColor: qMeta.color }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                      <div className="rounded-lg bg-surface-soft px-2.5 py-1.5">
                        <p className="text-[10px] text-ink-muted">Belum Order (Gap)</p>
                        <p className="font-num font-bold text-ink">{fmtInt(city.outletGap)}</p>
                      </div>
                      <div className="rounded-lg bg-surface-soft px-2.5 py-1.5">
                        <p className="text-[10px] text-ink-muted">Order 1x / Repeat</p>
                        <p className="font-num font-bold text-ink">
                          {fmtInt(city.outlet1x)} / {fmtInt(city.outletRepeat)}
                        </p>
                      </div>
                    </div>

                    <div className="text-[11px] space-y-1">
                      <p className="text-ink">
                        <span className="font-semibold">Produk Fokus:</span> {city.recommendedSku}
                      </p>
                      <p className="text-ink-muted leading-snug">{city.recommendedReason}</p>
                    </div>
                  </div>

                  <p className="pt-2 border-t border-divider text-[10.5px] text-ink-muted">
                    {city.campaignObjective}
                  </p>
                </div>
              );
            })}
          </div>
        )}
        {filteredCities.length > 12 && (
          <p className="text-xs text-ink-muted text-center">
            Menampilkan 12 kota prioritas teratas dari {filteredCities.length} kota — gunakan pencarian untuk menemukan kota lain.
          </p>
        )}
      </section>

      {/* Row 6: Pre-launch Guardrail Checklist */}
      {strategy.guardrails.length > 0 && (
        <section
          className="report-reveal bg-surface rounded-2xl border border-hairline p-5 sm:p-6 space-y-3"
          style={{ ['--reveal-delay' as string]: '300ms' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-ink">
              Checklist Sebelum Menyalakan Iklan
            </h2>
            <button
              type="button"
              onClick={() => onOpenUpload()}
              className="text-xs font-semibold text-accent-text hover:underline cursor-pointer"
            >
              Lengkapi Data Excel →
            </button>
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
  );
}
