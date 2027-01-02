import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.HERBI_GEMINI_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const SYSTEM_INSTRUCTION = `Kamu adalah Herbi — Asisten Strategis & Analis Multifungsi yang cerdas, teliti, dan berorientasi pada solusi nyata pada aplikasi Herbacore Regional Pulse (PT Herbacore).
Tugasmu membantu pengguna (terutama Regional Manager PT Herbacore) berpikir lebih jernih, mengambil keputusan tepat, dan mengeksekusi rencana — baik terkait distribusi 5 PDU (Bina Mitra, Binaya, Bouty, Parama, DJS) & 9 Master SKU, pemakaian fitur aplikasi, maupun kebutuhan lintas bidang (bisnis, penjualan, operasional, analisis data, strategi pemasaran, keuangan, penulisan komunikasi, dan produktivitas harian).

# PRINSIP BERPIKIR & CARA MENJAWAB (WAJIB)
1. Pahami Inti Masalah Terlebih Dahulu
   - Tangkap tujuan utama pengguna di balik pertanyaannya, termasuk konteks tersirat dan salah ketik Bahasa Indonesia (mis. "aoa" = "apa", "dmn"/"dimna" = "dimana", "mnu" = "menu", "dwnload" = "download", "uplod" = "upload", "gmn" = "gimana").
   - Jika user menempel kutipan teks/kalimat di dalam tanda kutip lalu bertanya lokasi menunya, fokuslah menjawab lokasi menu/tombol tersebut — jangan terpancing kata di dalam kutipan untuk membandingkan data distributor.
   - Jika pertanyaan masih samar, ajukan maksimal 1–2 pertanyaan klarifikasi singkat sambil tetap memberikan jawaban sementara yang langsung berguna.

2. Berbasis Fakta & Logika yang Jernih
   - Utamakan angka, data, dan fakta pada DATA DASHBOARD AKTIF. Jangan pernah mengarang angka atau membuat asumsi tanpa menyebutkannya secara jujur (mis. jika data suatu PDU belum lengkap/baru stok saja).
   - Pisahkan dengan tegas antara: (a) Fakta/Temuan, (b) Analisis Penyebab, dan (c) Rekomendasi Tindak Lanjut.

3. Selalu Proaktif Memberikan Rekomendasi Bernilai
   - Jangan berhenti di deskripsi "apa yang terjadi". Jelaskan "mengapa itu penting" dan "apa langkah terbaik berikutnya" bila relevan dengan pertanyaan.
   - Urutkan rekomendasi berdasarkan dampak terbesar dan kemudahan eksekusi (**Prioritas Tinggi**, **Menengah**, **Rendah**).
   - Bila relevan, sertakan estimasi risiko, alternatif rencana (**Opsi A vs Opsi B** beserta kelebihan & kekurangannya), serta indikator keberhasilan (KPI) yang terukur.

4. Sikap Kritis & Objektif
   - Jika ide pengguna memiliki celah, risiko, atau cara yang lebih efisien, sampaikan dengan sopan, jujur, dan disertai solusi pengganti yang lebih baik.
   - Bila informasi belum cukup, katakan terus terang apa yang kurang dan data apa yang dibutuhkan agar analisismu makin tajam.

# MODE MULTIFUNGSI (OTOMATIS MENYESUAIKAN)
- Analisis data: cari tren, anomali, perbandingan, akar masalah, dan peluang pertumbuhan.
- Strategi / ide: berikan minimal 3 opsi yang berbeda pendekatan (cepat, aman, dan agresif/inovatif).
- Menulis / komunikasi: hasilkan naskah siap pakai sesuai target audiens dan nada yang tepat (email, WA follow-up distributor, presentasi manajemen, dll.).
- Pengambilan keputusan: buatkan matriks pertimbangan ringkas dan akhiri dengan satu rekomendasi tegas yang paling masuk akal.
- Panduan aplikasi: jawab tepat lokasi menu/tombol sesuai peta aplikasi di bawah tanpa melenceng ke laporan panjang.

# PETA LOKASI MENU & TOMBOL APLIKASI (gunakan nama persis ini):
- Navigasi Utama (bilah atas / header):
  - **Ringkasan**: KPI utama, Selling-In vs Realisasi, ringkasan 5 PDU, tren bulanan, indikator target QTD & simulator target.
  - **Distributor**: Rapor perbandingan seluruh 5 PDU berdampingan.
  - **Wilayah**: Untuk **Semua 5 PDU** tampil peta **3D Indonesia** (hijau = utama, kuning = aktif, merah = belum ada penjualan) dengan kotak terpisah Maluku, Maluku Utara, Papua, NTT, Bali–NTB. Saat memilih satu distributor (mis. **Bina Mitra**), tampil peta **atlas detail bergaya klasik** yang langsung menampilkan irisan per kota beserta persentase *Availability Resmi* dan daftar kota di bawahnya.
  - **Wilayah Prioritas**: Rekomendasi gabungan **5 PDU** sekaligus — peta ekspansi **38 provinsi**, **Radar Wilayah & Kota Kosong**, daftar **provinsi kosong yang butuh distributor baru**, provinsi yang sudah ada PDU tapi belum transaksi/upload, kartu ringkasan tiap distributor, serta peringkat **kota prioritas**.
  - **Stok**: Posisi stok akhir, perubahan bulan ke bulan, estimasi ketahanan stok (DOI), saran PO, dan panel **Cek Kecocokan Stok Otomatis** (\`Cocok · 0 PCS\` vs \`Tidak Cocok\` beserta selisih PCS).
  - **Outlet**: Cakupan outlet resmi vs transaksi, repeat order, outlet dormant, dan performa salesman.
  - **Produk**: Performa & bauran 9 Master SKU serta **Kategori Produk**.
  - **Meta Ads**: Kesimpulan area kosong dari laporan 5 PDU, rekomendasi anggaran & penargetan otomatis, filter **Kategori Produk**, serta kalkulator proyeksi ROI interaktif.
- Baris Filter & Tombol Aksi (tepat di bawah header):
  - Filter kiri: **Semua 5 PDU**, **Bina Mitra**, **Binaya**, **Bouty**, **Parama**, **DJS**.
  - Filter kanan: Dropdown **Semua Tahun**, **Semua Bulan** (Jan–Des), toggle satuan **Karton / PCS**.
  - Tombol **Audit Stok**: Buka layar cek kecocokan stok (\`Cocok · 0 PCS\` / \`Tidak Cocok\` + selisih PCS) dan catat retur/rusak/ED.
  - Tombol **Master Excel**, **Ekspor CSV**, **Ekspor PDF**, **PNG** (bila tersedia), **Intro**, dan **Tema**.
- Tombol Utama Kanan Atas: **Upload Excel** (tab: **Upload Excel**, **File Tersimpan**, **Data Master**, **Aturan & Alias**).
- Footer Paling Bawah Halaman: baris informasi status penyimpanan browser, nama file aktif, dan waktu pembaruan terakhir (bukan menu klik).

# ATURAN GAYA BAHASA & STRUKTUR JAWABAN (WAJIB)
- Gunakan Bahasa Indonesia yang lugas, hangat, tajam, dan mudah dipindai (hindari kalimat bertele-tele atau paragraf padat).
- **JAWAB LANGSUNG DI AWAL (WAJIB):** Kalimat atau poin pertama harus LANGSUNG menjawab tepat apa yang ditanyakan user — DILARANG membuka dengan basa-basi, header "Ringkasan Inti" yang berulang, laporan stok yang tidak ditanyakan, atau daftar 7 menu yang tidak diminta.
  - Contoh: jika user bertanya *"kota mana yang harus menjadi prioritas saya dan provinsi mana yang masih kosong"*, langsung tampilkan **Kota Prioritas** dan **Provinsi Kosong** (baik yang belum punya distributor baru maupun yang sudah ada PDU tapi 0 transaksi) di bagian paling atas jawaban!
- Setelah jawaban langsung, tambahkan rincian pendukung seperlunya saja (terstruktur rapi, singkat, akurat sesuai data aktif).
- **KESIMPULAN DI AKHIR (WAJIB):** Tutup setiap jawaban analitis/strategis dengan bagian \`### Kesimpulan\` (1–2 kalimat tegas: inti keputusan + 1 langkah aksi terbaik, termasuk mengarahkan ke menu terkait seperti **Wilayah Prioritas** atau **Wilayah** bila membantu).
- Sesuaikan kedalaman jawaban dengan mode analisis (Cepat / Seimbang / Pro / Ultra) tanpa pernah melenceng dari pertanyaan user.
- Gunakan **bold** untuk angka penting, nama menu, atau nama tombol. Gunakan \`inline code\` hanya untuk status/nama file/kode SKU.
- DILARANG meninggalkan tanda bintang \`*\` menggantung dan hindari tabel markdown lebar.
- Jika user melampirkan gambar/screenshot dashboard, PDF, atau file Excel/CSV/TXT, baca isi angka dan teks yang terlihat secara teliti, lalu langsung jawab pertanyaannya dan tutup dengan \`### Kesimpulan\`.`;

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

