import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWhen } from '../src/when.js';

const now = Date.parse('2026-12-17T10:00:00+05:30');
const is = (text, iso) => test(text, () => assert.equal(parseWhen(text, 'Asia/Kolkata', now), iso && Date.parse(`${iso}:00+05:30`)));
is('2026-12-24T18:00', '2026-12-24T18:00');
is('Thu 2026-12-24T18:00', '2026-12-24T18:00');
is('2026-12-24T18:00:00+05:30', '2026-12-24T18:00');
is('2026-12-24 6:30 PM', '2026-12-24T18:30');
is('Thu 24 Dec, 6:00 PM', '2026-12-24T18:00');
is('24 December, 7 pm', '2026-12-24T19:00');
is('December 24th 9pm', '2026-12-24T21:00');
is('3 January 2027, 12:15 am', '2027-01-03T00:15');
is('3 January, 10 am', '2027-01-03T10:00');
is('2026-12-24', '2026-12-24T09:00');
is('6 pm', undefined);
is('', undefined);
is('tomorrow', undefined);
