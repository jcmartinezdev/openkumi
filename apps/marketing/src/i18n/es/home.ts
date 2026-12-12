// The Spanish of the front page (pages/[...lang]/index.astro) and of what the crew says of itself
// (lib/crew.ts). The bots keep their names, as in the app's screenshots beside them.
export const es: Record<string, string> = {
  // The crew, when poked.
  'I’m your first stop: everyday questions, and anything new.': 'Soy tu primera parada: preguntas del día a día, y cualquier cosa nueva.',
  'I read widely and answer with sources.': 'Leo mucho y respondo con fuentes.',
  'I sort your mail and draft the replies.': 'Ordeno tu correo y escribo los borradores de las respuestas.',
  'I plan the week’s meals and the shopping.': 'Planeo las comidas de la semana y las compras.',
  'I find the flights and keep the itinerary.': 'Busco los vuelos y llevo el itinerario.',
  'I watch the bills and the subscriptions.': 'Vigilo las cuentas y las suscripciones.',
  'I keep your training plan honest.': 'Hago que cumplas tu plan de entrenamiento.',
  'I brainstorm, then hand off the work.': 'Junto ideas y después reparto el trabajo.',

  // What a bot runs on.
  'your Claude plan': 'tu plan de Claude',
  'Your Claude plan. No API key.': 'Tu plan de Claude. Sin clave de API.',
  'Your plan': 'Tu plan',
  'your ChatGPT plan': 'tu plan de ChatGPT',
  'Your ChatGPT plan. No API key.': 'Tu plan de ChatGPT. Sin clave de API.',
  'your Grok plan': 'tu plan de Grok',
  'Your Grok plan. No API key.': 'Tu plan de Grok. Sin clave de API.',
  'free, on your computer': 'gratis, en tu computadora',
  'Free. The model runs on your computer.': 'Gratis. El modelo funciona en tu computadora.',
  Local: 'Local',
  'An OpenAI-compatible API': 'Una API compatible con OpenAI',
  'OpenRouter and more': 'OpenRouter y más',
  'OpenRouter and the rest, with a key of your own.': 'OpenRouter y los demás, con una clave propia.',
  'Your key': 'Tu clave',

  // The first screen.
  'Open source · Runs on your computer': 'Código abierto · En tu computadora',
  'Your own <crew>crew</crew><br/>of <under>AI bots.</under>': 'Tu propio <crew>equipo</crew><br/>de <under>bots de IA.</under>',
  'OpenKumi is a free app that runs AI bots on your own computer. Give each one a job, like your inbox, the week’s dinners or a trip, and talk to it from your laptop, your phone or your car. Bots run on the Claude, ChatGPT or Grok plan you already have, or on a free local model.':
    'OpenKumi es una app gratuita que ejecuta bots de IA en tu propia computadora. Dale a cada uno una tarea, como tu correo, las cenas de la semana o un viaje, y háblale desde tu laptop, tu teléfono o tu auto. Los bots funcionan con el plan de Claude, ChatGPT o Grok que ya tienes, o con un modelo local gratuito.',
  'Watch the film <small>{length}</small>': 'Ver el video <small>{length}</small>',
  '<b>You need:</b> a Mac with Apple silicon (or a Windows 10 or later PC, or Linux), Google Chrome, and a Claude, ChatGPT or Grok plan, or a local model (Ollama, LM Studio).':
    '<b>Necesitas:</b> una Mac con Apple silicon (o una PC con Windows 10 o posterior, o Linux), Google Chrome y un plan de Claude, ChatGPT o Grok, o un modelo local (Ollama, LM Studio).',
  'Free and open source (MIT). No account to make. Also for <a>Windows, Linux and iPhone</a>.': 'Gratis y de código abierto (MIT). No hace falta crear una cuenta. También para <a>Windows, Linux y iPhone</a>.',
  'New in {version}': 'Nuevo en {version}',
  'Poke them': 'Tócalos',
  'The OpenKumi window: a sidebar of bots, each shown by its mascot’s head, and Researcher comparing three cities with the help of three subagents.':
    'La ventana de OpenKumi: una barra lateral de bots, cada uno con la cabeza de su mascota, y Researcher comparando tres ciudades con la ayuda de tres subagentes.',
  'This is the app itself: Researcher split a trip into three city checks, then picked Lisbon. <a>Read the code on GitHub →</a>':
    'Esta es la app tal cual: Researcher dividió un viaje en tres consultas, una por ciudad, y eligió Lisboa. <a>Lee el código en GitHub →</a>',

  // Superpowers.
  'Give each bot <under>superpowers.</under>': 'Dale a cada bot <under>superpoderes.</under>',
  'A superpower plugs a bot into an app you already use: your mail, your calendar, your notes, your tasks, your home.': 'Un superpoder conecta un bot con una app que ya usas: tu correo, tu calendario, tus notas, tus tareas, tu casa.',
  '<b>One bot at a time.</b> Inbox gets your mail. Chef doesn’t.': '<b>Bot por bot.</b> Inbox tiene tu correo. Chef no.',
  '<b>You set the rules.</b> For the actions that change things, you choose: on its own, ask first, or never.': '<b>Tú pones las reglas.</b> Para las acciones que cambian algo, eliges: por su cuenta, preguntar antes o nunca.',
  '<b>The list keeps growing.</b> New ones arrive all the time.': '<b>La lista no para de crecer.</b> Llegan nuevos todo el tiempo.',
  'See all superpowers →': 'Ver todos los superpoderes →',
  'and many more': 'y muchos más',
  'Gmail is on for Inbox, and nobody else': 'Gmail está activado para Inbox, y para nadie más',
  Answered: 'Respondido',
  '<b>{bot}</b> wants to send a mail': '<b>{bot}</b> quiere enviar un correo',
  'Needs you': 'Te necesita',
  To: 'Para',
  Subject: 'Asunto',
  'Re: Thursday’s workshop': 'Re: Taller del jueves',
  'Sent. One yes was all it took.': 'Enviado. Bastó con un sí.',
  Send: 'Enviar',
  'Not sent. Nothing went out.': 'No se envió. No salió nada.',
  'Don’t send': 'No enviar',

  // Three cards: automations, memory, subagents.
  'At set times, when a page changes, or when Linear calls. Then it tells you what came of it.': 'A horas fijas, cuando cambia una página o cuando Linear avisa. Después te cuenta qué salió.',
  '3 mails worth reading, 12 archived': '3 correos que vale la pena leer, 12 archivados',
  'The Lisbon fare dropped to €168': 'El vuelo a Lisboa bajó a 168 €',
  'Nothing new': 'Nada nuevo',
  'A memory of its own': 'Una memoria propia',
  'It writes down how you like things done, in files you can read. With git, every change can be undone.': 'Anota cómo te gusta que se hagan las cosas, en archivos que puedes leer. Con git, cada cambio se puede deshacer.',
  '{bot}’s memory': 'Memoria de {bot}',
  '↺ Undo': '↺ Deshacer',
  'No mushrooms. Ever.': 'Nada de champiñones. Nunca.',
  'Shopping happens on Saturday.': 'Las compras se hacen el sábado.',
  'Likes dinner done in 30 minutes.': 'Prefiere cenas listas en 30 minutos.',
  'Big jobs get split': 'Los trabajos grandes se reparten',
  'Subagents work on the parts at the same time, and the bot brings the answers together.': 'Los subagentes trabajan en las partes a la vez, y el bot junta las respuestas.',
  Lisbon: 'Lisboa',
  Porto: 'Oporto',
  Seville: 'Sevilla',
  'Brought together: Lisbon is the pick, Porto is the bargain.': 'Todo junto: Lisboa es la elegida, Oporto es la ganga.',
  '🔎 Finds anything you ever told it': '🔎 Encuentra todo lo que alguna vez le dijiste',
  '🔔 A mark when a bot needs you': '🔔 Una marca cuando un bot te necesita',
  '🎨 A face of its own, picked by you or the bot': '🎨 Una cara propia, elegida por ti o por el bot',

  // Laptop, phone, car.
  'Wherever you are': 'Estés donde estés',
  'Laptop, phone, car.<br/>Same crew.': 'Laptop, teléfono, auto.<br/>El mismo equipo.',
  'Each bot keeps one conversation, and it follows you around. Here Researcher is comparing three cities: started at the desk, picked up on the phone, finished out loud in the car.':
    'Cada bot tiene una sola conversación, y te sigue a todas partes. Aquí Researcher compara tres ciudades: empezó en el escritorio, siguió en el teléfono y terminó en voz alta en el auto.',
  '<b>Your computer</b>Mac, Windows or Linux': '<b>Tu computadora</b>Mac, Windows o Linux',
  Synced: 'Sincronizado',
  'Which of the three is warmest in March?': '¿Cuál de las tres es la más cálida en marzo?',
  'Seville: 23° and the driest. Porto is the cheapest.': 'Sevilla: 23° y la más seca. Oporto es la más barata.',
  'Write that up for the team': 'Escríbelo para el equipo',
  'Done. The note is in my files.': 'Listo. La nota está en mis archivos.',
  'Message {bot}': 'Mensaje para {bot}',
  '<b>Your iPhone</b>A beta on TestFlight, paired with a one-time code': '<b>Tu iPhone</b>Una beta en TestFlight, vinculada con un código de un solo uso',
  'On a call': 'En llamada',
  '<b>Your car</b>Call a bot with CarPlay, from the iPhone app (iOS 26.4 or later)': '<b>Tu auto</b>Llama a un bot con CarPlay, desde la app de iPhone (iOS 26.4 o posterior)',
  '⌨️ Type, or dictate on the device (macOS 26 or iOS 26)': '⌨️ Escribe, o dicta en el mismo dispositivo (macOS 26 o iOS 26)',
  '📞 Call it and cut in. Calls need Codex signed in with a ChatGPT plan': '📞 Llámalo e interrúmpelo cuando quieras. Las llamadas necesitan Codex con sesión iniciada en un plan de ChatGPT',
  '🏠 Bots stay on a computer that’s on. Away from home, you reach it over your own https address': '🏠 Los bots viven en una computadora encendida. Fuera de casa, llegas a ella por tu propia dirección https',

  // People and channels.
  'For the whole house': 'Para toda la casa',
  'One computer.<br/>Everybody’s <under>crew.</under>': 'Una computadora.<br/>Un equipo para <under>cada uno.</under>',
  'Add your partner, your family, your housemates. Everyone gets bots of their own, and a channel is where you and your bots work on something together.':
    'Suma a tu pareja, a tu familia, a quienes viven contigo. Cada persona tiene sus propios bots, y un canal es donde tú y tus bots trabajan juntos en algo.',
  'A crew for each person': 'Un equipo para cada persona',
  'Each person gets a profile with their own bots, conversations, settings and paired devices. Everyone’s bots run on what this computer is signed in to.':
    'Cada persona tiene un perfil con sus propios bots, conversaciones, ajustes y dispositivos vinculados. Los bots de todos funcionan con las cuentas en las que esta computadora tiene la sesión iniciada.',
  '＋ Add someone': '＋ Añadir a alguien',
  '# family-week': '# semana-en-familia',
  New: 'Nuevo',
  'Alex, Sam and their bots': 'Alex, Sam y sus bots',
  '<at>@Chef</at> post this week’s dinners here': '<at>@Chef</at> publica aquí las cenas de esta semana',
  '{person}’s bot': 'bot de {person}',
  'Mon lemon traybake · Tue pea risotto · Wed tacos · Thu lentil soup · Fri pizza night': 'Lun horneado al limón · Mar risotto de guisantes · Mié tacos · Jue sopa de lentejas · Vie noche de pizza',
  'Lovely. <at>@Travel</at> add Saturday’s train times': '¡Genial! <at>@Travel</at> agrega los horarios del tren del sábado',
  'Out at 09:12, back at 18:40. The tickets are in the channel’s files.': 'Ida a las 09:12, vuelta a las 18:40. Las reservas están en los archivos del canal.',
  'version 2 · History': 'versión 2 · Historial',
  '{bot} · {person}’s': '{bot} · de {person}',
  'Only you can ask your bots to act. Everyone in the channel reads what they post.': 'Solo tú puedes pedirles a tus bots que actúen. Todos en el canal leen lo que publican.',
  '🙋 A bot works only for its owner': '🙋 Un bot trabaja solo para su dueño',
  '🗂️ Shared files keep every version': '🗂️ Los archivos compartidos guardan cada versión',
  '📦 Done with a channel? Archive it. Its history stays': '📦 ¿Terminaste con un canal? Archívalo. Su historial se queda',

  // Browser, logins, vault.
  'Browser and keys': 'Navegador y claves',
  'A browser of its own.<br/>A safe for its keys.': 'Un navegador propio.<br/>Una caja fuerte para sus claves.',
  'Every bot has its own Chrome, a password manager for the logins you save, and an encrypted vault for keys.': 'Cada bot tiene su propio Chrome, un gestor de contraseñas para los accesos que guardas y una bóveda cifrada para las claves.',
  'A browser that stays signed in': 'Un navegador que no cierra la sesión',
  'Its own Chrome profile, never yours. Watch it work beside the chat and take over when you like.': 'Su propio perfil de Chrome, nunca el tuyo. Míralo trabajar junto al chat y toma el control cuando quieras.',
  'Working…': 'Trabajando…',
  'Take control': 'Tomar el control',
  'Saved logins': 'Accesos guardados',
  'Save a login once. When a site signs the bot out, OpenKumi fills the form in again, and the model never gets the password. For a code, a CAPTCHA or a passkey, the bot still needs you.':
    'Guarda un acceso una vez. Cuando un sitio le cierra la sesión al bot, OpenKumi vuelve a llenar el formulario, y el modelo nunca recibe la contraseña. Para un código, un CAPTCHA o una llave de acceso, el bot todavía te necesita.',
  Email: 'Correo',
  Password: 'Contraseña',
  'Sign in': 'Iniciar sesión',
  '✓ Signed in': '✓ Sesión iniciada',
  '🔑 Filled in by OpenKumi, from the saved login.': '🔑 Lo llenó OpenKumi, con el acceso guardado.',
  'A vault for secrets': 'Una bóveda para secretos',
  'Type a key into the bot’s own card. It is encrypted, kept out of the chat, and sent only to the address you allow.': 'Escribe una clave en la tarjeta del propio bot. Se cifra, queda fuera del chat y solo se envía a la dirección que permitas.',
  '{bot} needs a key<small>for {site}</small>': '{bot} necesita una clave<small>para {site}</small>',
  'Saved in {bot}’s vault.': 'Guardada en la bóveda de {bot}.',
  'The bot uses the key by name. It goes to {site} and nowhere else.': 'El bot usa la clave por su nombre. Va a {site} y a ningún otro lado.',

  // What it runs on, and your models.
  'Runs on the plan you already pay for, or free on your own computer': 'Funciona con el plan que ya pagas, o gratis en tu propia computadora',
  Play: 'Reproducir',
  Pause: 'Pausa',
  'Private by design': 'Privado por diseño',
  'Your computer.<br/>Your models.': 'Tu computadora.<br/>Tus modelos.',
  'There is no OpenKumi account and no OpenKumi cloud. Your conversations and your bots’ files are stored on your computer. The model you picked gets the conversation, and an app or a site gets what your bot does there.':
    'No hay cuenta de OpenKumi ni nube de OpenKumi. Tus conversaciones y los archivos de tus bots se guardan en tu computadora. El modelo que elegiste recibe la conversación, y una app o un sitio recibe lo que tu bot hace ahí.',
  'Pick the brain, bot by bot': 'Elige el cerebro, bot por bot',
  'The plan you already have, a free model on your own computer, or an OpenAI-compatible API. Change it whenever you like.': 'El plan que ya tienes, un modelo gratis en tu propia computadora o una API compatible con OpenAI. Cámbialo cuando quieras.',
  '{bot} runs on': '{bot} funciona con',
  'Press one to see what it runs on.': 'Toca uno para ver con qué funciona.',
  'It lives on your computer': 'Vive en tu computadora',
  'Plain files and a database in <code>~/.openkumi</code>. No OpenKumi server keeps a copy.': 'Archivos comunes y una base de datos en <code>~/.openkumi</code>. Ningún servidor de OpenKumi guarda una copia.',
  notes: 'notas',
  'Its own harness': 'Su propio harness',
  'On a local model or an OpenAI-compatible API, OpenKumi runs the loop itself. On Claude Code, Codex or Grok, their program runs it with OpenKumi’s tools. Either way the bot has the same browser, memory, superpowers and subagents.':
    'Con un modelo local o una API compatible con OpenAI, OpenKumi ejecuta el ciclo por su cuenta. Con Claude Code, Codex o Grok, lo ejecuta su propio programa con las herramientas de OpenKumi. De una forma u otra, el bot tiene el mismo navegador, la misma memoria, los mismos superpoderes y subagentes.',
  model: 'modelo',
  'Free models, on your own machine': 'Modelos gratis, en tu propia máquina',
  'Start Ollama or LM Studio with a model that can call tools, and OpenKumi finds it. The thinking happens on your computer too.': 'Abre Ollama o LM Studio con un modelo que sepa usar herramientas, y OpenKumi lo encuentra. El razonamiento también ocurre en tu computadora.',
  'Found ✓': 'Encontrado ✓',
  'No key, and nothing to pay.': 'Sin clave y sin nada que pagar.',
  'A call uses OpenAI’s voice, so on a call your voice, the last few messages, the bot’s answers and anything the bot wrote down for the call go to OpenAI. OpenKumi asks before it tells its makers anything, and then only how it is used and where it breaks, never what you write.':
    'Una llamada usa la voz de OpenAI, así que en una llamada tu voz, los últimos mensajes (solo unos pocos), las respuestas del bot y lo que el bot anotó para la llamada van a OpenAI. OpenKumi pregunta antes de contarles algo a quienes lo hacen, y entonces solo cómo se usa y dónde falla, nunca lo que escribes.',
  'Where your data goes →': 'Adónde van tus datos →',

  // Three steps.
  'Three steps': 'Tres pasos',
  'Start with one bot.': 'Empieza con un bot.',
  'Download OpenKumi': 'Descarga OpenKumi',
  'Free, for Mac, Windows and Linux. There is no account to make.': 'Gratis, para Mac, Windows y Linux. No hace falta crear una cuenta.',
  'Connect a model': 'Conecta un modelo',
  'Install and sign in to Claude Code, Codex or Grok, or start Ollama or LM Studio with a model that can call tools. An API works too, with its address and key.':
    'Instala Claude Code, Codex o Grok e inicia sesión, o abre Ollama o LM Studio con un modelo que sepa usar herramientas. También sirve una API, con su dirección y su clave.',
  'Say hi to Kumi': 'Saluda a Kumi',
  'Your first bot. Ask it anything, or ask it to make you a bot for your inbox, your dinners or your next trip.': 'Tu primer bot. Pregúntale lo que quieras, o pídele que te cree un bot para tu correo, tus cenas o tu próximo viaje.',
  '<b>A computer with no screen?</b> A Mac mini in a cupboard or a Linux machine needs no app. This line in its terminal installs OpenKumi there, keeps it running and keeps it up to date. It is for a Mac with Apple silicon or Linux only, not Windows.':
    '<b>¿Una computadora sin pantalla?</b> Una Mac mini en un armario o una máquina con Linux no necesita la app. Esta línea en su terminal instala OpenKumi ahí, lo mantiene funcionando y lo mantiene al día. Es solo para una Mac con Apple silicon o para Linux, no para Windows.',
  Copy: 'Copiar',
  '<b>What the app needs:</b> a Mac with Apple silicon, a Windows 10 or later PC, or Linux, and Google Chrome, which the bots browse with.':
    '<b>Lo que necesita la app:</b> una Mac con Apple silicon, una PC con Windows 10 o posterior, o Linux, y Google Chrome, con el que navegan los bots.',

  // Questions.
  Questions: 'Preguntas',
  'Is OpenKumi ready?': '¿OpenKumi está listo?',
  'Not yet: OpenKumi is an alpha. It is early, it changes from one version to the next, and some things will not work yet. When something goes wrong, tell us in an issue on GitHub.':
    'Todavía no: OpenKumi es una alfa. Es temprano, cambia de una versión a otra y algunas cosas todavía no funcionan. Cuando algo salga mal, cuéntanos en un issue en GitHub.',
  'Is it free?': '¿Es gratis?',
  'Yes. OpenKumi is <a>open source under the MIT License</a>. Your bots run on a subscription you already have (Claude, ChatGPT or Grok), on free local models, or on an OpenAI-compatible API you pay for yourself. The limits of your plan still apply.':
    'Sí. OpenKumi es <a>de código abierto, bajo la licencia MIT</a>. Tus bots funcionan con una suscripción que ya tienes (Claude, ChatGPT o Grok), con modelos locales gratuitos o con una API compatible con OpenAI que pagas tú. Los límites de tu plan siguen valiendo.',
  'Do I need an API key?': '¿Necesito una clave de API?',
  'No. If Claude Code, Codex or Grok is installed and signed in on the computer, OpenKumi uses it. Local models through Ollama or LM Studio are found on their own. A key only comes in if you choose an OpenAI-compatible API.':
    'No. Si Claude Code, Codex o Grok está instalado y con la sesión iniciada en la computadora, OpenKumi lo usa. Los modelos locales de Ollama o LM Studio se encuentran solos. Una clave solo hace falta si eliges una API compatible con OpenAI.',
  'Where does my data live?': '¿Dónde viven mis datos?',
  'On the computer that runs your bots, in plain files and a database in ~/.openkumi. There is no OpenKumi account, and no OpenKumi server keeps a copy. What you write to a bot goes to the model that bot runs on, and what a bot does with a superpower or in its browser goes to that app or site. Those services keep their own records, as Claude Code, Codex and Grok do of the conversations they ran. On a call, your voice, the last few messages, the bot’s answers and anything the bot wrote down for the call also go to OpenAI, whose voice the call uses.':
    'En la computadora que ejecuta tus bots, en archivos comunes y una base de datos en ~/.openkumi. No hay cuenta de OpenKumi, y ningún servidor de OpenKumi guarda una copia. Lo que le escribes a un bot va al modelo con el que funciona ese bot, y lo que un bot hace con un superpoder o en su navegador va a esa app o a ese sitio. Esos servicios guardan sus propios registros, como Claude Code, Codex y Grok guardan las conversaciones que ejecutaron. En una llamada, tu voz, los últimos mensajes (solo unos pocos), las respuestas del bot y lo que el bot anotó para la llamada también van a OpenAI, cuya voz usa la llamada.',
  'Could a bot do something I did not want?': '¿Un bot podría hacer algo que yo no quería?',
  'Yes, within what you gave it: a bot can be misled by what it reads, and then do what its superpowers and sign-ins allow. So a bot has only the superpowers you switch on, and cannot give itself more. For the actions that change things, you choose whether it acts on its own, asks first, or never does. When a bot edits its own instructions, you see the change and, with git installed, can undo it.':
    'Sí, dentro de lo que le diste: un bot puede dejarse engañar por lo que lee, y entonces hacer lo que sus superpoderes y sus sesiones iniciadas le permiten. Por eso un bot solo tiene los superpoderes que tú activas, y no puede darse más. Para las acciones que cambian algo, eliges si actúa por su cuenta, si pregunta antes o si nunca lo hace. Cuando un bot edita sus propias instrucciones, ves el cambio y, con git instalado, puedes deshacerlo.',

  // The download.
  'Your crew is waiting.': 'Tu equipo te espera.',
  'Free and open source. No account to make.': 'Gratis y de código abierto. Sin crear una cuenta.',
  'Also for': 'También para',
  'iPhone · TestFlight beta': 'iPhone · beta en TestFlight',
  'It is early, and it changes from one version to the next. When something goes wrong, <a>tell us on GitHub</a>.': 'Es temprano, y cambia de una versión a otra. Cuando algo salga mal, <a>cuéntanos en GitHub</a>.',
  'The Windows and Linux apps are installed and tried automatically with every release, but nobody has used them day to day yet. Every file, with its checksum, is in the <a>newest release</a>.':
    'Las apps de Windows y Linux se instalan y se prueban automáticamente con cada versión, pero nadie las ha usado todavía en el día a día. Cada archivo, con su suma de verificación, está en la <a>versión más reciente</a>.',
  'Download for {system}': 'Descargar para {system}',
  Copied: 'Copiado',
  Selected: 'Seleccionado',

  // The film.
  'OpenKumi in under a minute': 'OpenKumi en menos de un minuto',
  'Close the film': 'Cerrar el video',
  'Close ✕': 'Cerrar ✕',
  'A short film about OpenKumi, without sound: the crew of bots, a conversation with subagents, a bot browsing, a call, automations, superpowers, bots working together, the phone, and the plans it runs on.':
    'Un video corto sobre OpenKumi, sin sonido: el equipo de bots, una conversación con subagentes, un bot navegando, una llamada, automatizaciones, superpoderes, bots trabajando juntos, el teléfono y los planes con los que funciona.',
  'No sound needed: everything is on screen.': 'No hace falta sonido: todo está en pantalla, en inglés.',
}
