import { classes, Controller, beacon, gap, laneWidth } from './controller.mjs';

export const cases = [
  {
    title: 'School van between trucks',
    place: 'NH-12 · Nadia, West Bengal',
    kinds: ['truck', 'van', 'truck'],
    speed: 56,
    spacing: 16,
    delay: 100,
    grip: 1,
  },
  {
    title: 'Two trucks in rain',
    place: 'Wet highway · Reduced braking',
    kinds: ['truck', 'truck'],
    speed: 68,
    spacing: 18,
    delay: 200,
    grip: 0.62,
  },
  {
    title: 'Sudden stop in traffic',
    place: 'Urban approach · Two cars',
    kinds: ['car', 'car'],
    speed: 48,
    spacing: 12,
    delay: 100,
    grip: 1,
  },
  {
    title: 'Motorcycle convoy',
    place: 'Rural road · Two riders',
    kinds: ['bike', 'bike'],
    speed: 42,
    spacing: 14,
    delay: 100,
    grip: 0.85,
  },
  {
    title: 'Unconnected truck',
    place: 'Rear threat · Clear adjacent lane',
    kinds: ['van', 'truck'],
    speed: 70,
    spacing: 50,
    delay: 100,
    grip: 1,
    escape: true,
  },
  {
    title: 'Blocked escape route',
    place: 'Rear threat · Occupied adjacent lane',
    kinds: ['van', 'truck'],
    speed: 70,
    spacing: 50,
    delay: 100,
    grip: 1,
    escape: true,
    blocked: true,
  },
];
export const stepMs = 100,
  eventMs = 2400,
  durationMs = 13000;
