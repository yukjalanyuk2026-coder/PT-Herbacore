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
import { Award, Layers, Box, BarChart3, Search, X, LayoutGrid, FolderKanban } from 'lucide-react';
import { CombinedViewMetrics } from '../lib/analytics';
import { DisplayUnit } from '../types/data';
import {
  HERBAL_CATEGORIES,
  HerbalCategoryId,
  PRODUCT_MASTER,
  getSkuCategoryLabel,
} from '../data/masterData';
import { fmtCompact, fmtDec, fmtInt, fmtPct, fmtRupiahCompact, unitSuffix } from '../lib/format';
import { AnimatedNumber } from './Chart3DVisuals';
import InteractiveColumn3D, { Column3DDatum, Column3DSeries } from './InteractiveColumn3D';

interface ProductSalesViewProps {
  metrics: CombinedViewMetrics;
  unit: DisplayUnit;
}

export default function ProductSalesView({ metrics, unit }: ProductSalesViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<HerbalCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [groupByCategory, setGroupByCategory] = useState(true);
  const [chartView, setChartView] = useState<'3d' | '2d'>('3d');
  const suffix = unitSuffix(unit);

  const activeCategoryDef =
    HERBAL_CATEGORIES.find((c) => c.id === selectedCategory) || HERBAL_CATEGORIES[0];

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredProducts = useMemo(() => {
    const allowed = new Set(activeCategoryDef.skuCodes);
    return PRODUCT_MASTER.filter((p) => {
      if (!allowed.has(p.kode)) return false;
      if (!normalizedQuery) return true;
      const haystack = [
        p.kode,
        p.shortCode,
        p.nama,
        p.displayName,
        p.satuan1,
        p.satuan2,
        getSkuCategoryLabel(p.kode),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [activeCategoryDef, normalizedQuery]);

  const filteredSkuSet = useMemo(
    () => new Set(filteredProducts.map((p) => p.kode)),
    [filteredProducts]
  );

  const groupedProductSections = useMemo(() => {
    const categories = HERBAL_CATEGORIES.filter((c) => c.id !== 'all');
    return categories
      .map((cat) => {
        const items = filteredProducts.filter((p) => cat.skuCodes.includes(p.kode));
        return { category: cat, items };
      })
      .filter((sec) => sec.items.length > 0);
  }, [filteredProducts]);

  const siByProd = useMemo(() => {
    const map = new Map<string, { karton: number; netto: number }>();
    for (const s of metrics.sellingInMonthlyAgg) {
      const prev = map.get(s.kodeProduk) || { karton: 0, netto: 0 };
      prev.karton += s.karton;
      prev.netto += s.netto;
      map.set(s.kodeProduk, prev);
    }
    return map;
  }, [metrics.sellingInMonthlyAgg]);

  const monthlyProdKeys = useMemo(() => {
    return Array.from(
      new Set(metrics.monthly.flatMap((m) => Object.keys(m.byProductPcs)))
    ).filter((k) => filteredSkuSet.has(k));
  }, [metrics.monthly, filteredSkuSet]);

  const monthlyStackData = useMemo(() => {
    return metrics.monthly.map((m) => {
      const row: Record<string, string | number> = { bulan: m.bulan.slice(0, 3) };
      for (const k of monthlyProdKeys) {
        row[k] = unit === 'karton' ? m.byProductKarton[k] || 0 : m.byProductPcs[k] || 0;
      }
      return row;
    });
  }, [metrics.monthly, monthlyProdKeys, unit]);

  const threeSeries: Column3DSeries[] = useMemo(
    () =>
      monthlyProdKeys.map((kode) => ({
        key: kode,
        label: PRODUCT_MASTER.find((p) => p.kode === kode)?.displayName || kode,
        color: PRODUCT_MASTER.find((p) => p.kode === kode)?.color || '#0F766E',
      })),
    [monthlyProdKeys]
  );

  const threeData: Column3DDatum[] = useMemo(
    () =>
      metrics.monthly.map((m) => {
        const values: Record<string, number> = {};
        for (const k of monthlyProdKeys) {
          values[k] = unit === 'karton' ? m.byProductKarton[k] || 0 : m.byProductPcs[k] || 0;
        }
        return {
          label: m.bulan.slice(0, 3),
          fullLabel: m.bulan,
          values,
          meta: [{ label: 'Outlet Order', value: fmtInt(m.outletOrder), tone: 'slate' }],
        };
      }),
    [metrics.monthly, monthlyProdKeys, unit]
  );

  const categorySummary = useMemo(() => {
    const allRealPcs = metrics.productMix.reduce((a, b) => a + b.realisasiPcs, 0);
    const items = metrics.productMix.filter((m) => filteredSkuSet.has(m.kode));
    const realisasiPcs = items.reduce((a, b) => a + b.realisasiPcs, 0);
    const realisasiKarton = Number(items.reduce((a, b) => a + b.realisasiKarton, 0).toFixed(2));
    const stockPcs = items.reduce((a, b) => a + b.stockLatestPcs, 0);
    const stockKarton = Number(items.reduce((a, b) => a + b.stockLatestKarton, 0).toFixed(2));
    const sellingInNetto = filteredProducts.reduce(
      (sum, p) => sum + (siByProd.get(p.kode)?.netto || 0),
      0
    );
    const sharePct = allRealPcs > 0 ? (realisasiPcs / allRealPcs) * 100 : null;
    const activeSkuCount = items.filter((m) => m.realisasiPcs > 0 || m.stockLatestPcs > 0).length;
    const topSku = [...items].sort((a, b) => b.realisasiPcs - a.realisasiPcs)[0];

    return {
      realisasiPcs,
      realisasiKarton,
      stockPcs,
      stockKarton,
      sellingInNetto,
      sharePct,
      activeSkuCount,
      topSku: topSku && topSku.realisasiPcs > 0 ? topSku : null,
    };
  }, [metrics.productMix, filteredSkuSet, filteredProducts, siByProd]);

  const maxSalesmanPcs = Math.max(1, ...metrics.salesmen.map((s) => s.totalPcs));
  const hasMonthlySalesInCategory = monthlyProdKeys.length > 0 && monthlyStackData.length > 0;

  return (
    <div className="space-y-6">
      <div className="report-reveal flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Penjualan Produk &amp; Sales
          </h1>
          <p className="text-sm text-ink-muted mt-1">{activeCategoryDef.desc}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Herbal Category Segmented Filter */}
          <div
            role="group"
            aria-label="Filter kategori produk unggulan"
            className="flex flex-wrap items-center gap-1 p-1 bg-surface border border-hairline rounded-xl max-w-full"
          >
            {HERBAL_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'bg-hero text-white' : 'text-ink-soft hover:text-ink'
                  }`}
                >
                  {cat.label}
                  <span className={`ml-1 font-num text-[10px] ${active ? 'text-emerald-200' : 'text-[#84958D]'}`}>
                    ({cat.skuCodes.length})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-0.5 p-1 bg-surface border border-hairline rounded-xl">
            <button
              type="button"
              onClick={() => setChartView('3d')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                chartView === '3d' ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Box className="w-3.5 h-3.5" /> 3D
            </button>
            <button
              type="button"
              onClick={() => setChartView('2d')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                chartView === '2d' ? 'bg-hero text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> 2D
            </button>
          </div>
        </div>
      </div>

      {/* Live Search & Grouping Toolbar */}
      <div className="report-reveal flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface rounded-2xl border border-hairline p-3 sm:px-4">
        <div className="relative flex-1 max-w-lg">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama produk, kode SKU, kategori, atau satuan (mis. Kapsida, K05BT, Salep, PACK)..."
            aria-label="Cari produk herbal"
            className="w-full h-10 pl-10 pr-9 rounded-xl bg-canvas border border-hairline text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:bg-surface focus:border-accent-text transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Hapus pencarian"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
          <span className="text-xs text-ink-muted font-num">
            Menampilkan <strong className="text-ink">{filteredProducts.length}</strong>/{PRODUCT_MASTER.length} SKU
          </span>
          <div className="flex items-center gap-0.5 p-1 bg-canvas rounded-xl">
            <button
              type="button"
              onClick={() => setGroupByCategory(true)}
              aria-pressed={groupByCategory}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                groupByCategory
                  ? 'bg-accent text-on-accent shadow-xs'
                  : 'text-ink-soft hover:text-ink'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5" />
              Per Kategori
            </button>
            <button
              type="button"
              onClick={() => setGroupByCategory(false)}
              aria-pressed={!groupByCategory}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                !groupByCategory
                  ? 'bg-hero text-white shadow-xs'
                  : 'text-ink-soft hover:text-ink'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Tampilan Rata
            </button>
          </div>
        </div>
      </div>

      {/* Animated Category Performance KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="report-reveal report-card-3d bg-surface rounded-xl border border-hairline p-4">
          <p className="text-xs text-ink-muted">
            Realisasi {selectedCategory === 'all' ? 'Semua' : activeCategoryDef.label}
          </p>
          <p className="stat-val-3d font-num text-2xl font-bold text-ink mt-1">
            {categorySummary.realisasiPcs > 0 ? (
              <AnimatedNumber
                value={unit === 'karton' ? categorySummary.realisasiKarton : categorySummary.realisasiPcs}
                formatter={(v) => (unit === 'karton' ? `${fmtDec(v, 1)} Ktn` : fmtCompact(v))}
              />
            ) : (
              '—'
            )}
          </p>
          <p className="text-[11px] text-accent-text font-medium mt-0.5 tabular-nums">
            {categorySummary.sharePct !== null
              ? `${fmtPct(categorySummary.sharePct, 1)} dari total penjualan`
              : 'Belum ada transaksi'}
          </p>
        </div>

        <div
          className="report-reveal report-card-3d bg-surface rounded-xl border border-hairline p-4"
          style={{ ['--reveal-delay' as string]: '60ms' }}
        >
          <p className="text-xs text-ink-muted">Stok Akhir Terbaru</p>
          <p className="stat-val-3d font-num text-2xl font-bold text-accent-text mt-1">
            {categorySummary.stockPcs > 0 ? (
              <AnimatedNumber
                value={unit === 'karton' ? categorySummary.stockKarton : categorySummary.stockPcs}
                formatter={(v) => (unit === 'karton' ? `${fmtDec(v, 1)} Ktn` : fmtCompact(v))}
              />
            ) : (
              '—'
            )}
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5">
            {categorySummary.activeSkuCount}/{filteredProducts.length} SKU memiliki pergerakan
          </p>
        </div>

        <div
          className="report-reveal report-card-3d bg-surface rounded-xl border border-hairline p-4"
          style={{ ['--reveal-delay' as string]: '120ms' }}
        >
          <p className="text-xs text-ink-muted">Nilai Pembelian Distributor</p>
          <p className="stat-val-3d font-num text-2xl font-bold text-ink mt-1">
            {categorySummary.sellingInNetto > 0 ? (
              <AnimatedNumber value={categorySummary.sellingInNetto} formatter={(v) => fmtRupiahCompact(v)} />
            ) : (
              '—'
            )}
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5">
            {selectedCategory === 'all' ? 'Gabungan 9 produk resmi' : `Khusus seri ${activeCategoryDef.label}`}
          </p>
        </div>

        <div
          className="report-reveal report-card-3d bg-surface rounded-xl border border-hairline p-4"
          style={{ ['--reveal-delay' as string]: '180ms' }}
        >
          <p className="text-xs text-ink-muted">Produk Terlaris</p>
          <p className="stat-val-3d font-display text-lg font-bold text-ink mt-1 truncate">
            {categorySummary.topSku ? categorySummary.topSku.displayName : 'Belum tercatat'}
          </p>
          <p className="text-[11px] text-[#D97706] font-medium mt-1 tabular-nums">
            {categorySummary.topSku
              ? unit === 'karton'
                ? `${fmtDec(categorySummary.topSku.realisasiKarton, 1)} Ktn terjual`
                : `${fmtCompact(categorySummary.topSku.realisasiPcs)} PCS terjual`
              : 'Upload Excel transaksi PDU'}
          </p>
        </div>
      </div>

      {/* Product Monthly Trend (3D / 2D) + Salesman Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div
          className="report-reveal lg:col-span-7 flex flex-col"
          style={{ ['--reveal-delay' as string]: '160ms' }}
        >
          {hasMonthlySalesInCategory ? (
            chartView === '3d' ? (
              <InteractiveColumn3D
                data={threeData}
                series={threeSeries}
                mode="stacked"
                unitLabel={suffix}
                isDecimal={unit === 'karton'}
                height={280}
                title={`Penjualan ${selectedCategory === 'all' ? 'Semua Produk' : activeCategoryDef.label} 3D (${suffix})`}
                subtitle="Klik menara bulan untuk melihat kontribusi & SKU terlaris"
              />
            ) : (
              <div className="bg-surface rounded-2xl border border-hairline p-6 flex-1">
                <h2 className="font-display text-lg font-bold text-ink">
                  Tren Penjualan {selectedCategory === 'all' ? 'per Produk' : activeCategoryDef.label} ({suffix})
                </h2>
                <p className="text-xs text-ink-muted mb-4">
                  {selectedCategory === 'all'
                    ? 'Kontribusi bulanan masing-masing SKU'
                    : `Performa bulanan khusus kategori ${activeCategoryDef.label}`}
                </p>
                <div className="h-[270px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthlyStackData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                      <XAxis dataKey="bulan" tick={{ fontSize: 12, fill: '#52655C' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#64756D' }} axisLine={false} tickLine={false} tickFormatter={(v) => fmtCompact(v)} />
                      <Tooltip
                        formatter={(v: unknown, name: unknown) => [
                          `${unit === 'karton' ? fmtDec(Number(v), 2) : fmtInt(Number(v))} ${suffix}`,
                          PRODUCT_MASTER.find((p) => p.kode === String(name))?.displayName || String(name),
                        ]}
                        contentStyle={{
                          backgroundColor: '#14261E',
                          border: 'none',
                          borderRadius: '8px',
                          color: '#FFFFFF',
                          fontSize: '12px',
                        }}
                      />
                      {monthlyProdKeys.map((kode, idx) => {
                        const color = PRODUCT_MASTER.find((p) => p.kode === kode)?.color || '#0F766E';
                        return (
                          <Bar
                            key={kode}
                            dataKey={kode}
                            stackId="prod"
                            fill={color}
                            radius={idx === monthlyProdKeys.length - 1 ? [6, 6, 0, 0] : [0, 0, 0, 0]}
                            barSize={32}
                            animationDuration={720}
                          />
                        );
                      })}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex flex-wrap items-center gap-4 mt-4 pt-3 border-t border-divider">
                  {monthlyProdKeys.map((kode) => {
                    const p = PRODUCT_MASTER.find((x) => x.kode === kode);
                    return (
                      <span key={kode} className="inline-flex items-center gap-1.5 text-xs text-ink-soft">
                        <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: p?.color || '#0F766E' }} />
                        {p?.displayName || kode}
                      </span>
                    );
                  })}
                </div>
              </div>
            )
          ) : (
            <div className="bg-surface rounded-2xl border border-hairline p-6 h-[290px] flex flex-col items-center justify-center text-center px-6">
              <p className="text-sm font-semibold text-ink">
                Belum ada transaksi bulanan untuk kategori {activeCategoryDef.label}
              </p>
              <p className="text-xs text-ink-muted mt-1 max-w-sm">
                Upload file Excel transaksi PDU yang memuat varian {activeCategoryDef.label} untuk menampilkan tren penjualannya.
              </p>
            </div>
          )}
        </div>

        {/* Animated Salesman Leaderboard */}
        <div
          className="report-reveal lg:col-span-5 bg-surface rounded-2xl border border-hairline p-6"
          style={{ ['--reveal-delay' as string]: '220ms' }}
        >
          <div className="flex items-center gap-2 mb-1">
            <Award className="w-4 h-4 text-accent-text" />
            <h2 className="font-display text-lg font-bold text-ink">Peringkat Sales</h2>
          </div>
          <p className="text-xs text-ink-muted mb-4">
            {selectedCategory === 'all'
              ? 'Berdasarkan total volume & jumlah outlet aktif'
              : 'Total volume seluruh kategori & jumlah outlet aktif'}
          </p>

          {metrics.salesmen.length > 0 ? (
            <div className="space-y-3.5">
              {metrics.salesmen.slice(0, 8).map((s, idx) => (
                <div key={s.sales} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-num font-bold text-ink-muted w-4 shrink-0">{idx + 1}.</span>
                      <span className="font-bold text-ink truncate">{s.sales}</span>
                      <span className="text-[10px] text-ink-muted shrink-0">{s.outletCount} outlet</span>
                    </div>
                    <span className="font-num font-bold text-ink shrink-0">
                      {unit === 'karton' ? `${fmtDec(s.totalKarton, 1)} Ktn` : fmtCompact(s.totalPcs)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-surface-muted overflow-hidden ml-6">
                    <div
                      className="report-bar-grow h-full rounded-full"
                      style={{
                        width: `${Math.max(5, (s.totalPcs / maxSalesmanPcs) * 100)}%`,
                        backgroundColor: idx === 0 ? '#14261E' : idx < 3 ? '#0F766E' : '#64748B',
                        ['--reveal-delay' as string]: `${220 + idx * 70}ms`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="h-[220px] flex items-center justify-center text-sm text-ink-muted">
              Upload file transaksi untuk melihat peringkat salesman.
            </div>
          )}
        </div>
      </div>

      {/* Master SKUs Infographic Grid (NO TABLE!) */}
      <div
        className="report-reveal bg-surface rounded-2xl border border-hairline p-6"
        style={{ ['--reveal-delay' as string]: '260ms' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-accent-text" />
            <h2 className="font-display text-lg font-bold text-ink">
              {selectedCategory === 'all'
                ? 'Master 9 Produk PT Herbacore'
                : `Varian Kategori ${activeCategoryDef.label} (${filteredProducts.length} SKU)`}
            </h2>
          </div>
          {(selectedCategory !== 'all' || normalizedQuery) && (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('all');
                setSearchQuery('');
              }}
              className="text-xs font-semibold text-accent-text hover:text-ink transition-colors cursor-pointer"
            >
              Reset filter & tampilkan 9 SKU
            </button>
          )}
        </div>
        <p className="text-xs text-ink-muted mb-5">
          Acuan resmi konversi isi karton & posisi stok/penjualan gabungan
          {groupByCategory && selectedCategory === 'all' ? ' · dikelompokkan berdasarkan kategori produk' : ''}
        </p>

        {filteredProducts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-hairline bg-surface-soft py-10 px-4 text-center space-y-2">
            <p className="text-sm font-semibold text-ink">
              Tidak ada produk yang cocok dengan pencarian &ldquo;{searchQuery}&rdquo;
            </p>
            <p className="text-xs text-ink-muted">
              Coba kata kunci lain seperti Kapsida, Nitasan, Ambesir, Salep, atau kode SKU (mis. K05BT).
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
              }}
              className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-accent text-on-accent text-xs font-semibold cursor-pointer"
            >
              Reset Pencarian
            </button>
          </div>
        ) : groupByCategory && selectedCategory === 'all' ? (
          <div className="space-y-6">
            {groupedProductSections.map(({ category, items }) => {
              const catMix = metrics.productMix.filter((m) =>
                items.some((p) => p.kode === m.kode)
              );
              const catRealPcs = catMix.reduce((a, b) => a + b.realisasiPcs, 0);
              const catRealKtn = catMix.reduce((a, b) => a + b.realisasiKarton, 0);
              const catStockPcs = catMix.reduce((a, b) => a + b.stockLatestPcs, 0);
              const catStockKtn = catMix.reduce((a, b) => a + b.stockLatestKarton, 0);
              const catSiNetto = items.reduce(
                (sum, p) => sum + (siByProd.get(p.kode)?.netto || 0),
                0
              );
              return (
                <div key={category.id} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-divider">
                    <div>
                      <h3 className="font-display text-sm sm:text-base font-bold text-ink flex items-center gap-2">
                        <span>{category.label}</span>
                        <span className="font-num text-[11px] font-semibold text-accent-text">
                          {items.length} SKU
                        </span>
                      </h3>
                      <p className="text-[11px] text-ink-muted">{category.desc}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-[11px] font-num">
                      <span className="text-ink-muted">
                        Realisasi:{' '}
                        <strong className="text-ink">
                          {catRealPcs > 0
                            ? unit === 'karton'
                              ? `${fmtDec(catRealKtn, 1)} Ktn`
                              : `${fmtCompact(catRealPcs)} PCS`
                            : '—'}
                        </strong>
                      </span>
                      <span className="text-ink-muted">
                        Stok:{' '}
                        <strong className="text-accent-text">
                          {catStockPcs > 0
                            ? unit === 'karton'
                              ? `${fmtDec(catStockKtn, 1)} Ktn`
                              : `${fmtCompact(catStockPcs)} PCS`
                            : '—'}
                        </strong>
                      </span>
                      {catSiNetto > 0 && (
                        <span className="text-ink-muted">
                          SI: <strong className="text-ink">{fmtRupiahCompact(catSiNetto)}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {items.map((p) => {
                      const mix = metrics.productMix.find((m) => m.kode === p.kode);
                      const si = siByProd.get(p.kode);
                      return (
                        <div
                          key={p.kode}
                          className="report-card-3d rounded-xl border border-hairline bg-surface-soft p-4 flex flex-col justify-between gap-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: p.color }}
                                />
                                <span className="font-num text-xs font-bold text-ink-muted">
                                  {p.kode}
                                </span>
                                <span className="text-[10px] font-medium text-[#84958D]">
                                  · {p.shortCode}
                                </span>
                              </div>
                              <h4 className="text-sm font-bold text-ink mt-1">{p.displayName}</h4>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-[10px] text-ink-muted">Isi per Karton</p>
                              <p className="font-num text-sm font-bold text-ink">{p.isiKarton}</p>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-divider text-xs">
                            <div>
                              <p className="text-[10px] text-ink-muted">Realisasi</p>
                              <p className="font-num font-bold text-ink">
                                {mix && mix.realisasiPcs > 0
                                  ? unit === 'karton'
                                    ? fmtDec(mix.realisasiKarton, 1)
                                    : fmtCompact(mix.realisasiPcs)
                                  : '—'}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-ink-muted">Stok Akhir</p>
                              <p className="font-num font-bold text-accent-text">
                                {mix && mix.stockLatestPcs > 0
                                  ? unit === 'karton'
                                    ? fmtDec(mix.stockLatestKarton, 1)
                                    : fmtCompact(mix.stockLatestPcs)
                                  : '—'}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-[10px] text-ink-muted">Selling-In</p>
                              <p className="font-num font-bold text-ink">
                                {si && si.netto > 0
                                  ? fmtRupiahCompact(si.netto).replace('Rp ', '')
                                  : '—'}
                              </p>
                            </div>
                          </div>

                          <p className="text-[10px] text-ink-muted">
                            Satuan: {p.satuan1} · {p.satuan2}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredProducts.map((p) => {
              const mix = metrics.productMix.find((m) => m.kode === p.kode);
              const si = siByProd.get(p.kode);
              return (
                <div
                  key={p.kode}
                  className="report-card-3d rounded-xl border border-hairline bg-surface-soft p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                        <span className="font-num text-xs font-bold text-ink-muted">{p.kode}</span>
                        <span className="text-[10px] font-medium text-[#84958D]">
                          · {getSkuCategoryLabel(p.kode)}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-ink mt-1">{p.displayName}</h3>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[10px] text-ink-muted">Isi per Karton</p>
                      <p className="font-num text-sm font-bold text-ink">{p.isiKarton}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-divider text-xs">
                    <div>
                      <p className="text-[10px] text-ink-muted">Realisasi</p>
                      <p className="font-num font-bold text-ink">
                        {mix && mix.realisasiPcs > 0
                          ? unit === 'karton'
                            ? fmtDec(mix.realisasiKarton, 1)
                            : fmtCompact(mix.realisasiPcs)
                          : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-ink-muted">Stok Akhir</p>
                      <p className="font-num font-bold text-accent-text">
                        {mix && mix.stockLatestPcs > 0
                          ? unit === 'karton'
                            ? fmtDec(mix.stockLatestKarton, 1)
                            : fmtCompact(mix.stockLatestPcs)
                          : '—'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] text-ink-muted">Selling-In</p>
                      <p className="font-num font-bold text-ink">
                        {si && si.netto > 0 ? fmtRupiahCompact(si.netto).replace('Rp ', '') : '—'}
                      </p>
                    </div>
                  </div>

                  <p className="text-[10px] text-ink-muted">
                    Satuan: {p.satuan1} · {p.satuan2}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
