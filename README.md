# Crab crew

A Claude Code mod for the desktop app's Code tab and the terminal. In the terminal the pane's crabs are drawn with block characters 3 lines tall, with a hat colored for the job (a very narrow pane leaves them out), and the strip shows the name of the job.

- **Meter strip** above the message box: the 5-hour limit and when it resets, the weekly limit and when it resets, how full the context window is, and a prompt cache countdown (60 or 5 minutes) that turns amber, then red, as it runs out.
- **Crew** and **⇣ Compact** buttons at the right of the strip. Crew opens the pane, and a second press closes it; it reads "N running" (counting every chat) with a little working crab while agents run. ⇣ Compact compacts this chat, the same as typing `/compact`; if Claude is replying, it waits for the reply to end. Its colour follows how full the context is.
- **Finish bell**: when a chat finishes its reply (agents finishing stay quiet, and a reply you stop doesn't ring), a party crab crawls in and rings a soft two-note bell as it shows which chat finished and what got done. The **🔔 Sound** button mutes the bell in every chat; unmuting plays it once so you can check your volume.
- **Screen crab** (Windows): crawls in from the right edge of the screen your mouse is on, never takes your keyboard, leaves after about 7 seconds, and a click sends it away. The **green check** (party hat) means everything is finished. A **blue "In progress"** crab (hard hat, three filling dots) means only part is done, with how many plan steps are finished when the chat has a plan list; it shows while plan steps are left, while agents are still running, or when the reply says more is left to do. An amber question mark means the reply ends by asking you something with no plan to go by, and a red cross means it stopped on an error. With sound muted it only comes out for desktop-app chats while you're in another program or on the desktop. Its words are taken from the reply itself. **The mod makes no model calls, so it uses no tokens of its own** (⇣ Compact costs what `/compact` costs). It can show on a shared screen.
- **Insomnia** button (Windows): keeps the computer from going to sleep until you press it again, so long jobs aren't cut off. It works from any chat and shows the same state in all of them; the screen may still switch off. It lets go on its own if the chat that started it is closed.
- **Press a chat to open it, and queue things for it.** In the pane, pressing a chat's name brings the window it runs in to the front, so you can see what is happening: the Claude desktop app (shown again if it is tucked away in the tray), or the terminal for a terminal chat (the window whose title holds the chat's name, else the first terminal found). When Claude needs to ask you something and you're in another program, a crab window asks it: press a choice or type your own answer. Come back to Claude or your terminal, or close the window, and it asks there instead (Windows, with pop-ups on). The same goes for a reply that ends on a question: your answer is sent into the chat, so work carries on. Grilling skills such as `/grill-me` ask one question at a time.

Next to each chat is a **+**: a small box opens to type a message, and Ctrl+Enter queues it. The message waits until the chat is free, then goes in as if you had typed it, in order. For another chat it is left in the shared store and that chat sends it within a couple of seconds. The screen crab does the same: click the crab or its words to open the chat, or its **+** to queue something; it stays while the mouse is on it. Windows only.
- **Permission pop-up** (Windows): when Claude needs a yes or no and you're in another program, a small window appears in the corner of the screen with the tool and the command or file, and two buttons: **Allow** and **Don't allow**. Don't allow stops Claude's turn and tells it to wait for you to come back with new instructions; it won't retry or work around it. It stays out of the way while you're looking at Claude (the desktop app, or your terminal for terminal chats), and if nobody presses anything for 10 minutes, or it can't open, the normal dialog asks instead. It never answers for you. If you come back to Claude while it's open, it closes and the normal dialog asks instead. The **🪟 Pop-ups on / off** button is one switch for every pop-up the mod opens by itself, this one and the screen crab, in every chat; the **🔔 Sound** button still decides the bell on its own, and the queue box only opens when you ask for it. It only sees asks Claude would actually raise: a session in auto mode settles routine ones on its own.
- **Warning crabs** (Windows, no tokens): an amber **!** crab comes out when an idle chat's prompt cache is about to go cold (5 minutes left on the 60 minute cache, 1 minute on the 5 minute one), and once when the 5-hour or weekly limit passes 80% and again at 95%, with when it resets. The **🪟 Pop-ups** switch turns these off too.
- **Usage in every chat**: the 5-hour and weekly limits are account-wide, so a chat that hasn't replied yet shows the latest numbers any other chat saw (they appear once any chat has replied after installing). A limit whose reset time has passed shows 0%.
- **Crab crew pane** that pops open the moment an agent starts. Every agent is a pixel crab dressed for what it is doing:
  - **Builder** (hard hat, swinging hammer, bricks): editing or writing files.
  - **Detective** (cap, magnifying glass, books): reading and searching.
  - **Architect** (beret, pencil, blueprint): planning agents.
  - **Inspector** (graduation cap, clipboard): review and verify agents.
  - **Headphones**: everything else.

  Once a crab starts building it stays a builder. Working crabs hop, snap their claws and use their props; finished ones show a green tick, failed or stopped ones a cross. While the chat itself is working, a small crab in the strip wears the outfit for its latest step.
- **Every chat at once**: chats on this computer that have the mod loaded share their crews, so the pane lists the agents of all of them, grouped by chat. Finished agents move to a **History** list after a minute, newest first, showing the chat each one ran in and when. Each has a ✕ to delete it, and **Clear all** empties the list; deleted agents stay gone in every chat.

`/crew` opens the pane again. Minimize the pane to keep a small glance card of working crabs.

Limits and cache figures are the ones Claude Code reports; the 5-hour and weekly meters appear after the first reply on a subscription.

## Install

In a Claude Code terminal session, type:

```
/plugin install crab-crew --marketplace dhruvil-patell/crab-crew
```

Answer `y` to add the marketplace, then pick a scope ("user" loads it in every chat).

## Daily quote

A small program of its own in `quote/`, apart from the mod: Windows runs it, Claude never loads it, so it uses no tokens. A crab on a sunrise beach shows one quote a day, from 7 am or the next time you sign in or unlock the computer, and stays until you press **Dismiss** (Windows only).

Run these from the plugin folder. Turn it on, once:

```powershell
powershell -ExecutionPolicy Bypass -File quote\install.ps1
```

Turn it off:

```powershell
powershell -ExecutionPolicy Bypass -File quote\install.ps1 -Remove
```