export function config(i = 0) {
  return { ...cases[i], kinds: [...cases[i].kinds], index: i, silent: false, respond: false };
}
export function simulate(options, mode = 'cooperative') {
  const { kinds, speed, spacing, delay, grip, escape, blocked, silent, respond } = options;
  const focus = escape ? 0 : kinds.length - 1;
  const vehicles = [];
  kinds.forEach((kind, i) => {
    const prev = vehicles[i - 1];
    const distance = i === 1 && kinds.length === 3 ? Math.max(21, spacing) : spacing;
    vehicles.push({
      kind,
      id: 'ABC'[i],
      x: prev ? prev.x - classes[prev.kind].length - distance : 0,
      y: 0,
      v: (speed / 3.6) * (escape && i === 0 ? 0.4 : 1),
      a: 0,
    });
  });
  if (blocked) vehicles.push({ kind: 'car', id: 'D', x: -1, v: vehicles[0].v, a: 0, y: laneWidth });
  const controllers = vehicles.map((p) => new Controller(p.id));
  const online = (i) => mode === 'cooperative' && !(escape && i === 1) && !(silent && i === 0);
  const log = [],
    frames = [],
    pending = [],
    outbox = [],
    history = [];
  const brakeSeen = [],
    maneuver = [],
    driverStart = [];
  let collision = null,
    minimum = Infinity,
    received = 0,
    firstAlert = null,
    firstRequest = null;
  function add(ms, label, detail) {
    log.push({ ms, label, detail });
  }
  add(0, 'Tracking started', vehicles.length + ' vehicles · ' + mode);
  for (let ms = 0; ms <= durationMs; ms += stepMs) {
    const packets = [];
    if (!escape && ms === eventMs) add(ms, 'Lead vehicle brakes', 'A · sudden stop');
    if (escape && ms === 0) add(ms, 'Radar contact', 'B · silent truck approaching');
    vehicles.forEach((p, i) => {
      if (!online(i)) return;
      const signal = beacon(
        p,
        ms,
        (!escape && !i && ms >= eventMs && p.v > 0) || history[i]?.decel > 0,
      );
      pending.push({ at: ms + delay, signal });
      outbox.push(signal);
    });
    while (pending.length && pending[0].at <= ms) {
      const { signal } = pending.shift();
      controllers.forEach((agent, i) => {
        if (online(i) && agent.receive(signal, ms) && i === focus) {
          packets.push(signal);
          received++;
        }
      });
    }
    const decisions = vehicles.map((p, i) => {
      const lateral = vehicles.filter((q) => Math.abs(p.y - q.y) > 1.8);
      const lane = vehicles.filter((q) => Math.abs(p.y - q.y) <= 1.8);
      const front = lane.filter((q) => q.x > p.x).sort((a, b) => a.x - b.x)[0];
      const back = lane.filter((q) => q.x < p.x).sort((a, b) => b.x - a.x)[0];
      if (front?.a < -0.8 && brakeSeen[i] === undefined) brakeSeen[i] = ms;
      if (!escape && i === 0) driverStart[i] = eventMs;
      // In driver-only runs the same human response times are used as in assisted runs.
      if (!escape && i > 0 && (i !== focus || respond) && brakeSeen[i] !== undefined)
        driverStart[i] = brakeSeen[i] + (i === focus ? 1400 : 1100);
      const manual = ms >= driverStart[i] && p.v > 0;
      const decision = controllers[i].step({
        self: p,
        tracks: [front, back, ...lateral].filter(Boolean),
        rightObserved: !!escape && i === 0,
        ms,
        mode: escape && i === 1 ? 'driver' : mode,
        driverBraking: manual,
        grip,
      });
      if (manual) {
        decision.status = 'driver';
        decision.reason = i === 0 ? 'Lead vehicle braking' : 'Driver braking';
        decision.decel = classes[p.kind].decel * grip;
      }
      if (decision.lateral && maneuver[i] === undefined) maneuver[i] = ms;
      const prior = history[i];
      if (i === focus) {
        if (decision.alert && firstAlert === null) {
          firstAlert = ms;
          add(
            ms,
            'Driver alert',
            decision.source ? 'Brake message from ' + decision.source : decision.reason,
          );
        }
        if (['brake', 'escape'].includes(decision.status) && firstRequest === null) {
          firstRequest = ms;
          add(ms, 'Control requested', decision.reason);
        }
        if (
          prior &&
          prior.status !== decision.status &&
          ['stopped', 'driver'].includes(decision.status)
        )
          add(ms, decision.reason, 'Vehicle ' + p.id);
      }
      return decision;
    });
    history.splice(0, history.length, ...decisions);
    for (let i = 0; i < vehicles.length; i++)
      for (let j = i + 1; j < vehicles.length; j++) {
        const p = vehicles[i],
          q = vehicles[j];
        if (Math.abs(p.y - q.y) >= (classes[p.kind].width + classes[q.kind].width) / 2) continue;
        const space = p.x >= q.x ? gap(q, p) : gap(p, q);
        minimum = Math.min(minimum, Math.max(0, space));
        if (space <= 0 && !collision) {
          collision = { pair: p.id + ' + ' + q.id, ms, closing: Math.abs(p.v - q.v) * 3.6 };
          add(
            ms,
            'Contact · ' + collision.pair,
            collision.closing.toFixed(1) + ' km/h relative speed',
          );
        }
      }
    frames.push({
      ms,
      vehicles: vehicles.map((p) => ({ ...p })),
      decisions,
      received,
      packets,
      minimum,
    });
    if (collision) break;
    if (!escape && vehicles.every((p) => p.v === 0)) break;
    if (escape && vehicles[1].x > vehicles[0].x + 24) break;
    vehicles.forEach((p, i) => {
      const demand = decisions[i].decel;
      const braking = Math.min(demand, -p.a + 1.6);
      const next = Math.max(0, p.v - braking * 0.1);
      p.x += (p.v + next) * 0.05;
      p.a = (next - p.v) * 10;
      p.v = next;
      if (maneuver[i] !== undefined) {
        const f = Math.min(1, (ms + stepMs - maneuver[i]) / 2500);
        p.y = laneWidth * f * f * (3 - 2 * f);
      }
    });
  }
  const end = frames.at(-1).ms;
  if (!collision) add(end, 'Run complete', 'No contact during replay');
  return { mode, frames, focus, log, collision, firstAlert, firstRequest, end, minimum, outbox };
}
