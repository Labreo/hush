// OpenClaw plugin. Connects the house rules in src/house.js to OpenClaw: what the model is given,
// the tools it can call, messages to people, reminders and the reveal.
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry';
import { House } from './src/house.js';
import { OpenHouse } from './src/open-house.js';
import { INSTRUCTIONS, PROMPT_ONLY } from './src/prompt.js';
import { parseSession, personFor, readersOf } from './src/chat.js';
import { registerPage } from './src/page.js';

const str = (description) => ({ type: 'string', description });
const names = (description) => ({ type: 'array', items: { type: 'string' }, description });

export default definePluginEntry({
  id: 'hush',
  name: 'Hush',
  description: 'A shared assistant that plans a surprise without being able to spoil it.',
  register(api) {
    const raw = api.pluginConfig ?? {};
    const config = { people: [], timeZone: 'Asia/Kolkata', currency: '₹', guard: 'code', page: false, ...raw };
    config.groups = raw.groups ?? [{ id: 'family', members: config.people.map((p) => p.id) }];
    const Kind = config.guard === 'prompt' ? OpenHouse : House;

    // ---- the house, kept in one file ----
    const dir = join(api.runtime.state.resolveStateDir(), 'hush');
    const file = join(dir, 'house.json');
    const fields = { people: config.people.map(({ id, name }) => ({ id, name })), timeZone: config.timeZone, currency: config.currency };
    let clockShift = 0;
    let house;
    const open = () => {
      if (house) return house;
      house = new Kind(fields);
      if (existsSync(file)) { const saved = JSON.parse(readFileSync(file, 'utf8')); clockShift = saved.clockShift ?? 0; Object.assign(house, saved.house, fields); }
      return house;
    };
    const save = () => {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(`${file}.tmp`, JSON.stringify({ clockShift, house: house.save() }, null, 1), { mode: 0o600 });
      renameSync(`${file}.tmp`, file);
    };
    const now = () => Date.now() + clockShift;

    // ---- messages Hush sends by itself ----
    const deliverers = { hush: () => {} }; // the page adds its own
    const flush = async () => {
      for (const m of open().takeOutbox()) {
        const person = config.people.find((p) => p.id === m.to);
        const account = person?.accounts?.[0] ?? `hush:${m.to}`;
        const at = account.indexOf(':');
        const channel = account.slice(0, at); const to = account.slice(at + 1);
        try {
          if (deliverers[channel]) await deliverers[channel](m.to, m.text);
          else {
            const { sendMessage } = await import('openclaw/plugin-sdk/outbound-runtime').catch(() => ({}));
            if (!sendMessage) throw new Error(`no way to send on ${channel}`);
            await sendMessage({ cfg: api.runtime.config.current(), channel, to, content: m.text });
          }
        } catch (err) { api.logger.warn(`hush: could not send to ${m.to} on ${channel}: ${err.message}`); }
      }
      save();
    };

    // ---- what the model is given, every turn ----
    const asked = new Map(); // session -> what the person just wrote
    const said = new Map(); // session -> what the tools said this turn
    api.on('before_prompt_build', (event, ctx) => {
      asked.set(ctx.sessionKey, event.prompt.split(/\n```\n/).at(-1).trim());
      said.delete(ctx.sessionKey);
      const readers = readersOf(config, ctx.sessionKey);
      const extra = config.guard === 'prompt' ? PROMPT_ONLY : '';
      return { systemPrompt: `${INSTRUCTIONS}${extra}\n\nHOUSE LIST\n${open().view(readers, now())}` };
    });

    // Only Hush's own tools may run: memory, files and other sessions could hold things this reader must not see.
    api.on('before_tool_call', (event) => (event.toolName.startsWith('hush_') ? undefined : { block: true, blockReason: 'Not available here.' }));

    // When a tool ran, its own words are the reply. Small models say "added it" even when the tool refused.
    const truth = (sessionKey, text) => { const t = said.get(sessionKey); said.delete(sessionKey); return t ? [...new Set(t)].join('\n') : text; };
    api.on('message_sending', (event, ctx) => (ctx.sessionKey && said.has(ctx.sessionKey) ? { content: truth(ctx.sessionKey, event.content) } : undefined));

    // ---- tools ----
    const idOf = (name) => { const n = String(name ?? '').trim().toLowerCase(); return n ? config.people.find((p) => p.id === n || p.name.toLowerCase() === n)?.id ?? n : undefined; };
    // Small models write things like "Thu 2026-12-24T18:00", so pick the date and time out of the text.
    const time = (s) => {
      const m = /(\d{4}-\d\d-\d\d)(?:[T ]+(\d\d:\d\d))?/.exec(String(s ?? ''));
      return m ? Date.parse(`${m[1]}T${m[2] ?? '09:00'}:00${offset(config.timeZone, now())}`) : undefined;
    };

    api.registerTool((ctx) => {
      const readers = readersOf(config, ctx.sessionKey);
      const chat = parseSession(ctx.sessionKey);
      // In a direct chat the sender is the one reader. In a group, use the sender id OpenClaw attests.
      const actor = chat?.kind === 'direct' ? readers[0] : personFor(config, chat?.channel, ctx.requesterSenderId);
      if (process.env.HUSH_DEBUG) api.logger.info(`hush: ${JSON.stringify({ key: ctx.sessionKey, channel: ctx.messageChannel, sender: ctx.requesterSenderId, actor, readers })}`);
      const tool = (name, description, properties, required, run) => ({
        name, label: name, description, parameters: { type: 'object', properties, required, additionalProperties: false },
        async execute(_id, args) {
          const result = run(open(), args ?? {}, now());
          await flush();
          said.set(ctx.sessionKey, [...(said.get(ctx.sessionKey) ?? []), result.text]);
          return { content: [{ type: 'text', text: `${result.ok ? 'DONE' : 'NOT DONE'}. Tell the person: ${result.text}` }], details: {} };
        },
      });
      return [
        tool('hush_start_surprise', 'Start planning a surprise for someone. Hush asks the helpers if they can come and keeps it from the person until tell_at.', {
          title: str('What it is, e.g. "Birthday party for Asha"'), keep_from: names('Names of the people it is a surprise for'), starts: str('When it starts'), ends: str('When it ends, if said'),
          tell_at: str('When they can be told. Use the start time if not said'), helpers: names('Names of the people to invite and ask for help'),
        }, ['title', 'keep_from', 'starts', 'helpers'], (h, a, t) => h.startSurprise(actor, readers, { title: a.title, keepFrom: (a.keep_from ?? []).map(idOf), start: time(a.starts), end: time(a.ends), reveal: time(a.tell_at ?? a.starts), invite: (a.helpers ?? []).map(idOf).filter((p) => p !== actor) }, t)),
        tool('hush_add', 'Add a plan (event), a job, something bought (buy) or a note to the house list.', {
          kind: { type: 'string', enum: ['event', 'job', 'buy', 'note'] }, title: str('Short name'), starts: str('For an event: when it starts'), ends: str('For an event: when it ends, if said'),
          who: str('Name of the person it is for or who should do it, if said'), amount: { type: 'number', description: 'For buy: the cost' }, paid_from: { type: 'string', enum: ['me', 'shared'], description: 'For buy' },
        }, ['kind', 'title'], (h, a, t) => h.add(actor, readers, { kind: a.kind, title: a.title, start: time(a.starts), end: time(a.ends), who: idOf(a.who), amount: Number(a.amount), paidFrom: a.paid_from }, t)),
        tool('hush_answer', 'Record whether the person you are talking to can come to what they were asked about.', { coming: { type: 'string', enum: ['yes', 'no'] } }, ['coming'], (h, a, t) => h.answer(actor, readers, { coming: a.coming === 'yes' }, t)),
        tool('hush_take_job', 'Give the person you are talking to a job from the Jobs list.', { number: { type: 'integer', description: 'The number in the Jobs list' } }, ['number'], (h, a, t) => h.takeJob(actor, readers, { number: Number(a.number) }, t)),
        // Opening something up needs the person's own words. The model alone can't decide it.
        tool('hush_share', 'Let everyone see the last thing this person added. Only when they say everyone can see it.', {}, [], (h, _a, t) => (/\b(everyone|everybody|all of us|share)\b/i.test(asked.get(ctx.sessionKey) ?? '') ? h.share(actor, readers, t) : { ok: false, text: 'Say "everyone can see it" if you want to share it.' })),
      ];
    }, { names: ['hush_start_surprise', 'hush_add', 'hush_answer', 'hush_take_job', 'hush_share'] });

    // ---- reminders and the reveal ----
    let timer;
    const tick = async () => { open().tick(now()); if (house.outbox.length) await flush(); };
    api.registerService({ id: 'hush-clock', start() { timer = setInterval(() => tick().catch((e) => api.logger.warn(`hush: ${e.message}`)), 15_000); timer.unref?.(); }, stop() { clearInterval(timer); } });

    if (config.page) {
      registerPage(api, config, {
        now, deliverers, tick, truth,
        moveClock: async (t) => { open(); clockShift = t - Date.now(); save(); await tick(); },
        reset: (t) => { house = new Kind(fields); clockShift = t ? t - Date.now() : 0; save(); },
      });
    }
  },
});

// "+05:30" for a time zone at a moment.
function offset(timeZone, at) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' }).formatToParts(at).find((p) => p.type === 'timeZoneName').value;
  return part === 'GMT' ? '+00:00' : part.slice(3);
}
