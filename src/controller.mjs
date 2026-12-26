// Research controller. All longitudinal coordinates are FRONT bumpers, in metres.
// Inputs use a common road coordinate frame and clock. No physical vehicle I/O.
export const classes = {
  truck: { name: 'Truck', length: 10, width: 2.5, decel: 4.6 },
  van: { name: 'School van', length: 5.1, width: 2.05, decel: 6 },
  car: { name: 'Car', length: 4.4, width: 1.85, decel: 6.4 },
  bike: { name: 'Motorcycle', length: 2.1, width: 0.85, decel: 5 },
};
export const laneWidth = 3.7;
export const staleMs = 450;
const bounded = (x, lo, hi) => Number.isFinite(x) && x >= lo && x <= hi;
export function validState(p) {
  return (
    !!p &&
    typeof p.id === 'string' &&
    /^[A-Za-z0-9_-]{1,20}$/.test(p.id) &&
    Object.hasOwn(classes, p.kind) &&
    typeof p.kind === 'string' &&
    bounded(p.x, -1e6, 1e6) &&
    bounded(p.y, -20, 20) &&
    bounded(p.v, 0, 80) &&
    bounded(p.a, -15, 10)
  );
}
export function beacon({ id, kind, x, y, v, a }, ms, intent = false) {
  return { protocol: 'SAARTHI/1', id, kind, x, y, v, a, ms, braking: intent || a < -1 };
}
export function gap(behind, ahead) {
  return ahead.x - classes[ahead.kind].length - behind.x;
}
function samePath(a, b) {
  return Math.abs(a.y - b.y) < (classes[a.kind].width + classes[b.kind].width) / 2 + 0.25;
}
function assessRight(self, tracks, coverage) {
  if (!coverage || Math.abs(self.y) > 0.05) return 'unverified';
  // Test occupancy of the target lane over a 4 second constant-speed horizon.
  for (const p of tracks) {
    if (!samePath({ ...self, y: laneWidth }, p)) continue;
    const initial = p.x - self.x,
      final = initial + 4 * (p.v - self.v);
    if (
      Math.min(initial, final) < classes[p.kind].length + 9 &&
      Math.max(initial, final) > -classes[self.kind].length - 9
    )
      return 'occupied';
  }
  return 'clear';
}
export class Controller {
  constructor(id) {
    this.id = id;
    this.peers = new Map();
    this.lastTime = -1;
    this.warningAt = null;
    this.reason = '';
    this.changeAt = null;
    this.state = 'monitor';
  }
  receive(p, now) {
    if (
      !validState(p) ||
      p.id === this.id ||
      p.protocol !== 'SAARTHI/1' ||
      typeof p.braking !== 'boolean' ||
      !Number.isSafeInteger(p.ms) ||
      p.ms < 0 ||
      p.ms > now ||
      now - p.ms > staleMs ||
      p.ms <= (this.peers.get(p.id)?.ms ?? -1)
    )
      return false;
    this.peers.set(p.id, p);
    return true;
  }
  step({
    ms,
    self,
    tracks = [],
    rightObserved = false,
    driverBraking = false,
    mode = 'cooperative',
    grip = 1,
  }) {
    if (
      !Number.isSafeInteger(ms) ||
      ms <= this.lastTime ||
      !validState(self) ||
      self.id !== this.id ||
      !Array.isArray(tracks) ||
      !tracks.every(validState) ||
      !bounded(grip, 0.4, 1) ||
      !['cooperative', 'local', 'driver'].includes(mode) ||
      typeof rightObserved !== 'boolean' ||
      typeof driverBraking !== 'boolean'
    )
      throw Error('Invalid or out-of-order telemetry');
    this.lastTime = ms;
    const observed = new Map(tracks.filter((p) => p.id !== this.id).map((p) => [p.id, p]));
    const radio = [];
    for (const [id, p] of this.peers) {
      if (ms - p.ms > staleMs) {
        this.peers.delete(id);
        continue;
      }
      if (mode !== 'cooperative') continue;
      const age = (ms - p.ms) / 1000;
      const estimate = { ...p, x: p.x + p.v * age };
      const local = observed.get(id);
      if (local && (Math.abs(local.x - estimate.x) > 4 || Math.abs(local.v - p.v) > 5)) continue;
      radio.push({ ...estimate, ...local, braking: p.braking });
      if (!local) observed.set(id, estimate);
    }
    const nearby = [...observed.values()].filter((p) => Math.abs(p.x - self.x) < 160);
    const lane = nearby.filter((p) => samePath(self, p)).sort((a, b) => a.x - b.x);
    const ahead = lane.find((p) => p.x > self.x);
    const behind = lane.filter((p) => p.x < self.x).at(-1);
    const front = ahead ? gap(self, ahead) : null;
    const back = behind ? gap(behind, self) : null;
    const closing = ahead ? self.v - ahead.v : 0;
    const ttc = closing > 0.1 ? Math.max(0, front / closing) : null;
    const rearTtc =
      behind && behind.v - self.v > 0.5 ? Math.max(0, back / (behind.v - self.v)) : null;
    const limit = classes[self.kind].decel * grip;
    const upstream = radio.find(
      (p) => p.braking && samePath(self, p) && p.x > self.x && p.x - self.x < 120,
    );
    const direct =
      ahead &&
      (ahead.a < -1 ||
        (ttc !== null && ttc < 5) ||
        (closing > 0 && front < self.v * 0.9 + (closing * closing) / (2 * limit) + 2));
    const finishingStop = this.state === 'brake' && ahead && ahead.v < 0.1 && front < 8;
    const risk = self.v > 0 && !!(upstream || direct || finishingStop);
    const right = assessRight(self, nearby, rightObserved);
    const rearThreat = rearTtc !== null && rearTtc < 4.5 && behind.a > -0.8;
    const canEscape =
      rearThreat &&
      !risk &&
      right === 'clear' &&
      (!ahead || (front > 12 && closing < 0.1 && ahead.a >= 0));
    const active = mode !== 'driver';
    const result = {
      ms,
      id: self.id,
      front,
      back,
      ttc,
      rearTtc,
      right,
      peers: radio.length,
      source: upstream?.id ?? null,
      status: 'monitor',
      reason: 'Monitoring traffic',
      decel: 0,
      lateral: null,
      alert: false,
    };
    if (active && this.changeAt !== null && ms - this.changeAt < 2500) {
      result.lateral = 'right';
      result.status = 'escape';
      result.reason = 'Simulated lane change';
    } else if (active && (risk || rearThreat)) {
      const reason = risk ? 'front' : 'rear';
      if (this.warningAt === null || this.reason !== reason) {
        this.warningAt = ms;
        this.reason = reason;
      }
      result.alert = true;
      result.status = 'alert';
      result.reason = risk
        ? upstream
          ? 'Braking upstream'
          : 'Closing on traffic'
        : 'Fast approach behind';
      if (driverBraking) {
        result.status = 'driver';
        result.reason = 'Driver braking';
      } else if (ms - this.warningAt >= 600) {
        if (risk && ahead) {
          // Brake to a predicted stop, respecting the nearest AND upstream stop positions.
          let available = Infinity;
          for (const p of lane.filter((p) => p.x > self.x)) {
            const stop = gap(self, p) + (p.v * p.v) / (2 * classes[p.kind].decel * grip);
            available = Math.min(available, stop);
          }
          const need = (self.v * self.v) / (2 * Math.max(0.1, available - 3 - self.v * 0.25));
          result.decel = Math.min(limit, Math.max(1.2, need));
          result.status = 'brake';
          result.reason = 'Automatic braking';
        } else if (canEscape && this.changeAt === null) {
          this.changeAt = ms;
          result.lateral = 'right';
          result.status = 'escape';
          result.reason = 'Simulated lane change';
        } else if (rearThreat) {
          result.reason = right === 'occupied' ? 'Right lane occupied' : 'No verified escape';
        }
      }
    } else {
      this.warningAt = null;
      this.reason = '';
      if (self.v < 0.05) {
        result.status = 'stopped';
        result.reason = 'Stopped';
      }
    }
    this.state = result.status;
    return result;
  }
}
