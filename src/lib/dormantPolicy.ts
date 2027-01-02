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
    label: 'Per Jenis Toko',
    shortRule: 'Grosir > 3 bln · Apotek > 6 bln',
    description:
      'Grosir/PBF berputar cepat (>3 bln tanpa order = Lama Tak Order). Apotek/Toko Obat 4–6 bln masuk Mulai Jarang Order, baru >6 bln = Lama Tak Order.',
  },
  {
    id: '3m',
    label: '3 Bln',
    shortRule: 'Semua toko > 3 bln',
    description:
      'Ketat: semua toko yang tidak belanja lebih dari 3 bulan langsung masuk daftar perlu dihubungi kembali.',
  },
  {
    id: '6m',
    label: '6 Bln',
    shortRule: 'Semua toko > 6 bln',
    description:
      'Sedang: 4–6 bulan masuk Mulai Jarang Order (wajar untuk stok apotek), >6 bulan = Lama Tak Order.',
  },
  {
    id: '12m',
    label: '12 Bln',
    shortRule: 'Semua toko ≥ 12 bln',
    description:
      'Longgar: 4–11 bulan masuk Mulai Jarang Order, baru ≥12 bulan tanpa belanja dianggap Lama Berhenti.',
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

  // Long-inactive (>= 12 months) always surfaces as Lama Berhenti / evaluasi akun
  if (idleMonths >= 12) {
    return {
      idleMonths,
      thresholdMonths,
      tier: 'inactive',
      tierLabel: 'Lama Berhenti',
      actionHint: 'Cek ulang toko / lihat pesaing',
      accentHex: '#64748B',
    };
  }

  // Strictly active window (0–3 months)
  if (idleMonths <= 3) {
    return {
      idleMonths,
      thresholdMonths,
      tier: 'active',
      tierLabel: 'Aktif',
      actionHint: 'Jaga agar rutin order lagi',
      accentHex: '#16A34A',
    };
  }

  // For 12m policy, 4–11 months stays Mulai Jarang Order
  if (policy === '12m') {
    return {
      idleMonths,
      thresholdMonths,
      tier: 'slow',
      tierLabel: 'Mulai Jarang Order',
      actionHint: isWholesale ? 'Pantau jadwal order berikutnya' : 'Cek sisa stok apotek',
      accentHex: '#D97706',
    };
  }

  // Beyond threshold -> Lama Tak Order requiring follow-up
  if (idleMonths > thresholdMonths) {
    return {
      idleMonths,
      thresholdMonths,
      tier: 'dormant',
      tierLabel: 'Lama Tak Order',
      actionHint: isWholesale ? 'Segera hubungi grosir ini' : 'Ajak belanja lagi',
      accentHex: '#DC2626',
    };
  }

  // Between 4 and threshold (e.g., 4–6 months for Apotek under Per Jenis Toko or 6m policy)
  return {
    idleMonths,
    thresholdMonths,
    tier: 'slow',
    tierLabel: 'Mulai Jarang Order',
    actionHint: 'Cek sisa stok apotek',
    accentHex: '#D97706',
  };
}
