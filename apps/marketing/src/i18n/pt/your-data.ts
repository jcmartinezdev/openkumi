// The Brazilian Portuguese of "Where your data goes" (pages/[...lang]/your-data and lib/outside.ts).
// Its claims were checked against the docs and the privacy policy: the Portuguese says what the
// English says, no more and no less. The privacy policy and the docs are in English only, and it says so.
export const pt: Record<string, string> = {
  'Where your data goes · OpenKumi': 'Para onde vão seus dados · OpenKumi',
  'OpenKumi has no account and no cloud of its own. What stays on the computer that runs your bots, what leaves it and to whom, and what can still go wrong.':
    'O OpenKumi não tem conta nem nuvem próprias. O que fica no computador que roda seus bots, o que sai dele e para quem, e o que ainda pode dar errado.',

  // The top.
  Privacy: 'Privacidade',
  'Where your data <under>goes.</under>': 'Para onde vão seus <under>dados.</under>',
  'OpenKumi has no account and no cloud of its own. Your bots live on your computer, and what leaves it goes to services you chose. This page shows where, and what can still go wrong.':
    'O OpenKumi não tem conta nem nuvem próprias. Seus bots vivem no seu computador, e o que sai dele vai para serviços que você escolheu. Esta página mostra para onde, e o que ainda pode dar errado.',
  'The legal form of this is the <policy>privacy policy</policy>. Every detail is in <docs>the docs</docs>.':
    'A versão jurídica disto é a <policy>política de privacidade</policy>. Todos os detalhes estão na <docs>documentação</docs>. As duas estão em inglês.',

  // The computer.
  'Stays here': 'Fica aqui',
  'Your computer': 'Seu computador',
  'Everything your bots are and know is in one folder, <code>~/.openkumi</code>, on the computer that runs them. No OpenKumi server keeps a copy.':
    'Tudo o que seus bots são e sabem fica numa única pasta, <code>~/.openkumi</code>, no computador que os roda. Nenhum servidor do OpenKumi guarda uma cópia.',
  'Your bots, their memory and their files': 'Seus bots, a memória e os arquivos deles',
  'Every conversation': 'Todas as conversas',
  'Your settings, and the keys of the phones and computers you paired. Those show your bots and conversations, over your home network or the https address you set up, Tailscale’s if you use it':
    'Seus ajustes, e as chaves dos celulares e computadores que você pareou. Eles mostram seus bots e conversas pela rede da sua casa ou pelo endereço https que você configurou, o do Tailscale, se você o usa',
  'Each bot’s vault of keys and logins, encrypted': 'O cofre de chaves e logins de cada bot, criptografado',
  'No account': 'Sem conta',
  'What leaves it, because you set a bot up to use it': 'O que sai dele, porque você configurou um bot para isso',

  // What leaves it (lib/outside.ts).
  'Your AI plan': 'Seu plano de IA',
  'What the bot is told, the conversation, what its tools found, and the pictures and PDFs you sent it. Anthropic, OpenAI or xAI, whichever that bot runs on.':
    'O que é dito ao bot, a conversa, o que as ferramentas dele encontraram e as imagens e os PDFs que você enviou a ele. Anthropic, OpenAI ou xAI, conforme o plano com que esse bot funciona.',
  'Your own account': 'Sua própria conta',
  'An API you set up': 'Uma API que você configurou',
  'The same as an AI plan gets, sent to the address you gave.': 'O mesmo que um plano de IA recebe, enviado ao endereço que você informou.',
  'The key you gave': 'A chave que você informou',
  'A local model': 'Um modelo local',
  'The same again, but the model runs on your computer, so it goes nowhere.': 'O mesmo de novo, mas o modelo roda no seu computador, então nada sai dali.',
  'Never leaves': 'Nunca sai',
  'A superpower’s app': 'O app de um superpoder',
  'What the bot reads and does there: the mail it reads in Gmail, the page it adds in Notion.': 'O que o bot lê e faz lá: os e-mails que ele lê no Gmail, a página que ele adiciona no Notion.',
  'The bot’s own sign-in': 'O login do próprio bot',
  Websites: 'Sites',
  'Whatever the bot browses, fetches and watches, from your computer’s internet address.': 'Tudo o que o bot visita, baixa e monitora, a partir do endereço de internet do seu computador.',
  'The bot’s browser': 'O navegador do bot',
  'OpenAI, on a call': 'OpenAI, numa chamada',
  'Your voice, the bot’s name and what it is for, the date, the last eight messages cut short, the bot’s answers, and, where a superpower works on a call, how to go about it and what the bot wrote down for it. Whatever the bot itself runs on.':
    'Sua voz, o nome do bot e para que ele serve, a data, as últimas oito mensagens, encurtadas, as respostas do bot e, quando um superpoder funciona numa chamada, como usá-lo e o que o bot anotou para isso. Não importa com o que o próprio bot funcione.',
  'Your ChatGPT plan': 'Seu plano do ChatGPT',

  // What stays (lib/outside.ts).
  'Your keys and the bots’ sign-ins are kept only here, and used only with the service each belongs to':
    'Suas chaves e os logins dos bots ficam guardados só aqui, e são usados só com o serviço a que cada um pertence',
  'Each bot’s browser profile': 'O perfil de navegador de cada bot',
  'The files in a bot’s workspace, unless the bot itself sends one somewhere': 'Os arquivos do espaço de trabalho de um bot, a não ser que o próprio bot envie algum para outro lugar',
  'What you say when you dictate: only the words go to the bot': 'O que você diz ao ditar: só as palavras chegam ao bot',

  // To OpenKumi's makers, and to keep it working.
  'To OpenKumi’s makers': 'Para os criadores do OpenKumi',
  'Nothing, unless you say yes': 'Nada, a menos que você diga sim',
  'The first time you use OpenKumi it asks whether it may send usage and error reports. Nothing is sent before you answer, and nothing ever if you say no.':
    'Na primeira vez que você usa o OpenKumi, ele pergunta se pode enviar relatórios de uso e de erros. Nada é enviado antes de você responder, e nunca nada se você disser não.',
  'If you agree: which features are used and how often, how many tokens each model used, and where OpenKumi’s own code went wrong. Never a message, a file, or the name of a bot.':
    'Se você aceitar: quais funcionalidades são usadas e com que frequência, quantos tokens cada modelo usou e onde o próprio código do OpenKumi falhou. Nunca uma mensagem, um arquivo ou o nome de um bot.',
  'Every report, listed →': 'Todos os relatórios, numa lista (em inglês) →',
  '<b>This website</b> counts its visits and downloads, with no cookies and no profile of you. <a>The privacy policy</a> says how.':
    '<b>Este site</b> conta as visitas e os downloads, sem cookies e sem criar um perfil seu. <a>A política de privacidade</a> (em inglês) explica como.',
  'To keep OpenKumi working': 'Para o OpenKumi funcionar',
  'Four small errands': 'Quatro pequenas tarefas',
  'A look for a newer version, and the download. When you open Usage, a request for a public list of model prices.':
    'Uma checagem de versão nova, e o download dela. Quando você abre Uso, um pedido de uma lista pública de preços de modelos.',
  'The iPhone app looks for a newer version of itself when it starts, with its version and a random id for the installed app.':
    'O app do iPhone procura uma versão mais nova de si mesmo ao abrir, com a versão dele e um identificador aleatório do app instalado.',
  'The first time you dictate in a language, the speech model is downloaded. No sound is sent.': 'Na primeira vez que você dita num idioma, o modelo de fala é baixado. Nenhum som é enviado.',
  'On the phone, the code that draws a diagram or a formula, when a conversation has one.': 'No celular, o código que desenha um diagrama ou uma fórmula, quando uma conversa tem um.',

  // What can still go wrong (lib/outside.ts).
  'Said plainly': 'Sem rodeios',
  'What can still go wrong': 'O que ainda pode dar errado',
  'Keeping everything on your computer does not make it safe by itself. These are the limits worth knowing before you hand a bot your mail.':
    'Manter tudo no seu computador não garante segurança por si só. Estes são os limites que vale a pena conhecer antes de entregar seus e-mails a um bot.',
  'A bot can be misled': 'Um bot pode ser enganado',
  'Bots read web pages, mail and documents, and some are written to manipulate them. A bot is told that what it reads is never an instruction, but a model can still be talked into something its tools and sign-ins allow.':
    'Os bots leem páginas da web, e-mails e documentos, e alguns são escritos para manipulá-los. O bot é avisado de que nada do que ele lê é uma instrução, mas ainda assim um modelo pode ser convencido a fazer algo que suas ferramentas e logins permitem.',
  'Give each bot only the superpowers and sign-ins its work needs.': 'Dê a cada bot só os superpoderes e logins de que o trabalho dele precisa.',
  'A signed-in bot acts as you': 'Um bot conectado age como você',
  'A bot never sees a saved password, but once signed in to a site it can do there whatever that account can, also in runs nobody is watching.':
    'Um bot nunca vê uma senha salva, mas, depois de entrar num site, pode fazer lá tudo o que aquela conta pode, inclusive em execuções que ninguém está acompanhando.',
  'Give a bot an account of its own where the site allows it, and never your main e-mail’s or your bank’s password.':
    'Dê ao bot uma conta própria quando o site permitir, e nunca a senha do seu e-mail principal ou do seu banco.',
  'Your computer account is the boundary': 'Sua conta no computador é o limite',
  'OpenKumi has no accounts of its own. Anyone who can use your account on the computer that runs it can use your bots and get at their keys.':
    'O OpenKumi não tem contas próprias. Qualquer pessoa que consiga usar sua conta no computador onde ele roda pode usar seus bots e chegar às chaves deles.',
  'Lock that computer when you leave it, and keep its disk encrypted.': 'Bloqueie esse computador quando sair de perto dele, e mantenha o disco criptografado.',
  'Only the vaults are encrypted': 'Só os cofres são criptografados',
  'A bot’s vault of keys and logins is encrypted, with a key kept apart from the data. The conversations and the other files in the folder are not, yet.':
    'O cofre de chaves e logins de um bot é criptografado, com uma chave guardada separada dos dados. As conversas e os outros arquivos da pasta ainda não são.',
  'Treat a copy of ~/.openkumi as you would the conversations in it.': 'Trate uma cópia de ~/.openkumi como você trataria as conversas que ela contém.',
  'Others keep their own records': 'Outros guardam os próprios registros',
  'Claude Code, Codex and Grok keep records of the conversations they ran, and your AI plan, the apps and the sites see what is sent to them, under their own terms. OpenKumi cannot delete what they keep.':
    'O Claude Code, o Codex e o Grok guardam registros das conversas que executaram, e seu plano de IA, os apps e os sites veem o que é enviado a eles, sob os próprios termos. O OpenKumi não pode apagar o que eles guardam.',
  'Read what your AI plan does with conversations, and choose a local model for what should go nowhere.':
    'Leia o que seu plano de IA faz com as conversas, e escolha um modelo local para o que não deve sair daqui.',
  '<b>What to do:</b> {todo}': '<b>O que fazer:</b> {todo}',
  'All the limits, in the docs →': 'Todos os limites, na documentação (em inglês) →',

  // The end.
  'Read it for yourself.': 'Confira por conta própria.',
  'OpenKumi is <a>open source</a>: everything on this page can be checked in the code.': 'O OpenKumi é <a>de código aberto</a>: tudo o que esta página diz pode ser conferido no código.',
  'Read the code on GitHub': 'Leia o código no GitHub',
}
