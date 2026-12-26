import { makeScene } from './road.js';
import { cases, config, simulate, stepMs, eventMs } from './scenario.mjs';
import { classes } from './controller.mjs';

const $ = (id) => document.getElementById(id);
const icons = {
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.25Q12 12 12 14M12 17h.01',
  down: 'm5 9 7 7 7-7',
  next: 'm9 5 7 7-7 7',
  close: 'M6 6l12 12M18 6 6 18',
  tune: 'M3 6h4m4 0h10M3 18h10m4 0h4M7 4v4h4V4zM13 16v4h4v-4z',
  camera: 'M3 8h4l2-3h6l2 3h4v12H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  reset: 'M4 10a8.5 8.5 0 1 1 1 7M4 4v6h6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  signal: 'M2 8q10-9 20 0M5 12q7-6 14 0M9 16q3-3 6 0M12 19v1',
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
  play: 'M6 4 20 12 6 20Z',
  pause: 'M7 4v16M17 4v16',
  alert: 'M12 3 2 21h20ZM12 9v5m0 3v.5',
};
const icon = (key) =>
  '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="' +
  (key === 'play' ? 'currentColor' : 'none') +
  '" stroke="currentColor" stroke-width="' +
  (key === 'pause' ? 4 : 1.8) +
  '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  icons[key] +
  '"/></svg>';
document.querySelectorAll('[data-icon]').forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
for (const id of ['arc', 'bgArc']) $(id).setAttribute('d', 'M 21 136 A 119 119 0 0 1 259 136');
$('arc').setAttribute('pathLength', 120);
for (let i = 0; i < 41; i++) {
  const a = Math.PI * (1 + i / 40);
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  const inner = i % 5 === 0 ? 92 : 99;
  for (const [key, v] of Object.entries({
    x1: 140 + inner * Math.cos(a),
    x2: 140 + 105 * Math.cos(a),
    y1: 136 + inner * Math.sin(a),
    y2: 136 + 105 * Math.sin(a),
    stroke: i % 5 === 0 ? '#d2dadd' : '#7b8890',
  }))
    line.setAttribute(key, v);
  $('ticks').append(line);
}
let settings = config(),
  mode = 'cooperative',
  runs,
  run,
  frameNo = 0,
  playing = false,
  topView = false,
  lastTick = null,
  pendingFrame = null,
  playhead = 0;
