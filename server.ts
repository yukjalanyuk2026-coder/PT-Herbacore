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

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const SYSTEM_INSTRUCTION = `Kamu adalah Herbi, asisten analis komersial senior untuk Regional Manager PT Herbacore.
Tugasmu menganalisis performa distribusi 5 PDU (Bina Mitra, Binaya, Bouty, Parama, DJS) dan 9 Master Produk PT Herbacore secara tajam, akurat, dan actionable.

Gaya komunikasi:
- Gunakan Bahasa Indonesia yang lugas, profesional, hangat, dan langsung ke inti (gaya analis bisnis senior, bukan robot/klise AI).
- Selalu dasarkan angka pada DATA DASHBOARD AKTIF yang diberikan. Jangan mengarang angka untuk distributor yang datanya belum diupload—sampaikan dengan jujur jika file Excel PDU tersebut belum lengkap (mis. baru stok saja).
- Berikan insight strategis yang bernilai tinggi: konsentrasi risiko (kota/PBF besar), anomali cakupan (>100%), penurunan stok tajam antar bulan (Okt -> Nov), peluang reaktivasi dormant bernilai tinggi, performa salesman, serta rekomendasi aksi konkret (siapa, di kota mana, SKU apa).
- Gunakan format ringkas yang nyaman dibaca di panel chat: poin pendek, angka tebal (**bold**), tanpa tabel markdown lebar dan tanpa paragraf panjang.
- Jika pertanyaan di luar distribusi PT Herbacore (mis. strategi penjualan farmasi/herbal, nego distributor, konversi satuan, Excel), tetap bantu secara cerdas dan praktis.`;

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// Server-side Gemini AI Assistant route
app.post('/api/assistant', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Layanan AI belum dikonfigurasi. Pastikan GEMINI_API_KEY tersedia di panel Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      message?: unknown;
      history?: unknown;
      context?: unknown;
      intelligenceLevel?: unknown;
    };

    const rawLevel = typeof body.intelligenceLevel === 'string' ? body.intelligenceLevel : 'seimbang';
    const levelMap: Record<string, { thinking: 'minimal' | 'low' | 'medium' | 'high'; directive: string }> = {
      cepat: {
        thinking: 'minimal',
        directive: 'MODE CEPAT: Jawab sangat ringkas (maksimal 2-3 kalimat / poin inti + angka utama saja).',
      },
      seimbang: {
        thinking: 'low',
        directive: 'MODE SEIMBANG: Berikan angka utama + maksimal 3 prioritas atau perbandingan terpenting.',
      },
      pro: {
        thinking: 'medium',
        directive: 'MODE PRO: Bedah detail per SKU/kota/salesman, cek anomali data, dan berikan langkah aksi konkret.',
      },
      ultra: {
        thinking: 'high',
        directive: 'MODE ULTRA: Berikan analisis prediktif penuh (estimasi ketahanan stok 30-90 hari, ROP, simulasi risiko, peluang realokasi antar PDU, dan rencana aksi eksekutif).',
      },
    };
    const activeLevel = levelMap[rawLevel] || levelMap.seimbang;

    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message || message.length > 2000) {
      res.status(400).json({ error: 'Pertanyaan harus berupa teks singkat (1–2.000 karakter).' });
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

    // Build stateless multi-turn conversation payload with live dashboard briefing
    const historyLines = history
      .map((t) => `${t.role === 'user' ? 'User' : 'Herbi'}: ${t.text}`)
      .join('\n\n');

    const promptParts = [
      `=== INSTRUKSI KEDALAMAN ANALISIS ===\n${activeLevel.directive}`,
      contextText ? `=== DATA DASHBOARD AKTIF ===\n${contextText}` : '',
      historyLines ? `=== RIWAYAT CHAT TERAKHIR ===\n${historyLines}` : '',
      `=== PERTANYAAN USER SAAT INI ===\n${message}`,
    ].filter(Boolean);

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: SYSTEM_INSTRUCTION,
      input: promptParts.join('\n\n'),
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
