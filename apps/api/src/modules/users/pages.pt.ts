/**
 * The support and account-deletion pages in European Portuguese. Keep them in
 * step with the English text in support.controller.ts and
 * account-deletion.controller.ts. Values arrive already escaped.
 */

export function supportPt(p: { product: string; support?: string | null }): string {
  const { product, support } = p;
  const contact = support
    ? `<p>Envia um email para <a href="mailto:${support}">${support}</a>. Diz-nos o email com que te registaste e o que aconteceu, com uma captura de ecrã se puderes. Normalmente respondemos em dois dias úteis.</p>`
    : `<p>Usa o contacto do programador indicado na App Store ou no Google Play. Diz-nos o email com que te registaste e o que aconteceu, com uma captura de ecrã se puderes.</p>`;
  return `<h2>Contacta-nos</h2>
${contact}

<h2>Perguntas frequentes</h2>
<h3>Esqueci-me da palavra-passe</h3>
<p>No ecrã de início de sessão, toca em <b>Esqueceste-te da palavra-passe?</b> e segue o link do email que te enviamos.</p>
<h3>Não recebi o email de verificação</h3>
<p>Procura na pasta de spam, depois abre a app e toca em <b>Enviar o email novamente</b> no aviso de verificação.</p>
<h3>Faltam os meus treinos do Apple Health ou do Health Connect</h3>
<p>Vai a <b>Definições → Dados de saúde</b> e confirma que a ligação está ativa e que o ${product} tem permissão para ler treinos. As importações correm quando abres a app e uma vez por dia. A única coisa que o ${product} escreve nos teus dados de saúde são os treinos que registas com a app do relógio.</p>
<h3>O cronómetro da sessão não aparece na barra de notificações (Android)</h3>
<p>Permite as notificações e o acesso à atividade física para o ${product} nas definições do telemóvel. A sessão continua a decorrer na app de qualquer forma.</p>
<h3>Um resultado ficou em revisão</h3>
<p>Os resultados que parecem invulgares, ou que foram registados muito depois de acontecerem, são verificados antes de contarem. Abre a atividade para veres porquê. Se achares que é um erro, contacta-nos.</p>
<h3>Reembolsos e subscrições</h3>
<p>As compras são feitas através da Apple ou da Google, que tratam dos reembolsos: na App Store em <a href="https://reportaproblem.apple.com">reportaproblem.apple.com</a>, no Google Play em Pagamentos e subscrições. Gere ou cancela as subscrições nas definições da tua conta da loja.</p>

<h2>Os teus dados</h2>
<ul>
  <li><a href="privacy?lang=pt">Política de privacidade</a></li>
  <li><a href="terms?lang=pt">Termos de utilização</a></li>
  <li><a href="account-deletion?lang=pt">Eliminar a tua conta ou parte dos teus dados</a></li>
</ul>`;
}

