// Sets Hush up with a real Telegram bot, in ~/.hush/live only. Put TELEGRAM_BOT_TOKEN=... in .env first.
// node scripts/telegram-setup.js   then everyone writes "hi" to the bot, and once in the family group.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const env = existsSync('.env') ? Object.fromEntries(readFileSync('.env', 'utf8').split('\n').map((l) => /^(\w+)=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2].trim()])) : {};
const token = env.TELEGRAM_BOT_TOKEN;
if (!token) { console.error('Put TELEGRAM_BOT_TOKEN=<token from BotFather> in the file .env in this folder.'); process.exit(1); }
const root = process.env.TELEGRAM_API ?? 'https://api.telegram.org'; // the tests point this at a pretend server
const call = async (method, body = {}) => {
  let r; try { r = await (await fetch(`${root}/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json(); } catch (e) { throw new Error(`${method}: can't reach Telegram (${e.cause?.code ?? e.name})`); } // never prints the address, which holds the token
  if (!r.ok) throw new Error(`${method}: ${r.description}`);
  return r.result;
};
const me = await call('getMe');
console.log(`Bot: @${me.username}`);
if (!me.can_read_all_group_messages) console.log('In groups the bot can only see messages that mention it. In BotFather: /setprivacy > your bot > Disable, then remove the bot from the group and add it again.');
console.log('Ask each person to send the bot "hi", and one person to write "hi" in the family group. Press Enter here when everyone is listed.');

const people = new Map(); let group; let offset = 0; let done = false;
const rl = createInterface({ input: process.stdin }); rl.once('line', () => { done = true; });
while (!done) {
  for (const u of await call('getUpdates', { offset, timeout: 2 })) {
    offset = u.update_id + 1; const m = u.message; if (!m?.from || m.from.is_bot) continue;
    if (m.chat.type === 'private' && !people.has(m.from.id)) { people.set(m.from.id, m.from.first_name); console.log(`  person: ${m.from.first_name}`); }
    if (/group/.test(m.chat.type) && group?.id !== m.chat.id) { group = { id: m.chat.id, title: m.chat.title }; console.log(`  group: ${m.chat.title}`); }
  }
}
rl.close();
await call('getUpdates', { offset, timeout: 0 }); // the "hi" messages are done with, so Hush won't answer them later
if (people.size < 3) { console.error(`Only ${people.size} people wrote to the bot. A surprise needs at least 3.`); process.exit(1); }
const names = [...people.values()].map((n) => n.toLowerCase());
if (new Set(names).size < names.length) { console.error('Two people have the same first name. One of them has to change it in Telegram for now.'); process.exit(1); }

const dir = execFileSync('node', ['scripts/config.js', 'live', '18970', 'code', 'gemma4:e2b'], { encoding: 'utf8' }).trim();
const cfg = JSON.parse(readFileSync(`${dir}/openclaw.json`, 'utf8'));
const ids = [...people.keys()];
cfg.plugins.allow.push('telegram');
Object.assign(cfg.plugins.entries.hush.config, {
  page: false, // the test page can speak as anyone, so it stays off with real people
  people: ids.map((id) => ({ id: `p${id}`, name: people.get(id), accounts: [`telegram:${id}`] })),
  groups: group ? [{ id: `telegram:${group.id}`, members: ids.map((id) => `p${id}`) }] : [],
});
cfg.channels = { telegram: { enabled: true, botToken: token, ...(process.env.TELEGRAM_API ? { apiRoot: root } : {}), streaming: { mode: 'off' }, dmPolicy: 'allowlist', allowFrom: ids, groupPolicy: 'allowlist', groupAllowFrom: ids, groups: group ? { [group.id]: { requireMention: false } } : {} } };
cfg.messages = { groupChat: { visibleReplies: 'automatic' } };
writeFileSync(`${dir}/openclaw.json`, JSON.stringify(cfg, null, 2), { mode: 0o600 });
console.log(`Ready: ${[...people.values()].join(', ')}${group ? `, and the group "${group.title}"` : ' (no group)'}. Start it with: ./scripts/start.sh live`);
const inGroup = group ? (await call('getChatMemberCount', { chat_id: group.id })) - 1 : 0; // without the bot
if (inGroup > people.size) console.log(`Careful: ${inGroup - people.size} more in that group never wrote to the bot. Hush doesn't know they are reading. Have them write "hi" and run this again.`);
process.exit(0);
