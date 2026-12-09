// Telling a goodbye from a request in what a caller said (src/spoken.ts): a hand-over that is only
// a goodbye hangs up and goes to nobody; one that ends with a goodbye hangs up and goes to the bot.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { goodbye, same, saysGoodbye } from '../src/spoken.ts'

test('a goodbye, alone or after what was asked, in English, Spanish, German, French, Portuguese and a few more', () => {
  const only = { ends: true, only: true }
  const after = { ends: true, only: false }
  const none = { ends: false, only: false }
  // As Codex wrote down what was said, odd spaces and all.
  assert.deepEqual(goodbye("Okay, thanks .That's all for now. Bye", 'Kumi'), only)
  assert.deepEqual(goodbye('Bye, Kumi!', 'Kumi'), only)
  assert.deepEqual(goodbye('Kumi, hang up the call please.', 'Kumi'), only)
  assert.deepEqual(goodbye('okay thanks bye bye', 'Kumi'), only)
  assert.deepEqual(goodbye('You can end the call now.', 'Kumi'), only)
  assert.deepEqual(goodbye('Vale, gracias, eso es todo. ¡Adiós!', 'Kumi'), only)
  assert.deepEqual(goodbye('Ya puedes colgar.', 'Kumi'), only)
  assert.deepEqual(goodbye('Danke, tschüss!', 'Kumi'), only)
  assert.deepEqual(goodbye('Could you hang up?', 'Kumi'), only)
  assert.deepEqual(goodbye('Can you end the call, please?', 'Kumi'), only)
  assert.deepEqual(goodbye('¿Puedes colgar, por favor?', 'Kumi'), only)
  assert.deepEqual(goodbye('Okay, danke, das war’s. Tschüss Kumi!', 'Kumi'), only)
  assert.deepEqual(goodbye('Du kannst jetzt auflegen.', 'Kumi'), only)
  assert.deepEqual(goodbye('Kannst du bitte auflegen?', 'Kumi'), only)
  assert.deepEqual(goodbye('Kumi, leg bitte auf.', 'Kumi'), only)
  assert.deepEqual(goodbye('Alles klar, bis bald!', 'Kumi'), only)
  assert.deepEqual(goodbye('Tschüss, bis morgen!', 'Kumi'), only)
  assert.deepEqual(goodbye('Kannst du bitte den Anruf beenden?', 'Kumi'), only)
  assert.deepEqual(goodbye('Kannst du bitte das Gespräch beenden?', 'Kumi'), only)
  assert.deepEqual(goodbye('Das ist alles, danke.', 'Kumi'), only)
  assert.deepEqual(goodbye('Ich muss los. Auf Wiederhören!', 'Kumi'), only)
  assert.deepEqual(goodbye('Merci, au revoir !', 'Kumi'), only)
  assert.deepEqual(goodbye('D’accord, merci, c’est tout. Bonne journée Kumi !', 'Kumi'), only)
  assert.deepEqual(goodbye('Vous pouvez raccrocher.', 'Kumi'), only)
  assert.deepEqual(goodbye('Tu peux raccrocher, s’il te plaît ?', 'Kumi'), only)
  assert.deepEqual(goodbye('Pouvez-vous mettre fin à l’appel ?', 'Kumi'), only)
  assert.deepEqual(goodbye('Au revoir, à demain !', 'Kumi'), only)
  assert.deepEqual(goodbye('Obrigado, tchau!', 'Kumi'), only)
  assert.deepEqual(goodbye('Valeu, é só isso. Até mais!', 'Kumi'), only)
  assert.deepEqual(goodbye('Pode encerrar a chamada, por favor.', 'Kumi'), only)
  assert.deepEqual(goodbye('Você pode desligar a ligação?', 'Kumi'), only)
  assert.deepEqual(goodbye('Beleza, fica com Deus, tchau!', 'Kumi'), only)
  assert.deepEqual(goodbye('Tchau, até amanhã!', 'Kumi'), only)
  // "That's all" ends a call when it is all that is said, and a bot with a name of two words is one name.
  assert.deepEqual(goodbye("No, that's all, thanks, Night Owl.", 'Night Owl'), only)
  assert.deepEqual(goodbye('Bye, Salt and Pepper!', 'Salt and Pepper'), only)
  assert.deepEqual(goodbye('Bye, Night-Owl!', 'Night Owl'), only)
  assert.deepEqual(goodbye('Goodbye, then', 'Kumi'), only)
  assert.deepEqual(goodbye('Hasta luego Kumi', 'Kumi'), only)
  assert.deepEqual(goodbye('Hasta luego', 'Kumi'), only)
  assert.deepEqual(goodbye('Bye, Kumiko', 'Kumi'), none)
  // What was asked with a goodbye goes to the bot, and the call ends.
  assert.deepEqual(goodbye('Remind me to call mom at five. Thanks, bye!', 'Kumi'), after)
  assert.deepEqual(goodbye('Apúntame leche. Gracias, ¡hasta luego!', 'Kumi'), after)
  assert.deepEqual(goodbye('Remind me at five and then hang up', 'Kumi'), after)
  assert.deepEqual(goodbye('Apunta pan y luego cuelga', 'Kumi'), after)
  assert.deepEqual(goodbye('Check my calendar and hang up', 'Kumi'), after)
  assert.deepEqual(goodbye('Apunta pan y cuelga la llamada', 'Kumi'), after)
  assert.deepEqual(goodbye('Check my calendar and hang up, please', 'Kumi'), after)
  assert.deepEqual(goodbye('Check my calendar and hang up the phone', 'Kumi'), after)
  assert.deepEqual(goodbye('Apunta pan y cuelga ya', 'Kumi'), after)
  assert.deepEqual(goodbye('Apunta pan luego cuelga', 'Kumi'), after)
  assert.deepEqual(goodbye('Erinner mich um fünf an Milch. Danke, tschüss!', 'Kumi'), after)
  assert.deepEqual(goodbye('Notier Brot und leg auf', 'Kumi'), after)
  assert.deepEqual(goodbye('Notier Brot und dann leg auf', 'Kumi'), after)
  assert.deepEqual(goodbye('Schau in meinen Kalender und beende den Anruf', 'Kumi'), after)
  assert.deepEqual(goodbye('Rappelez-moi d’acheter du lait. Merci, au revoir !', 'Kumi'), after)
  assert.deepEqual(goodbye('Notez le pain et raccrochez', 'Kumi'), after)
  assert.deepEqual(goodbye('Notez le pain et puis raccrochez', 'Kumi'), after)
  assert.deepEqual(goodbye('Me lembra de comprar leite. Valeu, tchau!', 'Kumi'), after)
  assert.deepEqual(goodbye('Anota pão e encerra a chamada', 'Kumi'), after)
  assert.deepEqual(goodbye('Anota pão e depois desliga a ligação', 'Kumi'), after)
  assert.deepEqual(goodbye('Thanks and bye', 'Kumi'), only)
  // A goodbye inside a request is not one; nor is "that's all" after one, nor thanks alone.
  assert.deepEqual(goodbye('Tell Ana I said goodbye', 'Kumi'), none)
  assert.deepEqual(goodbye("Add milk to the list. That's all.", 'Kumi'), none)
  assert.deepEqual(goodbye('Thanks!', 'Kumi'), none)
  assert.deepEqual(goodbye("What's the weather tomorrow?", 'Kumi'), none)
  assert.deepEqual(goodbye('Could you check my calendar?', 'Kumi'), none)
  assert.deepEqual(goodbye('Remind me to buy bread and milk', 'Kumi'), none)
  assert.deepEqual(goodbye('Write down the words hello and goodbye', 'Kumi'), none)
  assert.deepEqual(goodbye('Apunta las palabras hola y adiós', 'Kumi'), none)
  assert.deepEqual(goodbye('Tell Ana to hang up and call me back', 'Kumi'), none)
  assert.deepEqual(goodbye('Schreib die Wörter Hallo und Tschüss auf', 'Kumi'), none)
  assert.deepEqual(goodbye('Bis morgen um neun bitte an den Termin erinnern', 'Kumi'), none)
  // The answer to „Bis wann?“, as often as a goodbye.
  assert.deepEqual(goodbye('Bis morgen.', 'Kumi'), none)
  // And of « On le décale à quand ? », and of “Até quando?”.
  assert.deepEqual(goodbye('À demain.', 'Kumi'), none)
  assert.deepEqual(goodbye('Merci, à demain !', 'Kumi'), none)
  assert.deepEqual(goodbye('Até amanhã.', 'Kumi'), none)
  assert.deepEqual(goodbye('Écrivez les mots bonjour et au revoir', 'Kumi'), none)
  assert.deepEqual(goodbye('Escreve as palavras oi e tchau', 'Kumi'), none)
  // A hello, as often as a goodbye.
  assert.deepEqual(goodbye('Salut Kumi !', 'Kumi'), none)
  assert.deepEqual(goodbye('Bonsoir !', 'Kumi'), none)
  assert.deepEqual(goodbye('Boa noite!', 'Kumi'), none)
  // "Desliga" alone is as much "turn it off" as "hang up".
  assert.deepEqual(goodbye('Desliga.', 'Kumi'), none)
  // Asked not to hang up.
  assert.deepEqual(goodbye('Não desligue o telefone.', 'Kumi'), none)
  assert.deepEqual(goodbye('Confere a agenda e não desliga a chamada', 'Kumi'), none)
  assert.deepEqual(goodbye('Não pode desligar a ligação', 'Kumi'), none)
  assert.deepEqual(goodbye('Não precisa parar tudo e desligar a ligação.', 'Kumi'), none)
  assert.deepEqual(goodbye('Não precisa parar tudo e depois desligar a ligação', 'Kumi'), none)
  assert.deepEqual(goodbye('Confere a agenda e então desliga a chamada', 'Kumi'), { ends: true, only: false })
  assert.deepEqual(goodbye('Confere a agenda e não pode desligar a chamada', 'Kumi'), none)
  assert.deepEqual(goodbye('Você pode terminar a chamada?', 'Kumi'), { ends: true, only: true })
  // Said apart, the "no" answers something else, and the call may end.
  assert.deepEqual(goodbye('Não, obrigado. Pode desligar a ligação.', 'Kumi'), { ends: true, only: true })
  assert.deepEqual(goodbye('Pode desligar a luz da sala?', 'Kumi'), none)
  assert.deepEqual(goodbye('Liga a TV e desliga o rádio', 'Kumi'), none)
  assert.deepEqual(goodbye('Danke!', 'Kumi'), none)
  assert.deepEqual(goodbye('', 'Kumi'), none)
})

test('two things said are the same by their letters, whatever the marks between them', () => {
  assert.ok(same('Okay, thanks!', 'okay thanks'))
  assert.ok(!same('राम को याद रखना', 'रीम को याद रखना'))
})

test('the voice answering a goodbye with one, however it puts it', () => {
  for (const said of ['Bye.', 'Bye, thanks for calling.', 'Goodbye!', "Bye! Got it, I'll hang up.", 'Okay, hanging up now.', 'Take care!', '¡Adiós! Que tengas buen día.', 'Vale, cuelgo.', 'Tschüss! Schönen Tag noch.', 'Alles klar, ich lege auf.', 'Au revoir ! Bonne journée.', 'D’accord, je raccroche.', 'Tchau! Até mais.', 'Certo, vou desligar.']) {
    assert.ok(saysGoodbye(said), said)
  }
  for (const said of ['Hi! What would you like to do?', 'Let me check.', 'Byers Street is two miles away.']) assert.ok(!saysGoodbye(said), said)
})
