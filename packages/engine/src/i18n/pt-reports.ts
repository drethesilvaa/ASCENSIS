/**
 * pt-PT text for reporting a single post or photo (the "⋯" on posts and in the
 * photo viewer), the staff photo take-down and its notification. Kept apart
 * from pt.ts like pt-clubs.ts; only new English keys live here.
 */
export const PT_REPORTS: Record<string, string> = {
  // ── mobile/src/components/game/ReportContent.tsx ──
  'More options for this photo': 'Mais opções para esta foto',
  'More options for this post': 'Mais opções para esta publicação',
  'Report photo': 'Denunciar foto',
  'Report post': 'Denunciar publicação',
  'Report this photo': 'Denunciar esta foto',
  'Report this post': 'Denunciar esta publicação',
  'Tell us this photo breaks the rules.': 'Diz-nos que esta foto viola as regras.',
  'Tell us this post breaks the rules.': 'Diz-nos que esta publicação viola as regras.',
  'Block {0}': 'Bloquear {0}',
  'You will no longer see each other in Ascensis: no profile, posts, photos, friend requests or notifications. Your friendship ends. {0} is not told. You can unblock them in Settings → Privacy.': 'Deixam de se ver no Ascensis: sem perfil, publicações, fotos, pedidos de amizade ou notificações. A vossa amizade termina. {0} não é avisado. Podes desbloquear em Definições → Privacidade.',
  'The Ascensis team will look at your report within 24 hours and remove anything that breaks our rules.{0}': 'A equipa do Ascensis vai analisar a tua denúncia em 24 horas e remover tudo o que viole as regras.{0}',
  '{0} is now blocked.': '{0} está agora bloqueado.',
  'You can also block them from this menu.': 'Também o podes bloquear a partir deste menu.',
  // ── mobile/src/app/(app)/staff/reports.tsx ──
  'Athletes, posts and photos reported by users': 'Atletas, publicações e fotos denunciados por utilizadores',
  'PHOTO': 'FOTO',
  'POST': 'PUBLICAÇÃO',
  'Reported photo': 'Foto denunciada',
  'Photo removed by staff.': 'Foto removida pela equipa.',
  'The athlete has already removed this photo.': 'O atleta já removeu esta foto.',
  'Remove this photo?': 'Remover esta foto?',
  'It is deleted for good. Every open report about it is resolved, and the athlete is told a photo broke the rules.': 'É apagada de vez. Todas as denúncias abertas sobre ela ficam resolvidas e o atleta é avisado de que uma foto violou as regras.',
  'Remove photo': 'Remover foto',
  // ── API: staff take-down ──
  'Photo removed': 'Foto removida',
  'One of your event photos was removed because it goes against our community rules.': 'Uma das tuas fotos de eventos foi removida por ir contra as regras da comunidade.',
  'This report is not about a photo.': 'Esta denúncia não é sobre uma foto.',
  'Report not found.': 'Denúncia não encontrada.',
};
