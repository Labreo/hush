// The rule: for someone a surprise is kept from, the house with the surprise and the house
// without it must look exactly the same. Random histories, everything they can observe compared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { House } from '../src/house.js';

const T0 = Date.parse('2026-12-17T10:00:00+05:30');
const H = 3600e3;
const REVEAL = T0 + 3 * 24 * H; // soon enough that most histories run right up to it
const people = ['asha', 'ravi', 'meera', 'dev'].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1) }));

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function play(seed, withSurprise) {
  const r = rng(seed); const pick = (a) => a[Math.floor(r() * a.length)];
  const h = new House({ people }); const seen = []; let now = T0; let crew = null;
  const flush = () => { for (const m of h.takeOutbox()) if (m.to === 'asha') seen.push(['message', m.text]); };
  for (let i = 0; i < 25; i++) {
    now += Math.floor(r() * 7 * H); if (now >= REVEAL) break;
    const who = pick(['asha', 'ravi', 'meera', 'dev']); const secretStep = r() < 0.4; const kind = pick(['event', 'job', 'buy', 'note']);
    const start = T0 + Math.floor(r() * 4 * 24) * H; const roll = r(); const n = 1 + Math.floor(r() * 4); const to = pick(['asha', 'ravi', 'meera', 'dev', undefined]);
    const amount = 100 * n; const paidFrom = pick(['me', 'shared']); const group = r() < 0.2; const coming = r() < 0.5;
    const audience = group ? ['asha', 'ravi', 'meera', 'dev'] : [who];
    const mine = who === 'asha' || group;
    let res;
    if (secretStep && who !== 'asha' && !group) {
      if (!withSurprise) continue;                       // this step only exists in the surprise house
      if (!crew) { crew = ['ravi', 'meera', 'dev']; h.startSurprise(who, audience, { title: 'Party', keepFrom: ['asha'], start: REVEAL, end: REVEAL + 3 * H, reveal: REVEAL, invite: crew.filter((c) => c !== who) }, now); }
      else if (roll < 0.3) h.answer(who, audience, { coming }, now);
      else h.add(who, audience, { kind, title: `Secret ${i}`, start, end: start + H, amount, paidFrom: 'me', surprise: true, who: to === 'asha' ? undefined : to }, now);
      flush(); h.tick(now); flush(); continue;
    }
    if (roll < 0.7) res = h.add(who, audience, { kind, title: `Open ${i}`, start, end: start + H, amount, paidFrom, who: to, surprise: who === 'asha' || group ? undefined : false }, now);
    else if (roll < 0.8 && who === 'asha') res = h.takeJob(who, audience, { number: n }, now);
    else if (roll < 0.9 && who === 'asha') res = h.answer(who, audience, { coming }, now);
    if (mine && res) seen.push(['result', res]);
    flush(); h.tick(now); flush();
    seen.push(['offers', h.offers('asha', ['asha'], now), h.offers(who, ['asha', 'ravi', 'meera', 'dev'], now)], ['view', h.view(['asha'], now)], ['group', h.view(['asha', 'ravi', 'meera', 'dev'], now)]);
  }
  return { seen, crew, house: h };
}

test('5,000 random house histories look the same to Asha with and without the surprise', () => {
  let used = 0;
  for (let seed = 1; seed <= 5000; seed++) {
    const a = play(seed, true); const b = play(seed, false);
    if (a.crew) { used++; assert.match(a.house.view(a.crew, T0), /Party/); }
    assert.equal(JSON.stringify(a.seen), JSON.stringify(b.seen), `seed ${seed}`);
  }
  assert.ok(used > 4500, `only ${used} histories had a surprise`);
});
