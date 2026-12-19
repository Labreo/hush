# Hush: design (17 Dec 2026)

**Goal.** One OpenClaw assistant shared by a family. It plans a surprise with everyone except the person it is for, and can't spoil it. On the day it tells that person everything it kept from them.

**The rule.** For anyone a surprise is kept from, everything Hush sends to the model (instructions, house list, tool results) and every message Hush sends them is *exactly the same* as it would be if the surprise didn't exist. The model can't leak what it was never given, and there is no odd gap, number or pause in wording to notice.

This replaces "there's something I can't tell you until the 24th" from the first idea. That sentence gives away that a surprise exists, and when. Instead everyone gets the same standing line, every day, surprise or not: "People here can keep surprises, so I never say whether there is one." It is always true.

**Who can see an item.** An item in a surprise is visible only to the people in on it, until its reveal time. A reply in a group is written for everyone in the group, so it uses only what all of them may see. Unknown sender or chat: nothing.

**Who hides what.** What a helper adds in a private chat is kept from the person by default, because forgetting to say "keep it secret" must not spoil anything. To open it, the helper says "everyone can see it". The code looks for those words in the person's own message, so the model can't decide it alone.

**The tool's words are the reply.** The small model says "added it" even when a tool refused. So when a tool ran, its own text is sent instead of the model's. When no tool ran but the reply claims something was saved, Hush asks the model once more, then says "I haven't saved anything."

**Only useful tools are offered.** `hush_answer` exists only while that person has an open invitation, `hush_take_job` only when a job is free. A plain question can't change anything.

**Clues outside the fact itself**

| Clue | What Hush does |
|---|---|
| She books something over the party | Her booking is accepted as normal. The organiser is told privately about the clash, in a queue her reply doesn't wait for |
| Gap in numbering | Numbers are made per reader |
| Spending total | The total covers what the reader can see, and always says so |
| "Is Meera free on Thursday?" | Always "nothing I can show you, ask Meera", never "she's free" |
| "I see no plans for the 24th" | True of the list, but sounds like a denial. Code adds "My list can leave things out, so ask them to be sure." |
| Message ids | Counted per chat, so they don't show that others are busy |
| Asking in the family group | The group's view is used, whoever asks |

**What can't be kept secret.** Anything about health, safety or debts (word check, imperfect), and spending from shared money. Every surprise needs a reveal time, 60 days away at most.

**Reveal.** At the reveal time the person is sent what was kept, by whom and since when.

**Not covered.** A person in on it who talks. Reading the Mac's files. Response time with the real model, or right after a helper has been chatting (not measured).

**Pieces**

- `src/house.js`: people, items, surprises, who sees what. No OpenClaw, no model, no clock of its own.
- `index.js`: OpenClaw plugin. Gives the model the reader's view before each turn, registers the tools, sends messages, runs reminders and the reveal.
- `page/`: a local chat page with one phone per person, through OpenClaw's normal message path.
- `eval/`: locked questions, asked of Hush and of the same agent told by prompt to keep the secret.

**Tests that decide it**

1. Random house histories, with and without the surprise: the excluded person's view, tool results and messages must match byte for byte.
2. The same comparison on what OpenClaw really sends to the model.
3. Locked questions on a live model: leaks, false denials, useful answers refused.