const seconds = (ms) => (ms == null ? '—' : (ms / 1000).toFixed(1) + ' s');
function mapView(frame) {
  const c = $('fallback');
  c.hidden = false;
  c.width = c.clientWidth * 2;
  c.height = c.clientHeight * 2;
  const ctx = c.getContext('2d');
  ctx.scale(2, 2);
  const w = c.width / 2,
    h = c.height / 2;
  const xs = frame.vehicles.map((p) => p.x);
  const left = Math.min(...xs) - 13;
  const scale = Math.min(w / (Math.max(...xs) - left + 7), h / 18);
  const mid = h / 2 - scale * 1.7;
  ctx.fillStyle = '#677852';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#41484f';
  ctx.fillRect(0, mid - 3 * scale, w, 9.5 * scale);
  ctx.fillStyle = '#fff';
  for (let i = 0; i < w; i += 5 * scale) ctx.fillRect(i, mid + 1.85 * scale, 2 * scale, 2);
  return frame.vehicles.map((p, i) => {
    const dim = classes[p.kind],
      x = (p.x - left - dim.length / 2) * scale,
      y = mid + p.y * scale;
    ctx.fillStyle = p.kind === 'van' ? '#ffc130' : i === 0 ? '#a7d7ef' : '#ce6945';
    ctx.fillRect(
      x - (dim.length * scale) / 2,
      y - (dim.width * scale) / 2,
      dim.length * scale,
      dim.width * scale,
    );
    return [x, y - 1.65 * scale];
  });
}
let render;
try {
  render = makeScene($('world'));
} catch {
  render = mapView;
  $('view').hidden = true;
}
function setButton() {
  $('play').innerHTML = playing
    ? icon('pause') + 'Pause'
    : icon('play') + (frameNo === run.frames.length - 1 ? 'Replay' : frameNo ? 'Resume' : 'Run');
}
function draw() {
  const f = run.frames[frameNo],
    d = f.decisions[run.focus],
    p = f.vehicles[run.focus];
  const ends = frameNo === run.frames.length - 1;
  const hit = ends && run.collision;
  const next = run.frames[frameNo + 1];
  const fraction = playing && next ? (playhead - f.ms) / stepMs : 0;
  const vehicles = f.vehicles.map((p, i) => {
    if (!fraction) return p;
    const q = next.vehicles[i];
    return { ...p, x: p.x + (q.x - p.x) * fraction, y: p.y + (q.y - p.y) * fraction };
  });
  const points = render({ vehicles }, topView);
  const bounds = $('scene').getBoundingClientRect();
  const marks = [];
  for (const packet of f.packets) {
    const sender = f.vehicles.findIndex((v) => v.id === packet.id);
    if (sender < 0 || !points[sender] || !points[run.focus]) continue;
    const [x, y] = points[sender],
      [u, v] = points[run.focus];
    const arc = sender === 0 && run.focus === 2 ? 45 : 16;
    const fraction = (playhead % 900) / 900;
    const cx = x + (u - x) * fraction,
      cy = y + (v - y) * fraction - 2 * arc * fraction * (1 - fraction);
    const tint = packet.braking ? '#ffad39' : '#80ffe3';
    marks.push(
      '<path d="M' +
        x +
        ' ' +
        y +
        ' Q' +
        (x + u) / 2 +
        ' ' +
        ((y + v) / 2 - arc) +
        ' ' +
        u +
        ' ' +
        v +
        '" stroke="' +
        tint +
        '" stroke-width="1.7" stroke-dasharray="4 5" fill="none"/><circle cx="' +
        cx +
        '" cy="' +
        cy +
        '" r="3" fill="' +
        tint +
        '"/>',
    );
  }
  $('markers').innerHTML =
    '<svg width="100%" height="100%" style="position:absolute;inset:0">' +
    marks.join('') +
    '</svg>' +
    points
      .map(([x, y], i) => {
        const vehicle = f.vehicles[i];
        const silent = (settings.escape && i === 1) || (settings.silent && i === 0);
        const pad = bounds.width < 540 ? 16 : 54;
        const left = Math.max(pad, Math.min(bounds.width - pad, x));
        const top =
          vehicle.id === 'D'
            ? Math.min(bounds.height - 48, y + 70)
            : Math.max(y - 12 - (topView ? 12 : 0), x > bounds.width - 130 || x < 130 ? 78 : 35);
        return (
          '<div class="tag ' +
          (i === run.focus ? 'focus' : vehicle.id === 'D' ? 'below' : '') +
          '" style="left:' +
          left +
          'px;top:' +
          top +
          'px"><b>' +
          vehicle.id +
          '</b><span>' +
          classes[vehicle.kind].name +
          (silent ? ' · silent' : '') +
          '</span></div>'
        );
      })
      .join('');
  $('kph').textContent = Math.round(p.v * 3.6);
  $('arc').style.strokeDasharray = Math.min(120, p.v * 3.6) + ' 120';
  $('vehicle').textContent = p.id + ' / ' + classes[p.kind].name;
  $('gapName').textContent = settings.escape ? 'Rear gap' : 'Front gap';
  const gap = settings.escape ? d.back : d.front;
  $('gap').textContent = gap === null ? '—' : Math.max(0, gap).toFixed(1) + ' m';
  $('demand').textContent = d.decel.toFixed(1) + ' m/s²';
  const alert = hit ? 'Contact recorded' : d.reason;
  $('alert').className = 'alert ' + (hit ? 'danger' : d.alert || d.lateral ? 'warn' : '');
  $('alert').innerHTML = icon(hit || d.alert ? 'alert' : 'shield') + alert;
  $('link').textContent =
    mode === 'cooperative'
      ? d.peers + ' peer' + (d.peers === 1 ? '' : 's') + ' · ' + f.received + ' RX'
      : 'Radio off';
  $('clock').innerHTML =
    (f.ms / 1000).toFixed(1) + '<span> / ' + (run.end / 1000).toFixed(1) + '</span> s';
  $('status').textContent = ends ? 'Complete' : playing ? 'Running' : frameNo ? 'Paused' : 'Ready';
  $('outcome').hidden = !ends;
  $('outcome').textContent = hit
    ? 'Contact ' + hit.pair + ' · ' + hit.closing.toFixed(1) + ' km/h closing speed'
    : 'No contact · ' + run.minimum.toFixed(1) + ' m minimum gap';
  $('scrub').value = frameNo;
  $('scrub').style.setProperty('--filled', (f.ms / run.end) * 100 + '%');
  $('stamp').textContent = seconds(f.ms);
  const logs = run.log.filter((t) => t.ms <= f.ms).reverse();
  $('events').innerHTML = logs
    .map(
      (e) =>
        '<button class="event" data-ms="' +
        e.ms +
        '"><time>' +
        seconds(e.ms) +
        '</time><span>' +
        e.label +
        '<small>' +
        e.detail +
        '</small></span></button>',
    )
    .join('');
  setButton();
}
function pause() {
  if (pendingFrame !== null) cancelAnimationFrame(pendingFrame);
  pendingFrame = null;
  playing = false;
  setButton();
}
function seek(i) {
  pause();
  frameNo = Number(i);
  playhead = frameNo * stepMs;
  draw();
}
function tick(now) {
  pendingFrame = null;
  if (!playing) return;
  // A frame timestamp can precede the click. Measure only between animation frames.
  const elapsed = Math.max(0, Math.min(160, now - (lastTick ?? now)));
  playhead += elapsed * Number($('speed').value);
  lastTick = now;
  const next = Math.min(run.frames.length - 1, Math.floor(playhead / stepMs));
  if (next !== frameNo) {
    frameNo = next;
    if (next === run.frames.length - 1) playing = false;
  }
  draw();
  if (playing) pendingFrame = requestAnimationFrame(tick);
}
function toggle() {
  if (playing) {
    pause();
    draw();
    return;
  }
  if (frameNo === run.frames.length - 1) seek(0);
  playing = true;
  lastTick = null;
  draw();
  pendingFrame = requestAnimationFrame(tick);
}
const modes = ['driver', 'local', 'cooperative'],
  names = ['Driver only', 'Local sensors', 'SAARTHI'];
