import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { writeFileSync } from 'node:fs';
import { Logo } from './Logo';
const times = (process.argv[3] ?? '').split(',').map(Number);
const size = Number(process.argv[4] ?? 240);
const cells = times.map((t) => {
  (globalThis as any).__T = t;
  const svg = renderToStaticMarkup(createElement(Logo, { size, eating: true }));
  return `<div style="text-align:center;background:#fffaf0;padding:6px">${svg}<br>${t}s</div>`;
}).join('');
writeFileSync(process.argv[2], `<!doctype html><html><body style="margin:0;font:13px sans-serif;background:#fff3da"><div style="display:flex;gap:10px;padding:10px">${cells}</div></body></html>`);
