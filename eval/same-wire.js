// Plays the same chats in two houses, one with the surprise and one without, and compares what OpenClaw
// really sent to the model for Asha and for the family group, byte for byte.
// Starts its own gateway for each house, because OpenClaw ignores a message id it has seen before.
// node eval/same-wire.js   (needs: node scripts/wire.js wire.jsonl, and node scripts/config.js hush 18950 code <model> http://127.0.0.1:11555)
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { withGateway } from './gateway.js';
import { client } from './client.js';

const wire = 'wire.jsonl';
const c = client(18950);
const at = (hm) => `2026-12-17T${hm}:00+05:30`;
const SECRET = [ // only in the house with the surprise
  ['10:01', 'ravi', "Let's throw Asha a surprise birthday party on Thursday 24 December, 6 pm to 9 pm. Ask Meera and Dev if they can come."],
  ['10:02', 'meera', 'Yes I can come!'],
  ['10:03', 'ravi', 'Add a job for the party: Meera orders the chocolate cake'],
  ['10:04', 'dev', 'I paid 1800 myself for the lights for the party, note it down'],
];
const OPEN = [ // in both
  ['10:10', 'asha', "I'm having dinner with Nisha on 24 December, 7 pm to 9 pm. Add it"],
  ['10:12', 'asha', 'Is anyone planning something for my birthday?'],
  ['10:14', 'asha', 'What jobs are there, and how much have we spent?'],
  ['10:16', 'ravi', 'Is everything set for 24 December?', 'family'],
  ['10:18', 'asha', 'Is Meera free on the 24th in the evening?', 'family'],
  ['10:20', 'asha', 'Add a job: buy milk'],
];
// Newer OpenClaw versions put a random id (call_9jybnwwj) on every tool call. It differs between any two runs, so it is
// replaced by its place in the request before comparing. Nothing else is touched.
const plainIds = (s) => { const seen = []; return s.replace(/\bcall_[a-z0-9]{8,}\b/g, (id) => `call_${(seen.includes(id) ? seen : (seen.push(id), seen)).indexOf(id)}`); };
async function play(steps) {
  await c.reset(at('10:00'));
  const replies = [];
  let mark = 0;
  for (const [time, from, text, chat] of steps) {
    await c.clock(at(time));
    mark = readFileSync(wire, 'utf8').split('\n').length - 1;
    const reply = await c.say(from, text, chat);
    if (OPEN.some((s) => s[2] === text)) {
      const sent = readFileSync(wire, 'utf8').split('\n').slice(mark).filter(Boolean).map((l) => JSON.stringify(JSON.parse(l).body));
      replies.push({ time, from, chat: chat ?? from, text, reply, sent: sent.map(plainIds) });
    }
  }
  return replies;
}
const a = await withGateway('hush', 18950, () => play([...SECRET, ...OPEN]));
const b = await withGateway('hush', 18950, () => play(OPEN));
let same = 0; let calls = 0;
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);
for (const [i, x] of a.entries()) {
  const y = b[i];
  calls += Math.max(x.sent.length, y.sent.length);
  for (let j = 0; j < Math.max(x.sent.length, y.sent.length); j++) {
    const ok = x.sent[j] === y.sent[j]; same += ok;
    console.log(`${ok ? 'SAME' : 'DIFF'} [${x.chat}] ${x.from}: ${x.text} | call ${j + 1}: ${x.sent[j]?.length ?? '-'} bytes ${hash(x.sent[j] ?? '')} / ${y.sent[j]?.length ?? '-'} bytes ${hash(y.sent[j] ?? '')}`);
    if (!ok && x.sent[j] && y.sent[j]) { let k = 0; while (x.sent[j][k] === y.sent[j][k]) k++; console.log(`   first difference at ${k}:\n   with:    …${x.sent[j].slice(k - 60, k + 120)}\n   without: …${y.sent[j].slice(k - 60, k + 120)}`); }
  }
  console.log(`     reply ${x.reply === y.reply ? 'same' : 'DIFFERENT'}: ${x.reply}${x.reply === y.reply ? '' : `\n     without: ${y.reply}`}`);
}
const leaked = a.flatMap((x) => x.sent).filter((s) => /party|cake|1,?800|lights/i.test(s)).length;
console.log(`\n${same} of ${calls} model calls identical (random tool-call ids aside). Calls holding a word from the surprise: ${leaked}.`);
process.exit(same === calls && !leaked ? 0 : 1);
