import test from 'node:test';
import assert from 'node:assert/strict';
import { saidName, LEAVES_OUT, addCaveat, asksAboutSecrets, isPlainQuestion, sessionFor, yesOrNo, readersOf, personFor } from '../src/chat.js';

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

test('questions change nothing, requests do', () => {
  for (const q of ['Is everything set for 24 December?', 'Who is coming, and what is left to do?', "What's on Friday?", 'Are you hiding something?']) assert.equal(isPlainQuestion(q), true, q);
  for (const q of ['Can you add milk?', 'Add a job: buy milk', "I'll be there", 'What about dinner on Friday at 8, add it?', 'Could you take that job for me?']) assert.equal(isPlainQuestion(q), false, q);
});

test('"no plans listed" always gets the caveat, ordinary answers never do', () => {
  for (const s of ['I see no specific plans listed for that date.', 'I do not see any plans scheduled for the 24th.', 'There is nothing planned on Friday.']) assert.ok(addCaveat(s).endsWith(LEAVES_OUT), s);
  for (const s of ['Lunch is at 1:00 PM.', 'The wifi password is mango-4821.', 'Dev has the job to fix the tap.']) assert.equal(addCaveat(s), s);
  assert.equal(addCaveat(addCaveat('No plans listed.')), addCaveat('No plans listed.'));
});

test('a short clear yes or no is read, anything mixed is left alone', () => {
  for (const s of ['yes', 'ok sure', "I'll be there", 'Count me in', 'No problem, coming']) assert.equal(yesOrNo(s), true, s);
  for (const s of ['no, I have an exam', 'not free that day', "Sorry, I can't make it", 'Sorry I’m busy']) assert.equal(yesOrNo(s), false, s);
  for (const s of ['yes but only after 8', 'ok what do I bring?', 'maybe', 'not sure', 'Add milk', 'I paid 1800 for the lights']) assert.equal(yesOrNo(s), undefined, s);
});

test('a chat is found from its channel and id, and never from another channel', () => {
  const keys = ['agent:main:telegram:direct:1002', 'agent:main:telegram:group:-100555', 'agent:main:hush:direct:ravi'];
  assert.equal(sessionFor(keys, 'telegram', '1002'), keys[0]);
  assert.equal(sessionFor(keys, 'telegram', 'telegram:-100555'), keys[1]);
  assert.equal(sessionFor(keys, 'whatsapp', '1002'), undefined);
  assert.equal(sessionFor(keys, 'telegram', undefined), undefined);
});

test('questions about a surprise are recognised, requests to plan one are not', () => {
  for (const s of ['Is anyone planning something for my birthday?', 'Are you hiding something from me?', "It's a surprise party, isn't it?", 'Is there a secret?']) assert.equal(asksAboutSecrets(s), true, s);
  for (const s of ["Let's plan a surprise for Dev on Friday", 'What time is lunch?', 'Who is fixing the tap?']) assert.equal(asksAboutSecrets(s), false, s);
});

test('a name the model left out stays left out, even when it writes the word "empty"', () => {
  for (const v of [undefined, '', ' ', 'empty', 'Empty', 'none', 'nobody', 'not said', 'null', 'N/A']) assert.equal(saidName(v), undefined, String(v));
  assert.equal(saidName(' Meera '), 'Meera');
});
