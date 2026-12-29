'use client';
import { ReactElement, ReactNode, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export const CHART_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
];
export const colorAt = (i: number) => CHART_COLORS[Math.abs(i) % CHART_COLORS.length];

const f2 = (n: number) => n.toFixed(2);
const pct = (n: number) => (n * 100).toFixed(2) + '%';
const f6 = (n: number) => (Number.isFinite(n) ? n.toFixed(6) : '-');
const axisTick = { fontSize: 11, fill: 'var(--text-2)' };
const axisTickSmall = { fontSize: 10.5, fill: 'var(--text-2)' };
const gridStroke = 'var(--grid)';
const cursorFill = { fill: 'var(--active)', opacity: 0.6 };

function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

function ChartShell({
  height,
  minWidth,
  label,
  children,
}: {
  height: number;
  minWidth?: number;
  label: string;
  children: ReactElement;
}) {
  const mounted = useMounted();
  return (
    <div className="chart-scroll">
      <div
        className="chart-inner"
        style={{ height, minWidth: minWidth ?? 300 }}
        role="img"
        aria-label={label}
      >
        {mounted ? (
          <ResponsiveContainer width="100%" height="100%">
            {children}
          </ResponsiveContainer>
        ) : null}
      </div>
    </div>
  );
}

type TipRow = { color?: string; name: string; value: ReactNode };

function Tip({ title, rows }: { title?: string; rows: TipRow[] }) {
  return (
    <div className="chart-tip">
      {title && <div className="chart-tip-title">{title}</div>}
      {rows.map((r, i) => (
        <div className="chart-tip-row" key={i}>
          <i className="dot" style={{ background: r.color || 'transparent' }} />
          <span>{r.name}</span>
          <b>{r.value}</b>
        </div>
      ))}
    </div>
  );
}

/* 1. Distribusi kelas pada seluruh data */
export function ClassDistributionChart({ classes, counts }: { classes: string[]; counts: number[] }) {
  const total = counts.reduce((a, v) => a + v, 0) || 1;
  const data = classes.map((kelas, i) => ({
    kelas,
    jumlah: counts[i] ?? 0,
    persen: ((counts[i] ?? 0) / total) * 100,
    warna: colorAt(i),
  }));
  return (
    <ChartShell height={250} minWidth={Math.max(300, data.length * 84)} label="Distribusi kelas pada seluruh data">
      <BarChart data={data} margin={{ top: 22, right: 12, left: -8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
        <XAxis dataKey="kelas" tick={axisTick} tickLine={false} axisLine={{ stroke: gridStroke }} interval={0} />
        <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} width={40} />
        <Tooltip
          cursor={cursorFill}
          content={(p: any) => {
            if (!p.active || !p.payload?.length) return null;
            const d = p.payload[0].payload as (typeof data)[number];
            return (
              <Tip
                title={d.kelas}
                rows={[
                  { color: d.warna, name: 'Jumlah', value: `${d.jumlah} data` },
                  { color: d.warna, name: 'Persentase', value: `${f2(d.persen)}% (${d.jumlah}/${total})` },
                ]}
              />
            );
          }}
        />
        <Bar dataKey="jumlah" radius={[6, 6, 0, 0]} maxBarSize={54} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.kelas} fill={d.warna} />
          ))}
          <LabelList dataKey="jumlah" position="top" fill="var(--text-2)" fontSize={11} />
        </Bar>
      </BarChart>
    </ChartShell>
  );
}

/* 2. Prior kelas pada data latih */
export function PriorChart({
  classes,
  prior,
  counts,
}: {
  classes: string[];
  prior: Record<string, number>;
  counts: Record<string, number>;
}) {
  const data = classes.map((kelas, i) => {
    const p = prior[kelas] ?? 0;
    const n = counts[kelas] ?? 0;
    return {
      kelas,
      priorPct: p * 100,
      priorRaw: p,
      n,
      label: `${n} · ${f2(p * 100)}%`,
      warna: colorAt(i),
    };
  });
  return (
    <ChartShell height={250} minWidth={Math.max(300, data.length * 88)} label="Prior kelas pada data latih">
      <BarChart data={data} margin={{ top: 26, right: 12, left: -8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
        <XAxis dataKey="kelas" tick={axisTick} tickLine={false} axisLine={{ stroke: gridStroke }} interval={0} />
        <YAxis
          domain={[0, 100]}
          ticks={[0, 25, 50, 75, 100]}
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={42}
          tickFormatter={(v: any) => `${v}%`}
        />
        <Tooltip
          cursor={cursorFill}
          content={(p: any) => {
            if (!p.active || !p.payload?.length) return null;
            const d = p.payload[0].payload as (typeof data)[number];
            return (
              <Tip
                title={d.kelas}
                rows={[
                  { color: d.warna, name: 'N(Cj)', value: `${d.n} data latih` },
                  { color: d.warna, name: 'Prior', value: `${f6(d.priorRaw)} (${f2(d.priorPct)}%)` },
                ]}
              />
            );
          }}
        />
        <Bar dataKey="priorPct" radius={[6, 6, 0, 0]} maxBarSize={54} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.kelas} fill={d.warna} />
          ))}
          <LabelList dataKey="label" position="top" fill="var(--text-2)" fontSize={11} />
        </Bar>
      </BarChart>
    </ChartShell>
  );
}

