// Documentos legais do Horizonte News — FONTE ÚNICA de Termos de Uso e Política de Privacidade.
//
// Este arquivo é a única cópia do texto. O site renderiza /termos e /privacidade a partir
// dele (legal.js) e o aplicativo abre exatamente essas URLs no navegador interno
// (lib/config/app_links_config.dart). Para atualizar um documento, edite SÓ este arquivo e
// atualize `updated` / `updatedISO`; site e app passam a exibir a nova versão após o deploy.
//
// Cada seção: { id, title, html }. A numeração (1., 2., …) é gerada pela ordem das seções;
// o índice (sumário) é gerado a partir de `title`. `lg-note` = parágrafo de destaque.

export const LEGAL_DOCS = {
  termos: {
    slug: 'termos',
    title: 'Termos de Uso',
    kicker: 'Horizonte News — Portal de Notícias',
    description: 'Termos de Uso do Horizonte News: regras de uso do aplicativo e do portal, cadastro, comentários, assinaturas Premium, exclusão de conta e foro.',
    updated: '14 de setembro de 2026',
    updatedISO: '2026-09-14',
    intro: 'Estes Termos de Uso regulam o acesso e a utilização do aplicativo e portal de notícias Horizonte News. Leia com atenção: ao criar uma conta ou usar qualquer recurso, você concorda com as regras abaixo.',
    highlights: [
      { id: 'elegibilidade', label: 'Idade mínima', text: '16 anos ou mais' },
      { id: 'assinaturas', label: 'Assinaturas', text: 'Cobradas pelo Google Play Billing' },
      { id: 'exclusao-conta', label: 'Excluir conta', text: 'Configurações → Excluir minha conta' },
      { id: 'legislacao', label: 'Foro', text: 'Comarca de Horizonte, Ceará' },
    ],
    sections: [
      { id: 'introducao', title: 'Introdução e aceitação dos Termos', html: `
<p>Estes Termos de Uso regulam o acesso e a utilização do aplicativo e portal de notícias <strong>Horizonte News</strong>, disponível para dispositivos Android.</p>
<p>Ao criar uma conta, acessar o aplicativo ou utilizar qualquer de seus recursos, o usuário declara ter lido, compreendido e concordado integralmente com estes Termos. Caso não concorde com qualquer disposição, o usuário não deve utilizar o aplicativo.</p>
<div class="lg-note">A utilização continuada do aplicativo após qualquer alteração nos Termos de Uso implica a aceitação das novas condições.</div>` },
      { id: 'sobre', title: 'Sobre o Horizonte News', html: `
<p>O <strong>Horizonte News</strong> é um portal de notícias independente com foco em jornalismo local, cobrindo a cidade de <strong>Horizonte, Ceará</strong>, e cidades vizinhas da região metropolitana de Fortaleza.</p>
<p>O aplicativo oferece, entre outros recursos:</p>
<ul>
<li>Publicação e leitura de notícias e reportagens locais;</li>
<li>Sistema de cadastro e perfil de usuário;</li>
<li>Comentários públicos em notícias;</li>
<li>Sistema de níveis e XP para engajamento;</li>
<li>Notificações push sobre novas publicações;</li>
<li>Seções de notícias mais lidas, favoritos e vídeos;</li>
<li>Planos de assinatura Premium com benefícios adicionais.</li>
</ul>
<p>O portal está disponível em: <a href="https://horizontenews.app.br" target="_blank" rel="noopener">horizontenews.app.br</a></p>
<p>Responsável: <strong>Diego Magno Menezes da Silva</strong> — Horizonte, Ceará, Brasil.</p>` },
      { id: 'elegibilidade', title: 'Elegibilidade e idade mínima', html: `
<div class="lg-note">O uso do Horizonte News é permitido a pessoas com <strong>16 (dezesseis) anos ou mais</strong>.</div>
<p>Menores de 16 anos não estão autorizados a criar conta, publicar comentários, contratar assinaturas Premium ou utilizar os recursos interativos do aplicativo.</p>
<p>Ao realizar o cadastro, o usuário declara ter idade igual ou superior a 16 anos. Contas criadas por menores de 16 anos poderão ser suspensas ou excluídas, sem aviso prévio, caso a irregularidade seja identificada.</p>
<p>O conteúdo jornalístico exibido no aplicativo pode incluir notícias sobre violência, acidentes, crimes e outros assuntos de interesse público, compatíveis com o caráter informativo do portal.</p>` },
      { id: 'cadastro', title: 'Cadastro e conta de usuário', html: `
<p>Para acessar os recursos interativos do aplicativo, o usuário deve criar uma conta informando:</p>
<ul>
<li>Endereço de e-mail válido;</li>
<li>Senha de acesso;</li>
<li>Apelido de perfil (nome de exibição);</li>
<li>Data de nascimento, para confirmação da idade mínima exigida.</li>
</ul>
<p>O usuário é responsável por:</p>
<ul>
<li>Manter a confidencialidade de suas credenciais de acesso;</li>
<li>Não compartilhar sua conta com terceiros;</li>
<li>Notificar imediatamente o responsável pelo aplicativo em caso de uso não autorizado de sua conta;</li>
<li>Fornecer informações verídicas no cadastro.</li>
</ul>
<p>O Horizonte News reserva-se o direito de suspender ou excluir contas que violem estes Termos, sem necessidade de aviso prévio nos casos mais graves.</p>` },
      { id: 'acesso', title: 'Acesso e uso do aplicativo', html: `
<p>O usuário compromete-se a utilizar o Horizonte News de forma lícita, ética e em conformidade com estes Termos e com a legislação brasileira aplicável.</p>
<p>É vedado ao usuário:</p>
<ul>
<li>Tentar acessar sistemas, servidores ou dados além do que lhe é disponibilizado pelo aplicativo;</li>
<li>Utilizar bots, scripts ou mecanismos automatizados para acessar, coletar ou interagir com o aplicativo;</li>
<li>Praticar qualquer ato que possa sobrecarregar, prejudicar ou comprometer o funcionamento do serviço;</li>
<li>Reproduzir, copiar ou redistribuir o conteúdo do portal sem autorização expressa;</li>
<li>Criar múltiplas contas com a finalidade de burlar regras, penalidades ou benefícios promocionais aplicados.</li>
</ul>` },
      { id: 'comentarios', title: 'Comentários e conduta do usuário', html: `
<p>O aplicativo permite que usuários cadastrados publiquem <strong>comentários de texto</strong> nas notícias. O envio de imagens, vídeos ou arquivos não é permitido.</p>
<p>Os comentários são públicos e ficam visíveis para todos os usuários do aplicativo, acompanhados do apelido de perfil de quem os publicou.</p>
<p>Ao comentar, o usuário concorda que:</p>
<ul>
<li>É o único responsável pelo conteúdo que publica;</li>
<li>Não deve incluir dados pessoais próprios ou de terceiros nos comentários;</li>
<li>O comentário poderá ser removido caso viole estes Termos ou a legislação vigente;</li>
<li>O Horizonte News não se responsabiliza pelo conteúdo publicado pelos usuários.</li>
</ul>` },
      { id: 'conteudo-proibido', title: 'Conteúdo proibido', html: `
<p>É estritamente proibido publicar comentários ou qualquer conteúdo que:</p>
<ul>
<li>Seja ofensivo, discriminatório, racista, homofóbico, misógino ou que incite ódio contra qualquer grupo;</li>
<li>Contenha ameaças, assédio, perseguição ou intimidação contra qualquer pessoa;</li>
<li>Seja falso, enganoso ou caracterize desinformação deliberada;</li>
<li>Viole a privacidade, honra ou imagem de terceiros;</li>
<li>Contenha linguagem obscena ou pornográfica;</li>
<li>Divulgue dados pessoais de terceiros sem autorização (como nome completo, endereço, telefone ou documentos);</li>
<li>Faça propaganda político-partidária de forma abusiva;</li>
<li>Viole direitos autorais ou propriedade intelectual de terceiros;</li>
<li>Incentive ou instrua a prática de atos ilegais;</li>
<li>Tenha caráter de spam ou publicidade não autorizada.</li>
</ul>` },
      { id: 'moderacao', title: 'Moderação e penalidades', html: `
<p>O Horizonte News realiza moderação dos comentários publicados no aplicativo. O responsável pelo aplicativo reserva-se o direito de, a seu critério:</p>
<ul>
<li>Remover comentários que violem estes Termos ou a legislação vigente;</li>
<li>Suspender temporariamente o acesso de usuários que desrespeitem as regras;</li>
<li>Banir permanentemente usuários que reincidam em violações graves;</li>
<li>Reportar às autoridades competentes conteúdos que configurem crime.</li>
</ul>
<p>Usuários que identificarem comentários em desacordo com estes Termos podem reportá-los pelo canal de contato indicado neste documento.</p>` },
      { id: 'propriedade', title: 'Propriedade intelectual', html: `
<p>Todo o conteúdo editorial produzido e publicado pelo Horizonte News — incluindo textos, reportagens, fotografias, logotipos, layout e código do aplicativo — é de propriedade do responsável pelo portal ou de seus fornecedores, estando protegido pela legislação brasileira de direitos autorais (Lei nº 9.610/1998).</p>
<p>É proibida a reprodução, total ou parcial, do conteúdo do portal sem autorização prévia e expressa, exceto nas hipóteses legalmente permitidas, como citação para fins jornalísticos ou acadêmicos, com indicação da fonte.</p>
<p>Ao publicar um comentário, o usuário concede ao Horizonte News uma licença não exclusiva para exibir, armazenar e moderar esse conteúdo no aplicativo.</p>` },
      { id: 'anuncios', title: 'Anúncios e publicidade', html: `
<p>O Horizonte News exibe anúncios no aplicativo, veiculados através do <strong>Google AdMob</strong>, plataforma de publicidade do Google, que pode utilizar dados de uso e identificadores de publicidade do dispositivo para exibir anúncios relevantes, conforme a política de privacidade do Google.</p>
<p>O Horizonte News não se responsabiliza pelo conteúdo dos anúncios exibidos por terceiros, nem pelas práticas de privacidade dos anunciantes. Recomenda-se que o usuário consulte as políticas de privacidade de cada anunciante antes de interagir com os anúncios.</p>
<p>A exibição de anúncios é uma das formas de manutenção do portal e do aplicativo. Usuários com assinatura Premium têm a exibição de anúncios removida ou reduzida, conforme os benefícios do plano contratado.</p>` },
      { id: 'assinaturas', title: 'Assinaturas Premium', html: `
<p>O Horizonte News oferece planos de assinatura opcionais e pagos ("Premium Pro" e "Premium Ultra"), que concedem benefícios adicionais dentro do aplicativo, incluindo, conforme o plano contratado: remoção de anúncios, ganho adicional de XP, distintivos exclusivos e demais vantagens descritas na tela de assinatura do aplicativo no momento da contratação.</p>
<p>As assinaturas Premium são processadas exclusivamente através do <strong>Google Play Billing</strong>, sistema de pagamentos da Google Play Store, e estão sujeitas às condições de compra, cobrança recorrente, cancelamento e reembolso definidas pelas políticas do Google Play.</p>
<p>O usuário pode gerenciar, pausar ou cancelar sua assinatura a qualquer momento diretamente pela Google Play Store, em sua conta Google. O cancelamento evita cobranças futuras, mas os benefícios do plano permanecem ativos até o fim do período já pago.</p>
<p>O Horizonte News não processa nem armazena diretamente dados de cartão de crédito ou outras formas de pagamento do usuário.</p>
<p>O Horizonte News reserva-se o direito de alterar os benefícios, preços ou condições dos planos Premium mediante aviso prévio, sem prejuízo do período já pago pelo usuário.</p>` },
      { id: 'disponibilidade', title: 'Disponibilidade do serviço', html: `
<p>O Horizonte News empenha esforços razoáveis para manter o aplicativo disponível de forma contínua. No entanto, o serviço pode ser interrompido temporariamente em razão de:</p>
<ul>
<li>Manutenções programadas ou emergenciais;</li>
<li>Falhas em serviços de terceiros utilizados pelo aplicativo (como o Firebase ou o Google Play Billing);</li>
<li>Problemas de conectividade ou infraestrutura fora do controle do responsável;</li>
<li>Casos fortuitos ou de força maior.</li>
</ul>
<p>O Horizonte News não garante disponibilidade ininterrupta do serviço e não se responsabiliza por eventuais perdas decorrentes de interrupções.</p>` },
      { id: 'responsabilidade', title: 'Limitação de responsabilidade', html: `
<p>O Horizonte News não se responsabiliza por:</p>
<ul>
<li>Conteúdo publicado por usuários nos comentários;</li>
<li>Danos decorrentes do uso ou impossibilidade de uso do aplicativo;</li>
<li>Conteúdo de sites externos acessados por meio de links presentes no aplicativo;</li>
<li>Ações de terceiros que violem dados do usuário por meios alheios ao controle do responsável;</li>
<li>Inexatidões em informações publicadas de boa-fé, provenientes de fontes externas;</li>
<li>Falhas de processamento de pagamento causadas pelo Google Play Billing.</li>
</ul>
<p>O aplicativo é oferecido "no estado em que se encontra", sem garantias expressas ou implícitas de qualquer natureza além das previstas em lei.</p>` },
      { id: 'privacidade', title: 'Privacidade e dados pessoais', html: `
<p>O tratamento de dados pessoais dos usuários é regulado pela <a href="/privacidade" data-link><strong>Política de Privacidade</strong></a> do Horizonte News, que integra estes Termos de Uso por referência.</p>
<p>O Horizonte News trata os dados dos usuários em conformidade com a <strong>Lei Geral de Proteção de Dados (LGPD — Lei nº 13.709/2018)</strong>.</p>
<p>O aplicativo <strong>não coleta localização</strong> do usuário e <strong>não permite o envio de fotos ou vídeos</strong> por parte dos usuários.</p>` },
      { id: 'exclusao-conta', title: 'Exclusão de conta', html: `
<p>O usuário pode excluir sua conta a qualquer momento, diretamente pelo aplicativo, em <strong>Configurações → Excluir minha conta</strong>.</p>
<p>A exclusão da conta implica a remoção permanente de:</p>
<ul>
<li>Dados de cadastro e perfil;</li>
<li>Nível e pontos de XP acumulados;</li>
<li>Notícias salvas nos favoritos;</li>
<li>Histórico de visualizações e presença;</li>
<li>Comentários publicados.</li>
</ul>
<div class="lg-note">Essa ação é <strong>irreversível</strong>. Após a exclusão, não é possível recuperar os dados da conta.</div>
<div class="lg-note">A exclusão da conta <strong>não cancela automaticamente</strong> uma assinatura Premium ativa. O cancelamento deve ser feito separadamente pelo usuário, diretamente na Google Play Store, para evitar cobranças futuras.</div>
<p>A exclusão também pode ser solicitada pelo canal de contato indicado nestes Termos, mediante confirmação de identidade por e-mail.</p>` },
      { id: 'alteracoes', title: 'Alterações nos Termos de Uso', html: `
<p>Estes Termos de Uso podem ser atualizados periodicamente para refletir mudanças no aplicativo, em serviços de terceiros ou na legislação aplicável.</p>
<p>A data da última atualização está indicada no topo deste documento. Recomenda-se que o usuário revise os Termos periodicamente.</p>
<p>O uso continuado do aplicativo após qualquer alteração implica a aceitação das novas condições. Caso o usuário não concorde com as alterações, deve encerrar sua conta e deixar de utilizar o aplicativo.</p>` },
      { id: 'legislacao', title: 'Legislação aplicável e foro', html: `
<p>Estes Termos de Uso são regidos pelas leis da <strong>República Federativa do Brasil</strong>.</p>
<p>Para a resolução de eventuais conflitos decorrentes destes Termos, fica eleito o foro da comarca de <strong>Horizonte, Ceará</strong>, com exclusão de qualquer outro, por mais privilegiado que seja.</p>` },
      { id: 'contato', title: 'Contato', html: `
<p>Em caso de dúvidas sobre estes Termos de Uso, para reportar violações, solicitar exclusão de conta ou exercer direitos previstos na LGPD, o usuário pode entrar em contato por meio do seguinte canal:</p>
<ul>
<li><strong>Responsável:</strong> Diego Magno Menezes da Silva</li>
<li><strong>E-mail:</strong> <a href="mailto:diego.magno321@gmail.com">diego.magno321@gmail.com</a></li>
<li><strong>Portal:</strong> <a href="https://horizontenews.app.br" target="_blank" rel="noopener">horizontenews.app.br</a></li>
<li><strong>Localização:</strong> Horizonte, Ceará, Brasil</li>
</ul>` },
    ],
  },

  privacidade: {
    slug: 'privacidade',
    title: 'Política de Privacidade',
    kicker: 'Horizonte News',
    description: 'Política de Privacidade do Horizonte News: quais dados são tratados, finalidades, base legal (LGPD), compartilhamento, direitos do titular e exclusão de conta.',
    updated: '12 de dezembro de 2026',
    updatedISO: '2026-12-12',
    intro: 'Esta Política de Privacidade explica quais dados pessoais o aplicativo Horizonte News trata, para quê, com quem podem ser compartilhados e como você pode exercer seus direitos previstos na LGPD.',
    highlights: [
      { id: 'compartilhamento', label: 'Venda de dados', text: 'Não vendemos dados pessoais' },
      { id: 'visao-geral', label: 'Localização', text: 'O app não coleta localização' },
      { id: 'exclusao', label: 'Excluir conta', text: 'Direto em Configurações' },
      { id: 'criancas', label: 'Idade mínima', text: '16 anos ou mais' },
    ],
    sections: [
      { id: 'identificacao', title: 'Identificação do aplicativo e do responsável', html: `
<p>Esta Política de Privacidade se aplica ao aplicativo <strong>Horizonte News</strong>, voltado à divulgação de notícias e conteúdos informativos, com foco na região de Horizonte, Ceará, e outras localidades.</p>
<p>Responsável pelo tratamento dos dados (Controlador):</p>
<ul>
<li>Nome: Diego Magno Menezes da Silva</li>
<li>CPF: 065.670.003-33</li>
<li>E-mail de contato: <a href="mailto:diego.magno321@gmail.com">diego.magno321@gmail.com</a></li>
</ul>` },
      { id: 'visao-geral', title: 'Visão geral dos dados tratados', html: `
<p>Para facilitar o entendimento do usuário e manter coerência com a seção "Segurança dos dados" do Google Play Console, esta Política diferencia os tipos de dados da seguinte forma:</p>
<ul>
<li><strong>Dados coletados diretamente pelo aplicativo:</strong> informações fornecidas pelo próprio usuário no cadastro e uso da conta (e-mail, senha, apelido de perfil e comentários publicados).</li>
<li><strong>Dados que podem ser processados por serviços de terceiros:</strong> informações tratadas pelo Firebase (Google), utilizado para autenticação, armazenamento de dados, notificações push, estatísticas de uso e diagnóstico técnico, e pelo Google AdMob, utilizado para exibição de anúncios (ver seção 14).</li>
<li><strong>Dados necessários ao funcionamento do aplicativo:</strong> e-mail e senha, essenciais para criação e acesso à conta.</li>
<li><strong>Dados opcionais:</strong> apelido de perfil, notícias salvas e comentários publicados, que dependem de ação voluntária do usuário.</li>
<li><strong>Dados não coletados:</strong> o Horizonte News não coleta dados sensíveis (como origem racial, convicção religiosa, opinião política, dados de saúde ou biométricos), não coleta localização e não solicita foto de perfil.</li>
</ul>` },
      { id: 'dados-diretos', title: 'Dados fornecidos diretamente pelo usuário', html: `
<p>Para utilizar o aplicativo, o usuário realiza um cadastro fornecendo:</p>
<ul>
<li>E-mail (de qualquer provedor válido, como Gmail, Hotmail, entre outros);</li>
<li>Senha de acesso (armazenada de forma criptografada pelo Firebase Authentication);</li>
<li>Data de nascimento, utilizada exclusivamente para verificar que o usuário possui 16 anos ou mais;</li>
<li>Apelido de perfil e nível/progresso dentro do app;</li>
<li>Comentários publicados em notícias, quando o usuário optar por comentar (ver seção 18).</li>
</ul>
<p>O e-mail cadastrado é utilizado exclusivamente para login, recuperação de conta e exclusão de conta, quando solicitado pelo próprio usuário.</p>` },
      { id: 'dados-automaticos', title: 'Dados coletados automaticamente', html: `
<p>Ao utilizar o aplicativo, alguns dados podem ser coletados de forma automática, tais como:</p>
<ul>
<li>Identificador de instalação e token de notificações push, necessários para o funcionamento do Firebase Cloud Messaging;</li>
<li>Dados estatísticos de uso do aplicativo (telas acessadas, interações com notícias), coletados pelo Firebase Analytics, para viabilizar recursos como "Mais Lidas" e "Ranking";</li>
<li>Registros técnicos de erros e falhas, coletados pelo Firebase Crashlytics, para fins de estabilidade do aplicativo;</li>
<li>Identificadores de publicidade e dados de interação com anúncios, coletados pelo Google AdMob (ver seção 14).</li>
</ul>
<p>Nenhum dado além do necessário para o funcionamento, a monetização e a melhoria do aplicativo é coletado de forma automática.</p>` },
      { id: 'dados-dispositivo', title: 'Informações relacionadas ao dispositivo', html: `
<p>Podem ser tratadas informações técnicas do dispositivo, como:</p>
<ul>
<li>Modelo do aparelho e versão do sistema operacional, para fins de compatibilidade e suporte;</li>
<li>Idioma e configurações regionais, para exibição adequada do conteúdo;</li>
<li>Identificador de notificações push (token), necessário para o envio de notificações sobre novas notícias;</li>
<li>Identificador de publicidade do dispositivo, utilizado pelo Google AdMob para exibição de anúncios.</li>
</ul>
<p>Essas informações são utilizadas exclusivamente para garantir o funcionamento técnico do aplicativo e a exibição de anúncios.</p>` },
      { id: 'uso-diagnostico', title: 'Informações de uso e diagnóstico', html: `
<p>O aplicativo utiliza o <strong>Firebase Crashlytics</strong> para coletar relatórios técnicos de erros e falhas, com a finalidade exclusiva de identificar e corrigir problemas de funcionamento. Esses relatórios contêm informações técnicas do dispositivo e do estado do aplicativo no momento da falha, e não incluem o conteúdo de comentários ou senhas.</p>` },
      { id: 'finalidade', title: 'Finalidade da coleta de dados', html: `
<p>Os dados tratados pelo Horizonte News têm como finalidades:</p>
<ul>
<li>Permitir o funcionamento do aplicativo e a exibição de notícias e conteúdos;</li>
<li>Viabilizar o cadastro, login, recuperação e exclusão da conta do usuário;</li>
<li>Permitir o envio de notificações push sobre novas notícias e atualizações;</li>
<li>Viabilizar recursos como perfil, níveis, ranking, notícias salvas e comentários;</li>
<li>Viabilizar a contratação, cobrança e gestão de assinaturas Premium (ver seção 19);</li>
<li>Exibir anúncios publicitários por meio do Google AdMob, essenciais à manutenção gratuita do aplicativo (ver seção 14);</li>
<li>Gerar estatísticas agregadas de uso, para identificar conteúdos mais acessados e melhorar a experiência do usuário;</li>
<li>Identificar e corrigir falhas técnicas do aplicativo;</li>
<li>Garantir a segurança, estabilidade e melhoria contínua do aplicativo;</li>
<li>Cumprir obrigações legais ou regulatórias aplicáveis, quando exigido.</li>
</ul>` },
      { id: 'base-legal', title: 'Base legal para o tratamento de dados (LGPD)', html: `
<p>Nos termos da Lei Geral de Proteção de Dados (Lei nº 13.709/2018), o tratamento de dados pessoais pelo Horizonte News se fundamenta, conforme o caso, nas seguintes bases legais:</p>
<ul>
<li><strong>Execução de contrato ou de procedimentos preliminares</strong>, para a criação e gestão da conta do usuário e para a contratação de assinaturas Premium;</li>
<li><strong>Consentimento do usuário</strong>, especialmente para o envio de notificações push e para a publicação de comentários;</li>
<li><strong>Legítimo interesse</strong>, para garantir a segurança, o bom funcionamento, o diagnóstico técnico, a exibição de publicidade e a melhoria do aplicativo;</li>
<li><strong>Cumprimento de obrigação legal ou regulatória</strong>, quando aplicável.</li>
</ul>` },
      { id: 'armazenamento', title: 'Como os dados são armazenados', html: `
<p>Os dados coletados são armazenados no <strong>Firebase Realtime Database</strong> e no <strong>Firebase Firestore</strong>, serviços de banco de dados em nuvem de propriedade do Google, contratados para essa finalidade.</p>
<p>Adotam-se medidas técnicas e administrativas razoáveis para proteger os dados armazenados contra acessos não autorizados, perda, alteração ou divulgação indevida.</p>` },
      { id: 'retencao', title: 'Prazo de retenção dos dados', html: `
<p>Os dados pessoais são mantidos apenas pelo período necessário para cumprir as finalidades descritas nesta Política.</p>
<p>Dados de conta são mantidos enquanto o usuário mantiver seu cadastro ativo no aplicativo. Após a exclusão da conta, os dados são eliminados ou anonimizados, exceto quando a manutenção for exigida por lei.</p>` },
      { id: 'compartilhamento', title: 'Compartilhamento de dados com terceiros', html: `
<div class="lg-note">O Horizonte News <strong>não vende</strong> dados pessoais dos usuários a terceiros.</div>
<p>O compartilhamento de dados ocorre nas seguintes hipóteses:</p>
<ul>
<li>Com o Firebase (Google), como operador de dados, para viabilizar login, armazenamento, notificações push, estatísticas de uso e diagnóstico técnico;</li>
<li>Com o Google AdMob, para exibição de anúncios publicitários dentro do aplicativo;</li>
<li>Com o Google Play (Google Play Billing), para processamento de assinaturas Premium;</li>
<li>Comentários publicados pelo usuário são visíveis publicamente para outros usuários do aplicativo, junto ao apelido de perfil;</li>
<li>Por obrigação legal, ordem judicial ou solicitação de autoridade competente;</li>
<li>Para proteção dos direitos, segurança ou propriedade do responsável pelo aplicativo, de seus usuários ou de terceiros.</li>
</ul>` },
      { id: 'terceiros', title: 'Serviços e provedores de terceiros', html: `
<p>O aplicativo utiliza o <strong>Firebase</strong> (Google LLC) como provedor de infraestrutura, responsável por autenticação, armazenamento de dados, notificações push, estatísticas de uso e diagnóstico técnico. O aplicativo também utiliza o <strong>Google AdMob</strong>, para exibição de anúncios, e o <strong>Google Play Billing</strong>, para processamento de assinaturas. O tratamento realizado por esses serviços está sujeito à política de privacidade do Google, disponível em <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">policies.google.com/privacy</a>.</p>` },
      { id: 'firebase', title: 'Firebase', html: `
<p>O Horizonte News utiliza os seguintes módulos do Firebase:</p>
<ul>
<li><strong>Firebase Authentication</strong>, para gerenciar o login por e-mail e senha;</li>
<li><strong>Firebase Realtime Database / Firestore</strong>, para armazenar dados de conta, perfil, comentários e conteúdos do aplicativo;</li>
<li><strong>Firebase Cloud Messaging</strong>, para envio de notificações push;</li>
<li><strong>Firebase Analytics</strong>, para coleta de estatísticas agregadas de uso do aplicativo;</li>
<li><strong>Firebase Crashlytics</strong>, para relatórios técnicos de erros e falhas.</li>
</ul>
<p>Esses serviços tratam dados em conformidade com a política de privacidade do Google.</p>` },
      { id: 'publicidade', title: 'Publicidade e anúncios', html: `
<p>O Horizonte News exibe anúncios publicitários por meio do <strong>Google AdMob</strong>, plataforma de publicidade do Google.</p>
<p>Para exibir anúncios relevantes, o AdMob pode coletar e utilizar identificadores de publicidade do dispositivo e dados de uso do aplicativo, conforme a política de privacidade do Google, disponível em <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">policies.google.com/privacy</a>.</p>
<p>Usuários com assinatura <strong>Premium</strong> (planos Pro ou Ultra) têm a exibição de anúncios removida ou reduzida, conforme os benefícios de cada plano, descritos na tela de assinatura do aplicativo.</p>
<p>A exibição de anúncios é uma das formas de manutenção gratuita do aplicativo, junto às assinaturas Premium.</p>` },
      { id: 'analytics', title: 'Analytics e estatísticas', html: `
<p>O aplicativo utiliza o <strong>Firebase Analytics</strong> para coletar dados estatísticos de uso, de forma agregada, com a finalidade de melhorar a experiência do usuário e identificar os conteúdos mais acessados, alimentando recursos como "Mais Lidas" e "Ranking".</p>` },
      { id: 'visitantes-site', title: 'Contagem de visitantes do site', html: `
<p>Quando você acessa o portal <strong>horizontenews.app.br</strong>, sem criar conta e sem fazer login, o navegador gera um <strong>identificador anônimo de visitante</strong>: um código aleatório guardado apenas no seu navegador, usado exclusivamente para contar, de forma agregada, quantos visitantes o site recebe e quantas visitas acontecem.</p>
<p>Para cada identificador anônimo, guardamos apenas a data da primeira e da última visita. Não gravamos e-mail, nome, endereço IP, conta de usuário ou qualquer dado que identifique você, e o identificador não permite acompanhar você em outros sites ou dispositivos.</p>
<p>A contagem é aproximada: cada navegador conta como um visitante, e se você limpar os dados do navegador, aquele navegador passa a contar como um novo visitante. Os totais são exibidos apenas ao administrador do portal; nenhuma informação individual sobre visitantes é exibida ou compartilhada.</p>` },
      { id: 'notificacoes', title: 'Notificações push', html: `
<p>O aplicativo envia notificações push por meio do Firebase Cloud Messaging, com a finalidade de informar o usuário sobre novas notícias e atualizações relevantes.</p>
<p>O envio depende de autorização do usuário, concedida pelas permissões do próprio sistema operacional, podendo ser revogada a qualquer momento nas configurações do dispositivo.</p>` },
      { id: 'login', title: 'Sistema de login e autenticação', html: `
<p>O login é realizado por e-mail e senha, através do Firebase Authentication. O usuário pode se cadastrar utilizando qualquer provedor de e-mail válido (Gmail, Hotmail, entre outros).</p>
<p>As senhas são armazenadas de forma criptografada pelo Firebase e não são acessadas diretamente pelo responsável pelo aplicativo.</p>
<p>É importante que o usuário mantenha acesso ao e-mail cadastrado, pois ele é utilizado para recuperação de senha e para confirmação de identidade em solicitações relacionadas à conta.</p>` },
      { id: 'comentarios', title: 'Comentários e conteúdo gerado pelo usuário', html: `
<p>O aplicativo permite que usuários publiquem comentários públicos nas notícias. Esses comentários ficam visíveis para os demais usuários do aplicativo, junto ao apelido de perfil de quem os publicou.</p>
<p>O usuário é responsável pelo conteúdo que publica e deve evitar compartilhar dados pessoais próprios ou de terceiros nos comentários. Comentários que violem a lei ou as diretrizes do aplicativo podem ser removidos, e denúncias podem ser feitas pelo canal de contato indicado nesta Política.</p>` },
      { id: 'assinaturas', title: 'Assinaturas Premium e pagamentos', html: `
<p>O Horizonte News oferece planos de assinatura opcionais (Premium Pro e Premium Ultra), que concedem benefícios adicionais dentro do aplicativo, como remoção de anúncios, ganho adicional de XP e distintivos exclusivos.</p>
<p>O processamento de pagamentos das assinaturas é realizado integralmente pelo <strong>Google Play Billing</strong>, sistema de pagamentos do Google Play Store. O Horizonte News <strong>não recebe, armazena ou processa diretamente</strong> dados de cartão de crédito ou outras formas de pagamento do usuário.</p>
<p>O Horizonte News recebe do Google Play apenas a confirmação do status da assinatura (ativa, cancelada ou expirada), necessária para liberar os benefícios do plano contratado dentro da conta do usuário.</p>
<p>A gestão da assinatura (renovação automática, cancelamento e reembolso) é feita diretamente pelo usuário através da Google Play Store, conforme as políticas de pagamento do Google.</p>` },
      { id: 'seguranca', title: 'Segurança das informações', html: `
<p>Adotam-se medidas técnicas e organizacionais razoáveis, compatíveis com o porte e a natureza do aplicativo, para proteger os dados pessoais tratados contra acessos não autorizados, perda, alteração, vazamento ou destruição indevida.</p>
<p>Apesar dos esforços empregados, nenhum sistema é totalmente livre de riscos. Caso ocorra algum incidente de segurança que possa acarretar risco relevante aos titulares, o responsável pelo aplicativo adotará as medidas cabíveis, incluindo, quando aplicável, a comunicação às autoridades competentes e aos usuários afetados, conforme exigido pela LGPD.</p>` },
      { id: 'direitos', title: 'Direitos dos usuários previstos na LGPD', html: `
<p>Nos termos da LGPD, o usuário (titular dos dados) tem direito a:</p>
<ul>
<li>Confirmação da existência de tratamento de seus dados;</li>
<li>Acesso aos dados pessoais tratados;</li>
<li>Correção de dados incompletos, inexatos ou desatualizados;</li>
<li>Anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desconformidade com a lei;</li>
<li>Portabilidade dos dados, observados os requisitos legais e regulatórios;</li>
<li>Eliminação dos dados pessoais tratados com base no consentimento, exceto nas hipóteses de conservação previstas em lei;</li>
<li>Informação sobre entidades públicas ou privadas com as quais os dados foram compartilhados;</li>
<li>Revogação do consentimento, quando o tratamento se basear nessa hipótese;</li>
<li>Oposição a tratamento realizado com base em hipótese legal que não exija consentimento, em caso de descumprimento da LGPD.</li>
</ul>
<p>Esses direitos podem ser exercidos por meio do canal de contato indicado nesta Política.</p>` },
      { id: 'exclusao', title: 'Exclusão da conta e dos dados', html: `
<p>O usuário pode excluir sua própria conta diretamente pelo aplicativo, na tela de <strong>Configurações</strong>. Essa ação remove os dados de conta e perfil associados ao usuário.</p>
<p>Alternativamente, a exclusão também pode ser solicitada por meio do canal de contato indicado nesta Política, sendo necessário que o usuário tenha acesso ao e-mail utilizado no cadastro, para confirmação de identidade.</p>
<p>Após a exclusão, os dados são eliminados ou anonimizados, ressalvadas as hipóteses de conservação exigidas por lei. Comentários já publicados publicamente podem ser removidos separadamente, mediante solicitação, caso não sejam excluídos automaticamente junto com a conta.</p>
<div class="lg-note">A exclusão da conta não cancela automaticamente uma assinatura Premium ativa. O cancelamento da assinatura deve ser feito separadamente pelo usuário, diretamente na Google Play Store.</div>` },
      { id: 'criancas', title: 'Tratamento de dados de crianças e adolescentes', html: `
<div class="lg-note">O uso do Horizonte News é permitido exclusivamente a usuários com <strong>16 (dezesseis) anos ou mais</strong>, conforme os Termos de Uso do aplicativo.</div>
<p>O aplicativo não é direcionado a crianças ou adolescentes menores de 16 anos e não coleta intencionalmente dados pessoais de menores dessa faixa etária. Contas identificadas como pertencentes a usuários menores de 16 anos poderão ser suspensas ou excluídas, conforme previsto nos Termos de Uso.</p>
<p>Pais ou responsáveis que identifiquem o cadastro de um menor de 16 anos podem entrar em contato por meio do canal indicado nesta Política para solicitar a remoção da conta e dos dados associados.</p>` },
      { id: 'cookies', title: 'Uso de cookies ou tecnologias semelhantes', html: `
<p>O aplicativo utiliza tecnologias de armazenamento local no dispositivo para manter o usuário conectado ("Lembrar login") e viabilizar o funcionamento do Firebase Analytics, do Firebase Cloud Messaging e do Google AdMob.</p>` },
      { id: 'links-externos', title: 'Links para sites externos e conteúdos de terceiros', html: `
<p>O aplicativo pode conter links para sites de notícias, redes sociais ou outros conteúdos de terceiros. O Horizonte News não se responsabiliza pelas práticas de privacidade adotadas por esses sites ou serviços externos, sendo recomendável que o usuário consulte a política de privacidade de cada um deles antes de fornecer qualquer dado pessoal.</p>` },
      { id: 'alteracoes', title: 'Alterações nesta Política de Privacidade', html: `
<p>Esta Política de Privacidade pode ser atualizada periodicamente, a fim de refletir melhorias no aplicativo, mudanças em serviços de terceiros utilizados ou atualizações na legislação aplicável.</p>
<p>Recomenda-se que o usuário revise esta página periodicamente. A data da última atualização está indicada no início deste documento.</p>` },
      { id: 'contato', title: 'Canal de contato', html: `
<p>Em caso de dúvidas sobre esta Política de Privacidade, ou para exercer os direitos previstos na LGPD (acesso, correção, exclusão, portabilidade, entre outros), o usuário pode entrar em contato por meio do seguinte canal:</p>
<ul>
<li>Responsável: Diego Magno Menezes da Silva</li>
<li>E-mail: <a href="mailto:diego.magno321@gmail.com">diego.magno321@gmail.com</a></li>
</ul>` },
    ],
  },
};