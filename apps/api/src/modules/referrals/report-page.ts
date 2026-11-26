import { intlLocale, type Lang } from '@ascensis/engine';
import { escapeHtml } from '../../common/html-page.js';
import type { InfluencerStats } from './referrals.service.js';

/**
 * The creator's private report and the public store-link page, in English and
 * European Portuguese. Kept as whole sentences per language (not through the
 * shared dictionary) because most lines carry numbers and plurals.
 * Every value put into the HTML is escaped here.
 */

const PT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const COPY = {
  en: {
    brand: (p: string) => `${p} · creator report`,
    notFoundTitle: 'Report not found',
    notFound: 'This report link is not valid or has been replaced. Ask the team for a new one.',
    code: 'Code',
    inactive: 'This code is no longer accepted for new sign-ups. Past sign-ups still count.',
    empty: 'No sign-ups yet. Share your link below: people who create an account with your code show up here straight away.',
    tiles: {
      payoutNow: 'Counted for payout',
      payoutNowSub: (month: string) => `${month}, so far`,
      onHold: 'Waiting',
      onHoldSub: 'still in their first 30 days',
      signups: 'Sign-ups',
      signupsSub: (n: string) => `${n} in the last 30 days`,
      taps: 'Link taps',
      tapsSub: (ios: string, android: string, web: string) => `iPhone ${ios} · Android ${android} · web ${web}`,
    },
    share: 'Your link and code',
    shareHint: 'Put the link in your bio. On a phone it opens the right store; people then enter your code when they create their account.',
    linkLabel: 'Store link',
    codeLabel: 'Creator code',
    funnel: 'What happened next',
    funnelHint: 'Out of everyone who signed up with your code.',
    steps: {
      signups: 'Signed up',
      verified: 'Verified their email',
      setUp: 'Set up their profile',
      active: 'Trained in the last 30 days',
      paidEver: 'Paid at least once',
      payingNow: 'Paying subscribers now',
    },
    payout: 'Counted for payout, by month',
    soFar: 'so far',
    payoutHow: 'How payout counting works',
    payoutRule: 'An account counts once it has finished setting up and is still active 30 days later. It counts once, in the month those 30 days end. Accounts deleted before then never count.',
    weekly: 'Sign-ups per week',
    weeklyHint: 'Last 8 weeks. Each week starts on Monday.',
    weeklyAria: (summary: string) => `Sign-ups per week, oldest first: ${summary}`,
    privacy: 'Totals only: you never see who used your code. People who later delete their account still count for the sign-up and anything they paid. Revenue will appear here once in-app purchases launch.',
    updated: (when: string) => `Updated ${when} UTC. Reload the page for the latest numbers.`,
    other: 'Other language',
    store: {
      title: (p: string) => `Get ${p}`,
      invited: (name: string, p: string) => `${name} invited you to ${p}.`,
      tip: (code: string) => `When you create your account, enter the creator code <b>${code}</b>`,
      club: (club: string) => ` and tick <b>Join ${club}</b>`,
      appStore: 'Download on the App Store',
      appStoreSoon: 'Coming soon to the App Store.',
      playStore: 'Get it on Google Play',
    },
  },
  pt: {
    brand: (p: string) => `${p} · relatório de criador`,
    notFoundTitle: 'Relatório não encontrado',
    notFound: 'Este link de relatório não é válido ou foi substituído. Pede um novo à equipa.',
    code: 'Código',
    inactive: 'Este código já não é aceite em novos registos. Os registos anteriores continuam a contar.',
    empty: 'Ainda sem registos. Partilha o teu link abaixo: quem criar conta com o teu código aparece aqui de imediato.',
    tiles: {
      payoutNow: 'Contam para pagamento',
      payoutNowSub: (month: string) => `${month}, até agora`,
      onHold: 'Em espera',
      onHoldSub: 'ainda nos primeiros 30 dias',
      signups: 'Registos',
      signupsSub: (n: string) => `${n} nos últimos 30 dias`,
      taps: 'Toques no link',
      tapsSub: (ios: string, android: string, web: string) => `iPhone ${ios} · Android ${android} · web ${web}`,
    },
    share: 'O teu link e código',
    shareHint: 'Põe o link na tua bio. Num telemóvel abre a loja certa; depois as pessoas introduzem o teu código ao criar conta.',
    linkLabel: 'Link da loja',
    codeLabel: 'Código de criador',
    funnel: 'O que aconteceu a seguir',
    funnelHint: 'De todas as pessoas que se registaram com o teu código.',
    steps: {
      signups: 'Registaram-se',
      verified: 'Confirmaram o email',
      setUp: 'Configuraram o perfil',
      active: 'Treinaram nos últimos 30 dias',
      paidEver: 'Pagaram pelo menos uma vez',
      payingNow: 'Subscritores pagantes agora',
    },
    payout: 'Contam para pagamento, por mês',
    soFar: 'até agora',
    payoutHow: 'Como se conta para pagamento',
    payoutRule: 'Uma conta conta depois de terminar a configuração e continuar ativa 30 dias depois. Conta uma única vez, no mês em que esses 30 dias terminam. Contas eliminadas antes disso nunca contam.',
    weekly: 'Registos por semana',
    weeklyHint: 'Últimas 8 semanas. Cada semana começa à segunda-feira.',
    weeklyAria: (summary: string) => `Registos por semana, do mais antigo para o mais recente: ${summary}`,
    privacy: 'Só totais: nunca vês quem usou o teu código. Quem eliminar a conta mais tarde continua a contar para o registo e para o que pagou. As receitas vão aparecer aqui quando as compras na app forem lançadas.',
    updated: (when: string) => `Atualizado a ${when} UTC. Recarrega a página para ver os números mais recentes.`,
    other: 'Outro idioma',
    store: {
      title: (p: string) => `Obtém a ${p}`,
      invited: (name: string, p: string) => `${name} convidou-te para a ${p}.`,
      tip: (code: string) => `Quando criares a tua conta, introduz o código de criador <b>${code}</b>`,
      club: (club: string) => ` e marca <b>Entrar em ${club}</b>`,
      appStore: 'Descarregar na App Store',
      appStoreSoon: 'Brevemente na App Store.',
      playStore: 'Disponível no Google Play',
    },
  },
} as const;

