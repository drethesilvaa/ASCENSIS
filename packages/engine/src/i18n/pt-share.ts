/**
 * pt-PT text for the lines the app hands to the share sheet
 * (mobile/src/lib/share.ts). Each line is translated on its own. Kept apart
 * from pt.ts like pt-clubs.ts; only new English keys live here.
 */
export const PT_SHARE: Record<string, string> = {
  // ── mobile/src/app/(app)/evolution.tsx ──
  // Sentences are translated one by one: the tagline that follows has its own entry.
  "I'm a {0} on Ascensis.": 'No Ascensis, sou {0}.',
  // ── mobile/src/app/(app)/report.tsx ──
  'My {0} on Ascensis:': 'O meu {0} no Ascensis:',
  'My {0} so far on Ascensis:': 'O meu {0} até agora no Ascensis:',
  '{0} personal record': '{0} recorde pessoal',
  '{0} personal records': '{0} recordes pessoais',
  // ── mobile/src/app/(app)/belt/[discipline].tsx ──
  '{0} at this belt, {1} mat hours since my last promotion.': '{0} neste cinto, {1} horas de tatami desde a minha última promoção.',
  '{0} month': '{0} mês',
  '{0} months': '{0} meses',
  '{0} year': '{0} ano',
  '{0} years': '{0} anos',
  '{0} y {1} m': '{0} a {1} m',
  'Tracked on Ascensis.': 'Registado no Ascensis.',
  // ── content/achievements.ts: recruiting ──
  'One More at the Fire': 'Mais Um à Fogueira',
  'A friend you invited finished setting up.': 'Um amigo que convidaste concluiu a configuração.',
  'A Small Company': 'Uma Pequena Companhia',
  'Three friends you invited finished setting up.': 'Três amigos que convidaste concluíram a configuração.',
  'The Gathering': 'A Reunião',
  'Ten friends you invited finished setting up.': 'Dez amigos que convidaste concluíram a configuração.',
  // ── mobile: the recruiter badge ──
  'Recruiter': 'Recrutador',
  'RECRUITER': 'RECRUTADOR',
  // ── mobile: sign-up and friends screens ──
  'Creator or invite code (optional)': 'Código de criador ou de convite (opcional)',
  'Have a creator or invite code?': 'Tens um código de criador ou de convite?',
  '1 friend has joined with your code.': '1 amigo juntou-se com o teu código.',
  '{0} friends have joined with your code.': '{0} amigos juntaram-se com o teu código.',
  // ── api: friend invite message and page ──
  'Invite code at sign-up: {0}': 'Código de convite ao registares-te: {0}',
  'When you create your account, enter the invite code {0}.': 'Quando criares a tua conta, introduz o código de convite {0}.',
  // ── api/src/modules/referrals/referrals.controller.ts (guild link page) ──
  'You are invited to the guild {0} [{1}] on {2}.': 'Foste convidado para a guild {0} [{1}] na {2}.',
  'Once you are in, search for {0} under Social → Guilds.': 'Quando entrares, procura {0} em Social → guilds.',
};