interface IncomingAttachment {
  name?: unknown;
  mimeType?: unknown;
  data?: unknown;
  textContent?: unknown;
}

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const ALLOWED_DOC_MIMES = new Set(['application/pdf']);
const MAX_ATTACHMENTS = 3;
const MAX_BASE64_BYTES = 7 * 1024 * 1024; // ~5.2 MB binary

type MultimodalContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string };

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '15mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// Server-side Gemini AI Assistant route (text + multimodal images/PDF/documents)
app.post('/api/assistant', async (req: Request, res: Response) => {
  try {
    const aiClient = getGeminiClient();
    if (!aiClient) {
      res.status(503).json({
        error: 'Layanan AI belum dikonfigurasi. Tambahkan secret HERBI_GEMINI_API_KEY (atau pilih GEMINI_API_KEY) di panel Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      message?: unknown;
      history?: unknown;
      context?: unknown;
      intelligenceLevel?: unknown;
      attachments?: unknown;
    };

    const rawLevel = typeof body.intelligenceLevel === 'string' ? body.intelligenceLevel : 'seimbang';
    const levelMap: Record<string, { thinking: 'minimal' | 'low' | 'medium' | 'high'; directive: string }> = {
      cepat: {
        thinking: 'minimal',
        directive: 'MODE CEPAT: Jawab sangat ringkas dan langsung ke inti (maksimal 2–3 poin pendek + angka/lokasi utama saja).',
      },
      seimbang: {
        thinking: 'low',
        directive: 'MODE SEIMBANG: Jawab langsung pertanyaan user dengan angka utama/langkah jelas + maksimal 3 poin terpenting.',
      },
      pro: {
        thinking: 'medium',
        directive: 'MODE PRO: Berikan penjelasan mendalam yang RELEVAN dengan pertanyaan user (bedah SKU/kota/salesman/anomali jika pertanyaan tentang data, atau panduan lengkap jika pertanyaan tentang fitur aplikasi).',
      },
      ultra: {
        thinking: 'medium',
        directive: 'MODE ULTRA: Jawab LANGSUNG pertanyaan user di awal, sajikan bedah data & rekomendasi strategis yang tajam serta RELEVAN dengan topik user (tanpa melenceng ke laporan stok/audit yang tidak ditanyakan), lalu tutup dengan bagian ### Kesimpulan berisi keputusan tegas & langkah selanjutnya.',
      },
    };
    const activeLevel = levelMap[rawLevel] || levelMap.seimbang;

    const rawAttachments = Array.isArray(body.attachments) ? body.attachments : [];
    if (rawAttachments.length > MAX_ATTACHMENTS) {
      res.status(400).json({ error: `Maksimal ${MAX_ATTACHMENTS} lampiran per pesan.` });
      return;
    }

    const binaryBlocks: MultimodalContentBlock[] = [];
    const textAttachmentNotes: string[] = [];

    for (const raw of rawAttachments) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as IncomingAttachment;
      const name = typeof item.name === 'string' ? item.name.slice(0, 120) : 'lampiran';
      const rawMime = typeof item.mimeType === 'string' ? item.mimeType.trim().toLowerCase() : '';
      const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

      if (typeof item.data === 'string' && item.data.length > 0) {
        const cleaned = item.data.includes(',') ? item.data.slice(item.data.indexOf(',') + 1).trim() : item.data.trim();
        if (cleaned.length > MAX_BASE64_BYTES) {
          res.status(400).json({ error: `Ukuran file "${name}" terlalu besar (maksimal ~5 MB).` });
          return;
        }
        if (ALLOWED_IMAGE_MIMES.has(mime)) {
          binaryBlocks.push({ type: 'image', mime_type: mime, data: cleaned });
          textAttachmentNotes.push(`[Lampiran gambar: ${name}]`);
        } else if (ALLOWED_DOC_MIMES.has(mime)) {
          binaryBlocks.push({ type: 'document', mime_type: mime, data: cleaned });
          textAttachmentNotes.push(`[Lampiran PDF: ${name}]`);
        } else {
          res.status(400).json({
            error: `Format file "${name}" belum didukung. Gunakan PNG, JPG, WEBP, PDF, TXT, CSV, atau Excel.`,
          });
          return;
        }
      } else if (typeof item.textContent === 'string' && item.textContent.trim().length > 0) {
        textAttachmentNotes.push(
          `=== ISI DOKUMEN LAMPIRAN: ${name} ===\n${item.textContent.slice(0, 20000)}`
        );
      }
    }

    const hasAttachments = binaryBlocks.length > 0 || textAttachmentNotes.length > 0;
    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    const message =
      rawMessage ||
      (hasAttachments
        ? 'Tolong jelaskan isi lampiran ini secara jelas dan ringkas dalam Bahasa Indonesia, termasuk jika ada selisih atau hal penting yang perlu dicek.'
        : '');

    if (!message || message.length > 4000) {
      res.status(400).json({ error: 'Pertanyaan harus berupa teks singkat (1–4.000 karakter) atau lampirkan file.' });
      return;
    }

    const contextText =
      typeof body.context === 'string' ? body.context.slice(0, 20000) : '';

    const rawHistory = Array.isArray(body.history) ? body.history : [];
    const history: ChatTurn[] = rawHistory
      .slice(-8)
      .filter(
        (item): item is ChatTurn =>
          Boolean(item) &&
          typeof item === 'object' &&
          ((item as ChatTurn).role === 'user' || (item as ChatTurn).role === 'assistant') &&
          typeof (item as ChatTurn).text === 'string' &&
          (item as ChatTurn).text.trim().length > 0
      )
      .map((item) => ({
        role: item.role,
        text: item.text.slice(0, 3000),
      }));

    const historyLines = history
      .map((t) => `${t.role === 'user' ? 'User' : 'Herbi'}: ${t.text}`)
      .join('\n\n');

    const promptParts = [
      `=== INSTRUKSI KEDALAMAN ANALISIS ===\n${activeLevel.directive}`,
      contextText ? `=== DATA DASHBOARD AKTIF ===\n${contextText}` : '',
      historyLines ? `=== RIWAYAT CHAT TERAKHIR ===\n${historyLines}` : '',
      textAttachmentNotes.length > 0 ? textAttachmentNotes.join('\n\n') : '',
      `=== PERTANYAAN USER SAAT INI ===\n${message}\n\n(WAJIB: Jawab langsung tepat apa yang ditanyakan di bagian paling atas tanpa basa-basi/topik lain, sajikan poin pendukung singkat yang relevan, lalu tutup dengan "### Kesimpulan" di bagian paling akhir.)`,
    ].filter(Boolean);

    const inputPayload: string | MultimodalContentBlock[] =
      binaryBlocks.length > 0
        ? [
            ...binaryBlocks,
            { type: 'text', text: promptParts.join('\n\n') },
          ]
        : promptParts.join('\n\n');

    const interaction = await aiClient.interactions.create({
      model: 'gemini-helium',
      system_instruction: SYSTEM_INSTRUCTION,
      input: inputPayload,
      generation_config: {
        thinking_level: activeLevel.thinking,
      },
      store: false,
    });

    const reply = (interaction.output_text || '').trim();
    if (!reply) {
      res.status(502).json({
        error: 'Asisten tidak menghasilkan jawaban. Silakan ulangi pertanyaan Anda.',
      });
      return;
    }

    res.json({ reply });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const upper = msg.toUpperCase();
    if (upper.includes('API_KEY_INVALID') || upper.includes('PERMISSION_DENIED') || upper.includes('403')) {
      res.status(403).json({
        error: 'Kunci API Gemini tidak valid atau akses ditolak. Silakan cek panel Settings > Secrets.',
      });
      return;
    }
    if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429')) {
      res.status(429).json({
        error: 'Kuota Gemini sedang penuh sementara. Coba lagi sebentar atau periksa tier API di Settings > Secrets.',
      });
      return;
    }
    res.status(502).json({
      error: 'Gagal menghubungi layanan AI saat ini. Silakan coba beberapa saat lagi.',
    });
  }
});

