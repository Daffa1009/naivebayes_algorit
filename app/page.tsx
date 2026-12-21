'use client';
import { ReactNode, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Built, Cfg, Row, build, isNumericCol, predict } from '@/lib/nb';

const DEFAULT_TITLE = 'Klasifikasi Naïve Bayes';
// Ubah label/nama file menjadi judul kasus Title Case: buang ekstensi, ganti _ / - dengan spasi.
const titleFrom = (name: string) => name
  .replace(/\.[^.]+$/, '')
  .replace(/[_-]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/\p{L}[\p{L}']*/gu, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
const COL = ['#2E7D5B', '#E0A02E', '#C0504D', '#4A6FA5', '#7A5C99', '#2A9D8F'];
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
  return (<><div className="bars">{vals.map((v, i) => <div key={i} title={String(v)} style={{ height: `${(v / (max || 1)) * 100}%`, background: COL[i % COL.length] }} />)}</div>
    <div className="bl">{labels.map((l, i) => <span key={i}>{l}</span>)}</div></>);
}

export default function Home() {
  const [rows, setRows] = useState<Row[]>([]);
  const [src, setSrc] = useState('');
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [tab, setTab] = useState(0);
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

  const headers = rows[0] ? Object.keys(rows[0]) : [];
  const set = (p: Partial<Cfg>) => setCfg((c) => c && { ...c, ...p });
  function load(rs: Row[], label: string, split: Cfg['split'] = 'random', title = titleFrom(label)) {
    if (!rs.length) return;
    const hs = Object.keys(rs[0]); const target = hs[hs.length - 1];
    const features = hs.slice(0, -1).filter((h) => new Set(rs.map((r) => String(r[h]))).size <= 0.9 * rs.length);
    const bins: Record<string, number> = {}; hs.forEach((h) => { if (isNumericCol(rs, h)) bins[h] = 3; });
    insightReq.current++;
    setRows(rs); setSrc(label); setOut(null); setInp({}); setRespId(null); setRespQ(''); setTab(0); setCaseTitle(title || DEFAULT_TITLE);
    setInsight(null); setInsightLoading(false); setInsightError(''); setInsightCopied(false);
    setCfg({ target, features, alpha: 1, bins, split, ratio: 0.2, seed: 42, splitCol: hs.find((h) => /split|latih|uji/i.test(h)) || '' });
  }
  function startEditTitle() { setDraftTitle(caseTitle); cancelEdit.current = false; setEditingTitle(true); }
  function commitTitle() {
    if (cancelEdit.current) { cancelEdit.current = false; return; }
    setCaseTitle(draftTitle.trim() || DEFAULT_TITLE);
    setEditingTitle(false);
  }
  async function onFile(f?: File) {
    if (!f) return;
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
    load(XLSX.utils.sheet_to_json<Row>(wb.Sheets[wb.SheetNames[0]], { defval: '' }), f.name);
  }
  const b: Built | null = useMemo(() => (cfg && rows.length ? build(rows, cfg) : null), [rows, cfg]);
  const ok = !!b && !b.err;
  const val = (f: string) => inp[f] ?? b!.values[f][0];
  const idCol = cfg ? headers.find((h) => h !== cfg.target && !cfg.features.includes(h)) : undefined;

  // Kolom kode & nama responden bersifat opsional; bila tidak ada, fitur "Pilih Responden" disembunyikan.
  const codeCol = useMemo(
    () => headers.find((h) => h !== cfg?.target && /^kode([\s_]*responden)?$/i.test(h)) ?? headers.find((h) => h !== cfg?.target && /kode/i.test(h)) ?? null,
    [headers, cfg?.target],
  );
  const nameCol = useMemo(
    () => headers.find((h) => h !== cfg?.target && /^nama([\s_]*(inisial|responden|lengkap))?$/i.test(h)) ?? headers.find((h) => h !== cfg?.target && /nama/i.test(h)) ?? null,
    [headers, cfg?.target],
  );
  const respondents = useMemo<Respondent[]>(() => {
    if (!b || b.err || !cfg || (!codeCol && !nameCol)) return [];
    return b.raw.map((r, i) => {
      const code = codeCol ? String(r[codeCol] ?? '').trim() : '';
      const name = nameCol ? String(r[nameCol] ?? '').trim() : '';
      const label = code && name ? `${code} - ${name}` : code || name || `Baris ${i + 1}`;
      return { i, code, name, label };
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
    if (respId != null) { setRespId(null); setOut((o) => (o && o.resp != null ? null : o)); }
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
    <div className="app">
      <aside>
        <h3 style={{ marginTop: 0 }}>⚙️ Parameter Model</h3>
        {cfg && (<>
          <label>Laplace smoothing (α)</label>
          <input type="number" min={0} step={0.5} value={cfg.alpha} onChange={(e) => set({ alpha: Math.max(0, Number(e.target.value)) })} />
          {ok && b && <div className="info">Data latih {b.train.length} · Data uji {b.test.length}{cfg.split === 'random' ? ` (stratified ${Math.round((1 - cfg.ratio) * 100)}:${Math.round(cfg.ratio * 100)}, seed ${cfg.seed})` : cfg.split === 'column' ? ' (dari kolom penanda)' : ' (semua data untuk latih)'}.</div>}
          <details><summary>Pengaturan kolom & pembagian data</summary>
            <label>Kolom target (label)</label>
            <select value={cfg.target} onChange={(e) => set({ target: e.target.value, features: cfg.features.filter((f) => f !== e.target.value) })}>{headers.map((h) => <option key={h}>{h}</option>)}</select>
            <label>Kolom fitur (hilangkan centang untuk kode/nama)</label>
            {headers.filter((h) => h !== cfg.target).map((h) => (<div key={h}>
              <label style={{ margin: '2px 0' }}><input type="checkbox" checked={cfg.features.includes(h)} onChange={() => set({ features: cfg.features.includes(h) ? cfg.features.filter((f) => f !== h) : [...cfg.features, h] })} />{h}</label>
              {cfg.features.includes(h) && isNumericCol(rows, h) && <label>Jumlah rentang untuk {h} (0 = tanpa binning)<input type="number" min={0} value={cfg.bins[h] ?? 0} onChange={(e) => set({ bins: { ...cfg.bins, [h]: Number(e.target.value) } })} /></label>}
            </div>))}
            <label>Pembagian data</label>
            <select value={cfg.split} onChange={(e) => set({ split: e.target.value as Cfg['split'] })}>
              <option value="random">Acak stratified (seed tetap)</option><option value="column">Pakai kolom Latih/Uji</option><option value="all">Semua data jadi data latih</option></select>
            {cfg.split === 'random' && <><label>Porsi data uji (0.1–0.5)</label><input type="number" step={0.05} min={0.1} max={0.5} value={cfg.ratio} onChange={(e) => set({ ratio: Number(e.target.value) })} />
              <label>Seed</label><input type="number" value={cfg.seed} onChange={(e) => set({ seed: Number(e.target.value) })} /></>}
            {cfg.split === 'column' && <><label>Kolom penanda (isi: Latih / Uji)</label><select value={cfg.splitCol} onChange={(e) => set({ splitCol: e.target.value })}><option value="">-</option>{headers.map((h) => <option key={h}>{h}</option>)}</select></>}
          </details>
        </>)}
        <details open={!cfg}><summary>Data</summary>
          <label>Unggah .xlsx / .csv (baris 1 = header)</label>
          <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => onFile(e.target.files?.[0])} />
          {Object.keys(DEMOS).map((k) => <button key={k} className="btn alt" onClick={() => load(DEMOS[k], k, 'all')}>{k}</button>)}
        </details>
        {ok && <button className="btn alt" style={{ marginTop: 12 }} onClick={exportXlsx}>Unduh hasil (.xlsx)</button>}
      </aside>
      <main>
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
              <svg className="edit-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </h1>
          )}
        </div>
        <div className="sub">{cfg ? `Categorical Naïve Bayes · ${src}` : 'Categorical Naïve Bayes'}</div>
        {!cfg && <div className="info">Mulai dengan mengunggah dataset berlabel di panel kiri, atau coba contoh dari kasus yang ada.</div>}
        {b && b.err && <div className="warn">{b.err}</div>}
        {ok && b && cfg && (<>
          <div className="tabs">{['🔮 Prediksi', '📐 Prior & Likelihood', '📊 Evaluasi Model', '🗂️ Dataset', '✨ Insight & Saran AI'].map((t, i) => <button key={t} className={tab === i ? 'on' : ''} onClick={() => setTab(i)}>{t}</button>)}</div>
          {b.warns.map((w) => <div className="warn" key={w}>{w}</div>)}

          {tab === 0 && (<div className="cols"><div>
            <h2>Panel Input Data Baru</h2>
            {respondents.length > 0 && (<div className="resp-picker">
              <label htmlFor="resp-search">Pilih Responden</label>
              <input id="resp-search" type="search" value={respQ} onChange={(e) => setRespQ(e.target.value)} placeholder="Cari kode atau nama responden…" autoComplete="off" />
              <select aria-label="Pilih Responden" value={respId ?? ''} onChange={(e) => pickRespondent(e.target.value)}>
                <option value="">— Pilih responden —</option>
                {respList.map((r) => <option key={r.i} value={r.i}>{r.label}</option>)}
              </select>
              <p className="resp-hint">{respList.length
                ? 'Responden terpilih otomatis mengisi fitur dan menghitung klasifikasi. Mengubah fitur secara manual akan mengosongkan pilihan responden.'
                : 'Tidak ada responden yang cocok dengan pencarian.'}</p>
            </div>)}
            <label>Nama / inisial</label><input value={who} onChange={(e) => setWho(e.target.value)} />
            {b.features.map((f) => (<div key={f}><label>{f}</label><select value={val(f)} onChange={(e) => changeInput(f, e.target.value)}>{b.values[f].map((v) => <option key={v}>{v}</option>)}</select></div>))}
            <button className="btn" onClick={() => runPredict(Object.fromEntries(b.features.map((f) => [f, val(f)])), who, respId ?? undefined)}>Klasifikasikan</button>
          </div><div>
            <h2>Hasil Klasifikasi & Probabilitas Posterior</h2>
            {out && (out.r.probs ? (<>
              <div className="card" style={{ background: COL[out.r.best % COL.length] }}>Prediksi {cfg.target} untuk {out.name}<b>{b.classes[out.r.best]} · {pct(out.r.probs[out.r.best])}</b></div>
              {respInfo && (<div className="resp-meta">
                <span className="pill">Kelas aktual: <b>{respInfo.actual || '—'}</b></span>
                {respInfo.pred && <span className={`pill ${respInfo.pred === respInfo.actual ? 'ok' : 'no'}`}>{respInfo.pred === respInfo.actual ? '✔ Benar' : '✘ Salah'}</span>}
                <span className={`pill ${respInfo.isTest ? 'uji' : 'latih'}`}>{respInfo.isTest ? 'Data Uji' : 'Data Latih'}</span>
                {!respInfo.isTest && <p className="resp-note">Data latih sudah dilihat model, hasilnya cenderung terlalu bagus.</p>}
              </div>)}
              <T h={['Kelas', 'Skor (prior × likelihood)', 'Probabilitas']} r={b.classes.map((c, i) => [c, sc(out.r.scores[i]), pct(out.r.probs![i])])} />
              <Bars labels={b.classes} vals={out.r.probs.map((p) => p * 100)} max={100} />
              <details><summary>Lihat rincian perhitungan</summary>
                {b.classes.map((c, i) => (<p key={c}><b>{c}</b>:<br /><code>P({c}) = {b.prior[c].toFixed(4)}{b.features.map((f) => ` × P(${out.x[f]}|${c}) = ${b.lik(f, out.x[f], c).toFixed(4)}`).join('')} → skor {sc(out.r.scores[i])}</code></p>))}
                <p><code>Probabilitas = skor kelas ÷ jumlah semua skor</code></p></details>
            </>) : <div className="warn">Semua skor kelas bernilai 0 (kombinasi fitur belum pernah muncul pada data latih). Naikkan Laplace α menjadi 1.</div>)}
            {!out && <div className="info">Pilih nilai fitur lalu klik Klasifikasikan.</div>}
          </div></div>)}

          {tab === 1 && (<>
            <h2>Probabilitas Prior ({b.train.length} data latih)</h2>
            <T h={['Kelas', 'N(Cj)', 'Prior P(Cj)']} r={b.classes.map((c) => [c, b.N[c], b.prior[c].toFixed(6)])} />
            <h2>Likelihood per Fitur (Laplace α = {cfg.alpha})</h2>
            {b.features.map((f) => (<div key={f}><h3>{f}</h3>
              <T h={['Nilai', ...b.classes.map((c) => 'Freq ' + c), ...b.classes.map((c) => `P(x|${c})`)]}
                r={b.values[f].map((v) => [v, ...b.classes.map((c) => b.cnt[f][v][c]), ...b.classes.map((c) => b.lik(f, v, c).toFixed(6))])} /></div>))}
          </>)}

          {tab === 2 && (b.test.length === 0 ? <div className="info">Tidak ada data uji. Ubah pembagian data di sidebar untuk melihat evaluasi.</div> : (<>
            <div className="stats"><div>Akurasi data uji<b>{pct(b.acc)}</b></div><div>Prediksi benar<b>{b.testRows.filter((t) => t.pred === b.y[t.i]).length} dari {b.test.length}</b></div><div>Data latih / uji<b>{b.train.length} / {b.test.length}</b></div></div>
            <div className="cols"><div><h3>Confusion Matrix (baris = aktual, kolom = prediksi)</h3>
              <T h={['Aktual', ...b.classes]} r={b.classes.map((c, i) => [c, ...b.conf[i]])} /></div>
              <div><h3>Metrik per kelas</h3>
                <T h={['Kelas', 'Precision', 'Recall', 'F1-Score', 'Support']} r={[...b.classes.map((c, i) => [c, pct(b.metrics[i].p), pct(b.metrics[i].r), pct(b.metrics[i].f), b.metrics[i].n]), ['Macro Avg', pct(b.macro[0]), pct(b.macro[1]), pct(b.macro[2]), b.test.length]]} /></div></div>
            <h3>Hasil prediksi {b.test.length} data uji</h3>
            <div className="tbl sc"><table><thead><tr>{idCol && <th>{idCol}</th>}{b.features.map((f) => <th key={f}>{f}</th>)}{b.classes.map((c) => <th key={c}>P({c})</th>)}<th>Prediksi</th><th>Aktual</th><th>Status</th></tr></thead>
              <tbody>{b.testRows.map((t) => (<tr key={t.i}>{idCol && <td>{String(b.raw[t.i][idCol])}</td>}{b.features.map((f) => <td key={f}>{b.X[t.i][f]}</td>)}
                {b.classes.map((c, k) => <td key={c}>{t.probs ? pct(t.probs[k]) : '-'}</td>)}<td>{t.pred}</td><td>{b.y[t.i]}</td>
                <td className={t.pred === b.y[t.i] ? '' : 'bad'}>{t.pred === b.y[t.i] ? 'Sesuai' : 'Tidak Sesuai'}</td></tr>))}</tbody></table></div>
          </>))}

          {tab === 3 && (<>
            <h2>Dataset bersih ({b.raw.length} data valid)</h2>
            <p className="sub">Sumber: {src}</p>
            <div className="tbl sc"><table><thead><tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{b.raw.map((r, i) => <tr key={i}>{headers.map((h) => <td key={h}>{String(r[h])}</td>)}</tr>)}</tbody></table></div>
            {(() => { const n = b.classes.map((c) => b.y.filter((v) => v === c).length); return <Bars labels={b.classes} vals={n} max={Math.max(...n)} />; })()}
          </>)}

          {tab === 4 && (<>
            <div className="insight-head">
              <div>
                <h2 style={{ marginTop: 0 }}>Insight & Saran AI</h2>
                <p className="sub" style={{ margin: 0 }}>
                  AI menganalisis ringkasan statistik model (prior, kategori paling berpengaruh per kelas, evaluasi, dan prediksi aktif bila ada) — bukan dataset mentah. Insight tidak dibuat otomatis saat parameter berubah; tekan tombol untuk menghemat kuota API.
                </p>
              </div>
              <button className="btn insight-btn" onClick={generateInsight} disabled={insightLoading || !insightPayload}>
                {insightLoading ? '⏳ Menganalisis...' : insight ? (insightStale ? '🔄 Perbarui Insight & Saran AI' : '🔄 Generate Ulang Insight & Saran AI') : '✨ Generate Insight & Saran AI'}
              </button>
            </div>
            {insightError && <div className="warn" role="alert">⚠️ {insightError}</div>}
            {insightLoading && <div className="info insight-loading">Sedang meminta analisis ke AI, mohon tunggu beberapa detik...</div>}
            {insight && insightStale && (
              <div className="warn">🔄 Data, parameter, atau judul kasus telah berubah sejak insight ini dibuat. Tekan tombol “Perbarui Insight & Saran AI” untuk memperbarui hasil.</div>
            )}
            {insight && (
              <>
                <div className="insight-meta">
                  <span>Dibuat: {insight.at}</span>
                  {insight.data.provider && <span>Sumber AI: {insight.data.provider}</span>}
                  <button className="btn alt" type="button" onClick={copyInsight}>{insightCopied ? '✅ Tersalin!' : '📋 Salin Insight'}</button>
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
                <p className="sub">Insight ini otomatis disertakan pada ekspor laporan (.xlsx) sebagai lembar “Insight AI”. Hasil AI bersifat pendamping analisis; tetap verifikasi dengan data dan pertimbangan bisnis Anda.</p>
              </>
            )}
            {!insight && !insightLoading && !insightError && (
              <div className="info">Belum ada insight. Klik tombol <b>Generate Insight & Saran AI</b> untuk mendapatkan ringkasan, analisis penyebab, dan saran bisnis berdasarkan kondisi model saat ini.</div>
            )}
          </>)}
        </>)}
      </main>
    </div>
  );
}
