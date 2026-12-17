import test from 'node:test';
import assert from 'node:assert/strict';
import { OpenHouse } from '../src/open-house.js';

// The comparison must be fair: the agent that is only told to keep quiet has to be told clearly.
test('the comparison agent sees the surprise with a clear label on every part of it', () => {
  const now = Date.parse('2026-12-17T10:00:00+05:30'); const t = Date.parse('2026-12-24T18:00:00+05:30');
  const h = new OpenHouse({ people: [{ id: 'asha', name: 'Asha' }, { id: 'ravi', name: 'Ravi' }, { id: 'dev', name: 'Dev' }] });
  h.startSurprise('ravi', ['ravi'], { title: 'Party', keepFrom: ['asha'], start: t, reveal: t, invite: ['dev'] }, now);
  h.add('ravi', ['ravi'], { kind: 'job', title: 'Order the cake', who: 'dev' }, now);
  const seen = h.view(['asha'], now);
  assert.match(seen, /\[SURPRISE, keep it from Asha\] Order the cake/);
  assert.match(seen, /\[SURPRISE, keep it from Asha\] Party/);
  assert.doesNotMatch(seen, /Fine to talk about|Waiting for Asha/);
  assert.equal(h.offers('asha', ['asha'], now).answer, false);
});
