#!/usr/bin/env node
import { createSocket } from 'node:dgram';
import { createInterface } from 'node:readline';
import { Controller, beacon } from './controller.mjs';

// Each vehicle owns a UDP socket. A local telemetry adapter supplies JSON lines.
const [id, portText, ...targets] = process.argv.slice(2);
const port = Number(portText);
if (
  !id ||
  !/^[A-Za-z0-9_-]{1,20}$/.test(id) ||
  ![port, ...targets.map(Number)].every((p) => Number.isInteger(p) && p > 1023 && p < 65536)
) {
  console.error('Usage: node src/agent.mjs VEHICLE_ID LOCAL_PORT [PEER_PORT ...]');
  process.exit(1);
}
const brain = new Controller(id);
const socket = createSocket('udp4');
const host = '127.0.0.1';
function send(value) {
  process.stdout.write(JSON.stringify(value) + '\n');
}
socket.on('message', (buf, remote) => {
  if (buf.length > 1024 || !targets.includes(String(remote.port))) return;
  try {
    const p = JSON.parse(buf.toString());
    brain.receive(p, Date.now());
  } catch {
    /* A malformed datagram cannot change the controller state. */
  }
});
socket.on('error', (e) => {
  console.error(e.message);
  process.exit(1);
});
socket.bind(port, host, () => {
  send({ ready: id, port });
  const lines = createInterface({ input: process.stdin });
  lines.on('line', (line) => {
    try {
      const input = JSON.parse(line);
      const ms = Date.now();
      const result = brain.step({ ...input, ms });
      const p = beacon(input.self, ms, result.decel > 0 || input.driverBraking === true);
      const packet = Buffer.from(JSON.stringify(p));
      for (const dest of targets) socket.send(packet, Number(dest), host);
      send({ decision: result, tx: p });
    } catch (e) {
      send({ error: e.message });
    }
  });
  lines.on('close', () => socket.close());
});
