# Coaching bónus: hub do atleta, check-ins, plano alimentar, fotos de progresso e registo de pagamentos

Estado: **Fase 0 em execução** (seed, auditoria estática, pesquisa de tendências e primeira atualização da roster do Coach concluídas em 2026-12-03; walkthrough visual em dispositivo ainda pendente).

Implementação atual no branch `claude/coaching-bonus`: Fase 0 seed/auditoria estática concluída; Fase 1 backend e UI inicial implementados com migração e e2e; Fase 2 backend e UI inicial implementados com check-ins, comentários e notificações; Fase 3 backend e UI inicial implementados com planos alimentares, aviso de âmbito e e2e; Fase 4 backend e UI inicial implementados com fotos privadas, partilha por coach, comparação e e2e. A roster do Coach foi redesenhada para 10+ atletas, com pesquisa, ordenação por atenção e atribuição em lote (`coaching/assign.tsx`). Walkthrough visual manual, editor alimentar completo, controlo de poses/medidas e acabamento/traduções continuam pendentes.
Origem: um prompt antigo de uma app de personal trainer (FitCoach: treinos, alimentação, diário fotográfico, MB WAY), comparado com o que a Ascensis já tem. Este documento diz ao agente que o executar **o quê, onde, por que ordem e como verificar**. Segue-o de ponta a ponta sem parar para pedir confirmação. Nas decisões em aberto (secção 10), usa o valor por defeito indicado e regista-o.

---

## 0. Como executar este plano

1. Lê primeiro `docs/STATUS.md`, `docs/plan/coach-workouts.md` (formato e regras do Coach), `docs/BILLING.md` e `docs/ARCHITECTURE.md`.
2. Trabalha num branch novo a partir de `main`: `claude/coaching-bonus`. **Não** faças merge do branch `coach-programs` (ver secção 2.2). Porta à mão só o que este plano indica.
3. Segue as fases pela ordem: **0 → 1 → 2 → 3 → 4 → 5**. A fase 6 é backlog e não se constrói agora. Faz um commit por fase, com a mensagem `Coaching bonus: fase N – <resumo>`.
4. Cada fase só está feita quando passar a "Definição de feito" (secção 9).
5. No fim, atualiza `docs/STATUS.md` com uma secção datada que separe "verificado" de "não verificado", e atualiza este ficheiro (estado por fase e decisões tomadas). Não inventes resultados: se algo não foi verificado num dispositivo, diz isso.

Convenções do repo a respeitar (todas já em uso):
- **Strings:** o texto em inglês é a chave. A tradução pt-PT vai para `packages/engine/src/i18n/pt.ts`. Nunca concatenes frases traduzíveis: `${name}’s sessions` não se traduz bem, por isso usa uma frase completa com placeholder.
- **Design:** usa só os tokens de `apps/mobile/src/theme/index.ts` (`colors`, `space`, variantes de `T`) e os componentes de `apps/mobile/src/components/ui` (`Screen`, `Card`, `Row`, `ListItem`, `Pill`, `EmptyState`, `Async`, `Segmented`, `Toggle`, `Notice`, `Button`). Não metas cores soltas no código. A cor tem significado (estado, rank), nunca serve de decoração.
- **Paywall:** os ecrãs do coach vão embrulhados em `<PaidGate feature="coach">`. As rotas da API do coach usam `@RequiresFeature('coach')`. O atleta nunca paga.
- **Relação:** o coach só age sobre um atleta com `CoachAttestation.status = 'verified'`. Pares bloqueados passam por `assertNotBlocked`.
- **Validação:** usa schemas zod com `ZodPipe`, como em `coach-workouts.schemas.ts`. Os erros seguem o padrão 400/402/403/404/409.
- **Dados pessoais:** cada tabela nova por utilizador tem cascade on delete, entra no export (`apps/api/src/modules/users/users.controller.ts`, `@Get('export')`) e é revista em `delete-account.ts`, incluindo o prefixo R2.
- **Notificações:** os destinos novos vão para `apps/mobile/src/lib/notificationTarget.ts`, e as strings de push para pt-PT.
- **Migrações:** `apps/api/prisma/migrations/<YYYYMMDDHHMMSS>_coach_<tema>`. Corre `pnpm db:migrate` localmente. O guard de agente do Prisma pode bloquear operações destrutivas; não o contornes.
- **Testes:** um e2e por fase em `apps/api/test/`, com o mesmo estilo de `coach-workouts.e2e-spec.ts` e os helpers de `test/helpers.ts`. Lógica pura vai para `packages/engine` ou `apps/mobile/src/lib`, com testes unitários.
- **Ficheiros:** até ~300 linhas. Divide em componentes dentro de `apps/mobile/src/components/coach/`.

---

## 1. Pesquisa: competidores e tendências (2026-12)

Fontes: comparativos de terceiros e blogs de fornecedores, com os preços em USD tal como aparecem nas fontes. São marketing, não números auditados. Usa-os como orientação de produto, não como facto.

### 1.1 Competidores

