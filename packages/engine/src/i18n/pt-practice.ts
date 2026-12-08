import { PRACTICE_TIERS, SPORT_FAMILIES } from '../config/sportFamilies.js';

/** pt-PT name of each sport family: the title form and the lower-case form used in the sentence. */
const SPORT_PT: Record<string, [title: string, lower: string]> = {
  running: ['Corrida', 'corrida'],
  walking_hiking: ['Caminhada', 'caminhada'],
  cycling: ['Ciclismo', 'ciclismo'],
  swimming: ['Natação', 'natação'],
  rowing: ['Remo', 'remo'],
  strength: ['Força', 'treino de força'],
  conditioning: ['Condicionamento', 'condicionamento'],
  crossfit: ['CrossFit', 'crossfit'],
  bjj: ['Jiu-Jitsu', 'jiu-jitsu'],
  judo: ['Judo', 'judo'],
  wrestling: ['Luta Livre', 'luta livre'],
  karate: ['Karaté', 'karaté'],
  striking: ['Combate de Contacto', 'combate de contacto'],
  football: ['Futebol', 'futebol'],
  rugby: ['Râguebi', 'râguebi'],
  basketball: ['Basquetebol', 'basquetebol'],
  volleyball: ['Voleibol', 'voleibol'],
  handball: ['Andebol', 'andebol'],
  tennis: ['Ténis', 'ténis'],
  padel: ['Padel', 'padel'],
  climbing: ['Escalada', 'escalada'],
  surfing: ['Surf', 'surf'],
  snow_sports: ['Desportos de Neve', 'desportos de neve'],
  dance: ['Dança', 'dança'],
  mobility_yoga: ['Mobilidade e Ioga', 'mobilidade e ioga'],
  wheelchair_racing: ['Corrida em Cadeira de Rodas', 'corrida em cadeira de rodas'],
  handcycling: ['Ciclismo de Mãos', 'ciclismo de mãos'],
  para_swimming: ['Natação Adaptada', 'natação adaptada'],
  seated_strength: ['Força Sentado', 'treino de força sentado'],
  wheelchair_basketball: ['Basquetebol em Cadeira de Rodas', 'basquetebol em cadeira de rodas'],
  wheelchair_rugby: ['Râguebi em Cadeira de Rodas', 'râguebi em cadeira de rodas'],
  sitting_volleyball: ['Voleibol Sentado', 'voleibol sentado'],
  boccia: ['Boccia', 'boccia'],
};
const TIER_PT: Record<number, string> = { 1: 'Iniciante', 2: 'Regular', 3: 'Devoto', 4: 'Para a Vida' };

/** Portuguese for every practice-ladder trophy title and description, keyed by the English text. */
export const PT_PRACTICE: Record<string, string> = Object.fromEntries(
  SPORT_FAMILIES.flatMap((f) => {
    const [title, lower] = SPORT_PT[f.key]!;
    return PRACTICE_TIERS.flatMap((t) => [
      [`${f.name} ${t.label}`, `${title}: ${TIER_PT[t.tier]}`],
      [`Practised ${f.name.toLowerCase()} on ${t.days} different days.`, `Praticaste ${lower} em ${t.days} dias diferentes.`],
    ]);
  }),
);
