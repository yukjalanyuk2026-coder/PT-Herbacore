import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  Calculator,
  Copy,
  Check,
  TrendingUp,
  TrendingDown,
  RotateCcw,
  Users,
  ShoppingBag,
  Banknote,
  Percent,
} from 'lucide-react';
import { CampaignBlueprint } from '../lib/metaAdsStrategy';
import { fmtDec, fmtInt, fmtPct, fmtRupiah, fmtRupiahCompact } from '../lib/format';
import { AnimatedNumber } from './Chart3DVisuals';

interface MetaAdsRoiCalculatorProps {
  totalBudgetRp: number;
  blueprints: CampaignBlueprint[];
  sellingInAvgPerKarton?: number | null;
}

type ScenarioId = 'konservatif' | 'moderat' | 'optimis';

interface Assumptions {
  cplRp: number;
  closingRatePct: number;
  avgOrderValueRp: number;
  grossMarginPct: number;
}

const SCENARIO_PRESETS: Record<ScenarioId, { label: string; values: Assumptions }> = {
  konservatif: {
    label: 'Konservatif',
    values: { cplRp: 28000, closingRatePct: 12, avgOrderValueRp: 450000, grossMarginPct: 30 },
  },
  moderat: {
    label: 'Moderat',
    values: { cplRp: 18000, closingRatePct: 18, avgOrderValueRp: 600000, grossMarginPct: 35 },
  },
  optimis: {
    label: 'Optimis',
    values: { cplRp: 12000, closingRatePct: 26, avgOrderValueRp: 800000, grossMarginPct: 40 },
  },
};

const PILLAR_MULTIPLIERS: Record<
  CampaignBlueprint['id'],
  { short: string; cplFactor: number; closingFactor: number }
> = {
  ekspansi: { short: 'Area Kosong', cplFactor: 1.15, closingFactor: 0.85 },
  repeat: { short: 'Beli Lagi', cplFactor: 0.85, closingFactor: 1.2 },
  'cross-sell': { short: 'Produk Lain', cplFactor: 0.9, closingFactor: 1.15 },
};

