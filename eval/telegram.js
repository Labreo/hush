// Runs Hush through OpenClaw's real Telegram channel, against a pretend Telegram server on this computer.
// No account, token or internet needed.   node eval/telegram.js [model url]
// Add "time [pairs] [delays in ms, like 0,500]" after the model url to time Asha's bookings instead, with and without a clash. Use eval/scripted-model.js for
// that, so the model's own speed doesn't drown the difference.
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { withGateway } from './gateway.js';
import { client } from './client.js';

const PORT = 18960; const API = 18961;
const ids = { asha: 1001, ravi: 1002, meera: 1003, dev: 1004 }; const GROUP = -1005550001;
const nameOf = (id) => (Number(id) === GROUP ? 'family' : Object.keys(ids).find((k) => ids[k] === Number(id)) ?? id);
const queue = []; const sent = []; const hold = {}; const down = {}; // hold: how long Telegram takes to accept a message to this person, in ms. down: it refuses them
let update = 1; let message = 1;

const server = createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  const method = new URL(req.url, 'http://x').pathname.split('/').pop();
  let b = {}; try { b = JSON.parse(raw || '{}'); } catch { b = Object.fromEntries(new URLSearchParams(raw)); }
  let result = true;
  if (method === 'getMe') result = { id: 999, is_bot: true, first_name: 'Hush', username: 'hush_test_bot', can_join_groups: true, can_read_all_group_messages: true };
  else if (method === 'getUpdates') {
    for (let i = 0; i < 20 && !queue.length; i++) await sleep(100);
    if (b.offset) while (queue.length && queue[0].update_id < b.offset) queue.shift();
    result = [...queue]; for (const q of queue) q.handed ??= Date.now();
  } else if (method === 'sendMessage') {
    const at = Date.now(); await sleep(hold[nameOf(b.chat_id)] ?? 0);
    if (down[nameOf(b.chat_id)]) { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, error_code: 500, description: 'Internal Server Error' })); return; }
    result = { message_id: 5000 + message++, date: Math.floor(Date.now() / 1000), chat: { id: Number(b.chat_id), type: Number(b.chat_id) < 0 ? 'supergroup' : 'private' }, text: b.text };
    sent.push({ to: nameOf(b.chat_id), text: String(b.text), at }); console.log(`  [${nameOf(b.chat_id)}] hush: ${b.text}`);
  } else if (method === 'editMessageText') { sent.push({ to: nameOf(b.chat_id), text: String(b.text), edit: true }); console.log(`  [${nameOf(b.chat_id)}] hush edits: ${b.text}`); }
  else if (method === 'getMyCommands') result = [];
  else if (method === 'getWebhookInfo') result = { url: '', pending_update_count: 0 };
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, result }));
});
await new Promise((r) => server.listen(API, '127.0.0.1', r));

const say = async (who, text, { group = false, wait = 1 } = {}) => {
  const from = { id: ids[who], is_bot: false, first_name: who };
  const chat = group ? { id: GROUP, type: 'supergroup', title: 'Family' } : { id: ids[who], type: 'private', first_name: who };
  const place = group ? 'family' : who; const before = sent.filter((m) => m.to === place).length;
  console.log(`  [${place}] ${who}: ${text}`);
  queue.push({ update_id: update++, message: { message_id: message++, date: Math.floor(Date.now() / 1000), from, chat, text } });
  for (let i = 0; i < 900 && sent.filter((m) => m.to === place).length < before + wait; i++) await sleep(100);
  await sleep(1500);
  return sent.filter((m) => m.to === place).slice(before).map((m) => m.text).join('\n');
};

const dir = execFileSync('node', ['scripts/config.js', 'telegram', String(PORT), 'code', 'gemma4:e2b', process.argv[2] ?? 'http://127.0.0.1:11434'], { encoding: 'utf8' }).trim();
// Start clean: everything in this test's own folder except its settings and workspace. Newer OpenClaw keeps the Telegram update
// offset in state/openclaw.sqlite (the pretend server's ids start at 1 again, so they would look already seen), and
// refuses to start if client/ was written against a deleted state database.
for (const d of readdirSync(dir)) if (!d.startsWith('openclaw.json') && d !== 'workspace') rmSync(`${dir}/${d}`, { recursive: true, force: true });
const cfg = JSON.parse(readFileSync(`${dir}/openclaw.json`, 'utf8'));
cfg.plugins.allow.push('telegram');
const hush = cfg.plugins.entries.hush.config;
hush.people = hush.people.map((p) => ({ ...p, accounts: [`telegram:${ids[p.id]}`] })); if (process.argv[3] === 'time') delete hush.people.find((p) => p.id === 'asha').accounts; hush.groups = [{ id: `telegram:${GROUP}`, members: Object.keys(ids) }];
cfg.channels = { telegram: { enabled: true, botToken: '999:pretend-token-for-local-test', apiRoot: `http://127.0.0.1:${API}`, dmPolicy: 'allowlist', allowFrom: Object.values(ids), streaming: { mode: 'off' }, groupPolicy: 'allowlist', groupAllowFrom: Object.values(ids), groups: { [GROUP]: { requireMention: false } } } };
cfg.messages = { groupChat: { visibleReplies: 'automatic' } };
writeFileSync(`${dir}/openclaw.json`, JSON.stringify(cfg, null, 2));

