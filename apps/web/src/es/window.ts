// The Spanish of part of the desktop window's text (see index.ts).
import type { Translations } from '@openkumi/shared/i18n'

export const es: Translations = {
  // App.tsx
  'Menu': 'Menú',
  'Create a bot to get started.': 'Crea un bot para empezar.',

  // BrowserPane.tsx
  'The page {name}': 'La página {name}',
  'Loading page': 'Cargando la página',
  'Tap a field above, then type here': 'Toca un campo de arriba y escribe aquí',
  'Text to type into the page': 'Texto para escribir en la página',
  'Backspace': 'Retroceso',
  'Type it': 'Escribirlo',
  'The password is kept encrypted, and the bot never sees it.': 'La contraseña se guarda cifrada, y el bot nunca la ve.',
  'User name of the login': 'Nombre de usuario del acceso',
  'User name': 'Nombre de usuario',
  'Not now': 'Ahora no',
  'Update': 'Actualizar',
  'Save login': 'Guardar acceso',
  'You have control.': 'Tienes el control.',
  '{request}, then hand back to {name}.': '{request}; luego devuélvele el control a {name}.',
  '{name} can’t act here until you hand it back.': '{name} no puede actuar aquí hasta que le devuelvas el control.',
  'Hand back': 'Devolver el control',
  '{name} needs you:': '{name} te necesita:',
  'Take control here': 'Tomar el control aquí',
  'Take control': 'Tomar el control',
  'You have control on another device.': 'Tienes el control en otro dispositivo.',
  '{name} has control.': '{name} tiene el control.',
  '{name}’s browser': 'Navegador de {name}',
  'Back': 'Atrás',
  'Reload': 'Recargar',
  'Search or enter address': 'Busca o escribe una dirección',
  'Address': 'Dirección',
  'Picture in picture': 'Imagen en imagen',
  'Leave full screen': 'Salir de pantalla completa',
  'Full screen': 'Pantalla completa',
  'Hide browser': 'Ocultar el navegador',
  'New tab': 'Pestaña nueva',
  'Close tab': 'Cerrar pestaña',
  'Opening {name}’s browser': 'Abriendo el navegador de {name}',
  'Open browser': 'Abrir el navegador',
  '{name}’s browser, {session}': 'Navegador de {name}, {session}',
  'Beside the chat': 'Junto al chat',
  'Dock beside the chat': 'Acoplar junto al chat',
  'Close': 'Cerrar',
  'Close picture in picture': 'Cerrar imagen en imagen',

  // Updates.tsx
  'just now': 'hace un momento',
  '{minutes} min ago': 'hace {minutes} min',
  '{hours} h ago': 'hace {hours} h',
  '{days} days ago': 'hace {days} días',
  'OpenKumi {version} is downloaded there, and the app restarts into it once {count, plural, one {# bot is} other {# bots are}} done working.':
    'OpenKumi {version} ya está descargado allí, y la app se reinicia en esa versión cuando {count, plural, one {# bot termine} other {# bots terminen}} de trabajar.',
  'OpenKumi {version} is downloaded there. The app is restarting into it.': 'OpenKumi {version} ya está descargado allí. La app se está reiniciando en esa versión.',
  'OpenKumi {version} is in place, and starts once {count, plural, one {# bot is} other {# bots are}} done working.':
    'OpenKumi {version} ya está instalado, y se inicia cuando {count, plural, one {# bot termine} other {# bots terminen}} de trabajar.',
  'OpenKumi {version} is in place and is starting.': 'OpenKumi {version} ya está instalado y se está iniciando.',
  'It was started outside this app, so it is updated on its own. {how}': 'Se inició fuera de esta app, así que se actualiza por separado. {how}',
  '{name} did not answer.': '{name} no respondió.',
  'This is the newest version. Looked {when}.': 'Es la versión más reciente. Se comprobó {when}.',
  'Looks for a newer version by itself, and downloads it in the background.': 'Busca sola una versión más reciente y la descarga en segundo plano.',
  'Looking for a newer version…': 'Buscando una versión más reciente…',
  'Downloading OpenKumi {version}… {progress}%': 'Descargando OpenKumi {version}… {progress}%',
  'OpenKumi {version} is downloaded. It takes this version’s place when you restart the app, or the next time you quit it.':
    'OpenKumi {version} ya está descargado. Reemplaza a esta versión cuando reinicies la app, o la próxima vez que la cierres.',
  'This copy of the app does not update itself: it runs from the repository, or was installed in a way the system looks after.':
    'Esta copia de la app no se actualiza sola: se ejecuta desde el repositorio, o se instaló de una forma que gestiona el sistema.',
  'It is part of the desktop app on that computer, and is updated with the app.': 'Es parte de la app de escritorio de esa computadora, y se actualiza con la app.',
  'It runs from its source, and is updated there with git.': 'Se ejecuta desde su código fuente, y se actualiza allí con git.',
  'It was installed on its own, and keeps itself up to date.': 'Se instaló por separado, y se mantiene al día solo.',
  'It is part of the desktop app on that computer. Updating it has that app restart into the new version once no bot there is working.':
    'Es parte de la app de escritorio de esa computadora. Al actualizarlo, esa app se reinicia en la nueva versión cuando ningún bot está trabajando allí.',
  'This app': 'Esta app',
  'Restart to update': 'Reiniciar para actualizar',
  'Check for updates': 'Buscar actualizaciones',
  'This computer': 'Esta computadora',
  'The environment': 'El entorno',
  'Downloading OpenKumi {version}…': 'Descargando OpenKumi {version}…',
  'OpenKumi {version} is out.': 'OpenKumi {version} ya está disponible.',
  'Updates': 'Actualizaciones',
  'OpenKumi on this computer': 'OpenKumi en esta computadora',
  '{count, plural, one {# bot is} other {# bots are}} working {where, select, app {on that computer} other {there}}. Starting the new version now stops them; what they have done so far is kept. Start it now?':
    '{count, plural, one {# bot está} other {# bots están}} trabajando {where, select, app {en esa computadora} other {allí}}. Iniciar la nueva versión ahora detiene su trabajo; lo hecho hasta ahora se conserva. ¿Iniciarla ya?',
  'Start it now': 'Iniciarla ya',
  'Update by itself': 'Actualizarse solo',
  'It fetches a new version when one is out, and starts it once no bot is working. Off, it only updates when you ask.':
    'Descarga una versión nueva cuando sale, y la inicia cuando ningún bot está trabajando. Desactivado, solo se actualiza cuando lo pides.',
  '{about} OpenKumi on this computer comes with it.': '{about} OpenKumi en esta computadora viene incluido.',
  'Downloaded. Restarting the app puts it in place, and stops the bots at work on this computer for that moment.':
    'Descargada. Al reiniciar la app se instala, y los bots que trabajan en esta computadora se detienen durante ese momento.',
  'Asking…': 'Preguntando…',
  'Not asked yet.': 'Aún no se ha preguntado.',
  'Not reachable right now.': 'No se puede contactar ahora mismo.',
  'No longer lets this computer in.': 'Ya no deja entrar a esta computadora.',
  'Runs a newer OpenKumi than this app can work with. Update this app.': 'Usa un OpenKumi más nuevo del que esta app admite. Actualiza esta app.',
  'Runs an older OpenKumi, which this app cannot work with until it is updated.': 'Usa un OpenKumi más antiguo, con el que esta app no puede funcionar hasta que se actualice.',
  'Runs an OpenKumi this app cannot work with, and that cannot be updated from here. Update it on that computer.':
    'Usa un OpenKumi con el que esta app no puede funcionar, y que no se puede actualizar desde aquí. Actualízalo en esa computadora.',
  'Did not say how it stands with its updates.': 'No dijo cómo van sus actualizaciones.',
  'It was installed on its own. Updating fetches the new version and starts it once no bot there is working.':
    'Se instaló por separado. Al actualizar, se descarga la nueva versión y se inicia cuando ningún bot está trabajando allí.',
  'Update: {what}': 'Actualizar: {what}',
  '{count, plural, one {# bot is} other {# bots are}} working on {name}. Starting the new version now stops them; what they have done so far is kept. Start it now?':
    '{count, plural, one {# bot está} other {# bots están}} trabajando en {name}. Iniciar la nueva versión ahora detiene su trabajo; lo hecho hasta ahora se conserva. ¿Iniciarla ya?',
  'Update {count}': 'Actualizar {count}',
  'Pick what to update. A server waits until its bots are done, then restarts into the new version. This app restarts last.':
    'Elige qué actualizar. Un servidor espera a que sus bots terminen y luego se reinicia en la nueva versión. Esta app se reinicia al final.',
  'A new version waits until the bots are done. Start now does not wait for them; what they have done so far is kept.':
    'Una versión nueva espera a que los bots terminen. “Iniciar ya” no los espera; lo hecho hasta ahora se conserva.',
  'Asked. Each one goes on by itself from here, and this window can be closed.': 'Preguntado. Cada uno sigue solo desde aquí, y puedes cerrar esta ventana.',
  'Nothing to update right now.': 'Nada que actualizar por ahora.',
  'What there is to update': 'Lo que hay para actualizar',
  'Up to date': 'Al día',
  'Start now': 'Iniciar ya',
  'Asked {when}.': 'Se preguntó {when}.',
  'Asking the servers…': 'Preguntando a los servidores…',
  'Check again': 'Volver a comprobar',
  'Cancel': 'Cancelar',
  'Updating…': 'Actualizando…',

  // Welcome.tsx
  'Run them on this computer': 'Ejecutarlos en esta computadora',
  'OpenKumi starts here, and your bots, their memory and their browsers stay on this computer.':
    'OpenKumi se inicia aquí, y tus bots, su memoria y sus navegadores se quedan en esta computadora.',
  'Connect to another computer': 'Conectarte a otra computadora',
  'Your bots run on it. Pair with the code it shows in its settings.': 'Tus bots se ejecutan en ella. Vincúlala con el código que muestra en sus ajustes.',
  'This computer is set to reduce motion, so they keep still. Click one for a new outfit.':
    'Esta computadora tiene activado reducir movimiento, así que se quedan quietos. Haz clic en uno para cambiarle la ropa.',
  'Click one for a new outfit': 'Haz clic en uno para cambiarle la ropa',
  'Welcome to OpenKumi <badge>Alpha</badge>': 'Te damos la bienvenida a OpenKumi <badge>Alfa</badge>',
  'Your own crew<br/>of AI bots': 'Tu propio equipo<br/>de bots de IA',
  'They get things done for you, each with its own memory and its own browser. Run them on this computer, or on another one of yours and work with them from here.':
    'Hacen cosas por ti, cada uno con su propia memoria y su propio navegador. Ejecútalos en esta computadora, o en otra tuya, y trabaja con ellos desde aquí.',
  'Get started': 'Para empezar',
  'Report a problem': 'Informar de un problema',
  'Your bots run on it, and you work with them from here.': 'Tus bots se ejecutan en ella, y tú trabajas con ellos desde aquí.',
  'Pair with it': 'Vincularla',
  'What should we call you?': '¿Cómo te llamamos?',
  'Your bots, and everything they keep, go under this name on this computer. Someone else here can have bots of their own beside yours later.':
    'Tus bots, y todo lo que guardan, van con este nombre en esta computadora. Más adelante, otra persona puede tener aquí sus propios bots junto a los tuyos.',
  'Your name here': 'Tu nombre aquí',
  'Name': 'Nombre',
  'Small letters, digits and dashes. It can be changed later, in Settings under Environments.':
    'Minúsculas, números y guiones. Puedes cambiarlo más adelante, en Ajustes, en Entornos.',
  'such as ana': 'por ejemplo, ana',
  'Starting…': 'Iniciando…',
  'Start OpenKumi here': 'Iniciar OpenKumi aquí',
  'Your bots run on this computer, and only while OpenKumi is open on it.': 'Tus bots se ejecutan en esta computadora, y solo mientras OpenKumi está abierto en ella.',

  // LoginItem.tsx
  'FileVault is on, so after a restart it opens once someone logs in to this Mac.':
    'FileVault está activado, así que tras un reinicio se abre cuando alguien inicia sesión en esta Mac.',
  'This Mac doesn’t log in by itself, so after a restart it opens once someone logs in.':
    'Esta Mac no inicia sesión sola, así que tras un reinicio se abre cuando alguien inicia sesión.',
  'When you log in to {computer}': 'Cuando inicias sesión en {computer}',
  'Open OpenKumi': 'Abrir OpenKumi',
  'It opens with its window put away, and your bots carry on.': 'Se abre con la ventana guardada, y tus bots siguen trabajando.',
  'Don’t open it': 'No abrirlo',
  'Your bots stop when you quit OpenKumi or restart this computer, until you open it again.':
    'Tus bots se detienen cuando sales de OpenKumi o reinicias esta computadora, hasta que lo vuelvas a abrir.',
  'You can change this in Settings › Environments, here or from another computer.': 'Puedes cambiarlo en Ajustes › Entornos, aquí o desde otra computadora.',
  'Keep your crew working after a restart?': '¿Que tu equipo siga trabajando tras un reinicio?',
  'Your bots run on {computer}, and only while OpenKumi is open on it.': 'Tus bots se ejecutan en {computer}, y solo mientras OpenKumi está abierto en ella.',
  'Only the installed app can open at login. This copy runs from its code.':
    'Solo la app instalada puede abrirse al iniciar sesión. Esta copia se ejecuta desde su código.',
  'Switched off in System Settings › General › Login Items. Switch it on there.':
    'Desactivado en Ajustes del Sistema › General › Ítems de inicio de sesión. Actívalo allí.',
  'Your bots here were started outside this app, so they don’t wait for it to open.':
    'Tus bots de aquí se iniciaron fuera de esta app, así que no esperan a que se abra.',
  'Open at login': 'Abrir al iniciar sesión',
  'When you log in to {computer}, OpenKumi opens with its window put away, and your bots carry on.':
    'Cuando inicias sesión en {computer}, OpenKumi se abre con la ventana guardada, y tus bots siguen trabajando.',
  'Open Login Items': 'Abrir Ítems de inicio de sesión',
  'When someone logs in to {name}, OpenKumi opens there, and your bots carry on.':
    'Cuando alguien inicia sesión en {name}, OpenKumi se abre allí, y tus bots siguen trabajando.',
  '{name} runs an older OpenKumi. Update it to change this from here.': '{name} usa un OpenKumi anterior. Actualízalo para cambiar esto desde aquí.',
  '{name} didn’t answer just now. Look again in a moment.': '{name} no respondió hace un momento. Vuelve a mirar en un rato.',
  'OpenKumi runs as a service there, so it starts whenever someone logs in to {name}.':
    'OpenKumi funciona allí como servicio, así que se inicia cada vez que alguien inicia sesión en {name}.',
  'OpenKumi was started by hand there. “openkumi service install” on {name} keeps it running, also after a restart.':
    'OpenKumi se inició a mano allí. “openkumi service install” en {name} lo mantiene en marcha, también tras un reinicio.',
  'OpenKumi there runs from its code, so it can’t open at login.': 'OpenKumi allí se ejecuta desde su código, así que no puede abrirse al iniciar sesión.',
  'OpenKumi there has only just started. Look again in a moment.': 'OpenKumi acaba de iniciarse allí. Vuelve a mirar en un momento.',
  'Switched off in System Settings on {name}. Only that Mac can switch it on again.':
    'Desactivado en Ajustes del Sistema en {name}. Solo esa Mac puede volver a activarlo.',
  'FileVault is on there, so after a restart someone has to log in first.': 'FileVault está activado allí, así que tras un reinicio alguien tiene que iniciar sesión primero.',
  '{name} doesn’t log in by itself, so after a restart someone has to log in first.': '{name} no inicia sesión sola, así que tras un reinicio alguien tiene que iniciar sesión primero.',
  'Always': 'Siempre',
  'Open at login on {name}': 'Abrir al iniciar sesión en {name}',

  // PdfPages.tsx
  'This PDF is locked with a password, so it cannot be shown here. Download it to open it.':
    'Este PDF está protegido con contraseña, así que no se puede mostrar aquí. Descárgalo para abrirlo.',
  'This PDF could not be shown: {reason}': 'No se pudo mostrar este PDF: {reason}',
  'Hide the pages on the side': 'Ocultar las páginas del lateral',
  'Show the pages on the side': 'Mostrar las páginas en el lateral',
  'Pages on the side': 'Páginas en el lateral',
  'Page {number} of {pages}': 'Página {number} de {pages}',
  'Page': 'Página',
  'Find in the PDF': 'Buscar en el PDF',
  'Find in PDF': 'Buscar en el PDF',
  '{current} of {total}': '{current} de {total}',
  'no matches found::None': 'Ninguna',
  'Previous match (⇧↩)': 'Coincidencia anterior (⇧↩)',
  'Previous match': 'Coincidencia anterior',
  'Next match (↩)': 'Coincidencia siguiente (↩)',
  'Next match': 'Coincidencia siguiente',
  'Smaller': 'Más pequeño',
  'Zoom out': 'Alejar',
  'Fit the width': 'Ajustar al ancho',
  'Fit width': 'Ajustar al ancho',
  'Larger': 'Más grande',
  'Zoom in': 'Acercar',
  'Pages': 'Páginas',
  'Loading…': 'Cargando…',
  'Page {number}': 'Página {number}',

  // Preview.tsx
  'The words {name} gets when it opens this PDF, as its read_file tool gives them. Pictures, signatures and the layout of tables are not in it.':
    'Las palabras que {name} recibe al abrir este PDF, tal como se las da su herramienta read_file. No incluyen imágenes, firmas ni la disposición de las tablas.',
  'This file is empty. Edit it to write something.': 'Este archivo está vacío. Edítalo para escribir algo.',
  '{count, plural, one {{shown} row} other {{shown} rows}}': '{count, plural, one {{shown} fila} other {{shown} filas}}',
  '{count, plural, one {{shown} column} other {{shown} columns}}': '{count, plural, one {{shown} columna} other {{shown} columnas}}',
  'tab-separated': 'separado por tabulaciones',
  'comma-separated': 'separado por comas',
  'showing the first {count} rows': 'se muestran las primeras {count} filas',
  'showing the first {count} columns': 'se muestran las primeras {count} columnas',
  'Row': 'Fila',
  'This recording could not be played here. Download it to play it.': 'Esta grabación no se pudo reproducir aquí. Descárgala para reproducirla.',
  'This recording could not be loaded. Download it to play it.': 'Esta grabación no se pudo cargar. Descárgala para reproducirla.',
  'Pause': 'Pausar',
  'Play': 'Reproducir',
  'Where in {name}': 'Posición en {name}',
  'Speed': 'Velocidad',
  'This video could not be played here. Download it to play it.': 'Este video no se pudo reproducir aquí. Descárgalo para reproducirlo.',
  'This video could not be loaded. Download it to play it.': 'Este video no se pudo cargar. Descárgalo para reproducirlo.',
  'Open on this Mac': 'Abrir en esta Mac',
  'Download': 'Descargar',

  // PageFrame.tsx
  'The page is taller than shown here. Open it full size to see all of it.': 'La página es más alta de lo que se ve aquí. Ábrela a tamaño completo para verla entera.',
  'Open full size': 'Abrir a tamaño completo',
  'Open {title} full size': 'Abrir {title} a tamaño completo',

  // Gate.tsx
  'No environment is turned on. Turn one on, or add one.': 'No hay ningún entorno activado. Activa uno, o añade uno.',
  'Starting OpenKumi on this computer…': 'Iniciando OpenKumi en esta computadora…',
  'Stopping OpenKumi on this computer…': 'Deteniendo OpenKumi en esta computadora…',
  'OpenKumi could not start on this computer.': 'OpenKumi no pudo iniciarse en esta computadora.',
  'Waiting for {name}’s bots on this computer…': 'Esperando a los bots de {name} en esta computadora…',
  '{name} no longer lets this computer in. Pair them again: “Add environment” below, with a new code from its Settings.':
    '{name} ya no deja entrar a esta computadora. Vuelve a vincularlas: “Añadir entorno”, abajo, con un código nuevo de sus Ajustes.',
  '{name} runs an older OpenKumi than this app can work with. Update it (“Update it” below, or “openkumi update” on that computer); this connects by itself once it is.':
    '{name} usa un OpenKumi más antiguo del que esta app admite. Actualízalo (“Actualizarlo”, abajo, o “openkumi update” en esa computadora); esto se conecta solo cuando lo esté.',
  '{name} runs a newer OpenKumi than this app can work with. Update this app; it connects by itself once it is.':
    '{name} usa un OpenKumi más nuevo del que esta app admite. Actualiza esta app; se conecta sola cuando lo esté.',
  '{name} cannot be reached. Still trying…': 'No se puede contactar con {name}. Reintentando…',
  'Connecting to {name}…': 'Conectando con {name}…',
  'Alpha': 'Alfa',
  'Show {name}’s bots instead': 'Mostrar los bots de {name} en su lugar',

  // main.tsx
  'OpenKumi is a desktop app. Start it with {command}.': 'OpenKumi es una app de escritorio. Iníciala con {command}.',

  // signIn.ts
  'You switched to other bots while signing in. Start the sign-in again.': 'Cambiaste a otros bots mientras iniciabas sesión. Vuelve a iniciar sesión.',
}