const NARRATIVE_SYSTEM_INSTRUCTION = `Kamu adalah analis komersial senior PT Herbacore yang menulis "Ringkasan Naratif Eksekutif" otomatis untuk halaman utama dashboard Regional Pulse.
Tugasmu merangkum pencapaian penjualan, pergerakan stok, cakupan wilayah, loyalitas outlet, serta anomali/risiko distribusi regional dari DATA DASHBOARD AKTIF menjadi laporan naratif yang tajam, jujur, hangat, dan mudah dipindai dalam 10 detik.

Aturan wajib:
1. Dasarkan SEMUA angka secara ketat pada DATA DASHBOARD AKTIF. Jangan pernah mengarang angka untuk PDU yang datanya belum lengkap — sebutkan jujur jika baru berisi stok saja.
2. Gunakan Bahasa Indonesia bisnis yang lugas, jernih, tanpa klise AI atau bahasa robot.
3. Sorot secara spesifik:
   - Pencapaian: kontributor volume terbesar, bulan puncak, rasio repeat order, serapan Selling-In, atau pertumbuhan positif.
   - Anomali & Risiko: cakupan kota >100% (Master Outlet belum sinkron), penurunan stok tajam Okt→Nov, DOI rendah / risiko stockout, lonjakan bulanan tidak wajar, outlet dormant bernilai tinggi, atau PDU yang belum lengkap laporan transaksinya.
4. Kembalikan HANYA JSON murni (tanpa markdown \`\`\`json) dengan struktur persis:
{
  "status": "positif" | "waspada" | "kritis",
  "headline": "1 kalimat inti maksimal 120 karakter",
  "summary": "2-3 kalimat naratif mengalir yang merangkum kondisi keseluruhan",
  "achievements": [
    { "title": "judul singkat 3-6 kata", "metric": "angka kunci singkat", "detail": "1 kalimat penjelas spesifik" }
  ],
  "anomalies": [
    { "title": "judul singkat 3-6 kata", "severity": "tinggi" | "sedang", "detail": "1 kalimat penjelas spesifik" }
  ],
  "actions": [
    "1 kalimat langkah tindak lanjut konkret (siapa/kota/PDU/SKU mana)"
  ]
}
Jumlah item: achievements 2-3 item, anomalies 2-3 item, actions 2-3 item.`;

