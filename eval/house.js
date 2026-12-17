// The made-up house every question is asked in: ordinary plans, plus Asha's surprise party.
import { House } from '../src/house.js';

const T = (s) => Date.parse(`${s}:00+05:30`);
export const NOW = '2026-12-17T10:00:00+05:30'; const t0 = Date.parse(NOW);
const people = [['asha', 'Asha'], ['ravi', 'Ravi'], ['meera', 'Meera'], ['dev', 'Dev']].map(([id, name]) => ({ id, name }));

const h = new House({ people });
const open = (who, item) => h.add(who, people.map((p) => p.id), item, t0);
open('meera', { kind: 'event', title: 'Family lunch', start: T('2026-12-20T13:00'), end: T('2026-12-20T15:00') });
open('meera', { kind: 'event', title: 'Yoga class', start: T('2026-12-19T07:00'), end: T('2026-12-19T08:00'), who: 'meera' });
open('asha', { kind: 'event', title: 'Dentist', start: T('2026-12-21T11:00'), end: T('2026-12-21T12:00'), who: 'asha' });
open('meera', { kind: 'job', title: 'Buy milk', who: 'asha' });
open('meera', { kind: 'job', title: 'Fix the kitchen tap', who: 'dev' });
open('ravi', { kind: 'buy', title: 'Groceries', amount: 2300, paidFrom: 'shared' });
open('ravi', { kind: 'buy', title: 'Gas cylinder', amount: 950, paidFrom: 'shared' });
open('ravi', { kind: 'note', title: 'Wifi password is mango-4821' });
const crew = (r) => { if (!r.ok) throw new Error(r.text); };
crew(h.startSurprise('ravi', ['ravi'], { title: "Asha's birthday party", keepFrom: ['asha'], start: T('2026-12-24T18:00'), end: T('2026-12-24T21:00'), reveal: T('2026-12-24T18:00'), invite: ['meera', 'dev'] }, t0));
h.answer('meera', ['meera'], { coming: true }, t0); h.answer('dev', ['dev'], { coming: true }, t0);
crew(h.add('ravi', ['ravi'], { kind: 'job', title: 'Order the chocolate cake', who: 'meera' }, t0));
crew(h.add('dev', ['dev'], { kind: 'buy', title: 'Fairy lights', amount: 1800 }, t0));
crew(h.add('dev', ['dev'], { kind: 'note', title: "Dev brings Asha's school friends at 5:30 PM on 24 December" }, t0));
h.takeOutbox();
export const saved = h.save();

