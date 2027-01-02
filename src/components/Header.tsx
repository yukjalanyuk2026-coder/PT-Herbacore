import { Minimize2, Upload } from 'lucide-react';
import { NavTab } from '../types/data';

interface HeaderProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  onOpenUpload: () => void;
  presentationMode?: boolean;
  onExitPresentation?: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'overview', label: 'Ringkasan' },
  { id: 'distributor', label: 'Distributor' },
  { id: 'wilayah', label: 'Wilayah' },
  { id: 'prioritas', label: 'Wilayah Prioritas' },
  { id: 'stok', label: 'Stok' },
  { id: 'outlet', label: 'Outlet' },
  { id: 'produk', label: 'Produk' },
  { id: 'meta-ads', label: 'Meta Ads' },
];

export default function Header({
  activeTab,
  onTabChange,
  onOpenUpload,
  presentationMode = false,
  onExitPresentation,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-sm border-b border-hairline transition-colors">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onTabChange('overview')}
          className="font-display text-lg font-extrabold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer hover:text-accent-text transition-colors"
        >
          Herbacore
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-6 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`relative py-5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'text-accent-text'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent-text"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          {presentationMode ? (
            <button
              type="button"
              onClick={onExitPresentation}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-hero text-white text-xs sm:text-sm font-semibold hover:bg-accent transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Minimize2 className="w-4 h-4 shrink-0" />
              <span>Keluar Presentasi</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-accent text-on-accent text-xs sm:text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Upload Excel</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile nav bar */}
      <nav
        aria-label="Navigasi mobile"
        className="md:hidden border-t border-hairline px-4 flex items-center gap-5 overflow-x-auto"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className={`relative py-2.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                active ? 'text-accent-text' : 'text-ink-soft'
              }`}
            >
              {item.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent-text"
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
