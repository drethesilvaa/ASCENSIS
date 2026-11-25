import { describe, expect, it } from 'vitest';
import { fillTemplate, toLang, translate } from '../src/i18n/index.js';

describe('translate', () => {
  it('maps any Portuguese tag to pt and everything else to English', () => {
    expect(toLang('pt-PT')).toBe('pt');
    expect(toLang('pt_BR')).toBe('pt');
    expect(toLang('en-GB')).toBe('en');
    expect(toLang('es')).toBe('en');
    expect(toLang(undefined)).toBe('en');
  });

  it('leaves English untouched', () => {
    expect(translate('en', 'Settings')).toBe('Settings');
  });

  it('translates exact text and keeps surrounding whitespace', () => {
    expect(translate('pt', 'Settings')).toBe('Definições');
    expect(translate('pt', ' Settings ')).toBe(' Definições ');
  });

  it('fills templates and translates the captured parts', () => {
    expect(translate('pt', 'Level 4')).toBe('Nível 4');
    expect(translate('pt', '3 points · 20 XP')).toBe('3 pontos · 20 XP');
    expect(translate('pt', 'Achievement: Fifty sessions')).toBe('Conquista: Cinquenta sessões');
  });

  it('splits composed labels', () => {
    expect(translate('pt', 'Running · Cycling')).toBe('Corrida · Ciclismo');
  });

  it('translates sentences built separately, so a later template cannot swallow the first one', () => {
    expect(translate('pt', 'Last week: 300 XP across 4 sessions. 2 new weekly goals are ready. Porto Pack: 3 of 5 trained, streak kept.'))
      .toBe('Semana passada: 300 XP em 4 sessões. 2 novos objetivos semanais estão prontos. Porto Pack: 3 de 5 treinaram, sequência mantida.');
    expect(translate('pt', 'Rui accepted. It begins tomorrow.')).toBe('Rui aceitou. Começa amanhã.');
  });

  it('returns unknown text as is', () => {
    expect(translate('pt', 'Maria’s Saturday crew')).toBe('Maria’s Saturday crew');
    expect(translate('pt', '12:30')).toBe('12:30');
  });

  it('fills named placeholders', () => {
    expect(fillTemplate('{n} km', { n: 5 })).toBe('5 km');
  });

  it('translates server text: emails, link pages and errors', () => {
    expect(translate('pt', 'Maria invited you to be your Running coach')).toBe('Maria convidou-te para ser teu treinador de Corrida');
    expect(translate('pt', 'Your email is verified. You can go back to Ascensis.')).toBe('O teu email está verificado. Podes voltar ao Ascensis.');
    expect(translate('pt', 'An account with this email already exists.')).not.toBe('An account with this email already exists.');
    expect(translate('en', 'Delete account')).toBe('Delete account');
    expect(translate('pt', 'Delete account')).toBe('Eliminar conta');
  });
});
