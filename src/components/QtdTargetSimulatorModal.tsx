import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Check,
  MapPin,
  RotateCcw,
  X,
} from 'lucide-react';
import { PDU_PROFILES } from '../data/masterData';
import { PduDataset, PduId } from '../types/data';
import { fmtDec, fmtPct } from '../lib/format';
import {
  DEFAULT_MONTHLY_TARGETS_KTN,
  QuarterTargetResult,
  computeQuarterTargetProgress,
} from '../lib/targets';

interface QtdTargetSimulatorModalProps {
  open: boolean;
  onClose: () => void;
  datasets: Record<PduId, PduDataset>;
  savedTargets: Record<PduId, number>;
  selectedPdu: PduId | 'all';
  selectedYear: number | 'all';
  selectedMonth: number | 'all';
  activeQuarterKey: string;
  onApplyTargets: (nextTargets: Record<PduId, number>) => void;
}

const STATUS_META: Record<
  QuarterTargetResult['status'],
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

export default function QtdTargetSimulatorModal({
  open,
  onClose,
  datasets,
  savedTargets,
  selectedPdu,
  selectedYear,
  selectedMonth,
  activeQuarterKey,
  onApplyTargets,
}: QtdTargetSimulatorModalProps) {
  const [simTargets, setSimTargets] = useState<Record<PduId, number>>(savedTargets);
  const [globalScalePct, setGlobalScalePct] = useState(0);
  const [scope, setScope] = useState<'all' | PduId>(selectedPdu);

  useEffect(() => {
    if (open) {
      setSimTargets({ ...savedTargets });
      setGlobalScalePct(0);
      setScope(selectedPdu);
    }
  }, [open, savedTargets, selectedPdu]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  const scopedProfiles = useMemo(
    () => PDU_PROFILES.filter((p) => scope === 'all' || p.id === scope),
    [scope]
  );

  const baselineQtd = useMemo(
    () =>
      computeQuarterTargetProgress(
        datasets,
        savedTargets,
        scope,
        selectedYear,
        selectedMonth,
        activeQuarterKey
      ),
    [datasets, savedTargets, scope, selectedYear, selectedMonth, activeQuarterKey]
  );

  const simQtd = useMemo(
    () =>
      computeQuarterTargetProgress(
        datasets,
        simTargets,
        scope,
        selectedYear,
        selectedMonth,
        activeQuarterKey
      ),
    [datasets, simTargets, scope, selectedYear, selectedMonth, activeQuarterKey]
  );

  const regionRows = useMemo(() => {
    return scopedProfiles.map((profile) => {
      const base = computeQuarterTargetProgress(
        datasets,
        savedTargets,
        profile.id,
        selectedYear,
        selectedMonth,
        activeQuarterKey
      );
      const sim = computeQuarterTargetProgress(
        datasets,
        simTargets,
        profile.id,
        selectedYear,
        selectedMonth,
        activeQuarterKey
      );
      const baseMonthly = savedTargets[profile.id] ?? DEFAULT_MONTHLY_TARGETS_KTN[profile.id];
      const simMonthly = simTargets[profile.id] ?? baseMonthly;
      const runRateMonthly =
        sim.elapsedMonths > 0 ? sim.actualKtn / sim.elapsedMonths : 0;
      const sliderMax = Math.max(
        100,
        Math.ceil((Math.max(baseMonthly, simMonthly, runRateMonthly) * 2) / 10) * 10
      );
      return {
        profile,
        base,
        sim,
        baseMonthly,
        simMonthly,
        deltaMonthly: simMonthly - baseMonthly,
        deltaMonthlyPct:
          baseMonthly > 0 ? ((simMonthly - baseMonthly) / baseMonthly) * 100 : null,
        runRateMonthly,
        sliderMax,
      };
    });
  }, [scopedProfiles, datasets, savedTargets, simTargets, selectedYear, selectedMonth, activeQuarterKey]);

  if (!open) return null;

  const hasChanges = PDU_PROFILES.some(
    (p) => Math.abs((simTargets[p.id] ?? 0) - (savedTargets[p.id] ?? 0)) > 0.001
  );

  const baseStatus = STATUS_META[baselineQtd.status];
  const simStatus = STATUS_META[simQtd.status];
  const qtdTargetDiff = Number((simQtd.qtdTargetKtn - baselineQtd.qtdTargetKtn).toFixed(2));
  const simFullBarPct = Math.min(100, Math.max(0, simQtd.fullAchievementPct ?? 0));
  const baseFullBarPct = Math.min(100, Math.max(0, baselineQtd.fullAchievementPct ?? 0));
  const pacePct = (simQtd.elapsedMonths / 3) * 100;
  const achDelta =
    simQtd.achievementPct !== null && baselineQtd.achievementPct !== null
      ? Number((simQtd.achievementPct - baselineQtd.achievementPct).toFixed(1))
      : null;

  const applyScalePreset = (pct: number) => {
    setGlobalScalePct(pct);
    setSimTargets((prev) => {
      const next = { ...prev };
      for (const p of scopedProfiles) {
        const baseVal = savedTargets[p.id] ?? DEFAULT_MONTHLY_TARGETS_KTN[p.id];
        next[p.id] = Math.max(0, Math.round(baseVal * (1 + pct / 100)));
      }
      return next;
    });
  };

  const applyAlignRunRate = () => {
    setGlobalScalePct(0);
    setSimTargets((prev) => {
      const next = { ...prev };
      for (const row of regionRows) {
        if (row.sim.elapsedMonths > 0 && row.runRateMonthly > 0) {
          next[row.profile.id] = Math.max(0, Math.round(row.runRateMonthly));
        }
      }
      return next;
    });
  };

  const handleReset = () => {
    setSimTargets({ ...savedTargets });
    setGlobalScalePct(0);
  };

  const handleRegionChange = (pduId: PduId, rawValue: number) => {
    const cleaned = Number.isFinite(rawValue) ? Math.max(0, Math.round(rawValue)) : 0;
    setSimTargets((prev) => ({
      ...prev,
      [pduId]: cleaned,
    }));
  };

  const handleApply = () => {
    onApplyTargets(simTargets);
    onClose();
  };

  const selectedPduProfile =
    selectedPdu !== 'all' ? PDU_PROFILES.find((p) => p.id === selectedPdu) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qtd-sim-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-hairline bg-surface shadow-2xl overflow-hidden report-page-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-divider bg-surface">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-accent-soft text-accent-text flex items-center justify-center shrink-0">
                <Calculator className="w-4 h-4" />
              </div>
              <h2
                id="qtd-sim-modal-title"
                className="font-display text-base sm:text-lg font-bold text-ink"
              >
                Simulasi Target Kuartal ({simQtd.label})
              </h2>
            </div>
            <p className="text-xs text-ink-muted mt-1">
              Ubah target bulanan per wilayah untuk melihat pengaruh langsung terhadap selisih dan capaian {simQtd.monthsLabel} ({simQtd.elapsedMonths}/3 bulan berjalan).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup simulasi"
            className="p-2 rounded-xl text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {/* Live Before vs After Summary Strip */}
          <div className="rounded-2xl bg-hero text-white p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-100/80">
                <span className="font-semibold text-white">Hasil Simulasi Langsung</span>
                <span aria-hidden="true" className="text-white/30">·</span>
                <span>
                  {scope === 'all'
                    ? 'Seluruh 5 Wilayah'
                    : `${PDU_PROFILES.find((p) => p.id === scope)?.shortName} — ${PDU_PROFILES.find((p) => p.id === scope)?.regionLabel}`}
                </span>
              </div>

              {selectedPduProfile && (
                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-white/10">
                  <button
                    type="button"
                    onClick={() => setScope(selectedPdu)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      scope === selectedPdu
                        ? 'bg-white text-[#14261E]'
                        : 'text-emerald-100/80 hover:text-white'
                    }`}
                  >
                    {selectedPduProfile.shortName}
                  </button>
                  <button
                    type="button"
                    onClick={() => setScope('all')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      scope === 'all'
                        ? 'bg-white text-[#14261E]'
                        : 'text-emerald-100/80 hover:text-white'
                    }`}
                  >
                    5 Wilayah
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="rounded-xl bg-white/6 border border-white/10 px-3.5 py-3">
                <p className="text-[11px] text-emerald-100/70">Capaian Kuartal Saat Ini</p>
                <p className="font-num text-xl font-bold text-white mt-0.5">
                  {fmtDec(simQtd.actualKtn, 1)}
                  <span className="ml-1 text-xs font-medium text-emerald-200/75">Ktn</span>
                </p>
                <p className="text-[10.5px] text-emerald-100/60 mt-0.5">
                  Tetap sesuai data Selling-In
                </p>
              </div>

              <div className="rounded-xl bg-white/6 border border-white/10 px-3.5 py-3">
                <p className="text-[11px] text-emerald-100/70">Target Simulasi</p>
                <p className="font-num text-xl font-bold text-white mt-0.5">
                  {fmtDec(simQtd.qtdTargetKtn, 0)}
                  <span className="ml-1 text-xs font-medium text-emerald-200/75">Ktn</span>
                </p>
                <p className="text-[10.5px] text-emerald-100/75 mt-0.5 font-num">
                  Semula {fmtDec(baselineQtd.qtdTargetKtn, 0)}
                  {qtdTargetDiff !== 0 && (
                    <span className={qtdTargetDiff > 0 ? ' text-amber-300 font-semibold' : ' text-emerald-300 font-semibold'}>
                      {' '}({qtdTargetDiff > 0 ? '+' : ''}{fmtDec(qtdTargetDiff, 0)})
                    </span>
                  )}
                </p>
              </div>

              <div className="rounded-xl bg-white/6 border border-white/10 px-3.5 py-3">
                <p className="text-[11px] text-emerald-100/70">Selisih Target</p>
                <p
                  className={`font-num text-xl font-bold mt-0.5 ${
                    simQtd.gapKtn >= 0 ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {simQtd.gapKtn >= 0 ? '+' : ''}
                  {fmtDec(simQtd.gapKtn, 1)}
                  <span className="ml-1 text-xs font-medium opacity-80">Ktn</span>
                </p>
                <p className="text-[10.5px] text-emerald-100/65 mt-0.5 font-num">
                  Semula {baselineQtd.gapKtn >= 0 ? '+' : ''}
                  {fmtDec(baselineQtd.gapKtn, 1)} Ktn
                </p>
              </div>

              <div className="rounded-xl bg-white/6 border border-white/10 px-3.5 py-3">
                <p className="text-[11px] text-emerald-100/70">Persentase Capaian</p>
                <div className="flex flex-wrap items-baseline gap-1.5 mt-0.5">
                  <p className="font-num text-xl font-bold text-white">
                    {simQtd.achievementPct !== null ? fmtPct(simQtd.achievementPct, 1) : '—'}
                  </p>
                  {achDelta !== null && achDelta !== 0 && (
                    <span
                      className={`font-num text-xs font-bold ${
                        achDelta > 0 ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {achDelta > 0 ? '+' : ''}
                      {fmtDec(achDelta, 1)}%
                    </span>
                  )}
                </div>
                <p className="text-[10.5px] text-emerald-100/75 mt-0.5 inline-flex items-center gap-1">
                  <span>{baseStatus.label}</span>
                  {simQtd.status !== baselineQtd.status && (
                    <>
                      <ArrowRight className="w-3 h-3" />
                      <span className="font-bold text-white">{simStatus.label}</span>
                    </>
                  )}
                </p>
              </div>
            </div>

            {/* Dual Progress Bar: Simulated fill vs Baseline tick vs Quarter Pace marker */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-100/80 font-num">
                <span>
                  Target penuh simulasi {simQtd.label}: <strong className="text-white">{fmtDec(simQtd.fullQuarterTargetKtn, 0)} Ktn</strong> ({fmtPct(simQtd.fullAchievementPct, 1)} tercapai)
                </span>
                <span>
                  Penanda laju: {simQtd.elapsedMonths}/3 bulan ({fmtPct(pacePct, 0)})
                </span>
              </div>
              <div className="relative h-3 rounded-full bg-white/15 overflow-visible">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${simFullBarPct}%`,
                    backgroundColor: simStatus.color,
                  }}
                />
                {/* Baseline marker */}
                {baselineQtd.fullAchievementPct !== null && Math.abs(baseFullBarPct - simFullBarPct) > 0.5 && (
                  <div
                    title={`Posisi capaian awal (${fmtPct(baselineQtd.fullAchievementPct, 1)})`}
                    className="absolute top-[-3px] bottom-[-3px] w-[2px] bg-white/55 rounded-full transition-all duration-300"
                    style={{ left: `${baseFullBarPct}%` }}
                  />
                )}
                {/* Quarter elapsed pace marker */}
                <div
                  title={`Posisi bulan berjalan (${simQtd.elapsedMonths}/3 bulan)`}
                  className="absolute top-[-4px] bottom-[-4px] w-[2.5px] bg-amber-300 rounded-full"
                  style={{ left: `${Math.min(100, pacePct)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Quick Scenario Presets + Global % Slider */}
          <div className="rounded-xl border border-hairline bg-surface-soft p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-ink">Skenario Cepat</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: '−15%', pct: -15 },
                  { label: '−10%', pct: -10 },
                  { label: '−5%', pct: -5 },
                  { label: 'Awal', pct: 0 },
                  { label: '+10%', pct: 10 },
                  { label: '+20%', pct: 20 },
                ].map((preset) => {
                  const active = globalScalePct === preset.pct && (preset.pct !== 0 || !hasChanges);
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => applyScalePreset(preset.pct)}
                      className={`px-2.5 py-1 rounded-lg border font-num text-[11px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-accent text-on-accent border-accent'
                          : 'bg-surface border-hairline text-ink-soft hover:text-ink hover:border-accent-border'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={applyAlignRunRate}
                  className="px-2.5 py-1 rounded-lg border border-accent-border bg-accent-soft text-accent-text text-[11px] font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Samakan dgn Rata-rata Saat Ini
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-[11px] text-ink-muted shrink-0 w-32">
                Ubah Semua Sekaligus
              </span>
              <input
                type="range"
                min={-50}
                max={50}
                step={5}
                value={globalScalePct}
                onChange={(e) => applyScalePreset(Number(e.target.value))}
                aria-label="Ubah semua target sekaligus"
                className="flex-1 accent-[#0F766E] cursor-pointer"
              />
              <span className="font-num text-xs font-bold text-ink w-12 text-right shrink-0">
                {globalScalePct > 0 ? `+${globalScalePct}%` : `${globalScalePct}%`}
              </span>
            </div>
          </div>

          {/* Per-Region Target Sliders */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-ink flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-accent-text" />
                Penyesuaian Target per Wilayah (Karton / Bulan)
              </h3>
              <span className="text-[11px] text-ink-muted">
                Geser atau ketik angka untuk simulasi instan
              </span>
            </div>

            <div className="space-y-2.5">
              {regionRows.map((row) => {
                const st = STATUS_META[row.sim.status];
                const barWidth = Math.min(100, Math.max(0, row.sim.achievementPct ?? 0));
                const changed = Math.abs(row.deltaMonthly) > 0.001;
                return (
                  <div
                    key={row.profile.id}
                    className={`rounded-xl border p-4 transition-colors duration-200 ${
                      changed
                        ? 'border-accent-border bg-accent-soft/25'
                        : 'border-hairline bg-surface-soft/70'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      {/* Region identity */}
                      <div className="min-w-0 md:w-[32%]">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: row.profile.color }}
                          />
                          <span className="text-sm font-bold text-ink truncate">
                            {row.profile.shortName}
                          </span>
                          <span className={`text-[10.5px] font-semibold shrink-0 ${st.textClass}`}>
                            {st.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-ink-muted mt-0.5 truncate">
                          {row.profile.regionLabel}
                        </p>
                      </div>

                      {/* Slider + numeric input */}
                      <div className="flex items-center gap-3 md:flex-1">
                        <input
                          type="range"
                          min={0}
                          max={row.sliderMax}
                          step={1}
                          value={row.simMonthly}
                          onChange={(e) =>
                            handleRegionChange(row.profile.id, Number(e.target.value))
                          }
                          aria-label={`Target bulanan ${row.profile.shortName}`}
                          className="flex-1 accent-[#0F766E] cursor-pointer"
                        />
                        <div className="relative w-24 shrink-0">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={row.simMonthly}
                            onChange={(e) =>
                              handleRegionChange(row.profile.id, Number(e.target.value))
                            }
                            aria-label={`Input target bulanan ${row.profile.shortName}`}
                            className="w-full rounded-lg border border-hairline bg-surface px-2.5 py-1.5 pr-9 font-num text-sm font-bold text-ink focus:outline-none focus:border-accent-text"
                          />
                          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-ink-muted">
                            Ktn
                          </span>
                        </div>
                      </div>

                      {/* Live QTD delta for this region */}
                      <div className="flex items-center justify-between md:justify-end gap-4 md:w-[30%] text-right font-num">
                        <div>
                          <p className="text-[10px] text-ink-muted">Capaian / Target</p>
                          <p className="text-xs font-semibold text-ink">
                            {fmtDec(row.sim.actualKtn, 1)} / {fmtDec(row.sim.qtdTargetKtn, 0)} Ktn
                          </p>
                        </div>
                        <div className="min-w-[66px]">
                          <p className={`text-sm font-bold ${st.textClass}`}>
                            {row.sim.achievementPct !== null
                              ? fmtPct(row.sim.achievementPct, 1)
                              : '—'}
                          </p>
                          <p className="text-[10px] text-ink-muted">
                            {changed
                              ? `${row.deltaMonthly > 0 ? '+' : ''}${fmtDec(row.deltaMonthly, 0)}/bln`
                              : `Awal ${fmtDec(row.baseMonthly, 0)}/bln`}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Mini progress bar per region */}
                    <div className="mt-3 flex items-center gap-3">
                      <div className="flex-1 h-1.5 rounded-full bg-surface-muted overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${barWidth}%`,
                            backgroundColor: st.color,
                          }}
                        />
                      </div>
                      <span className="text-[10px] font-num text-ink-muted shrink-0">
                        Rata-rata bulanan saat ini: {fmtDec(row.runRateMonthly, 1)} Ktn/bln
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live 3-Month Quarter Projection */}
          <div className="pt-2 border-t border-divider space-y-2">
            <p className="text-xs font-bold text-ink">
              Proyeksi Bulanan {simQtd.label} Berdasarkan Target Simulasi
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {simQtd.months.map((m) => {
                const isHit = m.hasData && m.gapKtn >= 0;
                return (
                  <div
                    key={m.bulanNo}
                    className="rounded-xl border border-hairline bg-surface-soft px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-bold text-ink">{m.label}</span>
                      <p className="text-[11px] font-num text-ink-muted">
                        {m.hasData
                          ? `${fmtDec(m.actualKtn, 1)} / ${fmtDec(m.targetKtn, 0)} Ktn`
                          : `Target ${fmtDec(m.targetKtn, 0)} Ktn`}
                      </p>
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
                      <span className="text-[10.5px] text-ink-muted">Proyeksi</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-t border-divider bg-surface-soft/70">
          <button
            type="button"
            onClick={handleReset}
            disabled={!hasChanges}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-ink-soft hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Simulasi
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-hairline bg-surface text-xs font-semibold text-ink-soft hover:text-ink transition-colors cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={!hasChanges}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-on-accent text-xs font-semibold hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Terapkan Target Simulasi
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
