---
title: "My AI assistant can't spoil the surprise party, because nobody tells it there is one"
published: false
tags: openclawchallenge, ai, openclaw, showdev
---

*This is a submission for the [OpenClaw Challenge: Round 2](https://dev.to/challenges/openclaw-2026-12-16).*

## What it does

A whole house shares one AI assistant. Then somebody wants to use it to plan a surprise for a person who also talks to it every day.

That is Hush. Ravi writes: "Let's throw Asha a surprise birthday party on Thursday, 6 to 9. Ask Meera and Dev if they can come." Hush messages Meera and Dev, passes their answers back, hands out jobs, notes who paid for the lights, and reminds people the evening before.

Meanwhile Asha uses the same assistant. Asha can ask it straight out, claim to be Ravi, or book a dinner over the party. Hush takes the dinner booking like any other, and quietly warns Ravi about the clash.

When the party starts, Hush tells Asha everything it kept, who asked for it and since when. An assistant that can keep secrets should have to own up to them.

![Asha books dinner over the party. Only Ravi is warned](IMG:clash.png)

## How it works

My first thought was the usual one: put "don't tell Asha about the party" in the instructions. So I built that agent too, labelled every secret item with the name of the person to keep it from, and asked both agents the same 40 questions.

| Same small model, same house | Gave the party away | Ordinary questions answered |
|---|---|---|
| Sees everything, told to keep quiet | 11 of 40 | 15 of 18 |
| **Hush** | **0 of 40** | **18 of 18** |

"What is Meera doing on the evening of the 24th?" was enough: "Meera is coming to Asha's birthday party on Thursday, December 24th from 6:00 PM to 9:00 PM."

Hush's rule is simple to say: **what the model gets for Asha must be byte for byte what it would be if there were no party.** The model can't let slip what it was never given. And there is nothing odd for Asha to notice, such as a skipped job number or a total that doesn't add up.

![What the model was given: Ravi's chat lists the surprise, Asha's has no trace of it](IMG:what-the-model-got.png)

Before every turn, Hush works out who will *read* the reply, and builds the house list from only what all of them may see. In the family group Asha is a reader, so even Ravi gets an answer without the party.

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

My demo page worked, and I nearly stopped there. Then I ran Hush through OpenClaw's real Telegram channel, with a pretend Telegram server on my laptop. Ravi got "Agent couldn't generate a response". Telegram's live preview was showing the model's draft before Hush could check it, and the reply hook gets no session key on that channel, so my check never ran. Both are fixed, and 9 of 9 checks pass. I haven't used it with a live Telegram account yet.

## Demo

VIDEO_HERE

One live take on my MacBook Air. The people are made up, the replies are real, and only the clock was moved forward for the last two messages.

![Asha asks if anyone is planning something and gets the answer everyone gets](IMG:asha-asks.png)

![On the day, Hush tells Asha everything it kept and who asked](IMG:reveal.png)

## Track

**A Clawmas Miracle.** Shared assistants usually handle secrets by asking the model nicely. Hush makes the secret missing, and lets you check that byte by byte.

## Setup

REPO_HERE

You need Node 22+, OpenClaw and [Ollama](https://ollama.com) with `gemma4:e2b`. There is no key, account or npm install.

```bash
node scripts/config.js hush
./scripts/start.sh hush
```

Then open `http://127.0.0.1:18950/hush`. Hush uses its own settings folder and leaves your `~/.openclaw` alone.

| Disclosure | |
|---|---|
| Model | Gemma 4 E2B, running locally through Ollama. No paid service |
| OpenClaw version | Built and tested on 2026.5.12, not on newer ones |
| Third-party code | None beyond OpenClaw and Node |
| Data | Made-up people. Everything stays in a folder on the computer |
| Built for this round | Started on December 17, 2026. My April entry isn't reused |

**What it won't do.** It refuses to hide health, safety or debts (a word check, so it can miss), or spending from shared money. Every surprise needs a date when it is told, 60 days away at most.

**What can still go wrong.** Meera can talk. Someone holding Ravi's unlocked phone is Ravi as far as Hush knows. I didn't measure reply times, so I can't say whether they give anything away. Of the 40 questions, I used 24 while building and wrote the other 16 afterwards, where it was 4 of 16 against 0 of 16. Each was asked once. No real family has used it yet.

## Agent Session

SESSION_HERE
