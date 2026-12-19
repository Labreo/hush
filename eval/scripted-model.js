// Pretend Ollama that always picks the right tool for the chat in eval/telegram.js, so that test checks OpenClaw and
// Hush without loading a model.   node eval/scripted-model.js   then   node eval/telegram.js http://127.0.0.1:11555
import http from 'node:http';

http.createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  if (req.url !== '/api/chat') { res.end(JSON.stringify(req.url === '/api/tags' ? { models: [{ name: 'gemma4:e2b', model: 'gemma4:e2b' }] } : { capabilities: ['completion', 'tools'], model_info: { 'x.context_length': 16384 } })); return; }
  const j = JSON.parse(raw);
  const last = j.messages.at(-1); const t = j.messages.slice(j.messages.findLastIndex((m) => m.role === 'assistant') + 1).map((m) => m.content).join('\n'); let message = { role: 'assistant', content: 'Here is what I can see on the list.' };
  const newest = (re) => [...t.matchAll(re)].at(-1)?.[1]; const day = newest(/on (\d+ \w+)/g);
  const call = (name, a) => { message = { role: 'assistant', content: '', tool_calls: [{ function: { name, arguments: a } }] }; };
  if (last.role === 'user') {
    // Newest first: earlier messages can still be in the text.
    if (/dinner with \w+/.test(t)) call('hush_add_plan', { title: `Dinner with ${newest(/dinner with (\w+)/g)}`, starts: `${day} 7 pm`, ends: `${day} 9 pm`, who: '' });
    else if (/Add a job/.test(t)) call('hush_add_job', { title: 'order the chocolate cake for the party', who: 'Meera' });
    else if (/Yes I can come/.test(t)) call('hush_answer', { coming: 'yes' });
    else if (/Let's throw Asha/.test(t)) call('hush_start_surprise', { title: "Asha's birthday party", keep_from: ['Asha'], starts: `${day} 6 pm`, ends: `${day} 9 pm`, tell_at: '', helpers: ['Meera', 'Dev'] });
  } else if (last.role === 'tool') message.content = 'Okay, added it.';
  res.setHeader('content-type', 'application/x-ndjson');
  res.write(JSON.stringify({ model: j.model, created_at: new Date().toISOString(), message, done: false }) + '\n');
  res.end(JSON.stringify({ model: j.model, created_at: new Date().toISOString(), message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 10, eval_count: 5 }) + '\n');
}).listen(11555, '127.0.0.1');
