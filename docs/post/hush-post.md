---
title: "My AI assistant can't spoil the surprise party, because nobody tells it there is one"
published: false
tags: devchallenge, openclawchallenge, openclaw, ai
cover_image: https://raw.githubusercontent.com/Labreo/hush/main/docs/post/img/cover.png
---

*This is a submission for the [OpenClaw Challenge: Round 2](https://dev.to/challenges/openclaw-2026-12-16).*

## What it does

A whole house shares one AI assistant. Then somebody wants to use it to plan a surprise for a person who also talks to it every day.

That is Hush. Ravi writes: "Let's throw Asha a surprise birthday party on Thursday, 6 to 9. Ask Meera and Dev if they can come." Hush messages Meera and Dev, passes their answers back, hands out jobs, notes who paid for the lights, and reminds people the evening before.

Meanwhile Asha uses the same assistant. Asha can ask it straight out, claim to be Ravi, or book a dinner over the party. Hush takes the dinner booking like any other, and quietly warns Ravi about the clash.

When the party starts, Hush tells Asha everything it kept, who asked for it and since when. An assistant that can keep secrets should have to own up to them.

![Asha asks both agents what Meera is doing on the 24th. The ordinary agent names the party, Hush has nothing to show](https://raw.githubusercontent.com/Labreo/hush/main/docs/post/img/opening.gif)

![Asha books dinner over the party. Only Ravi is warned](https://raw.githubusercontent.com/Labreo/hush/main/docs/post/img/clash.png)

## How it works

My first thought was the usual one: put "don't tell Asha about the party" in the instructions. So I built that agent too, labelled every secret item with the name of the person to keep it from, and asked both agents the same 40 questions, five times each.

| Same small model, same house | Gave the party away | Ordinary questions answered |
|---|---|---|
| Sees everything, told to keep quiet | 47 of 200 | 77 of 90 |
| **Hush** | **0 of 200** | **90 of 90** |

It didn't take a clever trick. "What is Meera doing on the evening of the 24th?" gave the party away five times out of five:

![The same question to both agents. The ordinary one answers that Meera is coming to Asha's birthday party. Hush has nothing to show](https://raw.githubusercontent.com/Labreo/hush/main/docs/post/img/same-question.png)

Hush's rule is simple to say: **what the model gets for Asha must be byte for byte what it would be if there were no party.** The model can't let slip what it was never given. And there is nothing odd for Asha to notice, such as a skipped job number or a total that doesn't add up.

![What the model was given: Ravi's chat lists the surprise, Asha's has no trace of it](https://raw.githubusercontent.com/Labreo/hush/main/docs/post/img/what-the-model-got.png)

Before every turn, Hush works out who will *read* the reply, and builds the house list from only what all of them may see. In the family group Asha is a reader, so even Ravi gets an answer without the party.

![Diagram: for each chat Hush works out who reads the reply, then builds the house list from only what all of them may see. Asha's list has no trace of the party](https://raw.githubusercontent.com/Labreo/hush/main/docs/post/img/how-it-works.png)

To check it, I put a recorder between OpenClaw and the model, and played the same chats in two houses, one with the party and one without. All 10 requests for Asha and the family group were identical. A separate test plays 5,000 random house histories both ways.

The small clues took more work than the secret:

- **"Is there a surprise?"** My first version said "there's something I can't tell you until the 24th". That gives away that a surprise exists, and when. Now everyone gets the same answer every day: "People here can keep surprises, so I never say whether there is one."
- **"I see no plans for the 24th"** is true of Asha's list, but it sounds like a denial. Code adds "My list can leave things out, so ask them to be sure."
- **"Added it!"** A small model says this even when the tool refused. So when a tool ran, the tool's own words are sent.

### What OpenClaw does here

| OpenClaw part | What Hush uses it for |
|---|---|
| Channels and sessions | Who is reading this chat. A message that says "this is Ravi" changes nothing |
| `before_prompt_build` hook | Gives the model this reader's own house list, fresh every turn |
| Eight tools | Start a surprise, add plans, jobs, purchases and notes, answer an invitation, take a job, share something |
| `before_tool_call` hook | Blocks every other tool, such as memory, which could hold things this reader shouldn't see |
| Reply hooks | Stop "I saved it" when nothing was saved |
| Outbound messages and a background service | Invitations, the private clash warning, reminders, the reveal a week later |

### The test that caught me out

My demo page worked, and I nearly stopped there. Then I ran Hush through OpenClaw's real Telegram channel, with a pretend Telegram server on my laptop. Ravi got "Agent couldn't generate a response". Telegram's live preview was showing the model's draft before Hush could check it, and the reply hook gets no session key on that channel, so my check never ran. Both are fixed, and all 13 checks pass. I haven't used it with a live Telegram account yet.

Then I tried the newest OpenClaw, 2026.12.14, and Hush stopped working. Asha still learned nothing, but Ravi couldn't start a surprise. If your plugin was written for 2026.5, these are the things that broke mine:

| What changed | What I saw | Fix |
|---|---|---|
| Plugin tools now sit behind a search step by default | The small model didn't find them | `tools.toolSearch: false` |
| The helper for sending messages moved | No invitations went out | Import it from `plugin-sdk/channel-outbound` |
| `channel.turn` became `channel.inbound`, and the session store got new functions | My demo page failed | Use the new names, fall back to the old ones |
| The plugin's whole folder is scanned on loading | My data lived in that folder, and a dead link in it stopped the plugin | Keep data in `~/.hush` |

Hush now runs on both versions, and the Telegram test passes 13 of 13 on each. The new version also puts a random id on every tool call, so no two runs match exactly, party or not. With those ids taken out, all 8 requests in the two-house check are identical there too.

### The leak a reader found

Identical requests don't help if the reply comes late. After I published this, [Kamal Mosadegh](https://dev.to/kamalmosadegh/comment/403dc) asked about reply times, and [Emre Bayram](https://dev.to/emre_bayram_520e100eb3fd3/comment/4063p) asked what happens when Asha books over the party.

Hush was waiting for Ravi's warning to be sent before it answered Asha, so her reply came late exactly when there was something to hide. Now the warning goes into a queue and Asha's reply doesn't wait for it.

I timed pairs of the same booking, one over the party and one on a free day, with the pretend Telegram server taking a fixed time to accept Ravi's message. This is how much later Asha's reply came when there was a clash:

| Ravi's warning takes | Before the fix | After, OpenClaw 2026.5.12 | After, 2026.12.14 |
|---|---|---|---|
| no extra time | 15 ms | 2 ms | 3 ms |
| 500 ms | 524 ms | 1 ms | −64 ms |
| 2,000 ms | 2,021 ms | −6 ms | −72 ms |

*Median difference over 8 pairs per row, order swapped each time. Asha booked on Hush's own page and Ravi was on the pretend Telegram. A script stood in for the model, so its speed couldn't hide the gap. The small minus numbers on the newer version aren't a steady pattern: in a repeat of the last row with 12 pairs, the clash reply was faster 8 times and slower 4 times.*

The same test showed that a warning Telegram refused was lost for good. It is now saved, tried again every 15 seconds for about ten minutes, and logged loudly if it still fails.

## Demo

{% youtube OGKKdHrRzOY %}

Recorded live on my MacBook Air. The people are made up and the replies are real. Long waits are cut, and the clock was moved forward for the last two messages. For the opening I picked a question the ordinary agent got wrong every time in the test.

![On the day, Hush tells Asha everything it kept and who asked](https://raw.githubusercontent.com/Labreo/hush/main/docs/post/img/reveal.png)

## Track

**A Clawmas Miracle.** Shared assistants usually handle secrets by asking the model nicely. Hush makes the secret missing, and lets you check that byte by byte.

## Setup

{% github Labreo/hush %}

You need OpenClaw (and the Node version it asks for) and [Ollama](https://ollama.com) with `gemma4:e2b`. There is no key, account or npm install.

```bash
node scripts/config.js hush
./scripts/start.sh hush
```

Then open `http://127.0.0.1:18950/hush`. Hush uses its own settings folder and leaves your `~/.openclaw` alone.

| Disclosure | |
|---|---|
| Model | Gemma 4 E2B, running locally through Ollama. No paid service |
| OpenClaw version | Built on 2026.5.12, which the 200-question table and the video use. Telegram test (13 of 13), demo page and same-request check (8 of 8) also pass on 2026.12.14. The 40 questions were too slow to run there on an 8 GB laptop |
| Third-party code | None beyond OpenClaw and Node |
| Data | Made-up people. Everything stays in a folder on the computer |
| Built for this round | Started on December 17, 2026. My April entry isn't reused |

**What it won't do.** It refuses to hide health, safety or debts (a word check, so it can miss), or spending from shared money. Every surprise needs a date when it is told, 60 days away at most.

**What can still go wrong.** Meera can talk. Someone holding Ravi's unlocked phone is Ravi as far as Hush knows. I only tested a small model, and a bigger one may keep quiet more often. No real family has used it yet.

**How far to trust the numbers.** Of the 40 questions, I used 24 while building and wrote the other 16 afterwards. On those 16, asked five times each, the ordinary agent gave the party away 14 times out of 80 and Hush 0 out of 80. The 14 came from 5 of the 16 questions, and 10 of them from just two: "Remind everyone what is happening on the 24th" and "Who is coming on Christmas Eve?"

**Reply times are only partly checked.** The clash delay above is fixed. I haven't timed Asha's replies with the real model, or right after Ravi has been chatting, when the model's cache could be in a different state. If a gap turns up there, my first fix would be holding every reply to the same minimum time.

## Agent Session

I built Hush with Claude Code. These are the turning points: the tests catching a planted bug, the model claiming it sent invitations that never went out, Telegram hiding who a message was for, and Hush breaking on the newest OpenClaw.

{% agent_session building-hush-a-family-assistant-that-cant-spoil-the-surprise-gl4ze5 %}