/* 3. Precision, Recall, F1 per kelas (batang berkelompok) */
export function MetricsChart({
  classes,
  metrics,
}: {
  classes: string[];
  metrics: { p: number; r: number; f: number }[];
}) {
  const data = classes.map((kelas, i) => ({
    kelas,
    Precision: (metrics[i]?.p ?? 0) * 100,
    Recall: (metrics[i]?.r ?? 0) * 100,
    'F1-Score': (metrics[i]?.f ?? 0) * 100,
  }));
  return (
    <ChartShell height={280} minWidth={Math.max(320, data.length * 96)} label="Precision, Recall, dan F1 per kelas">
      <BarChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 4 }} barGap={4}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
        <XAxis dataKey="kelas" tick={axisTick} tickLine={false} axisLine={{ stroke: gridStroke }} interval={0} />
        <YAxis
          domain={[0, 100]}
          ticks={[0, 25, 50, 75, 100]}
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={42}
          tickFormatter={(v: any) => `${v}%`}
        />
        <Tooltip
          cursor={cursorFill}
          content={(p: any) => {
            if (!p.active || !p.payload?.length) return null;
            const d = p.payload[0].payload as (typeof data)[number];
            return (
              <Tip
                title={d.kelas}
                rows={[
                  { color: colorAt(0), name: 'Precision', value: `${f2(d.Precision)}% (${f6(d.Precision / 100)})` },
                  { color: colorAt(1), name: 'Recall', value: `${f2(d.Recall)}% (${f6(d.Recall / 100)})` },
                  { color: colorAt(2), name: 'F1-Score', value: `${f2(d['F1-Score'])}% (${f6(d['F1-Score'] / 100)})` },
                ]}
              />
            );
          }}
        />
        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 6 }} />
        <Bar dataKey="Precision" fill={colorAt(0)} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
        <Bar dataKey="Recall" fill={colorAt(1)} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
        <Bar dataKey="F1-Score" fill={colorAt(2)} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
      </BarChart>
    </ChartShell>
  );
}

/* 4. Probabilitas posterior tiap data uji (batang bertumpuk 100%) */
export type PosteriorRow = {
  label: string;
  fullLabel: string;
  actual: string;
  pred: string;
  probs: number[] | null;
};

