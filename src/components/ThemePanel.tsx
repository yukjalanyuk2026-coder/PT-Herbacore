import { useEffect, useRef } from 'react';
import { Check, Laptop, Moon, Pipette, RotateCcw, Sun, X } from 'lucide-react';
import {
  DEFAULT_THEME,
  THEME_PALETTES,
  ThemeMode,
  ThemePreferences,
  getActivePaletteLabel,
} from '../lib/theme';

interface ThemePanelProps {
  isOpen: boolean;
  prefs: ThemePreferences;
  onChange: (next: ThemePreferences) => void;
  onClose: () => void;
}

const MODE_OPTIONS: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Terang', icon: Sun },
  { id: 'dark', label: 'Gelap', icon: Moon },
  { id: 'device', label: 'Perangkat', icon: Laptop },
];

/**
 * Floating Appearance & Color Customizer modeled directly after the Chrome
 * Customize Appearance panel (Light / Dark / Device pill + 4x4 split-circle
 * swatches + custom color picker eyedropper).
 */
export default function ThemePanel({ isOpen, prefs, onChange, onClose }: ThemePanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const colorInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const timer = window.setTimeout(() => {
      document.addEventListener('mousedown', onClickOutside);
    }, 0);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isCustomActive = prefs.palette === 'custom';
  const activeLabel = getActivePaletteLabel(prefs);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Pengaturan tema dan tampilan"
      className="fixed top-20 right-4 sm:right-6 lg:right-8 z-50 w-[308px] rounded-2xl bg-surface border border-hairline shadow-[0_24px_60px_rgba(0,0,0,0.28)] overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-divider flex items-center justify-between">
        <div>
          <h2 className="font-display text-sm font-bold text-ink leading-tight">
            Tampilan & Tema
          </h2>
          <p className="text-[11px] text-ink-muted mt-0.5">
            {prefs.mode === 'dark'
              ? 'Mode Gelap'
              : prefs.mode === 'light'
              ? 'Mode Terang'
              : 'Ikuti Perangkat'}{' '}
            · {activeLabel}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup panel tema"
          className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* 3-Way Segmented Mode Toggle (Light / Dark / Device) */}
        <div
          className="grid grid-cols-3 gap-1 p-1 rounded-full bg-surface-soft border border-hairline"
          role="radiogroup"
          aria-label="Mode tampilan"
        >
          {MODE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = prefs.mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange({ ...prefs, mode: opt.id })}
                className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-accent text-on-accent shadow-xs'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                {active ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Icon className="w-3.5 h-3.5 shrink-0" />}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* 4x4 Split-Circle Theme Swatches + Custom Color Eyedropper */}
        <div className="grid grid-cols-4 gap-2.5">
          {THEME_PALETTES.map((pal) => {
            const active = prefs.palette === pal.id;
            return (
              <button
                key={pal.id}
                type="button"
                title={pal.name}
                aria-label={`Pilih tema ${pal.name}`}
                aria-pressed={active}
                onClick={() => onChange({ ...prefs, palette: pal.id })}
                className={`relative aspect-square rounded-2xl p-2 flex items-center justify-center bg-surface-soft border transition-all cursor-pointer hover:scale-[1.06] ${
                  active
                    ? 'border-accent ring-2 ring-accent/40 bg-accent-soft'
                    : 'border-divider hover:border-accent/50'
                }`}
              >
                <svg
                  viewBox="0 0 40 40"
                  className="w-10 h-10 rounded-full overflow-hidden shadow-xs"
                  aria-hidden="true"
                >
                  {/* Top half */}
                  <rect x="0" y="0" width="40" height="20" fill={pal.swatchTop} />
                  {/* Bottom-left quadrant */}
                  <rect x="0" y="20" width="20" height="20" fill={pal.swatchLeft} />
                  {/* Bottom-right quadrant */}
                  <rect x="20" y="20" width="20" height="20" fill={pal.swatchRight} />
                </svg>

                {active && (
                  <span
                    aria-hidden="true"
                    className="w-5 h-5 rounded-full bg-accent text-on-accent flex items-center justify-center shadow-sm absolute top-1 right-1 ring-2 ring-surface"
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                )}
              </button>
            );
          })}

          {/* 16th Slot: Custom Color Picker Eyedropper */}
          <button
            type="button"
            title="Pilih warna kustom"
            aria-label="Pilih warna tema kustom"
            aria-pressed={isCustomActive}
            onClick={() => colorInputRef.current?.click()}
            className={`relative aspect-square rounded-2xl p-2 flex items-center justify-center bg-surface-soft border transition-all cursor-pointer hover:scale-[1.06] ${
              isCustomActive
                ? 'border-accent ring-2 ring-accent/40 bg-accent-soft'
                : 'border-divider hover:border-accent/50'
            }`}
          >
            <span
              className="w-10 h-10 rounded-full flex items-center justify-center shadow-xs"
              style={{
                backgroundColor: isCustomActive ? prefs.customHex : '#FDE047',
                color: '#18181B',
              }}
            >
              <Pipette className="w-4 h-4" />
            </span>

            <input
              ref={colorInputRef}
              type="color"
              value={prefs.customHex}
              onChange={(e) =>
                onChange({ ...prefs, palette: 'custom', customHex: e.target.value })
              }
              className="sr-only"
              tabIndex={-1}
            />

            {isCustomActive && (
              <span
                aria-hidden="true"
                className="w-5 h-5 rounded-full bg-accent text-on-accent flex items-center justify-center shadow-sm absolute top-1 right-1 ring-2 ring-surface"
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
            )}
          </button>
        </div>

        {/* Footer Reset */}
        <div className="pt-2.5 border-t border-divider flex items-center justify-between text-[11px] text-ink-muted">
          <span>Tersimpan otomatis</span>
          <button
            type="button"
            onClick={() => onChange(DEFAULT_THEME)}
            className="inline-flex items-center gap-1 font-semibold text-accent-text hover:underline cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> Reset Default
          </button>
        </div>
      </div>
    </div>
  );
}
