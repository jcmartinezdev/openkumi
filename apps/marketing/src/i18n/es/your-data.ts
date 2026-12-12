// The Spanish of "Where your data goes" (pages/[...lang]/your-data and lib/outside.ts). Its claims
// were checked against the docs and the privacy policy: the Spanish says what the English says, no
// more and no less. The privacy policy and the docs are in English only, and it says so.
export const es: Record<string, string> = {
  'Where your data goes · OpenKumi': 'Adónde van tus datos · OpenKumi',
  'OpenKumi has no account and no cloud of its own. What stays on the computer that runs your bots, what leaves it and to whom, and what can still go wrong.':
    'OpenKumi no tiene cuenta ni nube propias. Qué se queda en la computadora donde funcionan tus bots, qué sale de ella y a quién va, y qué puede salir mal todavía.',

  // The top.
  Privacy: 'Privacidad',
  'Where your data <under>goes.</under>': 'Adónde van tus <under>datos.</under>',
  'OpenKumi has no account and no cloud of its own. Your bots live on your computer, and what leaves it goes to services you chose. This page shows where, and what can still go wrong.':
    'OpenKumi no tiene cuenta ni nube propias. Tus bots viven en tu computadora, y lo que sale de ella va a servicios que tú elegiste. Esta página muestra adónde, y qué puede salir mal todavía.',
  'The legal form of this is the <policy>privacy policy</policy>. Every detail is in <docs>the docs</docs>.':
    'La versión legal de esta página es la <policy>política de privacidad</policy>. Todos los detalles están en <docs>la documentación</docs>. Las dos están en inglés.',

  // The computer.
  'Stays here': 'Se queda aquí',
  'Your computer': 'Tu computadora',
  'Everything your bots are and know is in one folder, <code>~/.openkumi</code>, on the computer that runs them. No OpenKumi server keeps a copy.':
    'Todo lo que tus bots son y saben está en una sola carpeta, <code>~/.openkumi</code>, en la computadora donde funcionan. Ningún servidor de OpenKumi guarda una copia.',
  'Your bots, their memory and their files': 'Tus bots, su memoria y sus archivos',
  'Every conversation': 'Todas las conversaciones',
  'Your settings, and the keys of the phones and computers you paired. Those show your bots and conversations, over your home network or the https address you set up, Tailscale’s if you use it':
    'Tus ajustes, y las claves de los teléfonos y computadoras que vinculaste. Esos dispositivos muestran tus bots y conversaciones, por la red de tu casa o por la dirección https que configuraste, la de Tailscale si lo usas',
  'Each bot’s vault of keys and logins, encrypted': 'La bóveda de claves y accesos de cada bot, cifrada',
  'No account': 'Sin cuenta',
  'What leaves it, because you set a bot up to use it': 'Lo que sale de ella, porque configuraste un bot para que lo use',

  // What leaves it (lib/outside.ts).
  'Your AI plan': 'Tu plan de IA',
  'What the bot is told, the conversation, what its tools found, and the pictures and PDFs you sent it. Anthropic, OpenAI or xAI, whichever that bot runs on.':
    'Lo que se le dice al bot, la conversación, lo que encontraron sus herramientas, y las imágenes y los PDF que le enviaste. Anthropic, OpenAI o xAI, según con cuál funcione ese bot.',
  'Your own account': 'Tu propia cuenta',
  'An API you set up': 'Una API que configuraste',
  'The same as an AI plan gets, sent to the address you gave.': 'Lo mismo que recibe un plan de IA, enviado a la dirección que diste.',
  'The key you gave': 'La clave que diste',
  'A local model': 'Un modelo local',
  'The same again, but the model runs on your computer, so it goes nowhere.': 'Lo mismo otra vez, pero el modelo funciona en tu computadora, así que no va a ninguna parte.',
  'Never leaves': 'Nunca sale',
  'A superpower’s app': 'La app de un superpoder',
  'What the bot reads and does there: the mail it reads in Gmail, the page it adds in Notion.': 'Lo que el bot lee y hace allí: el correo que lee en Gmail, la página que añade en Notion.',
  'The bot’s own sign-in': 'La sesión del propio bot',
  Websites: 'Sitios web',
  'Whatever the bot browses, fetches and watches, from your computer’s internet address.': 'Todo lo que el bot visita, descarga y vigila, desde la dirección de internet de tu computadora.',
  'The bot’s browser': 'El navegador del bot',
  'OpenAI, on a call': 'OpenAI, en una llamada',
  'Your voice, the bot’s name and what it is for, the date, the last eight messages cut short, the bot’s answers, and, where a superpower works on a call, how to go about it and what the bot wrote down for it. Whatever the bot itself runs on.':
    'Tu voz, el nombre del bot y para qué es, la fecha, los últimos ocho mensajes recortados, las respuestas del bot y, donde un superpoder funciona en una llamada, cómo usarlo y lo que el bot anotó para ello. Sin importar con qué funcione el propio bot.',
  'Your ChatGPT plan': 'Tu plan de ChatGPT',

  // What stays (lib/outside.ts).
  'Your keys and the bots’ sign-ins are kept only here, and used only with the service each belongs to':
    'Tus claves y las sesiones de los bots se guardan solo aquí, y se usan solo con el servicio al que pertenece cada una',
  'Each bot’s browser profile': 'El perfil de navegador de cada bot',
  'The files in a bot’s workspace, unless the bot itself sends one somewhere': 'Los archivos del espacio de trabajo de un bot, salvo que el propio bot envíe alguno a otro lugar',
  'What you say when you dictate: only the words go to the bot': 'Lo que dices al dictar: al bot solo le llegan las palabras',

  // To OpenKumi's makers, and to keep it working.
  'To OpenKumi’s makers': 'A los creadores de OpenKumi',
  'Nothing, unless you say yes': 'Nada, a menos que digas que sí',
  'The first time you use OpenKumi it asks whether it may send usage and error reports. Nothing is sent before you answer, and nothing ever if you say no.':
    'La primera vez que usas OpenKumi, te pregunta si puede enviar informes de uso y de errores. No se envía nada antes de que respondas, y nunca nada si dices que no.',
  'If you agree: which features are used and how often, how many tokens each model used, and where OpenKumi’s own code went wrong. Never a message, a file, or the name of a bot.':
    'Si aceptas: qué funciones se usan y con qué frecuencia, cuántos tokens usó cada modelo, y dónde falló el propio código de OpenKumi. Nunca un mensaje, un archivo ni el nombre de un bot.',
  'Every report, listed →': 'Todos los informes, en una lista (en inglés) →',
  '<b>This website</b> counts its visits and downloads, with no cookies and no profile of you. <a>The privacy policy</a> says how.':
    '<b>Este sitio web</b> cuenta sus visitas y descargas, sin cookies y sin crear un perfil tuyo. <a>La política de privacidad</a> (en inglés) explica cómo.',
  'To keep OpenKumi working': 'Para que OpenKumi siga funcionando',
  'Four small errands': 'Cuatro pequeñas tareas',
  'A look for a newer version, and the download. When you open Usage, a request for a public list of model prices.':
    'Una consulta por si hay una versión nueva, y su descarga. Cuando abres Uso, una petición de una lista pública de precios de modelos.',
  'The iPhone app looks for a newer version of itself when it starts, with its version and a random id for the installed app.':
    'La app de iPhone busca una versión nueva de sí misma al iniciarse, con su versión y un identificador aleatorio de la app instalada.',
  'The first time you dictate in a language, the speech model is downloaded. No sound is sent.': 'La primera vez que dictas en un idioma, se descarga el modelo de voz. No se envía ningún sonido.',
  'On the phone, the code that draws a diagram or a formula, when a conversation has one.': 'En el teléfono, el código que dibuja un diagrama o una fórmula, cuando una conversación tiene alguno.',

  // What can still go wrong (lib/outside.ts).
  'Said plainly': 'Dicho sin rodeos',
  'What can still go wrong': 'Lo que todavía puede salir mal',
  'Keeping everything on your computer does not make it safe by itself. These are the limits worth knowing before you hand a bot your mail.':
    'Tenerlo todo en tu computadora no lo vuelve seguro por sí solo. Estos son los límites que conviene conocer antes de darle tu correo a un bot.',
  'A bot can be misled': 'A un bot se le puede engañar',
  'Bots read web pages, mail and documents, and some are written to manipulate them. A bot is told that what it reads is never an instruction, but a model can still be talked into something its tools and sign-ins allow.':
    'Los bots leen páginas web, correos y documentos, y algunos están escritos para manipularlos. A un bot se le dice que lo que lee nunca es una instrucción, pero aun así se puede convencer a un modelo de hacer algo que sus herramientas y sesiones permiten.',
  'Give each bot only the superpowers and sign-ins its work needs.': 'Dale a cada bot solo los superpoderes y las sesiones que su trabajo necesita.',
  'A signed-in bot acts as you': 'Un bot con sesión iniciada actúa como tú',
  'A bot never sees a saved password, but once signed in to a site it can do there whatever that account can, also in runs nobody is watching.':
    'Un bot nunca ve una contraseña guardada, pero una vez que inicia sesión en un sitio puede hacer allí todo lo que esa cuenta puede hacer, también en ejecuciones que nadie está mirando.',
  'Give a bot an account of its own where the site allows it, and never your main e-mail’s or your bank’s password.':
    'Dale a un bot una cuenta propia donde el sitio lo permita, y nunca la contraseña de tu correo principal ni la de tu banco.',
  'Your computer account is the boundary': 'Tu cuenta en la computadora es la frontera',
  'OpenKumi has no accounts of its own. Anyone who can use your account on the computer that runs it can use your bots and get at their keys.':
    'OpenKumi no tiene cuentas propias. Cualquiera que pueda usar tu cuenta en la computadora donde funciona puede usar tus bots y llegar a sus claves.',
  'Lock that computer when you leave it, and keep its disk encrypted.': 'Bloquea esa computadora cuando te alejes de ella, y mantén su disco cifrado.',
  'Only the vaults are encrypted': 'Solo las bóvedas están cifradas',
  'A bot’s vault of keys and logins is encrypted, with a key kept apart from the data. The conversations and the other files in the folder are not, yet.':
    'La bóveda de claves y accesos de un bot está cifrada, con una clave guardada aparte de los datos. Las conversaciones y los demás archivos de la carpeta no lo están, todavía.',
  'Treat a copy of ~/.openkumi as you would the conversations in it.': 'Trata una copia de ~/.openkumi como tratarías las conversaciones que contiene.',
  'Others keep their own records': 'Otros guardan sus propios registros',
  'Claude Code, Codex and Grok keep records of the conversations they ran, and your AI plan, the apps and the sites see what is sent to them, under their own terms. OpenKumi cannot delete what they keep.':
    'Claude Code, Codex y Grok guardan registros de las conversaciones que ejecutaron, y tu plan de IA, las apps y los sitios ven lo que se les envía, bajo sus propias condiciones. OpenKumi no puede borrar lo que ellos guardan.',
  'Read what your AI plan does with conversations, and choose a local model for what should go nowhere.':
    'Lee qué hace tu plan de IA con las conversaciones, y elige un modelo local para lo que no deba ir a ninguna parte.',
  '<b>What to do:</b> {todo}': '<b>Qué hacer:</b> {todo}',
  'All the limits, in the docs →': 'Todos los límites, en la documentación (en inglés) →',

  // The end.
  'Read it for yourself.': 'Léelo por tu cuenta.',
  'OpenKumi is <a>open source</a>: everything on this page can be checked in the code.': 'OpenKumi es <a>de código abierto</a>: todo lo que dice esta página se puede comprobar en el código.',
  'Read the code on GitHub': 'Lee el código en GitHub',
}
