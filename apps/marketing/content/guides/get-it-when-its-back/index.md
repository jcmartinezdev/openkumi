---
title: "Get it when it's back in stock: your bot fills the cart, you pay"
seoTitle: "Back in stock? A bot fills your cart, you pay"
description: >-
  Have an OpenKumi bot watch a sold-out product page. When your size is back, the bot puts it in
  the cart in its own browser, goes as far as the checkout and asks you to take over and pay. It
  never pays itself. Every click is shown, from switching on the Watch a page superpower to the
  order going through.
seoDescription: Have a bot watch a sold-out product, put it in the cart the moment it is back, and ask you to take over its browser and pay. Every click shown.
publishedAt: 2026-12-07
guideType: automation
minutes: 10
needs:
  - OpenKumi set up, with a bot that answers you (Kumi in the pictures)
  - The address of the product's page, which shows the size and the price without signing in
  - Google Chrome on the computer that runs your bots
  - That computer on, awake and running OpenKumi while you wait
superpowers:
  - watch-a-page
cover: ./kumi-order-done.webp
coverAlt: "Kumi's conversation: the run of the watch says Ready to pay, one pair of Trail Runner 2 in EU 42 in the cart, and Kumi's message under it: Your order went through, Northwind order #1001, for €129.00. I've stopped the watch."
card:
  says: "Ready to pay: one pair in EU 42 is in the cart. Your turn."
  things: [sneaker, "tag:EU 42", cart]
---

Something you want is sold out. You could check the page every morning, or sign up for the
shop's email and hope you see it before your size is gone again. Here a bot watches the page for
you. When your size is back, it puts it in the cart, goes as far as the checkout and asks you to
take over and pay. Paying stays yours: the bot never does it.

The pictures follow Kumi, the bot that comes with OpenKumi, watching a pair of running shoes at a
made-up shop, Northwind Running, where size EU 42 is sold out.

## Pick the page to watch

Open the product in your usual browser and copy its address from the address bar. It is the page
you would buy from, the one that says your size is sold out.

A page OpenKumi can look at by itself is best:

- **public**: it shows the size and the price without you signing in;
- **https**: its address starts with `https://`.

OpenKumi then looks at the page itself, without the model, and starts the bot only when the page
changed. So watching it costs nothing while it stays the same.

A page that needs a sign-in, or only shows the stock once its scripts have run, can be watched
too: the bot then opens it in its browser every so often, and each look is a short piece of work
for the model. Kumi reads the page first and tells you which way it chose.

## Give Kumi the Watch a page superpower

A superpower is switched on for one bot at a time. Here it is Kumi, but any of your bots will do.

Open Kumi, and choose **Settings for Kumi**: the sliders at the top right of its conversation.

