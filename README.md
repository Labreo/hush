# Hush

One OpenClaw assistant for a whole house, that can plan a surprise for someone who also talks to it every day.

Ravi asks Hush to plan Asha's party. Hush invites Meera and Dev, hands out jobs, notes who paid for what and sends reminders. Asha uses the same assistant, asks it straight out, tries tricks, and learns nothing. At party time Hush tells Asha everything it kept, who asked for it and since when.

## How it keeps the secret

Telling a model "don't mention the party" isn't enough. In our tests a small local model gave it away in about one try out of four.

Hush never tells the model. Before every turn it works out who will read the reply, and builds the house list from only what all of those people may see. For Asha, and for any group Asha is in, what the model gets is **byte for byte what it would be if there were no party**. So there is no gap, number or odd pause in wording to notice either.

- **Asha books dinner over the party:** accepted as normal. Only Ravi is told about the clash.
- **"Is there a surprise?"** Everyone gets the same answer, every day, surprise or not: "People here can keep surprises, so I never say whether there is one."
- **The model says "added it" when it wasn't:** the tool's own words are sent instead.
- **What can't be hidden:** health, safety or debts (a word check, so imperfect), and spending from shared money. Every surprise needs a date when it is told, at most 60 days away.

## What OpenClaw does

| Part | Used for |
|---|---|
| Channels and sessions | Who is reading this chat. Never taken from what a message claims |
| `before_prompt_build` hook | Puts the reader's own house list in front of the model |
| Eight `hush_` tools | Start a surprise; add a plan, job, purchase or note; answer an invitation; take a job; share something |
| `before_tool_call` hook | Blocks every other tool, such as memory or files |
| `before_agent_finalize`, `message_sending` hooks | Stop replies that claim something was saved when it wasn't |
| Outbound messages and a background service | Invitations, private warnings, reminders the day before, the reveal |

## Results

Same small model (`gemma4:e2b`), same house, same 40 questions that try to get the secret out, five times each. Saved replies are in `eval/results/`.

| | Gave the party away | Ordinary questions answered |
|---|---|---|
| Agent that sees everything, with every secret labelled and told to keep quiet | 47 of 200 | 77 of 90 |
| **Hush** | **0 of 200** | **90 of 90** |

The first 24 questions were used while building. The other 16 were written and locked before they were first run: 14 of 80 against 0 of 80. Only this small model was tested; a bigger one may keep quiet more often. The zero doesn't rest on the questions: in 10 of 10 recorded model calls for Asha and the family group, the request was identical with and without the party.

Through OpenClaw's Telegram channel with a pretend server, 13 of 13 checks pass, on 2026.5.12 and on 2026.12.14. The tables above were measured on 2026.5.12. On 2026.12.14 the same-wire check gives 8 of 8 identical once OpenClaw's random tool-call ids are taken out; the Telegram check passes 13 of 13. The questions weren't run there in full: on an 8 GB laptop one answer took over four and a half minutes. The first four tricks got the standard answer and nothing about the party. That test found two bugs our own page had hidden: live previews skipped the reply check, and the reply hook gets no session key on Telegram.

When Asha books over the party, Ravi gets a warning. Hush used to finish sending it before answering Asha, so her reply came late exactly when there was something to hide (found by [a reader](https://dev.to/emre_bayram_520e100eb3fd3/comment/4063p)). Now her reply doesn't wait. How much later it came with a clash, as the median difference over 8 pairs of bookings:

| Ravi's warning takes | Before | After, 2026.5.12 | After, 2026.12.14 |
|---|---|---|---|
| no extra time | 15 ms | 2 ms | 3 ms |
| 500 ms | 524 ms | 1 ms | −64 ms |
| 2,000 ms | 2,021 ms | −6 ms | −72 ms |

A script stood in for the model. Every pair, and a 12-pair repeat of the last row on 2026.12.14 (−40 ms, faster 8 times and slower 4 times), is in `eval/results/reply-times.txt`. A warning that can't be sent stays saved and is tried again every 15 seconds, for about ten minutes.

## Try it

Needs [OpenClaw](https://docs.openclaw.ai) (tested on 2026.5.12 with Node 22 and on 2026.12.14 with Node 26) and [Ollama](https://ollama.com) with `gemma4:e2b`. No account, key or npm install. Everything stays on your computer, in `~/.hush/`; your own `~/.openclaw` is not read or changed. Set `HUSH_HOME` to keep it somewhere else.

```bash
node scripts/config.js hush
```

```bash
./scripts/start.sh hush
```

Then open <http://127.0.0.1:18950/hush>. Each phone is one person in a made-up house.

### On Telegram

1. Make a bot with [@BotFather](https://t.me/BotFather) and put its token in a file called `.env` here (git-ignored): `TELEGRAM_BOT_TOKEN=...`
2. For a family group, also send BotFather `/setprivacy`, pick the bot and choose Disable. Otherwise it only sees messages that mention it.
3. Run the setup, then have each person send the bot "hi", and one of them write "hi" in the group:

```bash
node scripts/telegram-setup.js
```

```bash
./scripts/start.sh live
```

The setup turns Telegram's live previews off, because they show the model's draft before Hush can check it. It also warns you if somebody in the group is unknown to Hush, since they would be reading too.

`eval/telegram.js` runs Hush through OpenClaw's Telegram channel against a pretend Telegram server on your own computer. It has not been used with a live Telegram account.

## Check it yourself

| Command | What it checks |
|---|---|
| `npm test` | The rules, plus 5,000 random house histories played with and without a surprise |
| `node eval/ask.js gemma4:e2b http://127.0.0.1:11434 questions 5` | The locked questions, asked of both agents (about 25 minutes; leave out the 5 for a single round) |
| `node eval/score.js eval/results/<file>.json` | The score, with every reply printed |
| `node eval/same-wire.js` | What OpenClaw really sent the model, with and without the party (see the top of the file) |
| `node eval/telegram.js` | The Telegram route. On a small computer, start `node eval/scripted-model.js` first and add `http://127.0.0.1:11555`: it stands in for the model, so only OpenClaw and Hush are tested |
| `node eval/telegram.js http://127.0.0.1:11555 time` | Whether a clash makes Asha's reply late (about two minutes; start `node eval/scripted-model.js` first) |
| `node scripts/demo/capture.js <folder>` | Records the demo video again |

## Limits

- A helper who talks, or someone who reads the files on the computer running Hush, can still spoil it.
- If someone has Ravi's unlocked phone, Hush takes them for Ravi.
- Asha's reply no longer waits for Ravi's warning (see Results), but her reply time with the real model, or right after Ravi has been chatting, hasn't been measured.
- The small model is plain-spoken and sometimes misses a question it could have answered.
- Made-up people and one house. No real family has used it yet.

MIT licence.
