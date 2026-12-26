import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { classes } from './controller.mjs';

const surface = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.91,
  flatShading: true,
});
let parts = [];
function shape(geo, color, x, y, z, rx = 0, ry = 0, rz = 0) {
  geo.rotateX(rx);
  geo.rotateY(ry);
  geo.rotateZ(rz);
  geo.translate(x, y, z);
  if (geo.index) geo = geo.toNonIndexed();
  geo.deleteAttribute('uv');
  const rgb = new T.Color(color),
    colors = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
  geo.setAttribute('color', new T.BufferAttribute(colors, 3));
  parts.push(geo);
}
function box(c, x, y, z, l, h, w, rz = 0) {
  shape(new T.BoxGeometry(l, h, w), c, x, y, z, 0, 0, rz);
}
function cylinder(c, x, y, z, r, h, rotate = 0) {
  shape(new T.CylinderGeometry(r, r, h, 12), c, x, y, z, rotate);
}
function finish() {
  const m = new T.Mesh(mergeGeometries(parts), surface);
  parts.forEach((g) => g.dispose());
  parts = [];
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
const black = 0x18222b,
  glass = 0x26465b,
  chrome = 0xbcc7cc,
  white = 0xedece3,
  yellow = 0xffb817;
function vehicle(kind, paint) {
  const { length: l, width: w } = classes[kind];
  const group = new T.Group();
  const truck = kind === 'truck',
    bike = kind === 'bike',
    van = kind === 'van';
  const r = truck ? 0.49 : bike ? 0.32 : 0.35;
  const body = bike ? paint : van ? yellow : truck ? paint : 0xe7eef3;
  const half = w / 2,
    tail = -l / 2;
  if (bike) {
    box(black, 0, 0.6, 0, 1.45, 0.32, 0.32);
    box(body, 0.29, 0.85, 0, 0.75, 0.36, 0.47);
    box(body, -0.21, 1.15, 0, 0.55, 0.69, 0.53, -0.25);
    shape(new T.IcosahedronGeometry(0.235, 2), yellow, -0.03, 1.68, 0);
    box(glass, 0.15, 1.68, 0, 0.15, 0.22, 0.33);
    box(black, 0.52, 0.72, 0, 0.1, 0.84, 0.1, 0.28);
  } else {
    box(black, 0, 0.54, 0, l - 0.07, 0.42, w - 0.18);
    box(body, 0, 0.92, 0, l, 0.6, w);
    if (truck) {
      box(body, l / 2 - 1.21, 1.94, 0, 2.42, 2.25, w);
      box(glass, l / 2 - 1.04, 2.21, 0, 2.14, 1, w + 0.03);
      box(white, l / 2 - 1.21, 3.1, 0, 2.48, 0.17, w + 0.05);
      for (let i = 0; i < 4; i++) box(black, l / 2 + 0.02, 1.02 + 0.15 * i, 0, 0.06, 0.085, 1.45);
      const cargo = paint === 0xb94525 ? 0x9f4328 : 0x3c6379;
      box(cargo, -1.26, 2.44, 0, l - 2.56, 2.73, w);
      for (let x = tail + 0.12; x < 2.36; x += 0.3) box(cargo, x, 2.43, 0, 0.12, 2.61, w + 0.08);
      for (let j = -1; j <= 1; j += 2) {
        box(chrome, tail - 0.02, 2.44, j * 0.51, 0.06, 2.59, 0.065);
        box(chrome, -1.26, 1.15, j * half, 7.41, 0.12, 0.11);
        box(black, l / 2 - 0.25, 2.2, j * (half + 0.14), 0.21, 0.49, 0.21);
      }
    } else if (van) {
      box(body, -0.33, 1.58, 0, l - 0.66, 1.62, w);
      box(glass, -0.33, 1.82, 0, l - 0.62, 0.73, w + 0.025);
      for (let x = tail + 0.04; x < 1.91; x += 0.86) box(body, x, 1.83, 0, 0.1, 0.84, w + 0.05);
      box(black, -0.22, 1.02, 0, l - 0.44, 0.19, w + 0.025);
      box(white, -0.31, 2.41, 0, l - 0.6, 0.1, w + 0.03);
      box(yellow, 0, 2.52, 0, 1.66, 0.15, 1.18);
    } else {
      box(glass, -0.22, 1.35, 0, 2.74, 0.57, w - 0.14);
      box(body, -0.22, 1.66, 0, 2.64, 0.09, w - 0.1);
      box(body, 0, 1.29, 0, 0.12, 0.75, w - 0.11);
    }
    box(chrome, tail, 0.55, 0, 0.15, 0.19, w);
    box(yellow, tail - 0.09, 0.76, 0, 0.08, 0.18, 0.56);
    for (const side of [-1, 1]) box(white, l / 2, 0.91, side * w * 0.34, 0.08, 0.24, 0.36);
  }
  const axles = truck ? [-4, -2.91, 0.78, 3.85] : [-l * 0.32, l * 0.32];
  for (const x of axles)
    for (const side of bike ? [0] : [-1, 1]) {
      const z = side * (half - 0.085);
      cylinder(black, x, r, z, r, bike ? 0.16 : 0.32, Math.PI / 2);
      cylinder(chrome, x, r, z, r * 0.57, bike ? 0.17 : 0.34, Math.PI / 2);
      cylinder(black, x, r, z, r * 0.25, bike ? 0.18 : 0.36, Math.PI / 2);
    }
  group.add(finish());
  const lights = new T.MeshBasicMaterial({ color: 0x9b2624 });
  for (const side of [-1, 1]) {
    const light = new T.Mesh(new T.BoxGeometry(0.12, 0.22, w * 0.19), lights);
    light.position.set(tail - 0.045, 0.94, side * w * 0.36);
    group.add(light);
  }
  group.userData.lights = lights;
  return group;
}
function environment() {
  let seed = 62;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  box(0xa0a264, 0, -0.34, 0, 840, 0.38, 370);
  box(0x807e70, 0, -0.13, 1.85, 820, 0.23, 12.5);
  box(0x454b51, 0, -0.055, 1.85, 820, 0.12, 9.5);
  for (const side of [-1, 1]) {
    const shoulder = 1.85 + side * 4.31;
    box(white, 0, 0.018, shoulder, 820, 0.03, 0.13);
    box(0xfad56e, 0, 0.018, shoulder + side * 0.23, 820, 0.03, 0.07);
    for (let x = -135; x < 450; x += 4) {
      box(chrome, x, 0.31, shoulder + side * 1.2, 0.14, 0.93, 0.17);
      box(black, x, 0.8, shoulder + side * 1.2, 0.18, 0.22, 0.2);
    }
    box(0xb4bcc0, 110, 0.62, shoulder + side * 1.2, 510, 0.28, 0.13);
  }
  for (let x = -140; x < 450; x += 7) box(0xf9f7ec, x, 0.022, 1.85, 3.25, 0.025, 0.14);
  for (let x = -150; x < 430; x += 12) {
    box(
      [0x879252, 0xb1a35c, 0x77905e, 0xa5ab68][Math.floor(rand() * 4)],
      x,
      -0.146,
      -32,
      11.9,
      0.04,
      41,
    );
    for (const z of [-10 - rand() * 10, -26 - rand() * 12, 17 + rand() * 6]) {
      const h = rand() * 4.5 + 3;
      cylinder(0x63543b, x, h * 0.4, z, 0.21, h * 0.8);
      for (let i = 0; i < 4; i++) {
        shape(
          new T.IcosahedronGeometry(h * (0.24 + rand() * 0.2), 0),
          [0x315b49, 0x497147, 0x6f8944, 0x60864d][i],
          x + rand() * 2 - 1,
          h * 0.75 + rand() * 2,
          z + rand() * 2,
          rand(),
        );
      }
    }
    for (let j = 0; j < 6; j++) {
      shape(
        new T.IcosahedronGeometry(rand() * 0.65 + 0.21),
        j % 2 ? 0x728746 : 0x597343,
        x + rand() * 12,
        0,
        -4.4 - rand() * 3,
      );
    }
    if (rand() > 0.6) {
      box(0xe8d7ae, x, 2, -40, 9, 4, 7);
      box(0xa46345, x, 4, -40, 9.4, 0.24, 7.4);
      box(glass, x, 2, -36.44, 5, 1.3, 0.15);
    }
  }
  for (let x = -120; x < 400; x += 43) {
    cylinder(0x68747a, x, 3.8, -4, 0.105, 7.6);
    box(0x68747a, x, 7.55, -2.75, 0.14, 0.15, 2.6);
    box(chrome, x, 7.45, -1.6, 0.42, 0.18, 1.3);
  }
  for (let i = 0; i < 52; i++) {
    shape(
      new T.IcosahedronGeometry(19 + rand() * 19, 1),
      0x698777,
      -200 + i * 13,
      -9,
      -80 - rand() * 34,
    );
  }
  return finish();
}
export function makeScene(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  scene.background = new T.Color(0xcedede);
  scene.fog = new T.FogExp2(0xd7e5e7, 0.0032);
  scene.add(new T.HemisphereLight(0xf7fbff, 0xffe4cb, 1.72));
  const sun = new T.DirectionalLight(0xfff0d9, 2.45);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -63,
    right: 63,
    bottom: -63,
    top: 63,
    near: 1,
    far: 210,
  });
  sun.shadow.normalBias = 0.045;
  scene.add(sun, sun.target, environment());
  const camera = new T.OrthographicCamera(-40, 40, 20, -20, 0.1, 380);
  let cars = [],
    signature = '';
  const palette = [0x267aab, 0x146585, 0xb94525, 0xaca195];
  function render(frame, top) {
    const list = frame.vehicles;
    const key = list.map((p) => p.kind).join(',');
    if (key !== signature) {
      cars.forEach((m) => {
        scene.remove(m);
        m.children.forEach((c) => {
          c.geometry.dispose();
          if (c.material !== surface) c.material.dispose();
        });
      });
      cars = list.map((p, i) =>
        vehicle(p.kind, palette[i === list.length - 1 && list.length === 2 ? 2 : i]),
      );
      scene.add(...cars);
      signature = key;
    }
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) return [];
    if (
      canvas.width !== Math.floor(width * renderer.getPixelRatio()) ||
      canvas.height !== Math.floor(height * renderer.getPixelRatio())
    )
      renderer.setSize(width, height, false);
    const min = Math.min(...list.map((p) => p.x - classes[p.kind].length)),
      max = Math.max(...list.map((p) => p.x));
    const center = (min + max) / 2;
    const span = Math.max(35, max - min);
    const view = top
      ? Math.max(span * 1.16, (25 * width) / height)
      : Math.max(span * 0.93, (19 * width) / height, (span * 0.525 * width) / height);
    camera.left = -view / 2;
    camera.right = view / 2;
    camera.top = (view * height) / width / 2;
    camera.bottom = -camera.top;
    camera.position.set(center + (top ? 0 : -49), top ? 90 : 41, top ? 1.501 : 65);
    camera.lookAt(center, 0, 1.5);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    sun.position.set(center + 34, 60, -24);
    sun.target.position.set(center, 0, 0);
    const anchors = [];
    list.forEach((p, i) => {
      const car = cars[i],
        x = p.x - classes[p.kind].length / 2;
      car.position.set(x, 0, p.y);
      car.rotation.y = -Math.sin((p.y / 3.7) * Math.PI) * 0.13;
      car.userData.lights.color.set(p.a < -0.3 ? 0xff2614 : 0x91201e);
      const screen = new T.Vector3(x, p.kind === 'truck' ? 4 : 2.5, p.y).project(camera);
      anchors.push([((1 + screen.x) * width) / 2, ((1 - screen.y) * height) / 2]);
    });
    renderer.render(scene, camera);
    return anchors;
  }
  return render;
}
