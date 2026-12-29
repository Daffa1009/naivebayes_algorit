import { Row, isNumericCol } from './nb';

export type DetectedConfig = {
  target: string;
  features: string[];
  bins: Record<string, number>;
  split: 'random' | 'column';
  splitCol: string;
  /** Peringatan singkat bila deteksi ragu-ragu; kosong bila yakin. */
  warn: string;
  source: 'keyword' | 'rightmost' | 'smallest' | 'fallback';
};

const s = (v: any) => String(v ?? '').trim();

/** Pecah nama kolom menjadi token: camelCase, spasi, garis bawah, tanda baca. */
function tokensOf(header: string): string[] {
  return header
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Nama tanpa huruf besar/kecil, spasi, garis bawah, dan tanda baca. */
const norm = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, '');

const IDENTITY_TOKENS = new Set(['id', 'kode', 'no', 'nomor', 'nama', 'name', 'inisial']);
const IDENTITY_SUBSTR = ['kode', 'nomor', 'nama', 'name', 'inisial'];
const SPLIT_TOKENS = new Set(['set', 'split', 'fold', 'subset', 'partisi']);
const TARGET_KEYWORDS = [
  'kepuasan', 'label', 'target', 'class', 'kelas', 'kategori',
  'status', 'hasil', 'outcome', 'churn', 'spam', 'y',
];

type ColStat = { uniq: string[]; nUniq: number };

function statColumns(rs: Row[], headers: string[]): Record<string, ColStat> {
  const out: Record<string, ColStat> = {};
  headers.forEach((h) => {
    const seen = new Set<string>();
    const uniq: string[] = [];
    rs.forEach((r) => {
      const v = s(r[h]);
      if (v !== '' && !seen.has(v)) { seen.add(v); uniq.push(v); }
    });
    out[h] = { uniq, nUniq: uniq.length };
  });
  return out;
}

/**
 * Deteksi otomatis kolom target, fitur, dan pembagian data dari isi dataset.
 * Aturan (berurutan):
 *  - Target prioritas 1: nama kolom mengandung kepuasan/label/target/class/kelas/
 *    kategori/status/hasil/outcome/churn/spam/y (tanpa peduli huruf besar/spasi/_). Untuk "y"
 *    dicocokkan sebagai token utuh agar tidak menangkap kata lain yang kebetulan berisi huruf y.
 *  - Target prioritas 2: kolom paling kanan bila kategorikal (2–10 nilai unik).
 *  - Target prioritas 3: kolom kategorikal dengan nilai unik paling sedikit (2–10).
 *  - Fitur: semua kolom kategorikal selain target, identitas, dan penanda split.
 *  - Split: kolom penanda split (nama mengandung set/split/fold/subset/partisi dan
 *    tepat 2 nilai unik) → "column"; jika tidak ada → "random".
 */
export function detectConfig(rs: Row[]): DetectedConfig {
  const headers = rs[0] ? Object.keys(rs[0]) : [];
  const N = rs.length;
  const stats = statColumns(rs, headers);
  const bins: Record<string, number> = {};
  headers.forEach((h) => { if (isNumericCol(rs, h)) bins[h] = 3; });

  // --- Kolom identitas ---
  const isIdentity = (h: string): boolean => {
    const toks = tokensOf(h);
    if (toks.some((t) => IDENTITY_TOKENS.has(t))) return true;
    const n = norm(h);
    if (IDENTITY_SUBSTR.some((k) => n.includes(k))) return true;
    // Nilai unik hampir sama dengan jumlah baris (≥90%).
    return N >= 5 && stats[h].nUniq * 10 >= N * 9;
  };

  // --- Kolom penanda split: nama cocok + tepat 2 nilai unik ---
  const splitCol = headers.find(
    (h) => tokensOf(h).some((t) => SPLIT_TOKENS.has(t)) && stats[h].nUniq === 2,
  ) ?? '';

  const identity = new Set(headers.filter((h) => isIdentity(h)));
  const base = headers.filter((h) => h !== splitCol && !identity.has(h) && stats[h].nUniq >= 2);
  // Kolom kandidat label: kategorikal (bukan numerik kontinu) atau numerik dengan kelas sedikit.
  const labelCandidates = base.filter((h) => !isNumericCol(rs, h) || stats[h].nUniq <= 10);
  // Kategorikal untuk prioritas 2 & 3: 2–10 nilai unik, bukan numerik kontinu.
  const isClassCol = (h: string) => stats[h].nUniq >= 2 && stats[h].nUniq <= 10 && !isNumericCol(rs, h);

  let target = '';
  let source: DetectedConfig['source'] = 'fallback';
  let warn = '';

  // Prioritas 1: kata kunci pada nama kolom.
  for (const kw of TARGET_KEYWORDS) {
    const matches = labelCandidates.filter((h) => {
      if (kw.length === 1) {
        return norm(h) === kw || tokensOf(h).includes(kw);
      }
      return norm(h).includes(kw);
    });
    if (!matches.length) continue;
    const exact = matches.filter((h) => norm(h) === kw);
    const pool = exact.length ? exact : matches;
    const plausible = pool.filter(isClassCol);
    const from = plausible.length ? plausible : pool;
    target = from[from.length - 1];
    source = 'keyword';
    if (!exact.length && matches.length > 1) {
      const list = matches.slice(0, 3).join(', ');
      warn = `Beberapa kolom cocok sebagai target (${list}). Periksa kembali pilihan kolom target.`;
    }
    break;
  }

  if (!target) {
    // Prioritas 2: kolom paling kanan bila kategorikal.
    const last = headers[headers.length - 1];
    if (last && base.includes(last) && isClassCol(last)) {
      target = last;
      source = 'rightmost';
      warn = 'Kolom target tidak dikenali dari namanya dan dipilih dari kolom paling kanan. Periksa kembali pilihan kolom target.';
    } else {
      // Prioritas 3: kolom kategorikal dengan nilai unik paling sedikit (2–10).
      const classCols = base.filter(isClassCol);
      if (classCols.length) {
        target = classCols.reduce((best, h) => (stats[h].nUniq <= stats[best].nUniq ? h : best));
        source = 'smallest';
        warn = 'Kolom target tidak dikenali dari namanya dan dipilih dari pola data. Periksa kembali pilihan kolom target.';
      }
    }
  }

  if (!target) {
    // Tidak ada kandidat yang cocok: jangan diam-diam menebak, beri peringatan jelas.
    const pool = base.length ? base : headers;
    target = pool[pool.length - 1] ?? '';
    source = 'fallback';
    warn = 'Tidak ada kolom target yang cocok terdeteksi otomatis. Pilih kolom target secara manual.';
  }

  // --- Fitur: kategorikal selain target/identitas/split ---
  let features = base.filter((h) => h !== target && !isNumericCol(rs, h));
  if (!features.length) {
    // Fallback agar dataset numerik tetap bisa dipakai: sertakan kolom non-identitas
    // yang tersisa (numerik akan otomatis dibinning).
    const fb = base.filter((h) => h !== target);
    if (fb.length) {
      features = fb;
      const msg = 'Tidak ada kolom kategorikal yang tersisa; kolom numerik disertakan sebagai fitur dengan binning. Periksa kembali pilihan kolom fitur.';
      warn = warn ? `${warn} ${msg}` : msg;
    }
  }

  return {
    target,
    features,
    bins,
    split: splitCol ? 'column' : 'random',
    splitCol,
    warn,
    source,
  };
}
