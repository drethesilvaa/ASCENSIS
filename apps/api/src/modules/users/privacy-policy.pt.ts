/**
 * The privacy policy in European Portuguese. Keep it in step with the English
 * text in privacy-policy.controller.ts: same sections, same substance.
 * `product`, `who` and `contact` arrive already escaped.
 */
export const PRIVACY_UPDATED_PT = '16 de dezembro de 2026';

export function privacyPolicyPt(p: { product: string; who: string; contact: string }): string {
  const { product, who, contact } = p;
  return `<p class="small">Última atualização: ${PRIVACY_UPDATED_PT}</p>
<p>O ${product} transforma o teu treino real num jogo: os teus treinos constroem uma personagem, ranks e missões. Esta política explica que dados a app recolhe, porquê, com quem são partilhados e as escolhas que tens. A utilização da app rege-se também pelos nossos <a href="terms?lang=pt">termos de utilização</a>.</p>
<p>O ${product} é disponibilizado por ${who} ("nós"), o responsável pelo tratamento dos dados. Contacta-nos através de ${contact}.</p>

<h2>Em resumo</h2>
<ul>
  <li>Recolhemos o que a app precisa para funcionar: a tua conta, o teu treino e os dados de saúde que escolhes importar.</li>
  <li>Não vendemos os teus dados, não mostramos anúncios e não te seguimos noutras apps e sites.</li>
  <li>Os amigos só veem o que as tuas definições de Privacidade permitem. Os percursos GPS completos só são visíveis para ti, a menos que escolhas partilhá-los.</li>
  <li>Podes exportar os teus dados ou eliminar a tua conta a qualquer momento.</li>
</ul>

<h2>O que recolhemos</h2>
<ul>
  <li><b>Conta:</b> endereço de email, palavra-passe (guardada apenas como hash seguro), nome de apresentação e um ID de conta.</li>
  <li><b>Perfil:</b> sexo, ano de nascimento, altura, peso corporal, fuso horário, unidades, língua da app e os desportos que praticas. O sexo, o ano de nascimento, a altura e o peso são opcionais; tornam as pontuações justas entre idades e tamanhos corporais.</li>
  <li><b>Treino:</b> as atividades, treinos, séries, distâncias, durações, recordes pessoais, avaliações e notas que registas ou importas.</li>
  <li><b>Registo do ciclo</b>, só se o ativares: os dias em que registas a menstruação (fluxo), sintomas e notas curtas, e as tuas definições da funcionalidade. Está desativado por omissão.</li>
  <li><b>Dados de saúde</b>, só se o permitires no Apple Health ou no Health Connect: treinos, distância, frequência cardíaca, frequência cardíaca em repouso, variabilidade da frequência cardíaca, sono, passos, água e calorias gastas. A única coisa que lá escrevemos são os treinos que registas com a nossa app para Apple Watch ou Wear OS, com o percurso e as medições. A app do relógio lê também a tua data de nascimento no Apple Health para definir as zonas de frequência cardíaca; essa data fica no relógio.</li>
  <li><b>Localização:</b> o percurso GPS de um treino que registas em direto no telemóvel ou no relógio, ou de um que o Apple Health ou o Health Connect tenha e nos permitas ler. Enquanto registas uma sessão em direto ao ar livre, a tua localização é acompanhada mesmo com o ecrã bloqueado ou a app em segundo plano, e isso termina quando acabas a sessão. Fora disso não acompanhamos a tua localização. Quando partilhas uma sessão como autocolante, o teu telemóvel pode perguntar à Apple ou à Google em que localidade fica um ponto do percurso já aparado.</li>
  <li><b>Fotos:</b> a tua foto de perfil e as fotos que associas às atividades. A app só recebe as fotos que escolhes.</li>
  <li><b>Atividade social:</b> amigos, guildas, desafios, reações, identificações, bloqueios e denúncias que fazes.</li>
  <li><b>Importações:</b> ficheiros de histórico de treino que importas do FitNotes, Hevy ou Strong.</li>
  <li><b>Código de criador:</b> se te registares com o código de um criador, qual o código que usaste.</li>
  <li><b>Dispositivo e diagnóstico:</b> um token de notificações push do teu dispositivo e relatórios de falhas (modelo do dispositivo, sistema operativo, versão da app, o erro e o ID da tua conta) e amostras da rapidez dos ecrãs e pedidos. Os relatórios de falhas não incluem o teu nome nem o teu email.</li>
</ul>

<h2>Para que os usamos</h2>
<ul>
  <li><b>Para fazer funcionar a app</b> (execução do nosso contrato contigo): a tua conta, pontuações, níveis, missões, amigos, classificações e notificações.</li>
  <li><b>Os dados de saúde</b> são usados apenas para contar o teu treino e recuperação para o teu progresso, com base no teu consentimento explícito, que dás no Apple Health ou no Health Connect e podes retirar lá a qualquer momento.</li>
  <li><b>Os dados do registo do ciclo</b> são dados de saúde (RGPD, art. 9.º). Tratamo-los porque usas uma funcionalidade que pediste (art. 6.º, n.º 1, alínea b)) e apenas com o teu consentimento explícito (art. 9.º, n.º 2, alínea a)), dado na app quando a ativas. São usados apenas para te mostrar o teu calendário e a estimativa, proteger os teus dias de descanso e sugerir movimento leve opcional. Nunca alteram pontuações, XP, Power ou rank, e nunca são mostrados a amigos, guildas, treinadores, organizações ou à nossa equipa, nem enviados para estatísticas de utilização ou relatórios de falhas, nem partilhados. Podes retirar o consentimento a qualquer momento desativando a funcionalidade, guardando ou apagando o teu histórico.</li>
  <li><b>Para manter a app segura e a funcionar</b> (o nosso interesse legítimo): prevenir abusos e batota, rever conteúdo denunciado e corrigir falhas.</li>
  <li><b>Estatísticas de utilização</b>, só se ativares “Partilhar dados de utilização” (o teu consentimento): que ecrãs e ações usas, o ID da tua conta e o país e cidade aproximados, nunca dados de saúde, notas, fotografias, nomes ou emails. Podes desativar a qualquer momento em Definições → Privacidade.</li>
  <li><b>Para te enviar emails</b> sobre a tua conta: verificação, reposição da palavra-passe e convites. Não enviamos emails de marketing.</li>
</ul>
<p>Os dados do Apple HealthKit e do Health Connect nunca são usados para publicidade ou marketing, nunca são vendidos e nunca são partilhados com terceiros, exceto com os prestadores de serviços abaixo que fazem funcionar a app.</p>

<h2>Quem os pode ver</h2>
<ul>
  <li><b>Outros atletas:</b> o teu nome de apresentação, foto, nível e rank podem aparecer na pesquisa, nas classificações e nos desafios. Podes esconder-te da pesquisa e das classificações em Definições → Privacidade. Numa organização, os teus melhores resultados em WODs de referência só são mostrados aos outros membros, agrupados pelo sexo do teu perfil, se o ativares lá, e podes desativá-lo a qualquer momento.</li>
  <li><b>Os amigos</b> que aceitas veem o que as tuas definições de Privacidade permitem: resumos de atividade, conquistas, atividades recentes, fotos, recordes pessoais e percursos (com os primeiros e últimos 200 m cortados). Numa só escolha em Definições → Privacidade decides quanto de cada sessão os amigos veem: apenas o desporto, a data e a duração; a sessão completa, com os números, parciais por quilómetro, exercícios, fotos, resultado do jogo (com os sets) e grau de escalada; ou a sessão completa com mapas. As contas novas começam com a sessão completa; os percursos e os recordes estão desativados por predefinição. A frequência cardíaca, o esforço e as notas nunca são partilhados.</li>
  <li><b>Treinadores e organizações:</b> só aqueles que aceitas ou a que te juntas veem os dados de treino de que precisam, e podes sair a qualquer momento.</li>
</ul>

<h2>Prestadores de serviços</h2>
<p>Estas empresas tratam dados em nosso nome, apenas para fazer funcionar a app, ao abrigo de contratos que as obrigam a protegê-los:</p>
<ul>
  <li><b>Hetzner</b>: aloja os nossos servidores e a base de dados.</li>
  <li><b>Sentry</b>: relatórios de falhas.</li>
  <li><b>PostHog</b> (alojado na UE): estatísticas de utilização, só se as ativares.</li>
  <li><b>Expo</b>, <b>Apple</b> e <b>Google</b>: entregam as notificações push.</li>
  <li><b>Resend</b>: envia os emails da conta.</li>
  <li><b>Google Maps</b> (Android) e <b>Apple Maps</b> (iOS): desenham os mapas dos percursos no teu telemóvel.</li>
  <li><b>Apple</b> e <b>Google</b>: downloads da app e compras na app. Não recebemos os dados do teu cartão.</li>
  <li><b>RevenueCat</b>: regista as tuas compras do Pro, Treinador e Organizações, ligadas ao identificador da tua conta, para a app saber o que tens.</li>
</ul>
<p>Alguns destes prestadores tratam dados fora do Espaço Económico Europeu, incluindo nos Estados Unidos. Essas transferências estão protegidas pelas Cláusulas Contratuais-Tipo da Comissão Europeia ou por uma decisão de adequação.</p>
<p>Só partilhamos dados com as autoridades quando a lei o exige.</p>

<h2>Durante quanto tempo os guardamos</h2>
<ul>
  <li>Os teus dados são guardados enquanto tiveres conta. Quando eliminas a conta, são eliminados de imediato.</li>
  <li>Os registos do servidor e as cópias de segurança são removidos no prazo de 30 dias, e os relatórios de falhas no prazo de 90 dias.</li>
  <li>Os dados do registo do ciclo ficam guardados até os apagares: um dia, tudo de uma vez (Definições → Preferências de treino → Ciclo) ou com a tua conta. Os dados apagados saem das nossas cópias de segurança à medida que estas expiram, no prazo de 30 dias.</li>
  <li>Se te registaste com um código de criador, é guardado um registo anónimo de que alguém usou esse código, para que o criador possa ser pago.</li>
</ul>

<h2>As tuas escolhas e direitos</h2>
<ul>
  <li><b>Acesso e exportação:</b> Definições → Os teus dados.</li>
  <li><b>Retificação:</b> edita o teu perfil e as tuas atividades na app.</li>
  <li><b>Eliminação:</b> Definições → Eliminar conta, ou <a href="account-deletion?lang=pt">na web</a>.</li>
  <li><b>Dados de saúde:</b> desativa o acesso no Apple Health ou no Health Connect, ou em Definições → Dados de saúde.</li>
  <li><b>Registo do ciclo:</b> desativa-o, ou apaga tudo, em Definições → Preferências de treino → Ciclo. A tua exportação inclui-o.</li>
  <li><b>Visibilidade:</b> Definições → Privacidade. <b>Notificações:</b> Definições → Notificações.</li>
</ul>
<p>Nos termos do RGPD, tens também o direito de te opores ao tratamento ou de o limitar, e o direito à portabilidade dos dados. Para exerceres qualquer um destes direitos, contacta-nos através de ${contact}. Podes também apresentar reclamação à autoridade de proteção de dados do teu país (em Portugal, a Comissão Nacional de Proteção de Dados, <a href="https://www.cnpd.pt">cnpd.pt</a>).</p>

<h2>Crianças</h2>
<p>Tens de ter pelo menos 13 anos para usar o ${product}, ou mais se a lei do teu país o exigir. As contas de atletas com menos de 18 anos não aparecem na pesquisa de pessoas. Se achares que uma criança com menos de 13 anos tem conta, contacta-nos e eliminamo-la.</p>

<h2>Segurança</h2>
<p>Todos os dados são cifrados em trânsito (HTTPS). As palavras-passe são guardadas apenas como hashes seguros. Nenhum sistema é perfeitamente seguro, mas trabalhamos para proteger os teus dados e informamos-te de qualquer violação que te afete, conforme exigido por lei.</p>

<h2>Alterações</h2>
<p>Se alterarmos esta política, atualizamos a data no topo. Em caso de alterações significativas, avisamos-te na app.</p>`;
}
