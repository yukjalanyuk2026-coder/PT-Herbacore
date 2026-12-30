import { DormantOutletItem, DormantPolicy, OutletActivityTier } from '../types/data';

export const DORMANT_POLICY_STORAGE_KEY = 'herbacore_dormant_policy_v1';

export interface DormantPolicyOption {
  id: DormantPolicy;
  label: string;
  shortRule: string;
  description: string;
}

export const DORMANT_POLICY_OPTIONS: DormantPolicyOption[] = [
  {
    id: 'by-channel',
    label: 'Per Kanal',
    shortRule: 'PBF > 3 bln · Apotek > 6 bln',
    description:
      'PBF/Grosir cepat berputar (>3 bln = Dormant). Apotek/Toko Obat 4–6 bln masuk Slow / Pantau, baru >6 bln = Dormant.',
  },
  {
    id: '3m',
    label: '3 Bln',
    shortRule: 'Semua outlet > 3 bln',
    description:
      'Ketat: seluruh outlet tanpa order lebih dari 3 bulan langsung berstatus Dormant (reaktivasi).',
  },
  {
    id: '6m',
    label: '6 Bln',
    shortRule: 'Semua outlet > 6 bln',
    description:
      'Moderat: 4–6 bulan masuk Slow / Pantau (wajar untuk stok apotek), >6 bulan berstatus Dormant.',
  },
  {
    id: '12m',
    label: '12 Bln',
    shortRule: 'Semua outlet ≥ 12 bln',
    description:
      'Longgar: 4–11 bulan masuk Slow / Pantau, baru ≥12 bulan tanpa transaksi dianggap Dormant / Pasif Lama.',
  },
];

const SHORT_MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  mei: 5,
  may: 5,
  jun: 6,
  jul: 7,
  agu: 8,
  aug: 8,
  sep: 9,
  okt: 10,
  oct: 10,
  nov: 11,
  des: 12,
  dec: 12,
};

export function loadDormantPolicy(): DormantPolicy {
  if (typeof window === 'undefined') return 'by-channel';
  try {
    const saved = localStorage.getItem(DORMANT_POLICY_STORAGE_KEY);
    if (saved === 'by-channel' || saved === '3m' || saved === '6m' || saved === '12m') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'by-channel';
}

export function saveDormantPolicy(policy: DormantPolicy): void {
  try {
    localStorage.setItem(DORMANT_POLICY_STORAGE_KEY, JSON.stringify(policy));
  } catch {
    // ignore storage errors
  }
}

/**
 * Resolve elapsed idle months between an outlet's last order and the latest
 * transaction month (1..12, optionally with a 4-digit year).
 */
export function resolveIdleMonths(
  item: DormantOutletItem,
  latestMonthNo: number,
  latestYear = 2026
): number {
  if (typeof item.bulanIdle === 'number' && Number.isFinite(item.bulanIdle) && item.bulanIdle >= 0) {
    return item.bulanIdle;
  }

  const raw = item.bulanTerakhir.trim().toLowerCase();
  const tokens = raw.split(/\s+/);
  const mNo = SHORT_MONTH_MAP[tokens[0]?.slice(0, 3) || ''];
  if (!mNo) return 4;

  let yr = latestYear;
  if (tokens[1] && /^\d{2,4}$/.test(tokens[1])) {
    yr = tokens[1].length === 2 ? 2000 + Number(tokens[1]) : Number(tokens[1]);
  } else if (mNo > latestMonthNo) {
    // If no year label exists and month is greater than latest month, assume prior year
    yr = latestYear - 1;
  }

  const diff = (latestYear - yr) * 12 + (latestMonthNo - mNo);
  return Math.max(0, diff);
}

export interface ClassifiedDormantStatus {
  idleMonths: number;
  thresholdMonths: number;
  tier: OutletActivityTier;
  tierLabel: string;
  actionHint: string;
  accentHex: string;
}

export function classifyDormantOutlet(
  item: DormantOutletItem,
  policy: DormantPolicy,
  latestMonthNo: number,
  latestYear = 2026
): ClassifiedDormantStatus {
  const idleMonths = resolveIdleMonths(item, latestMonthNo, latestYear);
  const isWholesale = item.tipe === 'PBF/Grosir';

  const thresholdMonths =
    policy === '3m'
      ? 3
      : policy === '6m'
      ? 6
      : policy === '12m'
      ? 12
      : isWholesale
      ? 3
      : 6;

  // Long-inactive (>= 12 months) always surfaces as Pasif Lama / evaluasi akun
  if (idleMonths >= 12) {
    return {
      idleMonths,
      thresholdMonths,
      tier: 'inactive',
      tierLabel: 'Pasif Lama',
      actionHint: 'Evaluasi akun / cek kompetitor',
      accentHex: '#64748B',
    };
  }

  // Strictly active window (0–3 months)
  if (idleMonths <= 3) {
    return {
      idleMonths,
      thresholdMonths,
      tier: 'active',
      tierLabel: 'Aktif (OA)',
      actionHint: 'Jaga ritme repeat order',
      accentHex: '#16A34A',
    };
  }

  // For 12m policy, 4–11 months stays Slow / Pantau
  if (policy === '12m') {
    return {
      idleMonths,
      thresholdMonths,
      tier: 'slow',
      tierLabel: 'Slow / Pantau',
      actionHint: isWholesale ? 'Pantau jadwal PO' : 'Cek sisa stok apotek',
      accentHex: '#D97706',
    };
  }

  // Beyond threshold -> Dormant requiring active reactivation
  if (idleMonths > thresholdMonths) {
    return {
      idleMonths,
      thresholdMonths,
      tier: 'dormant',
      tierLabel: 'Dormant',
      actionHint: isWholesale ? 'Prioritas follow-up grosir' : 'Hubungi reaktivasi order',
      accentHex: '#DC2626',
    };
  }

  // Between 4 and threshold (e.g., 4–6 months for Apotek under Per Kanal or 6m policy)
  return {
    idleMonths,
    thresholdMonths,
    tier: 'slow',
    tierLabel: 'Slow / Pantau',
    actionHint: 'Cek sisa stok apotek',
    accentHex: '#D97706',
  };
}