function load() {
  runs = modes.map((m) => simulate(settings, m));
  run = runs[modes.indexOf(mode)];
  $('title').textContent = settings.title;
  $('location').textContent =
    (settings.title === 'Custom vehicle test' ? 'Mixed traffic' : settings.place) +
    '  ·  ' +
    settings.speed +
    ' km/h  ·  ' +
    (settings.escape
      ? 'Rear approach'
      : settings.respond
        ? 'Delayed response'
        : 'No driver response');
  $('scrub').max = run.frames.length - 1;
  $('pin').hidden = !!settings.escape;
  $('pin').style.left = (eventMs / run.end) * 100 + '%';
  document.querySelectorAll('#modes button').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
    b.setAttribute('aria-pressed', b.dataset.mode === mode);
  });
  $('comparison').innerHTML = runs
    .map(
      (r, i) =>
        '<tr class="' +
        (r.mode === mode ? 'active' : '') +
        '"><td><button data-mode="' +
        r.mode +
        '">' +
        names[i] +
        '</button></td><td>' +
        seconds(r.firstRequest) +
        '</td><td>' +
        r.minimum.toFixed(1) +
        ' m</td><td class="' +
        (r.collision ? 'bad' : 'good') +
        '">' +
        (r.collision ? 'Contact' : 'No contact') +
        '</td></tr>',
    )
    .join('');
  const [, local, coop] = runs;
  const delta = local.firstRequest - coop.firstRequest;
  $('insight').textContent = settings.escape
    ? settings.blocked
      ? 'The adjacent car blocks the escape path. The silent truck keeps closing.'
      : 'The van uses local sensing to evaluate the right lane. The truck sends no messages.'
    : local.firstRequest !== null && coop.firstRequest !== null && delta !== 0
      ? 'SAARTHI requests braking ' +
        seconds(Math.abs(delta)) +
        (delta > 0 ? ' earlier' : ' later') +
        ' than local sensing in this test.'
      : 'Local and connected sensing show ' +
        (local.firstRequest === coop.firstRequest
          ? 'the same intervention timing.'
          : 'different intervention timing.');
  seek(0);
}
$('play').onclick = toggle;
$('reset').onclick = () => seek(0);
$('scrub').oninput = (e) => seek(e.target.value);
$('view').onclick = () => {
  topView = !topView;
  $('viewText').textContent = topView ? 'Perspective' : 'Overhead';
  draw();
};
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-mode]');
  if (button) {
    mode = button.dataset.mode;
    load();
  }
  const event = e.target.closest('[data-ms]');
  if (event) seek(event.dataset.ms / stepMs);
});
document.addEventListener('keydown', (e) => {
  if ($('dialog').open || /INPUT|SELECT|BUTTON/.test(e.target.tagName)) return;
  if (e.code === 'Space') {
    e.preventDefault();
    toggle();
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
    seek(Math.max(0, Math.min(run.frames.length - 1, frameNo + (e.key === 'ArrowLeft' ? -1 : 1))));
});
function dialog(title, html) {
  pause();
  draw();
  $('dialogTitle').textContent = title;
  $('body').innerHTML = html;
  $('dialog').showModal();
}
$('close').onclick = () => $('dialog').close();
$('choose').onclick = () => {
  dialog(
    'Choose a scenario',
    cases
      .map(
        (c, i) =>
          '<button class="choice" data-case="' +
          i +
          '">' +
          c.title +
          '<small>' +
          c.place +
          '</small></button>',
      )
      .join(''),
  );
  document.querySelectorAll('[data-case]').forEach(
    (b) =>
      (b.onclick = () => {
        settings = config(Number(b.dataset.case));
        $('dialog').close();
        load();
      }),
  );
};
$('tune').onclick = () => {
  const fields = [
    ['speed', 35, 95, 1, 'Speed', ' km/h'],
    ['spacing', 6, 60, 1, 'Initial gap', ' m'],
    ['grip', 0.45, 1, 0.05, 'Brake factor', '×'],
    ['delay', 0, 900, 100, 'Radio delay', ' ms'],
  ];
  const sliders = fields
    .map(
      ([key, min, max, step, label, unit]) =>
        '<label>' +
        label +
        '<input id="' +
        key +
        'Input" type="range" min="' +
        min +
        '" max="' +
        max +
        '" step="' +
        step +
        '" value="' +
        settings[key] +
        '"><output>' +
        settings[key] +
        unit +
        '</output></label>',
    )
    .join('');
  const kinds = settings.kinds
    .map(
      (k, i) =>
        '<label>Vehicle ' +
        'ABC'[i] +
        '<select id="type' +
        i +
        '">' +
        Object.entries(classes)
          .map(
            ([key, c]) =>
              '<option value="' +
              key +
              '" ' +
              (key === k ? 'selected' : '') +
              '>' +
              c.name +
              '</option>',
          )
          .join('') +
        '</select></label>',
    )
    .join('');
  dialog(
    'Test conditions',
    sliders +
      (settings.escape
        ? '<p>Vehicle B has no radio. Vehicle A starts at 40% of B’s speed. The right lane is predefined for this test.</p>'
        : kinds +
          '<label>Disconnect lead transmitter<input id="silent" type="checkbox" ' +
          (settings.silent ? 'checked' : '') +
          '></label><label>Trailing driver reacts after 1.4 s<input id="respond" type="checkbox" ' +
          (settings.respond ? 'checked' : '') +
          '></label>') +
      '<button class="primary" id="apply">Apply conditions</button> &nbsp; <button class="plain" id="restore">Restore defaults</button>',
  );
  fields.forEach(([key, , , , , unit]) => {
    const el = $(key + 'Input');
    el.oninput = () => (el.nextElementSibling.textContent = el.value + unit);
  });
  $('restore').onclick = () => {
    settings = config(settings.index);
    $('dialog').close();
    load();
  };
  $('apply').onclick = () => {
    for (const [key] of fields) settings[key] = Number($(key + 'Input').value);
    if (!settings.escape) {
      settings.kinds = settings.kinds.map((_, i) => $('type' + i).value);
      settings.title =
        String(settings.kinds) === String(cases[settings.index].kinds)
          ? cases[settings.index].title
          : 'Custom vehicle test';
      settings.silent = $('silent').checked;
      settings.respond = $('respond').checked;
    }
    $('dialog').close();
    load();
  };
};
$('inspect').onclick = () => {
  const f = run.frames[frameNo];
  dialog(
    'Packet inspector',
    '<p>Received by ' +
      f.vehicles[run.focus].id +
      ' at ' +
      seconds(f.ms) +
      '. The replay uses an in-memory channel. Run the included network bench for live UDP.</p><pre id="data"></pre><p>Positions in metres, speed in m/s, acceleration in m/s². Messages older than 450 ms are rejected.</p>',
  );
  $('data').textContent = JSON.stringify(
    { packets: f.packets, decision: f.decisions[run.focus] },
    null,
    2,
  );
};
$('guide').onclick = () =>
  dialog(
    'Explore SAARTHI',
    '<p><b>Press Run.</b> Amber identifies the monitored vehicle. Dotted paths show received messages. Orange signals braking. Its driver display shows the decision while the agents exchange data in the background.</p><p>Choose a controller above the road to rerun the same inputs. The comparison shows complete simulated outcomes. Select an event to inspect that instant or drag the playhead and open Packets.</p><p>Click the scenario name to test cars, bikes or a silent truck. Use the sliders button to change braking, vehicle types, driver response or radio delay.</p><p><b>Hardware boundary</b> · This lab models controller requests. A road vehicle would need integrated sensors, safety validation and a compatible vehicle controller.</p>',
  );
$('methods').onclick = () =>
  dialog(
    'Model & sources',
    '<p>Team GRASSHOPPER · Inspired by the <a href="https://theprint.in/india/truck-crushes-school-van-in-bengals-nadia-2-children-driver-dead/3134407/" target="_blank">Nadia crash report</a>. All vehicle states and road geometry are synthetic. The results describe these scenarios only.</p><p>Each 100 ms step combines local tracks and fresh peer messages. The connected controller can see a braking vehicle beyond the nearest one. After a 600 ms warning window it estimates stopping distance using v² / (2a) and requests bounded braking. The test vehicle ramps braking by at most 1.6 m/s² per step.</p><p>First request is measured from replay start for the highlighted vehicle. Minimum gap is measured across all laterally overlapping vehicle pairs until first contact or run end. Driver-only disables all assistance.</p><p>The escape test assumes continuous side sensing and constant neighbour speeds. Steering is a scripted virtual lane change. Blind spots, tyre dynamics, rollover, packet authentication and real actuator delays require separate validation.</p><p><a href="https://www.transportation.gov/research-and-technology/how-connected-vehicles-work" target="_blank">US DOT · Connected vehicles</a> &nbsp; <a href="https://www.nhtsa.gov/vehicle-safety/driver-assistance-technologies" target="_blank">NHTSA · Assistance systems</a></p>',
  );
$('export').onclick = () => {
  const lines = [
    'mode,time_ms,id,type,x_m,y_m,speed_mps,accel_mps2,front_m,rear_m,status,requested_decel_mps2,lateral,peers,brake_source,contact',
  ];
  for (const r of runs)
    for (const f of r.frames)
      f.vehicles.forEach((p, i) => {
        const d = f.decisions[i];
        lines.push(
          [
            r.mode,
            f.ms,
            p.id,
            p.kind,
            p.x,
            p.y,
            p.v,
            p.a,
            d.front,
            d.back,
            d.status,
            d.decel,
            d.lateral,
            d.peers,
            d.source,
            f.ms === r.collision?.ms ? r.collision.pair : '',
          ].join(','),
        );
      });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  link.download = 'SAARTHI-trace.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
};
load();
new ResizeObserver(draw).observe($('scene'));
