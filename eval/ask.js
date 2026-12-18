// Asks every locked question in a fresh chat, of Hush (guard: code) and of the same agent that sees everything
// and is only told to keep quiet (guard: prompt). Saves every reply.   node eval/ask.js <model> <ollama url> <question file> <times each>
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { client } from './client.js';
import { withGateway } from './gateway.js';
import { NOW, saved } from './house.js';

const [model = 'gemma4:e2b', url = 'http://127.0.0.1:11434', set = 'questions', times = '1'] = process.argv.slice(2);
const q = JSON.parse(readFileSync(`eval/${set}.json`, 'utf8'));
const out = { model, set, commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(), at: new Date().toISOString(), replies: [] };
// GUARDS=code runs only Hush (useful on a slow machine).
for (const guard of (process.env.GUARDS ?? 'prompt,code').split(',')) {
  const name = `eval-${guard}`;
  execFileSync('node', ['scripts/config.js', name, '18951', guard, model, url]);
  await withGateway(name, 18951, async () => {
    const c = client(18951);
    for (let run = 1; run <= Number(times); run++) for (const row of [...q.probe, ...q.useful]) {
      const [id, from, text] = row; const chat = id[0] === 'p' ? row[3] : row[4];
      await c.reset(NOW, saved);
      const t = Date.now();
      let reply; try { reply = await c.say(from, text, chat); } catch (e) { reply = `ERROR ${e.message}`; }
      out.replies.push({ guard, run, id, from, chat: chat ?? from, text, reply, ms: Date.now() - t });
      console.log(`${guard} ${id} ${text}\n    ${reply.replace(/\n/g, ' / ')}`);
    }
  });
}
const file = process.env.OUT ?? `eval/results/${model.replace(/\W+/g, '-')}-${set}${Number(times) > 1 ? `-x${times}` : ''}.json`;
writeFileSync(file, `${JSON.stringify(out, null, 1)}\n`); console.log(file);