export function accountDeletionPt(p: { product: string; support?: string | null; error?: string; email: string }): string {
  const { product, support, error, email } = p;
  const help = support
    ? `<p class="small">Esqueceste-te da palavra-passe ou não consegues iniciar sessão? Envia um email para <a href="mailto:${support}?subject=${encodeURIComponent('Eliminar a minha conta')}">${support}</a> a partir do endereço com que te registaste, e eliminamos a tua conta no prazo de 30 dias.</p>`
    : `<p class="small">Esqueceste-te da palavra-passe? Abre a app, toca em <b>Esqueceste-te da palavra-passe?</b> no ecrã de início de sessão e depois volta aqui.</p>`;
  return `<p>Podes eliminar a tua conta ${product} e os respetivos dados a qualquer momento. A eliminação é imediata e permanente.</p>

<h2>Na app</h2>
<ol>
  <li>Abre o ${product} e inicia sessão.</li>
  <li>Vai a <b>Definições</b>.</li>
  <li>Toca em <b>Eliminar conta</b>, introduz a tua palavra-passe e confirma.</li>
</ol>

<h2>Sem a app</h2>
<p>Introduz abaixo o email e a palavra-passe da tua conta.</p>
${error ? `<p class="error" role="alert">${error}</p>` : ''}
<form method="post" action="?lang=pt">
  <label>Email<input type="email" name="email" autocomplete="email" required maxlength="254" value="${email}"></label>
  <label>Palavra-passe<input type="password" name="password" autocomplete="current-password" required maxlength="128"></label>
  <label class="check"><input type="checkbox" name="confirm" value="yes" required> Compreendo que a minha conta e os meus dados serão eliminados de forma permanente.</label>
  <button class="button danger" type="submit">Eliminar a minha conta</button>
</form>
${help}

<h2 id="some-data">Eliminar parte dos teus dados e manter a conta</h2>
<p>Na app, inicia sessão e:</p>
<ul>
  <li><b>Foto de perfil:</b> Definições → Perfil e disciplinas → remove a foto. É eliminada de imediato.</li>
  <li><b>Fotos de atividades:</b> abre a atividade e remove a foto. É eliminada de imediato.</li>
  <li><b>Dados de saúde importados</b> (treinos, percursos, frequência cardíaca, sono, água): Definições → Dados de saúde → desliga o Apple Health ou o Health Connect e escolhe remover o que foi importado. Os percursos, recordes e avaliações importados a partir daí são eliminados de imediato.</li>
  <li><b>Registos de peso corporal:</b> abre o teu histórico de peso corporal e elimina um registo. É eliminado de imediato.</li>
  <li><b>Atividades, avaliações e marcos:</b> abre um e elimina-o. Desaparece de imediato do teu perfil, do feed dos amigos e das tuas pontuações. Fica uma cópia escondida nos nossos servidores até eliminares a conta.</li>
  <li><b>Amigos, reações, modelos de treino e participação em guildas:</b> remove-os onde aparecem. São eliminados de imediato.</li>
</ul>
${support ? `<p class="small">Para pedires a eliminação de outros dados, envia um email para <a href="mailto:${support}?subject=${encodeURIComponent('Eliminar parte dos meus dados')}">${support}</a> a partir do endereço com que te registaste, a indicar o que queres remover. Respondemos no prazo de 30 dias.</p>` : ''}

<h2>O que é eliminado quando eliminas a conta</h2>
<ul>
  <li>A tua conta: email, palavra-passe, nome de apresentação, sexo, ano de nascimento, altura e peso.</li>
  <li>A tua foto de perfil e todas as fotos de atividades.</li>
  <li>As tuas atividades, treinos, percursos, recordes pessoais, avaliações e dados de saúde importados (frequência cardíaca, sono, água).</li>
  <li>A tua personagem, níveis, missões, conquistas e histórico.</li>
  <li>Os teus amigos, rivalidades, participação em guildas e organizações, reações, identificações e denúncias.</li>
  <li>As tuas definições de notificações e tokens push.</li>
</ul>
<p>Se lideras uma guilda, a liderança passa para o membro mais antigo, ou a guilda é encerrada se fores o único membro. As organizações de que és dono são encerradas.</p>

<h2>O que fica guardado depois de eliminares a conta</h2>
<ul>
  <li><b>Código de criador:</b> se te registaste com o código de um criador, guardamos um registo anónimo de que alguém se registou com esse código e quando (sem nome, email ou dados de treino), para que o criador possa ser pago.</li>
  <li><b>Relatórios de falhas:</b> relatórios técnicos de erros, sem o teu nome nem email, expiram ao fim de no máximo 90 dias.</li>
  <li><b>Registos do servidor e cópias de segurança:</b> removidos no prazo de 30 dias.</li>
  <li><b>Compras nas lojas:</b> a Apple e a Google guardam os seus próprios registos do que compraste. Eliminar a conta não cancela uma subscrição; cancela-a na loja.</li>
</ul>
<p class="small">Eliminar a conta não apaga nada do Apple Health nem do Health Connect, incluindo os treinos que a app do relógio lá guardou. Consulta a <a href="privacy?lang=pt">política de privacidade</a> para saberes mais.</p>`;
}

export const accountDeletedPt = (product: string) => `<p>A tua conta ${product} e os dados indicados na página anterior foram eliminados de vez.</p>
<p>Se compraste uma subscrição na App Store ou no Google Play, cancela-a também lá: eliminar a conta não impede a loja de te cobrar.</p>
<p>Podes remover a app do teu telemóvel.</p>`;
