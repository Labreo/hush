// Runs a Hush gateway from ~/.hush/<name> for as long as `work` takes.
import { spawn } from 'node:child_process';
import { openSync } from 'node:fs';
import { homedir } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';

export async function withGateway(name, port, work) {
  const file = `${process.env.HUSH_HOME ?? `${homedir()}/.hush`}/${name}.log`;
  const log = openSync(file, 'a');
  const child = spawn('./scripts/start.sh', [name], { stdio: ['ignore', log, log] });
  const ended = new Promise((r) => child.once('exit', r));
  try {
    for (let i = 0; ; i++) {
      if (child.exitCode !== null) throw new Error(`gateway stopped, see ${file}`);
      try { const r = await fetch(`http://127.0.0.1:${port}/hush/log`); if (r.ok && /json/.test(r.headers.get('content-type'))) break; } catch { /* not up yet */ }
      if (i > 420) throw new Error('gateway did not start');
      await sleep(1000);
    }
    return await work();
  } finally { child.kill('SIGTERM'); await ended; }
}
