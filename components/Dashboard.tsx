'use client';
import { useMemo, useState } from 'react';
import type { Built, Cfg } from '@/lib/nb';
import { rowLabel } from '@/lib/columns';
import {
  ClassDistributionChart,
  FactorChart,
  MetricsChart,
  PosteriorChart,
  PriorChart,
  colorAt,
} from './Charts';

const pct = (n: number) => (n * 100).toFixed(2) + '%';

export default function Dashboard({
  b,
  cfg,
  headers,
  codeCol,
  nameCol,
  idCol,
}: {
  b: Built;
  cfg: Cfg;
  headers: string[];
  codeCol: string | null;
  nameCol: string | null;
  idCol?: string;
}) {
  const total = b.raw.length;
  const hasTest = b.test.length > 0;

  const classCounts = useMemo(
    () => b.classes.map((c) => b.y.filter((v) => v === c).length),
    [b],
  );
  const dominantIdx = classCounts.reduce((best, v, i) => (v > classCounts[best] ? i : best), 0);
  const testCorrect = b.testRows.filter((t) => t.pred === b.y[t.i]).length;
  const lowClasses = b.classes.filter((c) => b.N[c] < 3);

  const sortedIdx = classCounts
    .map((_, i) => i)
    .sort((x, y) => classCounts[y] - classCounts[x] || x - y);
  const defaultA = b.classes[sortedIdx[0]] ?? b.classes[0];
  const defaultB = b.classes[sortedIdx[1]] ?? defaultA;

  const [selA, setSelA] = useState<string | null>(null);
  const [selB, setSelB] = useState<string | null>(null);
  const classA = selA && b.classes.includes(selA) ? selA : defaultA;
  let classB = selB && b.classes.includes(selB) ? selB : defaultB;
  if (classB === classA) classB = b.classes.find((c) => c !== classA) ?? classA;

  const changeA = (v: string) => {
    if (v === classB) setSelB(classA);
    setSelA(v);
  };
  const changeB = (v: string) => {
    if (v === classA) setSelA(classB);
    setSelB(v);
  };

  const factors = useMemo(() => {
    return b.features.map((f) => {
      let best = {
        fitur: f,
        nilai: b.values[f][0] ?? '-',
        ratio: -1,
        likA: 0,
        likB: 0,
      };
      b.values[f].forEach((v) => {
        const la = b.lik(f, v, classA);
        const lb = b.lik(f, v, classB);
        const ratio = lb > 0 ? la / lb : la > 0 ? Number.POSITIVE_INFINITY : 1;
        if (ratio > best.ratio) best = { fitur: f, nilai: v, ratio, likA: la, likB: lb };
      });
      return best;
    });
  }, [b, classA, classB]);

  const posteriorRows = useMemo(
    () =>
      b.testRows.map((t) => {
        const rl = rowLabel(b.raw[t.i], t.i, { codeCol, nameCol, idCol });
        const short = rl.code || rl.name || rl.label;
        const full = rl.code && rl.name ? `${rl.code} - ${rl.name}` : short;
        return { label: short, fullLabel: full, actual: b.y[t.i], pred: t.pred, probs: t.probs };
      }),
    [b, codeCol, nameCol, idCol],
  );

  const maxConf = Math.max(1, ...b.conf.flat());
  const splitLabel =
    cfg.split === 'random'
      ? `Acak stratified ${Math.round((1 - cfg.ratio) * 100)}:${Math.round(cfg.ratio * 100)} · seed ${cfg.seed}`
      : cfg.split === 'column'
        ? `Kolom penanda: ${cfg.splitCol || '-'}`
        : 'Semua data menjadi data latih';
  const domClass = b.classes[dominantIdx] ?? '-';
  const domCount = classCounts[dominantIdx] ?? 0;

  return (
    <div className="dash">
      {lowClasses.map((c) => (
        <div className="warn" key={c} role="alert">
          Kelas {c} hanya punya {b.N[c]} data latih, model sulit mempelajarinya. Lihat Macro Average, bukan hanya akurasi.
        </div>
      ))}
      {cfg.alpha === 0 && (
        <div className="warn">
          Laplace α = 0: nilai fitur yang tidak muncul pada suatu kelas membuat skor kelas itu menjadi 0.
        </div>
      )}

      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-label">Jumlah data</span>
          <span className="stat-value">{total}</span>
          <span className="stat-hint">{b.features.length} fitur · {headers.length} kolom</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Data latih / data uji</span>
          <span className="stat-value">{b.train.length} / {b.test.length}</span>
          <span className="stat-hint">{splitLabel}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Jumlah kelas</span>
          <span className="stat-value">{b.classes.length}</span>
          <span className="stat-hint">Target: {cfg.target}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Akurasi data uji</span>
          <span className="stat-value">{hasTest ? pct(b.acc) : '—'}</span>
          <span className="stat-hint">{hasTest ? `${testCorrect} dari ${b.test.length} benar` : 'Tidak ada data uji'}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Macro F1-Score</span>
          <span className="stat-value">{hasTest ? pct(b.macro[2]) : '—'}</span>
          <span className="stat-hint">
            {hasTest ? `Macro P ${pct(b.macro[0])} · R ${pct(b.macro[1])}` : 'Tidak ada data uji'}
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Kelas dominan</span>
          <span className="stat-value sm">
            <i className="color-dot" style={{ background: colorAt(dominantIdx), marginRight: 8 }} />
            {domClass}
          </span>
          <span className="stat-hint">{pct(domCount / (total || 1))} · {domCount} data</span>
        </div>
      </div>

      <div className="chart-grid">
        <section className="chart-card">
          <div className="chart-head">
            <div>
              <h3 className="chart-title">Distribusi Kelas</h3>
              <p className="chart-sub">Seluruh data ({total} baris)</p>
            </div>
          </div>
          <ClassDistributionChart classes={b.classes} counts={classCounts} />
        </section>

        <section className="chart-card">
          <div className="chart-head">
            <div>
              <h3 className="chart-title">Prior Kelas</h3>
              <p className="chart-sub">Data latih ({b.train.length} baris) · label = jumlah · persen</p>
            </div>
          </div>
          <PriorChart classes={b.classes} prior={b.prior} counts={b.N} />
        </section>

        <section className="chart-card">
          <div className="chart-head">
            <div>
              <h3 className="chart-title">Precision, Recall, F1 per Kelas</h3>
              <p className="chart-sub">
                {hasTest ? `Data uji (${b.test.length} baris) · Macro F1 ${pct(b.macro[2])}` : 'Belum ada data uji'}
              </p>
            </div>
          </div>
          {hasTest ? (
            <MetricsChart classes={b.classes} metrics={b.metrics} />
          ) : (
            <div className="chart-empty">Tidak ada data uji pada pembagian ini. Ubah pembagian data di panel Parameter Model.</div>
          )}
        </section>

        <section className="chart-card">
          <div className="chart-head">
            <div>
              <h3 className="chart-title">Confusion Matrix</h3>
              <p className="chart-sub">Baris = kelas aktual, kolom = prediksi</p>
            </div>
          </div>
          {hasTest ? (
            <div className="cm-wrap">
              <table className="cm-table">
                <thead>
                  <tr>
                    <th>Aktual \ Prediksi</th>
                    {b.classes.map((c) => <th key={c}>{c}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {b.classes.map((rowClass, i) => (
                    <tr key={rowClass}>
                      <th scope="row">{rowClass}</th>
                      {b.classes.map((colClass, j) => {
                        const v = b.conf[i][j] ?? 0;
                        const ratio = v / maxConf;
                        return (
                          <td
                            key={colClass}
                            className={`cm-cell${i === j ? ' diag' : ''}${v === 0 ? ' zero' : ''}`}
                            style={v ? { background: `color-mix(in srgb, var(--amber) ${Math.round(14 + ratio * 56)}%, var(--surface))` } : undefined}
                            title={`Aktual ${rowClass} → Prediksi ${colClass}: ${v}`}
                          >
                            {v}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="chart-empty">Confusion matrix tersedia setelah ada data uji.</div>
          )}
        </section>

        <section className="chart-card span-2">
          <div className="chart-head">
            <div>
              <h3 className="chart-title">Probabilitas Posterior Data Uji</h3>
              <p className="chart-sub">
                {hasTest
                  ? 'Batang bertumpuk 100% · baris kedua sumbu-x = kelas aktual'
                  : 'Belum ada data uji'}
              </p>
            </div>
          </div>
          {hasTest ? (
            <PosteriorChart classes={b.classes} rows={posteriorRows} />
          ) : (
            <div className="chart-empty">Tidak ada data uji untuk ditampilkan.</div>
          )}
        </section>

        <section className="chart-card span-2">
          <div className="chart-head">
            <div>
              <h3 className="chart-title">Faktor Pembeda</h3>
              <p className="chart-sub">Rasio likelihood nilai fitur terbaik antara dua kelas, diurutkan dari terbesar</p>
            </div>
            <div className="factor-controls">
              <label className="field-inline" htmlFor="factor-a">
                Kelas A
                <select id="factor-a" value={classA} onChange={(e) => changeA(e.target.value)}>
                  {b.classes.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="field-inline" htmlFor="factor-b">
                Kelas B
                <select id="factor-b" value={classB} onChange={(e) => changeB(e.target.value)}>
                  {b.classes.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>
          </div>
          <FactorChart items={factors} labelA={classA} labelB={classB} />
        </section>
      </div>
    </div>
  );
}