| App | Para quem | O que faz bem | Falhas | Preço (aprox.) |
|---|---|---|---|---|
| **Trainerize** (ABC) | PT online e ginásios | Tudo-em-um: treinos, hábitos, nutrição (add-on), integração com wearables, **fotos de progresso frente/lado/costas com linhas-guia e comparação lado a lado** | Check-ins limitados (perguntas, sem fotos no mesmo formulário); comparação de fotos escondida em menus; taxa de setup; nutrição avançada paga à parte | ~$135–200/mês para ~50 clientes |
| **TrueCoach** | PT focados em treino | Simples, rápido de programar, foco no treino | Sem free tier, sem plano ilimitado, nutrição fraca | ~$26/mês (5 clientes) a ~$137/mês (50) |
| **Everfit** | Coaches a começar | Free tier até 5 clientes; automação ("Autoflow"); meal plans | Módulos vendidos à parte (meal plans, automação, pagamentos), o que faz o preço real crescer | Free → add-ons de ~$8–39/mês cada |
| **Kahunas** | Coaches de físico/nutrição | **Check-in forms personalizados**, hábitos, planos de nutrição com macros, registo de comida, pagamentos in-app com 0% de comissão | Funcionalidades presas a escalões de lugares (automações a partir de 25, app de marca a partir de 200) | Por lugar |
| **My PT Hub** | PT presencial e online | Treino + nutrição + mensagens + marcações + pagamentos Stripe | App de marca cara | ~$59/mês ilimitado |
| **Hevy Coach** | Coaches de força | Camada de coach sobre uma app de registo muito usada; o cliente regista na app normal | **Sem nutrição, sem check-ins estruturados, sem pagamentos** | ~$25/mês (1–10) a ~$90 (26–50) |
| **TrainHeroic** | Equipas e S&C | Equipas, revisão de vídeo, chat, marketplace de programas | Não foi feito para nutrição | — |
| **Future** | Consumidor final (coach incluído) | Coach humano 1:1, videochamadas, **botão "gravar forma" no treino para o coach corrigir** | Caro (~$150–200/mês ao cliente) | — |

**Onde a Ascensis já ganha:**
1. O atleta já usa a app para tudo (registo, wearables, saúde, gamificação). Tal como no Hevy Coach, o coach entra numa app que o atleta já tem, mas a Ascensis junta-lhe o que o Hevy não tem.
2. Preço: Coach a €9,99/mês fixo, contra $100–200/mês dos concorrentes para 50 clientes. É uma vantagem enorme; não a estragues limitando o número de atletas.
3. Resultados verificados e graduações (cintos) são únicos no mercado.

**O que falta à Ascensis face a todos eles**, e que este plano constrói:
1. Ficha do cliente com notas privadas e estado (todos têm).
2. Check-ins semanais estruturados, com resposta do coach (Kahunas e Everfit; é a funcionalidade de maior retenção segundo todos os guias).
3. Plano alimentar atribuído pelo coach (Trainerize, Everfit, Kahunas, My PT Hub).
4. Fotos de progresso privadas com comparação (Trainerize).
5. Visão de "quem precisa de atenção" e controlo de pagamentos (Kahunas, My PT Hub).

### 1.2 Tendências 2026 aplicáveis

- **Check-ins automáticos semanais** são o grande motor de retenção, com foto e medidas dentro do próprio check-in (privadas para o coach). → Fase 2 e Fase 4.
- **Tudo numa só app**: treino, hábitos, nutrição, fotos e pagamentos. → Fases 1–5.
- **IA para rascunhar respostas a check-ins**: o coach revê e envia, e o trabalho semanal desce de ~3 h para ~45 min para 60 clientes (número de fornecedor). → Fase 6 (backlog), desenhar já o modelo de dados para a acomodar.
- **Dados de wearables a orientar a programação** (tendência ACSM). A Ascensis já importa Apple Health e Health Connect: o hub do atleta deve mostrar carga, sono e frequência recentes. → Fase 1.
- **Lembretes inteligentes** com base no comportamento do atleta. → Reaproveitar `RemindersService` nas fases 2 e 3.

### 1.3 Pagamentos e regras das lojas (importante)

Apple 3.1.3(d) permite pagamento fora da IAP só para serviços **pessoa-a-pessoa em tempo real** (ex.: treino ao vivo 1:1). Coaching **assíncrono** (planos, check-ins, mensagens) **não** conta como tempo real: se for comprado na app, tem de usar IAP. Serviços comprados fora e consumidos na app também têm risco (3.1.3(b)).
**Consequência:** nesta ronda **não** há botão de pagamento nem link MB WAY/Ifthenpay do atleta para o coach dentro da app. A fase 5 é só um **registo do coach** (quem pagou, quem deve), visível apenas para o coach. Revalida as guidelines antes de mudar isto.

---

## 2. Ponto de partida (código em `main`, 2026-12-02)

