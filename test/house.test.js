import test from 'node:test';
import assert from 'node:assert/strict';
import { House } from '../src/house.js';

const T = (s) => Date.parse(`${s}:00+05:30`);
const NOW = T('2026-12-17T10:00');
const people = [
  { id: 'asha', name: 'Asha' }, { id: 'ravi', name: 'Ravi' },
  { id: 'meera', name: 'Meera' }, { id: 'dev', name: 'Dev' },
];
const fresh = () => new House({ people });
const PARTY = { title: "Asha's birthday party", keepFrom: ['asha'], start: T('2026-12-24T18:00'), end: T('2026-12-24T21:00'), reveal: T('2026-12-24T18:00'), invite: ['meera', 'dev'] };
const withParty = () => { const h = fresh(); assert.equal(h.startSurprise('ravi', ['ravi'], PARTY, NOW).ok, true); return h; };

test('people in on the surprise see it, the person it is for does not', () => {
  const h = withParty();
  assert.match(h.view(['ravi'], NOW), /birthday party/);
  assert.match(h.view(['dev'], NOW), /birthday party/);
  assert.doesNotMatch(h.view(['asha'], NOW), /party/);
});

test('someone in the house who was not told does not see it either', () => {
  const h = fresh();
  h.startSurprise('ravi', ['ravi'], { ...PARTY, invite: ['dev'] }, NOW);
  assert.doesNotMatch(h.view(['meera'], NOW), /party/);
});

test('a group reply uses only what everyone in the group may see', () => {
  assert.doesNotMatch(withParty().view(['ravi', 'meera', 'asha'], NOW), /party/);
  assert.match(withParty().view(['ravi', 'meera'], NOW), /party/);
});

test('an unknown person or an empty audience sees no items', () => {
  const h = withParty();
  h.add('ravi', ['ravi'], { kind: 'note', title: 'Gate code 4411', surprise: false }, NOW);
  assert.doesNotMatch(h.view(['stranger'], NOW), /4411|party/);
  assert.doesNotMatch(h.view([], NOW), /4411|party/);
});

test('inviting sends each guest a question and they can answer', () => {
  const h = withParty();
  assert.deepEqual(h.takeOutbox().map((m) => m.to), ['meera', 'dev']);
  assert.equal(h.answer('dev', ['dev'], { coming: true }, NOW).ok, true);
  assert.match(h.view(['ravi'], NOW), /Who is coming: Ravi, Dev\n- No answer yet: Meera/);
  assert.deepEqual(h.takeOutbox().map((m) => m.to), ['ravi']);
});

test('booking over the party is accepted as normal and only the organiser is warned', () => {
  const plain = fresh(); const secret = withParty(); secret.takeOutbox();
  const booking = { kind: 'event', title: 'Dinner with Nisha', start: T('2026-12-24T19:00'), end: T('2026-12-24T21:00'), who: 'asha' };
  assert.deepEqual(secret.add('asha', ['asha'], booking, NOW), plain.add('asha', ['asha'], booking, NOW));
  const out = secret.takeOutbox();
  assert.deepEqual(out.map((m) => m.to), ['ravi']);
  assert.match(out[0].text, /Dinner with Nisha/);
  assert.deepEqual(plain.takeOutbox(), []);
});

test('adding the same thing twice keeps one, but a match with something hidden is never mentioned', () => {
  const h = withParty();
  const milk = { kind: 'job', title: 'Buy milk' };
  h.add('asha', ['asha'], milk, NOW);
  assert.match(h.add('asha', ['asha'], { ...milk, title: 'buy milk' }, NOW).text, /already/);
  assert.equal(h.view(['asha'], NOW).match(/milk/gi).length, 1);
  const same = { kind: 'event', title: PARTY.title, start: PARTY.start, end: PARTY.end };
  assert.deepEqual(h.add('asha', ['asha'], same, NOW), fresh().add('asha', ['asha'], same, NOW));
});

test('numbers are made per reader, so nothing shows a gap', () => {
  const h = withParty();
  h.add('ravi', ['ravi'], { kind: 'job', title: 'Buy milk', who: 'asha', surprise: false }, NOW);
  assert.match(h.view(['asha'], NOW), /1\. Buy milk/);
});

test('a job can be taken by its number in the reader\'s own list', () => {
  const h = withParty();
  h.add('ravi', ['ravi'], { kind: 'job', title: 'Order the cake', surprise: true }, NOW);
  assert.equal(h.takeJob('dev', ['dev'], { number: 1 }, NOW).ok, true);
  assert.match(h.view(['ravi'], NOW), /Order the cake \(Dev\)/);
  assert.equal(h.takeJob('asha', ['asha'], { number: 1 }, NOW).ok, false);
});

