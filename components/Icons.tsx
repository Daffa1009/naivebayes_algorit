import type { SVGProps } from 'react';

const base: SVGProps<SVGSVGElement> = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

export function IconMenu(p: SVGProps<SVGSVGElement>) {
  return <svg {...base} {...p}><path d="M4 7h16M4 12h16M4 17h16" /></svg>;
}
export function IconClose(p: SVGProps<SVGSVGElement>) {
  return <svg {...base} {...p}><path d="M6 6l12 12M18 6L6 18" /></svg>;
}
export function IconPanelLeft(p: SVGProps<SVGSVGElement>) {
  return <svg {...base} {...p}><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M9 4v16" /></svg>;
}
export function IconSun(p: SVGProps<SVGSVGElement>) {
  return <svg {...base} {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>;
}
export function IconMoon(p: SVGProps<SVGSVGElement>) {
  return <svg {...base} {...p}><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a7 7 0 1 0 10.5 10.5Z" /></svg>;
}
export function IconEdit(p: SVGProps<SVGSVGElement>) {
  return <svg {...base} {...p}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>;
}
export function IconSearch(p: SVGProps<SVGSVGElement>) {
  return <svg {...base} {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.2-3.2" /></svg>;
}
export function IconUpload(p: SVGProps<SVGSVGElement>) {
  return <svg {...base} {...p}><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>;
}
export function IconDownload(p: SVGProps<SVGSVGElement>) {
  return <svg {...base} {...p}><path d="M12 4v12M7 11l5 5 5-5" /><path d="M4 19h16" /></svg>;
}
