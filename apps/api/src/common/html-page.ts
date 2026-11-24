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
  :root { color-scheme: light dark; --bg: #F4F0E9; --card: #FBF9F5; --text: #2B2A27; --muted: #6E6A63; --gold: #A87945; --line: #E4DED3; --danger: #B3412F; }
  @media (prefers-color-scheme: dark) { :root { --bg: #15130F; --card: #1E1B17; --text: #EEE8DE; --muted: #B3AB9E; --gold: #C99A62; --line: #2E2A24; --danger: #E07A66; } }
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
  .button { display: block; width: 100%; box-sizing: border-box; text-align: center; padding: 13px 16px; margin-top: 12px; border: 0; border-radius: 10px; background: var(--gold); color: #fff; font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
  .button.danger { background: var(--danger); }
  .notice { background: var(--bg); padding: 10px 12px; border-radius: 8px; font-size: 14px; }
  .error { color: var(--danger); }
  label { display: block; margin-top: 12px; font-size: 14px; color: var(--muted); }
  input[type=email], input[type=password] { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; padding: 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); color: var(--text); font: inherit; }
  .check { display: flex; gap: 8px; align-items: flex-start; color: var(--text); }
</style>
</head>
<body><main><div class="card">
<div class="brand">${escapeHtml(page.brand)}</div>
<h1>${escapeHtml(page.title)}</h1>
${page.body}
</div></main></body>
</html>`);
}
