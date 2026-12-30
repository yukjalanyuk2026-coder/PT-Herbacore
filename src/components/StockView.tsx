import { useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight, Package, Box, BarChart3 } from 'lucide-react';
import { CombinedViewMetrics } from '../lib/analytics';
import { DisplayUnit } from '../types/data';
import { PDU_MAP, PRODUCT_MAP } from '../data/masterData';
import { fmtCompact, fmtDec, fmtInt, unitSuffix } from '../lib/format';
import { AnimatedNumber } from './Chart3DVisuals';
import ThreeBarChart3D, { ThreeBarDatum, ThreeBarSeries } from './ThreeBarChart3D';

interface StockViewProps {
  metrics: CombinedViewMetrics;
  unit: DisplayUnit;
}

export default function StockView({ metrics, unit }: StockViewProps) {
  const [chartView, setChartView] = useState<'3d' | '2d'>('3d');
  const suffix = unitSuffix(unit);

  // Stacked bar data by PDU & SKU (Nov closing stock)
  const activeSkus = Array.from(
    new Set(metrics.stockByPdu.flatMap((p) => Object.keys(p.bySkuPcs)))
  );

  const stackedByPdu = metrics.stockByPdu.map((p) => {
    const row: Record<string, string | number> = { name: p.shortName };
    for (const sku of activeSkus) {
      row[sku] =
        unit === 'karton'
          ? Number((p.bySkuKarton[sku] || 0).toFixed(2))
          : Math.round(p.bySkuPcs[sku] || 0);
    }
    return row;
  });

  const threeSeries: ThreeBarSeries[] = activeSkus.map((sku) => ({
    key: sku,
    label: PRODUCT_MAP[sku]?.displayName || sku,
    color: PRODUCT_MAP[sku]?.color || '#14B8A6',
  }));

  const threeData: ThreeBarDatum[] = metrics.stockByPdu.map((p) => {
    const values: Record<string, number> = {};
    for (const sku of activeSkus) {
      values[sku] =
        unit === 'karton'
          ? Number((p.bySkuKarton[sku] || 0).toFixed(2))
          : Math.round(p.bySkuPcs[sku] || 0);
    }
    return { label: p.shortName, fullLabel: p.nama, values };
  });

  const skuStockChart = metrics.productMix.filter((p) => p.stockLatestPcs > 0);

  const avgMonthlySalesBySku: Record<string, number> = {};
  if (metrics.monthly.length > 0) {
    for (const p of metrics.productMix) {
      avgMonthlySalesBySku[p.kode] = p.realisasiPcs / metrics.monthly.length;
    }
  }

  const conversionCards = metrics.selectedDatasets.flatMap((d) => {
    const latestMonth = d.stock.length > 0 ? Math.max(...d.stock.map((s) => s.bulanNo)) : 11;
    return d.stock
      .filter((s) => s.bulanNo === latestMonth)
      .map((s) => ({
        ...s,
        pduName: PDU_MAP[d.pduId].shortName,
        pduColor: PDU_MAP[d.pduId].color,
        prodName: PRODUCT_MAP[s.kodeProduk]?.displayName || s.kodeProduk,
        prodColor: PRODUCT_MAP[s.kodeProduk]?.color || '#0F766E',
        isiKarton: PRODUCT_MAP[s.kodeProduk]?.isiKarton || 288,
      }));
  });

  return (
    <div className="space-y-6">
      <div className="report-reveal flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#14261E]">
            Posisi & Konversi Stok 5 PDU
          </h1>
          <p className="text-sm text-[#64756D] mt-1">
            Semua satuan mentah distributor diseragamkan otomatis ke PCS & Karton Master PT Herbacore
          </p>
        </div>

        <div className="flex items-center gap-0.5 p-1 bg-white border border-[#E2E8E5] rounded-xl">
          <button
            type="button"
            onClick={() => setChartView('3d')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              chartView === '3d' ? 'bg-[#0F766E] text-white' : 'text-[#64756D] hover:text-[#14261E]'
            }`}
          >
            <Box className="w-3.5 h-3.5" /> Menara 3D
          </button>
          <button
            type="button"
            onClick={() => setChartView('2d')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              chartView === '2d' ? 'bg-[#14261E] text-white' : 'text-[#64756D] hover:text-[#14261E]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" /> Grafik 2D
          </button>
        </div>
      </div>

      {/* Top Animated KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="report-reveal report-hero-shimmer bg-[#14261E] text-white rounded-2xl p-5">
          <p className="text-xs text-emerald-100/70">Total Stok Akhir</p>
          <p className="font-num text-2xl sm:text-3xl font-bold mt-1.5">
            <AnimatedNumber
              value={unit === 'karton' ? metrics.totalStockNovKarton : metrics.totalStockNovPcs}
              formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
            />
            <span className="ml-1.5 text-sm font-medium text-emerald-200/80">{suffix}</span>
          </p>
          <p className="text-[11px] text-emerald-100/60 font-num mt-1">
            {unit === 'karton'
              ? `${fmtInt(metrics.totalStockNovPcs)} PCS`
              : `${fmtDec(metrics.totalStockNovKarton, 2)} Ktn`}
          </p>
        </div>

        <div
          className="report-reveal report-card-3d bg-white border border-[#E2E8E5] rounded-2xl p-5"
          style={{ ['--reveal-delay' as string]: '60ms' }}
        >
          <p className="text-xs text-[#64756D]">Stok Bulan Sebelumnya</p>
          <p className="font-num text-2xl sm:text-3xl font-bold text-[#14261E] mt-1.5">
            <AnimatedNumber
              value={unit === 'karton' ? metrics.totalStockOctKarton : metrics.totalStockOctPcs}
              formatter={(v) => (unit === 'karton' ? fmtDec(v, 1) : fmtCompact(v))}
            />
            <span className="ml-1.5 text-sm font-medium text-[#64756D]">{suffix}</span>
          </p>
          <div className="mt-1 flex items-center gap-1 text-[11px] font-num">
            {metrics.stockDeltaPct !== null ? (
              <>
                {metrics.stockDeltaPct >= 0 ? (
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#0F766E]" />
                ) : (
                  <ArrowDownRight className="w-3.5 h-3.5 text-[#D97706]" />
                )}
                <span className={metrics.stockDeltaPct >= 0 ? 'text-[#0F766E]' : 'text-[#D97706]'}>
                  {metrics.stockDeltaPct >= 0 ? '+' : ''}
                  {fmtDec(metrics.stockDeltaPct, 1)}% perubahan
                </span>
              </>
            ) : (
              <span className="text-[#64756D]">—</span>
            )}
          </div>
        </div>

        <div
          className="report-reveal report-card-3d bg-white border border-[#E2E8E5] rounded-2xl p-5"
          style={{ ['--reveal-delay' as string]: '120ms' }}
        >
          <p className="text-xs text-[#64756D]">SKU Terpantau</p>
          <p className="font-num text-2xl sm:text-3xl font-bold text-[#14261E] mt-1.5">
            <AnimatedNumber value={skuStockChart.length} />
          </p>
          <p className="text-[11px] text-[#64756D] mt-1">Dari 9 Master Produk Aktif</p>
        </div>

        <div
          className="report-reveal report-card-3d bg-white border border-[#E2E8E5] rounded-2xl p-5"
          style={{ ['--reveal-delay' as string]: '180ms' }}
        >
          <p className="text-xs text-[#64756D]">Distributor Terhubung</p>
          <p className="font-num text-2xl sm:text-3xl font-bold text-[#0F766E] mt-1.5">
            {metrics.pdusWithStock} / {metrics.selectedDatasets.length}
          </p>
          <p className="text-[11px] text-[#64756D] mt-1">Data stok asli Okt–Nov</p>
        </div>
      </div>

      {/* Stacked Stock 3D / 2D + Okt -> Nov Movement */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div
          className="report-reveal lg:col-span-7 flex flex-col"
          style={{ ['--reveal-delay' as string]: '160ms' }}
        >
          {chartView === '3d' ? (
            <ThreeBarChart3D
              data={threeData}
              series={threeSeries}
              mode="stacked"
              unitLabel={suffix}
              isDecimal={unit === 'karton'}
              height={340}
              title={`Menara Komposisi Stok SKU (${suffix})`}
              subtitle="Setiap tumpukan mewakili kontribusi SKU di gudang PDU"
            />
          ) : (
            <div className="bg-white rounded-2xl border border-[#E2E8E5] p-6 flex-1">
              <h2 className="font-display text-lg font-bold text-[#14261E]">
                Komposisi Stok per Distributor ({suffix})
              </h2>
              <p className="text-xs text-[#64756D] mb-4">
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
              <div className="flex flex-wrap items-center gap-4 mt-4 pt-3 border-t border-[#EFF3F1]">
                {activeSkus.map((sku) => (
                  <span key={sku} className="inline-flex items-center gap-1.5 text-xs text-[#52655C]">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: PRODUCT_MAP[sku]?.color || '#64748B' }} />
                    {PRODUCT_MAP[sku]?.displayName || sku}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Oct -> Nov Movement & Ketahanan Stok Cards */}
        <div
          className="report-reveal lg:col-span-5 bg-white rounded-2xl border border-[#E2E8E5] p-6 flex flex-col"
          style={{ ['--reveal-delay' as string]: '220ms' }}
        >
          <h2 className="font-display text-lg font-bold text-[#14261E]">
            Perubahan Stok Okt → Nov
          </h2>
          <p className="text-xs text-[#64756D] mb-4">
            Penurunan tajam menandakan butuh pengisian ulang (PO/Selling-In)
          </p>
          <div className="space-y-4 flex-1">
            {metrics.stockByPdu.map((p, idx) => {
              const delta = p.deltaPct;
              const isDrop = delta !== null && delta < -30;
              return (
                <div key={p.pduId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                      <span className="font-bold text-[#14261E]">{p.nama}</span>
                    </div>
                    <span
                      className={`font-num text-xs font-bold ${
                        isDrop
                          ? 'text-[#DC2626]'
                          : delta !== null && delta >= 0
                          ? 'text-[#0F766E]'
                          : 'text-[#D97706]'
                      }`}
                    >
                      {delta !== null ? `${delta >= 0 ? '+' : ''}${fmtDec(delta, 1)}%` : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#52655C] font-num">
                    <span>
                      Okt: {unit === 'karton' ? `${fmtDec(p.octKarton, 1)} Ktn` : `${fmtInt(p.octPcs)} PCS`}
                    </span>
                    <span className="font-semibold text-[#14261E]">
                      Nov: {unit === 'karton' ? `${fmtDec(p.novKarton, 1)} Ktn` : `${fmtInt(p.novPcs)} PCS`}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#EFF3F1] overflow-hidden flex">
                    <div
                      className="report-bar-grow h-full rounded-full"
                      style={{
                        width: `${Math.max(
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
      {Object.values(avgMonthlySalesBySku).some((v) => v > 0) && (
        <div
          className="report-reveal bg-white rounded-2xl border border-[#E2E8E5] p-6"
          style={{ ['--reveal-delay' as string]: '260ms' }}
        >
          <h2 className="font-display text-lg font-bold text-[#14261E] mb-1">
            Estimasi Ketahanan Stok per SKU
          </h2>
          <p className="text-xs text-[#64756D] mb-4">
            Dihitung dari stok akhir dibagi rata-rata penjualan bulanan yang terdata
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {metrics.productMix
              .filter((p) => p.realisasiPcs > 0 && p.stockLatestPcs > 0)
              .map((p) => {
                const avg = avgMonthlySalesBySku[p.kode] || 0;
                const monthsCover = avg > 0 ? p.stockLatestPcs / avg : 0;
                const low = monthsCover < 0.7;
                return (
                  <div
                    key={p.kode}
                    className={`report-card-3d rounded-xl border p-4 ${
                      low ? 'bg-[#FEF2F2] border-[#FCA5A5]' : 'bg-[#F8FAF9] border-[#E2E8E5]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#52655C]">{p.displayName}</p>
                    <p className={`font-num text-2xl font-bold mt-1 ${low ? 'text-[#DC2626]' : 'text-[#0F766E]'}`}>
                      {fmtDec(monthsCover, 1)} <span className="text-xs font-medium">bulan</span>
                    </p>
                    <p className="text-[11px] text-[#64756D] font-num mt-1">
                      Stok {fmtInt(p.stockLatestPcs)} PCS · Rata-rata {fmtInt(avg)}/bln
                    </p>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Visual Unit Conversion Cards (NO TABLE!) */}
      <div
        className="report-reveal bg-white rounded-2xl border border-[#E2E8E5] p-6"
        style={{ ['--reveal-delay' as string]: '300ms' }}
      >
        <div className="flex items-center gap-2 mb-1">
          <Package className="w-4 h-4 text-[#0F766E]" />
          <h2 className="font-display text-lg font-bold text-[#14261E]">
            Kartu Konversi Satuan Asli → Standar
          </h2>
        </div>
        <p className="text-xs text-[#64756D] mb-4">
          Transparansi penyeragaman satuan dari file asli tiap distributor
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {conversionCards.map((c, idx) => (
            <div
              key={`${c.pduId}-${c.kodeProduk}-${idx}`}
              className="report-card-3d rounded-xl border border-[#E2E8E5] bg-[#FAFCFB] p-3.5"
            >
              <div className="flex items-center justify-between text-[11px] text-[#52655C]">
                <span className="font-bold text-[#14261E]">{c.pduName}</span>
                <span>{c.bulan.slice(0, 3)}</span>
              </div>
              <p className="text-xs font-semibold text-[#334155] mt-1 truncate">{c.prodName}</p>
              <div className="mt-2.5 pt-2.5 border-t border-[#E6ECE9] flex items-center justify-between gap-2">
                <div className="text-[11px] text-[#64756D] font-num">
                  {fmtInt(c.qtyAsli)} {c.satuanAsli}
                  {c.konversiPcs > 1 && <span className="ml-1">(×{c.konversiPcs})</span>}
                </div>
                <div className="text-right">
                  <span className="font-num text-sm font-bold text-[#0F766E]">
                    {unit === 'karton' ? `${fmtDec(c.karton, 2)} Ktn` : `${fmtInt(c.qtyPcs)} PCS`}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
