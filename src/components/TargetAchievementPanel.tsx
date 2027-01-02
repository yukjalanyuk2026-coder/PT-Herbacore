import { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  LabelList,
  ReferenceLine,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  ArrowRight,
  Box,
  BarChart3,
  Calculator,
  CalendarRange,
  Check,
  RotateCcw,
  SlidersHorizontal,
  Target,
  Trophy,
} from 'lucide-react';
import { PduDataset, PduId } from '../types/data';
import { PDU_PROFILES } from '../data/masterData';
import { fmtDec, fmtPct } from '../lib/format';
import {
  DEFAULT_MONTHLY_TARGETS_KTN,
  PduTargetProgress,
  TargetBasis,
  computeQuarterTargetProgress,
  computeTargetProgress,
  loadMonthlyTargets,
  saveMonthlyTargets,
} from '../lib/targets';
import { AnimatedNumber } from './Chart3DVisuals';
import InteractiveColumn3D, { Column3DDatum } from './InteractiveColumn3D';
import { pickPulseClass, usePulseTransition } from '../lib/usePulseTransition';
import QtdTargetSimulatorModal from './QtdTargetSimulatorModal';

interface TargetAchievementPanelProps {
  datasets: Record<PduId, PduDataset>;
  selectedPdu: PduId | 'all';
  selectedYear: number | 'all';
  selectedMonth: number | 'all';
  compact?: boolean;
  onNavigateToDistributor?: () => void;
}

const STATUS_STYLE: Record<
  PduTargetProgress['status'],
  { label: string; color: string; textClass: string }
> = {
  tercapai: {
    label: 'Tercapai',
    color: '#16A34A',
    textClass: 'text-[#16A34A] dark:text-[#4ADE80]',
  },
  hampir: {
    label: 'Hampir Tercapai',
    color: '#D97706',
    textClass: 'text-[#D97706] dark:text-[#FBBF24]',
  },
  kurang: {
    label: 'Di Bawah Target',
    color: '#DC2626',
    textClass: 'text-[#DC2626] dark:text-[#F87171]',
  },
  menunggu: {
    label: 'Menunggu Data',
    color: '#94A3B8',
    textClass: 'text-ink-muted',
  },
};