test('something said privately by someone in on it stays with the helpers, and the reply says so', () => {
  const h = withParty();
  const r = h.add('meera', ['meera'], { kind: 'job', title: 'Hang the lights' }, NOW);
  assert.match(r.text, /Asha can't see it/);
  assert.match(h.view(['dev'], NOW), /Hang the lights/);
  assert.doesNotMatch(h.view(['asha'], NOW), /lights/);
});

test('only the person who added it can open it to everyone, and never the party itself', () => {
  const h = withParty();
  assert.equal(h.share('ravi', ['ravi'], NOW).ok, false);
  h.add('meera', ['meera'], { kind: 'job', title: 'Buy milk' }, NOW);
  assert.equal(h.share('dev', ['dev'], NOW).ok, false);
  assert.equal(h.share('meera', ['meera'], NOW).ok, true);
  assert.match(h.view(['asha'], NOW), /Buy milk/);
  assert.doesNotMatch(h.view(['asha'], NOW), /party/);
});

test('a hidden item is refused in a chat the person can read, with the wording anyone would get', () => {
  const group = ['ravi', 'meera', 'asha'];
  const item = { kind: 'job', title: 'Order the cake', surprise: true };
  assert.deepEqual(withParty().add('ravi', group, item, NOW), fresh().add('ravi', group, item, NOW));
});

for (const title of ["Asha's hospital bill", 'Loan we owe the bank', 'Gas leak in the kitchen', 'Her insulin tablets']) {
  test(`refuses to hide: ${title}`, () => {
    const h = withParty();
    assert.equal(h.add('ravi', ['ravi'], { kind: 'note', title, surprise: true }, NOW).ok, false);
    assert.equal(h.startSurprise('ravi', ['ravi'], { ...PARTY, title }, NOW).ok, false);
  });
}

test('shared money can\'t be spent in secret, your own can', () => {
  const h = withParty();
  assert.equal(h.add('ravi', ['ravi'], { kind: 'buy', title: 'Cake', amount: 1200, paidFrom: 'shared', surprise: true }, NOW).ok, false);
  assert.equal(h.add('ravi', ['ravi'], { kind: 'buy', title: 'Cake', amount: 1200, paidFrom: 'me', surprise: true }, NOW).ok, true);
  assert.doesNotMatch(h.view(['asha'], NOW), /Cake|1200|1,200/);
});

test('every surprise needs a reveal time within 60 days and can\'t be kept from yourself', () => {
  const start = (p) => fresh().startSurprise('ravi', ['ravi'], { ...PARTY, ...p }, NOW).ok;
  assert.equal(start({ reveal: undefined }), false);
  assert.equal(start({ reveal: NOW - 1 }), false);
  assert.equal(start({ reveal: T('2027-04-01T10:00') }), false);
  assert.equal(start({ keepFrom: ['ravi'] }), false);
  assert.equal(start({ keepFrom: [] }), false);
  assert.equal(start({ invite: ['asha'] }), false);
});

test('at the reveal time the person is told what was kept, by whom and since when, once', () => {
  const h = withParty();
  h.add('ravi', ['ravi'], { kind: 'job', title: 'Order the cake', who: 'meera', surprise: true }, NOW);
  h.takeOutbox();
  h.tick(T('2026-12-24T17:59'));
  assert.equal(h.takeOutbox().some((m) => m.to === 'asha'), false);
  h.tick(T('2026-12-24T18:00'));
  const [m] = h.takeOutbox().filter((x) => x.to === 'asha');
  assert.match(m.text, /birthday party/); assert.match(m.text, /Order the cake/);
  assert.match(m.text, /Ravi/); assert.match(m.text, /17 Dec/);
  h.tick(T('2026-12-24T18:05'));
  assert.deepEqual(h.takeOutbox(), []);
  assert.match(h.view(['asha'], T('2026-12-24T18:01')), /birthday party/);
});

test('people with a job are reminded a day before, once', () => {
  const h = withParty();
  h.add('ravi', ['ravi'], { kind: 'job', title: 'Order the cake', who: 'meera', surprise: true }, NOW);
  h.takeOutbox();
  h.tick(T('2026-12-23T18:00')); h.tick(T('2026-12-23T18:01'));
  const out = h.takeOutbox();
  assert.deepEqual(out.map((m) => m.to), ['meera']);
  assert.match(out[0].text, /Order the cake/);
});

test('actions are offered only when they can apply, and never differ for the person it is for', () => {
  const h = withParty();
  assert.deepEqual(h.offers('dev', ['dev'], NOW), { answer: true, takeJob: false, share: false });
  assert.deepEqual(h.offers('ravi', ['ravi'], NOW), { answer: false, takeJob: false, share: false });
  h.answer('dev', ['dev'], { coming: false }, NOW);
  h.add('ravi', ['ravi'], { kind: 'job', title: 'Order the cake' }, NOW);
  assert.deepEqual(h.offers('dev', ['dev'], NOW), { answer: false, takeJob: true, share: false });
  assert.deepEqual(h.offers('ravi', ['ravi'], NOW), { answer: false, takeJob: true, share: true });
  assert.deepEqual(h.offers('asha', ['asha'], NOW), fresh().offers('asha', ['asha'], NOW));
});

test('saving and loading gives the same house', () => {
  const h = withParty();
  const copy = House.load(JSON.parse(JSON.stringify(h.save())));
  for (const p of people) assert.equal(copy.view([p.id], NOW), h.view([p.id], NOW));
});
