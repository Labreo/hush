// Runs a Hush gateway from .state/<name> for as long as `work` takes.
import { spawn } from 'node:child_process';
import { openSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

export async function withGateway(name, port, work) {
  const log = openSync(`.state/${name}.log`, 'a');
  const child = spawn('./scripts/start.sh', [name], { stdio: ['ignore', log, log] });
  const ended = new Promise((r) => child.once('exit', r));
  try {
    for (let i = 0; ; i++) {
      if (child.exitCode !== null) throw new Error(`gateway stopped, see .state/${name}.log`);
      try { if ((await fetch(`http://127.0.0.1:${port}/hush/log`)).ok) break; } catch { /* not up yet */ }
      if (i > 90) throw new Error('gateway did not start');
      await sleep(1000);
    }
    return await work();
  } finally { child.kill('SIGTERM'); await ended; }
}