export default function TargetAchievementPanel({
  datasets,
  selectedPdu,
  selectedYear,
  selectedMonth,
  compact = false,
  onNavigateToDistributor,
}: TargetAchievementPanelProps) {
  const [targets, setTargets] = useState<Record<PduId, number>>(() => loadMonthlyTargets());
  const [draftTargets, setDraftTargets] = useState<Record<PduId, number>>(targets);
  const [basis, setBasis] = useState<TargetBasis>('selling-in');
  const [editing, setEditing] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [chartView, setChartView] = useState<'3d' | '2d'>('3d');
  const [selectedQuarterKey, setSelectedQuarterKey] = useState<string | null>(null);
  const [simulatorOpen, setSimulatorOpen] = useState(false);

  useEffect(() => {
    setDraftTargets(targets);
  }, [targets]);

  useEffect(() => {
    setSelectedQuarterKey(null);
  }, [selectedYear, selectedMonth, selectedPdu]);

  useEffect(() => {
    const syncTargets = () => setTargets(loadMonthlyTargets());
    window.addEventListener('herbacore:targets-updated', syncTargets);
    return () => window.removeEventListener('herbacore:targets-updated', syncTargets);
  }, []);

  const summary = useMemo(
    () =>
      computeTargetProgress(
        datasets,
        targets,
        basis,
        selectedPdu,
        selectedYear,
        selectedMonth
      ),
    [datasets, targets, basis, selectedPdu, selectedYear, selectedMonth]
  );

  const qtdSummary = useMemo(
    () =>
      computeQuarterTargetProgress(
        datasets,
        targets,
        selectedPdu,
        selectedYear,
        selectedMonth,
        selectedQuarterKey
      ),
    [datasets, targets, selectedPdu, selectedYear, selectedMonth, selectedQuarterKey]
  );

  const isSellingIn = basis === 'selling-in';

  const targetSig = [
    selectedPdu,
    selectedYear,
    selectedMonth,
    basis,
    Math.round(summary.totalActualKtn * 10),
    Math.round(summary.totalActiveTargetKtn * 10),
  ].join('|');
  const targetTick = usePulseTransition(targetSig);
  const qtdTick = usePulseTransition(
    `${targetSig}|${qtdSummary.tahun}-Q${qtdSummary.quarter}|${Math.round(qtdSummary.actualKtn * 10)}`
  );
  const kpiPulseClass = pickPulseClass(targetTick, 'metric-update-a', 'metric-update-b');
  const qtdPulseClass = pickPulseClass(qtdTick, 'metric-update-a', 'metric-update-b');

  const threeData: Column3DDatum[] = useMemo(
    () =>
      summary.monthlySeries.map((pt): Column3DDatum => {
        if (!isSellingIn) {
          return {
            label: pt.label,
            fullLabel: pt.fullLabel,
            highlight: selectedMonth === pt.bulanNo,
            values: {
              actual: pt.actualKtn,
            },
            insight: `Total penjualan keluar pada ${pt.fullLabel}: ${fmtDec(pt.actualKtn, 1)} Ktn.`,
          };
        }
        const hit = (pt.achievementPct ?? 0) >= 100;
        const near = (pt.achievementPct ?? 0) >= 75;
        return {
          label: pt.label,
          fullLabel: pt.fullLabel,
          highlight: selectedMonth === pt.bulanNo,
          values: {
            target: pt.targetKtn,
            actual: pt.actualKtn,
          },
          meta: [
            {
              label: 'Pencapaian',
              value: pt.achievementPct !== null ? fmtPct(pt.achievementPct, 1) : '—',
              tone: hit ? 'teal' : near ? 'amber' : 'rose',
            },
          ],
          insight:
            pt.gapKtn >= 0
              ? `Target bulan ${pt.fullLabel} terlampaui +${fmtDec(pt.gapKtn, 1)} Ktn (${fmtPct(pt.achievementPct, 1)}).`
              : `Kurang ${fmtDec(Math.abs(pt.gapKtn), 1)} Ktn dari target ${fmtDec(pt.targetKtn, 1)} Ktn pada ${pt.fullLabel}.`,
        };
      }),
    [summary.monthlySeries, selectedMonth, isSellingIn]
  );

  const handleSaveTargets = () => {
    const cleaned: Record<PduId, number> = { ...targets };
    for (const p of PDU_PROFILES) {
      const val = Number(draftTargets[p.id]);
      cleaned[p.id] = Number.isFinite(val) && val >= 0 ? val : DEFAULT_MONTHLY_TARGETS_KTN[p.id];
    }
    setTargets(cleaned);
    saveMonthlyTargets(cleaned);
    window.dispatchEvent(new Event('herbacore:targets-updated'));
    setEditing(false);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleResetDefaults = () => {
    setDraftTargets({ ...DEFAULT_MONTHLY_TARGETS_KTN });
    setTargets({ ...DEFAULT_MONTHLY_TARGETS_KTN });
    saveMonthlyTargets({ ...DEFAULT_MONTHLY_TARGETS_KTN });
    window.dispatchEvent(new Event('herbacore:targets-updated'));
    setEditing(false);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleApplySimulatedTargets = (nextTargets: Record<PduId, number>) => {
    const cleaned: Record<PduId, number> = { ...targets };
    for (const p of PDU_PROFILES) {
      const val = Number(nextTargets[p.id]);
      cleaned[p.id] = Number.isFinite(val) && val >= 0 ? val : DEFAULT_MONTHLY_TARGETS_KTN[p.id];
    }
    setTargets(cleaned);
    setDraftTargets(cleaned);
    saveMonthlyTargets(cleaned);
    window.dispatchEvent(new Event('herbacore:targets-updated'));
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  const overallColor =
    summary.overallAchievementPct === null
      ? 'text-ink-muted'
      : summary.overallAchievementPct >= 100
      ? 'text-[#16A34A] dark:text-[#4ADE80]'
      : summary.overallAchievementPct >= 75
      ? 'text-[#D97706] dark:text-[#FBBF24]'
      : 'text-[#DC2626] dark:text-[#F87171]';

  const maxRankActual = Math.max(1, ...summary.rankedRows.map((r) => r.actualKtn));

  return (
    <>
    <section
      className="report-reveal bg-surface rounded-2xl border border-hairline p-5 sm:p-6"
      style={{ ['--reveal-delay' as string]: '140ms' }}
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {isSellingIn ? (
              <Target className="w-4 h-4 text-accent-text shrink-0" />
            ) : (
              <Trophy className="w-4 h-4 text-[#D97706] shrink-0" />
            )}
            <h2 className="font-display text-lg sm:text-xl font-bold text-ink">
              {isSellingIn
                ? 'Target vs Pencapaian Distributor (Karton)'
                : 'Aktual Penjualan Keluar Distributor (Karton)'}
            </h2>
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#16A34A] dark:text-[#4ADE80]">
                <Check className="w-3.5 h-3.5" /> Tersimpan
              </span>
            )}
          </div>
          <p className="text-xs text-ink-muted mt-0.5">
            {isSellingIn
              ? `Target pengambilan bulanan per distributor (total ${fmtDec(summary.totalMonthlyTargetKtn, 0)} Ktn/bln)`
              : 'Total penjualan keluar sampai bulan laporan terakhir (tanpa target — target hanya untuk barang masuk distributor)'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Basis toggle */}
          <div className="flex items-center gap-0.5 p-1 bg-canvas rounded-xl">
            <button
              type="button"
              onClick={() => setBasis('selling-in')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                isSellingIn
                  ? 'bg-accent text-on-accent shadow-xs'
                  : 'text-ink-soft hover:text-ink'
              }`}
            >
              Pengambilan (SI)
            </button>
            <button
              type="button"
              onClick={() => {
                setBasis('realisasi');
                setEditing(false);
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                !isSellingIn
                  ? 'bg-hero text-white shadow-xs'
                  : 'text-ink-soft hover:text-ink'
              }`}
            >
              Penjualan Keluar
            </button>
          </div>

          {isSellingIn && (
            <button
              type="button"
              onClick={() => setEditing((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                editing
                  ? 'border-accent-border bg-accent-soft text-accent-text'
                  : 'border-hairline bg-surface-soft text-ink-soft hover:text-ink hover:border-accent-border'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Atur Target
            </button>
          )}

          {compact && onNavigateToDistributor && (
            <button
              type="button"
              onClick={onNavigateToDistributor}
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:underline cursor-pointer whitespace-nowrap pl-1"
            >
              Detail <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Editable Monthly Target Form (Selling-In only) */}
      {isSellingIn && editing && (
        <div className="mt-4 rounded-xl border border-accent-border bg-accent-soft/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-ink">
              Edit Target Pengambilan Bulanan (Karton / Bulan)
            </p>
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset Default
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {PDU_PROFILES.map((p) => (
              <label key={p.id} className="block space-y-1">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-soft">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: p.color }}
                  />
                  {p.shortName}
                </span>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={draftTargets[p.id] ?? 0}
                    onChange={(e) =>
                      setDraftTargets((prev) => ({
                        ...prev,
                        [p.id]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full rounded-lg border border-hairline bg-surface px-3 py-1.5 pr-10 font-num text-sm font-bold text-ink focus:outline-none focus:border-accent-text"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-medium text-ink-muted">
                    Ktn
                  </span>
                </div>
              </label>
            ))}
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setDraftTargets(targets);
                setEditing(false);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSaveTargets}
              className="px-4 py-1.5 rounded-lg bg-accent text-on-accent text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              Simpan Target
            </button>
          </div>
        </div>
      )}

      {/* Top 3 KPIs: Target vs Pencapaian for Selling-In, Actual Summary + Top Distributor for Penjualan Keluar */}
      {isSellingIn ? (
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 pb-5 border-b border-divider">
          <div
            className={`report-card-3d rounded-xl bg-surface-soft border border-hairline px-4 py-3 ${kpiPulseClass}`}
            style={{ ['--metric-delay' as string]: '0ms' }}
          >
            <p className="text-[11px] text-ink-muted">
              Target Periode Aktif ({summary.pdusWithBasisData}/{summary.pduRows.length} PDU berdata)
            </p>
            <p className="stat-val-3d font-num text-xl sm:text-2xl font-bold text-ink mt-1">
              <AnimatedNumber value={summary.totalActiveTargetKtn} formatter={(v) => fmtDec(v, 1)} />
              <span className="ml-1.5 text-xs font-medium text-ink-muted">Ktn</span>
            </p>
            <p className="text-[11px] text-ink-muted mt-0.5 font-num">
              Standar penuh: {fmtDec(summary.totalMonthlyTargetKtn, 0)} Ktn/bulan
            </p>
          </div>

          <div
            className={`report-card-3d rounded-xl bg-surface-soft border border-hairline px-4 py-3 ${kpiPulseClass}`}
            style={{ ['--metric-delay' as string]: '45ms' }}
          >
            <p className="text-[11px] text-ink-muted">Aktual Pengambilan (SI)</p>
            <p className="stat-val-3d font-num text-xl sm:text-2xl font-bold text-accent-text mt-1">
              <AnimatedNumber value={summary.totalActualKtn} formatter={(v) => fmtDec(v, 1)} />
              <span className="ml-1.5 text-xs font-medium text-ink-muted">Ktn</span>
            </p>
            <p className="text-[11px] text-ink-muted mt-0.5 font-num">
              {summary.totalActiveTargetKtn > 0
                ? `Selisih ${summary.totalGapKtn >= 0 ? '+' : ''}${fmtDec(summary.totalGapKtn, 1)} Ktn`
                : 'Upload file Excel Selling-In'}
            </p>
          </div>

          <div
            className={`report-card-3d rounded-xl bg-surface-soft border border-hairline px-4 py-3 flex items-center justify-between gap-3 ${kpiPulseClass}`}
            style={{ ['--metric-delay' as string]: '90ms' }}
          >
            <div className="min-w-0">
              <p className="text-[11px] text-ink-muted">Persentase Pencapaian</p>
              <p className={`stat-val-3d font-num text-xl sm:text-2xl font-bold mt-1 ${overallColor}`}>
                {summary.overallAchievementPct !== null ? (
                  <AnimatedNumber
                    value={summary.overallAchievementPct}
                    formatter={(v) => fmtPct(v, 1)}
                  />
                ) : (
                  '—'
                )}
              </p>
              <p className="text-[11px] text-ink-muted mt-0.5 truncate">
                {summary.overallAchievementPct === null
                  ? 'Upload file Excel Selling-In untuk hitung capaian'
                  : summary.overallAchievementPct >= 100
                  ? 'Target bulan ini sudah terlampaui'
                  : summary.overallAchievementPct >= 75
                  ? 'Mendekati target bulan ini'
                  : 'Perlu didorong agar capai target'}
              </p>
            </div>
            <div className="shrink-0 w-[84px] h-[52px] flex items-end justify-center" aria-hidden="true">
              <svg viewBox="0 0 100 58" className="w-full h-full overflow-visible">
                <path
                  d="M 10 50 A 40 40 0 0 1 90 50"
                  fill="none"
                  stroke="var(--theme-surface-muted)"
                  strokeWidth="10"
                  strokeLinecap="round"
                />
                {summary.overallAchievementPct !== null && (
                  <path
                    d="M 10 50 A 40 40 0 0 1 90 50"
                    fill="none"
                    stroke={
                      summary.overallAchievementPct >= 100
                        ? '#16A34A'
                        : summary.overallAchievementPct >= 75
                        ? '#D97706'
                        : '#DC2626'
                    }
                    strokeWidth="10"
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray={100}
                    strokeDashoffset={Math.max(0, 100 - Math.min(100, summary.overallAchievementPct))}
                    style={{ transition: 'stroke-dashoffset 0.85s cubic-bezier(0.16, 1, 0.3, 1), stroke 0.3s ease' }}
                  />
                )}
                <text
                  x="50"
                  y="49"
                  textAnchor="middle"
                  fill="var(--theme-ink-muted)"
                  fontSize="11"
                  fontWeight="700"
                  className="font-num"
                >
                  {summary.overallAchievementPct !== null ? '100%' : '—'}
                </text>
              </svg>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 pb-5 border-b border-divider">
          <div
            className={`report-card-3d rounded-xl bg-surface-soft border border-hairline px-4 py-3 ${kpiPulseClass}`}
            style={{ ['--metric-delay' as string]: '0ms' }}
          >
            <p className="text-[11px] text-ink-muted">
              Total Aktual Penjualan Keluar
            </p>
            <p className="stat-val-3d font-num text-xl sm:text-2xl font-bold text-accent-text mt-1">
              <AnimatedNumber value={summary.totalActualKtn} formatter={(v) => fmtDec(v, 1)} />
              <span className="ml-1.5 text-xs font-medium text-ink-muted">Ktn</span>
            </p>
            <p className="text-[11px] text-ink-muted mt-0.5 font-num">
              Dari {summary.pdusWithBasisData}/{summary.pduRows.length} PDU berdata transaksi
            </p>
          </div>

          <div
            className={`report-card-3d rounded-xl bg-surface-soft border border-hairline px-4 py-3 ${kpiPulseClass}`}
            style={{ ['--metric-delay' as string]: '45ms' }}
          >
            <p className="text-[11px] text-ink-muted">Rata-rata / Bulan</p>
            <p className="stat-val-3d font-num text-xl sm:text-2xl font-bold text-ink mt-1">
              <AnimatedNumber value={summary.avgMonthlyActualKtn} formatter={(v) => fmtDec(v, 1)} />
              <span className="ml-1.5 text-xs font-medium text-ink-muted">Ktn</span>
            </p>
            <p className="text-[11px] text-ink-muted mt-0.5 font-num">
              {summary.monthlySeries.length} bulan laporan tercatat
            </p>
          </div>

          <div
            className={`report-card-3d rounded-xl bg-surface-soft border border-hairline px-4 py-3 ${kpiPulseClass}`}
            style={{ ['--metric-delay' as string]: '90ms' }}
          >
            <p className="text-[11px] text-ink-muted flex items-center gap-1">
              <Trophy className="w-3.5 h-3.5 text-[#D97706]" />
              Distributor Terbanyak
            </p>
            {summary.topPdu ? (
              <>
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <span className="font-display text-lg sm:text-xl font-bold text-ink truncate">
                    {summary.topPdu.shortName}
                  </span>
                  <span className="font-num text-base font-bold text-[#D97706] shrink-0">
                    {fmtDec(summary.topPdu.actualKtn, 1)} Ktn
                  </span>
                </div>
                <p className="text-[11px] text-ink-muted mt-0.5 font-num">
                  Porsi {fmtPct(summary.topPdu.sharePct, 1)} · terakhir {summary.topPdu.latestMonthLabel}
                </p>
              </>
            ) : (
              <p className="text-sm font-semibold text-ink-muted mt-1">—</p>
            )}
          </div>
        </div>
      )}

      {/* Quarter-to-Date (QTD) Target Achievement Indicator */}
      {isSellingIn && qtdSummary.elapsedMonths > 0 && (() => {
        const qStatus = STATUS_STYLE[qtdSummary.status];
        const fullBarPct = Math.min(100, Math.max(0, qtdSummary.fullAchievementPct ?? 0));
        const pacePct = (qtdSummary.elapsedMonths / 3) * 100;
        const activeQKey = `${qtdSummary.tahun}-Q${qtdSummary.quarter}`;
        return (
          <div className={`mt-5 rounded-xl border border-hairline bg-surface-soft/75 p-4 space-y-3.5 transition-colors duration-300 ${qtdPulseClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <CalendarRange className="w-4 h-4 text-accent-text shrink-0" />
                <h3 className="font-display text-sm font-bold text-ink">
                  Capaian Target Kuartal ({qtdSummary.label})
                </h3>
                <span className="text-[11px] text-ink-muted">
                  {qtdSummary.monthsLabel} ({qtdSummary.elapsedMonths}/3 bulan berjalan)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {qtdSummary.availableQuarters.length > 1 && (
                  <div className="flex items-center gap-1 p-0.5 bg-surface border border-hairline rounded-lg">
                    {qtdSummary.availableQuarters.map((q) => {
                      const active = q.key === activeQKey;
                      return (
                        <button
                          key={q.key}
                          type="button"
                          onClick={() => setSelectedQuarterKey(q.key)}
                          className={`px-2 py-1 rounded-md font-num text-[11px] font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-hero text-white'
                              : 'text-ink-soft hover:text-ink'
                          }`}
                        >
                          Q{q.quarter}
                        </button>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setSimulatorOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-accent-border bg-accent-soft text-accent-text text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  Simulasi Target Wilayah
                </button>
              </div>
            </div>

            {/* QTD Key Figures + Progress Bar vs Full Quarter */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              <div className="lg:col-span-5 grid grid-cols-3 gap-2">
                <div>
                  <p className="text-[10.5px] text-ink-muted">Capaian Kuartal</p>
                  <p className="font-num text-base sm:text-lg font-bold text-ink mt-0.5">
                    {fmtDec(qtdSummary.actualKtn, 1)}
                    <span className="ml-1 text-[10.5px] font-medium text-ink-muted">Ktn</span>
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] text-ink-muted">Target Berjalan</p>
                  <p className="font-num text-base sm:text-lg font-bold text-ink-soft mt-0.5">
                    {fmtDec(qtdSummary.qtdTargetKtn, 0)}
                    <span className="ml-1 text-[10.5px] font-medium text-ink-muted">Ktn</span>
                  </p>
                </div>
                <div>
                  <p className="text-[10.5px] text-ink-muted">Selisih Kuartal</p>
                  <p className={`font-num text-base sm:text-lg font-bold mt-0.5 ${qStatus.textClass}`}>
                    {qtdSummary.gapKtn >= 0 ? '+' : ''}
                    {fmtDec(qtdSummary.gapKtn, 1)}
                    <span className="ml-1 text-[10.5px] font-medium opacity-80">Ktn</span>
                  </p>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className={`font-bold font-num ${qStatus.textClass}`}>
                    {qtdSummary.achievementPct !== null
                      ? `${fmtPct(qtdSummary.achievementPct, 1)} dari target berjalan · ${qStatus.label}`
                      : qStatus.label}
                  </span>
                  <span className="font-num text-ink-muted">
                    {fmtPct(qtdSummary.fullAchievementPct, 1)} dari target penuh {qtdSummary.label} ({fmtDec(qtdSummary.fullQuarterTargetKtn, 0)} Ktn)
                  </span>
                </div>
                <div className="relative h-2.5 rounded-full bg-surface-muted overflow-visible">
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{
                      width: `${fullBarPct}%`,
                      backgroundColor: qStatus.color,
                    }}
                  />
                  {/* Pace Marker showing elapsed quarter position (e.g. 2/3 months = 66.7%) */}
                  <div
                    title={`Posisi bulan berjalan (${qtdSummary.elapsedMonths}/3 bulan)`}
                    className="absolute top-[-3px] bottom-[-3px] w-[2px] bg-ink/80 rounded-full"
                    style={{ left: `${Math.min(100, pacePct)}%` }}
                  />
                </div>
              </div>
            </div>

            {/* 3-Month Quarter Breakdown */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-divider">
              {qtdSummary.months.map((m) => {
                const isHit = m.hasData && m.gapKtn >= 0;
                return (
                  <div
                    key={m.bulanNo}
                    className="rounded-lg bg-surface border border-hairline px-3 py-2 flex flex-wrap items-center justify-between gap-1 text-[11px]"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-ink">{m.label}</span>
                      <span className="ml-1.5 font-num text-ink-muted">
                        {m.hasData ? `${fmtDec(m.actualKtn, 1)} / ${fmtDec(m.targetKtn, 0)}` : `Target ${fmtDec(m.targetKtn, 0)}`}
                      </span>
                    </div>
                    {m.hasData ? (
                      <span
                        className={`font-num font-bold ${
                          isHit
                            ? 'text-[#16A34A] dark:text-[#4ADE80]'
                            : 'text-[#DC2626] dark:text-[#F87171]'
                        }`}
                      >
                        {m.gapKtn >= 0 ? '+' : ''}
                        {fmtDec(m.gapKtn, 1)}
                      </span>
                    ) : (
                      <span className="text-[10px] text-ink-muted">Belum ada</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Per-PDU Cards */}
      {isSellingIn ? (
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {summary.pduRows.map((row, idx) => {
            const st = STATUS_STYLE[row.status];
            const pctWidth = row.achievementPct !== null ? Math.min(100, Math.max(3, row.achievementPct)) : 0;
            return (
              <div
                key={row.pduId}
                className={`report-card-3d rounded-xl border border-hairline bg-surface-soft p-4 flex flex-col justify-between gap-3 ${kpiPulseClass}`}
                style={{ ['--metric-delay' as string]: `${idx * 35}ms` }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ink truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: row.color }}
                      />
                      {row.shortName}
                    </span>
                    <span className={`font-num text-sm font-bold shrink-0 ${st.textClass}`}>
                      {row.achievementPct !== null ? (
                        <AnimatedNumber
                          value={row.achievementPct}
                          formatter={(v) => fmtPct(v, 0)}
                        />
                      ) : (
                        '—'
                      )}
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-muted mt-0.5 font-num">
                    Target: {fmtDec(row.monthlyTargetKtn, 0)} Ktn/bln
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="h-2 rounded-full bg-surface-muted overflow-hidden relative">
                    {row.hasBasisData && (
                      <div
                        className="report-bar-grow h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${pctWidth}%`,
                          backgroundColor: st.color,
                          ['--reveal-delay' as string]: `${160 + idx * 60}ms`,
                        }}
                      />
                    )}
                  </div>

                  {row.hasBasisData ? (
                    <div className="flex items-center justify-between gap-1 text-[11px] font-num">
                      <span className="text-ink-soft font-semibold">
                        {fmtDec(row.actualKtn, 1)} / {fmtDec(row.targetTotalKtn, 0)} Ktn
                      </span>
                      <span className={`font-bold shrink-0 ${st.textClass}`}>
                        {row.gapKtn >= 0 ? '+' : ''}
                        {fmtDec(row.gapKtn, 1)}
                      </span>
                    </div>
                  ) : (
                    <p className="text-[11px] text-ink-muted">Upload Excel SI →</p>
                  )}

                  <p className={`text-[10px] font-semibold ${st.textClass}`}>
                    {row.hasBasisData
                      ? `${st.label} · ${row.activeMonthCount} bln tercatat`
                      : st.label}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm sm:text-base font-bold text-ink">
              Peringkat Distributor Penjualan Keluar Terbanyak
            </h3>
            <span className="text-[11px] text-ink-muted">
              Diurutkan dari total aktual tertinggi hingga bulan laporan terakhir
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {summary.rankedRows.map((row, idx) => {
              const rank = idx + 1;
              const barWidth = row.actualKtn > 0 ? Math.max(5, Math.min(100, (row.actualKtn / maxRankActual) * 100)) : 0;
              return (
                <div
                  key={row.pduId}
                  className={`report-card-3d rounded-xl border p-4 flex flex-col justify-between gap-3 ${kpiPulseClass} ${
                    rank === 1 && row.actualKtn > 0
                      ? 'border-[#F59E0B]/60 bg-[#FFFBEB]/60 dark:bg-[#78350F]/15'
                      : 'border-hairline bg-surface-soft'
                  }`}
                  style={{ ['--metric-delay' as string]: `${idx * 35}ms` }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ink truncate">
                        <span
                          className={`inline-flex items-center justify-center w-5 h-5 rounded-md font-num text-[11px] font-bold shrink-0 ${
                            rank === 1 && row.actualKtn > 0
                              ? 'bg-[#D97706] text-white'
                              : 'bg-surface-muted text-ink-soft'
                          }`}
                        >
                          #{rank}
                        </span>
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: row.color }}
                        />
                        {row.shortName}
                      </span>
                      <span className="font-num text-[11px] font-bold text-accent-text shrink-0">
                        {row.actualKtn > 0 ? fmtPct(row.sharePct, 1) : '—'}
                      </span>
                    </div>
                    <p className="font-num text-lg font-bold text-ink mt-2">
                      {row.actualKtn > 0 ? (
                        <>
                          <AnimatedNumber value={row.actualKtn} formatter={(v) => fmtDec(v, 1)} />
                          <span className="ml-1 text-xs font-medium text-ink-muted">Ktn</span>
                        </>
                      ) : (
                        <span className="text-sm font-medium text-ink-muted">Belum ada data</span>
                      )}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
                      {row.actualKtn > 0 && (
                        <div
                          className="report-bar-grow h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${barWidth}%`,
                            backgroundColor: rank === 1 ? '#D97706' : row.color,
                            ['--reveal-delay' as string]: `${160 + idx * 60}ms`,
                          }}
                        />
                      )}
                    </div>
                    {row.actualKtn > 0 ? (
                      <div className="flex items-center justify-between text-[10px] text-ink-muted font-num">
                        <span>Avg {fmtDec(row.avgMonthlyKtn, 1)}/bln</span>
                        <span>
                          {row.latestMonthLabel}: {fmtDec(row.latestMonthKtn, 1)}
                        </span>
                      </div>
                    ) : (
                      <p className="text-[10px] text-ink-muted">Menunggu laporan transaksi</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Monthly Chart Strip */}
      {summary.monthlySeries.length > 0 && isSellingIn && (
        <div className="mt-5 pt-5 border-t border-divider space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-ink">
                Grafik Pencapaian Bulanan (%)
              </h3>
              <p className="text-[11px] text-ink-muted">
                Garis putus-putus menandai target penuh <strong className="text-ink-soft">100%</strong> (Pengambilan SI)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-soft">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#16A34A]" /> ≥100% Tercapai
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#D97706]" /> 75–99% Hampir
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#DC2626]" /> &lt;75% Kurang
              </span>
            </div>
          </div>

          <div className={compact ? 'h-[195px] w-full' : 'h-[220px] w-full'}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={summary.monthlySeries.map((pt) => ({
                  ...pt,
                  pctValue: pt.achievementPct ?? 0,
                }))}
                margin={{ top: 18, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--theme-divider)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11.5, fill: 'var(--theme-ink-soft)', fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--theme-ink-muted)' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v}%`}
                  domain={[0, (dataMax: number) => Math.max(120, Math.ceil(dataMax / 20) * 20)]}
                />
                <ReferenceLine
                  y={100}
                  stroke="#0F766E"
                  strokeDasharray="5 4"
                  strokeWidth={1.5}
                  label={{
                    value: 'Target 100%',
                    position: 'insideTopRight',
                    fill: '#0F766E',
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                />
                <Tooltip
                  formatter={(value: unknown, _name: unknown, props: { payload?: { actualKtn?: number; targetKtn?: number; gapKtn?: number } }) => {
                    const p = props?.payload;
                    const extra =
                      p && p.actualKtn !== undefined && p.targetKtn !== undefined
                        ? ` (${fmtDec(p.actualKtn, 1)} / ${fmtDec(p.targetKtn, 0)} Ktn · ${(p.gapKtn ?? 0) >= 0 ? '+' : ''}${fmtDec(p.gapKtn ?? 0, 1)})`
                        : '';
                    return [`${fmtPct(Number(value), 1)}${extra}`, 'Tingkat Pencapaian'];
                  }}
                  contentStyle={{
                    backgroundColor: '#14261E',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: '#E2F5EF' }}
                  labelStyle={{ color: '#94A89E', marginBottom: '2px' }}
                />
                <Bar dataKey="pctValue" radius={[6, 6, 0, 0]} maxBarSize={38} animationDuration={760}>
                  {summary.monthlySeries.map((pt) => {
                    const pct = pt.achievementPct ?? 0;
                    const isSelected = selectedMonth === pt.bulanNo;
                    const fill =
                      pct >= 100 ? '#16A34A' : pct >= 75 ? '#D97706' : '#DC2626';
                    return (
                      <Cell
                        key={pt.key}
                        fill={fill}
                        stroke={isSelected ? '#14261E' : 'none'}
                        strokeWidth={isSelected ? 2 : 0}
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {summary.monthlySeries.length > 0 && !isSellingIn && (
        <div className="mt-5 pt-5 border-t border-divider space-y-3">
          <div>
            <h3 className="font-display text-sm sm:text-base font-bold text-ink">
              Tren Aktual Penjualan Keluar Bulanan (Karton)
            </h3>
            <p className="text-[11px] text-ink-muted">
              Volume keluar gabungan seluruh PDU terpilih — tidak memakai garis target
            </p>
          </div>
          <div className={compact ? 'h-[195px] w-full' : 'h-[220px] w-full'}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={summary.monthlySeries}
                margin={{ top: 20, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--theme-divider)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11.5, fill: 'var(--theme-ink-soft)', fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--theme-ink-muted)' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => fmtDec(v, 0)}
                />
                <Tooltip
                  formatter={(value: unknown) => [`${fmtDec(Number(value), 2)} Ktn`, 'Aktual Penjualan Keluar']}
                  contentStyle={{
                    backgroundColor: '#14261E',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: '#E2F5EF' }}
                  labelStyle={{ color: '#94A89E', marginBottom: '2px' }}
                />
                <Bar dataKey="actualKtn" radius={[6, 6, 0, 0]} maxBarSize={42} animationDuration={760}>
                  {summary.monthlySeries.map((pt) => {
                    const isSelected = selectedMonth === pt.bulanNo;
                    return (
                      <Cell
                        key={pt.key}
                        fill={isSelected ? '#D97706' : '#0F766E'}
                      />
                    );
                  })}
                  <LabelList
                    dataKey="actualKtn"
                    position="top"
                    formatter={(v: unknown) => fmtDec(Number(v), 1)}
                    style={{ fontSize: '11px', fontWeight: 700, fill: 'var(--theme-ink-soft)' }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Interactive Monthly Target vs Actual Chart (full mode, Selling-In only) */}
      {!compact && isSellingIn && summary.monthlySeries.length > 0 && (
        <div className="mt-6 pt-5 border-t border-divider space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-ink">
                Pencapaian Bulanan: Target vs Pengambilan (SI)
              </h3>
              <p className="text-xs text-ink-muted">
                Dihitung otomatis dari bulan dan PDU yang memiliki data laporan Selling-In (Karton)
              </p>
            </div>
            <div className="flex items-center gap-0.5 p-1 bg-canvas rounded-lg">
              <button
                type="button"
                onClick={() => setChartView('3d')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  chartView === '3d' ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Box className="w-3.5 h-3.5" /> 3D
              </button>
              <button
                type="button"
                onClick={() => setChartView('2d')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  chartView === '2d' ? 'bg-hero text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" /> 2D
              </button>
            </div>
          </div>

          {chartView === '3d' ? (
            <InteractiveColumn3D
              key={`target-${basis}-${selectedPdu}-${selectedYear}`}
              data={threeData}
              series={[
                { key: 'target', label: 'Target (Ktn)', color: '#94A3B8' },
                { key: 'actual', label: 'Pengambilan (SI)', color: '#16A34A' },
              ]}
              mode="grouped"
              unitLabel="Ktn"
              isDecimal
              height={250}
              subtitle="Klik batang bulan untuk membaca selisih dan % pencapaian target"
            />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.monthlySeries}
                  margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#52655C' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64756D' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(v: unknown, name: unknown) => [
                      `${fmtDec(Number(v), 2)} Ktn`,
                      name === 'targetKtn' ? 'Target' : 'Pengambilan (SI)',
                    ]}
                    contentStyle={{
                      backgroundColor: '#14261E',
                      border: 'none',
                      borderRadius: '8px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="targetKtn" fill="#94A3B8" radius={[6, 6, 0, 0]} barSize={24} animationDuration={680} />
                  <Bar dataKey="actualKtn" fill="#16A34A" radius={[6, 6, 0, 0]} barSize={24} animationDuration={820} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}
    </section>

    <QtdTargetSimulatorModal
      open={simulatorOpen}
      onClose={() => setSimulatorOpen(false)}
      datasets={datasets}
      savedTargets={targets}
      selectedPdu={selectedPdu}
      selectedYear={selectedYear}
      selectedMonth={selectedMonth}
      activeQuarterKey={`${qtdSummary.tahun}-Q${qtdSummary.quarter}`}
      onApplyTargets={handleApplySimulatedTargets}
    />
    </>
  );
}
