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
import { Upload, CheckCircle2, Clock, Box, BarChart3 } from 'lucide-react';
import { DisplayUnit, PduDataset, PduId } from '../types/data';
import { PDU_PROFILES, PRODUCT_MAP } from '../data/masterData';
import { fmtCompact, fmtDec, fmtInt, fmtPct, unitSuffix } from '../lib/format';
import ThreeBarChart3D, { ThreeBarDatum } from './ThreeBarChart3D';

interface DistributorViewProps {
  datasets: Record<PduId, PduDataset>;
  unit: DisplayUnit;
  onSelectPdu: (id: PduId) => void;
  onOpenUpload: (pduId: PduId) => void;
}

export default function DistributorView({
  datasets,
  unit,
  onSelectPdu,
  onOpenUpload,
}: DistributorViewProps) {
  const [chartView, setChartView] = useState<'3d' | '2d'>('3d');
  const suffix = unitSuffix(unit);

  const compareChartData = PDU_PROFILES.map((p) => {
    const d = datasets[p.id];
    const latestMonth = d.stock.length > 0 ? Math.max(...d.stock.map((s) => s.bulanNo)) : 11;
    const stockItems = d.stock.filter((s) => s.bulanNo === latestMonth);
    const salesVal =
      unit === 'karton'
        ? d.monthly.reduce((a, b) => a + b.realisasiKarton, 0)
        : d.monthly.reduce((a, b) => a + b.realisasiPcs, 0);
    const stockVal =
      unit === 'karton'
        ? stockItems.reduce((a, b) => a + b.karton, 0)
        : stockItems.reduce((a, b) => a + b.qtyPcs, 0);
    return {
      name: p.shortName,
      fullName: p.nama,
      realisasi: Number(salesVal.toFixed(2)),
      stok: Number(stockVal.toFixed(2)),
    };
  });

  const threeData: ThreeBarDatum[] = compareChartData.map((c) => ({
    label: c.name,
    fullLabel: c.fullName,
    values: { realisasi: c.realisasi, stok: c.stok },
  }));

  return (
    <div className="space-y-6">
      <div className="report-reveal flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#14261E]">
            Rapor 5 Distributor (PDU)
          </h1>
          <p className="text-sm text-[#64756D] mt-1">
            Perbandingan kesiapan data, stok akhir terkonversi, dan cakupan wilayah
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
            <Box className="w-3.5 h-3.5" /> Grafik 3D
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

      {/* Grouped Comparison 3D / 2D Bar Chart */}
      <div className="report-reveal" style={{ ['--reveal-delay' as string]: '90ms' }}>
        {chartView === '3d' ? (
          <ThreeBarChart3D
            data={threeData}
            series={[
              { key: 'realisasi', label: 'Total Realisasi', color: '#F59E0B' },
              { key: 'stok', label: 'Stok Akhir', color: '#14B8A6' },
            ]}
            mode="grouped"
            unitLabel={suffix}
            isDecimal={unit === 'karton'}
            height={360}
            title={`Volume Realisasi vs Sisa Stok Akhir (${suffix})`}
            subtitle="Putar ruang 3D untuk membandingkan kapasitas & pergerakan 5 PDU"
          />
        ) : (
          <div className="bg-white rounded-2xl border border-[#E2E8E5] p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="font-display text-base font-bold text-[#14261E]">
                Volume Realisasi vs Sisa Stok Akhir ({suffix})
              </h2>
              <div className="flex items-center gap-4 text-xs text-[#52655C]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#14261E]" />
                  Total Realisasi
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0F766E]" />
                  Stok Akhir (Nov)
                </span>
              </div>
            </div>
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={compareChartData} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EDF1EF" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#52655C' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64756D' }} axisLine={false} tickLine={false} tickFormatter={(v) => fmtCompact(v)} />
                  <Tooltip
                    formatter={(v: unknown, name: unknown) => [
                      `${unit === 'karton' ? fmtDec(Number(v), 2) : fmtInt(Number(v))} ${suffix}`,
                      name === 'realisasi' ? 'Total Realisasi' : 'Stok Akhir Nov',
                    ]}
                    contentStyle={{
                      backgroundColor: '#14261E',
                      border: 'none',
                      borderRadius: '8px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="realisasi" fill="#14261E" radius={[6, 6, 0, 0]} barSize={28} animationDuration={680} />
                  <Bar dataKey="stok" fill="#0F766E" radius={[6, 6, 0, 0]} barSize={28} animationDuration={820} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* 5 Executive Distributor Infographic Scorecards (No Table!) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {PDU_PROFILES.map((p, idx) => {
          const d = datasets[p.id];
          const latestMonth = d.stock.length > 0 ? Math.max(...d.stock.map((s) => s.bulanNo)) : 11;
          const novStock = d.stock.filter((s) => s.bulanNo === latestMonth);
          const totalNovPcs = novStock.reduce((a, b) => a + b.qtyPcs, 0);
          const totalNovKtn = novStock.reduce((a, b) => a + b.karton, 0);
          const maxSkuVal = Math.max(
            1,
            ...novStock.map((s) => (unit === 'karton' ? s.karton : s.qtyPcs))
          );

          const totalSalesPcs = d.monthly.reduce((a, b) => a + b.realisasiPcs, 0);
          const totalSalesKtn = d.monthly.reduce((a, b) => a + b.realisasiKarton, 0);
          const covPct =
            d.outletResmi > 0 ? (d.totalOutletTransaksi / d.outletResmi) * 100 : null;

          return (
            <div
              key={p.id}
              style={{ ['--reveal-delay' as string]: `${140 + idx * 70}ms` }}
              className="report-reveal report-card-3d bg-white rounded-2xl border border-[#E2E8E5] p-6 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <h3 className="font-display text-lg font-bold text-[#14261E]">
                        {p.nama}
                      </h3>
                    </div>
                    <p className="text-xs text-[#64756D] mt-0.5">{p.regionLabel}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#52655C] shrink-0">
                    {d.hasSalesData ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E]" />
                        Lengkap
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5 text-[#D97706]" />
                        Stok Saja
                      </>
                    )}
                  </span>
                </div>

                {/* Key Metrics Grid */}
                <div className="grid grid-cols-3 gap-3 mt-5 pt-4 border-t border-[#EFF3F1]">
                  <div>
                    <p className="text-[11px] text-[#64756D]">Realisasi</p>
                    <p className="font-num text-base font-bold text-[#14261E] mt-0.5">
                      {d.hasSalesData
                        ? unit === 'karton'
                          ? fmtDec(totalSalesKtn, 1)
                          : fmtCompact(totalSalesPcs)
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#64756D]">Stok Akhir</p>
                    <p className="font-num text-base font-bold text-[#0F766E] mt-0.5">
                      {unit === 'karton' ? fmtDec(totalNovKtn, 1) : fmtCompact(totalNovPcs)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#64756D]">Cakupan</p>
                    <p className="font-num text-base font-bold text-[#14261E] mt-0.5">
                      {covPct !== null ? fmtPct(covPct, 0) : d.totalOutletTransaksi > 0 ? fmtInt(d.totalOutletTransaksi) : '—'}
                    </p>
                  </div>
                </div>

                {/* Visual Animated SKU Stock Mini-Bars */}
                <div className="mt-5 space-y-2">
                  <p className="text-[11px] font-semibold text-[#52655C]">
                    Komposisi Stok Akhir ({suffix})
                  </p>
                  {novStock.map((s, sIdx) => {
                    const meta = PRODUCT_MAP[s.kodeProduk];
                    const v = unit === 'karton' ? s.karton : s.qtyPcs;
                    const pct = Math.max(4, Math.min(100, (v / maxSkuVal) * 100));
                    return (
                      <div key={s.kodeProduk}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-[#334155] font-medium truncate pr-2">
                            {meta?.displayName || s.kodeProduk}
                            <span className="ml-1.5 text-[10px] text-[#64756D] font-normal">
                              ({s.satuanAsli})
                            </span>
                          </span>
                          <span className="font-num font-semibold text-[#14261E] shrink-0">
                            {unit === 'karton' ? fmtDec(s.karton, 2) : fmtInt(s.qtyPcs)}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#EFF3F1] overflow-hidden">
                          <div
                            className="report-bar-grow h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: meta?.color || p.color,
                              ['--reveal-delay' as string]: `${220 + idx * 55 + sIdx * 45}ms`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Unit Normalization Note */}
                <p className="mt-4 pt-3 border-t border-[#EFF3F1] text-[11px] text-[#64756D]">
                  Aturan baca: {p.rawNotes}
                </p>
              </div>

              {/* Action Buttons */}
              <div className="mt-5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectPdu(p.id)}
                  className="flex-1 px-3 py-2 rounded-lg border border-[#D4DDD8] text-xs font-semibold text-[#14261E] hover:bg-[#F5F7F6] transition-colors whitespace-nowrap cursor-pointer"
                >
                  Fokus Data
                </button>
                <button
                  type="button"
                  onClick={() => onOpenUpload(p.id)}
                  className="inline-flex items-center justify-center gap-1.5 flex-1 px-3 py-2 rounded-lg bg-[#14261E] text-white text-xs font-semibold hover:bg-[#0F766E] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Excel
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
