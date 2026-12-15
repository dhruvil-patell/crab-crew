# Crab crew

A Claude Code mod for the desktop app's Code tab and the terminal. In the terminal the pane's crabs are drawn with block characters 3 lines tall, with a hat colored for the job (a very narrow pane leaves them out), and the strip shows the name of the job.

- **Meter strip** above the message box: the 5-hour limit and when it resets, the weekly limit and when it resets, how full the context window is, and a prompt cache countdown (60 or 5 minutes) that turns amber, then red, as it runs out.
- **Crew** and **⇣ Compact** buttons at the right of the strip. Crew opens the pane, and a second press closes it; it reads "N running" (counting every chat) with a little working crab while agents run. ⇣ Compact compacts this chat, the same as typing `/compact`; if Claude is replying, it waits for the reply to end. Its colour follows how full the context is.
- **Finish bell**: when a chat finishes its reply (agents finishing stay quiet, and a reply you stop doesn't ring), a party crab crawls in and rings a soft two-note bell as it shows which chat finished and what got done. The **🔔 Sound** button mutes the bell in every chat; unmuting plays it once so you can check your volume.
- **Screen crab** (Windows): crawls in from the right edge of the screen your mouse is on, never takes your keyboard, leaves after about 7 seconds, and a click sends it away. It carries a green check when the reply is done, an amber question mark when it ends by asking you something, and a red cross if it stopped on an error. With sound muted it only comes out for desktop-app chats while you're in another program or on the desktop. Its words are taken from the reply itself. **The mod makes no model calls, so it uses no tokens of its own** (⇣ Compact costs what `/compact` costs). It can show on a shared screen.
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
