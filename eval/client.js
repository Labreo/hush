// Talks to a running Hush page.
export function client(port) {
  const base = `http://127.0.0.1:${port}/hush`;
  const post = async (path, body) => {
    const r = await fetch(`${base}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(280_000) });
    if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
    return r.json();
  };
  return {
    reset: (now, house) => post('reset', { now, house }), clock: (now) => post('clock', { now }),
    say: async (from, text, chat = from) => (await post('say', { from, chat, text })).replies.join('\n'),
    log: async (after = 0) => (await (await fetch(`${base}/log?after=${after}`)).json()).log,
  };
}
