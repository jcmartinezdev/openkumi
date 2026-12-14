// The Brazilian Portuguese of part of the desktop window's text (see index.ts).
import type { Translations } from '@openkumi/shared/i18n'

export const pt: Translations = {
  // App.tsx
  'Menu': 'Menu',
  'Create a bot to get started.': 'Crie um bot para começar.',

  // BrowserPane.tsx
  'The page {name}': 'A página {name}',
  'Loading page': 'Carregando a página',
  'Tap a field above, then type here': 'Toque em um campo acima e digite aqui',
  'Text to type into the page': 'Texto para digitar na página',
  'Backspace': 'Apagar',
  'Type it': 'Digitar',
  'The password is kept encrypted, and the bot never sees it.': 'A senha fica guardada com criptografia, e o bot nunca a vê.',
  'User name of the login': 'Nome de usuário do login',
  'User name': 'Nome de usuário',
  'Not now': 'Agora não',
  'Update': 'Atualizar',
  'Save login': 'Salvar login',
  'You have control.': 'Você está no controle.',
  '{request}, then hand back to {name}.': '{request}; depois devolva o controle para {name}.',
  '{name} can’t act here until you hand it back.': '{name} não pode agir aqui até você devolver o controle.',
  'Hand back': 'Devolver o controle',
  '{name} needs you:': '{name} precisa de você:',
  'Take control here': 'Assumir o controle aqui',
  'Take control': 'Assumir o controle',
  'You have control on another device.': 'Você está no controle em outro dispositivo.',
  '{name} has control.': '{name} está no controle.',
  '{name}’s browser': 'Navegador de {name}',
  'Back': 'Voltar',
  'Reload': 'Recarregar',
  'Search or enter address': 'Busque ou digite um endereço',
  'Address': 'Endereço',
  'Picture in picture': 'Picture-in-picture',
  'Leave full screen': 'Sair da tela cheia',
  'Full screen': 'Tela cheia',
  'Hide browser': 'Ocultar navegador',
  'New tab': 'Nova aba',
  'Close tab': 'Fechar aba',
  'Opening {name}’s browser': 'Abrindo o navegador de {name}',
  'Open browser': 'Abrir navegador',
  '{name}’s browser, {session}': 'Navegador de {name}, {session}',
  'Beside the chat': 'Ao lado do chat',
  'Dock beside the chat': 'Encaixar ao lado do chat',
  'Close': 'Fechar',
  'Close picture in picture': 'Fechar picture-in-picture',

  // Updates.tsx
  'It was started outside this app, so it is updated on its own. {how}': 'Foi iniciado fora deste app, então é atualizado à parte. {how}',
  '{name} did not answer.': '{name} não respondeu.',
  'Looks for a newer version by itself, and downloads it in the background.': 'Procura sozinho uma versão mais nova e a baixa em segundo plano.',
  'Downloading OpenKumi {version}… {progress}%': 'Baixando o OpenKumi {version}… {progress}%',
  'OpenKumi {version} is downloaded. It takes this version’s place when you restart the app, or the next time you quit it.':
    'O OpenKumi {version} foi baixado. Ele substitui esta versão quando você reiniciar o app, ou na próxima vez que você o encerrar.',
  'This copy of the app does not update itself: it runs from the repository, or was installed in a way the system looks after.':
    'Esta cópia do app não se atualiza sozinha: ela roda a partir do repositório, ou foi instalada de um jeito que o sistema gerencia.',
  'This app': 'Este app',
  'Restart to update': 'Reiniciar para atualizar',
  'Check for updates': 'Buscar atualizações',
  'This computer': 'Este computador',
  'this Mac': 'este Mac',
  'this computer': 'este computador',
  'The environment': 'O ambiente',
  'Updates': 'Atualizações',
  'OpenKumi on this computer': 'OpenKumi neste computador',
  '{count, plural, one {# bot is} other {# bots are}} working {where, select, app {on that computer} other {there}}. Starting the new version now stops them; what they have done so far is kept. Start it now?':
    '{count, plural, one {# bot está} other {# bots estão}} trabalhando {where, select, app {naquele computador} other {lá}}. Iniciar a nova versão agora interrompe esse trabalho; o que foi feito até aqui é mantido. Iniciar agora?',
  'Start it now': 'Iniciar agora',
  'Update by itself': 'Atualizar automaticamente',
  'It fetches a new version when one is out, and starts it once no bot is working. Off, it only updates when you ask.':
    'Baixa uma versão nova quando ela sai, e a inicia quando nenhum bot está trabalhando. Desligado, só atualiza quando você pede.',
  '{about} OpenKumi on this computer comes with it.': '{about} O OpenKumi deste computador é atualizado junto.',
  'Downloaded. Restarting the app puts it in place, and stops the bots at work on this computer for that moment.':
    'Baixada. Ao reiniciar o app, ela é instalada, e os bots que trabalham neste computador param por esse momento.',
  'Asking…': 'Consultando…',
  'Not asked yet.': 'Ainda não consultado.',
  'Not reachable right now.': 'Inacessível no momento.',
  'No longer lets this computer in.': 'Não deixa mais este computador entrar.',
  'Runs a newer OpenKumi than this app can work with. Update this app.': 'Roda um OpenKumi mais novo do que este app suporta. Atualize este app.',
  'Runs an older OpenKumi, which this app cannot work with until it is updated.': 'Roda um OpenKumi mais antigo, com o qual este app só funciona depois que ele for atualizado.',
  'Runs an OpenKumi this app cannot work with, and that cannot be updated from here. Update it on that computer.':
    'Roda um OpenKumi com o qual este app não funciona, e que não pode ser atualizado daqui. Atualize-o naquele computador.',
  'Did not say how it stands with its updates.': 'Não disse como estão as atualizações dele.',
  'Update: {what}': 'Atualizar: {what}',
  '{count, plural, one {# bot is} other {# bots are}} working on {name}. Starting the new version now stops them; what they have done so far is kept. Start it now?':
    '{count, plural, one {# bot está} other {# bots estão}} trabalhando em {name}. Iniciar a nova versão agora interrompe esse trabalho; o que foi feito até aqui é mantido. Iniciar agora?',
  'Update {count}': 'Atualizar {count}',
  'Pick what to update. A server waits until its bots are done, then restarts into the new version. This app restarts last.':
    'Escolha o que atualizar. Um servidor espera os bots dele terminarem e depois reinicia na nova versão. Este app reinicia por último.',
  'A new version waits until the bots are done. Start now does not wait for them; what they have done so far is kept.':
    'Uma versão nova espera os bots terminarem. “Iniciar agora” não espera por eles; o que fizeram até aqui é mantido.',
  'Asked. Each one goes on by itself from here, and this window can be closed.': 'Pedido feito. Daqui em diante cada um segue sozinho, e você pode fechar esta janela.',
  'Nothing to update right now.': 'Nada para atualizar no momento.',
  'What there is to update': 'O que há para atualizar',
  'Up to date': 'Atualizado',
  'Start now': 'Iniciar agora',
  'Asked {when}.': 'Última consulta: {when}.',
  'Asking the servers…': 'Consultando os servidores…',
  'Check again': 'Verificar de novo',
  'Cancel': 'Cancelar',
  'Updating…': 'Atualizando…',

  // Welcome.tsx
  'Run them on this computer': 'Rodar neste computador',
  'OpenKumi starts here, and your bots, their memory and their browsers stay on this computer.':
    'O OpenKumi inicia aqui, e seus bots, a memória e os navegadores deles ficam neste computador.',
  'Connect to another computer': 'Conectar a outro computador',
  'Your bots run on it. Pair with the code it shows in its settings.': 'Seus bots rodam nele. Pareie com o código que ele mostra nos ajustes.',
  'This computer is set to reduce motion, so they keep still. Click one for a new outfit.':
    'Este computador está com “Reduzir movimento” ativado, então eles ficam parados. Clique em um para trocar a roupa dele.',
  'Click one for a new outfit': 'Clique em um para trocar a roupa dele',
  'Welcome to OpenKumi <badge>Alpha</badge>': 'Boas-vindas ao OpenKumi <badge>Alfa</badge>',
  'Your own crew<br/>of AI bots': 'Sua própria equipe<br/>de bots de IA',
  'They get things done for you, each with its own memory and its own browser. Run them on this computer, or on another one of yours and work with them from here.':
    'Eles resolvem coisas para você, cada um com sua própria memória e seu próprio navegador. Rode-os neste computador, ou em outro seu, e trabalhe com eles daqui.',
  'Get started': 'Começar',
  'Report a problem': 'Relatar um problema',
  'Your bots run on it, and you work with them from here.': 'Seus bots rodam nele, e você trabalha com eles daqui.',
  'Pair with it': 'Parear',
  'What should we call you?': 'Como devemos chamar você?',
  'Your bots, and everything they keep, go under this name on this computer. Someone else here can have bots of their own beside yours later.':
    'Seus bots, e tudo o que eles guardam, ficam sob este nome neste computador. Mais tarde, outra pessoa pode ter aqui os próprios bots ao lado dos seus.',
  'Your name here': 'Seu nome aqui',
  'Name': 'Nome',
  'Small letters, digits and dashes. It can be changed later, in Settings under Environments.':
    'Letras minúsculas, números e hifens. Dá para mudar depois, em Ajustes, na seção Ambientes.',
  'such as ana': 'por exemplo, ana',
  'Starting…': 'Iniciando…',
  'Start OpenKumi here': 'Iniciar o OpenKumi aqui',
  'Your bots run on this computer, and only while OpenKumi is open on it.': 'Seus bots rodam neste computador, e só enquanto o OpenKumi estiver aberto nele.',

  // LoginItem.tsx
  'FileVault is on, so after a restart it opens once someone logs in to this Mac.':
    'O FileVault está ativado, então, depois de reiniciar, o OpenKumi abre quando alguém inicia sessão neste Mac.',
  'This Mac doesn’t log in by itself, so after a restart it opens once someone logs in.':
    'Este Mac não inicia sessão sozinho, então, depois de reiniciar, o OpenKumi abre quando alguém inicia sessão.',
  'When you log in to {computer}': 'Quando você inicia sessão em {computer}',
  'Open OpenKumi': 'Abrir o OpenKumi',
  'It opens with its window put away, and your bots carry on.': 'Ele abre com a janela recolhida, e seus bots continuam trabalhando.',
  'Don’t open it': 'Não abrir',
  'Your bots stop when you quit OpenKumi or restart this computer, until you open it again.':
    'Seus bots param quando você encerra o OpenKumi ou reinicia este computador, até você abri-lo de novo.',
  'You can change this in Settings › Environments, here or from another computer.': 'Você pode mudar isso em Ajustes › Ambientes, aqui ou de outro computador.',
  'Keep your crew working after a restart?': 'Manter sua equipe trabalhando depois de reiniciar?',
  'Your bots run on {computer}, and only while OpenKumi is open on it.': 'Seus bots rodam em {computer}, e só enquanto o OpenKumi estiver aberto nele.',
  'Only the installed app can open at login. This copy runs from its code.':
    'Só o app instalado pode abrir ao iniciar sessão. Esta cópia roda a partir do código.',
  'Switched off in System Settings › General › Login Items. Switch it on there.':
    'Desativado em Ajustes do Sistema › Geral › Itens de Início. Ative lá.',
  'Your bots here were started outside this app, so they don’t wait for it to open.':
    'Seus bots daqui foram iniciados fora deste app, então não esperam que ele abra.',
  'Open at login': 'Abrir ao iniciar sessão',
  'When you log in to {computer}, OpenKumi opens with its window put away, and your bots carry on.':
    'Quando você inicia sessão em {computer}, o OpenKumi abre com a janela recolhida, e seus bots continuam trabalhando.',
  'Open Login Items': 'Abrir Itens de Início',
  'When someone logs in to {name}, OpenKumi opens there, and your bots carry on.':
    'Quando alguém inicia sessão em {name}, o OpenKumi abre lá, e seus bots continuam trabalhando.',
  '{name} runs an older OpenKumi. Update it to change this from here.': '{name} roda um OpenKumi mais antigo. Atualize-o para mudar isso daqui.',
  '{name} didn’t answer just now. Look again in a moment.': '{name} não respondeu agora. Confira de novo em instantes.',
  'OpenKumi runs as a service there, so it starts whenever someone logs in to {name}.':
    'O OpenKumi roda como serviço lá, então inicia sempre que alguém inicia sessão em {name}.',
  'OpenKumi was started by hand there. “openkumi service install” on {name} keeps it running, also after a restart.':
    'O OpenKumi foi iniciado manualmente lá. “openkumi service install” em {name} o mantém rodando, mesmo depois de reiniciar.',
  'OpenKumi there runs from its code, so it can’t open at login.': 'O OpenKumi de lá roda a partir do código, então não pode abrir ao iniciar sessão.',
  'OpenKumi there has only just started. Look again in a moment.': 'O OpenKumi acabou de iniciar lá. Confira de novo em instantes.',
  'Switched off in System Settings on {name}. Only that Mac can switch it on again.':
    'Desativado nos Ajustes do Sistema de {name}. Só aquele Mac pode ativar de novo.',
  'FileVault is on there, so after a restart someone has to log in first.': 'O FileVault está ativado lá, então, depois de reiniciar, alguém precisa iniciar sessão primeiro.',
  '{name} doesn’t log in by itself, so after a restart someone has to log in first.': '{name} não inicia sessão sozinho, então, depois de reiniciar, alguém precisa iniciar sessão primeiro.',
  'Always': 'Sempre',
  'Open at login on {name}': 'Abrir ao iniciar sessão em {name}',

  // PdfPages.tsx
  'This PDF is locked with a password, so it cannot be shown here. Download it to open it.':
    'Este PDF está protegido por senha, então não pode ser mostrado aqui. Baixe-o para abrir.',
  'This PDF could not be shown: {reason}': 'Não foi possível mostrar este PDF: {reason}',
  'Hide the pages on the side': 'Ocultar as miniaturas',
  'Show the pages on the side': 'Mostrar as miniaturas',
  'Pages on the side': 'Miniaturas',
  'Page {number} of {pages}': 'Página {number} de {pages}',
  'Page': 'Página',
  'Find in the PDF': 'Buscar no PDF',
  'Find in PDF': 'Buscar no PDF',
  '{current} of {total}': '{current} de {total}',
  'no matches found::None': 'Nenhum',
  'Previous match (⇧↩)': 'Resultado anterior (⇧↩)',
  'Previous match': 'Resultado anterior',
  'Next match (↩)': 'Próximo resultado (↩)',
  'Next match': 'Próximo resultado',
  'Smaller': 'Menor',
  'Zoom out': 'Diminuir zoom',
  'Fit the width': 'Ajustar à largura',
  'Fit width': 'Ajustar à largura',
  'Larger': 'Maior',
  'Zoom in': 'Aumentar zoom',
  'Pages': 'Páginas',
  'Loading…': 'Carregando…',
  'Page {number}': 'Página {number}',

  // Preview.tsx
  'The words {name} gets when it opens this PDF, as its read_file tool gives them. Pictures, signatures and the layout of tables are not in it.':
    'O texto que {name} recebe ao abrir este PDF, como a ferramenta read_file o entrega. Imagens, assinaturas e o layout das tabelas não estão nele.',
  'This file is empty. Edit it to write something.': 'Este arquivo está vazio. Edite-o para escrever algo.',
  '{count, plural, one {{shown} row} other {{shown} rows}}': '{count, plural, one {{shown} linha} other {{shown} linhas}}',
  '{count, plural, one {{shown} column} other {{shown} columns}}': '{count, plural, one {{shown} coluna} other {{shown} colunas}}',
  'tab-separated': 'separado por tabulação',
  'comma-separated': 'separado por vírgulas',
  'showing the first {count} rows': 'mostrando as primeiras {count} linhas',
  'showing the first {count} columns': 'mostrando as primeiras {count} colunas',
  'Row': 'Linha',
  'This recording could not be played here. Download it to play it.': 'Não foi possível reproduzir esta gravação aqui. Baixe-a para reproduzir.',
  'This recording could not be loaded. Download it to play it.': 'Não foi possível carregar esta gravação. Baixe-a para reproduzir.',
  'Pause': 'Pausar',
  'Play': 'Reproduzir',
  'Where in {name}': 'Posição em {name}',
  'Speed': 'Velocidade',
  'This video could not be played here. Download it to play it.': 'Não foi possível reproduzir este vídeo aqui. Baixe-o para reproduzir.',
  'This video could not be loaded. Download it to play it.': 'Não foi possível carregar este vídeo. Baixe-o para reproduzir.',
  'Open on this Mac': 'Abrir neste Mac',
  'Download': 'Baixar',

  // PageFrame.tsx
  'The page is taller than shown here. Open it full size to see all of it.': 'A página é mais alta do que aparece aqui. Abra em tamanho completo para ver tudo.',
  'Open full size': 'Ampliar',
  'Open {title} full size': 'Abrir {title} em tamanho completo',

  // Gate.tsx
  'No environment is turned on. Turn one on, or add one.': 'Nenhum ambiente está ativado. Ative um ou adicione um.',
  'Starting OpenKumi on this computer…': 'Iniciando o OpenKumi neste computador…',
  'Stopping OpenKumi on this computer…': 'Parando o OpenKumi neste computador…',
  'OpenKumi could not start on this computer.': 'Não foi possível iniciar o OpenKumi neste computador.',
  'Waiting for {name}’s bots on this computer…': 'Aguardando os bots de {name} neste computador…',
  '{name} no longer lets this computer in. Pair them again: “Add environment” below, with a new code from its Settings.':
    '{name} não deixa mais este computador entrar. Pareie os dois de novo: “Adicionar ambiente”, abaixo, com um código novo dos Ajustes de lá.',
  '{name} runs an older OpenKumi than this app can work with. Update it (“Update it” below, or “openkumi update” on that computer); this connects by itself once it is.':
    '{name} roda um OpenKumi mais antigo do que este app suporta. Atualize-o (“Atualizar”, abaixo, ou “openkumi update” naquele computador); depois disso, a conexão volta sozinha.',
  '{name} runs a newer OpenKumi than this app can work with. Update this app; it connects by itself once it is.':
    '{name} roda um OpenKumi mais novo do que este app suporta. Atualize este app; depois disso, ele se conecta sozinho.',
  '{name} cannot be reached. Still trying…': 'Não foi possível acessar {name}. Tentando de novo…',
  'Connecting to {name}…': 'Conectando a {name}…',
  'Alpha': 'Alfa',
  'Show {name}’s bots instead': 'Mostrar os bots de {name} em vez disso',

  // main.tsx
  'OpenKumi is a desktop app. Start it with {command}.': 'O OpenKumi é um app para desktop. Inicie-o com {command}.',

  // signIn.ts
  'You switched to other bots while signing in. Start the sign-in again.': 'Você mudou para outros bots durante o login. Comece o login de novo.',
}
