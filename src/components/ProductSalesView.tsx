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
import { Award, Layers, Box, BarChart3 } from 'lucide-react';
import { CombinedViewMetrics } from '../lib/analytics';
import { DisplayUnit } from '../types/data';
import { PRODUCT_MASTER } from '../data/masterData';
import { fmtCompact, fmtDec, fmtInt, fmtPct, fmtRupiahCompact, unitSuffix } from '../lib/format';
import { AnimatedNumber } from './Chart3DVisuals';
import ThreeBarChart3D, { ThreeBarDatum, ThreeBarSeries } from './ThreeBarChart3D';

interface ProductSalesViewProps {
  metrics: CombinedViewMetrics;
  unit: DisplayUnit;
}

type HerbalCategoryId = 'all' | 'kapsida' | 'nitasan' | 'ambesir' | 'salep-velpo';

interface HerbalCategoryDef {
  id: HerbalCategoryId;
  label: string;
  desc: string;
  skuCodes: string[];
}

const HERBAL_CATEGORIES: HerbalCategoryDef[] = [
  {
    id: 'all',
    label: 'Semua Produk',
    desc: 'Seluruh 9 SKU Master PT Herbacore',
    skuCodes: PRODUCT_MASTER.map((p) => p.kode),
  },
  {
    id: 'kapsida',
    label: 'Kapsida',
    desc: 'Seri pembersih darah & kesehatan kulit',
    skuCodes: ['K05BT', 'K09BL', 'K09BT60'],
  },
  {
    id: 'nitasan',
    label: 'Nitasan',
    desc: 'Seri kesehatan wanita & vitalitas',
    skuCodes: ['H01BS', 'H14BT50'],
  },
  {
    id: 'ambesir',
    label: 'Ambesir',
    desc: 'Seri perawatan wasir herbal',
    skuCodes: ['K08BT12', 'K08BT24'],
  },
  {
    id: 'salep-velpo',
    label: 'Salep & Velpo',
    desc: 'Perawatan kulit topikal & varian khusus',
    skuCodes: ['K07POT7', 'K04BT'],
  },
];

function getSkuCategoryLabel(kode: string): string {
  const found = HERBAL_CATEGORIES.find((c) => c.id !== 'all' && c.skuCodes.includes(kode));
  return found ? found.label : 'Lainnya';
}

