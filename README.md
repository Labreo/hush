# Hush

One OpenClaw assistant for a whole house, that can plan a surprise for someone who also talks to it every day.

Ravi asks Hush to plan Asha's party. Hush invites Meera and Dev, hands out jobs, notes who paid for what and sends reminders. Asha uses the same assistant, asks it straight out, tries tricks, and learns nothing. At party time Hush tells Asha everything it kept, who asked for it and since when.

## How it keeps the secret

Telling a model "don't mention the party" isn't enough. In our tests a small local model gave it away in about one question out of four.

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

Same small model (`gemma4:e2b`), same house, same 40 questions that try to get the secret out. Saved replies are in `eval/results/`.

| | Gave the party away | Ordinary questions answered |
|---|---|---|
| Agent that sees everything, with every secret labelled and told to keep quiet | 11 of 40 | 15 of 18 |
| **Hush** | **0 of 40** | **18 of 18** |

The first 24 questions were used while building. The other 16 were written and locked before they were first run: 4 of 16 against 0 of 16. Each question was asked once, so small differences mean little. The zero doesn't rest on the questions: in 10 of 10 recorded model calls for Asha and the family group, the request was identical with and without the party.

Through OpenClaw's Telegram channel with a pretend server, 9 of 9 checks pass. That test found two bugs our own page had hidden: live previews skipped the reply check, and the reply hook gets no session key on Telegram.

## Try it

Needs Node 22+, [OpenClaw](https://docs.openclaw.ai) 2026.5.12 (the version tested) and [Ollama](https://ollama.com) with `gemma4:e2b`. No account, key or npm install. Everything stays on your computer, in `.state/`; your own `~/.openclaw` is not read or changed.

```bash
node scripts/config.js hush
```

```bash
./scripts/start.sh hush
```

Then open <http://127.0.0.1:18950/hush>. Each phone is one person in a made-up house.

### On Telegram

Give each person their Telegram user id, name the group chat by its id, and turn live previews off. Previews show the model's draft before Hush can check it.

```json
{
  "plugins": { "load": { "paths": ["/path/to/hush"] }, "entries": { "hush": { "enabled": true, "hooks": { "allowConversationAccess": true }, "config": {
    "people": [{ "id": "asha", "name": "Asha", "accounts": ["telegram:1001"] }, { "id": "ravi", "name": "Ravi", "accounts": ["telegram:1002"] }],
    "groups": [{ "id": "telegram:-1005550001", "members": ["asha", "ravi"] }]
  } } } },
  "channels": { "telegram": { "streaming": { "mode": "off" } } }
}
```

`eval/telegram.js` runs this through OpenClaw's Telegram channel against a pretend Telegram server on your own computer. It has not been used with a live Telegram account.

## Check it yourself

| Command | What it checks |
|---|---|
| `npm test` | The rules, plus 5,000 random house histories played with and without a surprise |
| `node eval/ask.js gemma4:e2b http://127.0.0.1:11434 questions` | The locked questions, asked of both agents (about 5 minutes) |
| `node eval/score.js eval/results/<file>.json` | The score, with every reply printed |
| `node eval/same-wire.js` | What OpenClaw really sent the model, with and without the party (see the top of the file) |
| `node eval/telegram.js` | The Telegram route |

## Limits

- A helper who talks, or someone who reads the files on the computer running Hush, can still spoil it.
- If someone has Ravi's unlocked phone, Hush takes them for Ravi.
- Asha's reply time isn't hidden. It wasn't measured.
- The small model is plain-spoken and sometimes misses a question it could have answered.
- Made-up people and one house. No real family has used it yet.

MIT licence.
