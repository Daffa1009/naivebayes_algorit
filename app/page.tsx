'use client';
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Built,
  Cfg,
  LooRow,
  LooSummary,
  Row,
  build,
  isNumericCol,
  looContext,
  looFold,
  predict,
  summarizeLoo,
} from '@/lib/nb';
import { detectCodeCol, detectNameCol, rowLabel } from '@/lib/columns';
import { DetectedConfig, detectConfig } from '@/lib/auto';
import Dashboard from '@/components/Dashboard';
import { ClassDistributionChart, colorAt } from '@/components/Charts';
import {
  IconClose,
  IconDownload,
  IconEdit,
  IconMenu,
  IconMoon,
  IconPanelLeft,
  IconSearch,
  IconSun,
  IconUpload,
} from '@/components/Icons';

const DEFAULT_TITLE = 'Klasifikasi Naïve Bayes';
// Ubah label/nama file menjadi judul kasus Title Case: buang ekstensi, ganti _ / - dengan spasi.
const titleFrom = (name: string) => name
  .replace(/\.[^.]+$/, '')
  .replace(/[_-]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/\p{L}[\p{L}']*/gu, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
const pct = (n: number) => (n * 100).toFixed(2) + '%';
const sc = (n: number) => (n === 0 || n >= 1e-6 ? n.toFixed(6) : n.toExponential(3));
const mk = (h: string, lines: string) => lines.trim().split('\n').map((l) => Object.fromEntries(l.trim().split(' ').map((v, i) => [h.split(',')[i], v])) as Row);
const DEMOS: Record<string, Row[]> = {
  'Contoh kasus: Churn': mk('Lama Berlangganan,Jumlah Keluhan,Metode Bayar,Churn', `Baru Banyak Manual Ya
Lama Sedikit Otomatis Tidak
Baru Banyak Manual Ya
Lama Sedikit Otomatis Tidak
Baru Sedikit Manual Tidak
Lama Sedikit Manual Ya
Baru Banyak Otomatis Ya
Lama Sedikit Otomatis Tidak
Lama Sedikit Manual Tidak
Baru Banyak Manual Ya
Lama Banyak Otomatis Tidak
Baru Sedikit Otomatis Tidak`),
  'Contoh kasus: Spam': mk('Tautan,Kata Promosi,Pengirim Dikenal,Lampiran,Subjek,Spam', `Ada Ada Tidak Ada Berlebihan Ya
Ada Ada Tidak Tidak Berlebihan Ya
Ada Tidak Tidak Ada Berlebihan Ya
Ada Ada Ya Ada Normal Ya
Ada Ada Tidak Ada Berlebihan Ya
Tidak Ada Tidak Tidak Berlebihan Ya
Ada Tidak Ya Ada Normal Ya
Tidak Ada Tidak Tidak Berlebihan Ya
Tidak Tidak Ya Tidak Normal Tidak
Ada Tidak Ya Ada Normal Tidak
Tidak Ada Ya Tidak Normal Tidak
Ada Tidak Tidak Ada Normal Tidak
Tidak Tidak Ya Ada Normal Tidak
Ada Ada Tidak Tidak Berlebihan Tidak
Tidak Ada Ya Ada Normal Tidak
Tidak Tidak Tidak Tidak Berlebihan Tidak`),
};

type InsightData = { ringkasan: string; penyebab: string[]; saran_bisnis: string[]; provider?: string };
type InsightState = { data: InsightData; fp: string; at: string };
type Respondent = { i: number; code: string; name: string; label: string };
type OutState = { name: string; r: ReturnType<typeof predict>; x: Record<string, string>; resp?: number };
type TabId = 'dasbor' | 'prediksi' | 'prior' | 'evaluasi' | 'dataset' | 'insight';

const TABS: { id: TabId; label: string; badge?: string }[] = [
  { id: 'dasbor', label: 'Dasbor' },
  { id: 'prediksi', label: 'Prediksi' },
  { id: 'prior', label: 'Prior & Likelihood' },
  { id: 'evaluasi', label: 'Evaluasi Model' },
  { id: 'dataset', label: 'Dataset' },
  { id: 'insight', label: 'Insight & Saran AI', badge: 'Tambahan' },
];

const insightToText = (d: InsightData) => [
  'Ringkasan Hasil',
  d.ringkasan,
  '',
  'Kenapa Hasilnya Seperti Ini',
  ...d.penyebab.map((s) => `- ${s}`),
  '',
  'Saran Bisnis / Tindak Lanjut',
  ...d.saran_bisnis.map((s) => `- ${s}`),
].join('\n');

function T({ h, r }: { h: string[]; r: ReactNode[][] }) {
  return (<div className="tbl"><table><thead><tr>{h.map((x, i) => <th key={i}>{x}</th>)}</tr></thead>
    <tbody>{r.map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>);
}
function Bars({ labels, vals, max }: { labels: string[]; vals: number[]; max: number }) {
  return (<><div className="bars">{vals.map((v, i) => <div key={i} title={String(v)} style={{ height: `${(v / (max || 1)) * 100}%`, background: colorAt(i) }} />)}</div>
    <div className="bl">{labels.map((l, i) => <span key={i}>{l}</span>)}</div></>);
}

export default function Home() {
  const [rows, setRows] = useState<Row[]>([]);
  const [src, setSrc] = useState('');
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [tab, setTab] = useState<TabId>('dasbor');
  const [inp, setInp] = useState<Record<string, string>>({});
  const [who, setWho] = useState('Pelanggan Baru');
  const [out, setOut] = useState<OutState | null>(null);
  const [respId, setRespId] = useState<number | null>(null);
  const [respQ, setRespQ] = useState('');
  const [caseTitle, setCaseTitle] = useState(DEFAULT_TITLE);
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const cancelEdit = useRef(false);
  const [insight, setInsight] = useState<InsightState | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightError, setInsightError] = useState('');
  const [insightCopied, setInsightCopied] = useState(false);
  const insightReq = useRef(0);

  // UI state (tidak mengubah perhitungan)
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [dataId, setDataId] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [dsQ, setDsQ] = useState('');
  const [dsSort, setDsSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);
  const [loo, setLoo] = useState<{ fp: string; summary: LooSummary } | null>(null);
  const [looRun, setLooRun] = useState<{ fp: string; done: number; total: number } | null>(null);
  const looRunId = useRef(0);
  const [auto, setAuto] = useState<DetectedConfig | null>(null);

  useEffect(() => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    setTheme(dark ? 'dark' : 'light');
  }, []);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (next === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
    try { localStorage.setItem('nb-theme', next); } catch { /* abaikan */ }
  }

  const headers = rows[0] ? Object.keys(rows[0]) : [];
  const set = (p: Partial<Cfg>) => setCfg((c) => c && { ...c, ...p });
  function load(rs: Row[], label: string, title = titleFrom(label)) {
    if (!rs.length) return;
    const detected = detectConfig(rs);
    insightReq.current++;
    setRows(rs); setSrc(label); setOut(null); setInp({}); setRespId(null); setRespQ(''); setTab('dasbor'); setCaseTitle(title || DEFAULT_TITLE);
    setInsight(null); setInsightLoading(false); setInsightError(''); setInsightCopied(false);
    setDataId((n) => n + 1); setLoadError(''); setDsQ(''); setDsSort(null); setMobileNav(false);
    setAuto(detected);
    setCfg({
      target: detected.target, features: detected.features, alpha: 1, bins: detected.bins,
      split: detected.split, ratio: 0.2, seed: 42, splitCol: detected.splitCol,
    });
  }
  function resetAuto() {
    if (!rows.length) return;
    const detected = detectConfig(rows);
    setCfg((c) => c && {
      ...c,
      target: detected.target,
      features: detected.features,
      bins: detected.bins,
      split: detected.split,
      splitCol: detected.splitCol,
    });
    setAuto(detected);
  }
  function changeTarget(v: string) {
    if (!cfg) return;
    set({ target: v, features: cfg.features.filter((f) => f !== v) });
    setAuto((a) => (a && a.warn ? { ...a, warn: '' } : a));
  }
  function startEditTitle() { setDraftTitle(caseTitle); cancelEdit.current = false; setEditingTitle(true); }
  function commitTitle() {
    if (cancelEdit.current) { cancelEdit.current = false; return; }
    setCaseTitle(draftTitle.trim() || DEFAULT_TITLE);
    setEditingTitle(false);
  }
  async function onFile(f?: File) {
    if (!f) return;
    setLoading(true); setLoadError('');
    try {
      const buf = await f.arrayBuffer();
      await new Promise((r) => setTimeout(r, 60));
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rs = sheet ? XLSX.utils.sheet_to_json<Row>(sheet, { defval: '' }) : [];
      if (!rs.length) throw new Error('File tidak berisi baris data. Pastikan baris pertama adalah header.');
      if (Object.keys(rs[0]).length < 2) throw new Error('Dataset minimal memiliki satu kolom fitur dan satu kolom label.');
      load(rs, f.name);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Gagal membaca file. Pastikan format .xlsx, .xls, atau .csv valid.');
    } finally {
      setLoading(false);
    }
  }
  const b: Built | null = useMemo(() => (cfg && rows.length ? build(rows, cfg) : null), [rows, cfg]);
  const ok = !!b && !b.err;
  const val = (f: string) => inp[f] ?? b!.values[f][0];
  const idCol = cfg ? headers.find((h) => h !== cfg.target && !cfg.features.includes(h)) : undefined;

  // Kolom kode & nama responden bersifat opsional; bila tidak ada, fitur "Pilih Responden" disembunyikan.
  const codeCol = useMemo(() => detectCodeCol(headers, cfg?.target), [headers, cfg?.target]);
  const nameCol = useMemo(() => detectNameCol(headers, cfg?.target), [headers, cfg?.target]);
  const respondents = useMemo<Respondent[]>(() => {
    if (!b || b.err || !cfg || (!codeCol && !nameCol)) return [];
    return b.raw.map((r, i) => {
      const rl = rowLabel(r, i, { codeCol, nameCol });
      return { i, code: rl.code, name: rl.name, label: rl.label };
    });
  }, [b, cfg, codeCol, nameCol]);
  const respList = useMemo(() => {
    const q = respQ.trim().toLowerCase();
    if (!q) return respondents;
    const hit = respondents.filter((r) => r.label.toLowerCase().includes(q) || r.code.toLowerCase().includes(q) || r.name.toLowerCase().includes(q));
    const sel = respId != null ? respondents.find((r) => r.i === respId) : undefined;
    return sel && !hit.includes(sel) ? [sel, ...hit] : hit;
  }, [respondents, respQ, respId]);
  const testSet = useMemo(() => new Set(b && !b.err ? b.test : []), [b]);
  const classCounts = useMemo(
    () => (b && !b.err ? b.classes.map((c) => b.y.filter((v) => v === c).length) : []),
    [b],
  );
  const respInfo = out && out.resp != null && ok && b
    ? { actual: b.y[out.resp] ?? '', pred: out.r.probs ? b.classes[out.r.best] : null, isTest: testSet.has(out.resp) }
    : null;

  // Satu pintu prediksi: dipakai oleh tombol manual maupun "Pilih Responden".
  function runPredict(x: Record<string, string>, name: string, resp?: number) {
    if (!b) return;
    setOut({ name, r: predict(b, x), x, resp });
  }
  function pickRespondent(v: string) {
    if (!b || !ok) return;
    if (v === '') { setRespId(null); setOut((o) => (o && o.resp != null ? null : o)); return; }
    const i = Number(v);
    const row = respondents.find((r) => r.i === i);
    if (!row) return;
    const x = Object.fromEntries(b.features.map((f) => [f, b.X[i][f]]));
    setRespId(i); setInp(x); setWho(row.label);
    runPredict(x, row.label, i);
  }
  function changeInput(f: string, v: string) {
    setInp((p) => ({ ...p, [f]: v }));
    if (respId != null) {
      const row = respondents.find((r) => r.i === respId);
      if (row && who === row.label) setWho('Pelanggan Baru');
      setRespId(null);
      setOut((o) => (o && o.resp != null ? null : o));
    }
  }

  // Leave-One-Out: dihitung bertahap agar UI tidak membeku.
  const modelFp = useMemo(
    () => (cfg && b && ok
      ? `${dataId}|${cfg.target}|${cfg.features.join('\u0001')}|${JSON.stringify(cfg.bins)}|${cfg.alpha}`
      : ''),
    [dataId, cfg, b, ok],
  );
  useEffect(() => {
    looRunId.current++;
    setLoo(null);
    setLooRun(null);
  }, [modelFp]);
  useEffect(() => () => { looRunId.current++; }, []);
  const looValid = loo && loo.fp === modelFp ? loo.summary : null;
  const looProgress = looRun && looRun.fp === modelFp ? looRun : null;

  async function runLoo() {
    if (!b || !ok || !cfg) return;
    const runId = ++looRunId.current;
    const fp = modelFp;
    const ctx = looContext(b);
    const total = ctx.n;
    if (!total) return;
    const alpha = cfg.alpha;
    setLoo(null);
    setLooRun({ fp, done: 0, total });
    const rowsOut: LooRow[] = [];
    const chunk = Math.max(1, Math.min(12, Math.ceil(total / 24)));
    await new Promise((r) => setTimeout(r, 20));
    for (let start = 0; start < total; start += chunk) {
      if (runId !== looRunId.current) return;
      const end = Math.min(total, start + chunk);
      for (let i = start; i < end; i++) rowsOut.push(looFold(ctx, i, alpha));
      setLooRun({ fp, done: end, total });
      await new Promise<void>((r) => setTimeout(r, 0));
    }
    if (runId !== looRunId.current) return;
    setLoo({ fp, summary: summarizeLoo(ctx, rowsOut) });
    setLooRun(null);
  }

  // Dataset tab: pencarian & pengurutan
  const datasetView = useMemo(() => {
    if (!b || b.err) return [];
    const q = dsQ.trim().toLowerCase();
    let list = b.raw.map((r, i) => ({ r, i }));
    if (q) list = list.filter(({ r }) => headers.some((h) => String(r[h] ?? '').toLowerCase().includes(q)));
    if (dsSort) {
      const { key, dir } = dsSort;
      list = [...list].sort((a, c) => {
        const av = String(a.r[key] ?? '').trim();
        const cv = String(c.r[key] ?? '').trim();
        const an = Number(av.replace(',', '.'));
        const cn = Number(cv.replace(',', '.'));
        const bothNum = av !== '' && cv !== '' && isFinite(an) && isFinite(cn);
        const cmp = bothNum ? an - cn : av.localeCompare(cv, 'id', { numeric: true, sensitivity: 'base' });
        return dir === 'asc' ? cmp : -cmp;
      });
    }
    return list;
  }, [b, dsQ, dsSort, headers]);
  function toggleSort(key: string) {
    setDsSort((s) => (s && s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  }

  // Ringkasan statistik saja (tanpa data mentah) untuk dikirim ke /api/insight.
  const insightPayload = useMemo(() => {
    if (!b || !ok || !cfg) return null;
    const fitur = b.features.map((f) => {
      const perKelas: Record<string, { kategori: string; likelihood: number }> = {};
      b.classes.forEach((c) => {
        let bestV = b.values[f][0];
        let bestL = -1;
        b.values[f].forEach((v) => {
          const l = b.lik(f, v, c);
          if (l > bestL) { bestL = l; bestV = v; }
        });
        perKelas[c] = { kategori: bestV, likelihood: Number(bestL.toFixed(6)) };
      });
      return { fitur: f, kategori_paling_berpengaruh: perKelas };
    });
    const prediksiAktif = out && out.r.probs
      ? {
          nama_sampel: out.name,
          nilai_fitur: out.x,
          prediksi_kelas: b.classes[out.r.best],
          probabilitas_persen: Object.fromEntries(b.classes.map((c, i) => [c, Number((out.r.probs![i] * 100).toFixed(2))])),
        }
      : null;
    return {
      judul_kasus: caseTitle,
      kolom_target: cfg.target,
      kelas_target: b.classes.map((c) => ({
        kelas: c,
        prior: Number(b.prior[c].toFixed(6)),
        prior_persen: Number((b.prior[c] * 100).toFixed(2)),
        jumlah_data_latih: b.N[c],
      })),
      fitur,
      evaluasi_model: {
        akurasi_persen: b.test.length ? Number((b.acc * 100).toFixed(2)) : null,
        macro_f1_persen: b.test.length ? Number((b.macro[2] * 100).toFixed(2)) : null,
        laplace_alpha: cfg.alpha,
        jumlah_data_latih: b.train.length,
        jumlah_data_uji: b.test.length,
        catatan_kelas_minoritas: b.warns,
      },
      prediksi_aktif: prediksiAktif,
    };
  }, [b, ok, cfg, caseTitle, out]);
  const insightFp = insightPayload ? JSON.stringify(insightPayload) : '';
  const insightStale = !!insight && insight.fp !== insightFp;

  async function generateInsight() {
    if (!insightPayload || insightLoading) return;
    const reqId = ++insightReq.current;
    const fp = JSON.stringify(insightPayload);
    setInsightLoading(true); setInsightError(''); setInsightCopied(false);
    try {
      const res = await fetch('/api/insight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: fp,
      });
      const data = await res.json().catch(() => ({}));
      if (reqId !== insightReq.current) return;
      if (!res.ok) throw new Error(typeof data?.error === 'string' && data.error ? data.error : `Gagal memuat insight (HTTP ${res.status}).`);
      const list = (v: unknown) => (Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean) : v ? [String(v).trim()] : []);
      const norm: InsightData = {
        ringkasan: Array.isArray(data?.ringkasan) ? data.ringkasan.join('\n\n') : String(data?.ringkasan ?? '').trim(),
        penyebab: list(data?.penyebab),
        saran_bisnis: list(data?.saran_bisnis),
        provider: typeof data?.provider === 'string' ? data.provider : undefined,
      };
      if (!norm.ringkasan && !norm.penyebab.length && !norm.saran_bisnis.length) throw new Error('Respons AI kosong. Silakan coba lagi.');
      setInsight({ data: norm, fp, at: new Date().toLocaleString('id-ID') });
    } catch (e) {
      if (reqId !== insightReq.current) return;
      setInsightError(e instanceof Error ? e.message : 'Terjadi kesalahan saat meminta insight.');
    } finally {
      if (reqId === insightReq.current) setInsightLoading(false);
    }
  }

  async function copyInsight() {
    if (!insight) return;
    const text = insightToText(insight.data);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      }
      setInsightCopied(true);
      setTimeout(() => setInsightCopied(false), 2200);
    } catch {
      setInsightError('Gagal menyalin ke clipboard. Silakan salin teks secara manual.');
    }
  }

  function exportXlsx() {
    if (!b || !ok) return;
    const wb = XLSX.utils.book_new(); const add = (n: string, a: any[][]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a), n);
    add('Prior', [['Kelas', 'N(Cj)', 'Prior'], ...b.classes.map((c) => [c, b.N[c], b.prior[c]])]);
    add('Likelihood', [['Fitur', 'Nilai', ...b.classes.map((c) => 'Freq ' + c), ...b.classes.map((c) => `P(x|${c})`)],
      ...b.features.flatMap((f) => b.values[f].map((v) => [f, v, ...b.classes.map((c) => b.cnt[f][v][c]), ...b.classes.map((c) => b.lik(f, v, c))]))]);
    add('Confusion Matrix', [['Aktual \\ Prediksi', ...b.classes], ...b.classes.map((c, i) => [c, ...b.conf[i]])]);
    add('Metrik', [['Kelas', 'Precision', 'Recall', 'F1', 'Support'], ...b.classes.map((c, i) => [c, b.metrics[i].p, b.metrics[i].r, b.metrics[i].f, b.metrics[i].n]), ['Macro Avg', ...b.macro, '']]);
    add('Hasil Uji', [[...b.features, 'Prediksi', 'Aktual'], ...b.testRows.map((t) => [...b.features.map((f) => b.X[t.i][f]), t.pred, b.y[t.i]])]);
    if (insight) {
      const d = insight.data;
      add('Insight AI', [
        ['Insight & Saran AI', ''],
        ['Judul Kasus', caseTitle],
        ['Dibuat', insight.at],
        ['Sumber AI', d.provider || '-'],
        ['Status Data', insightStale ? 'Data/parameter berubah setelah insight dibuat' : 'Sesuai data saat ini'],
        [],
        ['Ringkasan Hasil', d.ringkasan],
        [],
        ['Kenapa Hasilnya Seperti Ini', ''],
        ...d.penyebab.map((s, i) => [`${i + 1}.`, s]),
        [],
        ['Saran Bisnis / Tindak Lanjut', ''],
        ...d.saran_bisnis.map((s, i) => [`${i + 1}.`, s]),
      ]);
    }
    const fileBase = caseTitle.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim() || 'hasil-naive-bayes';
    XLSX.writeFile(wb, `${fileBase}.xlsx`);
  }

  return (
    <div className={`app${collapsed ? ' nav-collapsed' : ''}${mobileNav ? ' mobile-nav-open' : ''}`}>
      {mobileNav && <button type="button" className="nav-backdrop" aria-label="Tutup panel parameter" onClick={() => setMobileNav(false)} />}
      <aside className="sidebar" aria-label="Parameter Model">
        <div className="sidebar-head">
          <div className="brand"><span className="brand-mark">NB</span><span>Parameter Model</span></div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Ciutkan panel parameter"
            onClick={() => { setCollapsed(true); setMobileNav(false); }}
          >
            <IconPanelLeft className="desktop-only" />
            <IconClose className="mobile-only" />
          </button>
        </div>

        <section className="side-section">
          <h3>Data</h3>
          <label className="file-drop">
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; onFile(f); }}
            />
            <span className="file-drop-title"><IconUpload width={16} height={16} /> Unggah .xlsx / .csv</span>
            <small>Baris 1 = header · tanpa database</small>
          </label>
          <div className="demo-row">
            {Object.keys(DEMOS).map((k) => (
              <button type="button" key={k} className="btn alt sm" onClick={() => load(DEMOS[k], k)}>{k}</button>
            ))}
          </div>
          {loading && <div className="info" role="status">Memuat dataset...</div>}
          {loadError && <div className="warn error" role="alert">{loadError}</div>}
          {cfg && <div className="side-info">Sumber: {src}</div>}
        </section>

        {cfg && (<>
          <section className="side-section">
            <h3>Model</h3>
            <label htmlFor="alpha">Laplace smoothing (α)</label>
            <input id="alpha" type="number" min={0} step={0.5} value={cfg.alpha} onChange={(e) => set({ alpha: Math.max(0, Number(e.target.value)) })} />
            {ok && b && (
              <div className="side-info">
                Data latih {b.train.length} · Data uji {b.test.length}
                {cfg.split === 'random' ? ` (stratified ${Math.round((1 - cfg.ratio) * 100)}:${Math.round(cfg.ratio * 100)}, seed ${cfg.seed})` : cfg.split === 'column' ? ' (dari kolom penanda)' : ' (semua data untuk latih)'}.
              </div>
            )}
            {ok && (
              <button type="button" className="btn block" onClick={exportXlsx}>
                <IconDownload width={16} height={16} /> Unduh hasil (.xlsx)
              </button>
            )}
          </section>

          <section className="side-section">
            <h3>Kolom & Pembagian Data</h3>
            <label htmlFor="target-col">Kolom target (label)</label>
            <select id="target-col" value={cfg.target} onChange={(e) => changeTarget(e.target.value)}>
              {headers.map((h) => <option key={h}>{h}</option>)}
            </select>

            <label>Kolom fitur (hilangkan centang untuk kode/nama)</label>
            <div className="feature-list">
              {headers.filter((h) => h !== cfg.target).map((h) => (
                <div key={h} className="feature-item">
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={cfg.features.includes(h)}
                      onChange={() => set({ features: cfg.features.includes(h) ? cfg.features.filter((f) => f !== h) : [...cfg.features, h] })}
                    />
                    <span>{h}</span>
                  </label>
                  {cfg.features.includes(h) && isNumericCol(rows, h) && (
                    <label className="bin-label">
                      Jumlah rentang untuk {h} (0 = tanpa binning)
                      <input type="number" min={0} value={cfg.bins[h] ?? 0} onChange={(e) => set({ bins: { ...cfg.bins, [h]: Number(e.target.value) } })} />
                    </label>
                  )}
                </div>
              ))}
            </div>

            <label htmlFor="split-mode">Pembagian data</label>
            <select id="split-mode" value={cfg.split} onChange={(e) => set({ split: e.target.value as Cfg['split'] })}>
              <option value="random">Acak stratified (seed tetap)</option>
              <option value="column">Pakai kolom Latih/Uji</option>
              <option value="all">Semua data jadi data latih</option>
            </select>
            {cfg.split === 'random' && (<>
              <label htmlFor="ratio">Porsi data uji (0.1–0.5)</label>
              <input id="ratio" type="number" step={0.05} min={0.1} max={0.5} value={cfg.ratio} onChange={(e) => set({ ratio: Number(e.target.value) })} />
              <label htmlFor="seed">Seed</label>
              <input id="seed" type="number" value={cfg.seed} onChange={(e) => set({ seed: Number(e.target.value) })} />
            </>)}
            {cfg.split === 'column' && (<>
              <label htmlFor="split-col">Kolom penanda (isi: Latih / Uji)</label>
              <select id="split-col" value={cfg.splitCol} onChange={(e) => set({ splitCol: e.target.value })}>
                <option value="">-</option>
                {headers.map((h) => <option key={h}>{h}</option>)}
              </select>
            </>)}

            {auto && (
              <div className="auto-box">
                {auto.warn && <div className="warn side-warn" role="alert">{auto.warn}</div>}
                <p className="auto-note">Dipilih otomatis dari data Anda. Ubah jika perlu.</p>
                <button type="button" className="btn alt sm block" onClick={resetAuto}>Atur ulang otomatis</button>
              </div>
            )}
          </section>
        </>)}
      </aside>

      <main className="main">
        <header className="topbar">
          <button
            type="button"
            className="icon-btn desktop-only"
            aria-label={collapsed ? 'Tampilkan panel parameter' : 'Ciutkan panel parameter'}
            title={collapsed ? 'Tampilkan panel parameter' : 'Ciutkan panel parameter'}
            onClick={() => setCollapsed((c) => !c)}
          >
            <IconPanelLeft />
          </button>
          <button
            type="button"
            className="icon-btn mobile-only"
            aria-label="Buka panel parameter"
            onClick={() => setMobileNav(true)}
          >
            <IconMenu />
          </button>
          <span className="topbar-title">Categorical Naïve Bayes</span>
          <span className="topbar-spacer" />
          <button
            type="button"
            className="icon-btn"
            aria-label={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
            title={theme === 'dark' ? 'Mode terang' : 'Mode gelap'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <IconSun /> : <IconMoon />}
          </button>
        </header>

        <div className="content">
          <div className="title-row">
            {editingTitle ? (
              <input
                className="title-input"
                autoFocus
                value={draftTitle}
                placeholder="Masukkan Judul Kasus..."
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={commitTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); commitTitle(); }
                  else if (e.key === 'Escape') { cancelEdit.current = true; setEditingTitle(false); }
                }}
              />
            ) : (
              <h1 className="case-title" onClick={startEditTitle} title="Klik untuk mengubah judul kasus" role="button" tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startEditTitle(); } }}>
                {caseTitle}
                <IconEdit className="edit-ico" width={18} height={18} />
              </h1>
            )}
          </div>
          <div className="subtitle">
            <span>Categorical Naïve Bayes</span>
            {cfg && (<><span>·</span><span className="source-chip">{src}</span></>)}
          </div>

          {!cfg && (
            <div className="empty-state">
              <div className="empty-icon"><IconUpload width={22} height={22} /></div>
              <h2>Mulai klasifikasi dataset Anda</h2>
              <p>
                Unggah file <b>.xlsx</b>, <b>.xls</b>, atau <b>.csv</b> berlabel di panel Parameter Model, atau coba salah satu
                contoh kasus di bawah. Semua perhitungan berjalan di browser tanpa database.
              </p>
              <div className="empty-steps">
                <div><b>1. Unggah data</b><span>Baris pertama = header, satu kolom label.</span></div>
                <div><b>2. Atur model</b><span>Laplace α, kolom fitur, pembagian data.</span></div>
                <div><b>3. Baca hasil</b><span>Dasbor, prediksi, evaluasi, dan insight AI.</span></div>
              </div>
              <div className="empty-actions">
                {Object.keys(DEMOS).map((k) => (
                  <button type="button" key={k} className="btn" onClick={() => load(DEMOS[k], k)}>{k}</button>
                ))}
                <button type="button" className="btn alt mobile-only" onClick={() => setMobileNav(true)}>
                  <IconUpload width={16} height={16} /> Buka panel unggah
                </button>
              </div>
            </div>
          )}

          {b && b.err && <div className="warn error" role="alert">{b.err}</div>}

          {ok && b && cfg && (<>
            <nav className="tabs" aria-label="Navigasi tab">
              {TABS.map((t) => (
                <button
                  type="button"
                  key={t.id}
                  className={tab === t.id ? 'on' : ''}
                  onClick={() => setTab(t.id)}
                  aria-current={tab === t.id ? 'page' : undefined}
                >
                  {t.label}
                  {t.badge && <span className="tab-badge">{t.badge}</span>}
                </button>
              ))}
            </nav>

            {tab !== 'dasbor' && b.warns.map((w) => <div className="warn" key={w}>{w}</div>)}

            {tab === 'dasbor' && (
              <Dashboard b={b} cfg={cfg} headers={headers} codeCol={codeCol} nameCol={nameCol} idCol={idCol} />
            )}

            {tab === 'prediksi' && (
              <div className="pred-grid">
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Panel Input Data Baru</h2>
                      <p className="panel-sub">Pilih responden untuk mengisi otomatis, atau isi fitur secara manual.</p>
                    </div>
                  </div>
                  {respondents.length > 0 && (
                    <div className="resp-picker">
                      <label htmlFor="resp-search">Pilih Responden</label>
                      <input id="resp-search" type="search" value={respQ} onChange={(e) => setRespQ(e.target.value)} placeholder="Cari kode atau nama responden..." autoComplete="off" />
                      <select aria-label="Pilih Responden" value={respId ?? ''} onChange={(e) => pickRespondent(e.target.value)}>
                        <option value="">— Pilih responden —</option>
                        {respList.map((r) => <option key={r.i} value={r.i}>{r.label}</option>)}
                      </select>
                      <p className="resp-hint">{respList.length
                        ? 'Responden terpilih otomatis mengisi fitur dan menghitung klasifikasi. Mengubah fitur secara manual akan mengosongkan pilihan responden.'
                        : 'Tidak ada responden yang cocok dengan pencarian.'}</p>
                    </div>
                  )}
                  <label htmlFor="who-input">Nama / inisial</label>
                  <input id="who-input" type="text" value={who} onChange={(e) => setWho(e.target.value)} />
                  {b.features.map((f) => (
                    <div key={f}>
                      <label htmlFor={`feat-${f}`}>{f}</label>
                      <select id={`feat-${f}`} value={val(f)} onChange={(e) => changeInput(f, e.target.value)}>
                        {b.values[f].map((v) => <option key={v}>{v}</option>)}
                      </select>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="btn block"
                    onClick={() => runPredict(Object.fromEntries(b.features.map((f) => [f, val(f)])), who, respId ?? undefined)}
                  >
                    Klasifikasikan
                  </button>
                </section>

                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Hasil Klasifikasi &amp; Probabilitas Posterior</h2>
                      <p className="panel-sub">Memakai model Categorical Naïve Bayes yang sama dengan perhitungan manual.</p>
                    </div>
                  </div>
                  {out && out.r.probs ? (<>
                    <div className="pred-hero" style={{ borderLeftColor: colorAt(out.r.best) }}>
                      <div className="pred-label">Prediksi {cfg.target} untuk {out.name}</div>
                      <div className="pred-main">
                        <span className="color-dot" style={{ background: colorAt(out.r.best) }} />
                        <span className="pred-class">{b.classes[out.r.best]}</span>
                        <span className="pred-pct">{pct(out.r.probs[out.r.best])}</span>
                      </div>
                    </div>
                    {respInfo && (
                      <div className="resp-meta">
                        <span className="pill">Kelas aktual: <b>{respInfo.actual || '—'}</b></span>
                        {respInfo.pred && (
                          <span className={`pill ${respInfo.pred === respInfo.actual ? 'ok' : 'no'}`}>
                            {respInfo.pred === respInfo.actual ? '✔ Benar' : '✘ Salah'}
                          </span>
                        )}
                        <span className={`pill ${respInfo.isTest ? 'uji' : 'latih'}`}>{respInfo.isTest ? 'Data Uji' : 'Data Latih'}</span>
                        {!respInfo.isTest && <p className="resp-note">Data latih sudah dilihat model, hasilnya cenderung terlalu bagus.</p>}
                      </div>
                    )}
                    <T h={['Kelas', 'Skor (prior × likelihood)', 'Probabilitas']} r={b.classes.map((c, i) => [c, sc(out.r.scores[i]), pct(out.r.probs![i])])} />
                    <Bars labels={b.classes} vals={out.r.probs.map((p) => p * 100)} max={100} />
                    <details className="details">
                      <summary>Lihat rincian perhitungan</summary>
                      {b.classes.map((c, i) => (
                        <p key={c}>
                          <b>{c}</b>:<br />
                          <code>P({c}) = {b.prior[c].toFixed(4)}{b.features.map((f) => ` × P(${out.x[f]}|${c}) = ${b.lik(f, out.x[f], c).toFixed(4)}`).join('')} → skor {sc(out.r.scores[i])}</code>
                        </p>
                      ))}
                      <p><code>Probabilitas = skor kelas ÷ jumlah semua skor</code></p>
                    </details>
                  </>) : out ? (
                    <div className="warn">Semua skor kelas bernilai 0 (kombinasi fitur belum pernah muncul pada data latih). Naikkan Laplace α menjadi 1.</div>
                  ) : (
                    <div className="info">Pilih responden atau isi nilai fitur, lalu klik <b>Klasifikasikan</b>.</div>
                  )}
                </section>
              </div>
            )}

            {tab === 'prior' && (
              <div className="stack">
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Probabilitas Prior</h2>
                      <p className="panel-sub">{b.train.length} data latih</p>
                    </div>
                  </div>
                  <T h={['Kelas', 'N(Cj)', 'Prior P(Cj)']} r={b.classes.map((c) => [c, b.N[c], b.prior[c].toFixed(6)])} />
                </section>
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Likelihood per Fitur</h2>
                      <p className="panel-sub">Laplace α = {cfg.alpha}</p>
                    </div>
                  </div>
                  {b.features.map((f) => (
                    <div key={f}>
                      <h3 className="subhead">{f}</h3>
                      <T
                        h={['Nilai', ...b.classes.map((c) => 'Freq ' + c), ...b.classes.map((c) => `P(x|${c})`)]}
                        r={b.values[f].map((v) => [v, ...b.classes.map((c) => b.cnt[f][v][c]), ...b.classes.map((c) => b.lik(f, v, c).toFixed(6))])}
                      />
                    </div>
                  ))}
                </section>
              </div>
            )}

            {tab === 'evaluasi' && (<>
              {b.test.length === 0 ? (
                <div className="info">Tidak ada data uji. Ubah pembagian data di panel Parameter Model untuk melihat evaluasi pembagian; Anda tetap bisa menjalankan Leave-One-Out di bawah.</div>
              ) : (
                <div className="stack">
                  <div className="stat-grid">
                    <div className="stat-card">
                      <span className="stat-label">Akurasi data uji</span>
                      <span className="stat-value">{pct(b.acc)}</span>
                      <span className="stat-hint">Data uji {b.test.length} baris</span>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">Prediksi benar</span>
                      <span className="stat-value">{b.testRows.filter((t) => t.pred === b.y[t.i]).length} / {b.test.length}</span>
                      <span className="stat-hint">Sesuai kelas aktual</span>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">Data latih / uji</span>
                      <span className="stat-value">{b.train.length} / {b.test.length}</span>
                      <span className="stat-hint">Pembagian aktif</span>
                    </div>
                  </div>
                  <div className="grid-2">
                    <section className="panel">
                      <h3 className="subhead">Confusion Matrix</h3>
                      <p className="panel-sub">Baris = aktual, kolom = prediksi</p>
                      <T h={['Aktual', ...b.classes]} r={b.classes.map((c, i) => [c, ...b.conf[i]])} />
                    </section>
                    <section className="panel">
                      <h3 className="subhead">Metrik per kelas</h3>
                      <p className="panel-sub">Precision, Recall, F1-Score, dan Support</p>
                      <T
                        h={['Kelas', 'Precision', 'Recall', 'F1-Score', 'Support']}
                        r={[
                          ...b.classes.map((c, i) => [c, pct(b.metrics[i].p), pct(b.metrics[i].r), pct(b.metrics[i].f), b.metrics[i].n]),
                          ['Macro Avg', pct(b.macro[0]), pct(b.macro[1]), pct(b.macro[2]), b.test.length],
                        ]}
                      />
                    </section>
                  </div>
                  <section className="panel">
                    <h3 className="subhead">Hasil prediksi {b.test.length} data uji</h3>
                    <div className="tbl">
                      <table>
                        <thead>
                          <tr>
                            {idCol && <th>{idCol}</th>}
                            {b.features.map((f) => <th key={f}>{f}</th>)}
                            {b.classes.map((c) => <th key={c}>P({c})</th>)}
                            <th>Prediksi</th><th>Aktual</th><th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {b.testRows.map((t) => (
                            <tr key={t.i}>
                              {idCol && <td>{String(b.raw[t.i][idCol])}</td>}
                              {b.features.map((f) => <td key={f}>{b.X[t.i][f]}</td>)}
                              {b.classes.map((c, k) => <td key={c}>{t.probs ? pct(t.probs[k]) : '-'}</td>)}
                              <td>{t.pred}</td>
                              <td>{b.y[t.i]}</td>
                              <td className={t.pred === b.y[t.i] ? '' : 'bad'}>{t.pred === b.y[t.i] ? 'Sesuai' : 'Tidak Sesuai'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>
              )}

              <div className="loo-head">
                <div>
                  <h2>Validasi Leave-One-Out</h2>
                  <p className="panel-sub">
                    Latih model dengan seluruh baris lain, lalu prediksi tiap baris yang ditinggalkan. Memakai α = {cfg.alpha} dan seluruh {b.raw.length} data.
                  </p>
                </div>
                <button type="button" className="btn" onClick={runLoo} disabled={!!looProgress || b.raw.length < 2 || !ok}>
                  {looProgress ? `Menghitung... ${looProgress.done}/${looProgress.total}` : 'Jalankan Leave-One-Out'}
                </button>
              </div>
              {looProgress && (
                <div className="loo-progress" role="status" aria-live="polite">
                  <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={looProgress.total} aria-valuenow={looProgress.done}>
                    <i style={{ width: `${(looProgress.done / Math.max(1, looProgress.total)) * 100}%` }} />
                  </div>
                  <div className="progress-label">
                    Memproses {looProgress.done} dari {looProgress.total} baris ({pct(looProgress.done / Math.max(1, looProgress.total))})...
                  </div>
                </div>
              )}
              {looValid && !looProgress && (() => {
                const splitAcc = b.test.length ? b.acc : null;
                const diff = splitAcc != null ? (looValid.accuracy - splitAcc) * 100 : null;
                const diffHint = diff == null ? 'Tidak ada data uji' : diff >= 0 ? 'LOO lebih tinggi' : 'LOO lebih rendah';
                return (
                  <div className="loo-result">
                    <div className="stat-grid cols-4">
                      <div className="stat-card">
                        <span className="stat-label">Akurasi Leave-One-Out</span>
                        <span className="stat-value">{pct(looValid.accuracy)}</span>
                        <span className="stat-hint">{looValid.n} baris diuji</span>
                      </div>
                      <div className="stat-card">
                        <span className="stat-label">Benar / Salah</span>
                        <span className="stat-value">{looValid.correct} / {looValid.wrong}</span>
                        <span className="stat-hint">Dari {looValid.n} baris</span>
                      </div>
                      <div className="stat-card">
                        <span className="stat-label">Akurasi pembagian Latih/Uji</span>
                        <span className="stat-value">{splitAcc != null ? pct(splitAcc) : '—'}</span>
                        <span className="stat-hint">{b.train.length} latih · {b.test.length} uji</span>
                      </div>
                      <div className="stat-card">
                        <span className="stat-label">Selisih LOO − Uji</span>
                        <span className="stat-value">{diff != null ? `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} poin` : '—'}</span>
                        <span className="stat-hint">{diffHint}</span>
                      </div>
                    </div>
                    <section className="panel">
                      <h3 className="subhead">Rincian benar per kelas</h3>
                      <T
                        h={['Kelas', 'Jumlah data', 'Benar', 'Salah', 'Akurasi']}
                        r={[
                          ...looValid.perClass.map((pc) => [pc.kelas, pc.n, pc.correct, pc.wrong, pct(pc.accuracy)]),
                          ['Total', looValid.n, looValid.correct, looValid.wrong, pct(looValid.accuracy)],
                        ]}
                      />
                    </section>
                    <p className="note">Akurasi satu kali pembagian data bisa terlalu optimistis; Leave-One-Out menguji seluruh data.</p>
                  </div>
                );
              })()}
              {!looValid && !looProgress && (
                <div className="info">
                  Tekan tombol <b>Jalankan Leave-One-Out</b> untuk menguji model pada seluruh data satu per satu tanpa memblokir tampilan.
                </div>
              )}
            </>)}

            {tab === 'dataset' && (
              <div className="stack">
                <div className="toolbar">
                  <div className="search-wrap">
                    <span className="search-ico"><IconSearch width={15} height={15} /></span>
                    <input type="search" aria-label="Cari data" placeholder="Cari data di semua kolom..." value={dsQ} onChange={(e) => setDsQ(e.target.value)} />
                  </div>
                  <span className="count-label">Menampilkan {datasetView.length} dari {b.raw.length} baris data valid · sumber: {src}</span>
                </div>
                <div className="tbl" style={{ maxHeight: 520 }}>
                  <table>
                    <thead>
                      <tr>
                        {headers.map((h) => {
                          const sortState = dsSort?.key === h ? (dsSort.dir === 'asc' ? 'ascending' : 'descending') : 'none';
                          return (
                            <th key={h} aria-sort={sortState as 'ascending' | 'descending' | 'none'}>
                              <button type="button" className="sort-btn" onClick={() => toggleSort(h)} title={`Urutkan berdasarkan ${h}`}>
                                {h}{dsSort?.key === h ? (dsSort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                              </button>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {datasetView.map(({ r, i }) => (
                        <tr key={i}>{headers.map((h) => <td key={h}>{String(r[h] ?? '')}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                  {!datasetView.length && <div className="empty">Tidak ada baris yang cocok dengan pencarian.</div>}
                </div>
                <section className="panel">
                  <div className="chart-head">
                    <div>
                      <h3 className="chart-title">Distribusi Kelas</h3>
                      <p className="chart-sub">Dataset bersih · {b.raw.length} data valid</p>
                    </div>
                  </div>
                  <ClassDistributionChart classes={b.classes} counts={classCounts} />
                </section>
              </div>
            )}

            {tab === 'insight' && (<>
              <div className="insight-head">
                <div>
                  <h2>Insight &amp; Saran AI <span className="tab-badge">Tambahan</span></h2>
                  <p className="panel-sub">
                    AI menganalisis ringkasan statistik model (prior, kategori paling berpengaruh per kelas, evaluasi, dan prediksi aktif bila ada) — bukan dataset mentah. Insight tidak dibuat otomatis saat parameter berubah; tekan tombol untuk menghemat kuota API.
                  </p>
                </div>
                <button type="button" className="btn insight-btn" onClick={generateInsight} disabled={insightLoading || !insightPayload}>
                  {insightLoading ? 'Menganalisis...' : insight ? (insightStale ? 'Perbarui Insight & Saran AI' : 'Generate Ulang Insight & Saran AI') : 'Generate Insight & Saran AI'}
                </button>
              </div>
              {insightError && <div className="warn error" role="alert">{insightError}</div>}
              {insightLoading && <div className="info insight-loading">Sedang meminta analisis ke AI, mohon tunggu beberapa detik...</div>}
              {insight && insightStale && (
                <div className="warn">Data, parameter, atau judul kasus telah berubah sejak insight ini dibuat. Tekan tombol “Perbarui Insight & Saran AI” untuk memperbarui hasil.</div>
              )}
              {insight && (
                <>
                  <div className="insight-meta">
                    <span>Dibuat: {insight.at}</span>
                    {insight.data.provider && <span>Sumber AI: {insight.data.provider}</span>}
                    <button className="btn alt sm" type="button" onClick={copyInsight}>{insightCopied ? '✅ Tersalin!' : '📋 Salin Insight'}</button>
                  </div>
                  <div className="insight-card">
                    <h3>📝 Ringkasan Hasil</h3>
                    {insight.data.ringkasan && <p>{insight.data.ringkasan}</p>}
                  </div>
                  <div className="insight-card">
                    <h3>🔍 Kenapa Hasilnya Seperti Ini</h3>
                    {insight.data.penyebab.length > 0 && <ul>{insight.data.penyebab.map((s, i) => <li key={i}>{s}</li>)}</ul>}
                  </div>
                  <div className="insight-card">
                    <h3>🎯 Saran Bisnis / Tindak Lanjut</h3>
                    {insight.data.saran_bisnis.length > 0 && <ul>{insight.data.saran_bisnis.map((s, i) => <li key={i}>{s}</li>)}</ul>}
                  </div>
                  <p className="panel-sub">Insight ini otomatis disertakan pada ekspor laporan (.xlsx) sebagai lembar “Insight AI”. Hasil AI bersifat pendamping analisis; tetap verifikasi dengan data dan pertimbangan bisnis Anda.</p>
                </>
              )}
              {!insight && !insightLoading && !insightError && (
                <div className="info">Belum ada insight. Klik tombol <b>Generate Insight & Saran AI</b> untuk mendapatkan ringkasan, analisis penyebab, dan saran bisnis berdasarkan kondisi model saat ini.</div>
              )}
            </>)}
          </>)}
        </div>
      </main>
    </div>
  );
}
