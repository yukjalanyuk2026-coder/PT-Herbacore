export type FollowUpStatus = 'belum' | 'proses' | 'selesai';

export interface FollowUpEntry {
  status: FollowUpStatus;
  pic: string;
  updatedAt: string;
}

export type FollowUpMap = Record<string, FollowUpEntry>;

const STORAGE_KEY = 'herbacore:follow-ups-v1';
export const FOLLOW_UP_EVENT = 'herbacore:follow-ups-updated';

export const FOLLOW_UP_OPTIONS: {
  id: FollowUpStatus;
  label: string;
  badgeClass: string;
  dotColor: string;
}[] = [
  {
    id: 'belum',
    label: 'Belum',
    badgeClass: 'bg-surface-muted text-ink-soft border-hairline',
    dotColor: '#94A3B8',
  },
  {
    id: 'proses',
    label: 'Proses',
    badgeClass:
      'bg-[#FEF3C7] text-[#B45309] border-[#FCD34D] dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-500/45',
    dotColor: '#D97706',
  },
  {
    id: 'selesai',
    label: 'Selesai',
    badgeClass: 'bg-accent-soft text-accent-text border-accent-border',
    dotColor: '#0F766E',
  },
];

export function getFollowUpMeta(status: FollowUpStatus) {
  return FOLLOW_UP_OPTIONS.find((o) => o.id === status) ?? FOLLOW_UP_OPTIONS[0];
}

export function loadFollowUps(): FollowUpMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: FollowUpMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const obj = v as Partial<FollowUpEntry>;
      const status: FollowUpStatus =
        obj.status === 'proses' || obj.status === 'selesai' ? obj.status : 'belum';
      out[k] = {
        status,
        pic: typeof obj.pic === 'string' ? obj.pic.slice(0, 40) : '',
        updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : '',
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveFollowUp(
  key: string,
  patch: Partial<Pick<FollowUpEntry, 'status' | 'pic'>>
): FollowUpMap {
  const current = loadFollowUps();
  const prev = current[key] ?? { status: 'belum' as FollowUpStatus, pic: '', updatedAt: '' };
  const nextEntry: FollowUpEntry = {
    status: patch.status ?? prev.status,
    pic: patch.pic !== undefined ? patch.pic.slice(0, 40) : prev.pic,
    updatedAt: new Date().toISOString(),
  };

  if (nextEntry.status === 'belum' && !nextEntry.pic.trim()) {
    delete current[key];
  } else {
    current[key] = nextEntry;
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    window.dispatchEvent(new CustomEvent(FOLLOW_UP_EVENT));
  } catch {
    // ignore storage quota errors
  }

  return current;
}

export interface StockoutEstimate {
  monthsCover: number;
  daysCover: number;
  estimatedDateLabel: string;
  suggestedAddKarton: number;
  isCritical: boolean;
  isWarning: boolean;
}

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

/**
 * Estimates calendar stockout date and suggested carton top-up (targeting 2 months buffer)
 * based on remaining stock PCS and average monthly sales velocity.
 */
export function estimateStockoutInfo(
  stockPcs: number,
  avgMonthlyPcs: number,
  isiKarton: number,
  referenceDate: Date = new Date()
): StockoutEstimate {
  const safeIsi = isiKarton > 0 ? isiKarton : 288;
  if (avgMonthlyPcs <= 0) {
    return {
      monthsCover: 0,
      daysCover: 999,
      estimatedDateLabel: 'Belum ada laju jual',
      suggestedAddKarton: 0,
      isCritical: false,
      isWarning: false,
    };
  }

  const monthsCover = stockPcs / avgMonthlyPcs;
  const daysCover = Math.max(0, Math.round(monthsCover * 30));
  const targetPcs = avgMonthlyPcs * 2; // target 2 bulan stok aman
  const deficitPcs = Math.max(0, targetPcs - stockPcs);
  const suggestedAddKarton = deficitPcs > 0 ? Math.ceil(deficitPcs / safeIsi) : 0;

  let estimatedDateLabel = 'Aman (>6 bln)';
  if (daysCover <= 180) {
    const dt = new Date(referenceDate.getTime());
    dt.setDate(dt.getDate() + daysCover);
    estimatedDateLabel = `${dt.getDate()} ${SHORT_MONTHS_ID[dt.getMonth()]} ${dt.getFullYear()}`;
  }

  return {
    monthsCover,
    daysCover,
    estimatedDateLabel,
    suggestedAddKarton,
    isCritical: daysCover < 30,
    isWarning: daysCover >= 30 && daysCover < 60,
  };
}