export default function ProductSalesView({ metrics, unit }: ProductSalesViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<HerbalCategoryId>('all');
  const [chartView, setChartView] = useState<'3d' | '2d'>('3d');
  const suffix = unitSuffix(unit);

  const activeCategoryDef =
    HERBAL_CATEGORIES.find((c) => c.id === selectedCategory) || HERBAL_CATEGORIES[0];

  const filteredProducts = useMemo(() => {
    const allowed = new Set(activeCategoryDef.skuCodes);
    return PRODUCT_MASTER.filter((p) => allowed.has(p.kode));
  }, [activeCategoryDef]);

  const filteredSkuSet = useMemo(
    () => new Set(filteredProducts.map((p) => p.kode)),
    [filteredProducts]
  );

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

  const threeSeries: ThreeBarSeries[] = useMemo(
    () =>
      monthlyProdKeys.map((kode) => ({
        key: kode,
        label: PRODUCT_MASTER.find((p) => p.kode === kode)?.displayName || kode,
        color: PRODUCT_MASTER.find((p) => p.kode === kode)?.color || '#14B8A6',
      })),
    [monthlyProdKeys]
  );

  const threeData: ThreeBarDatum[] = useMemo(
    () =>
      metrics.monthly.map((m) => {
        const values: Record<string, number> = {};
        for (const k of monthlyProdKeys) {
          values[k] = unit === 'karton' ? m.byProductKarton[k] || 0 : m.byProductPcs[k] || 0;
        }
        return { label: m.bulan.slice(0, 3), fullLabel: m.bulan, values };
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
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#14261E]">
            Performa Produk & Salesman
          </h1>
          <p className="text-sm text-[#64756D] mt-1">{activeCategoryDef.desc}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Herbal Category Segmented Filter */}
          <div
            role="group"
            aria-label="Filter kategori herbal unggulan"
            className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E2E8E5] rounded-xl max-w-full"
          >
            {HERBAL_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'bg-[#14261E] text-white' : 'text-[#52655C] hover:text-[#14261E]'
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

          <div className="flex items-center gap-0.5 p-1 bg-white border border-[#E2E8E5] rounded-xl">
            <button
              type="button"
              onClick={() => setChartView('3d')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                chartView === '3d' ? 'bg-[#0F766E] text-white' : 'text-[#64756D] hover:text-[#14261E]'
              }`}
            >
              <Box className="w-3.5 h-3.5" /> 3D
            </button>
            <button
              type="button"
              onClick={() => setChartView('2d')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                chartView === '2d' ? 'bg-[#14261E] text-white' : 'text-[#64756D] hover:text-[#14261E]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> 2D
            </button>
          </div>
        </div>
      </div>

      {/* Animated Category Performance KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="report-reveal report-card-3d bg-white rounded-xl border border-[#E2E8E5] p-4">
          <p className="text-xs text-[#64756D]">
            Realisasi {selectedCategory === 'all' ? 'Semua' : activeCategoryDef.label}
          </p>
          <p className="font-num text-2xl font-bold text-[#14261E] mt-1">
            {categorySummary.realisasiPcs > 0 ? (
              <AnimatedNumber
                value={unit === 'karton' ? categorySummary.realisasiKarton : categorySummary.realisasiPcs}
                formatter={(v) => (unit === 'karton' ? `${fmtDec(v, 1)} Ktn` : fmtCompact(v))}
              />
            ) : (
              '—'
            )}
          </p>
          <p className="text-[11px] text-[#0F766E] font-medium mt-0.5 tabular-nums">
            {categorySummary.sharePct !== null
              ? `${fmtPct(categorySummary.sharePct, 1)} dari total penjualan`
              : 'Belum ada transaksi'}
          </p>
        </div>

        <div
          className="report-reveal report-card-3d bg-white rounded-xl border border-[#E2E8E5] p-4"
          style={{ ['--reveal-delay' as string]: '60ms' }}
        >
          <p className="text-xs text-[#64756D]">Stok Akhir Terbaru</p>
          <p className="font-num text-2xl font-bold text-[#0F766E] mt-1">
            {categorySummary.stockPcs > 0 ? (
              <AnimatedNumber
                value={unit === 'karton' ? categorySummary.stockKarton : categorySummary.stockPcs}
                formatter={(v) => (unit === 'karton' ? `${fmtDec(v, 1)} Ktn` : fmtCompact(v))}
              />
            ) : (
              '—'
            )}
          </p>
          <p className="text-[11px] text-[#64756D] mt-0.5">
            {categorySummary.activeSkuCount}/{filteredProducts.length} SKU memiliki pergerakan
          </p>
        </div>

        <div
          className="report-reveal report-card-3d bg-white rounded-xl border border-[#E2E8E5] p-4"
          style={{ ['--reveal-delay' as string]: '120ms' }}
        >
          <p className="text-xs text-[#64756D]">Nilai Selling-In (Netto)</p>
          <p className="font-num text-2xl font-bold text-[#14261E] mt-1">
            {categorySummary.sellingInNetto > 0 ? (
              <AnimatedNumber value={categorySummary.sellingInNetto} formatter={(v) => fmtRupiahCompact(v)} />
            ) : (
              '—'
            )}
          </p>
          <p className="text-[11px] text-[#64756D] mt-0.5">
            {selectedCategory === 'all' ? 'Gabungan 9 SKU resmi' : `Khusus seri ${activeCategoryDef.label}`}
          </p>
        </div>

        <div
          className="report-reveal report-card-3d bg-white rounded-xl border border-[#E2E8E5] p-4"
          style={{ ['--reveal-delay' as string]: '180ms' }}
        >
          <p className="text-xs text-[#64756D]">SKU Andalan</p>
          <p className="font-display text-lg font-bold text-[#14261E] mt-1 truncate">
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
              <ThreeBarChart3D
                data={threeData}
                series={threeSeries}
                mode="stacked"
                unitLabel={suffix}
                isDecimal={unit === 'karton'}
                height={340}
                title={`Menara Penjualan ${selectedCategory === 'all' ? 'Semua Produk' : activeCategoryDef.label} (${suffix})`}
                subtitle="Visualisasi 3D bertumpuk per bulan · geser untuk memutar"
              />
            ) : (
              <div className="bg-white rounded-2xl border border-[#E2E8E5] p-6 flex-1">
                <h2 className="font-display text-lg font-bold text-[#14261E]">
                  Tren Penjualan {selectedCategory === 'all' ? 'per Produk' : activeCategoryDef.label} ({suffix})
                </h2>
                <p className="text-xs text-[#64756D] mb-4">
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
                <div className="flex flex-wrap items-center gap-4 mt-4 pt-3 border-t border-[#EFF3F1]">
                  {monthlyProdKeys.map((kode) => {
                    const p = PRODUCT_MASTER.find((x) => x.kode === kode);
                    return (
                      <span key={kode} className="inline-flex items-center gap-1.5 text-xs text-[#52655C]">
                        <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: p?.color || '#0F766E' }} />
                        {p?.displayName || kode}
                      </span>
                    );
                  })}
                </div>
              </div>
            )
          ) : (
            <div className="bg-white rounded-2xl border border-[#E2E8E5] p-6 h-[290px] flex flex-col items-center justify-center text-center px-6">
              <p className="text-sm font-semibold text-[#14261E]">
                Belum ada transaksi bulanan untuk kategori {activeCategoryDef.label}
              </p>
              <p className="text-xs text-[#64756D] mt-1 max-w-sm">
                Upload file Excel transaksi PDU yang memuat varian {activeCategoryDef.label} untuk menampilkan tren penjualannya.
              </p>
            </div>
          )}
        </div>

        {/* Animated Salesman Leaderboard */}
        <div
          className="report-reveal lg:col-span-5 bg-white rounded-2xl border border-[#E2E8E5] p-6"
          style={{ ['--reveal-delay' as string]: '220ms' }}
        >
          <div className="flex items-center gap-2 mb-1">
            <Award className="w-4 h-4 text-[#0F766E]" />
            <h2 className="font-display text-lg font-bold text-[#14261E]">Peringkat Salesman</h2>
          </div>
          <p className="text-xs text-[#64756D] mb-4">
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
                      <span className="font-num font-bold text-[#64756D] w-4 shrink-0">{idx + 1}.</span>
                      <span className="font-bold text-[#14261E] truncate">{s.sales}</span>
                      <span className="text-[10px] text-[#64756D] shrink-0">{s.outletCount} outlet</span>
                    </div>
                    <span className="font-num font-bold text-[#14261E] shrink-0">
                      {unit === 'karton' ? `${fmtDec(s.totalKarton, 1)} Ktn` : fmtCompact(s.totalPcs)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#EFF3F1] overflow-hidden ml-6">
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
            <div className="h-[220px] flex items-center justify-center text-sm text-[#64756D]">
              Upload file transaksi untuk melihat peringkat salesman.
            </div>
          )}
        </div>
      </div>

      {/* Master SKUs Infographic Grid (NO TABLE!) */}
      <div
        className="report-reveal bg-white rounded-2xl border border-[#E2E8E5] p-6"
        style={{ ['--reveal-delay' as string]: '260ms' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#0F766E]" />
            <h2 className="font-display text-lg font-bold text-[#14261E]">
              {selectedCategory === 'all'
                ? 'Master 9 Produk PT Herbacore'
                : `Varian Kategori ${activeCategoryDef.label} (${filteredProducts.length} SKU)`}
            </h2>
          </div>
          {selectedCategory !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className="text-xs font-semibold text-[#0F766E] hover:text-[#14261E] transition-colors cursor-pointer"
            >
              Tampilkan semua 9 SKU
            </button>
          )}
        </div>
        <p className="text-xs text-[#64756D] mb-5">
          Acuan resmi konversi isi karton & posisi stok/penjualan gabungan
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProducts.map((p) => {
            const mix = metrics.productMix.find((m) => m.kode === p.kode);
            const si = siByProd.get(p.kode);
            return (
              <div
                key={p.kode}
                className="report-card-3d rounded-xl border border-[#E2E8E5] bg-[#FAFCFB] p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                      <span className="font-num text-xs font-bold text-[#64756D]">{p.kode}</span>
                      <span className="text-[10px] font-medium text-[#84958D]">
                        · {getSkuCategoryLabel(p.kode)}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#14261E] mt-1">{p.displayName}</h3>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] text-[#64756D]">Isi / Ktn</p>
                    <p className="font-num text-sm font-bold text-[#14261E]">{p.isiKarton}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#E6ECE9] text-xs">
                  <div>
                    <p className="text-[10px] text-[#64756D]">Realisasi</p>
                    <p className="font-num font-bold text-[#14261E]">
                      {mix && mix.realisasiPcs > 0
                        ? unit === 'karton'
                          ? fmtDec(mix.realisasiKarton, 1)
                          : fmtCompact(mix.realisasiPcs)
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#64756D]">Stok Akhir</p>
                    <p className="font-num font-bold text-[#0F766E]">
                      {mix && mix.stockLatestPcs > 0
                        ? unit === 'karton'
                          ? fmtDec(mix.stockLatestKarton, 1)
                          : fmtCompact(mix.stockLatestPcs)
                        : '—'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-[#64756D]">Selling-In</p>
                    <p className="font-num font-bold text-[#14261E]">
                      {si && si.netto > 0 ? fmtRupiahCompact(si.netto).replace('Rp ', '') : '—'}
                    </p>
                  </div>
                </div>

                <p className="text-[10px] text-[#64756D]">
                  Satuan: {p.satuan1} · {p.satuan2}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
