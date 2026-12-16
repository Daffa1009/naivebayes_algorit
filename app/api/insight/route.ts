import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

type InsightResult = {
  ringkasan: string;
  penyebab: string[];
  saran_bisnis: string[];
};

type ProviderResult = {
  insight: InsightResult;
  model: string;
};

type Failure = {
  provider: string;
  status: number | null;
  message: string;
  body: string;
};

class ProviderError extends Error {
  status: number | null;
  body: string;

  constructor(message: string, status: number | null = null, body = '') {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.body = body;
  }
}

const GEMINI_MODEL_CANDIDATES = [
  'gemini-2.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
];
const GROQ_PRIMARY_MODEL = 'llama-3.3-70b-versatile';
const GROQ_MODEL_PREFERENCES = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
];

// Cache pilihan model yang berhasil dalam proses server agar tidak mengulang 404 tiap request.
let geminiPreferredModel: string | null = null;
let groqPreferredModel: string | null = null;
let groqDiscoveredModels: string[] | null = null;

const SYSTEM_PROMPT = `Kamu adalah analis data dan konsultan bisnis yang menjelaskan hasil model Categorical Naïve Bayes kepada pengguna non-teknis.
Gunakan bahasa Indonesia yang jelas, objektif, sopan, dan mudah dipahami. Jangan mengarang angka atau fakta di luar ringkasan statistik yang diberikan. Jika data evaluasi tidak tersedia (misalnya tidak ada data uji), sebutkan keterbatasan itu secara jujur.
Kembalikan HANYA JSON valid (tanpa markdown, tanpa komentar) dengan struktur persis:
{
  "ringkasan": "satu paragraf ringkasan hasil statistik dan prediksi dalam bahasa sehari-hari",
  "penyebab": ["poin analisis penyebab hasil berdasarkan pola likelihood, prior, dan kualitas/evaluasi data", "..."],
  "saran_bisnis": ["poin rekomendasi tindakan atau saran bisnis praktis yang relevan dengan judul kasus dan fitur yang dianalisis", "..."]
}
Setiap array berisi 3 sampai 5 poin kalimat lengkap yang actionable dan spesifik.`;

// Ambil API key dari env, buang spasi/baris baru dan tanda kutip pembungkus bila ada.
function cleanKey(value: string | undefined): string {
  const raw = (value ?? '').trim();
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

function redact(text: string, secret: string): string {
  if (!secret) return text;
  return text.split(secret).join('***').split(encodeURIComponent(secret)).join('***');
}

function snippet(text: string, max = 500): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}...` : clean;
}

function extractUpstreamMessage(body: string): string {
  try {
    const parsed = JSON.parse(body);
    const err = parsed?.error;
    if (typeof err === 'string') return err;
    if (err && typeof err === 'object') {
      const parts = [err.status, err.message].filter((v) => typeof v === 'string' && v.trim());
      if (parts.length) return parts.join(': ');
    }
    if (typeof parsed?.message === 'string') return parsed.message;
  } catch {
    // Bukan JSON; pakai teks mentah di pemanggil.
  }
  return '';
}

function isModelUnavailable(err: unknown): boolean {
  if (!(err instanceof ProviderError)) return false;
  if (err.status === 404) return true;
  return /no longer available|model.*not found|does not exist|decommissioned|deprecated/i.test(err.message);
}

function buildPrompt(summary: unknown): string {
  return `Berikut ringkasan statistik model Naïve Bayes (bukan data mentah; jangan meminta data baris):

${JSON.stringify(summary, null, 2)}

