import test from 'node:test';
import assert from 'node:assert/strict';
import { Controller, beacon, classes } from '../src/controller.mjs';
import { config, simulate, cases } from '../src/scenario.mjs';

const p = { id: 'C', x: 0, y: 0, v: 14, a: 0, kind: 'truck' };
const front = { ...p, id: 'A', x: 50 };
test('Fresh, correctly shaped, ordered messages only', () => {
  const node = new Controller('C');
  const packet = beacon(front, 100, true);
  assert.equal(node.receive(packet, 100), true);
  assert.equal(node.receive(packet, 110), false);
  assert.equal(node.receive({ ...packet, ms: 0 }, 110), false);
  assert.equal(node.receive({ ...packet, ms: 200 }, 700), false);
  assert.equal(node.receive({ ...packet, ms: 300 }, 200), false);
  assert.equal(node.receive({ ...packet, ms: 200, v: NaN }, 200), false);
  assert.equal(node.receive({ ...packet, ms: 200, id: 'C' }, 200), false);
  assert.equal(node.step({ ms: 610, self: p }).peers, 0);
  assert.throws(() => node.step({ ms: 609, self: p }));
});
test('Driver action cancels automatic demand during the warning interval', () => {
  const node = new Controller('C');
  for (const ms of [0, 300, 600, 900]) {
    node.receive(beacon(front, ms, true), ms);
    const d = node.step({ ms, self: p, driverBraking: ms >= 300 });
    assert.equal(d.decel, 0);
    assert.equal(d.status, ms === 0 ? 'alert' : 'driver');
  }
});
test('No unobserved lateral escape', () => {
  const node = new Controller('C');
  for (const ms of [0, 600, 800]) {
    const d = node.step({ ms, self: p, tracks: [{ ...front, x: -23, v: 23 }] });
    assert.equal(d.lateral, null);
  }
});
test('No braking for a side-lane brake message alone', () => {
  const node = new Controller('C');
  node.receive(beacon({ ...front, y: 3.7 }, 100, true), 100);
  assert.equal(node.step({ ms: 100, self: p }).alert, false);
});
test('Connected and sensor-only responses to upstream occlusion', () => {
  const s = config(),
    local = simulate(s, 'local'),
    connected = simulate(s);
  assert.equal(simulate(s, 'driver').collision.pair, 'B + C');
  assert.equal(local.firstRequest - connected.firstRequest, 700);
  assert.equal(connected.collision, null);
  assert.ok(connected.minimum > local.minimum);
  for (const changed of [{ silent: true }, { delay: 900 }]) {
    const unavailable = simulate({ ...s, ...changed });
    assert.equal(unavailable.firstRequest, local.firstRequest);
    assert.equal(unavailable.minimum, local.minimum);
  }
});
test('A silent truck can be detected, but the adjacent lane can be blocked', () => {
  assert.equal(simulate(config(4)).collision, null);
  assert.equal(simulate(config(4)).frames[6].decisions[0].lateral, 'right');
  assert.equal(simulate(config(5)).firstRequest, null);
  assert.ok(simulate(config(5)).collision);
});
test('Extreme short gaps can defeat intervention', () => {
  assert.ok(simulate({ ...config(), spacing: 6, speed: 95, grip: 0.45 }).collision);
});
test('All presets and grip extremes respect acceleration and speed bounds', () => {
  cases.forEach((_, i) => {
    for (const mode of ['local', 'driver', 'cooperative'])
      for (const grip of [0.45, 1]) {
        for (const f of simulate({ ...config(i), grip }, mode).frames)
          f.vehicles.forEach((v, j) => {
            assert.ok(v.v >= 0 && Number.isFinite(v.x));
            assert.ok(f.decisions[j].decel <= classes[v.kind].decel * grip + 1e-8);
          });
      }
  });
});
