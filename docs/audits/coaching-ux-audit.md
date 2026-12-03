# Auditoria UI/UX — Coaching

Data: 2026-12-03  
Estado: **primeira passagem estática concluída; verificação visual manual pendente**

Esta auditoria acompanha a Fase 0 de `docs/plan/coaching-bonus.md`. O âmbito inclui o hub de coaching, convites, envio de treinos e planos, resultados, biblioteca, progresso, paywall e o percurso do atleta com treinos enviados pelo coach. Não inclui pagamentos ao coach, MB WAY ou Ifthenpay.

## Cenário de teste

Foi criada uma seed isolada com:

- coach `coach.audit@ascensis.test` com entitlement `coach` de desenvolvimento;
- Ana Costa: relação verificada, consentimento de sessões, treino concluído, treino pendente e plano de quatro semanas;
- Beatriz Santos: relação verificada sem consentimento de sessões;
- Carla Martins: convite pendente;
- Diana Ferreira: relação verificada, consentimento e relação bloqueada;
- todos usam a password de desenvolvimento impressa pelo comando de seed.

Comando: `pnpm db:seed:coach`.

## Percursos auditados estaticamente

| Percurso | Estado | Evidência principal |
|---|---|---|
| P1 — convidar atleta | Parcial | `coaching/invite.tsx` e estados da relação existem; falta confirmar visualmente feedback de envio e retorno ao hub. |
| P2 — enviar treino a vários atletas | Parcial | `coaching/workout.tsx`, `Recipients` e `WorkoutEditor` existem; falta confirmar a experiência com 3 destinatários e erros de validação. |
| P3 — plano de quatro semanas | Parcial | `coaching/plan.tsx`, `PlanWeeks` e biblioteca existem; falta confirmar densidade e scroll a 375 px. |
| P4 — ver treino concluído | Parcial | `coaching/sent/[id].tsx` e resultado da API existem; falta confirmar estados sem resultado e com atividade eliminada. |
| P5 — perceber como está um atleta | Falha de produto | `coaching/[clientId].tsx` só mostra sessões partilhadas; ainda não existe ficha, objetivos, estado, conformidade ou atenção. Fase 1. |
| P6 — abrir treino do coach na Home | Parcial | o hub lista treinos abertos e a notificação tem deep link; falta validar o caminho a partir da Home em web e nativo. |
| P7 — aceitar convite e partilhar sessões | Parcial | existem estados pending/accepted/verified e toggle de consentimento; falta validar clareza do texto e o caso sem consentimento. |
| P8 — paywall | Parcial | `PaidGate feature="coach"` existe no lado mobile e `@RequiresFeature('coach')` na API; falta validar copy e recuperação depois da compra. |

## Achados

| ID | Severidade | Problema | Proposta | Fase |
|---|---|---|---|---|
| UX-001 | P1 | A ficha do atleta não é uma ficha: o ecrã é apenas uma lista de sessões. O coach não consegue responder rapidamente a “quem precisa de mim hoje?”. | Substituir por resumo, atenção, conformidade, próximos treinos, sessões e ações rápidas. | 1 |
| UX-002 | P1 | Não há estado persistente de ativo/pausado/terminado nem objetivos ou notas privadas. | Criar `CoachClient` e filtros no hub. | 1 |
| UX-003 | P1 | O título dinâmico do ecrã de sessões era concatenado em inglês (`<nome>'s sessions`), impedindo uma tradução natural. | Corrigido: usar `tr('Sessions shared by {0}', { 0: name })`. | 0 |
| UX-004 | P1 | O hub mostra muitas ações de coach, mas não destaca atletas com pendências, check-ins em falta ou treinos falhados. | Ordenação por atenção, chips limitados a dois e pesquisa para listas longas. | 1/2 |
| UX-005 | P1 | Não há check-in semanal curto no fluxo principal do atleta. | Cartão de domingo/segunda e lembrete configurável. | 2 |
| UX-006 | P1 | Não há plano alimentar atribuído pelo coach; o atleta só consegue registar `nutrition`. | Plano simples de orientações, com dia de treino/descanso e aviso de âmbito. | 3 |
| UX-007 | P1 | Não há fotos de progresso privadas nem comparação temporal. | Upload privado, partilha por coach e comparação lado a lado. | 4 |
| UX-008 | P2 | Textos e estados do módulo de coaching ainda estão maioritariamente inline em inglês. | Migrar strings para a tradução partilhada e rever pt-PT com linguagem consistente. | 0–5 |
| UX-009 | P2 | A auditoria ainda não confirmou alvos de toque, foco web, contraste e corte de texto em 375×812 e 1280×800. | Executar walkthrough manual nos dois tamanhos, temas e idiomas; guardar screenshots apenas dos problemas. | 0 |
| UX-010 | P2 | A lista de atletas e os editores podem ficar densos com 20–30 atletas/itens. | Validar virtualização, pesquisa, filtros e scroll; evitar tabelas largas. | 0/1/3 |

