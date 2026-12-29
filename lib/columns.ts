import type { Row } from './nb';

/** Deteksi kolom kode responden (opsional). */
export function detectCodeCol(headers: string[], target?: string): string | null {
  const ok = (h: string) => h !== target;
  return (
    headers.find((h) => ok(h) && /^kode([\s_]*responden)?$/i.test(h)) ??
    headers.find((h) => ok(h) && /kode/i.test(h)) ??
    null
  );
}

/** Deteksi kolom nama responden (opsional). */
export function detectNameCol(headers: string[], target?: string): string | null {
  const ok = (h: string) => h !== target;
  return (
    headers.find((h) => ok(h) && /^nama([\s_]*(inisial|responden|lengkap))?$/i.test(h)) ??
    headers.find((h) => ok(h) && /nama/i.test(h)) ??
    null
  );
}

/** Label "Kode - Nama" untuk satu baris data; fallback ke kolom lain atau nomor baris. */
export function rowLabel(
  row: Row,
  index: number,
  cols: { codeCol: string | null; nameCol: string | null; idCol?: string },
): { code: string; name: string; label: string } {
  const code = cols.codeCol ? String(row[cols.codeCol] ?? '').trim() : '';
  const name = cols.nameCol ? String(row[cols.nameCol] ?? '').trim() : '';
  const fallback = cols.idCol ? String(row[cols.idCol] ?? '').trim() : '';
  const label = code && name ? `${code} - ${name}` : code || name || fallback || `Baris ${index + 1}`;
  return { code, name, label };
}