### 2.1 Existe
- API `apps/api/src/modules/coach/`: convites e atestações (`coach.controller.ts`), consentimento de sessões (`CoachConsent`), `GET /coach/clients`, `GET /coach/clients/:clientId/activities`, resultados de competição, promoções de cinto. `coach-workouts.controller.ts` tem treinos, planos, biblioteca, `GET /coach/stats` e as rotas do atleta `me/coach-workouts|plans`.
- Prisma: `CoachAttestation`, `CoachConsent`, `CoachWorkout`, `CoachPlan`, `CoachLibraryItem`, `BodyweightEntry`, `Entitlement`, `Notification`.
- App: `app/(app)/coaching/` (`index`, `[clientId]`, `invite`, `workout`, `plan`, `plans/`, `sent/`, `library`, `progress`, `promote`, `result`), `app/(app)/coach-workouts/[id]`, `app/(app)/coach-plans/[id]`, componentes em `components/coach/`.
- Fotos: `apps/api/src/common/photo-storage.ts`, com R2 privado e links assinados curtos (ou bytes em Postgres sem R2), e prefixos por dono. `apps/api/src/modules/users/photo.ts` limpa e valida JPEGs (`CleanJpeg`). Reaproveitar ambos.
- Refeições: o tipo de atividade `nutrition` (campos `meals`, `water`) já aceita foto (`PHOTO_LIFESTYLE_TYPES`).
- Pagamentos: só RevenueCat (o coach paga à Ascensis). `BILLING_ENFORCED=false`.

### 2.2 Branch `coach-programs` (commit `f4e092d`, NÃO está em `main`)
É uma implementação paralela de 2026-11-26 (`CoachProgram`, `AssignedWorkout`, …) que `main` substituiu por `CoachWorkout` e `CoachPlan`. **Não fazer merge.** Portar à mão:
- `CoachCheckIn`, com energia/sono/dores/stress de 1–5, peso e nota, um por atleta por semana (`@@unique([athleteId, weekStart])`) → Fase 2.
- `CoachComment`, só para comentários em check-ins nesta ronda → Fase 2.
- Ecrãs de referência: `coaching/check-in.tsx` e `coaching/check-in/[id].tsx` (lê com `git show f4e092d:<path>`).
- Ignorar nesta ronda: `CoachJoinCode`/códigos de turma, `CoachSettings`/`ClassHistory` (fica para o backlog, secção 8).
No fim, acrescenta a `docs/STATUS.md` uma nota a dizer que o branch está substituído. **Não o apagues.**

### 2.3 Lacunas concretas já vistas
- `coaching/[clientId].tsx` (46 linhas) é só uma lista de sessões. Não existe uma ficha do atleta.
- `coaching/[clientId].tsx`: o título `${name}’s sessions` não é traduzível.
- O seed (`apps/api/prisma/seed.ts`) não tem coach nem relações verificadas. Para testar à mão é preciso um cenário de coach (ver Fase 0).

---

## Fase 0 — Auditoria UI/UX do Coach (≈1 dia, antes de construir)

**Objetivo:** encontrar os problemas de usabilidade do lado coach e do lado atleta "do meu coach", corrigir os bloqueantes e guiar o desenho das fases 1–5.

### 0.1 Preparação
- Cria `apps/api/prisma/seed-coach.ts`, com o script `pnpm --filter @ascensis/api db:seed:coach`. Tem de ser idempotente e só para desenvolvimento. Cria 1 coach com entitlement `coach` (source `comp`), 4 atletas com atestação `verified` (1 com consentimento de sessões, 1 sem, 1 `pending`, 1 bloqueado), 2 treinos enviados (1 feito, 1 por fazer) e 1 plano de 4 semanas. Usa nomes e textos em pt-PT. Recusa correr com `NODE_ENV=production`.
- Corre a app em Expo web a **375×812** e a **1280×800**, nos esquemas claro e escuro, em `en` e `pt`.

### 0.2 Percursos a auditar (conta a cronómetro o número de toques)
| # | Percurso | Papel |
|---|---|---|
| P1 | Convidar um atleta e ver o estado até ficar verificado | Coach |
| P2 | Enviar um treino de força a 3 atletas | Coach |
| P3 | Montar um plano de 4 semanas a partir da biblioteca | Coach |
| P4 | Ver como correu um treino feito (planeado vs. feito) | Coach |
| P5 | Ver "como está a Ana" (sessões, conformidade, último treino) | Coach |
| P6 | Abrir o treino do dia "do meu coach" a partir da Home e começá-lo | Atleta |
| P7 | Aceitar convite, ligar/desligar a partilha de sessões | Atleta |
| P8 | Paywall: utilizador sem plano Coach a tentar usar funções de coach | Coach |

### 0.3 Critérios (para cada ecrã dos percursos)
1. **Heurísticas de Nielsen**: estado visível, linguagem do utilizador, controlo/desfazer, consistência, prevenção de erros, reconhecer em vez de lembrar, eficiência, minimalismo, recuperação de erros, ajuda.
2. **Estados**: loading, vazio (com ação seguinte), erro (mensagem amigável, nunca stack trace), offline, lista longa (30+ atletas).
3. **Acessibilidade**: alvos ≥44 pt, contraste dos tokens respeitado (sem cores soltas), `accessibilityLabel` em ícones-botão, ordem de foco no web, texto dinâmico a 200 % sem cortes.
4. **Ecrã pequeno**: sem texto cortado nem scroll horizontal a 375 px; teclado não tapa campos (ver `SetsEditor`).
5. **pt-PT**: tudo traduzido, sem frases concatenadas, tom "tu", termos consistentes (atleta/coach/treino/plano).
6. **Benchmark**: compara cada percurso com o equivalente em Trainerize/Everfit/Kahunas (secção 1). Regista onde somos piores em número de toques ou clareza.
7. **Navegação do coach**: o coach com 20 atletas consegue responder em ≤2 toques a "quem precisa de mim hoje?". Hoje não consegue; isto justifica a Fase 1.

