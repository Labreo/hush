// A local page with one phone per person, for trying Hush and for the demo. Each message goes through OpenClaw's
// normal channel path, so sessions, sender ids, hooks and tools work as they do on Telegram or WhatsApp.
import { readFileSync } from 'node:fs';

const CHANNEL = 'hush';
const html = new URL('../page/index.html', import.meta.url);

export function registerPage(api, config, hush) {
  const { log } = hush.shared; // { n, chat, from, text, at }
  const post = (chat, from, text) => { log.push({ n: ++hush.shared.lastId, chat, from, text, at: hush.now() }); };
  hush.deliverers[CHANNEL] = (person, text) => post(person, 'hush', text);

  async function say(from, chat, text) {
    const person = config.people.find((p) => p.id === from);
    const group = config.groups.find((g) => g.id === chat);
    if (!person || (chat !== from && !group?.members.includes(from)) || typeof text !== 'string' || !text.trim() || text.length > 2000) return false;
    post(chat, from, text);
    const core = api.runtime; const cfg = core.config.current();
    const inbound = core.channel.inbound ?? core.channel.turn; // renamed after OpenClaw 2026.5
    const peer = { kind: group ? 'group' : 'direct', id: chat };
    const route = core.channel.routing.resolveAgentRoute({ cfg, channel: CHANNEL, peer });
    const address = group ? `${CHANNEL}:group:${chat}` : `${CHANNEL}:${chat}`;
    const body = group ? `${person.name}: ${text}` : text;
    const ctxPayload = inbound.buildContext({
      channel: CHANNEL, accountId: route.accountId, messageId: `${chat}-${hush.shared.resets}-${log.filter((m) => m.chat === chat && m.from !== 'hush').length}`, timestamp: hush.now(), from: address,
      sender: { id: from, name: person.name },
      conversation: { kind: peer.kind, id: chat, label: group ? chat : person.name, routePeer: peer },
      route: { agentId: route.agentId, accountId: route.accountId, routeSessionKey: route.sessionKey },
      reply: { to: address, originatingTo: address },
      message: { body, bodyForAgent: body, rawBody: text, commandBody: text, envelopeFrom: person.name },
      extra: { CommandAuthorized: false },
    });
    const replies = [];
    await (inbound.dispatchReply ?? inbound.runAssembled)({
      cfg, channel: CHANNEL, accountId: route.accountId, agentId: route.agentId, routeSessionKey: route.sessionKey,
      storePath: core.channel.session.resolveStorePath(cfg.session?.store, { agentId: route.agentId }), ctxPayload,
      recordInboundSession: core.channel.session.recordInboundSession,
      dispatchReplyWithBufferedBlockDispatcher: core.channel.reply.dispatchReplyWithBufferedBlockDispatcher,
      delivery: {
        deliver: async (payload) => { if (payload.text) { replies.push(payload.text); post(chat, 'hush', payload.text); } },
        onError: (err) => api.logger.warn(`hush: reply failed: ${err}`),
      },
    });
    return replies;
  }

  const send = (res, code, value, type = 'application/json') => { res.statusCode = code; res.setHeader('content-type', `${type}; charset=utf-8`); res.setHeader('cache-control', 'no-store'); res.end(type === 'application/json' ? JSON.stringify(value) : value); return true; };
  const local = (req) => {
    const host = (req.headers.host ?? '').replace(/:\d+$/, '');
    const origin = req.headers.origin ? new URL(req.headers.origin).host === req.headers.host : true;
    return ['127.0.0.1', 'localhost'].includes(host) && origin;
  };
  const body = async (req) => { let s = ''; for await (const c of req) { s += c; if (s.length > 10_000) throw new Error('too long'); } return JSON.parse(s || '{}'); };

  api.registerHttpRoute({
    path: '/hush', auth: 'plugin', match: 'prefix',
    handler: async (req, res) => {
      if (!local(req)) return send(res, 403, { error: 'This page only works on this computer.' });
      const url = new URL(req.url, 'http://localhost');
      try {
        if (req.method === 'GET' && url.pathname === '/hush') return send(res, 200, readFileSync(html, 'utf8'), 'text/html');
        if (req.method === 'GET' && url.pathname === '/hush/log') return send(res, 200, { now: hush.now(), people: config.people.map(({ id, name }) => ({ id, name })), groups: config.groups, guard: config.guard, resets: hush.shared.resets, given: hush.shared.given, log: log.filter((m) => m.n > Number(url.searchParams.get('after') ?? 0)) });
        if (req.method !== 'POST' || !/^application\/json/.test(req.headers['content-type'] ?? '')) return send(res, 404, { error: 'Not found' });
        const b = await body(req);
        if (url.pathname === '/hush/say') { const replies = await say(b.from, b.chat ?? b.from, b.text); return replies ? send(res, 200, { replies }) : send(res, 400, { error: 'Who is writing, and where?' }); }
        if (url.pathname === '/hush/clock') { await hush.moveClock(Date.parse(b.now)); return send(res, 200, { now: hush.now() }); }
        if (url.pathname === '/hush/reset') { log.length = 0; hush.shared.resets += 1; await hush.reset(b.now ? Date.parse(b.now) : undefined, b.house); return send(res, 200, { ok: true }); }
        return send(res, 404, { error: 'Not found' });
      } catch (err) { api.logger.warn(`hush page: ${err.stack ?? err}`); return send(res, 500, { error: String(err.message ?? err) }); }
    },
  });
}