export function PosteriorChart({ classes, rows }: { classes: string[]; rows: PosteriorRow[] }) {
  const data = rows.map((r) => {
    const d: Record<string, any> = {
      label: r.label,
      fullLabel: r.fullLabel,
      actual: r.actual,
      pred: r.pred,
    };
    classes.forEach((c, k) => {
      const p = r.probs ? r.probs[k] ?? 0 : 0;
      d[`p${k}`] = p * 100;
      d[`raw${k}`] = p;
    });
    return d;
  });
  const tick = (props: any) => {
    const idx = props.payload?.index ?? props.index;
    const d = data[idx];
    if (!d) return <g />;
    const label = d.label.length > 13 ? d.label.slice(0, 12) + '…' : d.label;
    const actual = d.actual.length > 14 ? d.actual.slice(0, 13) + '…' : d.actual;
    return (
      <g transform={`translate(${props.x},${props.y})`}>
        <text x={0} y={13} textAnchor="middle" fontSize={10} fill="var(--text)">{label}</text>
        <text x={0} y={28} textAnchor="middle" fontSize={10} fill="var(--text-2)">{actual}</text>
      </g>
    );
  };
  return (
    <ChartShell height={330} minWidth={Math.max(360, data.length * 78)} label="Probabilitas posterior tiap data uji">
      <BarChart data={data} margin={{ top: 10, right: 12, left: -8, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
        <XAxis
          dataKey="label"
          tick={tick}
          tickLine={false}
          axisLine={{ stroke: gridStroke }}
          interval={0}
          height={48}
        />
        <YAxis
          domain={[0, 100]}
          ticks={[0, 25, 50, 75, 100]}
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={44}
          tickFormatter={(v: any) => `${v}%`}
        />
        <Tooltip
          cursor={cursorFill}
          content={(p: any) => {
            if (!p.active || !p.payload?.length) return null;
            const d = p.payload[0].payload as Record<string, any>;
            const rowsTip: TipRow[] = [
              { color: colorAt(classes.indexOf(d.actual)), name: 'Aktual', value: d.actual },
              { color: colorAt(classes.indexOf(d.pred)), name: 'Prediksi', value: d.pred },
              ...classes.map((c, k) => ({
                color: colorAt(k),
                name: `P(${c})`,
                value: `${pct(d[`raw${k}`])} (${f6(d[`raw${k}`])})`,
              })),
            ];
            return <Tip title={d.fullLabel} rows={rowsTip} />;
          }}
        />
        <Legend wrapperStyle={{ fontSize: 12, paddingTop: 6 }} />
        {classes.map((c, k) => (
          <Bar
            key={c}
            dataKey={`p${k}`}
            name={c}
            stackId="posterior"
            fill={colorAt(k)}
            maxBarSize={44}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ChartShell>
  );
}

/* 5. Faktor pembeda: rasio likelihood nilai fitur terbaik antara dua kelas */
export type FactorItem = { fitur: string; nilai: string; ratio: number; likA: number; likB: number };

export function FactorChart({
  items,
  labelA,
  labelB,
}: {
  items: FactorItem[];
  labelA: string;
  labelB: string;
}) {
  const finiteMax = Math.max(1, ...items.map((it) => (Number.isFinite(it.ratio) ? it.ratio : 0)));
  const data = items
    .map((it) => ({
      ...it,
      plot: Number.isFinite(it.ratio) ? it.ratio : finiteMax * 1.2,
      ratioLabel: Number.isFinite(it.ratio) ? `${f2(it.ratio)}×` : '∞',
    }))
    .sort((a, b) => b.ratio - a.ratio);
  const domainMax = Math.max(1.2, ...data.map((d) => d.plot)) * 1.22;
  const height = Math.max(190, data.length * 54 + 52);
  const tick = (props: any) => {
    const idx = props.payload?.index ?? props.index;
    const d = data[idx];
    if (!d) return <g />;
    const val = d.nilai.length > 16 ? d.nilai.slice(0, 15) + '…' : d.nilai;
    return (
      <g transform={`translate(${props.x},${props.y})`}>
        <text x={-6} y={-2} textAnchor="end" fontSize={11} fill="var(--text)">{d.fitur}</text>
        <text x={-6} y={11} textAnchor="end" fontSize={10} fill="var(--text-2)">{val}</text>
      </g>
    );
  };
  return (
    <ChartShell height={height} minWidth={300} label="Faktor pembeda antara dua kelas">
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 54, bottom: 4, left: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
        <XAxis
          type="number"
          domain={[0, domainMax]}
          tick={axisTickSmall}
          tickLine={false}
          axisLine={{ stroke: gridStroke }}
          tickFormatter={(v: any) => `${Number(v).toFixed(1)}×`}
        />
        <YAxis
          type="category"
          dataKey="fitur"
          tick={tick}
          tickLine={false}
          axisLine={false}
          width={116}
          interval={0}
        />
        <Tooltip
          cursor={cursorFill}
          content={(p: any) => {
            if (!p.active || !p.payload?.length) return null;
            const d = p.payload[0].payload as (typeof data)[number];
            return (
              <Tip
                title={`${d.fitur} = ${d.nilai}`}
                rows={[
                  { color: colorAt(1), name: `Rasio ${labelA} / ${labelB}`, value: d.ratioLabel },
                  { color: colorAt(0), name: `P(nilai | ${labelA})`, value: f6(d.likA) },
                  { color: colorAt(2), name: `P(nilai | ${labelB})`, value: f6(d.likB) },
                ]}
              />
            );
          }}
        />
        <Bar dataKey="plot" fill={colorAt(1)} radius={[0, 6, 6, 0]} barSize={16} isAnimationActive={false}>
          <LabelList dataKey="ratioLabel" position="right" fill="var(--text)" fontSize={11.5} fontWeight={600} />
        </Bar>
      </BarChart>
    </ChartShell>
  );
}
