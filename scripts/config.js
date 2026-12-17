// Writes a separate OpenClaw setup for Hush under .state/<name>, so your own ~/.openclaw is never read or changed.
// node scripts/config.js <name> <gateway port> <guard: code|prompt> <model> <ollama url>
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [name = 'hush', port = '18950', guard = 'code', model = 'gemma4:e2b', baseUrl = 'http://127.0.0.1:11434'] = process.argv.slice(2);
const dir = resolve(import.meta.dirname, '..', '.state', name);
mkdirSync(resolve(dir, 'workspace'), { recursive: true, mode: 0o700 });
const config = {
  gateway: { mode: 'local', port: Number(port), bind: 'loopback', auth: { mode: 'token', token: 'local-test-only' } },
  session: { dmScope: 'per-channel-peer' },
  agents: { defaults: { model: { primary: `ollama/${model}` }, workspace: resolve(dir, 'workspace'), skipBootstrap: true, thinkingDefault: 'off', timeoutSeconds: 240, heartbeat: { every: '0m' }, compaction: { reserveTokens: 1500, reserveTokensFloor: 0, keepRecentTokens: 4000, memoryFlush: { enabled: false } } } },
  models: { mode: 'replace', providers: { ollama: { api: 'ollama', baseUrl, apiKey: 'ollama-local', models: [{ id: model, name: model, input: ['text'], reasoning: false, contextWindow: 16384, maxTokens: 1024, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }] } } },
  tools: { allow: ['hush_start_surprise', 'hush_add_plan', 'hush_add_job', 'hush_add_bought', 'hush_add_note', 'hush_answer', 'hush_take_job', 'hush_share'] },
  plugins: {
    allow: ['hush', 'ollama'],
    load: { paths: [resolve(import.meta.dirname, '..')] },
    entries: {
      hush: {
        enabled: true,
        hooks: { allowConversationAccess: true }, // lets Hush check a reply that claims something was saved
        config: {
          guard, page: true,
          people: [{ id: 'asha', name: 'Asha' }, { id: 'ravi', name: 'Ravi' }, { id: 'meera', name: 'Meera' }, { id: 'dev', name: 'Dev' }],
          groups: [{ id: 'family', members: ['asha', 'ravi', 'meera', 'dev'] }],
        },
      },
    },
  },
};
writeFileSync(resolve(dir, 'openclaw.json'), JSON.stringify(config, null, 2), { mode: 0o600 });
console.log(dir);
