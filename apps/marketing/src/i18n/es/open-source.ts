// The Spanish of the open-source page (pages/[...lang]/open-source/), its Markdown version and its
// words (lib/open-source.ts). The MIT License is explained, not translated: each term says what
// the English says. Links to pages in every language go to their Spanish (/es/…).
export const es: Record<string, string> = {
  // What the page is.
  'OpenKumi is open source. Here’s what that means for you': 'OpenKumi es de código abierto. Esto es lo que significa para ti',
  'OpenKumi is free and open source under the MIT License. What that lets you do at home, at work or in a product, and where the code is on GitHub.':
    'OpenKumi es gratis y de código abierto bajo la licencia MIT. Lo que eso te permite hacer en casa, en el trabajo o en un producto, y dónde está el código en GitHub.',
  'You may use OpenKumi, change it, share it and sell it, at home or at work, as long as its copyright line and license go with every copy. All of it is on GitHub. The license covers OpenKumi itself: the AI plan your bots run on and the services they sign in to keep their own terms.':
    'Puedes usar OpenKumi, cambiarlo, compartirlo y venderlo, en casa o en el trabajo, siempre que su línea de copyright y su licencia vayan con cada copia. Todo está en GitHub. La licencia cubre OpenKumi en sí: el plan de IA con el que funcionan tus bots y los servicios en los que inician sesión mantienen sus propios términos.',

  // The top of the page.
  '{name} is <under>open source.</under>': '{name} es de <under>código abierto.</under>',
  'Here’s what that means for you.': 'Esto es lo que significa para ti.',
  'Read the code on GitHub': 'Lee el código en GitHub',
  'Read the license': 'Lee la licencia',
  'Under the MIT License, at <a>{repository}</a>.': 'Bajo la licencia MIT, en <a>{repository}</a>.',

  // The license in plain words.
  'In plain words': 'En palabras sencillas',
  'What the MIT License says': 'Lo que dice la licencia MIT',
  'You may': 'Puedes',
  'Use OpenKumi for anything, at home or at work. Read and change the code, copy it and give it away, sell it or ship it inside something you sell, and put your own version under other terms.':
    'Usar OpenKumi para lo que quieras, en casa o en el trabajo. Leer y cambiar el código, copiarlo y regalarlo, venderlo o incluirlo dentro de algo que vendas, y poner tu propia versión bajo otros términos.',
  'You must': 'Debes',
  'Keep the copyright line and the license text with every copy, and with any large part of the code you take. The line is **Copyright (c) 2026 Juan Cruz Martinez**, who makes OpenKumi.':
    'Mantener la línea de copyright y el texto de la licencia con cada copia, y con cualquier parte grande del código que tomes. La línea es **Copyright (c) 2026 Juan Cruz Martinez**, que es quien hace OpenKumi.',
  'You get no warranty': 'No tienes garantía',
  'OpenKumi comes “as is”: if something goes wrong, those who made it are not liable for it. It is also an alpha, so expect rough edges.':
    'OpenKumi se ofrece “tal cual”: si algo sale mal, quienes lo hicieron no son responsables de ello. Además es una versión alfa, así que espera detalles sin pulir.',
  'That is all of it: no fee, no registration, no limit on people or computers, and no duty to publish what you change. The [Open Source Initiative](https://opensource.org/license/mit) approves the MIT License, and this is a plain reading of it, not legal advice. For a decision that matters to your business, read [the license]({license}) itself, or ask a lawyer.':
    'Eso es todo: sin pagos, sin registro, sin límite de personas ni de computadoras, y sin obligación de publicar lo que cambies. La [Open Source Initiative](https://opensource.org/license/mit) aprueba la licencia MIT, y esto es una lectura sencilla de ella, no asesoría legal. Para una decisión que importe a tu negocio, lee [el texto de la licencia]({license}) (en inglés), o consulta a un abogado.',

  // What it means, by who is asking.
  'For you': 'Para ti',
  'What it means for you': 'Lo que significa para ti',
  'At home': 'En casa',
  'Free, with nothing to sign up for': 'Gratis, sin registrarte en nada',
  'There is no price, no paid version, no OpenKumi account and no OpenKumi cloud. You install it, and your bots live on your computer.':
    'No cuesta nada, y no hay versión de pago, ni cuenta de OpenKumi, ni nube de OpenKumi. Lo instalas, y tus bots viven en tu computadora.',
  'What can cost money is the model your bots think with: a Claude, ChatGPT or Grok plan you already have, an API key, or nothing at all with a local model in Ollama or LM Studio.':
    'Lo que puede costar dinero es el modelo con el que piensan tus bots: un plan de Claude, ChatGPT o Grok que ya tienes, una clave de API, o nada en absoluto con un modelo local en Ollama o LM Studio.',
  'Set up your first bot': 'Configura tu primer bot',
  'At work': 'En el trabajo',
  'Allowed, with no fee or license key': 'Permitido, sin pagos ni claves de licencia',
  'A business may install OpenKumi on as many computers as it wants, for as many people. What to check is outside OpenKumi’s license:':
    'Una empresa puede instalar OpenKumi en todas las computadoras que quiera, para todas las personas que quiera. Lo que hay que revisar está fuera de la licencia de OpenKumi:',
  '**Your AI plan’s terms.** What a plan allows at work is for its provider to say, and OpenKumi does not change it.':
    '**Los términos de tu plan de IA.** Lo que un plan permite en el trabajo lo decide su proveedor, y OpenKumi no lo cambia.',
  '**Who shares a plan.** Everyone’s bots on one computer run on what that computer is signed in to: the same plans, and the same limits.':
    '**Quién comparte un plan.** Los bots de todos en una misma computadora funcionan con aquello en lo que esa computadora tiene la sesión iniciada: los mismos planes y los mismos límites.',
  '**Where the data goes.** A bot’s conversation goes to the AI provider its owner chose, and a superpower talks to the service it is for.':
    '**Adónde van los datos.** La conversación de un bot va al proveedor de IA que eligió su dueño, y un superpoder habla con el servicio para el que es.',
  'In your own product': 'En tu propio producto',
  'Change it, sell it, ship your own': 'Cámbialo, véndelo, lanza el tuyo',
  'Build a product on OpenKumi, sell setting it up or looking after it, or offer a changed version, open or closed. The copyright line and the license go with what you ship: in its files, and in its About window, for example.':
    'Crea un producto sobre OpenKumi, vende su instalación o su mantenimiento, u ofrece una versión cambiada, abierta o cerrada. La línea de copyright y la licencia van con lo que distribuyas: en sus archivos y en su ventana “Acerca de”, por ejemplo.',
  'Give your version a name of its own: the license is about the code, and says nothing about names. And point it at your own services, since a build made from the repository still takes its updates, usage reports and Google sign-in from OpenKumi’s.':
    'Dale a tu versión un nombre propio: la licencia trata del código, y no dice nada de nombres. Y conéctala a tus propios servicios, porque una compilación hecha desde el repositorio sigue usando los de OpenKumi para las actualizaciones, los informes de uso y el inicio de sesión con Google.',
  'Shipping a build of your own': 'Distribuir una compilación propia',
  'As a contributor': 'Si colaboras',
  'Send a change': 'Envía un cambio',
  'Issues and pull requests are welcome. What you send is shared under the same MIT License: [GitHub’s terms]({terms}) say so for any repository with a license, and there is nothing else to sign.':
    'Se aceptan incidencias y pull requests. Lo que envíes se comparte bajo la misma licencia MIT: [los términos de GitHub]({terms}) lo dicen para cualquier repositorio con licencia, y no hay nada más que firmar.',
  'A change reaches `main` only through a pull request, once the **Run the tests** check has passed, and every commit in it has to be signed. A security problem is reported privately, on the [security page]({security}), not in a public issue.':
    'Un cambio llega a `main` solo por pull request, una vez que pasa la comprobación **Run the tests**, y cada commit que contiene tiene que estar firmado. Un problema de seguridad se informa en privado, en la [página de seguridad]({security}), no en una incidencia pública.',
  'Working on OpenKumi': 'Trabajar en OpenKumi',

  // What is in the code.
  'On GitHub': 'En GitHub',
  'What is in the code': 'Qué hay en el código',
  'All of {name} is in one repository, <a>{repository}</a>.': 'Todo {name} está en un solo repositorio, <a>{repository}</a>.',
  'All of {name} is in one repository, {address}:': 'Todo {name} está en un solo repositorio, {address}:',
  Folder: 'Carpeta',
  'What it is': 'Qué es',
  'The desktop app, for Mac, Windows and Linux.': 'La app de escritorio, para Mac, Windows y Linux.',
  'The server that runs your bots: their conversations, memory, browser, superpowers and automations.':
    'El servidor que hace funcionar tus bots: sus conversaciones, memoria, navegador, superpoderes y automatizaciones.',
  'What you see in the desktop app’s window.': 'Lo que ves en la ventana de la app de escritorio.',
  'The iPhone app.': 'La app de iPhone.',
  'Dictation on a Mac and an iPhone, written down on the device itself.': 'El dictado en Mac y en iPhone, que se pasa a texto en el propio dispositivo.',
  'The documentation at docs.openkumi.ai.': 'La documentación de docs.openkumi.ai (en inglés).',
  'This website, this page included.': 'Este sitio web, incluida esta página.',
  Releases: 'Versiones',
  'Every version’s installers and server archives. GitHub builds them from the code at that version’s tag, following `.github/workflows/release.yml`, and the Mac app is signed and then notarized by Apple.':
    'Los instaladores y los archivos comprimidos del servidor de cada versión. GitHub los compila a partir del código en la etiqueta de esa versión, siguiendo `.github/workflows/release.yml`, y la app de Mac se firma y después Apple la notariza.',
  Issues: 'Incidencias',
  'Where problems are reported and ideas asked for, and answered in the open.': 'Donde se informa de problemas y se proponen ideas, y donde se responden a la vista de todos.',
  Security: 'Seguridad',
  'Where a security problem is reported privately, rather than in a public issue.': 'Donde se informa en privado de un problema de seguridad, en lugar de en una incidencia pública.',

  // Run it from the source.
  'Run it from the source': 'Ejecútalo desde el código fuente',
  'You do not need to build {name} to use it: the installers are the same code. To read it, change it or try a change:':
    'No necesitas compilar {name} para usarlo: los instaladores son el mismo código. Para leerlo, cambiarlo o probar un cambio:',
  'It needs Node.js 22.18 or later, and Xcode’s command line tools on a Mac.': 'Necesita Node.js 22.18 o posterior y, en Mac, las herramientas de línea de comandos de Xcode.',
  'It keeps its data in `~/.openkumi-dev` and listens on port 4417, apart from an OpenKumi installed on the same computer.':
    'Guarda sus datos en `~/.openkumi-dev` y escucha en el puerto 4417, sin mezclarse con un OpenKumi instalado en la misma computadora.',
  'It sends no usage reports and does not ask to, unless `OPENKUMI_TELEMETRY_URL` names a place of your own to send them to.':
    'No envía informes de uso ni pide enviarlos, a menos que `OPENKUMI_TELEMETRY_URL` indique un lugar tuyo al que enviarlos.',
  'Signing in with a Google Account, for Gmail, Google Calendar and the other Google superpowers, needs a Google client of your own: the released app’s is not in the repository.':
    'Iniciar sesión con una cuenta de Google, para Gmail, Google Calendar y los demás superpoderes de Google, necesita un cliente de Google propio: el de la app publicada no está en el repositorio.',
  'Working on OpenKumi: the tests, and how a release is made': 'Trabajar en OpenKumi: las pruebas y cómo se hace una versión',
  'A few files in the repository keep the license they came with: the list of mail servers the Email superpower reads (`apps/server/src/mail/ispdb.json`) comes from Mozilla’s ISPDB, under the Mozilla Public License 2.0, and says so. And OpenKumi is built on other people’s open-source work, such as Electron, React and Expo, each under its own license.':
    'Algunos archivos del repositorio conservan la licencia con la que llegaron: la lista de servidores de correo que lee el superpoder Email (`apps/server/src/mail/ispdb.json`) viene de la ISPDB de Mozilla, bajo la Mozilla Public License 2.0, y así lo indica. Y OpenKumi está hecho sobre el trabajo de código abierto de otras personas, como Electron, React y Expo, cada uno bajo su propia licencia.',

  // Questions.
  Questions: 'Preguntas',
  'Is OpenKumi free?': '¿OpenKumi es gratis?',
  'Yes. There is no price, no paid version, no account to make and no OpenKumi cloud. What can cost money is the model your bots think with: a Claude, ChatGPT or Grok plan you already have, an API key, or nothing at all with a local model in Ollama or LM Studio.':
    'Sí. No cuesta nada, y no hay versión de pago, ni cuenta que crear, ni nube de OpenKumi. Lo que puede costar dinero es el modelo con el que piensan tus bots: un plan de Claude, ChatGPT o Grok que ya tienes, una clave de API, o nada en absoluto con un modelo local en Ollama o LM Studio.',
  'Can I use OpenKumi for my business?': '¿Puedo usar OpenKumi en mi negocio?',
  'Yes. The MIT License allows commercial use, with no fee, no license key and no limit on people or computers. What to check is outside OpenKumi: your AI plan’s terms for work use, and your company’s rules on which services may see its data.':
    'Sí. La licencia MIT permite el uso comercial, sin pagos, sin clave de licencia y sin límite de personas ni de computadoras. Lo que hay que revisar está fuera de OpenKumi: los términos de tu plan de IA para el uso en el trabajo, y las normas de tu empresa sobre qué servicios pueden ver sus datos.',
  'Do I have to publish my changes?': '¿Tengo que publicar mis cambios?',
  'No. The MIT License does not ask for that. You may keep a changed version to yourself, or ship it as a closed product. Only the copyright line and the license have to go with it.':
    'No. La licencia MIT no lo pide. Puedes quedarte una versión cambiada para ti, o distribuirla como un producto cerrado. Solo la línea de copyright y la licencia tienen que ir con ella.',
  'Is the iPhone app open source too?': '¿La app de iPhone también es de código abierto?',
  'Yes. Its source is in the same repository, in `apps/mobile`, under the same license. The app itself is a public beta on TestFlight. To build and install your own copy you need an Apple developer account.':
    'Sí. Su código está en el mismo repositorio, en `apps/mobile`, bajo la misma licencia. La app en sí es una beta pública en TestFlight. Para compilar e instalar tu propia copia necesitas una cuenta de desarrollador de Apple.',
  'Does open source mean my bots’ data is public?': '¿Que sea de código abierto significa que los datos de mis bots son públicos?',
  'No. The code is public, and what your bots keep is not: their memory, conversations and files are plain files on the computer that runs them. What leaves that computer, and to whom, is on [Where your data goes](/your-data), and the code is there to check it against.':
    'No. El código es público, y lo que guardan tus bots no: su memoria, sus conversaciones y sus archivos son archivos normales en la computadora que los ejecuta. Qué sale de esa computadora, y a quién va, está en [Adónde van tus datos](/es/your-data), y el código está ahí para comprobarlo.',
  'Is there a warranty, or support?': '¿Hay garantía o soporte?',
  'No warranty: the license gives OpenKumi “as is”, and it is still an alpha. Help is the [documentation](https://docs.openkumi.ai) and the [issues on GitHub]({issues}), where problems are reported and answered in the open.':
    'Sin garantía: la licencia ofrece OpenKumi “tal cual”, y todavía es una versión alfa. La ayuda está en la [documentación](https://docs.openkumi.ai) (en inglés) y en las [incidencias de GitHub]({issues}), donde los problemas se informan y se responden a la vista de todos.',
  'Who makes OpenKumi?': '¿Quién hace OpenKumi?',
  'Juan Cruz Martinez, whose name is on the copyright line. Anyone can report a problem or send a change on GitHub.':
    'Juan Cruz Martinez, cuyo nombre está en la línea de copyright. Cualquiera puede informar de un problema o enviar un cambio en GitHub.',

  // The end of the page.
  'Read it for yourself.': 'Léelo por tu cuenta.',
  'Every line of {name} is on GitHub, under the MIT License.': 'Cada línea de {name} está en GitHub, bajo la licencia MIT.',

  // The Markdown version.
  'This page: {address}': 'Esta página: {address}',
  'License: MIT, {address}': 'Licencia: MIT, {address}',
  'Source: {address}': 'Código fuente: {address}',
}
