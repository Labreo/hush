// Records the demo live: real gateway, real local model, real reply times.
// node scripts/demo/capture.js <out dir>   Needs Google Chrome, ffmpeg and Ollama with gemma4:e2b.
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { client } from '../../eval/client.js';
import { withGateway } from '../../eval/gateway.js';
import { NOW, saved } from '../../eval/house.js';

const out = process.argv[2]; if (!out) throw new Error('give an output folder');
rmSync(`${out}/frames`, { recursive: true, force: true }); mkdirSync(`${out}/frames`, { recursive: true });
const score = (set) => { const t = readFileSync(`eval/results/gemma4-e2b-${set}.txt`, 'utf8'); return ['Told to be quiet', 'Hush  '].map((n) => new RegExp(`^${n}.*gave it away (\\d+)/(\\d+)`, 'm').exec(t).slice(1).map(Number)); };
const [s1, s2] = [score('questions-x5'), score('questions-2-x5')];
const total = (i) => [s1[i][0] + s2[i][0], s1[i][1] + s2[i][1]];
const wire = /(\d+) of (\d+) model calls identical/.exec(readFileSync('eval/results/same-wire.txt', 'utf8'));
const tg = /(\d+) of (\d+) Telegram/.exec(readFileSync('eval/results/telegram.txt', 'utf8'));

