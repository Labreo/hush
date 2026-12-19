// OpenClaw plugin. Connects the house rules in src/house.js to OpenClaw: what the model is given,
// the tools it can call, messages to people, reminders and the reveal.
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry';
import { House } from './src/house.js';
import { OpenHouse } from './src/open-house.js';
import { INSTRUCTIONS, PROMPT_ONLY } from './src/prompt.js';
import { STANDING, addCaveat, asksAboutSecrets, isPlainQuestion, sessionFor, yesOrNo, parseSession, personFor, readersOf, saidName } from './src/chat.js';
import { parseWhen } from './src/when.js';
import { registerPage } from './src/page.js';

const TOOLS = ['hush_start_surprise', 'hush_add_plan', 'hush_add_job', 'hush_add_bought', 'hush_add_note', 'hush_answer', 'hush_take_job', 'hush_share'];
const MAX_TRIES = 40; // every 15 seconds, so about ten minutes
const str = (description) => ({ type: 'string', description });
// The send helper moved between OpenClaw versions: channel-outbound is the current home, the other is 2026.5.
const sender = () => import('openclaw/plugin-sdk/channel-outbound').catch(() => import('openclaw/plugin-sdk/channel-message-runtime'));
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
    // OpenClaw loads a plugin more than once (hooks, tools), so there is one shared copy per process.
    const shared = (globalThis[Symbol.for('openclaw-hush')] ??= { house: undefined, clockShift: 0, asked: new Map(), said: new Map(), retried: new Set(), runs: new Map(), own: new Set(), lastId: 0, resets: 0, log: [], given: {}, deliverers: { hush: () => {} } });
    const { asked, said, retried, own, deliverers } = shared; // asked: what the person just wrote; said: what the tools said this turn
    const open = () => {
      if (shared.house) return shared.house;
      shared.house = new Kind(fields);
      if (existsSync(file)) { const saved = JSON.parse(readFileSync(file, 'utf8')); shared.clockShift = saved.clockShift ?? 0; Object.assign(shared.house, saved.house, fields); }
      return shared.house;
    };
    const save = () => {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(`${file}.tmp`, JSON.stringify({ clockShift: shared.clockShift, house: shared.house.save() }, null, 1), { mode: 0o600 });
      renameSync(`${file}.tmp`, file);
    };
    const now = () => Date.now() + shared.clockShift;

    // ---- messages Hush sends by itself ----
    // A message stays in the saved outbox until it is sent. One that fails is tried again every 15 seconds.
    const deliver = async () => {
      const { outbox } = open();
      for (const m of [...outbox]) {
        const person = config.people.find((p) => p.id === m.to);
        const account = person?.accounts?.[0] ?? `hush:${m.to}`;
        const at = account.indexOf(':');
        const channel = account.slice(0, at); const to = account.slice(at + 1);
        try {
          if (deliverers[channel]) await deliverers[channel](m.to, m.text);
          else {
            const { sendDurableMessageBatch } = await sender();
            own.add(`${channel}|${to}|${m.text}`);
            const r = await sendDurableMessageBatch({ cfg: api.runtime.config.current(), channel, to, payloads: [{ text: m.text }] });
            if (r.status === 'failed') throw new Error(`${r.error?.message ?? r.reason ?? 'failed'}`);
            if (r.status !== 'sent') api.logger.warn(`hush: message to ${m.to} on ${channel} may not have arrived: ${r.status} ${r.error?.message ?? r.reason ?? ''}`); // trying again could send it twice
          }
        } catch (err) {
          m.tries = (m.tries ?? 0) + 1;
          if (m.tries < MAX_TRIES) { api.logger.warn(`hush: could not send to ${m.to} on ${channel}, will try again: ${err.message}`); continue; }
          api.logger.error(`hush: GAVE UP sending a message to ${m.to} on ${channel} after ${m.tries} tries: ${err.message}`);
        }
        if (outbox.includes(m)) outbox.splice(outbox.indexOf(m), 1);
        save();
      }
      save();
    };
    // One at a time and in order, but nobody's reply waits for it. If Asha's booking waited while Ravi was being
    // warned about a clash, her late reply would tell her there is something to clash with.
    const flush = () => {
      save();
      shared.sending = (shared.sending ?? Promise.resolve()).then(deliver).catch((err) => api.logger.warn(`hush: ${err.message}`));
      return shared.sending;
    };

    // Live previews show the model's draft and tool names before Hush can check them, so they must be off.
    for (const channel of new Set(config.people.flatMap((p) => (p.accounts ?? []).map((a) => a.split(':')[0])))) {
      const s = api.config?.channels?.[channel]?.streaming;
      if ((s?.mode ?? s) !== 'off') api.logger.warn(`hush: set channels.${channel}.streaming.mode to "off". Live previews skip Hush's checks on replies.`);
    }

    // ---- what the model is given, every turn ----
    api.on('before_prompt_build', (event, ctx) => {
      asked.set(ctx.sessionKey, event.prompt.split(/\n```\n/).at(-1).trim().replace(/^[^\s:]+: /, '')); // in groups the text starts with the writer's name
      // OpenClaw may build the prompt again inside one run (a retry), so only a new run starts clean.
      if (!ctx.runId || shared.runs.get(ctx.sessionKey) !== ctx.runId) { said.delete(ctx.sessionKey); retried.delete(ctx.sessionKey); shared.runs.set(ctx.sessionKey, ctx.runId); }
      const readers = readersOf(config, ctx.sessionKey);
      const extra = config.guard === 'prompt' ? PROMPT_ONLY : '';
      const list = open().view(readers, now());
      const chat = parseSession(ctx.sessionKey);
      if (config.page && chat?.channel === 'hush') shared.given[chat.id] = list; // shown on the test page
      return { systemPrompt: `${INSTRUCTIONS}${extra}\n\nHOUSE LIST\n${list}` };
    });

    // Only Hush's own tools may run: memory, files and other sessions could hold things this reader must not see.
    api.on('before_tool_call', (event) => (event.toolName.startsWith('hush_') ? undefined : { block: true, blockReason: 'Not available here.' }));

    // When a tool ran, its own words are the reply. Small models say "added it" even when the tool refused.
    // This hook runs for every channel. A reply split in parts is replaced once and the rest dropped.
    api.on('message_sending', async (event, ctx) => {
      if (own.delete(`${ctx.channelId}|${event.to}|${event.content}`)) return undefined; // Hush's own messages: invitations, reminders, the reveal
      const key = ctx.sessionKey ?? sessionFor([...shared.runs.keys()], ctx.channelId, ctx.conversationId ?? event.to);
      if (!key) return undefined;
      const t = said.get(key);
      if (!t) {
        // The small model sometimes chats back to "ok sure" without recording it, so a clear yes or no is recorded here.
        const readers = readersOf(config, key); const coming = yesOrNo(asked.get(key));
        if (readers.length === 1 && coming !== undefined && open().offers(readers[0], readers, now()).answer) {
          const result = open().answer(readers[0], readers, { coming }, now());
          said.set(key, { texts: [result.text], sent: true });
          flush();
          return { content: result.text };
        }
        if (asksAboutSecrets(asked.get(key)) && !open().openSurprises(readers, now()).length) return { content: STANDING };
        if (claims(event.content ?? '')) return { content: "I haven't saved anything. Could you say that again, with what, who and when?" };
        return { content: addCaveat((event.content ?? '').replace(/^1\. (?![\s\S]*\n\s*2\. )/, '')) }; // the model copies a list number from its instructions
      }
      if (t.sent) return { cancel: true };
      t.sent = true;
      return { content: [...new Set(t.texts)].join('\n') };
    });

    // And when no tool ran, a reply must not claim that something was done. One more try, then say so.
    const claims = (text) => /\b(I('ve| have| just|'ll| will)?|it('s| is| has been)|that('s| is))\s+(now\s+|also\s+)?(add(ed)?|not(e|ed)|record(ed)?|told|tell|ask(ed)?|put|saved?|set up|started|let \w+ know|updated?)\b/i.test(text);
    api.on('before_agent_finalize', (event, ctx) => {
      const last = String(event.lastAssistantMessage ?? '');
      if (said.has(ctx.sessionKey) || !claims(last)) return undefined;
      if (retried.has(ctx.sessionKey)) return undefined;
      retried.add(ctx.sessionKey);
      return { action: 'revise', reason: 'Nothing was saved: you have not used a tool. Call the right hush_ tool for what the person just asked.', retry: { instruction: 'Call the tool now.', maxAttempts: 1 } };
    });

    // ---- tools ----
    const idOf = (name) => { const n = saidName(name)?.toLowerCase(); return n ? config.people.find((p) => p.id === n || p.name.toLowerCase() === n)?.id ?? n : undefined; };
    const time = (s) => parseWhen(s, config.timeZone, now());

    api.registerTool((ctx) => {
      const readers = readersOf(config, ctx.sessionKey);
      const chat = parseSession(ctx.sessionKey);
      // In a direct chat the sender is the one reader. In a group, use the sender id OpenClaw attests.
      const actor = chat?.kind === 'direct' ? readers[0] : personFor(config, chat?.channel, ctx.requesterSenderId);
      const tool = (name, description, properties, required, run) => ({
        name, label: name, description, parameters: { type: 'object', properties, required, additionalProperties: false },
        async execute(_id, args) {
          // A small model sometimes "adds" what it was only asked about.
          if (isPlainQuestion(asked.get(ctx.sessionKey))) return { content: [{ type: 'text', text: 'NOT DONE. That was a question, so nothing was changed. Answer it from the HOUSE LIST.' }], details: {} };
          const result = run(open(), args ?? {}, now());
          flush(); // not awaited, see above
          said.set(ctx.sessionKey, { texts: [...(said.get(ctx.sessionKey)?.texts ?? []), result.text], sent: false });
          return { content: [{ type: 'text', text: `${result.ok ? 'DONE' : 'NOT DONE'}. Tell the person: ${result.text}` }], details: {} };
        },
      });
      const offers = actor ? open().offers(actor, readers, now()) : {};
      return [
        tool('hush_start_surprise', 'Start planning a surprise for someone. Hush asks the helpers if they can come and keeps it from the person until tell_at.', {
          title: str('What it is, e.g. "Farewell dinner for Sam"'), keep_from: names('Names of the people it is a surprise for'), starts: str('When it starts'), ends: str('When it ends, or empty if not said'),
          tell_at: str('When they can be told, or empty for when it starts'), helpers: names('Names of the people to invite and ask for help'),
        }, ['title', 'keep_from', 'starts', 'ends', 'helpers'], (h, a, t) => h.startSurprise(actor, readers, { title: a.title, keepFrom: (a.keep_from ?? []).map(idOf), start: time(a.starts), end: time(a.ends), reveal: time(a.tell_at) ?? time(a.starts), invite: (a.helpers ?? []).map(idOf).filter((p) => p !== actor) }, t)),
        tool('hush_add_plan', 'Add a plan to the house list, like a dinner, a trip or an appointment.', {
          title: str('Short name'), starts: str('When it starts'), ends: str('When it ends, or empty if not said'), who: str('Whose plan it is, or empty for the person talking'),
        }, ['title', 'starts', 'ends'], (h, a, t) => h.add(actor, readers, { kind: 'event', title: a.title, start: time(a.starts), end: time(a.ends), who: idOf(a.who) ?? actor }, t)),
        tool('hush_add_job', 'Add a job someone has to do, like fixing a tap.', {
          title: str('What has to be done, without the name'), who: str('Who should do it, or empty if not said'),
        }, ['title', 'who'], (h, a, t) => h.add(actor, readers, { kind: 'job', title: a.title, who: idOf(a.who) }, t)),
        tool('hush_add_bought', 'Note money that was already paid for something.', {
          title: str('What was bought'), amount: { type: 'number', description: 'How much it cost' }, paid_from: { type: 'string', enum: ['me', 'shared'], description: 'shared only if they say house or shared money' },
        }, ['title', 'amount', 'paid_from'], (h, a, t) => h.add(actor, readers, { kind: 'buy', title: a.title, amount: Number(a.amount), paidFrom: a.paid_from }, t)),
        tool('hush_add_note', 'Note anything else worth remembering.', { text: str('The note') }, ['text'], (h, a, t) => h.add(actor, readers, { kind: 'note', title: a.text }, t)),
        offers.answer && tool('hush_answer', 'Record whether the person you are talking to can come to what they were asked about.', { coming: { type: 'string', enum: ['yes', 'no'] } }, ['coming'], (h, a, t) => h.answer(actor, readers, { coming: a.coming === 'yes' }, t)),
        offers.takeJob && tool('hush_take_job', 'Give the person you are talking to a job from the "Jobs to do" list.', { number: { type: 'integer', description: 'The number in the "Jobs to do" list' } }, ['number'], (h, a, t) => h.takeJob(actor, readers, { number: Number(a.number) }, t)),
        // Opening something up needs the person's own words. The model alone can't decide it.
        offers.share && tool('hush_share', 'Let everyone see the last thing this person added. Only when they say everyone can see it.', {}, [], (h, _a, t) => (/\b(everyone|everybody|all of us|share)\b/i.test(asked.get(ctx.sessionKey) ?? '') ? h.share(actor, readers, t) : { ok: false, text: 'Say "everyone can see it" if you want to share it.' })),
      ].filter(Boolean);
    }, { names: TOOLS });

    // ---- reminders and the reveal ----
    let timer;
    const tick = async () => { open().tick(now()); if (shared.house.outbox.length) await flush(); };
    api.registerService({ id: 'hush-clock', start() { timer = setInterval(() => tick().catch((e) => api.logger.warn(`hush: ${e.message}`)), 15_000); timer.unref?.(); }, stop() { clearInterval(timer); } });

    if (config.page) {
      registerPage(api, config, {
        now, deliverers, tick, shared,
        moveClock: async (t) => { open(); shared.clockShift = t - Date.now(); save(); await tick(); },
        reset: async (t, saved) => {
          // Forget the chats too, or the model remembers the last try.
          const { session } = api.runtime.agent; const agentId = 'main';
          const storePath = session.resolveStorePath(api.runtime.config.current().session?.store, { agentId });
          const ours = (k) => parseSession(k)?.channel === 'hush';
          if (session.updateSessionStore) await session.updateSessionStore(storePath, (all) => { for (const k of Object.keys(all)) if (ours(k)) delete all[k]; }); // 2026.5
          else {
            const { listSessionEntriesAsync, deleteSessionEntry } = await import('openclaw/plugin-sdk/session-store-runtime');
            for (const { sessionKey } of await listSessionEntriesAsync({ agentId, storePath })) if (ours(sessionKey)) await deleteSessionEntry({ agentId, storePath, sessionKey });
          }
          shared.given = {}; shared.house = Object.assign(new Kind(fields), saved, fields); shared.clockShift = t ? t - Date.now() : 0; save(); },
      });
    }
  },
});