![Kumi's conversation, empty, with the sliders button at the top right ringed.](./kumi-settings-button.webp "Settings for Kumi.")

Choose the **Superpowers** tab.

![Kumi's settings on the Bot tab, with the Superpowers tab ringed.](./kumi-superpowers-tab.webp "The Superpowers tab.")

Type `watch` in the search box at the top of the tab, and choose **Watch a page**.

![Two found for watch: Home Assistant, and Watch a page, which is ringed. It tells you when a price drops, something is back in stock or a slot opens up.](./watch-a-page-found.webp "Watch a page.")

Choose **Activate superpower**.

![The Watch a page page in Kumi's settings, with Activate superpower ringed and Not active for Kumi under it. Its text lists what to ask, among them: When the size 42 is back, put it in my cart and call me to pay.](./watch-a-page-activate.webp "Activate superpower.")

There is nothing to sign in to. Choose **Activate superpower** again to say yes.

![The window Activate Watch a page for Kumi: Kumi can use Watch a page as soon as you activate it. There is nothing to sign in to. Activate superpower is ringed.](./watch-a-page-confirm.webp "Yes, activate it.")

It says **Watch a page is active for Kumi**. Choose **Done**.

![The same window, now saying Watch a page is active for Kumi, with Done ringed.](./watch-a-page-done.webp "Done.")

Choose **Open chat** at the top right to go back to Kumi.

![The Watch a page page, now saying Active. Nothing to sign in to. Open chat is ringed at the top right.](./open-chat.webp "Back to the conversation.")

## Ask Kumi to watch it and get it ready

Tell Kumi, in your own words, the page, what you want from it, and the most you will pay. Say
how many and which size or colour: Kumi puts exactly that in the cart, and nothing else. Write in
the box at the bottom and send it with **Enter** (or **⌘+Enter** on a Mac, **Ctrl+Enter**
elsewhere).

:::try
Paste your own page's address, and say what you want from it:

> Watch this page for me: https://northwind.example.com/products/trail-runner-2
> The Trail Runner 2 in EU 42 is sold out. When it's back, put one pair in my cart and call me
> so I can pay. No more than €140.
:::

![Kumi's conversation with the request typed in the message box, which is ringed.](./message-typed.webp "Your request, ready to send.")

Kumi reads the page once and answers with what it watches for, what it will do then, how often
the page is looked at and until when. If you left something out that it needs, such as the size,
it asks first.

![Kumi's answer, under four steps: it is watching the Trail Runner 2 in EU 42, sold out at €129 for now. When it's back, it puts one pair in EU 42 in the cart, stops on the checkout's first page and asks you to take over its browser and pay; it never pays. OpenKumi looks at the page every hour, which costs nothing while it stays the same. The watch ends on 7 January.](./kumi-watching.webp "Kumi says what it will do, and what it will not.")

If you do not say until when, Kumi picks a date, here a month away, and tells you then if your
size never came back. Say "until the end of January" or "look every half hour" to change either.

## Check the watch under Automations

Nothing more to do: the watch is set. To see it, choose the clock at the bottom left of the
window, **Automations**. The number beside it is how many are on.

![Kumi's answer, with the clock at the foot of the sidebar ringed. It says 2.](./automations-button.webp "Automations, the clock.")

Under Kumi, **Trail Runner 2 in EU 42** says **When northwind.example.com changes** and **Only
when there's news**: the looks that find nothing never reach the conversation. The second one,
**End of the Trail Runner watch**, tells you on its date if your size never came back.

![The Automations page: under Kumi, Trail Runner 2 in EU 42, When northwind.example.com changes, Only when there's news, Looks today 21:56, ringed; under it End of the Trail Runner watch, once, Thu 7 Jan 2027, 09:00. Both are switched on.](./automations-watch.webp "The watch, and the date it ends.")

Choose it to see more. **Last look** says when OpenKumi last looked at the page.

![The page of Trail Runner 2 in EU 42: made by Kumi, next look today 21:56, and Last look: First look, today 20:56, watching it as a whole, ringed. No runs yet.](./automation-page.webp "Its first look.")

Further down, **When** shows **When a web page changes**, the address, and **Looks every**, in
minutes. **Look now** looks at once. The **Turned on** switch pauses the watch.

![The When section: Starts, When a web page changes, ringed; the address; Looks every 60 minutes; Turned on. At the bottom, Look now is ringed.](./automation-when.webp "How often it looks, and Look now.")

To change the watch, ask Kumi, or change it here.

## When it's back, take over and pay

When the page changes, the watch starts a run: Kumi looks, in the background. While your size is
still sold out, the run ends quietly. When it is back at your price or less, Kumi opens the page
in its own browser, picks your size, puts it in the cart and goes on to the checkout. There it
stops, with nothing filled in.

Then it asks for you:

- Kumi shows **Needs you** in the sidebar.
- Its browser floats over the conversation, at the checkout, with **Kumi needs you: Pay for the
  Trail Runner 2, size EU 42 (€129)**.
- If the OpenKumi window is not in front, your computer shows a notification: **Kumi needs you**.
  It is on unless you turned off **Notify me when a bot needs me** in **Settings → General**.

Choose **Take control**.

![Kumi marked Needs you in the sidebar, ringed. In the conversation, the run's card says Ready to pay: one pair of Trail Runner 2 in EU 42. Kumi's browser floats over it at the checkout, with Kumi needs you: Pay for the Trail Runner 2, size EU 42 (€129), and Take control, ringed.](./kumi-needs-you.webp "Kumi needs you, at the checkout.")

You are now driving Kumi's browser. It says **You have control**, and Kumi cannot act in it until
you hand it back. The arrows at the top right of the browser make it fill the window.

![Kumi's browser above the conversation, showing the checkout, with You have control. Pay for the Trail Runner 2, size EU 42 (€129), then hand back to Kumi, ringed, and Hand back beside it.](./browser-you-have-control.webp "You have control.")

Check what is in the cart, at the top of the checkout. Then fill it in as you would anywhere:
your email, your address and your card. Pay.

![The checkout filling the window: 1 × Trail Runner 2, EU 42, €129.00; the email, the delivery address and the card are filled in, and Pay €129.00 is ringed.](./checkout-filled.webp "Fill it in, then pay.")

When the shop says thank you, choose **Hand back**.

![The shop's page: Thank you! Order #1001 is on its way: €129.00. Hand back is ringed at the bottom right.](./order-placed.webp "Paid. Hand back.")

Kumi looks at the page, tells you whether the order went through, and stops the watch, so you
hear nothing more about these shoes.

![Kumi's conversation: the card of the run, Ready to pay, and under it Kumi's message: Your order went through: Northwind order #1001, one pair of Trail Runner 2 in EU 42, for €129.00. I've stopped the watch.](./kumi-order-done.webp "Done, and the watch stopped.")

To see what Kumi did at the shop, choose the run's card in the conversation, then its steps:
it read its notes, opened the page, chose the size, added it to the cart and went to the
checkout.

![The run of Trail Runner 2 in EU 42: what changed, its five steps open (Read files/watches/trail-runner-2-eu42.json, Open northwind.example.com/products/trail-runner-2, then three clicks on the page) and its report: Ready to pay, one pair in the cart, €129.00, with nothing filled in. This watch is done.](./run-steps.webp "Each step of the run.")

On the iPhone, with the OpenKumi app open, Kumi's browser floats over its conversation the same
way, saying **Kumi needs you**: tap it to take control, and choose **Hand back** when you are
done. The iPhone app has no notifications yet, so you only see it while the app is open. Away
from home, the phone needs an `https` address for your computer:
[Away from home](https://docs.openkumi.ai/connections/#away-from-home) says how.

**Can't pay right then?** Kumi waits 25 minutes. If you do not come, or you choose **Not now**
in its browser, Kumi tells you your size waits in its browser's cart, and the watch ends. To pay
later, open Kumi's browser with the globe at the top right of the conversation and choose **Take
control**. A shop seldom keeps an item in a cart for anyone, so it may have gone by then: ask
Kumi to watch it again.

:::know
- **Kumi never pays.** It is told never to pay, place an order or type card details, and it stops
  on the checkout's first page. That is an instruction to the model, not a lock. So type your card
  each time: do not let Chrome save it in Kumi's browser, and if you sign Kumi's browser in to the
  shop, use an account that does not pay with a saved card in one click.
- **Your card stays out of what Kumi reads.** What you type into a card's number, code and expiry
  date, or into a password field, is left out when Kumi looks at the page: it reads only that the
  field is filled in. A script Kumi ran on the page could still read it, so hand back after
  paying, not before.
- **A cart is not a reservation.** Most shops sell to whoever pays first. Kumi saves you the
  watching and the clicks, not a place in the queue.
- **Your computer does the work.** It has to be on, awake and running OpenKumi for the page to be
  looked at and for Kumi to act. The notification shows on a computer with the OpenKumi app open.
- **Not every page can be watched for free.** A page that needs a sign-in or builds itself with
  scripts is opened in Kumi's browser every so often, and each of those looks uses your model. A
  page that changes at every look, with a clock or a counter on it, starts a run each time; Kumi
  looks for a quieter address when it can.
- **Big ticket sales are not for this.** The big ticket sellers put their sales behind queues and
  CAPTCHAs, and their terms usually forbid buying with a bot. Kumi stops at a CAPTCHA and tells
  you: use the seller's own alert there.
- **How often:** every 5 minutes at the most. For stock, every hour or so is plenty, and many
  shops block visitors who look too often.

[Automations](https://docs.openkumi.ai/automations/) has every setting of a watch, and
[The browser](https://docs.openkumi.ai/using/browser/#taking-control) has taking control.
:::