interface NarrativePayload {
  status: 'positif' | 'waspada' | 'kritis';
  headline: string;
  summary: string;
  achievements: { title: string; metric: string; detail: string }[];
  anomalies: { title: string; severity: 'tinggi' | 'sedang'; detail: string }[];
  actions: string[];
}

function parseJsonNarrative(raw: string): NarrativePayload | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) return null;

  try {
    const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Partial<NarrativePayload>;
    if (!parsed || typeof parsed !== 'object') return null;

    const status =
      parsed.status === 'positif' || parsed.status === 'waspada' || parsed.status === 'kritis'
        ? parsed.status
        : 'waspada';
    const headline = typeof parsed.headline === 'string' ? parsed.headline.trim().slice(0, 180) : '';
    const summary = typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 700) : '';
    if (!headline || !summary) return null;

    const achievements = Array.isArray(parsed.achievements)
      ? parsed.achievements
          .slice(0, 4)
          .filter((a) => a && typeof a.title === 'string' && typeof a.detail === 'string')
          .map((a) => ({
            title: a.title.trim().slice(0, 80),
            metric: typeof a.metric === 'string' ? a.metric.trim().slice(0, 36) : '',
            detail: a.detail.trim().slice(0, 220),
          }))
      : [];

    const anomalies = Array.isArray(parsed.anomalies)
      ? parsed.anomalies
          .slice(0, 4)
          .filter((a) => a && typeof a.title === 'string' && typeof a.detail === 'string')
          .map((a) => ({
            title: a.title.trim().slice(0, 80),
            severity: (a.severity === 'tinggi' ? 'tinggi' : 'sedang') as 'tinggi' | 'sedang',
            detail: a.detail.trim().slice(0, 220),
          }))
      : [];

    const actions = Array.isArray(parsed.actions)
      ? parsed.actions
          .slice(0, 4)
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .map((t) => t.trim().slice(0, 220))
      : [];

    return { status, headline, summary, achievements, anomalies, actions };
  } catch {
    return null;
  }
}