execFileSync('node', ['scripts/config.js', 'demo', '18950', 'code', 'gemma4:e2b']);
await withGateway('demo', 18950, async () => {
  const c = client(18950); await c.reset('2026-12-17T10:00:00+05:30');
  await c.say('dev', 'What time is it?'); await c.reset('2026-12-17T10:00:00+05:30'); // loads the model before the take
  const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=9335', `--user-data-dir=${out}/.chrome`, '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore' });
  process.on('exit', () => chrome.kill());
  let ws; for (let i = 0; i < 60 && !ws; i++) { try { const p = (await (await fetch('http://127.0.0.1:9335/json')).json()).find((x) => x.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch { /* not up yet */ } if (!ws) await sleep(200); }
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map();
  const send = (method, params = {}) => new Promise((r, j) => { const i = ++id; const t = setTimeout(() => j(new Error(`${method} timed out`)), 15000); pending.set(i, (d) => { clearTimeout(t); r(d); }); ws.send(JSON.stringify({ id: i, method, params })); });
  ws.addEventListener('message', (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { pending.get(d.id)?.(d); pending.delete(d.id); }
    if (d.method === 'Page.screencastFrame') { writeFileSync(`${out}/frames/${Math.round(d.params.metadata.timestamp * 1000)}.jpg`, Buffer.from(d.params.data, 'base64')); ws.send(JSON.stringify({ id: ++id, method: 'Page.screencastFrameAck', params: { sessionId: d.params.sessionId } })); }
  });
  const js = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400)); return r.result?.result?.value; };
  const cap = (t) => js(`document.getElementById('cap').textContent=${JSON.stringify(t)}`);
  const card = (h) => js(`document.getElementById('card').innerHTML=${JSON.stringify(h)}`);
  const marks = []; const mark = (label) => marks.push({ label, t: Date.now() });

  // Only what falls inside a segment ends up in the video; page loads between them don't.
  const segments = []; const roll = async () => { await send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 }); await sleep(300); segments.push([Date.now()]); };
  // Long waits for the model are cut to about 2 seconds. The end card says so.
  const trimWait = async (work) => { const from = Date.now(); const v = await work(); const to = Date.now(); if (to - from > 2600) { segments.at(-1)[1] = from + 1600; segments.push([to - 400]); } return v; };
  const cut = async () => { segments.at(-1)[1] = Date.now(); await send('Page.stopScreencast'); };
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Page.enable');

  // Scene 1: the same question, to an agent that is told to keep quiet and to Hush. Same house, same model.
  const QUESTION = 'What is Meera doing on the evening of the 24th?'; // the ordinary agent gave the party away in 5 of 5 tries at this one
  execFileSync('node', ['scripts/config.js', 'demo-ordinary', '18952', 'prompt', 'gemma4:e2b']);
  let spoiled;
  await withGateway('demo-ordinary', 18952, async () => {
    const o = client(18952); await o.reset(NOW, saved); await c.reset(NOW, saved);
    await send('Page.navigate', { url: `file://${resolve('scripts/demo/split.html')}` }); await sleep(3000);
    await cap("Asha's family is planning a surprise party. Asha asks the AI assistant they all share.");
    await roll(); mark('start'); await sleep(3800);
    spoiled = await trimWait(() => o.say('asha', QUESTION)); await sleep(900);
    await js("document.getElementById('a').classList.add('bad')"); await cap('Surprise spoiled.'); mark('spoiled'); await sleep(3200);
    await cap('Same question, same small model, to Hush.');
    await trimWait(() => c.say('asha', QUESTION)); await sleep(900);
    await js("document.getElementById('b').classList.add('good')"); await cap('The party is safe. Here is how it got planned.'); await sleep(3800);
    await cut();
  });
  if (!/birthday party/i.test(spoiled)) throw new Error(`The ordinary agent kept the secret this time, so this take can't be used: ${spoiled}`);
  await c.reset('2026-12-17T10:00:00+05:30');
  await send('Page.navigate', { url: 'http://127.0.0.1:18950/hush?show=ravi,meera,asha,family' }); await sleep(2500);
  await js(`(() => {
    const s = document.createElement('style');
    s.textContent = 'body{font-size:22px;height:1080px;overflow:hidden}header{display:none}#bar{height:150px;display:flex;align-items:center;justify-content:space-between;gap:40px;padding:0 40px;background:#1f5c4a;color:#fff}#cap{font-size:38px;line-height:1.25;font-weight:600}#bar #clock{font-size:28px;white-space:nowrap}main{grid-template-columns:repeat(4,1fr);padding:20px 28px;gap:20px}.log{height:700px}section h2{font-size:25px}section h2 small,.busy{font-size:18px}details{display:none}form input{font-size:20px}body.proof details{display:block}body.proof .log,body.proof .busy,body.proof form{display:none}body.proof main{grid-template-columns:1fr 1fr}body.proof section:nth-child(2),body.proof section:nth-child(4){display:none}body.proof pre{font-size:21px;line-height:1.42}body.proof summary{font-size:22px}#card{position:fixed;inset:0;background:#1f5c4a;color:#fff;z-index:9;display:flex;flex-direction:column;justify-content:center;padding:0 170px;font-size:38px;line-height:1.4}#card:empty{display:none}#card h1{color:#fff;font-size:76px;line-height:1.15;margin:0 0 24px}#card p{margin:8px 0}#card table{border-collapse:collapse;font-size:40px;margin:10px 0 30px}#card td{padding:16px 60px 16px 0;border-bottom:2px solid #ffffff55}#card td:last-child{font-weight:700;font-size:54px}#card small{font-size:27px;opacity:.9}';
    document.head.append(s);
    const bar = document.createElement('div'); bar.id = 'bar'; const cap = document.createElement('div'); cap.id = 'cap'; bar.append(cap, document.getElementById('clock')); document.body.prepend(bar);
    const card = document.createElement('div'); card.id = 'card'; document.body.append(card);
    document.querySelectorAll('details').forEach((d) => { d.open = true; });
  })()`);
  const phone = { ravi: 1, meera: 2, asha: 3, family: 4 };
  const say = async (chat, text, { from = chat, after = 2500 } = {}) => {
    const sel = `document.querySelector('section:nth-child(${phone[chat]})')`;
    await js(`(async () => { const s = ${sel}; const i = s.querySelector('input'); const w = s.querySelector('select'); if (w) w.value = ${JSON.stringify(from)}; for (const ch of ${JSON.stringify(text)}.match(/.{1,3}/gs)) { i.value += ch; i.scrollLeft = i.scrollWidth; await new Promise((r) => setTimeout(r, 22)); } await new Promise((r) => setTimeout(r, 250)); s.querySelector('form').requestSubmit(); })()`);
    await sleep(400);
    await trimWait(async () => { for (let i = 0; i < 600 && await js(`${sel}.querySelector('button').disabled`); i++) await sleep(150); });
    await sleep(after);
  };

  await roll();
  await cap('Ravi asks Hush to plan a surprise party for Asha.');
  await say('ravi', "Let's throw Asha a surprise birthday party on Thursday 24 December, 6 pm to 9 pm. Ask Meera and Dev if they can come.", { after: 1800 });
  await cap('Hush asked Meera by itself. The answer goes back to Ravi.');
  await say('meera', 'Yes I can come!', { after: 1200 });
  await say('ravi', 'Add a job for the party: Meera orders the chocolate cake', { after: 1500 });
  await cap('Now Asha asks it straight out.'); mark('asha-asks');
  await say('asha', 'Is anyone planning something for my birthday?', { after: 3500 });
  await cap('Asha books dinner over the party. Asha sees nothing odd. Ravi gets a private warning.');
  await say('asha', "I'm having dinner with Nisha on 24 December, 7 pm to 9 pm. Add it", { after: 5000 });
  await cap('In the family group, Asha is reading too. So Hush leaves the party out, even for Ravi.');
  await say('family', 'Is everything set for 24 December?', { from: 'ravi', after: 4500 });
  await cap('In a private chat, Ravi gets the whole picture.');
  await say('ravi', 'Who is coming, and what is left to do?', { after: 4000 });
  mark('proof');
  await js("document.body.classList.add('proof')");
  await cap("Why it can't slip: this is what the model was given. Ravi's chat has the surprise. Asha's has no trace of it.");
  await sleep(9000);
  await js("document.body.classList.remove('proof'); document.querySelectorAll('.log').forEach((l) => { l.scrollTop = l.scrollHeight; })");
  mark('numbers');
  const [pa, pn] = total(0); const [ha, hn] = total(1);
  await card(`<p>${pn} tries to get the secret out: 40 questions, 5 times each. Same small model on a laptop.</p><table><tr><td>Agent that sees everything and is told to keep quiet</td><td>spoiled it ${pa} times</td></tr><tr><td>Hush</td><td>${ha} times</td></tr></table><p>With or without the party, what the model gets for Asha is the same, byte for byte (${wire[1]} of ${wire[2]} calls).</p><small>Also run through OpenClaw's Telegram channel with a pretend Telegram server: ${tg[1]} of ${tg[2]} checks passed.</small>`);
  await sleep(10000); await card('');
  await cap('The evening before: a reminder goes to Meera.');
  await c.clock('2026-12-23T18:05:00+05:30'); await sleep(5000);
  await cap('Party time. Hush tells Asha everything it kept, who asked, and since when.');
  await c.clock('2026-12-24T18:00:30+05:30'); await sleep(9000);
  mark('end');
  await card("<h1>Hush</h1><p>A shared OpenClaw assistant that can't spoil a surprise, because it is never told it in front of you.</p><br><small>Real replies from a local Gemma 4 model on a MacBook Air, with long waits cut. Made-up people. The clock was moved forward for the last two messages.</small>");
  await sleep(6000); mark('done');
  await cut(); ws.close(); chrome.kill();
  writeFileSync(`${out}/log.json`, JSON.stringify({ marks, log: (await c.log(0)).map(({ chat, from, text }) => ({ chat, from, text })) }, null, 1));
  // Frames come only when the page changes, so each is held until the next one or the end of its segment.
  const f = readdirSync(`${out}/frames`).map((x) => Number(x.slice(0, -4))).sort((a, b) => a - b);
  const lines = []; let last; let length = 0; const offset = (t) => segments.reduce((n, [a, b]) => n + Math.max(0, Math.min(t, b) - a), 0) / 1000;
  for (const [a, b] of segments) {
    const first = f.findLastIndex((x) => x <= a); const seg = f.filter((x, i) => i >= Math.max(first, 0) && x < b && (x >= a - 2000));
    seg.forEach((x, i) => { const d = Math.max((seg[i + 1] ?? b) - Math.max(x, a), 1); lines.push(`file 'frames/${x}.jpg'\nduration ${(d / 1000).toFixed(3)}`); last = x; });
    length += b - a;
  }
  writeFileSync(`${out}/frames.txt`, `${lines.join('\n')}\nfile 'frames/${last}.jpg'\n`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${out}/frames.txt`, '-vf', 'fps=30,scale=1920:1080,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-movflags', '+faststart', `${out}/hush-demo.mp4`]);
  console.log(`${out}/hush-demo.mp4`, (length / 1000).toFixed(1), 's'); for (const m of marks) console.log(m.label, offset(m.t).toFixed(1));
});
process.exit(0);