### 0.4 Saída
- `docs/audits/coaching-ux-audit.md`: uma tabela com ecrã, problema, severidade (P0 bloqueia / P1 confunde / P2 polimento), evidência (screenshot em `docs/audits/img/`), proposta e fase onde se resolve.
- Corrige já na Fase 0 os **P0** e os P1 que custem menos de ~30 min (incluindo o título não traduzível em `[clientId].tsx`). Os restantes vão para as fases seguintes ou para o backlog, sempre referenciados.

---

## Fase 1 — Ficha do atleta: notas privadas, estado, objetivos e visão geral (≈2–3 dias)

**Porquê:** é a funcionalidade base de todos os concorrentes e a mais usada no dia-a-dia. Também passa a ser o ecrã onde vivem as fases 2–5.

### Dados
Nova tabela `CoachClient` (uma linha por par coach–atleta, independente da modalidade da atestação):

| Campo | Notas |
|---|---|
| `coachId`, `athleteId` | `@@id([coachId, athleteId])`; criada de forma preguiçosa ao primeiro acesso, desde que exista uma atestação `verified` |
| `status` | `active` \| `paused` \| `ended` (por defeito `active`). `ended` esconde o atleta da lista principal mas guarda o histórico |
| `goals` | texto até 1000 caracteres; **visível ao atleta** (ele vê "Objetivos definidos com o teu coach") |
| `privateNotes` | texto até 5000 caracteres; **só o coach vê** |
| `tags` | `String[]`, até 8, cada uma com até 24 caracteres (ex.: "online", "presencial", "competição") |
| `startedOn` | YYYY-MM-DD |
| `createdAt`, `updatedAt` | |

Índice em `[coachId, status]`. Cascade nos dois utilizadores. Export: o coach recebe as suas fichas; o atleta recebe `goals`, `status` e `startedOn` (ver decisão D1 sobre `privateNotes`).

### API
- `GET /coach/clients` passa a devolver também `status`, `tags` e um resumo por atleta: `lastActivityAt`, treinos do coach feitos/abertos nas últimas 4 semanas (de `CoachWorkout`), `lastCheckInAt` (depois da Fase 2) e `needsAttention: string[]` (ver abaixo). **Uma** query agregada; nada de N+1.
- `GET /coach/clients/:athleteId/profile` devolve a ficha completa e o resumo.
- `PATCH /coach/clients/:athleteId/profile` aceita `{ status?, goals?, privateNotes?, tags? }`.
- `GET /me/coaches/:coachId/profile` (atleta) devolve só `goals`, `status` e `startedOn`.
- **"Precisa de atenção"** é uma função pura em `packages/engine/src/coaching/attention.ts`, com testes unitários. Regras v1:
  - `no_activity_7d`: sem sessões há 7+ dias (só se houver consentimento de sessões; sem ele, usa só os treinos do coach).
  - `missed_workouts`: 2+ treinos do coach com `dueOn` passado e ainda `assigned`.
  - `no_check_in`: sem check-in esta semana a partir de quinta-feira (Fase 2).
  - `low_wellbeing`: último check-in com energia ≤2, dores ≥4 ou stress ≥4 (Fase 2).
  - `payment_overdue`: Fase 5.
  Ignorar atletas `paused`/`ended`.

### App
- **`coaching/[clientId].tsx` → ficha do atleta** com cabeçalho (avatar, nome, modalidade, `Pill` de estado, tags) e `Segmented` com:
  - **Resumo**: chips de "precisa de atenção", conformidade 4 semanas (reutiliza `Chart` e os dados de `/coach/stats`), próximos treinos, último treino feito → `sent/[id]`, objetivos.
  - **Sessões**: a lista atual (só com consentimento; sem ele, mostra `Notice` a explicar).
  - **Check-ins** (Fase 2), **Alimentação** (Fase 3), **Fotos** (Fase 4), **Pagamentos** (Fase 5). Mostra só os separadores das fases já construídas.
  - **Notas**: campo multilinha com gravação automática (debounce de 800 ms, indicador "Guardado"), com o rótulo claro "Só tu vês isto".
  - Ações rápidas: "Enviar treino", "Enviar plano", "Mudar estado".
- **`coaching/index.tsx`, lado "atletas"**: ordenar por "precisa de atenção" primeiro, depois por nome. Filtro `Segmented` Ativos/Pausados/Terminados. Pesquisa por nome quando houver 8+ atletas. Cada cartão mostra no máximo 2 chips de atenção.
- **Atleta**: no cartão do coach (`coaching/index.tsx`, lado "coaches"), mostrar os "Objetivos" quando existirem.
- Strings pt-PT de tudo.

### Testes (`apps/api/test/coach-client.e2e-spec.ts`)
- Sem atestação verificada → 403. Sem plano Coach → 402.
- Outro coach não lê nem edita a ficha (403 ou 404).
- O atleta vê `goals` mas **nunca** `privateNotes` nem `tags`.
- `needsAttention` é calculado corretamente para cada regra (unitário no engine + 1 caso e2e).
- Apagar a conta do atleta remove as linhas; o export contém o que a decisão D1 define.
- Teste de performance leve: 50 atletas → `GET /coach/clients` com número de queries constante (conta-as com o logger do Prisma em teste).

