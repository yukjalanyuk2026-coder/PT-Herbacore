import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Package,
  Box,
  BarChart3,
  Search,
  X,
  RotateCcw,
} from 'lucide-react';
import { CombinedViewMetrics } from '../lib/analytics';
import { DisplayUnit } from '../types/data';
import {
  HERBAL_CATEGORIES,
  HerbalCategoryId,
  PDU_MAP,
  PRODUCT_MAP,
  getSkuCategoryLabel,
} from '../data/masterData';
import { fmtCompact, fmtDec, fmtInt, unitSuffix } from '../lib/format';
import { AnimatedNumber } from './Chart3DVisuals';
import InteractiveColumn3D, { Column3DDatum, Column3DSeries } from './InteractiveColumn3D';
import StockReconciliationPanel from './StockReconciliationPanel';

interface StockViewProps {
  metrics: CombinedViewMetrics;
  unit: DisplayUnit;
}

export default function StockView({ metrics, unit }: StockViewProps) {
  const [chartView, setChartView] = useState<'3d' | '2d'>('3d');
  const [selectedCategory, setSelectedCategory] = useState<HerbalCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const suffix = unitSuffix(unit);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isFiltered = selectedCategory !== 'all' || normalizedQuery.length > 0;

  const activeCategoryDef = useMemo(
    () => HERBAL_CATEGORIES.find((c) => c.id === selectedCategory) || HERBAL_CATEGORIES[0],
    [selectedCategory]
  );

  const categorySkuSet = useMemo(
    () => new Set(activeCategoryDef.skuCodes),
    [activeCategoryDef]
  );

  const matchesSkuText = useMemo(() => {
    return (kode: string) => {
      if (!categorySkuSet.has(kode)) return false;
      if (!normalizedQuery) return true;
      const meta = PRODUCT_MAP[kode];
      const haystack = [
        kode,
        meta?.shortCode || '',
        meta?.displayName || '',
        meta?.nama || '',
        getSkuCategoryLabel(kode),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    };
  }, [categorySkuSet, normalizedQuery]);

  // All conversion cards matching category + search (respects active year & month filter)
  const conversionCards = useMemo(() => {
    return metrics.selectedDatasets.flatMap((d) => {
      const pduStock = d.stock.filter((s) =>
        metrics.selectedYear === 'all' ? true : (s.tahun || 2026) === metrics.selectedYear
      );
      const yms = Array.from(new Set(pduStock.map((s) => (s.tahun || 2026) * 100 + s.bulanNo))).sort(
        (a, b) => a - b
      );
      const targetYm =
        metrics.selectedMonth !== 'all'
          ? yms.filter((ym) => ym % 100 === metrics.selectedMonth).pop() ?? null
          : yms[yms.length - 1] ?? null;
      const pduProfile = PDU_MAP[d.pduId];
      return pduStock
        .filter((s) => targetYm !== null && (s.tahun || 2026) * 100 + s.bulanNo === targetYm)
        .map((s) => ({
          ...s,
          pduName: pduProfile.shortName,
          pduFullName: pduProfile.nama,
          pduColor: pduProfile.color,
          prodName: PRODUCT_MAP[s.kodeProduk]?.displayName || s.kodeProduk,
          prodFullName: PRODUCT_MAP[s.kodeProduk]?.nama || s.kodeProduk,
          prodColor: PRODUCT_MAP[s.kodeProduk]?.color || '#0F766E',
          categoryLabel: getSkuCategoryLabel(s.kodeProduk),
          isiKarton: PRODUCT_MAP[s.kodeProduk]?.isiKarton || 288,
        }))
        .filter((item) => {
          if (!categorySkuSet.has(item.kodeProduk)) return false;
          if (!normalizedQuery) return true;
          const meta = PRODUCT_MAP[item.kodeProduk];
          const haystack = [
            item.kodeProduk,
            meta?.shortCode || '',
            item.prodName,
            item.prodFullName,
            item.categoryLabel,
            item.pduName,
            item.pduFullName,
            item.satuanAsli,
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(normalizedQuery);
        });
    });
  }, [metrics.selectedDatasets, metrics.selectedYear, metrics.selectedMonth, categorySkuSet, normalizedQuery]);

  // Matching SKU codes across charts, KPIs, and movement bars
  const matchedSkuCodes = useMemo(() => {
    const set = new Set<string>();
    for (const c of conversionCards) {
      set.add(c.kodeProduk);
    }
    // Also include SKUs that matched text/category even if only present in productMix
    for (const p of metrics.productMix) {
      if (p.stockLatestPcs > 0 && matchesSkuText(p.kode)) {
        set.add(p.kode);
      }
    }
    return set;
  }, [conversionCards, metrics.productMix, matchesSkuText]);

  // Per-PDU filtered stock & Okt -> Nov movement
  const filteredStockByPdu = useMemo(() => {
    if (!isFiltered) return metrics.stockByPdu;

    // Allow searching specifically by PDU name (e.g. "Parama") to focus conversion/movement accurately
    const matchedCardKeys = new Set(
      conversionCards.map((c) => `${c.pduId}::${c.kodeProduk}`)
    );

    return metrics.selectedDatasets.map((d) => {
      const pduProfile = PDU_MAP[d.pduId];
      const pduStock = d.stock.filter((s) =>
        metrics.selectedYear === 'all' ? true : (s.tahun || 2026) === metrics.selectedYear
      );
      const yms = Array.from(new Set(pduStock.map((s) => (s.tahun || 2026) * 100 + s.bulanNo))).sort(
        (a, b) => a - b
      );
      const targetYm =
        metrics.selectedMonth !== 'all'
          ? yms.filter((ym) => ym % 100 === metrics.selectedMonth).pop() ?? null
          : yms[yms.length - 1] ?? null;
      const prevYm =
        targetYm !== null ? yms.filter((ym) => ym < targetYm).pop() ?? null : null;

      const belongs = (kodeProduk: string) =>
        matchedCardKeys.has(`${d.pduId}::${kodeProduk}`) || matchesSkuText(kodeProduk);

      const novRows =
        targetYm !== null
          ? pduStock.filter(
              (s) => (s.tahun || 2026) * 100 + s.bulanNo === targetYm && belongs(s.kodeProduk)
            )
          : [];
      const octRows =
        prevYm !== null
          ? pduStock.filter(
              (s) => (s.tahun || 2026) * 100 + s.bulanNo === prevYm && belongs(s.kodeProduk)
            )
          : [];

      const bySkuPcs: Record<string, number> = {};
      const bySkuKarton: Record<string, number> = {};
      let novPcs = 0;
      let novKarton = 0;
      for (const r of novRows) {
        bySkuPcs[r.kodeProduk] = (bySkuPcs[r.kodeProduk] || 0) + r.qtyPcs;
        bySkuKarton[r.kodeProduk] = (bySkuKarton[r.kodeProduk] || 0) + r.karton;
        novPcs += r.qtyPcs;
        novKarton += r.karton;
      }

      const octPcs = octRows.reduce((a, b) => a + b.qtyPcs, 0);
      const octKarton = octRows.reduce((a, b) => a + b.karton, 0);
      const deltaPct = octPcs > 0 ? ((novPcs - octPcs) / octPcs) * 100 : null;

      return {
        pduId: d.pduId,
        nama: pduProfile.nama,
        shortName: pduProfile.shortName,
        color: pduProfile.color,
        novPcs,
        novKarton,
        octPcs,
        octKarton,
        deltaPct,
        bySkuPcs,
        bySkuKarton,
      };
    });
  }, [isFiltered, metrics.stockByPdu, metrics.selectedDatasets, conversionCards, matchesSkuText]);

  const activeSkus = useMemo(() => {
    const allKeys = Array.from(
      new Set(filteredStockByPdu.flatMap((p) => Object.keys(p.bySkuPcs)))
    );
    return allKeys.filter((sku) => matchedSkuCodes.has(sku));
  }, [filteredStockByPdu, matchedSkuCodes]);

  const kpiTotals = useMemo(() => {
    if (!isFiltered) {
      return {
        novPcs: metrics.totalStockNovPcs,
        novKarton: metrics.totalStockNovKarton,
        octPcs: metrics.totalStockOctPcs,
        octKarton: metrics.totalStockOctKarton,
        deltaPct: metrics.stockDeltaPct,
        skuCount: metrics.productMix.filter((p) => p.stockLatestPcs > 0).length,
        pduConnected: metrics.pdusWithStock,
      };
    }

    const novPcs = filteredStockByPdu.reduce((a, b) => a + b.novPcs, 0);
    const novKarton = filteredStockByPdu.reduce((a, b) => a + b.novKarton, 0);
    const octPcs = filteredStockByPdu.reduce((a, b) => a + b.octPcs, 0);
    const octKarton = filteredStockByPdu.reduce((a, b) => a + b.octKarton, 0);
    const deltaPct = octPcs > 0 ? ((novPcs - octPcs) / octPcs) * 100 : null;
    const pduConnected = filteredStockByPdu.filter((p) => p.novPcs > 0).length;

    return {
      novPcs,
      novKarton,
      octPcs,
      octKarton,
      deltaPct,
      skuCount: activeSkus.length,
      pduConnected,
    };
  }, [isFiltered, metrics, filteredStockByPdu, activeSkus]);

  const stackedByPdu = useMemo(
    () =>
      filteredStockByPdu.map((p) => {
        const row: Record<string, string | number> = { name: p.shortName };
        for (const sku of activeSkus) {
          row[sku] =
            unit === 'karton'
              ? Number((p.bySkuKarton[sku] || 0).toFixed(2))
              : Math.round(p.bySkuPcs[sku] || 0);
        }
        return row;
      }),
    [filteredStockByPdu, activeSkus, unit]
  );

  const threeSeries: Column3DSeries[] = useMemo(
    () =>
      activeSkus.map((sku) => ({
        key: sku,
        label: PRODUCT_MAP[sku]?.displayName || sku,
        color: PRODUCT_MAP[sku]?.color || '#0F766E',
      })),
    [activeSkus]
  );

  const threeData: Column3DDatum[] = useMemo(
    () =>
      filteredStockByPdu.map((p) => {
        const values: Record<string, number> = {};
        for (const sku of activeSkus) {
          values[sku] =
            unit === 'karton'
              ? Number((p.bySkuKarton[sku] || 0).toFixed(2))
              : Math.round(p.bySkuPcs[sku] || 0);
        }
        return {
          label: p.shortName,
          fullLabel: p.nama,
          values,
          meta:
            p.deltaPct !== null
              ? [
                  {
                    label: 'Δ Okt → Nov',
                    value: `${p.deltaPct >= 0 ? '+' : ''}${fmtDec(p.deltaPct, 1)}%`,
                    tone: p.deltaPct < -25 ? 'rose' : p.deltaPct >= 0 ? 'teal' : 'amber',
                  },
                ]
              : undefined,
        };
      }),
    [filteredStockByPdu, activeSkus, unit]
  );

  const avgMonthlySalesBySku: Record<string, number> = useMemo(() => {
    const out: Record<string, number> = {};
    if (metrics.monthly.length > 0) {
      for (const p of metrics.productMix) {
        out[p.kode] = p.realisasiPcs / metrics.monthly.length;
      }
    }
    return out;
  }, [metrics.monthly.length, metrics.productMix]);

  const filteredKetahananItems = useMemo(
    () =>
      metrics.productMix.filter(
        (p) => p.realisasiPcs > 0 && p.stockLatestPcs > 0 && matchedSkuCodes.has(p.kode)
      ),
    [metrics.productMix, matchedSkuCodes]
  );

  const handleResetFilters = () => {
    setSelectedCategory('all');
    setSearchQuery('');
  };

  return (
    <div className="space-y-6">
      {/* Header + 3D/2D Mode Switch */}
      <div className="report-reveal flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Posisi & Konversi Stok 5 PDU
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            Semua satuan mentah distributor diseragamkan otomatis ke PCS & Karton Master PT Herbacore
          </p>
        </div>

        <div className="flex items-center gap-0.5 p-1 bg-surface border border-hairline rounded-xl">
          <button
            type="button"
            onClick={() => setChartView('3d')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              chartView === '3d' ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Box className="w-3.5 h-3.5" /> Menara 3D
          </button>
          <button
            type="button"
            onClick={() => setChartView('2d')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              chartView === '2d' ? 'bg-hero text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" /> Grafik 2D
          </button>
        </div>
      </div>

      {/* Filter Toolbar: Search Input + Herbal Category Segmented Selector */}
      <div
        className="report-reveal bg-surface border border-hairline rounded-2xl p-4 space-y-3"
        style={{ ['--reveal-delay' as string]: '40ms' }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari produk, kode SKU, distributor, atau satuan (mis. Kapsida, K05BT, Parama, PACK)..."
              aria-label="Cari stok produk herbal"
              className="w-full h-10 pl-10 pr-9 rounded-xl bg-canvas border border-hairline text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:bg-surface focus:border-accent-text transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className="p-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-muted absolute right-2 top-1/2 -translate-y-1/2 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Segmented Herbal Category Filter */}
          <div
            className="flex items-center gap-1 p-1 bg-canvas border border-hairline rounded-xl overflow-x-auto shrink-0"
            role="tablist"
            aria-label="Filter kategori produk herbal"
          >
            {HERBAL_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-accent text-on-accent shadow-xs'
                      : 'text-ink-soft hover:text-ink hover:bg-white/70'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Clean Unboxed Filter Summary Metadata */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-divider text-xs text-ink-muted">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">{activeCategoryDef.label}</span>
            <span aria-hidden="true">·</span>
            <span>{activeCategoryDef.desc}</span>
            <span aria-hidden="true">·</span>
            <span className="font-num text-accent-text font-medium">
              {conversionCards.length} kartu stok cocok ({kpiTotals.skuCount} SKU)
            </span>
          </div>

          {isFiltered && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent-text hover:text-ink transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Filter
            </button>
          )}
        </div>
      </div>

      {/* Top Animated KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="report-reveal report-hero-shimmer report-card-3d-subtle bg-hero text-white rounded-2xl p-5">
          <p className="text-xs text-emerald-100/70">
            {isFiltered ? 'Stok Akhir Terfilter' : 'Total Stok Akhir'}
          </p>
          <p className="stat-val-3d font-num text-2xl sm:text-3xl font-bold mt-1.5">
            <AnimatedNumber
              value={unit === 'karton' ? kpiTotals.novKarton : kpiTotals.novPcs}
              formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
            />
            <span className="ml-1.5 text-sm font-medium text-emerald-200/80">{suffix}</span>
          </p>
          <p className="text-[11px] text-emerald-100/60 font-num mt-1">
            {unit === 'karton'
              ? `${fmtInt(kpiTotals.novPcs)} PCS`
              : `${fmtDec(kpiTotals.novKarton, 2)} Ktn`}
          </p>
        </div>

        <div
          className="report-reveal report-card-3d bg-surface border border-hairline rounded-2xl p-5"
          style={{ ['--reveal-delay' as string]: '60ms' }}
        >
          <p className="text-xs text-ink-muted">Stok Bulan Sebelumnya</p>
          <p className="stat-val-3d font-num text-2xl sm:text-3xl font-bold text-ink mt-1.5">
            <AnimatedNumber
              value={unit === 'karton' ? kpiTotals.octKarton : kpiTotals.octPcs}
              formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
            />
            <span className="ml-1.5 text-sm font-medium text-ink-muted">{suffix}</span>
          </p>
          <div className="mt-1 flex items-center gap-1 text-[11px] font-num">
            {kpiTotals.deltaPct !== null ? (
              <>
                {kpiTotals.deltaPct >= 0 ? (
                  <ArrowUpRight className="w-3.5 h-3.5 text-accent-text" />
                ) : (
                  <ArrowDownRight className="w-3.5 h-3.5 text-[#D97706]" />
                )}
                <span className={kpiTotals.deltaPct >= 0 ? 'text-accent-text' : 'text-[#D97706]'}>
                  {kpiTotals.deltaPct >= 0 ? '+' : ''}
                  {fmtDec(kpiTotals.deltaPct, 1)}% perubahan
                </span>
              </>
            ) : (
              <span className="text-ink-muted">—</span>
            )}
          </div>
        </div>

        <div
          className="report-reveal report-card-3d bg-surface border border-hairline rounded-2xl p-5"
          style={{ ['--reveal-delay' as string]: '120ms' }}
        >
          <p className="text-xs text-ink-muted">SKU Terpantau</p>
          <p className="stat-val-3d font-num text-2xl sm:text-3xl font-bold text-ink mt-1.5">
            <AnimatedNumber value={kpiTotals.skuCount} />
          </p>
          <p className="text-[11px] text-ink-muted mt-1">
            {selectedCategory === 'all'
              ? 'Dari 9 Master Produk Aktif'
              : `Dari ${activeCategoryDef.skuCodes.length} SKU seri ${activeCategoryDef.label}`}
          </p>
        </div>

        <div
          className="report-reveal report-card-3d bg-surface border border-hairline rounded-2xl p-5"
          style={{ ['--reveal-delay' as string]: '180ms' }}
        >
          <p className="text-xs text-ink-muted">Distributor Terhubung</p>
          <p className="stat-val-3d font-num text-2xl sm:text-3xl font-bold text-accent-text mt-1.5">
            <AnimatedNumber value={kpiTotals.pduConnected} /> / {metrics.selectedDatasets.length}
          </p>
          <p className="text-[11px] text-ink-muted mt-1">
            {isFiltered ? 'Memiliki stok sesuai filter' : 'Data stok asli Okt–Nov'}
          </p>
        </div>
      </div>

      {/* Stacked Stock 3D / 2D + Okt -> Nov Movement */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div
          className="report-reveal lg:col-span-7 flex flex-col"
          style={{ ['--reveal-delay' as string]: '160ms' }}
        >
          {activeSkus.length === 0 ? (
            <div className="bg-surface rounded-2xl border border-hairline p-10 flex-1 flex flex-col items-center justify-center text-center min-h-[310px]">
              <Package className="w-8 h-8 text-[#94A89E] mb-3" />
              <p className="font-display text-base font-bold text-ink">
                Tidak ada stok produk yang cocok
              </p>
              <p className="text-xs text-ink-muted mt-1 max-w-sm">
                Coba ubah kata kunci pencarian atau pilih kategori produk herbal lain untuk melihat posisi stok.
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-on-accent text-xs font-semibold hover:opacity-90 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Tampilkan Semua Produk
              </button>
            </div>
          ) : chartView === '3d' ? (
            <InteractiveColumn3D
              data={threeData}
              series={threeSeries}
              mode="stacked"
              unitLabel={suffix}
              isDecimal={unit === 'karton'}
              height={280}
              title={`Komposisi Stok SKU 3D (${suffix})`}
              subtitle={
                isFiltered
                  ? `Menampilkan ${activeSkus.length} SKU sesuai filter · klik menara untuk detail`
                  : 'Klik menara 3D PDU untuk mengangkat & melihat porsi tiap SKU'
              }
            />
          ) : (
            <div className="bg-surface rounded-2xl border border-hairline p-6 flex-1">
              <h2 className="font-display text-lg font-bold text-ink">
                Komposisi Stok per Distributor ({suffix})
              </h2>
              <p className="text-xs text-ink-muted mb-4">
                Pecahan SKU akhir di setiap gudang PDU
              </p>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stackedByPdu} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#52655C' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64756D' }} axisLine={false} tickLine={false} tickFormatter={(v) => fmtCompact(v)} />
                    <Tooltip
                      formatter={(v: unknown, name: unknown) => [
                        `${unit === 'karton' ? fmtDec(Number(v), 2) : fmtInt(Number(v))} ${suffix}`,
                        PRODUCT_MAP[String(name)]?.displayName || String(name),
                      ]}
                      contentStyle={{
                        backgroundColor: '#14261E',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#FFFFFF',
                        fontSize: '12px',
                      }}
                    />
                    {activeSkus.map((sku, idx) => (
                      <Bar
                        key={sku}
                        dataKey={sku}
                        stackId="a"
                        fill={PRODUCT_MAP[sku]?.color || '#64748B'}
                        radius={idx === activeSkus.length - 1 ? [6, 6, 0, 0] : [0, 0, 0, 0]}
                        barSize={38}
                        animationDuration={720}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap items-center gap-4 mt-4 pt-3 border-t border-divider">
                {activeSkus.map((sku) => (
                  <span key={sku} className="inline-flex items-center gap-1.5 text-xs text-ink-soft">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: PRODUCT_MAP[sku]?.color || '#64748B' }} />
                    {PRODUCT_MAP[sku]?.displayName || sku}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Oct -> Nov Movement Cards */}
        <div
          className="report-reveal lg:col-span-5 bg-surface rounded-2xl border border-hairline p-6 flex flex-col"
          style={{ ['--reveal-delay' as string]: '220ms' }}
        >
          <h2 className="font-display text-lg font-bold text-ink">
            Perubahan Stok Okt → Nov
          </h2>
          <p className="text-xs text-ink-muted mb-4">
            {isFiltered
              ? `Pergerakan khusus ${activeCategoryDef.label}${normalizedQuery ? ` · "${searchQuery.trim()}"` : ''}`
              : 'Penurunan tajam menandakan butuh pengisian ulang (PO/Selling-In)'}
          </p>
          <div className="space-y-4 flex-1">
            {filteredStockByPdu.map((p, idx) => {
              const delta = p.deltaPct;
              const isDrop = delta !== null && delta < -30;
              const isEmpty = p.octPcs === 0 && p.novPcs === 0;
              return (
                <div key={p.pduId} className={`space-y-1.5 ${isEmpty ? 'opacity-45' : ''}`}>
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                      <span className="font-bold text-ink">{p.nama}</span>
                    </div>
                    <span
                      className={`font-num text-xs font-bold ${
                        isEmpty
                          ? 'text-ink-muted'
                          : isDrop
                          ? 'text-[#DC2626]'
                          : delta !== null && delta >= 0
                          ? 'text-accent-text'
                          : 'text-[#D97706]'
                      }`}
                    >
                      {delta !== null ? `${delta >= 0 ? '+' : ''}${fmtDec(delta, 1)}%` : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-ink-soft font-num">
                    <span>
                      Okt: {unit === 'karton' ? `${fmtDec(p.octKarton, 1)} Ktn` : `${fmtInt(p.octPcs)} PCS`}
                    </span>
                    <span className="font-semibold text-ink">
                      Nov: {unit === 'karton' ? `${fmtDec(p.novKarton, 1)} Ktn` : `${fmtInt(p.novPcs)} PCS`}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-surface-muted overflow-hidden flex">
                    <div
                      className="report-bar-grow h-full rounded-full"
                      style={{
                        width: isEmpty
                          ? '0%'
                          : `${Math.max(
                              6,
                              Math.min(100, p.octPcs > 0 ? (p.novPcs / Math.max(p.octPcs, p.novPcs)) * 100 : 100)
                            )}%`,
                        backgroundColor: isDrop ? '#DC2626' : p.color,
                        ['--reveal-delay' as string]: `${240 + idx * 80}ms`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Ketahanan Stok (Est. Bulan Stok) if Sales Velocity Exists */}
      {filteredKetahananItems.length > 0 && (
        <div
          className="report-reveal bg-surface rounded-2xl border border-hairline p-6"
          style={{ ['--reveal-delay' as string]: '260ms' }}
        >
          <h2 className="font-display text-lg font-bold text-ink mb-1">
            Estimasi Ketahanan Stok per SKU
          </h2>
          <p className="text-xs text-ink-muted mb-4">
            Dihitung dari stok akhir dibagi rata-rata penjualan bulanan yang terdata
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {filteredKetahananItems.map((p) => {
              const avg = avgMonthlySalesBySku[p.kode] || 0;
              const monthsCover = avg > 0 ? p.stockLatestPcs / avg : 0;
              const low = monthsCover < 0.7;
              return (
                <div
                  key={p.kode}
                  className={`report-card-3d rounded-xl border p-4 ${
                    low
                      ? 'bg-[#FEF2F2] border-[#FCA5A5] dark:bg-red-950/35 dark:border-red-500/45'
                      : 'bg-surface-soft border-hairline'
                  }`}
                >
                  <p className="text-xs font-semibold text-ink-soft">
                    {p.displayName} <span className="text-ink-muted font-normal">· {getSkuCategoryLabel(p.kode)}</span>
                  </p>
                  <p className={`stat-val-3d font-num text-2xl font-bold mt-1 ${low ? 'text-[#DC2626]' : 'text-accent-text'}`}>
                    {fmtDec(monthsCover, 1)} <span className="text-xs font-medium">bulan</span>
                  </p>
                  <p className="text-[11px] text-ink-muted font-num mt-1">
                    Stok {fmtInt(p.stockLatestPcs)} PCS · Rata-rata {fmtInt(avg)}/bln
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Automated Stock Reconciliation & Retur/Rusak/ED Audit Panel */}
      <StockReconciliationPanel metrics={metrics} />

      {/* Visual Unit Conversion Cards (NO TABLE!) */}
      <div
        className="report-reveal bg-surface rounded-2xl border border-hairline p-6"
        style={{ ['--reveal-delay' as string]: '300ms' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-accent-text" />
            <h2 className="font-display text-lg font-bold text-ink">
              Kartu Konversi Satuan Asli → Standar
            </h2>
          </div>
          <span className="text-xs text-ink-muted font-num">
            {conversionCards.length} item ditampilkan
          </span>
        </div>
        <p className="text-xs text-ink-muted mb-4">
          Transparansi penyeragaman satuan dari file asli tiap distributor
        </p>

        {conversionCards.length === 0 ? (
          <div className="rounded-xl border border-dashed border-hairline bg-surface-soft py-10 px-4 text-center">
            <p className="text-sm font-semibold text-ink">
              Barang tidak ditemukan untuk filter ini
            </p>
            <p className="text-xs text-ink-muted mt-1">
              Tidak ada SKU di kategori {activeCategoryDef.label} yang cocok dengan kata kunci &ldquo;{searchQuery.trim()}&rdquo;.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-hero text-white text-xs font-semibold hover:bg-hero-soft transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Filter
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {conversionCards.map((c, idx) => (
              <div
                key={`${c.pduId}-${c.kodeProduk}-${idx}`}
                className="report-card-3d rounded-xl border border-hairline bg-surface-soft p-3.5"
              >
                <div className="flex items-center justify-between text-[11px] text-ink-soft">
                  <span className="font-bold text-ink">{c.pduName}</span>
                  <span className="tabular-nums">
                    {c.categoryLabel} · {c.bulan.slice(0, 3)}
                  </span>
                </div>
                <p className="text-xs font-semibold text-ink-soft mt-1 truncate" title={c.prodFullName}>
                  {c.prodName}
                  <span className="ml-1.5 font-num text-[10px] text-ink-muted font-normal">
                    {c.kodeProduk}
                  </span>
                </p>
                <div className="mt-2.5 pt-2.5 border-t border-divider flex items-center justify-between gap-2">
                  <div className="text-[11px] text-ink-muted font-num">
                    {fmtInt(c.qtyAsli)} {c.satuanAsli}
                    {c.konversiPcs > 1 && <span className="ml-1">(×{c.konversiPcs})</span>}
                  </div>
                  <div className="text-right">
                    <span className="stat-val-3d font-num text-sm font-bold text-accent-text">
                      {unit === 'karton' ? `${fmtDec(c.karton, 2)} Ktn` : `${fmtInt(c.qtyPcs)} PCS`}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
