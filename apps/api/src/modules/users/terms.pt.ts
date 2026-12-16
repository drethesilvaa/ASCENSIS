/**
 * The terms of use in European Portuguese. Keep them in step with the English
 * text in terms.controller.ts: same sections, same substance.
 * `product`, `who` and `contact` arrive already escaped.
 */
export const TERMS_UPDATED_PT = '16 de dezembro de 2026';

export function termsPt(p: { product: string; who: string; contact: string }): string {
  const { product, who, contact } = p;
  return `<p class="small">Última atualização: ${TERMS_UPDATED_PT}</p>
<p>Estes termos são um acordo entre ti e ${who} ("nós") para a utilização do ${product}. Ao criares uma conta ou usares a app, aceitas estes termos. Lê também a nossa <a href="privacy?lang=pt">política de privacidade</a>, que explica como tratamos os teus dados.</p>

<h2>1. A app</h2>
<p>O ${product} transforma o teu treino real num jogo: as atividades que registas ou importas constroem uma personagem com níveis, ranks, missões e conquistas, e podes treinar junto de amigos, guildas, treinadores e organizações.</p>
<p><b>As pontuações são pontuações de jogo.</b> Os níveis, ranks, pontuações de atributos e referências servem para motivação e diversão. Não são aconselhamento médico, de saúde ou de treino profissional, nem medições validadas. Fala com um médico antes de começares um novo programa de treino, e para e procura ajuda se sentires dor, tonturas ou falta de ar. Treinas por tua conta e risco.</p>

<h2>2. A tua conta</h2>
<ul>
  <li>Tens de ter pelo menos 13 anos, ou mais se a lei do teu país o exigir. Se fores menor de idade, um dos teus pais ou o teu tutor tem de aceitar estes termos.</li>
  <li>Indica um endereço de email real, mantém a tua palavra-passe privada e avisa-nos se achares que outra pessoa está a usar a tua conta. És responsável pelo que acontece na tua conta.</li>
  <li>Uma conta por pessoa. As contas não podem ser vendidas nem transferidas.</li>
</ul>

<h2>3. Preço, Ascensis Pro e reembolsos</h2>
<ul>
  <li>O ${product} é gratuito para descarregar e usar. Algumas funcionalidades e limites mais altos fazem parte do <b>Ascensis Pro</b>, comprado na app através da Apple ou da Google. A app mostra o que é Pro antes de comprares.</li>
  <li>O Pro é oferecido como subscrição mensal ou anual com renovação automática, e como compra única Vitalícia. O preço, o período de faturação e qualquer teste gratuito são indicados antes da compra, e o pagamento é cobrado na tua conta Apple ou Google quando confirmas.</li>
  <li>As subscrições renovam automaticamente no fim de cada período, a menos que desatives a renovação automática pelo menos 24 horas antes do fim. Podes geri-las ou cancelá-las nas definições da tua conta da App Store ou do Google Play. Cancelar impede a próxima renovação; manténs o Pro até ao fim do período que pagaste. Eliminar a tua conta não cancela uma subscrição.</li>
  <li>Teste gratuito: se for oferecido e não cancelares pelo menos 24 horas antes do fim, a subscrição começa e é cobrada. Cada conta pode usar um teste uma vez.</li>
  <li>O Vitalício é um pagamento único pelo Pro enquanto o ${product} for oferecido, sem renovações. Comprar o Vitalício não cancela uma subscrição em curso: cancela-a tu nas definições da loja para não voltares a ser cobrado.</li>
  <li>Quando o Pro termina, os teus dados ficam. As funcionalidades além dos limites gratuitos param até voltares a subscrever, e nada do que criaste é apagado.</li>
  <li>As compras são feitas através da Apple ou da Google e estão sujeitas aos respetivos termos. Os reembolsos são tratados por elas: na App Store em <a href="https://reportaproblem.apple.com">reportaproblem.apple.com</a>, no Google Play em Play Store → Pagamentos e subscrições → Orçamento e histórico, ou seguindo a política de reembolsos do Google Play.</li>
  <li>Se vives na UE ou no Reino Unido: o Pro é conteúdo e serviço digital fornecido imediatamente após a compra. Ao confirmares a compra, aceitas o fornecimento imediato e reconheces que perdes o direito de livre resolução de 14 dias assim que começa. Os teus direitos legais caso tenha defeitos não são afetados.</li>
</ul>

<h2>4. Planos Treinador e Organizações</h2>
<p>As ferramentas para treinadores e organizações exigem uma subscrição mensal ou anual, comprada na app através da Apple ou da Google, nas mesmas condições do Pro acima. Um plano Treinador ativo inclui também o Pro. O plano de uma organização inclui o Pro para o seu dono e cobre os coorganizadores e membros nas ferramentas da organização enquanto a subscrição do dono estiver ativa; não lhes dá o Pro.</p>

<h2>5. Jogo limpo</h2>
<p>O ${product} só funciona se os resultados forem reais. Comprometes-te a não:</p>
<ul>
  <li>registar atividades que não fizeste, inflacionar resultados ou usar ferramentas para falsificar dados de treino;</li>
  <li>assediar, ameaçar, fazer-te passar por outra pessoa ou discriminar alguém;</li>
  <li>publicar conteúdo ilegal, sexual, violento, de ódio ou que viole os direitos de outra pessoa, nem fotos de pessoas sem a sua autorização;</li>
  <li>usar a app para fazer publicidade ou spam, nem usar indevidamente os códigos de criador;</li>
  <li>aceder ao serviço por meios automáticos, interferir com ele ou tentar contornar a sua segurança ou limites.</li>
</ul>
<p>Os resultados podem ficar em revisão e podemos pedir provas. Podemos remover conteúdo, repor resultados ou suspender ou encerrar contas que violem estas regras, e dizemos-te porquê, a menos que a lei ou a segurança o impeçam. Podes denunciar ou bloquear qualquer atleta a partir do seu perfil, e denunciar qualquer publicação ou foto a partir do seu menu ⋯. Analisamos as denúncias em 24 horas e removemos o conteúdo que viole estas regras.</p>

<h2>6. O teu conteúdo</h2>
<p>És dono do que publicas: fotos, notas, legendas e atividades. Dás-nos uma licença mundial, não exclusiva e gratuita para alojar, guardar, mostrar e tratar esse conteúdo apenas para fazer funcionar e melhorar a app e para o mostrar às pessoas que as tuas definições de privacidade permitem. A licença termina quando eliminas o conteúdo ou a tua conta, exceto quanto a cópias que outros já partilharam ou que temos de guardar por lei. Garante que tens o direito de publicar o que partilhas.</p>

<h2>7. Treinadores, organizações e criadores</h2>
<ul>
  <li>Os treinadores e as organizações só veem os teus dados quando os aceitas ou te juntas a elas, e só da forma descrita na app. São independentes de nós e responsáveis pelos seus próprios conselhos.</li>
  <li>Os códigos de criador são geridos por criadores independentes. Usar um código dá-te um emblema no perfil; não altera o preço que pagas.</li>
</ul>

<h2>8. Dados de saúde e outros serviços</h2>
<p>Se ligares o Apple Health ou o Health Connect, a app lê os dados que permitires, tal como descrito na política de privacidade. Esses serviços, as lojas de apps e os mapas são fornecidos pela Apple e pela Google ao abrigo dos respetivos termos.</p>

<h2>9. A nossa app e alterações</h2>
<p>A app, o seu design de jogo, arte, textos e software pertencem-nos a nós ou aos nossos licenciantes. Damos-te uma licença pessoal e intransmissível para a usares no teu próprio treino, sem fins comerciais, enquanto estes termos se aplicarem. Continuamos a melhorar o ${product} e podemos alterar ou remover funcionalidades, mas não retiramos o essencial daquilo que pagaste sem uma boa razão. Procuramos manter o serviço a funcionar, mas pode por vezes estar indisponível.</p>

<h2>10. Fim destes termos</h2>
<p>Podes parar a qualquer momento eliminando a tua conta nas Definições ou na <a href="account-deletion?lang=pt">página de eliminação de conta</a>. Podemos suspender ou encerrar uma conta em caso de violação grave ou repetida destes termos, ou se a lei o exigir.</p>

<h2>11. Responsabilidade</h2>
<p>Nada nestes termos limita a responsabilidade que não pode ser limitada por lei, incluindo por morte ou danos pessoais causados por negligência, por fraude, nem os teus direitos enquanto consumidor. Fora isso, não somos responsáveis por perdas que não eram previsíveis, por lesões resultantes do treino que escolhes fazer, nem por perdas causadas pela tua violação destes termos, e a nossa responsabilidade total perante ti fica limitada ao montante que nos pagaste através da app nos 12 meses anteriores à reclamação.</p>

<h2>12. Alterações a estes termos</h2>
<p>Se alterarmos estes termos, atualizamos a data no topo e, no caso de alterações importantes, avisamos-te na app antes de se aplicarem. Se não concordares, podes eliminar a tua conta.</p>

<h2>13. Lei aplicável e litígios</h2>
<p>Estes termos regem-se pela lei do país onde ${who} está estabelecido. Enquanto consumidor, manténs também a proteção das leis imperativas do país onde vives e podes intentar uma ação nos respetivos tribunais. Se tiveres um problema, contacta-nos primeiro através de ${contact}; a maioria das questões resolve-se depressa. Em Portugal, podes também recorrer a uma entidade de resolução alternativa de litígios de consumo (lista em <a href="https://www.consumidor.gov.pt">consumidor.gov.pt</a>) e ao Livro de Reclamações Eletrónico.</p>

<p class="small">Para dispositivos Apple: estes termos são entre ti e nós, não com a Apple. A Apple não é responsável pela app nem pelo seu conteúdo, não tem qualquer obrigação de lhe prestar suporte e é um terceiro beneficiário destes termos, com o direito de os fazer valer contra ti.</p>`;
}