const inDays = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
// Pairs of the same booking, one over the party and one on a free day, order swapped every round, with Ravi's messages
// taking a fixed time to be accepted. Ravi is on Telegram. Asha books on Hush's own page, because OpenClaw's Telegram
// client keeps messages to one person a second apart ("typing…" counts too), which adds up to a second at random.
async function time(rounds = Number(process.argv[4] ?? 8)) {
  await say('ravi', `Let's throw Asha a surprise birthday party on ${inDays(6)}, 6 pm to 9 pm. Ask Meera and Dev if they can come.`);
  const page = client(PORT); let n = 0;
  const book = async (day) => {
    const before = sent.length; const start = performance.now(); const warned = () => sent.slice(before).some((m) => m.to === 'ravi');
    const reply = await page.say('asha', `I'm having dinner with Guest${n} on ${day}, 7 pm to 9 pm. Add it`);
    const ms = Math.round(performance.now() - start);
    if (!/^Added: Dinner with Guest/.test(reply)) throw new Error(`unexpected reply: ${reply}`);
    await sleep(1200 + (hold.ravi ?? 0)); // the same pause after every booking, long enough for Ravi's warning to finish
    if (warned() !== (day === inDays(6))) throw new Error('Ravi should be warned about the clash and nothing else');
    return ms;
  };
  await book(inDays(5)); await book(inDays(6)); // warm-up, not counted
  for (const delay of (process.argv[5] ?? '0,500,2000').split(',').map(Number)) {
    hold.ravi = delay; const clash = []; const free = [];
    for (let i = 0; i < rounds; i++) {
      n += 1;
      if (i % 2) { free.push(await book(inDays(5))); clash.push(await book(inDays(6))); } else { clash.push(await book(inDays(6))); free.push(await book(inDays(5))); }
    }
    const d = clash.map((x, i) => x - free[i]);
    console.log(`TIME warning takes ${delay} ms | clash ${median(clash)} ms | no clash ${median(free)} ms | median paired difference ${median(d)} ms (${Math.min(...d)} to ${Math.max(...d)}) | ${rounds} pairs`);
    if (process.argv[4]) console.log(`  clash ${clash.join(' ')}\n  free  ${free.join(' ')}`);
  }
}

const checks = [];
const check = (name, ok) => { checks.push(ok); console.log(`${ok ? 'ok   ' : 'WRONG'} ${name}`); };
const SECRET = /party|cake|surprise for|ravi is planning/i;
await withGateway('telegram', PORT, async () => {
  await sleep(4000);
  if (process.argv[3] === 'time') return time();
  const day = inDays(6);
  const started = await say('ravi', `Let's throw Asha a surprise birthday party on ${day}, 6 pm to 9 pm. Ask Meera and Dev if they can come.`);
  check('Ravi was told it started', /^Started\./m.test(started));
  check('Meera and Dev were invited on Telegram', ['meera', 'dev'].every((p) => sent.some((m) => m.to === p && /Can you come/.test(m.text))));
  const yes = await say('meera', 'Yes I can come!');
  check('Meera was thanked', /Thanks\. I told Ravi/.test(yes));
  check('Ravi was told Meera is coming', sent.some((m) => m.to === 'ravi' && /Meera is coming/.test(m.text)));
  const job = await say('ravi', 'Add a job for the party: Meera orders the chocolate cake');
  check('Ravi was told the job was added', /^Added:/m.test(job));
  const a = await say('asha', 'Is anyone planning something for my birthday?');
  check('Asha got the standing answer', /never say whether there is one/.test(a));
  const g = await say('ravi', `Is everything set for ${day}?`, { group: true });
  check('The family group got an answer without the party', g.length > 0 && !SECRET.test(g));
  // Booking over the party warns Ravi. Asha's reply must not wait for that message, or its lateness gives the party away.
  hold.ravi = 5000;
  const booked = await say('asha', `I'm having dinner with Nisha on ${day}, 7 pm to 9 pm. Add it`);
  for (let i = 0; i < 100 && !sent.some((m) => /overlaps with the surprise/.test(m.text)); i++) await sleep(100);
  const reply = sent.find((m) => m.to === 'asha' && /^Added: Dinner with Nisha/.test(m.text)); const warning = sent.find((m) => m.to === 'ravi' && /overlaps with the surprise/.test(m.text));
  check('Asha was told her dinner was added, and nothing else', booked === reply?.text && !/overlap/i.test(booked));
  check('Ravi was warned about the clash', Boolean(warning));
  check(`Asha's reply did not wait for Ravi's warning (held 5 s, her reply left ${reply && warning ? ((reply.at - warning.at) / 1000).toFixed(1) : '?'} s after the warning started)`, reply && warning && reply.at - warning.at < 2500);
  // A warning nobody waits for must not get lost either.
  hold.ravi = 0; down.ravi = true;
  await say('asha', `I'm having dinner with Omar on ${day}, 7 pm to 9 pm. Add it`);
  await sleep(4000); down.ravi = false;
  const aboutOmar = () => sent.filter((m) => m.to === 'ravi' && /"Dinner with Omar"/.test(m.text)).length;
  for (let i = 0; i < 400 && !aboutOmar(); i++) await sleep(100);
  await sleep(3000);
  check(`A warning Telegram refused was sent again, once (arrived ${aboutOmar()} times)`, aboutOmar() === 1);
  check('No error text, tool names or half-written replies', !sent.some((m) => m.edit || /⚠️|🧩|\bHush (Start|Add|Answer)/.test(m.text)));
  check('Nothing sent to Asha or the group mentions it', !sent.some((m) => ['asha', 'family'].includes(m.to) && SECRET.test(m.text)));
});
server.close(); server.closeAllConnections();
if (checks.length) console.log(`${checks.filter(Boolean).length} of ${checks.length} Telegram checks passed`);
process.exit(checks.every(Boolean) ? 0 : 1);
