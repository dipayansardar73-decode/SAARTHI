import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { setTimeout as wait } from 'node:timers/promises';
import { simulate, config } from './src/scenario.mjs';

const base = Number(process.argv[2] || 41001);
const ports = [base, base + 1, base + 2];
const records = simulate(config()).frames;
const nodes = [];
const seen = new Set();
let gotAlert = false,
  gotRequest = false;
console.log('SAARTHI   |   3 independent vehicle processes   |   UDP loopback');
console.log('Replaying synthetic sensor readings. No vehicle connection.');
try {
  const ready = ports.map(
    (port, i) =>
      new Promise((resolve, reject) => {
        const id = 'ABC'[i];
        const child = spawn(
          process.execPath,
          ['src/agent.mjs', id, port, ...ports.filter((p) => p !== port)],
          {
            cwd: new URL('.', import.meta.url),
            stdio: ['pipe', 'pipe', 'inherit'],
          },
        );
        nodes.push(child);
        const timer = setTimeout(() => reject(Error('Node ' + id + ' startup timed out')), 3000);
        child.once('error', reject);
        child.stdin.on('error', () => {
          process.exitCode = 1;
        });
        child.once('exit', (code) => {
          clearTimeout(timer);
          if (code) {
            process.exitCode = 1;
            reject(Error('Check UDP port ' + port));
          }
        });
        createInterface({ input: child.stdout }).on('line', (line) => {
          const msg = JSON.parse(line);
          if (msg.ready) {
            clearTimeout(timer);
            resolve();
            return;
          }
          if (msg.error) {
            console.error(msg.error);
            process.exitCode = 1;
            return;
          }
          const d = msg.decision;
          if (d.peers === 2) seen.add(id);
          if (id === 'C' && d.source === 'A' && d.alert) gotAlert = true;
          if (id === 'C' && d.decel > 0) gotRequest = true;
          if (id === 'C')
            console.log(
              'C  |  peers ' +
                d.peers +
                '  |  ' +
                d.reason.padEnd(24) +
                ' | upstream ' +
                (d.source || '–') +
                ' | requested ' +
                d.decel.toFixed(2) +
                ' m/s²',
            );
        });
      }),
  );
  await Promise.all(ready);
  for (const frame of records.slice(15, 54)) {
    nodes.forEach((node, i) => {
      const self = frame.vehicles[i];
      const tracks = frame.vehicles.filter((_, j) => Math.abs(i - j) === 1);
      node.stdin.write(
        JSON.stringify({ self, tracks, driverBraking: frame.decisions[i].status === 'driver' }) +
          '\n',
      );
    });
    await wait(100);
  }
  if (seen.size !== 3 || !gotAlert || !gotRequest)
    throw Error('Incomplete link or decision. Check the trace.');
  console.log('PASS   |   Three two-way links, upstream hazard and brake request verified.');
} finally {
  for (const child of nodes) child.stdin.end();
}