export default function MetaAdsRoiCalculator({
  totalBudgetRp,
  blueprints,
  sellingInAvgPerKarton = null,
}: MetaAdsRoiCalculatorProps) {
  const [scenario, setScenario] = useState<ScenarioId>('moderat');
  const [assumptions, setAssumptions] = useState<Assumptions>(SCENARIO_PRESETS.moderat.values);
  const [copied, setCopied] = useState(false);

  const applyScenario = (id: ScenarioId) => {
    setScenario(id);
    setAssumptions(SCENARIO_PRESETS[id].values);
  };

  const updateField = <K extends keyof Assumptions>(key: K, val: Assumptions[K]) => {
    setAssumptions((prev) => ({ ...prev, [key]: val }));
  };

  const calc = useMemo(() => {
    const pillarRows = blueprints.map((bp) => {
      const budgetRp = Math.round((totalBudgetRp * bp.budgetSharePct) / 100);
      const mult = PILLAR_MULTIPLIERS[bp.id];
      const effCpl = Math.max(2000, assumptions.cplRp * mult.cplFactor);
      const effClosing = Math.min(80, Math.max(1, assumptions.closingRatePct * mult.closingFactor));

      const estLeads = Math.round(budgetRp / effCpl);
      const estOrders = Math.round(estLeads * (effClosing / 100));
      const estRevenue = estOrders * assumptions.avgOrderValueRp;
      const estGrossProfit = estRevenue * (assumptions.grossMarginPct / 100);
      const netProfit = estGrossProfit - budgetRp;
      const roas = budgetRp > 0 ? estRevenue / budgetRp : 0;
      const roiPct = budgetRp > 0 ? (netProfit / budgetRp) * 100 : 0;

      return {
        id: bp.id,
        name: mult.short,
        fullTitle: bp.title,
        color: bp.color,
        budgetSharePct: bp.budgetSharePct,
        budgetRp,
        estLeads,
        estOrders,
        estRevenue,
        estGrossProfit,
        netProfit,
        roas,
        roiPct,
      };
    });

    const totalLeads = pillarRows.reduce((s, r) => s + r.estLeads, 0);
    const totalOrders = pillarRows.reduce((s, r) => s + r.estOrders, 0);
    const totalRevenue = pillarRows.reduce((s, r) => s + r.estRevenue, 0);
    const totalGrossProfit = pillarRows.reduce((s, r) => s + r.estGrossProfit, 0);
    const totalNetProfit = totalGrossProfit - totalBudgetRp;
    const roas = totalBudgetRp > 0 ? totalRevenue / totalBudgetRp : 0;
    const roiPct = totalBudgetRp > 0 ? (totalNetProfit / totalBudgetRp) * 100 : 0;
    const cacRp = totalOrders > 0 ? totalBudgetRp / totalOrders : 0;
    const profitPerOrder = assumptions.avgOrderValueRp * (assumptions.grossMarginPct / 100);
    const breakEvenOrders = profitPerOrder > 0 ? Math.ceil(totalBudgetRp / profitPerOrder) : 0;
    const breakEvenRoas = assumptions.grossMarginPct > 0 ? 100 / assumptions.grossMarginPct : 0;

    return {
      pillarRows,
      totalLeads,
      totalOrders,
      totalRevenue,
      totalGrossProfit,
      totalNetProfit,
      roas,
      roiPct,
      cacRp,
      breakEvenOrders,
      breakEvenRoas,
      dailyLeads: Math.round(totalLeads / 30),
    };
  }, [totalBudgetRp, blueprints, assumptions]);

  const handleCopySummary = async () => {
    const lines = [
      `PERKIRAAN HASIL & UNTUNG IKLAN META ADS — PT HERBACORE`,
      `Anggaran Iklan: ${fmtRupiahCompact(totalBudgetRp)}/bulan`,
      `Asumsi Hitungan: Biaya per Chat WA ${fmtRupiah(assumptions.cplRp)} | Jadi Order ${assumptions.closingRatePct}% | Rata-rata Belanja ${fmtRupiah(assumptions.avgOrderValueRp)} | Untung Kotor ${assumptions.grossMarginPct}%`,
      ``,
      `HASIL PERKIRAAN:`,
      `- Perkiraan Chat Masuk (WA): ${fmtInt(calc.totalLeads)} (~${fmtInt(calc.dailyLeads)}/hari)`,
      `- Perkiraan Order Baru: ${fmtInt(calc.totalOrders)} order (biaya per order ${fmtRupiahCompact(calc.cacRp)})`,
      `- Perkiraan Omzet: ${fmtRupiahCompact(calc.totalRevenue)} (${fmtDec(calc.roas, 2)}x dari biaya iklan)`,
      `- Untung Kotor (sebelum biaya iklan): ${fmtRupiahCompact(calc.totalGrossProfit)}`,
      `- Perkiraan Untung Bersih Iklan: ${calc.totalNetProfit >= 0 ? '+' : ''}${fmtRupiahCompact(calc.totalNetProfit)} (${calc.roiPct >= 0 ? '+' : ''}${fmtPct(calc.roiPct, 1)})`,
      `- Titik Impas (Balik Modal): ${fmtInt(calc.breakEvenOrders)} order (${fmtDec(calc.breakEvenRoas, 2)}x omzet dibanding biaya iklan)`,
      ``,
      `RINCIAN PER JENIS IKLAN:`,
      ...calc.pillarRows.map(
        (r) =>
          `• ${r.name} (${r.budgetSharePct}%): Anggaran ${fmtRupiahCompact(r.budgetRp)} → ${fmtInt(r.estOrders)} order · Omzet ${fmtRupiahCompact(r.estRevenue)} · Untung ${r.roiPct >= 0 ? '+' : ''}${fmtPct(r.roiPct, 0)}`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const isPositive = calc.totalNetProfit >= 0;

  return (
    <section
      className="report-reveal report-card-3d bg-surface rounded-2xl border border-hairline p-5 sm:p-6 space-y-5"
      style={{ ['--reveal-delay' as string]: '155ms' }}
    >
      {/* Header + Scenario Presets */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-ink inline-flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-accent-soft text-accent-text shrink-0">
              <Calculator className="w-4 h-4" />
            </span>
            Kalkulator Perkiraan Hasil &amp; Untung Iklan
          </h2>
          <p className="text-xs sm:text-sm text-ink-muted mt-1">
            Perkiraan chat masuk, jumlah order, omzet, dan untung bersih dari anggaran{' '}
            <strong className="font-num text-ink">{fmtRupiahCompact(totalBudgetRp)}/bln</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-surface-soft border border-hairline rounded-xl">
            {(Object.keys(SCENARIO_PRESETS) as ScenarioId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => applyScenario(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  scenario === id
                    ? 'bg-hero text-white shadow-xs'
                    : 'text-ink-soft hover:text-ink hover:bg-surface'
                }`}
              >
                {SCENARIO_PRESETS[id].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopySummary}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              copied
                ? 'bg-accent text-on-accent'
                : 'bg-surface border border-hairline text-ink hover:border-accent-text hover:text-accent-text'
            }`}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Tersalin' : 'Salin Perkiraan'}
          </button>
        </div>
      </div>

      {/* Main Split: Assumption Controls (left) + Output Visuals (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Interactive Funnel Sliders */}
        <div className="lg:col-span-5 rounded-xl bg-surface-soft border border-hairline p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-ink">
              Perkiraan Hasil Iklan
            </h3>
            <button
              type="button"
              onClick={() => applyScenario('moderat')}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-text hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>

          {/* CPL */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <label htmlFor="roi-cpl" className="text-ink-soft font-medium">
                Biaya per Chat Masuk (WA)
              </label>
              <span className="font-num font-bold text-ink">{fmtRupiah(assumptions.cplRp)}</span>
            </div>
            <input
              id="roi-cpl"
              type="range"
              min={5000}
              max={60000}
              step={1000}
              value={assumptions.cplRp}
              onChange={(e) => updateField('cplRp', Number(e.target.value))}
              className="w-full accent-[#0F766E] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-num text-ink-muted">
              <span>Rp 5 rb</span>
              <span>Rp 30 rb</span>
              <span>Rp 60 rb</span>
            </div>
          </div>

          {/* Closing Rate */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <label htmlFor="roi-closing" className="text-ink-soft font-medium">
                Persentase Chat Jadi Order
              </label>
              <span className="font-num font-bold text-ink">{assumptions.closingRatePct}%</span>
            </div>
            <input
              id="roi-closing"
              type="range"
              min={5}
              max={45}
              step={1}
              value={assumptions.closingRatePct}
              onChange={(e) => updateField('closingRatePct', Number(e.target.value))}
              className="w-full accent-[#0F766E] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-num text-ink-muted">
              <span>5%</span>
              <span>25%</span>
              <span>45%</span>
            </div>
          </div>

          {/* AOV */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <label htmlFor="roi-aov" className="text-ink-soft font-medium">
                Rata-rata Belanja per Order
              </label>
              <span className="font-num font-bold text-ink">
                {fmtRupiah(assumptions.avgOrderValueRp)}
              </span>
            </div>
            <input
              id="roi-aov"
              type="range"
              min={150000}
              max={3000000}
              step={50000}
              value={assumptions.avgOrderValueRp}
              onChange={(e) => updateField('avgOrderValueRp', Number(e.target.value))}
              className="w-full accent-[#0F766E] cursor-pointer"
            />
            <div className="flex items-center justify-between text-[10px] font-num text-ink-muted">
              <span>Rp 150 rb</span>
              <span>Rp 1,5 jt</span>
              <span>Rp 3 jt</span>
            </div>
            {sellingInAvgPerKarton && sellingInAvgPerKarton >= 150000 && (
              <button
                type="button"
                onClick={() =>
                  updateField(
                    'avgOrderValueRp',
                    Math.min(3000000, Math.round(sellingInAvgPerKarton / 50000) * 50000)
                  )
                }
                className="mt-1 text-[11px] font-semibold text-accent-text hover:underline cursor-pointer text-left"
              >
                Pakai acuan 1 Ktn Selling-In ({fmtRupiahCompact(sellingInAvgPerKarton)}) →
              </button>
            )}
          </div>

          {/* Gross Margin */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <label htmlFor="roi-margin" className="text-ink-soft font-medium">
                Untung Kotor Produk (%)
              </label>
              <span className="font-num font-bold text-ink">{assumptions.grossMarginPct}%</span>
            </div>
            <input
              id="roi-margin"
              type="range"
              min={15}
              max={70}
              step={1}
              value={assumptions.grossMarginPct}
              onChange={(e) => updateField('grossMarginPct', Number(e.target.value))}
              className="w-full accent-[#0F766E] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-num text-ink-muted">
              <span>15%</span>
              <span>40%</span>
              <span>70%</span>
            </div>
          </div>

          <p className="pt-2 border-t border-hairline text-[11px] text-ink-muted leading-snug">
            Perhitungan memberi peluang beli lebih tinggi pada iklan <strong>Beli Lagi</strong> &amp; <strong>Produk Lain</strong> dibanding <strong>Area Kosong</strong> (calon pembeli baru).
          </p>
        </div>

        {/* Right: Output KPI Strip + Breakdown Chart */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-4">
          {/* 4 Result KPI Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-surface-soft border border-hairline p-3.5">
              <p className="text-[11px] text-ink-muted inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-accent-text" />
                Perkiraan Chat Masuk (WA)
              </p>
              <p className="font-num text-2xl font-bold text-ink mt-1">
                <AnimatedNumber value={calc.totalLeads} />
              </p>
              <p className="text-[11px] font-num text-ink-muted mt-0.5">
                ~{fmtInt(calc.dailyLeads)} chat/hari
              </p>
            </div>

            <div className="rounded-xl bg-surface-soft border border-hairline p-3.5">
              <p className="text-[11px] text-ink-muted inline-flex items-center gap-1.5">
                <ShoppingBag className="w-3.5 h-3.5 text-[#D97706]" />
                Perkiraan Order
              </p>
              <p className="font-num text-2xl font-bold text-ink mt-1">
                <AnimatedNumber value={calc.totalOrders} />
              </p>
              <p className="text-[11px] font-num text-ink-muted mt-0.5">
                Biaya/order ~{fmtRupiahCompact(calc.cacRp)}
              </p>
            </div>

            <div className="rounded-xl bg-surface-soft border border-hairline p-3.5">
              <p className="text-[11px] text-ink-muted inline-flex items-center gap-1.5">
                <Banknote className="w-3.5 h-3.5 text-accent-text" />
                Perkiraan Omzet Penjualan
              </p>
              <p className="font-num text-2xl font-bold text-accent-text mt-1">
                <AnimatedNumber
                  value={calc.totalRevenue}
                  formatter={(v) => fmtRupiahCompact(v)}
                />
              </p>
              <p className="text-[11px] font-num text-ink-muted mt-0.5">
                Balik Modal <strong className="text-ink">{fmtDec(calc.roas, 2)}x</strong> · impas {fmtDec(calc.breakEvenRoas, 2)}x
              </p>
            </div>

            <div
              className={`rounded-xl border p-3.5 ${
                isPositive
                  ? 'bg-accent-soft/75 border-accent-border'
                  : 'bg-[#FEF2F2] border-[#FECACA]'
              }`}
            >
              <p
                className={`text-[11px] font-medium inline-flex items-center gap-1.5 ${
                  isPositive ? 'text-accent-text' : 'text-[#B91C1C]'
                }`}
              >
                {isPositive ? (
                  <TrendingUp className="w-3.5 h-3.5" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5" />
                )}
                Perkiraan Untung Bersih
              </p>
              <p
                className={`font-num text-2xl font-bold mt-1 ${
                  isPositive ? 'text-accent-text' : 'text-[#B91C1C]'
                }`}
              >
                <AnimatedNumber
                  value={calc.roiPct}
                  formatter={(v) => `${v >= 0 ? '+' : ''}${fmtPct(v, 0)}`}
                />
              </p>
              <p className="text-[11px] font-num text-ink-soft mt-0.5">
                {calc.totalNetProfit >= 0 ? '+' : ''}
                {fmtRupiahCompact(calc.totalNetProfit)} · Titik impas {fmtInt(calc.breakEvenOrders)} order
              </p>
            </div>
          </div>

          {/* Pillar Comparison Chart: Budget vs Gross Profit vs Omzet */}
          <div className="rounded-xl border border-hairline bg-surface p-4 flex-1 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <p className="text-xs font-bold text-ink inline-flex items-center gap-1.5">
                <Percent className="w-3.5 h-3.5 text-accent-text" />
                Perbandingan Perkiraan per Jenis Kampanye
              </p>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#94A3B8]" /> Anggaran
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#D97706]" /> Untung Kotor
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0F766E]" /> Omzet
                </span>
              </div>
            </div>

            <div data-chart-stage="true" className="h-[210px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={calc.pillarRows}
                  margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
                  barGap={4}
                >
                  <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#E2E8E5" />
                  <XAxis
                    dataKey="name"
                    axisLine={{ stroke: '#E2E8E5' }}
                    tickLine={false}
                    tick={{ fill: '#52655C', fontSize: 12, fontWeight: 600 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => fmtRupiahCompact(Number(v)).replace('Rp ', '')}
                    tick={{ fill: '#64756D', fontSize: 10.5 }}
                    width={54}
                  />
                  <ReferenceLine y={0} stroke="#CBD5E1" />
                  <Tooltip
                    cursor={{ fill: '#F1F5F3', opacity: 0.65 }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0]?.payload as (typeof calc.pillarRows)[number] | undefined;
                      if (!row) return null;
                      return (
                        <div className="rounded-xl bg-[#14261E] text-white border border-white/15 shadow-xl px-3.5 py-2.5 text-xs space-y-1 min-w-[215px]">
                          <p className="font-display font-bold text-white pb-1 border-b border-white/10">
                            {row.name} ({row.budgetSharePct}%)
                          </p>
                          <div className="flex justify-between gap-4">
                            <span className="text-white/75">Anggaran Iklan</span>
                            <span className="font-num text-slate-200">{fmtRupiahCompact(row.budgetRp)}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-white/75">Chat / Order</span>
                            <span className="font-num text-white">
                              {fmtInt(row.estLeads)} / {fmtInt(row.estOrders)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-white/75">Perkiraan Omzet</span>
                            <span className="font-num font-bold text-[#5EEAD4]">
                              {fmtRupiahCompact(row.estRevenue)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-white/75">Untung Kotor</span>
                            <span className="font-num text-[#FCD34D]">
                              {fmtRupiahCompact(row.estGrossProfit)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4 pt-1 border-t border-white/10">
                            <span className="text-white/75">Untung Bersih</span>
                            <span
                              className={`font-num font-bold ${
                                row.roiPct >= 0 ? 'text-emerald-300' : 'text-rose-300'
                              }`}
                            >
                              {row.roiPct >= 0 ? '+' : ''}
                              {fmtPct(row.roiPct, 1)} ({fmtDec(row.roas, 2)}x)
                            </span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="budgetRp"
                    fill="#94A3B8"
                    radius={[5, 5, 0, 0]}
                    barSize={18}
                    animationDuration={560}
                  />
                  <Bar
                    dataKey="estGrossProfit"
                    fill="#D97706"
                    radius={[5, 5, 0, 0]}
                    barSize={18}
                    animationDuration={640}
                  />
                  <Bar
                    dataKey="estRevenue"
                    fill="#0F766E"
                    radius={[5, 5, 0, 0]}
                    barSize={18}
                    animationDuration={720}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-ink-muted">
        Catatan: Angka di atas hanyalah perkiraan yang bisa Anda ubah, bukan jaminan hasil sebenarnya di Meta Ads. Pakai hasil 7–14 hari pertama untuk menyesuaikan biaya per chat dan persentase jadi order.
      </p>
    </section>
  );
}
