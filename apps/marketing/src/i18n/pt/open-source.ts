// The Brazilian Portuguese of the open-source page (pages/[...lang]/open-source/), its Markdown
// version and its words (lib/open-source.ts). The MIT License is explained, not translated: each
// term says what the English says. Links to pages in every language go to their Portuguese (/pt/…).
export const pt: Record<string, string> = {
  // What the page is.
  'OpenKumi is open source. Here’s what that means for you': 'O OpenKumi é de código aberto. Veja o que isso significa para você',
  'OpenKumi is free and open source under the MIT License. What that lets you do at home, at work or in a product, and where the code is on GitHub.':
    'O OpenKumi é gratuito e de código aberto, sob a licença MIT. O que isso permite fazer em casa, no trabalho ou num produto, e onde o código está no GitHub.',
  'You may use OpenKumi, change it, share it and sell it, at home or at work, as long as its copyright line and license go with every copy. All of it is on GitHub. The license covers OpenKumi itself: the AI plan your bots run on and the services they sign in to keep their own terms.':
    'Você pode usar o OpenKumi, alterá-lo, compartilhá-lo e vendê-lo, em casa ou no trabalho, desde que a linha de copyright e a licença acompanhem cada cópia. Está tudo no GitHub. A licença cobre o próprio OpenKumi: o plano de IA com que seus bots funcionam e os serviços em que eles entram continuam com os próprios termos.',

  // The top of the page.
  '{name} is <under>open source.</under>': '{name} é de <under>código aberto.</under>',
  'Here’s what that means for you.': 'Veja o que isso significa para você.',
  'Read the code on GitHub': 'Leia o código no GitHub',
  'Read the license': 'Leia a licença',
  'Under the MIT License, at <a>{repository}</a>.': 'Sob a licença MIT, em <a>{repository}</a>.',

  // The license in plain words.
  'In plain words': 'Em palavras simples',
  'What the MIT License says': 'O que diz a licença MIT',
  'You may': 'Você pode',
  'Use OpenKumi for anything, at home or at work. Read and change the code, copy it and give it away, sell it or ship it inside something you sell, and put your own version under other terms.':
    'Usar o OpenKumi para qualquer coisa, em casa ou no trabalho. Ler e alterar o código, copiá-lo e distribuí-lo de graça, vendê-lo ou incluí-lo em algo que você vende, e colocar sua própria versão sob outros termos.',
  'You must': 'Você precisa',
  'Keep the copyright line and the license text with every copy, and with any large part of the code you take. The line is **Copyright (c) 2026 Juan Cruz Martinez**, who makes OpenKumi.':
    'Manter a linha de copyright e o texto da licença em cada cópia, e em qualquer parte grande do código que você aproveitar. A linha é **Copyright (c) 2026 Juan Cruz Martinez**, criador do OpenKumi.',
  'You get no warranty': 'Você não tem garantia',
  'OpenKumi comes “as is”: if something goes wrong, those who made it are not liable for it. It is also an alpha, so expect rough edges.':
    'O OpenKumi vem “no estado em que se encontra”: se algo der errado, quem o fez não responde por isso. Ele também está em alfa, então conte com algumas imperfeições.',
  'That is all of it: no fee, no registration, no limit on people or computers, and no duty to publish what you change. The [Open Source Initiative](https://opensource.org/license/mit) approves the MIT License, and this is a plain reading of it, not legal advice. For a decision that matters to your business, read [the license]({license}) itself, or ask a lawyer.':
    'É só isso: nenhuma taxa, nenhum cadastro, nenhum limite de pessoas ou computadores e nenhuma obrigação de publicar o que você alterar. A [Open Source Initiative](https://opensource.org/license/mit) aprova a licença MIT, e esta é uma leitura simples dela, não uma orientação jurídica. Para uma decisão que importe para o seu negócio, leia o próprio [texto da licença]({license}) (em inglês), ou consulte um advogado.',

  // What it means, by who is asking.
  'For you': 'Para você',
  'What it means for you': 'O que isso significa para você',
  'At home': 'Em casa',
  'Free, with nothing to sign up for': 'Grátis, sem cadastro',
  'There is no price, no paid version, no OpenKumi account and no OpenKumi cloud. You install it, and your bots live on your computer.':
    'Não há preço, nem versão paga, nem conta do OpenKumi, nem nuvem do OpenKumi. Você instala, e seus bots vivem no seu computador.',
  'What can cost money is the model your bots think with: a Claude, ChatGPT or Grok plan you already have, an API key, or nothing at all with a local model in Ollama or LM Studio.':
    'O que pode custar dinheiro é o modelo com que seus bots pensam: um plano do Claude, do ChatGPT ou do Grok que você já tem, uma chave de API, ou nada com um modelo local no Ollama ou no LM Studio.',
  'Set up your first bot': 'Configurar seu primeiro bot',
  'At work': 'No trabalho',
  'Allowed, with no fee or license key': 'Permitido, sem taxa nem chave de licença',
  'A business may install OpenKumi on as many computers as it wants, for as many people. What to check is outside OpenKumi’s license:':
    'Uma empresa pode instalar o OpenKumi em quantos computadores quiser, para quantas pessoas quiser. O que vale verificar fica fora da licença do OpenKumi:',
  '**Your AI plan’s terms.** What a plan allows at work is for its provider to say, and OpenKumi does not change it.':
    '**Os termos do seu plano de IA.** Quem diz o que um plano permite no trabalho é o provedor dele, e o OpenKumi não muda isso.',
  '**Who shares a plan.** Everyone’s bots on one computer run on what that computer is signed in to: the same plans, and the same limits.':
    '**Quem divide um plano.** Os bots de todos num mesmo computador funcionam com as contas conectadas nele: os mesmos planos e os mesmos limites.',
  '**Where the data goes.** A bot’s conversation goes to the AI provider its owner chose, and a superpower talks to the service it is for.':
    '**Para onde vão os dados.** A conversa de um bot vai para o provedor de IA que o dono escolheu, e um superpoder conversa com o serviço ao qual se destina.',
  'In your own product': 'No seu próprio produto',
  'Change it, sell it, ship your own': 'Altere, venda, lance a sua versão',
  'Build a product on OpenKumi, sell setting it up or looking after it, or offer a changed version, open or closed. The copyright line and the license go with what you ship: in its files, and in its About window, for example.':
    'Crie um produto com base no OpenKumi, venda a instalação ou a manutenção dele, ou ofereça uma versão alterada, aberta ou fechada. A linha de copyright e a licença acompanham o que você distribui: nos arquivos e na janela “Sobre”, por exemplo.',
  'Give your version a name of its own: the license is about the code, and says nothing about names. And point it at your own services, since a build made from the repository still takes its updates, usage reports and Google sign-in from OpenKumi’s.':
    'Dê à sua versão um nome próprio: a licença trata do código e não diz nada sobre nomes. E aponte-a para os seus próprios serviços, já que uma build feita a partir do repositório ainda busca atualizações, relatórios de uso e o login do Google nos serviços do OpenKumi.',
  'Shipping a build of your own': 'Distribuir uma build própria',
  'As a contributor': 'Para quem contribui',
  'Send a change': 'Envie uma mudança',
  'Issues and pull requests are welcome. What you send is shared under the same MIT License: [GitHub’s terms]({terms}) say so for any repository with a license, and there is nothing else to sign.':
    'Issues e pull requests são bem-vindos. O que você envia é compartilhado sob a mesma licença MIT: [os termos do GitHub]({terms}) dizem isso para qualquer repositório com licença, e não há mais nada para assinar.',
  'A change reaches `main` only through a pull request, once the **Run the tests** check has passed, and every commit in it has to be signed. A security problem is reported privately, on the [security page]({security}), not in a public issue.':
    'Uma mudança só chega à `main` por um pull request, depois que a verificação **Run the tests** passar, e cada commit dele precisa ser assinado. Um problema de segurança é relatado em particular, na [página de segurança]({security}), não numa issue pública.',
  'Working on OpenKumi': 'Trabalhar no OpenKumi',

  // What is in the code.
  'On GitHub': 'No GitHub',
  'What is in the code': 'O que há no código',
  'All of {name} is in one repository, <a>{repository}</a>.': 'Todo o {name} está num único repositório, <a>{repository}</a>.',
  'All of {name} is in one repository, {address}:': 'Todo o {name} está num único repositório, {address}:',
  Folder: 'Pasta',
  'What it is': 'O que é',
  'The desktop app, for Mac, Windows and Linux.': 'O app de desktop, para Mac, Windows e Linux.',
  'The server that runs your bots: their conversations, memory, browser, superpowers and automations.':
    'O servidor que roda seus bots: as conversas, a memória, o navegador, os superpoderes e as automações deles.',
  'What you see in the desktop app’s window.': 'O que você vê na janela do app de desktop.',
  'The iPhone app.': 'O app para iPhone.',
  'Dictation on a Mac and an iPhone, written down on the device itself.': 'O ditado no Mac e no iPhone, transcrito no próprio dispositivo.',
  'The documentation at docs.openkumi.ai.': 'A documentação em docs.openkumi.ai (em inglês).',
  'This website, this page included.': 'Este site, incluindo esta página.',
  Releases: 'Versões',
  'Every version’s installers and server archives. GitHub builds them from the code at that version’s tag, following `.github/workflows/release.yml`, and the Mac app is signed and then notarized by Apple.':
    'Os instaladores e os pacotes do servidor de cada versão. O GitHub os gera a partir do código na tag dessa versão, seguindo `.github/workflows/release.yml`, e o app para Mac é assinado e depois notarizado pela Apple.',
  Issues: 'Issues',
  'Where problems are reported and ideas asked for, and answered in the open.': 'Onde problemas são relatados e ideias são pedidas, com respostas à vista de todos.',
  Security: 'Segurança',
  'Where a security problem is reported privately, rather than in a public issue.': 'Onde um problema de segurança é relatado em particular, em vez de numa issue pública.',

  // Run it from the source.
  'Run it from the source': 'Rodar a partir do código-fonte',
  'You do not need to build {name} to use it: the installers are the same code. To read it, change it or try a change:':
    'Você não precisa compilar o {name} para usá-lo: os instaladores são o mesmo código. Para ler o código, alterá-lo ou testar uma mudança:',
  'It needs Node.js 22.18 or later, and Xcode’s command line tools on a Mac.': 'Ele precisa do Node.js 22.18 ou posterior e, no Mac, das ferramentas de linha de comando do Xcode.',
  'It keeps its data in `~/.openkumi-dev` and listens on port 4417, apart from an OpenKumi installed on the same computer.':
    'Ele guarda os dados em `~/.openkumi-dev` e escuta na porta 4417, separado de um OpenKumi instalado no mesmo computador.',
  'It sends no usage reports and does not ask to, unless `OPENKUMI_TELEMETRY_URL` names a place of your own to send them to.':
    'Ele não envia relatórios de uso nem pergunta se pode, a menos que `OPENKUMI_TELEMETRY_URL` indique um lugar seu para onde enviá-los.',
  'Signing in with a Google Account, for Gmail, Google Calendar and the other Google superpowers, needs a Google client of your own: the released app’s is not in the repository.':
    'Entrar com uma Conta do Google, para o Gmail, o Google Calendar e os outros superpoderes do Google, exige um cliente do Google próprio: o do app publicado não está no repositório.',
  'Working on OpenKumi: the tests, and how a release is made': 'Trabalhar no OpenKumi: os testes e como uma versão é feita',
  'A few files in the repository keep the license they came with: the list of mail servers the Email superpower reads (`apps/server/src/mail/ispdb.json`) comes from Mozilla’s ISPDB, under the Mozilla Public License 2.0, and says so. And OpenKumi is built on other people’s open-source work, such as Electron, React and Expo, each under its own license.':
    'Alguns arquivos do repositório mantêm a licença com que vieram: a lista de servidores de e-mail que o superpoder Email lê (`apps/server/src/mail/ispdb.json`) vem do ISPDB da Mozilla, sob a Mozilla Public License 2.0, e diz isso. E o OpenKumi é construído sobre o trabalho de código aberto de outras pessoas, como Electron, React e Expo, cada um sob a própria licença.',

  // Questions.
  Questions: 'Perguntas',
  'Is OpenKumi free?': 'O OpenKumi é grátis?',
  'Yes. There is no price, no paid version, no account to make and no OpenKumi cloud. What can cost money is the model your bots think with: a Claude, ChatGPT or Grok plan you already have, an API key, or nothing at all with a local model in Ollama or LM Studio.':
    'Sim. Não há preço, nem versão paga, nem conta para criar, nem nuvem do OpenKumi. O que pode custar dinheiro é o modelo com que seus bots pensam: um plano do Claude, do ChatGPT ou do Grok que você já tem, uma chave de API, ou nada com um modelo local no Ollama ou no LM Studio.',
  'Can I use OpenKumi for my business?': 'Posso usar o OpenKumi na minha empresa?',
  'Yes. The MIT License allows commercial use, with no fee, no license key and no limit on people or computers. What to check is outside OpenKumi: your AI plan’s terms for work use, and your company’s rules on which services may see its data.':
    'Sim. A licença MIT permite uso comercial, sem taxa, sem chave de licença e sem limite de pessoas ou computadores. O que vale verificar fica fora do OpenKumi: os termos do seu plano de IA para uso no trabalho e as regras da sua empresa sobre quais serviços podem ver os dados dela.',
  'Do I have to publish my changes?': 'Preciso publicar minhas alterações?',
  'No. The MIT License does not ask for that. You may keep a changed version to yourself, or ship it as a closed product. Only the copyright line and the license have to go with it.':
    'Não. A licença MIT não exige isso. Você pode guardar uma versão alterada só para você, ou distribuí-la como um produto fechado. Só a linha de copyright e a licença precisam ir junto.',
  'Is the iPhone app open source too?': 'O app para iPhone também é de código aberto?',
  'Yes. Its source is in the same repository, in `apps/mobile`, under the same license. The app itself is a public beta on TestFlight. To build and install your own copy you need an Apple developer account.':
    'Sim. O código-fonte está no mesmo repositório, em `apps/mobile`, sob a mesma licença. O app em si está em beta pública no TestFlight. Para compilar e instalar sua própria cópia, você precisa de uma conta de desenvolvedor da Apple.',
  'Does open source mean my bots’ data is public?': 'Código aberto quer dizer que os dados dos meus bots são públicos?',
  'No. The code is public, and what your bots keep is not: their memory, conversations and files are plain files on the computer that runs them. What leaves that computer, and to whom, is on [Where your data goes](/your-data), and the code is there to check it against.':
    'Não. O código é público, e o que seus bots guardam, não: a memória, as conversas e os arquivos deles são arquivos simples no computador que os roda. O que sai desse computador, e para quem, está em [Para onde vão seus dados](/pt/your-data), e o código está lá para você conferir.',
  'Is there a warranty, or support?': 'Tem garantia ou suporte?',
  'No warranty: the license gives OpenKumi “as is”, and it is still an alpha. Help is the [documentation](https://docs.openkumi.ai) and the [issues on GitHub]({issues}), where problems are reported and answered in the open.':
    'Garantia, não: a licença entrega o OpenKumi “no estado em que se encontra”, e ele ainda está em alfa. A ajuda está na [documentação](https://docs.openkumi.ai) (em inglês) e nas [issues do GitHub]({issues}), onde os problemas são relatados e respondidos à vista de todos.',
  'Who makes OpenKumi?': 'Quem faz o OpenKumi?',
  'Juan Cruz Martinez, whose name is on the copyright line. Anyone can report a problem or send a change on GitHub.':
    'Juan Cruz Martinez, cujo nome está na linha de copyright. Qualquer pessoa pode relatar um problema ou enviar uma mudança no GitHub.',

  // The end of the page.
  'Read it for yourself.': 'Confira por conta própria.',
  'Every line of {name} is on GitHub, under the MIT License.': 'Cada linha do {name} está no GitHub, sob a licença MIT.',

  // The Markdown version.
  'This page: {address}': 'Esta página: {address}',
  'License: MIT, {address}': 'Licença: MIT, {address}',
  'Source: {address}': 'Código-fonte: {address}',
}
