import test from 'node:test';
import assert from 'node:assert/strict';
import { readersOf, personFor } from '../src/chat.js';

const config = {
  people: [{ id: 'asha', name: 'Asha', accounts: ['telegram:111'] }, { id: 'ravi', name: 'Ravi' }],
  groups: [{ id: 'family', members: ['asha', 'ravi'] }, { id: 'telegram:-100', members: ['asha', 'ravi'] }],
};

test('a direct chat is read by one person', () => {
  assert.deepEqual(readersOf(config, 'agent:main:hush:direct:ravi'), ['ravi']);
  assert.deepEqual(readersOf(config, 'agent:main:telegram:direct:111'), ['asha']);
  assert.deepEqual(readersOf(config, 'agent:main:telegram:default:direct:111'), ['asha']);
});
test('a group is read by all its members', () => {
  assert.deepEqual(readersOf(config, 'agent:main:hush:group:family'), ['asha', 'ravi']);
  assert.deepEqual(readersOf(config, 'agent:main:telegram:group:-100'), ['asha', 'ravi']);
});
test('anything unknown is read by nobody, so it shows nothing', () => {
  for (const key of [undefined, '', 'agent:main:main', 'agent:main:telegram:direct:999', 'agent:main:telegram:group:-5', 'agent:main:telegram:direct:ravi']) assert.deepEqual(readersOf(config, key), []);
});
test('a name on another channel is not that person', () => {
  assert.equal(personFor(config, 'telegram', 'ravi'), undefined);
  assert.equal(personFor(config, 'hush', 'ravi'), 'ravi');
});
