import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Award, Layers } from 'lucide-react';
import { CombinedViewMetrics } from '../lib/analytics';
import { DisplayUnit } from '../types/data';
import { PRODUCT_MASTER } from '../data/masterData';
import { fmtCompact, fmtDec, fmtInt, fmtRupiahCompact, unitSuffix } from '../lib/format';

interface ProductSalesViewProps {
  metrics: CombinedViewMetrics;
  unit: DisplayUnit;
}

export default function ProductSalesView({ metrics, unit }: ProductSalesViewProps) {
  const suffix = unitSuffix(unit);

  const monthlyProdKeys = Array.from(
    new Set(metrics.monthly.flatMap((m) => Object.keys(m.byProductPcs)))
  );

  const monthlyStackData = metrics.monthly.map((m) => {
    const row: Record<string, string | number> = { bulan: m.bulan.slice(0, 3) };
    for (const k of monthlyProdKeys) {
      row[k] = unit === 'karton' ? m.byProductKarton[k] || 0 : m.byProductPcs[k] || 0;
    }
    return row;
  });

  const maxSalesmanPcs = Math.max(1, ...metrics.salesmen.map((s) => s.totalPcs));

  // Aggregate Selling-In by product
  const siByProd = new Map<string, { karton: number; netto: number }>();
  for (const s of metrics.sellingInMonthlyAgg) {
    const prev = siByProd.get(s.kodeProduk) || { karton: 0, netto: 0 };
    prev.karton += s.karton;
    prev.netto += s.netto;
    siByProd.set(s.kodeProduk, prev);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#14261E]">
          Performa Produk & Salesman
        </h1>
        <p className="text-sm text-[#64756D] mt-1">
          Bauran 9 SKU Master PT Herbacore, nilai Selling-In, dan peringkat tenaga penjual
        </p>
      </div>

      {/* Product Monthly Trend + Salesman Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E2E8E5] p-6">
          <h2 className="font-display text-lg font-bold text-[#14261E]">
            Tren Penjualan per Produk ({suffix})
          </h2>
          <p className="text-xs text-[#64756D] mb-4">
            Kontribusi bulanan masing-masing SKU
          </p>
          {monthlyStackData.length > 0 ? (
            <>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyStackData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                    <XAxis dataKey="bulan" tick={{ fontSize: 12, fill: '#52655C' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64756D' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => fmtCompact(v)}
                    />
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
            </>
          ) : (
            <div className="h-[250px] flex items-center justify-center text-sm text-[#64756D]">
              Upload file transaksi untuk melihat bauran produk bulanan.
            </div>
          )}
        </div>

        {/* Salesman Leaderboard */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E2E8E5] p-6">
          <div className="flex items-center gap-2 mb-1">
            <Award className="w-4 h-4 text-[#0F766E]" />
            <h2 className="font-display text-lg font-bold text-[#14261E]">
              Peringkat Salesman
            </h2>
          </div>
          <p className="text-xs text-[#64756D] mb-4">
            Berdasarkan total volume & jumlah outlet aktif
          </p>

          {metrics.salesmen.length > 0 ? (
            <div className="space-y-3.5">
              {metrics.salesmen.slice(0, 8).map((s, idx) => (
                <div key={s.sales} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-num font-bold text-[#64756D] w-4 shrink-0">
                        {idx + 1}.
                      </span>
                      <span className="font-bold text-[#14261E] truncate">{s.sales}</span>
                      <span className="text-[10px] text-[#64756D] shrink-0">
                        {s.outletCount} outlet
                      </span>
                    </div>
                    <span className="font-num font-bold text-[#14261E] shrink-0">
                      {unit === 'karton' ? `${fmtDec(s.totalKarton, 1)} Ktn` : fmtCompact(s.totalPcs)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#EFF3F1] overflow-hidden ml-6">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(5, (s.totalPcs / maxSalesmanPcs) * 100)}%`,
                        backgroundColor: idx === 0 ? '#14261E' : idx < 3 ? '#0F766E' : '#64748B',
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

      {/* Master 9 SKUs Infographic Grid (NO TABLE!) */}
      <div className="bg-white rounded-2xl border border-[#E2E8E5] p-6">
        <div className="flex items-center gap-2 mb-1">
          <Layers className="w-4 h-4 text-[#0F766E]" />
          <h2 className="font-display text-lg font-bold text-[#14261E]">
            Master 9 Produk PT Herbacore
          </h2>
        </div>
        <p className="text-xs text-[#64756D] mb-5">
          Acuan resmi konversi isi karton & posisi stok/penjualan gabungan
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {PRODUCT_MASTER.map((p) => {
            const mix = metrics.productMix.find((m) => m.kode === p.kode);
            const si = siByProd.get(p.kode);
            return (
              <div
                key={p.kode}
                className="rounded-xl border border-[#E2E8E5] bg-[#FAFCFB] p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="font-num text-xs font-bold text-[#64756D]">{p.kode}</span>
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
                          ? `${fmtDec(mix.realisasiKarton, 1)}`
                          : fmtCompact(mix.realisasiPcs)
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#64756D]">Stok Nov</p>
                    <p className="font-num font-bold text-[#0F766E]">
                      {mix && mix.stockLatestPcs > 0
                        ? unit === 'karton'
                          ? `${fmtDec(mix.stockLatestKarton, 1)}`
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