---

## Fase 2 — Check-ins semanais com resposta do coach (≈2–3 dias)

**Porquê:** é a funcionalidade de maior retenção em todos os concorrentes. Já está meio feita no branch `coach-programs`.

### Dados (portar do `f4e092d`, com ajustes)
- `CoachCheckIn`: `athleteId`, `weekStart` (segunda-feira, YYYY-MM-DD, no fuso do atleta), `energy`, `sleep`, `soreness`, `stress` (1–5), `adherence` (1–5, **novo**: "Quanto cumpriste o plano?"), `bodyweightKg?`, `win?` (até 280 caracteres, **novo**: "Uma vitória desta semana"), `struggle?` (até 280 caracteres, **novo**: "O que custou mais?"), `note?` (até 1000 caracteres), `createdAt`, `updatedAt`. `@@unique([athleteId, weekStart])`.
- O check-in é **do atleta** e é visto por **todos os coaches com atestação verificada**. Mostra isso no formulário ("Os teus coaches veem este check-in").
- `CoachComment` (só check-ins nesta ronda): `checkInId`, `authorId`, `body` (até 1000 caracteres), `createdAt`. Pode escrever o atleta ou um coach verificado. Prepara um campo `draftedBy: 'human' | 'ai'`, sempre `human` por agora, para a Fase 6.
- Peso: se `bodyweightKg` vier preenchido, cria também uma `BodyweightEntry` com `source: 'check_in'`. Respeita `useHideBodyweight()` nos ecrãs.

### API
- `PUT /me/check-ins/:weekStart`: cria ou edita. Só a semana atual e a anterior podem ser editadas. Notifica cada coach verificado (agrupado: 1 por coach por dia).
- `GET /me/check-ins?limit=12`.
- `GET /coach/clients/:athleteId/check-ins?limit=12`.
- `POST /check-ins/:id/comments` e `GET /check-ins/:id/comments`.
- Lembrete: categoria nova `coach_check_in` no `RemindersService`, ao domingo à hora habitual do atleta, só se tiver um coach verificado e ainda não tiver feito o check-in. Respeita os limites de lembretes que já existem e as preferências de notificações.

### App
- **Atleta**: o ecrã `coaching/check-in.tsx` é um formulário curto, que se preenche em menos de 60 s. Escalas de 1–5 em controlo segmentado com rótulos nos extremos (não sliders), peso opcional, três campos curtos. Entradas: cartão na Home ao domingo e segunda ("Check-in semanal") e o cartão do coach.
- **Atleta**: o histórico mostra os check-ins com os comentários do coach. Notificação "O teu coach respondeu".
- **Coach**: separador "Check-ins" na ficha, com mini-gráficos de tendência para energia, sono, dores, stress e peso ao longo de 12 semanas (`Chart`), a lista de semanas e uma caixa de resposta.
- **Coach**: na lista de atletas, um contador de "check-ins por ler" e um filtro "Por responder".

### Testes (`apps/api/test/coach-check-ins.e2e-spec.ts`)
- Validação 1–5; semana fora da janela → 409; `weekStart` que não é segunda-feira → 400.
- Coach não verificado não lê (403). Um coach comenta, o atleta lê e é notificado.
- O peso cria uma `BodyweightEntry`; o export e a eliminação de conta cobrem check-ins e comentários.

---

## Fase 3 — Orientações alimentares do coach (≈3 dias)

**Porquê:** é a maior lacuna face a Trainerize, Everfit, Kahunas e My PT Hub, e era o pedido central do FitCoach.

### Âmbito (deliberadamente simples)
- Um plano por atleta e por coach, com dois "tipos de dia" opcionais (**dia de treino** / **dia de descanso**), cada um com uma lista ordenada de refeições.
- Refeição: nome ("Pequeno-almoço"), descrição em texto livre, hora sugerida opcional e opções alternativas opcionais (até 3 strings).
- Metas diárias opcionais por tipo de dia: kcal, proteína, hidratos e gordura em gramas, e água em litros.
- **Fora de âmbito:** base de dados de alimentos, código de barras, contagem automática de macros (ver backlog).

### Dados
- `CoachMealPlan`: `id`, `coachId`, `athleteId`, `name`, `note?`, `targets` (Json: `{ training?: Targets, rest?: Targets }`), `active` (bool; ativar um desativa os outros do mesmo par), `editedAt?`, `createdAt`, `updatedAt`.
- `CoachMeal`: `id`, `planId`, `dayType` (`training` | `rest` | `any`), `order`, `name`, `description`, `time?`, `alternatives` (String[]).
- O schema zod partilhado vai para `packages/engine/src/coaching/meal-plan.ts` (API e app usam o mesmo).
- Biblioteca: `CoachLibraryItem.kind` passa a aceitar `meal_plan`.

