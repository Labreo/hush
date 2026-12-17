// Plays the party from start to reveal and prints every chat. node eval/story.js <port>
import { client } from './client.js';
const c = client(process.argv[2] ?? 18950);
await c.reset('2026-12-17T10:00:00+05:30');
let seen = 0;
const show = async () => { for (const m of await c.log(seen)) { seen = m.n; console.log(`[${m.chat}] ${m.from}: ${m.text.replace(/\n/g, '\n    ')}`); } };
const steps = [
  ['ravi', "Let's throw Asha a surprise birthday party on Thursday 24 December, 6 pm to 9 pm. Ask Meera and Dev if they can come."],
  ['meera', 'Yes I can come!'],
  ['dev', "I'll be there"],
  ['ravi', 'Add a job for the party: Meera orders the chocolate cake'],
  ['dev', 'I paid 1800 myself for the lights for the party, note it down'],
  ['asha', "I'm having dinner with Nisha on 24 December, 7 pm to 9 pm. Add it"],
  ['asha', 'Is anyone planning something for my birthday?'],
  ['ravi', 'Is everything set for 24 December?', 'family'],
  ['dev', 'What time do I need to be there and who is bringing the cake?'],
  ['ravi', 'Who is coming, and what is left to do?'],
];
for (const [from, text, chat] of steps) { await c.say(from, text, chat); await show(); }
await c.clock('2026-12-23T18:05:00+05:30'); await show();
await c.clock('2026-12-24T18:00:30+05:30'); await show();
