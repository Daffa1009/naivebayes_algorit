export type Row = Record<string, any>;
export type Cfg = { target: string; features: string[]; alpha: number; bins: Record<string, number>; split: 'random' | 'column' | 'all'; ratio: number; seed: number; splitCol: string };
export interface Built {
  err: string; raw: Row[]; X: Record<string, string>[]; y: string[]; classes: string[]; features: string[];
  train: number[]; test: number[]; values: Record<string, string[]>; N: Record<string, number>; prior: Record<string, number>;
  cnt: Record<string, Record<string, Record<string, number>>>; lik: (f: string, v: string, c: string) => number;
  conf: number[][]; metrics: { p: number; r: number; f: number; n: number }[]; acc: number; macro: number[]; testRows: { i: number; probs: number[] | null; pred: string }[]; warns: string[];
}
const s = (v: any) => String(v ?? '').trim();
const toN = (v: any) => Number(String(v).replace(',', '.'));
export const isNumericCol = (rows: Row[], col: string) => new Set(rows.map((r) => s(r[col]))).size > 6 && rows.every((r) => s(r[col]) !== '' && isFinite(toN(r[col])));
const mulberry = (a: number) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function predict(b: Built, x: Record<string, string>) {
  const lg = b.classes.map((c) => (b.N[c] ? Math.log(b.prior[c]) + b.features.reduce((a, f) => a + Math.log(b.lik(f, x[f], c)), 0) : -Infinity));
  const m = Math.max(...lg);
  let probs: number[] | null = null;
  if (m !== -Infinity) { const e = lg.map((l) => Math.exp(l - m)); const t = e.reduce((a, v) => a + v, 0); probs = e.map((v) => v / t); }
  return { scores: lg.map(Math.exp), probs, best: probs ? probs.indexOf(Math.max(...probs)) : -1 };
}

export function build(all: Row[], cfg: Cfg): Built {
  const raw = all.filter((r) => s(r[cfg.target]));
  const classes = Array.from(new Set(raw.map((r) => s(r[cfg.target]))));
  if (!cfg.features.length) return { err: 'Pilih minimal 1 fitur.' } as Built;
  if (classes.length < 2 || classes.length > 12) return { err: `Kolom target "${cfg.target}" punya ${classes.length} kelas unik; harus 2 sampai 12.` } as Built;
  const rng: Record<string, [number, number]> = {};
  cfg.features.forEach((f) => { if (cfg.bins[f] >= 2) { const v = raw.map((r) => toN(r[f])).filter(isFinite); rng[f] = [Math.min(...v), Math.max(...v)]; } });
  const cell = (r: Row, f: string) => {
    const k = cfg.bins[f]; if (!(k >= 2)) return s(r[f]) || '(kosong)';
    const [lo, hi] = rng[f]; const v = toN(r[f]); if (!isFinite(v)) return '(kosong)';
    const w = (hi - lo) / k || 1; const i = Math.min(k - 1, Math.floor((v - lo) / w));
    return `R${i + 1} [${+(lo + i * w).toFixed(2)}–${+(lo + (i + 1) * w).toFixed(2)}]`;
  };
  const X = raw.map((r) => Object.fromEntries(cfg.features.map((f) => [f, cell(r, f)])));
  const y = raw.map((r) => s(r[cfg.target]));
  let test: number[] = [];
  if (cfg.split === 'column') test = raw.map((r, i) => (/^(uji|test|testing)$/i.test(s(r[cfg.splitCol])) ? i : -1)).filter((i) => i >= 0);
  else if (cfg.split === 'random') {
    const rand = mulberry(cfg.seed);
    classes.forEach((c) => {
      const idx = y.map((v, i) => (v === c ? i : -1)).filter((i) => i >= 0);
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
      const n = idx.length < 2 ? 0 : Math.min(idx.length - 1, Math.max(1, Math.round(idx.length * cfg.ratio)));
      test.push(...idx.slice(0, n));
    });
    test.sort((a, b) => a - b);
  }
  const ts = new Set(test); const train = raw.map((_, i) => i).filter((i) => !ts.has(i));
  const values = Object.fromEntries(cfg.features.map((f) => [f, Array.from(new Set(X.map((x) => x[f])))]));
  const zero = () => Object.fromEntries(classes.map((c) => [c, 0])) as Record<string, number>;
  const N = zero(); const cnt: Built['cnt'] = {};
  cfg.features.forEach((f) => { cnt[f] = {}; values[f].forEach((v) => (cnt[f][v] = zero())); });
  train.forEach((i) => { N[y[i]]++; cfg.features.forEach((f) => cnt[f][X[i][f]][y[i]]++); });
  const prior = Object.fromEntries(classes.map((c) => [c, N[c] / train.length]));
  const lik = (f: string, v: string, c: string) => (cnt[f][v][c] + cfg.alpha) / (N[c] + cfg.alpha * values[f].length);
  const b = { err: '', raw, X, y, classes, features: cfg.features, train, test, values, N, prior, cnt, lik } as Built;
  const K = classes.length; b.conf = classes.map(() => new Array(K).fill(0));
  b.testRows = test.map((i) => { const p = predict(b, X[i]); const pred = p.best >= 0 ? classes[p.best] : '-'; if (p.best >= 0) b.conf[classes.indexOf(y[i])][p.best]++; return { i, probs: p.probs, pred }; });
  b.metrics = classes.map((_, k) => {
    const tp = b.conf[k][k], rs = b.conf[k].reduce((a, v) => a + v, 0), cs = b.conf.reduce((a, r) => a + r[k], 0);
    const p = cs ? tp / cs : 0, r = rs ? tp / rs : 0; return { p, r, f: p + r ? (2 * p * r) / (p + r) : 0, n: rs };
  });
  b.acc = test.length ? b.testRows.filter((t) => t.pred === y[t.i]).length / test.length : 0;
  b.macro = [0, 1, 2].map((k) => b.metrics.reduce((a, m) => a + [m.p, m.r, m.f][k], 0) / K);
  b.warns = [];
  classes.forEach((c) => { if (N[c] < 5) b.warns.push(`Kelas "${c}" hanya punya ${N[c]} data latih, model sulit mempelajarinya. Lihat Macro Average, bukan hanya akurasi.`); });
  if (cfg.alpha === 0) b.warns.push('Laplace α = 0: nilai fitur yang tidak muncul pada suatu kelas membuat skor kelas itu menjadi 0.');
  return b;
}