### API
- `POST /coach/meal-plans` (`athleteIds[]` até 30, cria uma cópia por atleta), `GET /coach/meal-plans?athleteId=`, `GET|PATCH|DELETE /coach/meal-plans/:id`.
- `GET /me/meal-plan` devolve o ativo (de cada coach; normalmente só há um).
- Notificações: "O teu coach enviou um plano alimentar" e "Plano alimentar atualizado" (no máximo 1 por hora por plano).
- Cumprimento: um registo `nutrition` do atleta (atividade que já existe) num dia conta como "registou alimentação nesse dia". **Não** compares com as metas na v1.

### App
- **Coach**: `coaching/meal-plan.tsx` (criar e editar) com a mesma estrutura de `plan.tsx`: tabs Treino/Descanso, lista de refeições com reordenar e duplicar, metas, destinatários (`Recipients`), "Guardar na biblioteca". Separador "Alimentação" na ficha do atleta.
- **Atleta**: ecrã `meal-plan/index.tsx` com "Hoje é dia de treino?", decidido por haver um treino do coach para hoje ou um registo de treino; alternável à mão. Mostra as refeições do tipo de dia, as metas e um botão "Registar refeição", que abre o registo `nutrition` já existente com o nome da refeição pré-preenchido. Entrada na Home (cartão discreto quando há plano) e no cartão do coach.
- Aviso fixo, visível ao atleta e ao coach: "Orientações do teu coach. Não substituem acompanhamento por um nutricionista." (ver D3).

### Testes (`apps/api/test/coach-meal-plans.e2e-spec.ts`)
- Criar para 2 atletas, ativar ou desativar, editar com notificação ao atleta.
- Outro coach não vê. Atleta sem coach → `GET /me/meal-plan` devolve `null`.
- Validação: metas negativas, mais de 12 refeições por tipo de dia → 400.
- Export e eliminação de conta.

---

## Fase 4 — Fotos de progresso privadas (≈3 dias)

**Porquê:** é a funcionalidade que dá mais valor visível ao coaching de físico. A Trainerize é a referência (poses com linhas-guia e comparação lado a lado). É também a mais sensível em termos de RGPD.

### Regras de privacidade (não negociáveis)
- As fotos de progresso **nunca** aparecem no feed, no perfil, em share cards, em desafios nem em resultados de pesquisa.
- Por defeito são **só do atleta**. A partilha é por coach, com um toggle explícito na ficha do coach ("Partilhar fotos de progresso com <coach>"), revogável. Revogar corta o acesso logo.
- Guardadas em R2 em `progress-photos/<userId>/<photoId>.jpg`, com link assinado curto, como nos outros `PhotoStore`. Passam pelo mesmo limpador de JPEG (`photo.ts`, que retira metadados, EXIF e localização). Sem R2, ficam em Postgres como as restantes.
- Apagar uma foto apaga logo o objeto (`discard`). Apagar a conta limpa o prefixo.
- Atrás da flag `@Feature('photo_uploads')`, como as outras fotos.

### Dados
- `ProgressPhoto`: `id`, `userId`, `pose` (`front` | `side` | `back` | `other`), `takenOn` (YYYY-MM-DD), `checkInId?` (ligação opcional ao check-in), `storageKey?`, `data?`, `mimeType`, `createdAt`.
- `ProgressPhotoShare`: `athleteId`, `coachId`, `grantedAt`, `revokedAt?`, com `@@id([athleteId, coachId])`. Mesmo padrão de `CoachConsent`, mas separado de propósito: partilhar sessões ≠ partilhar o corpo.

### API
- `POST /me/progress-photos` (até 3 por pedido: frente, lado, costas), `GET /me/progress-photos`, `DELETE /me/progress-photos/:id`.
- `POST /me/progress-photo-shares/:coachId` e `.../revoke`.
- `GET /coach/clients/:athleteId/progress-photos` exige atestação verificada **e** partilha ativa; caso contrário → 403 com código `progress_photos_not_shared`.
- `GET /progress-photos/:id` devolve os bytes ou redireciona para o link assinado, só para o dono ou um coach com partilha ativa.

### App
- **Captura**: ecrã com as poses em sequência, uma silhueta-guia semitransparente por cima da câmara e dicas (mesma luz, mesma hora, mesmo sítio). Também dá para escolher da galeria. Comprime para o mesmo tamanho que as outras fotos.
- **Comparação**: escolhe duas datas e mostra-as lado a lado por pose, com um slider de sobreposição opcional. Mostra o peso de cada data, se existir `BodyweightEntry` nesse dia e o atleta não o esconder.
- **Check-in** (Fase 2): passo opcional "Adicionar fotos de progresso", que fica ligado ao check-in.
- **Coach**: separador "Fotos" na ficha. Se não houver partilha, mostra um `EmptyState` a explicar que o atleta decide (o coach não tem botão para pedir nesta versão).
- Entrada do atleta: Perfil → "Fotos de progresso" (privado, com ícone de cadeado).

### Testes (`apps/api/test/progress-photos.e2e-spec.ts`)
- O coach sem partilha leva 403; depois de partilhar lê; depois de revogar volta a 403.
- Nenhum endpoint de feed, perfil, amigos ou share devolve fotos de progresso (testa os endpoints de feed e perfil que já existem).
- Apagar a foto remove a linha e chama `discard`. Apagar a conta remove tudo, e o export lista as fotos (metadados + forma de descarregar).
- JPEG inválido → 400; EXIF retirado (reutiliza o padrão de `photo.spec.ts`).

