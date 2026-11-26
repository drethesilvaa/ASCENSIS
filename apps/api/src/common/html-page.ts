import type { Response } from 'express';

export const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * Sends a small standalone web page (creator links and reports, account deletion).
 * `title` and `brand` are escaped here; `body` is HTML the caller has already escaped.
 */
export function sendHtmlPage(res: Response, status: number, page: { title: string; brand: string; body: string; product: string; index?: boolean; lang?: 'en' | 'pt' }): void {
  const product = escapeHtml(page.product);
  res
    .status(status)
    .set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', ...(page.index ? {} : { 'X-Robots-Tag': 'noindex' }) })
    .type('html')
    .send(`<!doctype html>
<html lang="${page.lang === 'pt' ? 'pt-PT' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${page.index ? '' : '<meta name="robots" content="noindex">\n'}<title>${escapeHtml(page.title)} · ${product}</title>
<style>
  :root { color-scheme: light dark; --bg: #F5F3F7; --card: #FCFBFD; --text: #1B1A24; --muted: #5E586C; --gold: #7E5A1C; --line: #DAD4E2; --field: #857E92; --danger: #B0504A; --on-gold: #FFFFFF; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0B0D14; --card: #15141D; --text: #EEEAF2; --muted: #B1A9BD; --gold: #F2C97F; --line: #2A2735; --field: #857D93; --danger: #E08A80; --on-gold: #0B0D14; } }
  body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.5 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
  main { max-width: 520px; margin: 0 auto; padding: 40px 16px; }
  .card { background: var(--card); border-radius: 14px; padding: 24px 20px; }
  .brand { font-size: 12px; letter-spacing: 2px; text-transform: uppercase; color: var(--gold); font-weight: 700; }
  h1 { font-size: 22px; margin: 8px 0 16px; }
  h2 { font-size: 15px; margin: 24px 0 8px; }
  ol, ul { padding-left: 20px; } li { margin: 4px 0; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 10px 0; border-bottom: 1px solid var(--line); font-weight: 400; }
  th { text-align: left; color: var(--muted); }
  td { text-align: right; font-variant-numeric: tabular-nums; }
  .chart { display: flex; gap: 6px; align-items: flex-end; height: 140px; }
  .bar { flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; font-size: 11px; color: var(--muted); }
  .fill { width: 100%; min-height: 2px; background: var(--gold); border-radius: 4px 4px 0 0; order: 1; }
  .n { order: 0; } .w { order: 2; margin-top: 4px; }
  .small { font-size: 13px; color: var(--muted); }
  .button { display: block; width: 100%; box-sizing: border-box; text-align: center; padding: 13px 16px; margin-top: 12px; border: 0; border-radius: 10px; background: var(--gold); color: var(--on-gold); font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
  .button.danger { background: var(--danger); color: var(--on-gold); }
  .notice { background: var(--bg); padding: 10px 12px; border-radius: 8px; font-size: 14px; }
  .error { color: var(--danger); }
  label { display: block; margin-top: 12px; font-size: 14px; color: var(--muted); }
  input[type=email], input[type=password] { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; padding: 12px; border: 1px solid var(--field); border-radius: 10px; background: var(--bg); color: var(--text); font: inherit; }
  .check { display: flex; gap: 8px; align-items: flex-start; color: var(--text); }
  /* Creator report */
  .meta { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin: -4px 0 16px; }
  .chip { font-size: 13px; color: var(--muted); background: var(--bg); padding: 4px 10px; border-radius: 999px; }
  .chip b { color: var(--text); letter-spacing: 1px; }
  .lang { font-size: 13px; color: var(--gold); text-decoration: none; padding: 8px 0; }
  .lang:hover, .lang:focus-visible { text-decoration: underline; }
  .tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 4px; }
  .tile { background: var(--bg); border-radius: 12px; padding: 14px; min-width: 0; }
  .tile.accent { outline: 1.5px solid var(--gold); outline-offset: -1.5px; }
  .tile-label { font-size: 13px; color: var(--muted); }
  .tile-value { font-size: 30px; font-weight: 700; line-height: 1.2; margin: 2px 0; font-variant-numeric: tabular-nums; }
  .tile.accent .tile-value { color: var(--gold); }
  .tile-sub { font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }
  .share { display: grid; gap: 8px; }
  .field { background: var(--bg); border-radius: 10px; padding: 10px 12px; }
  .field-label { display: block; font-size: 12px; color: var(--muted); }
  .copy { display: block; font: 15px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; user-select: all; -webkit-user-select: all; overflow-wrap: anywhere; }
  .copy.code { font-size: 18px; font-weight: 700; letter-spacing: 2px; }
  .hint { margin: -4px 0 8px; }
  .funnel { list-style: none; padding: 0; margin: 0; }
  .step { margin: 0; padding: 8px 0; border-bottom: 1px solid var(--line); }
  .step-row { display: flex; justify-content: space-between; gap: 12px; }
  .step-row > span:first-child { color: var(--muted); }
  .step-n { white-space: nowrap; font-variant-numeric: tabular-nums; }
  .track { height: 6px; border-radius: 3px; background: var(--bg); margin-top: 6px; overflow: hidden; }
  .track span { display: block; height: 100%; background: var(--gold); border-radius: 3px; }
  .pill { font-size: 11px; color: var(--gold); border: 1px solid var(--gold); border-radius: 999px; padding: 1px 7px; margin-left: 4px; vertical-align: 1px; }
  details { margin-top: 10px; } summary { cursor: pointer; font-size: 14px; color: var(--gold); padding: 6px 0; }
  .bar .n.zero { opacity: .5; }
  .bar.now .w { color: var(--text); font-weight: 600; }
  .bar .w { white-space: nowrap; }
  .notice.warn { border-left: 3px solid var(--danger); }
  .foot { margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--line); }
  @media (max-width: 360px) { .tile-value { font-size: 24px; } .bar .w { font-size: 9px; } }
</style>
</head>
<body><main><div class="card">
<div class="brand">${escapeHtml(page.brand)}</div>
<h1>${escapeHtml(page.title)}</h1>
${page.body}
</div></main></body>
</html>`);
}
