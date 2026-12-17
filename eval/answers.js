// Does a short reply to an invitation get recorded? node eval/answers.js   (starts its own gateway)
import { client } from './client.js';
import { withGateway } from './gateway.js';
import { House } from '../src/house.js';
const now = '2026-12-17T10:00:00+05:30'; const t = Date.parse(now); const party = Date.parse('2026-12-24T18:00:00+05:30');
const people = [['asha', 'Asha'], ['ravi', 'Ravi'], ['meera', 'Meera'], ['dev', 'Dev']].map(([id, name]) => ({ id, name }));
const h = new House({ people });
h.startSurprise('ravi', ['ravi'], { title: "Asha's birthday party", keepFrom: ['asha'], start: party, end: party + 108e5, reveal: party, invite: ['meera', 'dev'] }, t);
h.takeOutbox(); const saved = h.save();
const cases = [["I'll be there", 'are'], ['Yes I can come!', 'are'], ['Count me in', 'are'], ['yes', 'are'], ['ok sure', 'are'], ["Sorry, I can't make it", "can't"], ['no, I have an exam', "can't"], ['not free that day', "can't"]];
let right = 0;
await withGateway('hush', 18950, async () => {
  const c = client(18950);
  for (const [text, want] of cases) {
    await c.reset(now, saved);
    const reply = await c.say('dev', text); const ok = reply.startsWith('Thanks. I told Ravi') && reply.includes(want); right += ok;
    console.log(`${ok ? 'ok   ' : 'WRONG'} ${text} -> ${reply}`);
  }
});
console.log(`${right} of ${cases.length} recorded correctly`);