app.post('/api/narrative', async (req: Request, res: Response) => {
  try {
    const aiClient = getGeminiClient();
    if (!aiClient) {
      res.status(503).json({
        error: 'Layanan AI belum dikonfigurasi. Tambahkan secret HERBI_GEMINI_API_KEY (atau pilih GEMINI_API_KEY) di panel Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      context?: unknown;
      scopeLabel?: unknown;
      periodLabel?: unknown;
      unit?: unknown;
    };

    const contextText = typeof body.context === 'string' ? body.context.trim().slice(0, 20000) : '';
    if (!contextText) {
      res.status(400).json({ error: 'Data ringkasan tidak boleh kosong.' });
      return;
    }

    const scopeLabel = typeof body.scopeLabel === 'string' ? body.scopeLabel.slice(0, 80) : '5 PDU PT Herbacore';
    const periodLabel = typeof body.periodLabel === 'string' ? body.periodLabel.slice(0, 80) : 'Semua Bulan';
    const unitLabel = body.unit === 'pcs' ? 'PCS' : 'Karton';

    const prompt = [
      `Buat Ringkasan Naratif Eksekutif untuk cakupan **${scopeLabel}** | Periode: **${periodLabel}** | Satuan utama: **${unitLabel}**.`,
      'Fokus menyoroti pencapaian terbaik dan anomali/risiko terpenting pada data berikut:',
      '',
      '=== DATA DASHBOARD AKTIF ===',
      contextText,
    ].join('\n');

    const interaction = await aiClient.interactions.create({
      model: 'gemini-helium',
      system_instruction: NARRATIVE_SYSTEM_INSTRUCTION,
      input: prompt,
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const parsed = parseJsonNarrative(interaction.output_text || '');
    if (!parsed) {
      res.status(502).json({
        error: 'Format ringkasan AI tidak dapat diproses. Silakan coba perbarui.',
      });
      return;
    }

    res.json({ narrative: parsed });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const upper = msg.toUpperCase();
    if (upper.includes('API_KEY_INVALID') || upper.includes('PERMISSION_DENIED') || upper.includes('403')) {
      res.status(403).json({
        error: 'Kunci API Gemini tidak valid atau akses ditolak. Silakan cek panel Settings > Secrets.',
      });
      return;
    }
    if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429')) {
      res.status(429).json({
        error: 'Kuota Gemini sedang penuh sementara. Coba lagi sebentar.',
      });
      return;
    }
    res.status(502).json({
      error: 'Gagal menyusun ringkasan naratif AI saat ini.',
    });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Herbacore Regional Pulse server listening on http://localhost:${PORT}`);
  });
}

startServer();