export const reportCopy = (lang: Lang) => COPY[lang];

const num = (lang: Lang, n: number) => n.toLocaleString(intlLocale(lang));
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

/** "2026-11" → "November 2026" / "novembro de 2026". */
export function monthName(lang: Lang, month: string, withYear = true): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString(intlLocale(lang), { month: 'long', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
}

/** "2026-11-02" → "2 Nov" / "2 nov". */
function weekLabel(lang: Lang, isoDay: string): string {
  const d = new Date(`${isoDay}T00:00:00Z`);
  return lang === 'pt' ? `${d.getUTCDate()} ${PT_MONTHS[d.getUTCMonth()]}` : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** A link to this same page in the other language. */
function langSwitch(lang: Lang): string {
  const other: Lang = lang === 'pt' ? 'en' : 'pt';
  return `<a class="lang" href="?lang=${other}" hreflang="${other === 'pt' ? 'pt-PT' : 'en'}" lang="${other === 'pt' ? 'pt-PT' : 'en'}" aria-label="${escapeHtml(COPY[other].other)}">${other === 'pt' ? 'Português' : 'English'}</a>`;
}

export function reportBody(lang: Lang, influencer: { code: string; active: boolean }, s: InfluencerStats, storeLink: string, now = new Date()): string {
  const c = COPY[lang];
  const n = (v: number) => num(lang, v);
  const thisMonth = s.payable[0];
  const tile = (label: string, value: number, sub: string, accent = false) =>
    `<div class="tile${accent ? ' accent' : ''}"><div class="tile-label">${escapeHtml(label)}</div><div class="tile-value">${n(value)}</div><div class="tile-sub">${escapeHtml(sub)}</div></div>`;
  const taps = s.linkTaps.ios + s.linkTaps.android + s.linkTaps.web;

  const steps: [string, number][] = [
    [c.steps.signups, s.signups],
    [c.steps.verified, s.verified],
    [c.steps.setUp, s.setUp],
    [c.steps.active, s.activeLast30Days],
    [c.steps.paidEver, s.paidEver],
    [c.steps.payingNow, s.payingNow],
  ];
  const funnel = steps
    .map(([label, value], i) => {
      const p = pct(value, s.signups);
      return `<li class="step"><div class="step-row"><span>${escapeHtml(label)}</span><span class="step-n"><b>${n(value)}</b>${i > 0 && s.signups ? ` <span class="small">${p}%</span>` : ''}</span></div><div class="track" aria-hidden="true"><span style="width:${s.signups ? Math.max(value ? 2 : 0, p) : 0}%"></span></div></li>`;
    })
    .join('');

  const max = Math.max(1, ...s.weekly.map((w) => w.signups));
  const bars = s.weekly
    .map((w, i) => {
      const last = i === s.weekly.length - 1;
      return `<div class="bar${last ? ' now' : ''}"><span class="n${w.signups ? '' : ' zero'}">${n(w.signups)}</span><span class="fill" style="height:${Math.round((w.signups / max) * 100)}%"></span><span class="w">${escapeHtml(weekLabel(lang, w.week))}</span></div>`;
    })
    .join('');
  const aria = c.weeklyAria(s.weekly.map((w) => `${weekLabel(lang, w.week)}: ${w.signups}`).join(', '));

  const payoutRows = s.payable
    .map((p, i) => `<tr><th>${escapeHtml(monthName(lang, p.month))}${i === 0 ? ` <span class="pill">${escapeHtml(c.soFar)}</span>` : ''}</th><td>${i === 0 ? n(p.count) : `<b>${n(p.count)}</b>`}</td></tr>`)
    .join('\n');

  const updated = now.toLocaleString(intlLocale(lang), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

  return `<div class="meta"><span class="chip">${escapeHtml(c.code)} <b>${escapeHtml(influencer.code)}</b></span>${langSwitch(lang)}</div>
${influencer.active ? '' : `<p class="notice warn">${escapeHtml(c.inactive)}</p>`}
${s.signups === 0 ? `<p class="notice">${escapeHtml(c.empty)}</p>` : ''}
<div class="tiles">
${tile(c.tiles.payoutNow, thisMonth?.count ?? 0, c.tiles.payoutNowSub(monthName(lang, thisMonth?.month ?? now.toISOString().slice(0, 7), false)), true)}
${tile(c.tiles.onHold, s.payableOnHold, c.tiles.onHoldSub)}
${tile(c.tiles.signups, s.signups, c.tiles.signupsSub(n(s.signupsLast30Days)))}
${tile(c.tiles.taps, taps, c.tiles.tapsSub(n(s.linkTaps.ios), n(s.linkTaps.android), n(s.linkTaps.web)))}
</div>

<h2>${escapeHtml(c.share)}</h2>
<div class="share">
<div class="field"><span class="field-label">${escapeHtml(c.linkLabel)}</span><span class="copy">${escapeHtml(storeLink)}</span></div>
<div class="field"><span class="field-label">${escapeHtml(c.codeLabel)}</span><span class="copy code">${escapeHtml(influencer.code)}</span></div>
</div>
<p class="small">${escapeHtml(c.shareHint)}</p>

<h2>${escapeHtml(c.funnel)}</h2>
<p class="small hint">${escapeHtml(c.funnelHint)}</p>
<ol class="funnel">${funnel}</ol>

<h2>${escapeHtml(c.payout)}</h2>
<table>
${payoutRows}
</table>
<details><summary>${escapeHtml(c.payoutHow)}</summary><p class="small">${escapeHtml(c.payoutRule)}</p></details>

<h2>${escapeHtml(c.weekly)}</h2>
<p class="small hint">${escapeHtml(c.weeklyHint)}</p>
<div class="chart" role="img" aria-label="${escapeHtml(aria)}">${bars}</div>

<p class="small foot">${escapeHtml(c.privacy)}</p>
<p class="small">${escapeHtml(c.updated(updated))}</p>`;
}

export function notFoundBody(lang: Lang): string {
  return `<p>${escapeHtml(COPY[lang].notFound)}</p><div class="meta">${langSwitch(lang)}</div>`;
}

export function storeLinkBody(lang: Lang, p: { product: string; name: string | null; code: string | null; club: string | null; appStore: string | null; playStore: string }): string {
  const c = COPY[lang].store;
  const buttons = [
    p.appStore ? `<a class="button" href="${escapeHtml(p.appStore)}">${escapeHtml(c.appStore)}</a>` : `<p class="small">${escapeHtml(c.appStoreSoon)}</p>`,
    `<a class="button" href="${escapeHtml(p.playStore)}">${escapeHtml(c.playStore)}</a>`,
  ].join('\n');
  const invited = p.name ? `<p>${escapeHtml(c.invited(p.name, p.product))}</p>` : '';
  const tip = p.code ? `<p>${c.tip(escapeHtml(p.code))}${p.club ? c.club(escapeHtml(p.club)) : ''}.</p>` : '';
  return `${invited}${tip}${buttons}`;
}