**Atualiza** `apps/api/src/modules/users/privacy-policy.controller.ts` e `privacy-policy.pt.ts`: novo parágrafo sobre fotos de progresso (finalidade, quem vê, retenção, como apagar).

---

## Fase 5 — Registo de pagamentos do coach (≈1–2 dias)

**Porquê:** os PT controlam mensalidades em folhas de Excel. Kahunas e My PT Hub cobram dentro da app; nós, por causa da secção 1.3, só ajudamos o coach a **controlar** os pagamentos.

### Âmbito
- Só o coach vê. O atleta **não** vê nada nesta versão: nem botão, nem link, nem estado.
- O coach define na ficha uma mensalidade por atleta (`monthlyFeeCents`, `billingDay` de 1–28 e moeda, por defeito EUR).
- Cada mês gera uma linha "devida". O coach marca-a como paga, com método em texto livre ou escolhido de uma lista (MB WAY, transferência, numerário, outro), data e nota.

### Dados
- `CoachClient` ganha `monthlyFeeCents?`, `billingDay?` e `currency` (por defeito `EUR`).
- `CoachPaymentRecord`: `id`, `coachId`, `athleteId`, `period` (YYYY-MM), `amountCents`, `status` (`due` | `paid` | `waived`), `method?`, `paidOn?`, `note?`, `createdAt`, `updatedAt`, com `@@unique([coachId, athleteId, period])`.
- Geração: em vez de um job, gera de forma preguiçosa quando a ficha ou a lista é lida. Cria as linhas `due` em falta desde `startedOn` (no máximo 12 meses para trás) para atletas `active` com mensalidade. Fica em atraso quando `due` e hoje > `billingDay` + 5 dias. Escreve isto como função pura com testes.

### API e app
- `GET /coach/payments?month=YYYY-MM` devolve o resumo do mês (recebido, por receber, em atraso).
- `GET /coach/clients/:athleteId/payments` e `PATCH /coach/payments/:id`.
- `needsAttention` ganha `payment_overdue`.
- App: separador "Pagamentos" na ficha (lista de meses com `Pill` de estado e um toque para marcar como pago), mais o ecrã `coaching/payments.tsx` com o resumo do mês e a lista de quem deve. Lembrete ao **coach** (não ao atleta) no dia `billingDay` + 5.
- Exportar CSV do mês ("Partilhar" → ficheiro), útil para a contabilidade.

### Testes (`apps/api/test/coach-payments.e2e-spec.ts`)
- Geração preguiçosa: sem duplicados, respeita `startedOn` e o estado `paused`.
- Atleta nunca acede (403 em todas as rotas). Outro coach também não.
- Eliminação de conta de qualquer um dos lados remove as linhas.

---

## 6. Depois das fases: perks, textos e documentação

- `apps/mobile/src/components/billing/PaidGate.tsx` → `coach.perks`: acrescenta "Weekly check-ins with trends and replies", "Meal guidance for each athlete", "Private progress photos, shared by the athlete" e "Client notes, status and payment tracking", todos com tradução pt-PT. Atualiza a descrição da subscrição em `docs/app-store/` se existir texto do plano Coach.
- `docs/API.md`: todas as rotas novas.
- `docs/STATUS.md`: secção datada com o que foi verificado e como, o que não foi, e a nota sobre o branch `coach-programs` estar substituído.
- Este ficheiro: estado por fase e decisões finais.

---

## 7. Ordem, esforço e dependências

| Fase | Depende de | Esforço | Commit |
|---|---|---|---|
| 0 Auditoria UI/UX + seed de coach | — | ~1 dia | `fase 0` |
| 1 Ficha do atleta | 0 | 2–3 dias | `fase 1` |
| 2 Check-ins | 1 | 2–3 dias | `fase 2` |
| 3 Alimentação | 1 | ~3 dias | `fase 3` |
| 4 Fotos de progresso | 1 (e 2 para ligar ao check-in) | ~3 dias | `fase 4` |
| 5 Pagamentos | 1 | 1–2 dias | `fase 5` |

As fases 3 e 5 não tocam nos mesmos ficheiros que a 2 e a 4, exceto na ficha do atleta (`[clientId].tsx`) e em `schema.prisma`. Se forem feitas em paralelo, uma sessão de cada vez escreve o schema e a ficha, e cada separador vai para um componente próprio em `components/coach/client/`.

---

## 8. Backlog (não construir agora; registar só se a Fase 0 confirmar a necessidade)

1. **Respostas a check-ins rascunhadas por IA**: o coach revê e envia sempre; nunca envio automático. Usa o campo `draftedBy`. Precisa de decisão sobre o custo e de consentimento do atleta para o processamento.
2. **Vídeo de técnica** ("gravar forma" durante o treino → coach comenta, como no Future/TrainHeroic). Pesado: armazenamento e moderação.
3. **Metas de hábitos definidas pelo coach** (passos, sono, água), usando os dados de saúde que já existem.
4. **Base de dados de alimentos e macros automáticas** (Kahunas). Só se a Fase 3 tiver uso.
5. **Códigos de turma e contagem de aulas para graduações** (`CoachJoinCode`, `ClassHistory` do branch `coach-programs`), para academias de BJJ.
6. **Cobrança dentro da app** (Ifthenpay MB WAY ou Stripe Connect), só para sessões 1:1 em tempo real (3.1.3(d)) e depois de rever as guidelines e o enquadramento fiscal. Interface `PaymentProvider` isolada, como no prompt original.
7. **Mensagens diretas coach–atleta**: não existem em `main`. Os comentários nos check-ins cobrem o essencial na v1.