Não foram encontrados bloqueios P0 na passagem estática. Os P0 só podem ser declarados ausentes depois do walkthrough manual.

## Critérios aplicados

- acessibilidade: contraste dos tokens, labels para ações icon-only e alvos de toque de pelo menos 44 pt;
- mobile-first: sem scroll horizontal e com teclado sem tapar campos;
- estados completos: loading, vazio, erro, offline e lista longa;
- navegação previsível e deep links funcionais;
- texto em pt-PT sem concatenação de frases;
- no máximo dois chips de atenção por cartão para preservar legibilidade;
- cores semânticas e componentes/tokens existentes, sem hex solto.

## Próxima verificação manual

## Auditoria de escala e atualização UX — 2026-12-03

### Diagnóstico

O problema principal não era falta de funcionalidades: era falta de uma hierarquia de trabalho. O cartão anterior misturava convite, treino, alimentação, resultados, sessões e promoção; com 10+ atletas, a coach tinha de ler e decidir em cada cartão. Isso aumenta o custo de triagem e torna pouco claro qual é a próxima ação.

### Padrões pesquisados

- Trainerize, Everfit e Kahunas convergem em check-ins, adesão/progresso, planos e automações como núcleo do trabalho do coach.
- TrueCoach e Hevy Coach mostram o valor de um fluxo de treino muito direto, mas não resolvem sozinhos nutrição, check-ins e contexto da relação.
- TrainHeroic privilegia programas e equipas; é uma referência para distribuição de conteúdo, não para o detalhe 1:1.
- O padrão transversal relevante para Ascensis é uma fila “a tratar”, pesquisa na roster, atribuição para vários atletas e detalhe progressivo: lista compacta primeiro, ficha completa depois.
- As heurísticas aplicadas exigem alvos de toque de pelo menos 44 pt, pesquisa acessível, estados vazios úteis, overflow menu quando as ações não cabem e divulgação progressiva de opções.

Fontes detalhadas e critérios de aceitação: `research_notes/coaching ux trends 2026/` e `reports/coaching ux trends 2026.md`.

### Alterações aplicadas

1. A resposta `GET /coach/clients` passou a devolver `athleteName`, evitando cartões “An athlete” quando existe nome no perfil.
2. O hub de atletas passa a usar uma roster compacta, ordenada por pendências, com pesquisa automática quando há mais de seis atletas.
3. Cada linha abre a ficha da atleta; as ações secundárias deixam de competir visualmente com a lista.
4. Foi criado `coaching/assign.tsx`: a coach escolhe Treino, Plano ou Alimentação, pesquisa e seleciona várias atletas, e só depois entra no editor específico.
5. O CTA principal mudou de ações repetidas por atleta para “Atribuir treino ou plano”, reduzindo duplicação e tornando o fluxo previsível.

### O que fica para o walkthrough manual

- validar com 375×812 e 1280×800 a roster com 10, 20 e 50 atletas;
- testar filtro sem resultados, teclado aberto, seleção múltipla e retorno do editor sem perder destinatários;
- confirmar contraste dos estados “pendente”, “ativa” e “pausada” nos temas claro e escuro;
- substituir o `disciplineKey` técnico por nome localizado no novo fluxo de atribuição, caso ainda apareça na UI;
- confirmar que a fila de atenção recebe dados reais de check-ins e adesão, e não apenas treinos atrasados.

Executar com a seed acima em Expo web:

1. 375×812, tema claro/escuro, idioma en/pt;
2. 1280×800, tema claro/escuro, idioma en/pt;
3. repetir P1–P8, medir toques até à ação principal e guardar screenshots em `docs/audits/img/` apenas para falhas;
4. corrigir P0 e P1 com menos de 30 minutos antes da Fase 1;
5. repetir os percursos afetados e marcar cada achado como verificado ou não verificado.

## Referência de qualidade

A revisão segue as regras de acessibilidade e interação do React Native: labels para elementos interativos, alvos de toque adequados, feedback visual e navegação previsível. A implementação deve continuar a usar os tokens em `apps/mobile/src/theme` e os componentes UI partilhados.