Buat output JSON dengan 3 bagian:
1. "ringkasan": terjemahkan hasil statistik dan prediksi aktif (jika ada) ke bahasa sehari-hari.
2. "penyebab": jelaskan kenapa hasilnya seperti itu berdasarkan pola likelihood (kategori paling berpengaruh per kelas), prior kelas, serta catatan kualitas/evaluasi data (akurasi, macro F1, kelas minoritas, Laplace alpha).
3. "saran_bisnis": rekomendasi tindakan/saran bisnis praktis yang relevan dengan konteks judul kasus dan fitur yang dianalisis.`;
}

function extractJson(text: string): unknown {
  let t = text.trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start >= 0 && end > start) t = t.slice(start, end + 1);
  try {
    return JSON.parse(t);
  } catch (err) {
    throw new ProviderError(
      `Respons AI bukan JSON valid (${err instanceof Error ? err.message : 'parse error'}). Cuplikan: ${snippet(text, 300)}`,
      null,
      text,
    );
  }
}

function toText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean).join('\n\n');
  return value == null ? '' : String(value).trim();
}

function toList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === 'string') {
    return value
      .split(/\n+/)
      .map((s) => s.trim().replace(/^(?:[-*•]|\d+[.)])\s*/, ''))
      .filter(Boolean);
  }
  return [];
}

function normalizeInsight(raw: unknown, rawText: string): InsightResult {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const ringkasan = toText(obj.ringkasan);
  const penyebab = toList(obj.penyebab);
  const saran_bisnis = toList(obj.saran_bisnis ?? obj.saran);
  if (!ringkasan && !penyebab.length && !saran_bisnis.length) {
    throw new ProviderError(
      `Respons AI tidak berisi field ringkasan/penyebab/saran_bisnis yang valid. Cuplikan: ${snippet(rawText, 300)}`,
      null,
      rawText,
    );
  }
  return { ringkasan, penyebab, saran_bisnis };
}

async function fetchWithTimeout(url: string, init: RequestInit, provider: string, ms = 30000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (err) {
    const reason = err instanceof Error
      ? (err.name === 'AbortError' ? `timeout setelah ${ms / 1000} detik` : err.message)
      : String(err);
    throw new ProviderError(`Permintaan jaringan ke ${provider} gagal: ${reason}`);
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiModel(apiKey: string, model: string, prompt: string): Promise<InsightResult> {
  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 4096,
          responseMimeType: 'application/json',
        },
      }),
    },
    'Gemini',
  );

  const bodyText = await res.text().catch(() => '');
  const safeBody = redact(bodyText, apiKey);

  if (!res.ok) {
    const upstreamMsg = extractUpstreamMessage(safeBody);
    throw new ProviderError(
      `Gemini (${model}) HTTP ${res.status}${upstreamMsg ? `: ${upstreamMsg}` : safeBody ? `: ${snippet(safeBody)}` : ''}`,
      res.status,
      safeBody,
    );
  }

  let data: any;
  try {
    data = JSON.parse(bodyText);
  } catch {
    throw new ProviderError(`Gemini (${model}) mengembalikan respons non-JSON. Cuplikan: ${snippet(safeBody, 300)}`, res.status, safeBody);
  }

  const text = (Array.isArray(data?.candidates?.[0]?.content?.parts) ? data.candidates[0].content.parts : [])
    .filter((p: { thought?: boolean }) => !p?.thought)
    .map((p: { text?: string }) => p?.text ?? '')
    .join('');

  if (!text.trim()) {
    const finishReason = data?.candidates?.[0]?.finishReason;
    const blockReason = data?.promptFeedback?.blockReason;
    const reasonParts = [
      finishReason ? `finishReason=${finishReason}` : '',
      blockReason ? `blockReason=${blockReason}` : '',
    ].filter(Boolean);
    throw new ProviderError(
      `Gemini (${model}) tidak mengembalikan teks${reasonParts.length ? ` (${reasonParts.join(', ')})` : ''}. Cuplikan: ${snippet(safeBody, 300)}`,
      res.status,
      safeBody,
    );
  }

  return normalizeInsight(extractJson(text), text);
}

async function callGemini(apiKey: string, prompt: string): Promise<ProviderResult> {
  const candidates = geminiPreferredModel
    ? [geminiPreferredModel, ...GEMINI_MODEL_CANDIDATES.filter((m) => m !== geminiPreferredModel)]
    : GEMINI_MODEL_CANDIDATES;
  let lastError: unknown;
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    try {
      const insight = await callGeminiModel(apiKey, model, prompt);
      geminiPreferredModel = model;
      return { insight, model };
    } catch (err) {
      lastError = err;
      const next = candidates[i + 1];
      if (!isModelUnavailable(err) || !next) throw err;
      console.warn(`[api/insight] Model Gemini "${model}" tidak tersedia, mencoba "${next}": ${err instanceof Error ? err.message : err}`);
    }
  }
  throw lastError;
}

async function discoverGroqModels(apiKey: string): Promise<string[]> {
  if (groqDiscoveredModels) return groqDiscoveredModels;
  const res = await fetchWithTimeout(
    'https://api.groq.com/openai/v1/models',
    { headers: { Authorization: `Bearer ${apiKey}` } },
    'Groq',
  );
  const bodyText = await res.text().catch(() => '');
  if (!res.ok) {
    const upstreamMsg = extractUpstreamMessage(bodyText);
    throw new ProviderError(
      `Gagal mengambil daftar model Groq HTTP ${res.status}${upstreamMsg ? `: ${upstreamMsg}` : bodyText ? `: ${snippet(bodyText)}` : ''}`,
      res.status,
      redact(bodyText, apiKey),
    );
  }
  try {
    const data = JSON.parse(bodyText);
    const ids = (Array.isArray(data?.data) ? data.data : [])
      .map((m: { id?: string }) => m?.id)
      .filter((id: unknown): id is string => typeof id === 'string' && !!id);
    groqDiscoveredModels = ids;
    return ids;
  } catch {
    throw new ProviderError(`Daftar model Groq bukan JSON valid. Cuplikan: ${snippet(bodyText, 300)}`, res.status, redact(bodyText, apiKey));
  }
}

async function pickNextGroqModel(apiKey: string, tried: Set<string>): Promise<string | null> {
  const available = await discoverGroqModels(apiKey);
  for (const pref of GROQ_MODEL_PREFERENCES) {
    if (!tried.has(pref) && available.includes(pref)) return pref;
  }
  return available.find((id) => !tried.has(id) && !/whisper|guard|tts|orpheus|transcribe|embedding|moderation/i.test(id)) ?? null;
}

async function callGroqModel(apiKey: string, model: string, prompt: string): Promise<InsightResult> {
  const res = await fetchWithTimeout(
    'https://api.groq.com/openai/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: prompt },
        ],
      }),
    },
    'Groq',
  );

  const bodyText = await res.text().catch(() => '');
  const safeBody = redact(bodyText, apiKey);

  if (!res.ok) {
    const upstreamMsg = extractUpstreamMessage(safeBody);
    throw new ProviderError(
      `Groq (${model}) HTTP ${res.status}${upstreamMsg ? `: ${upstreamMsg}` : safeBody ? `: ${snippet(safeBody)}` : ''}`,
      res.status,
      safeBody,
    );
  }

  let data: any;
  try {
    data = JSON.parse(bodyText);
  } catch {
    throw new ProviderError(`Groq (${model}) mengembalikan respons non-JSON. Cuplikan: ${snippet(safeBody, 300)}`, res.status, safeBody);
  }

  const text = data?.choices?.[0]?.message?.content ?? '';
  if (!String(text).trim()) {
    throw new ProviderError(`Groq (${model}) tidak mengembalikan teks. Cuplikan: ${snippet(safeBody, 300)}`, res.status, safeBody);
  }

  return normalizeInsight(extractJson(String(text)), String(text));
}

async function callGroq(apiKey: string, prompt: string): Promise<ProviderResult> {
  const tried = new Set<string>();
  let model: string | null = groqPreferredModel ?? GROQ_PRIMARY_MODEL;
  let lastError: unknown;

  while (model) {
    tried.add(model);
    try {
      const insight = await callGroqModel(apiKey, model, prompt);
      groqPreferredModel = model;
      return { insight, model };
    } catch (err) {
      lastError = err;
      if (!isModelUnavailable(err)) throw err;
      let next: string | null = null;
      try {
        next = await pickNextGroqModel(apiKey, tried);
      } catch (discoveryErr) {
        // Simpan error asli model sebagai penyebab utama; pengganti tidak ditemukan.
        console.warn(`[api/insight] Gagal mencari model Groq pengganti: ${discoveryErr instanceof Error ? discoveryErr.message : discoveryErr}`);
      }
      if (!next) break;
      console.warn(`[api/insight] Model Groq "${model}" tidak tersedia, mencoba "${next}": ${err instanceof Error ? err.message : err}`);
      model = next;
    }
  }
  throw lastError;
}

function toFailure(provider: string, err: unknown): Failure {
  if (err instanceof ProviderError) {
    return { provider, status: err.status, message: err.message, body: err.body };
  }
  return {
    provider,
    status: null,
    message: err instanceof Error ? err.message : String(err),
    body: '',
  };
}

function logFailure(failure: Failure) {
  console.error(
    `[api/insight] ${failure.provider} gagal (status: ${failure.status ?? 'n/a'}): ${failure.message}`,
  );
  if (failure.body) {
    console.error(`[api/insight] ${failure.provider} response body: ${failure.body}`);
  }
}

export async function POST(request: Request) {
  let summary: unknown;
  try {
    summary = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format permintaan tidak valid.' }, { status: 400 });
  }
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
    return NextResponse.json({ error: 'Ringkasan statistik wajib dikirim dalam bentuk objek JSON.' }, { status: 400 });
  }
  const serialized = JSON.stringify(summary);
  if (serialized.length > 120_000) {
    return NextResponse.json({ error: 'Ringkasan statistik terlalu besar untuk dianalisis.' }, { status: 413 });
  }

  const geminiKey = cleanKey(process.env.GEMINI_API_KEY);
  const groqKey = cleanKey(process.env.GROQ_API_KEY);
  if (!geminiKey && !groqKey) {
    return NextResponse.json(
      {
        error:
          'API key belum dikonfigurasi. Tambahkan GEMINI_API_KEY (utama) dan opsional GROQ_API_KEY (cadangan) di file .env.local, lalu jalankan ulang server.',
      },
      { status: 503 },
    );
  }

  const prompt = buildPrompt(summary);
  const failures: Failure[] = [];

  if (geminiKey) {
    try {
      const { insight, model } = await callGemini(geminiKey, prompt);
      return NextResponse.json({ ...insight, provider: `gemini: ${model}` });
    } catch (err) {
      const failure = toFailure('Gemini', err);
      logFailure(failure);
      failures.push(failure);
    }
  }

  if (groqKey) {
    try {
      const { insight, model } = await callGroq(groqKey, prompt);
      return NextResponse.json({ ...insight, provider: `groq: ${model}` });
    } catch (err) {
      const failure = toFailure('Groq', err);
      logFailure(failure);
      failures.push(failure);
    }
  }

  const detailMessage = failures.map((f) => f.message).join(' | ');
  console.error(`[api/insight] Semua provider gagal: ${detailMessage}`);
  return NextResponse.json(
    {
      error: `Gagal mendapatkan insight dari AI. ${detailMessage}`,
      failures: failures.map(({ provider, status, message }) => ({ provider, status, message })),
    },
    { status: 502 },
  );
}