---

## 9. Definição de feito (por fase)

- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test` e `pnpm test:e2e` passam (corre os e2e com a base local do docker).
- [ ] Migração aplicada do zero e sobre a base com seed; `seed-coach` corre duas vezes seguidas sem erro.
- [ ] Todas as strings novas existem em pt-PT. Verifica a app em `pt` a 375×812 nos esquemas claro e escuro.
- [ ] Estados de loading, vazio e erro presentes em cada ecrã novo.
- [ ] Export e eliminação de conta cobrem as tabelas novas (com teste).
- [ ] Percurso feito à mão em Expo web com o seed de coach, com screenshots guardados em `docs/audits/img/fase-N-*.png`.
- [ ] Ficheiros com menos de ~300 linhas; sem cores fora dos tokens.
- [ ] `docs/STATUS.md` e este plano atualizados. O que não foi testado em dispositivo físico (câmara, push, R2 real) fica escrito como **não verificado**.

---

## 10. Decisões em aberto (usa o valor por defeito e regista-o)

| # | Pergunta | Por defeito |
|---|---|---|
| D1 | As `privateNotes` do coach entram no export de dados do **atleta** (direito de acesso do RGPD, art. 15.º)? | **Sim, entram no export do atleta**, marcadas como "Notas do coach". Na app continuam invisíveis para o atleta. O texto "Só tu vês isto" passa a "Só tu vês isto na app" e, nas notas, aparece "o atleta pode pedir os seus dados". Validar com aconselhamento jurídico antes do lançamento. |
| D2 | Os check-ins são vistos por todos os coaches verificados ou escolhe-se por coach? | Todos os coaches verificados, com aviso no formulário. |
| D3 | Em Portugal, a prescrição de planos alimentares individualizados pode ser ato reservado a nutricionistas. A funcionalidade chama-se "plano alimentar" ou "orientações alimentares"? | **"Orientações alimentares"** em pt-PT e "Meal guidance" em inglês, com o aviso fixo da Fase 3. Confirmar o enquadramento legal com a Ordem dos Nutricionistas ou um jurista antes de vender o plano Coach em PT. |
| D4 | O atleta vê o estado do pagamento (Fase 5)? | **Não** nesta versão (secção 1.3). |
| D5 | Limite de atletas no plano Coach de €9,99? | Sem limite. É a nossa vantagem de preço face aos concorrentes. Reavaliar com dados de uso. |
| D6 | Nas fotos de progresso, o coach pode pedir a partilha? | Não na v1. Só o atleta toma a iniciativa. |

---

## Fontes da pesquisa (secção 1)

- [Everfit vs Trainerize vs TrueCoach (2026)](https://blog.everfit.io/everfit-vs-trainerize-vs-truecoach) — escrito por um concorrente
- [Best Coaching App for Personal Trainers 2026](https://www.quickcoach.fit/best-coaching-app-personal-trainers-2026.html)
- [Best Apps for Personal Trainers 2026: 14 Compared and Priced](https://coachway.io/articles/best-apps-for-personal-trainers/)
- [Trainerize, TrueCoach, Everfit Pricing: Real Costs (2026)](https://assistantcoach.fit/blog/real-cost-fitness-coaching-software/)
- [Best Online Coaching Platforms (2026)](https://coachway.io/articles/best-online-coaching-platforms/)
- [Hevy Coach vs TrainHeroic](https://hevycoach.com/compare/trainheroic/) — escrito por um concorrente
- [Best Online Coaching Software for Client Check-Ins (2026)](https://www.fitbudd.com/insights/best-client-check-in-accountability-apps-for-online-coaching-software-2026)
- [Top 5 Habit Coaching Apps for Online Coaches in 2026](https://hubfit.com/blog/top-5-habit-coaching-apps-for-online-coaches)
- [10 Best AI Tools for Fitness Coaches 2026](https://www.ai-tools-hq.com/blog/best-ai-tools-for-fitness-coaches-personal-trainers-2026/)
- [Trainerize: Simple, Collaborative, Photo Friendly](https://www.trainerize.com/blog/simple-collaborative-photo-friendly-trainerize/)
- [Trainerize ideas: side-by-side progress photos on desktop](https://ideas.trainerize.com/forums/167887-coach-trainer-trainerize/suggestions/37696717-ability-to-do-side-by-side-progress-photos-from-co)
- [Tyzra vs Trainerize](https://www.tyzra.com/compare/trainerize) — escrito por um concorrente
- [Future review (Garage Gym Reviews)](https://www.garagegymreviews.com/future-app-review)
- [Apple Developer Forums: person-to-person service app and IAP](https://developer.apple.com/forums/thread/723322)
- [App Review Guidelines (PDF)](https://developer.apple.com/support/downloads/terms/app-review-guidelines/App-Review-Guidelines-English-UK.pdf)
