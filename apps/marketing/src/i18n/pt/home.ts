// The Brazilian Portuguese of the front page (pages/[...lang]/index.astro) and of what the crew says
// of itself (lib/crew.ts). The bots keep their names, as in the app's screenshots beside them.
export const pt: Record<string, string> = {
  // The crew, when poked.
  'I’m your first stop: everyday questions, and anything new.': 'Sou sua primeira parada: dúvidas do dia a dia e qualquer coisa nova.',
  'I read widely and answer with sources.': 'Leio de tudo e respondo com fontes.',
  'I sort your mail and draft the replies.': 'Organizo seus e-mails e escrevo os rascunhos das respostas.',
  'I plan the week’s meals and the shopping.': 'Planejo as refeições da semana e as compras.',
  'I find the flights and keep the itinerary.': 'Encontro os voos e cuido do roteiro.',
  'I watch the bills and the subscriptions.': 'Fico de olho nas contas e nas assinaturas.',
  'I keep your training plan honest.': 'Não deixo você furar o treino.',
  'I brainstorm, then hand off the work.': 'Faço o brainstorm e depois distribuo o trabalho.',

  // What a bot runs on.
  'your Claude plan': 'seu plano do Claude',
  'Your Claude plan. No API key.': 'Seu plano do Claude. Sem chave de API.',
  'Your plan': 'Seu plano',
  'your ChatGPT plan': 'seu plano do ChatGPT',
  'Your ChatGPT plan. No API key.': 'Seu plano do ChatGPT. Sem chave de API.',
  'your Grok plan': 'seu plano do Grok',
  'Your Grok plan. No API key.': 'Seu plano do Grok. Sem chave de API.',
  'free, on your computer': 'grátis, no seu computador',
  'Free. The model runs on your computer.': 'Grátis. O modelo roda no seu computador.',
  Local: 'Local',
  'An OpenAI-compatible API': 'Uma API compatível com a OpenAI',
  'OpenRouter and more': 'OpenRouter e outros',
  'OpenRouter and the rest, with a key of your own.': 'OpenRouter e os demais, com uma chave sua.',
  'Your key': 'Sua chave',

  // The first screen.
  'Open source · Runs on your computer': 'Código aberto · Roda no seu computador',
  'Your own <crew>crew</crew><br/>of <under>AI bots.</under>': 'Seu próprio <crew>time</crew><br/>de <under>bots de IA.</under>',
  'OpenKumi is a free app that runs AI bots on your own computer. Give each one a job, like your inbox, the week’s dinners or a trip, and talk to it from your laptop, your phone or your car. Bots run on the Claude, ChatGPT or Grok plan you already have, or on a free local model.':
    'O OpenKumi é um app gratuito que roda bots de IA no seu próprio computador. Dê a cada um uma tarefa, como sua caixa de entrada, os jantares da semana ou uma viagem, e fale com ele pelo notebook, pelo celular ou no carro. Os bots funcionam com o plano do Claude, do ChatGPT ou do Grok que você já tem, ou com um modelo local gratuito.',
  'Watch the film <small>{length}</small>': 'Assistir ao vídeo <small>{length}</small>',
  '<b>You need:</b> a Mac with Apple silicon (or a Windows 10 or later PC, or Linux), Google Chrome, and a Claude, ChatGPT or Grok plan, or a local model (Ollama, LM Studio).':
    '<b>Você precisa de:</b> um Mac com Apple silicon (ou um PC com Windows 10 ou posterior, ou Linux), o Google Chrome e um plano do Claude, do ChatGPT ou do Grok, ou um modelo local (Ollama, LM Studio).',
  'Free and open source (MIT). No account to make. Also for <a>Windows, Linux and iPhone</a>.': 'Gratuito e de código aberto (MIT). Sem precisar criar conta. Também para <a>Windows, Linux e iPhone</a>.',
  'New in {version}': 'Novo na {version}',
  'Poke them': 'Cutuque os bots',
  'The OpenKumi window: a sidebar of bots, each shown by its mascot’s head, and Researcher comparing three cities with the help of three subagents.':
    'A janela do OpenKumi: uma barra lateral de bots, cada um representado pela cabeça do seu mascote, e o Researcher comparando três cidades com a ajuda de três subagentes.',
  'This is the app itself: Researcher split a trip into three city checks, then picked Lisbon. <a>Read the code on GitHub →</a>':
    'Este é o próprio app: o Researcher dividiu uma viagem em três pesquisas, uma por cidade, e escolheu Lisboa. <a>Leia o código no GitHub →</a>',

  // Superpowers.
  'Give each bot <under>superpowers.</under>': 'Dê a cada bot <under>superpoderes.</under>',
  'A superpower plugs a bot into an app you already use: your mail, your calendar, your notes, your tasks, your home.': 'Um superpoder conecta um bot a um app que você já usa: seu e-mail, seu calendário, suas notas, suas tarefas, sua casa.',
  '<b>One bot at a time.</b> Inbox gets your mail. Chef doesn’t.': '<b>Um bot de cada vez.</b> O Inbox recebe seus e-mails. O Chef, não.',
  '<b>You set the rules.</b> For the actions that change things, you choose: on its own, ask first, or never.': '<b>Você define as regras.</b> Nas ações que mudam algo, você escolhe: por conta própria, perguntar antes ou nunca.',
  '<b>The list keeps growing.</b> New ones arrive all the time.': '<b>A lista não para de crescer.</b> Chegam novos o tempo todo.',
  'See all superpowers →': 'Ver todos os superpoderes →',
  'and many more': 'e muitos outros',
  'Gmail is on for Inbox, and nobody else': 'O Gmail está ativado para o Inbox, e para mais ninguém',
  Answered: 'Respondido',
  '<b>{bot}</b> wants to send a mail': '<b>{bot}</b> quer enviar um e-mail',
  'Needs you': 'Precisa de você',
  To: 'Para',
  Subject: 'Assunto',
  'Re: Thursday’s workshop': 'Re: Workshop de quinta-feira',
  'Sent. One yes was all it took.': 'Enviado. Bastou um sim.',
  Send: 'Enviar',
  'Not sent. Nothing went out.': 'Não enviado. Nada saiu.',
  'Don’t send': 'Não enviar',

  // Three cards: automations, memory, subagents.
  'At set times, when a page changes, or when Linear calls. Then it tells you what came of it.': 'Em horários fixos, quando uma página muda ou quando o Linear chama. Depois, ele conta para você no que deu.',
  '3 mails worth reading, 12 archived': '3 e-mails que valem a leitura, 12 arquivados',
  'The Lisbon fare dropped to €168': 'A passagem para Lisboa caiu para € 168',
  'Nothing new': 'Nada de novo',
  'A memory of its own': 'Uma memória só dele',
  'It writes down how you like things done, in files you can read. With git, every change can be undone.': 'Ele anota como você gosta que as coisas sejam feitas, em arquivos que você pode ler. Com o git, dá para desfazer qualquer mudança.',
  '{bot}’s memory': 'Memória do {bot}',
  '↺ Undo': '↺ Desfazer',
  'No mushrooms. Ever.': 'Nada de cogumelos. Nunca.',
  'Shopping happens on Saturday.': 'As compras são no sábado.',
  'Likes dinner done in 30 minutes.': 'Prefere jantares prontos em 30 minutos.',
  'Big jobs get split': 'Trabalhos grandes são divididos',
  'Subagents work on the parts at the same time, and the bot brings the answers together.': 'Os subagentes trabalham nas partes ao mesmo tempo, e o bot junta as respostas.',
  Lisbon: 'Lisboa',
  Porto: 'Porto',
  Seville: 'Sevilha',
  'Brought together: Lisbon is the pick, Porto is the bargain.': 'Tudo junto: Lisboa é a escolhida, Porto é a pechincha.',
  '🔎 Finds anything you ever told it': '🔎 Encontra tudo o que você já disse a ele',
  '🔔 A mark when a bot needs you': '🔔 Um aviso quando um bot precisa de você',
  '🎨 A face of its own, picked by you or the bot': '🎨 Um rosto só dele, escolhido por você ou pelo bot',

  // Laptop, phone, car.
  'Wherever you are': 'Onde você estiver',
  'Laptop, phone, car.<br/>Same crew.': 'Notebook, celular, carro.<br/>O mesmo time.',
  'Each bot keeps one conversation, and it follows you around. Here Researcher is comparing three cities: started at the desk, picked up on the phone, finished out loud in the car.':
    'Cada bot tem uma única conversa, e ela vai com você para todo lado. Aqui o Researcher compara três cidades: começou na mesa, continuou no celular e terminou em voz alta no carro.',
  '<b>Your computer</b>Mac, Windows or Linux': '<b>Seu computador</b>Mac, Windows ou Linux',
  Synced: 'Sincronizado',
  'Which of the three is warmest in March?': 'Qual das três é a mais quente em março?',
  'Seville: 23° and the driest. Porto is the cheapest.': 'Sevilha: 23° e a mais seca. Porto é a mais barata.',
  'Write that up for the team': 'Escreva isso para a equipe',
  'Done. The note is in my files.': 'Pronto. A nota está nos meus arquivos.',
  'Message {bot}': 'Mensagem para {bot}',
  '<b>Your iPhone</b>A beta on TestFlight, paired with a one-time code': '<b>Seu iPhone</b>Beta no TestFlight, pareado com um código de uso único',
  'On a call': 'Em chamada',
  '<b>Your car</b>Call a bot with CarPlay, from the iPhone app (iOS 26.4 or later)': '<b>Seu carro</b>Ligue para um bot pelo CarPlay, com o app do iPhone (iOS 26.4 ou posterior)',
  '⌨️ Type, or dictate on the device (macOS 26 or iOS 26)': '⌨️ Digite, ou dite no próprio dispositivo (macOS 26 ou iOS 26)',
  '📞 Call it and cut in. Calls need Codex signed in with a ChatGPT plan': '📞 Ligue para ele e interrompa quando quiser. As chamadas precisam do Codex conectado a um plano do ChatGPT',
  '🏠 Bots stay on a computer that’s on. Away from home, you reach it over your own https address': '🏠 Os bots ficam num computador ligado. Fora de casa, você chega a ele pelo seu próprio endereço https',

  // People and channels.
  'For the whole house': 'Para a casa toda',
  'One computer.<br/>Everybody’s <under>crew.</under>': 'Um computador.<br/>Um time para <under>cada um.</under>',
  'Add your partner, your family, your housemates. Everyone gets bots of their own, and a channel is where you and your bots work on something together.':
    'Adicione seu amor, sua família, quem divide a casa com você. Cada pessoa tem os próprios bots, e um canal é onde você e seus bots trabalham juntos em algo.',
  'A crew for each person': 'Um time para cada pessoa',
  'Each person gets a profile with their own bots, conversations, settings and paired devices. Everyone’s bots run on what this computer is signed in to.':
    'Cada pessoa tem um perfil com os próprios bots, conversas, ajustes e dispositivos pareados. Os bots de todos funcionam com as contas conectadas neste computador.',
  '＋ Add someone': '＋ Adicionar alguém',
  '# family-week': '# semana-em-família',
  New: 'Novo',
  'Alex, Sam and their bots': 'Alex, Sam e os bots deles',
  '<at>@Chef</at> post this week’s dinners here': '<at>@Chef</at> poste aqui os jantares desta semana',
  '{person}’s bot': 'bot de {person}',
  'Mon lemon traybake · Tue pea risotto · Wed tacos · Thu lentil soup · Fri pizza night': 'Seg frango ao limão · Ter risoto de ervilha · Qua tacos · Qui sopa de lentilha · Sex noite da pizza',
  'Lovely. <at>@Travel</at> add Saturday’s train times': 'Ótimo! <at>@Travel</at> adicione os horários do trem de sábado',
  'Out at 09:12, back at 18:40. The tickets are in the channel’s files.': 'Ida às 09:12, volta às 18:40. As passagens estão nos arquivos do canal.',
  'version 2 · History': 'versão 2 · Histórico',
  '{bot} · {person}’s': '{bot} · de {person}',
  'Only you can ask your bots to act. Everyone in the channel reads what they post.': 'Só você pode pedir aos seus bots que façam algo. Todos no canal leem o que eles postam.',
  '🙋 A bot works only for its owner': '🙋 Um bot só trabalha para o dono',
  '🗂️ Shared files keep every version': '🗂️ Arquivos compartilhados guardam todas as versões',
  '📦 Done with a channel? Archive it. Its history stays': '📦 Terminou com um canal? Arquive. O histórico fica',

  // Browser, logins, vault.
  'Browser and keys': 'Navegador e chaves',
  'A browser of its own.<br/>A safe for its keys.': 'Um navegador só dele.<br/>Um cofre para as chaves.',
  'Every bot has its own Chrome, a password manager for the logins you save, and an encrypted vault for keys.': 'Cada bot tem o próprio Chrome, um gerenciador de senhas para os logins que você salva e um cofre criptografado para chaves.',
  'A browser that stays signed in': 'Um navegador que continua conectado',
  'Its own Chrome profile, never yours. Watch it work beside the chat and take over when you like.': 'Um perfil do Chrome só dele, nunca o seu. Veja o bot trabalhar ao lado do chat e assuma quando quiser.',
  'Working…': 'Trabalhando…',
  'Take control': 'Assumir o controle',
  'Saved logins': 'Logins salvos',
  'Save a login once. When a site signs the bot out, OpenKumi fills the form in again, and the model never gets the password. For a code, a CAPTCHA or a passkey, the bot still needs you.':
    'Salve um login uma vez. Quando um site desconecta o bot, o OpenKumi preenche o formulário de novo, e o modelo nunca recebe a senha. Para um código, um CAPTCHA ou uma chave de acesso, o bot ainda precisa de você.',
  Email: 'E-mail',
  Password: 'Senha',
  'Sign in': 'Entrar',
  '✓ Signed in': '✓ Conectado',
  '🔑 Filled in by OpenKumi, from the saved login.': '🔑 Preenchido pelo OpenKumi, com o login salvo.',
  'A vault for secrets': 'Um cofre para segredos',
  'Type a key into the bot’s own card. It is encrypted, kept out of the chat, and sent only to the address you allow.': 'Digite uma chave no cartão do próprio bot. Ela é criptografada, fica fora do chat e só é enviada para o endereço que você permitir.',
  '{bot} needs a key<small>for {site}</small>': '{bot} precisa de uma chave<small>para {site}</small>',
  'Saved in {bot}’s vault.': 'Salva no cofre do {bot}.',
  'The bot uses the key by name. It goes to {site} and nowhere else.': 'O bot usa a chave pelo nome. Ela vai para {site} e para nenhum outro lugar.',

  // What it runs on, and your models.
  'Runs on the plan you already pay for, or free on your own computer': 'Funciona com o plano que você já paga, ou de graça no seu próprio computador',
  Play: 'Reproduzir',
  Pause: 'Pausar',
  'Private by design': 'Privado por design',
  'Your computer.<br/>Your models.': 'Seu computador.<br/>Seus modelos.',
  'There is no OpenKumi account and no OpenKumi cloud. Your conversations and your bots’ files are stored on your computer. The model you picked gets the conversation, and an app or a site gets what your bot does there.':
    'Não existe conta do OpenKumi nem nuvem do OpenKumi. Suas conversas e os arquivos dos seus bots ficam guardados no seu computador. O modelo que você escolheu recebe a conversa, e um app ou site recebe o que o seu bot faz lá.',
  'Pick the brain, bot by bot': 'Escolha o cérebro, bot por bot',
  'The plan you already have, a free model on your own computer, or an OpenAI-compatible API. Change it whenever you like.': 'O plano que você já tem, um modelo gratuito no seu próprio computador ou uma API compatível com a OpenAI. Troque quando quiser.',
  '{bot} runs on': '{bot} funciona com',
  'Press one to see what it runs on.': 'Toque em um para ver com o que ele funciona.',
  'It lives on your computer': 'Ele vive no seu computador',
  'Plain files and a database in <code>~/.openkumi</code>. No OpenKumi server keeps a copy.': 'Arquivos simples e um banco de dados em <code>~/.openkumi</code>. Nenhum servidor do OpenKumi guarda uma cópia.',
  notes: 'notas',
  'Its own harness': 'Um harness só dele',
  'On a local model or an OpenAI-compatible API, OpenKumi runs the loop itself. On Claude Code, Codex or Grok, their program runs it with OpenKumi’s tools. Either way the bot has the same browser, memory, superpowers and subagents.':
    'Com um modelo local ou uma API compatível com a OpenAI, o próprio OpenKumi conduz o loop. Com Claude Code, Codex ou Grok, quem conduz é o programa deles, com as ferramentas do OpenKumi. De um jeito ou de outro, o bot tem o mesmo navegador, a mesma memória, os mesmos superpoderes e subagentes.',
  model: 'modelo',
  'Free models, on your own machine': 'Modelos gratuitos, na sua própria máquina',
  'Start Ollama or LM Studio with a model that can call tools, and OpenKumi finds it. The thinking happens on your computer too.': 'Abra o Ollama ou o LM Studio com um modelo que saiba usar ferramentas, e o OpenKumi o encontra. O raciocínio também acontece no seu computador.',
  'Found ✓': 'Encontrado ✓',
  'No key, and nothing to pay.': 'Sem chave e sem nada a pagar.',
  'A call uses OpenAI’s voice, so on a call your voice, the last few messages, the bot’s answers and anything the bot wrote down for the call go to OpenAI. OpenKumi asks before it tells its makers anything, and then only how it is used and where it breaks, never what you write.':
    'Uma chamada usa a voz da OpenAI, então, numa chamada, sua voz, algumas das últimas mensagens, as respostas do bot e tudo o que o bot anotou para a chamada vão para a OpenAI. O OpenKumi pergunta antes de contar qualquer coisa aos criadores dele, e mesmo assim só como é usado e onde falha, nunca o que você escreve.',
  'Where your data goes →': 'Para onde vão seus dados →',

  // Three steps.
  'Three steps': 'Três passos',
  'Start with one bot.': 'Comece com um bot.',
  'Download OpenKumi': 'Baixe o OpenKumi',
  'Free, for Mac, Windows and Linux. There is no account to make.': 'Grátis, para Mac, Windows e Linux. Não é preciso criar conta.',
  'Connect a model': 'Conecte um modelo',
  'Install and sign in to Claude Code, Codex or Grok, or start Ollama or LM Studio with a model that can call tools. An API works too, with its address and key.':
    'Instale o Claude Code, o Codex ou o Grok e entre na sua conta, ou abra o Ollama ou o LM Studio com um modelo que saiba usar ferramentas. Uma API também serve, com o endereço e a chave dela.',
  'Say hi to Kumi': 'Diga oi para o Kumi',
  'Your first bot. Ask it anything, or ask it to make you a bot for your inbox, your dinners or your next trip.': 'Seu primeiro bot. Pergunte o que quiser, ou peça para ele criar um bot para sua caixa de entrada, seus jantares ou sua próxima viagem.',
  '<b>A computer with no screen?</b> A Mac mini in a cupboard or a Linux machine needs no app. This line in its terminal installs OpenKumi there, keeps it running and keeps it up to date. It is for a Mac with Apple silicon or Linux only, not Windows.':
    '<b>Um computador sem tela?</b> Um Mac mini no armário ou uma máquina com Linux não precisa do app. Esta linha no terminal dele instala o OpenKumi lá, o mantém rodando e sempre atualizado. Só serve para um Mac com Apple silicon ou para Linux, não para Windows.',
  Copy: 'Copiar',
  '<b>What the app needs:</b> a Mac with Apple silicon, a Windows 10 or later PC, or Linux, and Google Chrome, which the bots browse with.':
    '<b>Do que o app precisa:</b> um Mac com Apple silicon, um PC com Windows 10 ou posterior, ou Linux, e o Google Chrome, que os bots usam para navegar.',

  // Questions.
  Questions: 'Perguntas',
  'Is OpenKumi ready?': 'O OpenKumi está pronto?',
  'Not yet: OpenKumi is an alpha. It is early, it changes from one version to the next, and some things will not work yet. When something goes wrong, tell us in an issue on GitHub.':
    'Ainda não: o OpenKumi está em alfa. É cedo, ele muda de uma versão para a outra, e algumas coisas ainda não vão funcionar. Quando algo der errado, conte para a gente numa issue no GitHub.',
  'Is it free?': 'É grátis?',
  'Yes. OpenKumi is <a>open source under the MIT License</a>. Your bots run on a subscription you already have (Claude, ChatGPT or Grok), on free local models, or on an OpenAI-compatible API you pay for yourself. The limits of your plan still apply.':
    'Sim. O OpenKumi é <a>de código aberto, sob a licença MIT</a>. Seus bots funcionam com uma assinatura que você já tem (Claude, ChatGPT ou Grok), com modelos locais gratuitos ou com uma API compatível com a OpenAI que você paga por conta própria. Os limites do seu plano continuam valendo.',
  'Do I need an API key?': 'Preciso de uma chave de API?',
  'No. If Claude Code, Codex or Grok is installed and signed in on the computer, OpenKumi uses it. Local models through Ollama or LM Studio are found on their own. A key only comes in if you choose an OpenAI-compatible API.':
    'Não. Se o Claude Code, o Codex ou o Grok estiver instalado e conectado no computador, o OpenKumi usa. Modelos locais pelo Ollama ou pelo LM Studio são encontrados sozinhos. Uma chave só entra em cena se você escolher uma API compatível com a OpenAI.',
  'Where does my data live?': 'Onde ficam meus dados?',
  'On the computer that runs your bots, in plain files and a database in ~/.openkumi. There is no OpenKumi account, and no OpenKumi server keeps a copy. What you write to a bot goes to the model that bot runs on, and what a bot does with a superpower or in its browser goes to that app or site. Those services keep their own records, as Claude Code, Codex and Grok do of the conversations they ran. On a call, your voice, the last few messages, the bot’s answers and anything the bot wrote down for the call also go to OpenAI, whose voice the call uses.':
    'No computador que roda seus bots, em arquivos simples e num banco de dados em ~/.openkumi. Não existe conta do OpenKumi, e nenhum servidor do OpenKumi guarda uma cópia. O que você escreve para um bot vai para o modelo com que esse bot funciona, e o que um bot faz com um superpoder ou no navegador dele vai para aquele app ou site. Esses serviços guardam os próprios registros, como o Claude Code, o Codex e o Grok guardam das conversas que executaram. Numa chamada, sua voz, algumas das últimas mensagens, as respostas do bot e tudo o que o bot anotou para a chamada também vão para a OpenAI, cuja voz a chamada usa.',
  'Could a bot do something I did not want?': 'Um bot poderia fazer algo que eu não queria?',
  'Yes, within what you gave it: a bot can be misled by what it reads, and then do what its superpowers and sign-ins allow. So a bot has only the superpowers you switch on, and cannot give itself more. For the actions that change things, you choose whether it acts on its own, asks first, or never does. When a bot edits its own instructions, you see the change and, with git installed, can undo it.':
    'Sim, dentro do que você deu a ele: um bot pode ser enganado pelo que lê e então fazer o que seus superpoderes e contas conectadas permitem. Por isso um bot só tem os superpoderes que você ativa, e não pode dar mais a si mesmo. Nas ações que mudam algo, você escolhe se ele age por conta própria, pergunta antes ou nunca faz. Quando um bot edita as próprias instruções, você vê a mudança e, com o git instalado, pode desfazê-la.',

  // The download.
  'Your crew is waiting.': 'Seu time está esperando.',
  'Free and open source. No account to make.': 'Gratuito e de código aberto. Sem criar conta.',
  'Also for': 'Também para',
  'iPhone · TestFlight beta': 'iPhone · beta no TestFlight',
  'It is early, and it changes from one version to the next. When something goes wrong, <a>tell us on GitHub</a>.': 'Ainda é cedo, e ele muda de uma versão para a outra. Quando algo der errado, <a>conte para a gente no GitHub</a>.',
  'The Windows and Linux apps are installed and tried automatically with every release, but nobody has used them day to day yet. Every file, with its checksum, is in the <a>newest release</a>.':
    'Os apps para Windows e Linux são instalados e testados automaticamente a cada versão, mas ainda ninguém os usou no dia a dia. Todos os arquivos, com o checksum de cada um, estão na <a>versão mais recente</a>.',
  'Download for {system}': 'Baixar para {system}',
  Copied: 'Copiado',
  Selected: 'Selecionado',

  // The film.
  'OpenKumi in under a minute': 'O OpenKumi em menos de um minuto',
  'Close the film': 'Fechar o vídeo',
  'Close ✕': 'Fechar ✕',
  'A short film about OpenKumi, without sound: the crew of bots, a conversation with subagents, a bot browsing, a call, automations, superpowers, bots working together, the phone, and the plans it runs on.':
    'Um vídeo curto sobre o OpenKumi, sem som: o time de bots, uma conversa com subagentes, um bot navegando, uma chamada, automações, superpoderes, bots trabalhando juntos, o celular e os planos com que ele funciona.',
  'No sound needed: everything is on screen.': 'Não precisa de som: está tudo na tela, em inglês.',
}
