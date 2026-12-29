import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { clamp, createStage, smooth } from './stage.js';

// 40 case packs: five layers of eight, laid out four by two and turned on every other layer.
const PER_LAYER = 8;
const LAYERS = 5;
const TOTAL = PER_LAYER * LAYERS;
const CASE = { long: 1.16, wide: 0.58, high: 0.56 };
const FALL = 0.55;
const GAP = 0.075;

function cartonTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#c79a62';
  g.fillRect(0, 0, 512, 256);
  // Fluting and scuffs, so board reads as board.
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${i % 2 ? '255,226,180' : '92,58,24'},${0.02 + (i % 7) * 0.006})`;
    g.fillRect((i * 73) % 512, (i * 131) % 256, 30 + (i % 50), 1);
  }
  g.fillStyle = '#13286e';
  g.fillRect(0, 104, 512, 44);
  g.fillStyle = '#e0a82e';
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 6 : 17;
    const a = (i / 8) * Math.PI * 2;
    g.lineTo(256 + Math.sin(a) * r, 126 - Math.cos(a) * r);
  }
  g.fill();
  g.strokeStyle = 'rgba(60,36,14,.7)';
  g.lineWidth = 5;
  for (const x of [418, 462]) {
    g.beginPath();
    g.moveTo(x, 236);
    g.lineTo(x, 196);
    g.moveTo(x - 11, 208);
    g.lineTo(x, 195);
    g.lineTo(x + 11, 208);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function slots() {
  const out = [];
  for (let l = 0; l < LAYERS; l++) {
    const turned = l % 2 === 1;
    for (let i = 0; i < PER_LAYER; i++) {
      const col = i % (turned ? 4 : 2);
      const row = Math.floor(i / (turned ? 4 : 2));
      const x = turned ? (col - 1.5) * (CASE.wide + 0.02) : (col - 0.5) * (CASE.long + 0.03);
      const z = turned ? (row - 0.5) * (CASE.long + 0.03) : (row - 1.5) * (CASE.wide + 0.02);
      const jitter = Math.sin((l * PER_LAYER + i) * 91.7);
      out.push({ x: x + jitter * 0.012, y: l * (CASE.high + 0.008) + CASE.high / 2, z: z - jitter * 0.01, turn: (turned ? Math.PI / 2 : 0) + jitter * 0.014 });
    }
  }
  return out;
}

function makePallet() {
  const wood = new THREE.MeshStandardMaterial({ color: '#a8773f', roughness: 0.85 });
  const group = new THREE.Group();
  const board = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.015), wood);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  };
  for (let i = 0; i < 7; i++) board(2.7, 0.07, 0.3, 0, -0.035, (i - 3) * 0.385);
  for (const x of [-1.2, 0, 1.2]) for (const z of [-1.1, 0, 1.1]) board(0.28, 0.24, 0.3, x, -0.19, z);
  for (const z of [-1.1, 0, 1.1]) board(2.7, 0.07, 0.3, 0, -0.345, z);
  return group;
}

/** Cartons drop onto a pallet, layer by layer; the slider adds or lifts off layers. */
export function mountPallet(el, slider, still) {
  let want = Number(slider.value);
  let sinceWake = 0;
  let first = 0; // lowest case still to land when the count last changed
  const stage = createStage(el, {
    fov: 26,
    env: 0.55,
    maxYaw: 3.1,
    frame(camera, aspect) {
      const d = 10.4 * Math.max(1, 1.12 / aspect);
      camera.position.set(0, d * 0.34, d * 0.94);
      camera.lookAt(0, 0.98, 0);
    },
    build({ scene, pivot }) {
      const model = new THREE.Group();
      model.rotation.y = 0.62;
      pivot.add(model);
      const floor = new THREE.Mesh(new THREE.CircleGeometry(2.2, 96), new THREE.MeshStandardMaterial({ color: '#e0a82e', roughness: 0.55, metalness: 0.35 }));
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.385;
      floor.receiveShadow = true;
      model.add(floor, makePallet());

      const board = new THREE.MeshStandardMaterial({ map: cartonTexture(), roughness: 0.82 });
      const plain = new THREE.MeshStandardMaterial({ color: '#c79a62', roughness: 0.85 });
      const tape = new THREE.MeshStandardMaterial({ color: '#1b378f', roughness: 0.4 });
      const box = new THREE.BoxGeometry(CASE.long, CASE.high, CASE.wide);
      const strip = new THREE.BoxGeometry(CASE.long + 0.006, 0.004, 0.1);
      const cases = slots().map((s) => {
        const g = new THREE.Group();
        const m = new THREE.Mesh(box, [board, board, plain, plain, board, board]);
        m.castShadow = m.receiveShadow = true;
        const t = new THREE.Mesh(strip, tape);
        t.position.y = CASE.high / 2 + 0.002;
        g.add(m, t);
        g.position.set(s.x, s.y, s.z);
        g.rotation.y = s.turn;
        model.add(g);
        return { g, s, at: still ? 1 : 0 };
      });

      const key = new THREE.DirectionalLight('#fff0d8', 3);
      key.position.set(4.5, 7, 4);
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      key.shadow.radius = 5;
      key.shadow.normalBias = 0.02;
      Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -3 });
      const fill = new THREE.DirectionalLight('#7f9bff', 1.6);
      fill.position.set(-6, 3, 2);
      scene.add(key, fill);

      return (dt) => {
        sinceWake += dt;
        let moving = false;
        cases.forEach((c, i) => {
          const on = i < want;
          // Cases land one after another; lifting off starts from the top.
          const delay = on ? Math.max(0, i - first) * GAP : (TOTAL - 1 - i) * 0.02;
          const goal = on ? 1 : 0;
          if (c.at !== goal) {
            moving = true;
            if (still) c.at = goal;
            else if (sinceWake > delay) c.at = clamp(c.at + (on ? dt : -dt) / FALL);
          }
          const land = on ? c.at * c.at : smooth(0, 1, c.at);
          c.g.visible = c.at > 0.001;
          c.g.position.y = c.s.y + (1 - land) * 3.4;
          c.g.rotation.z = (1 - land) * 0.12 * Math.sin(i * 5.3);
          c.g.scale.setScalar(smooth(0, 0.18, c.at) || 0.001);
        });
        return moving;
      };
    },
  });
  if (!stage) return;
  slider.addEventListener('input', () => {
    first = Math.min(want, Number(slider.value));
    want = Number(slider.value);
    sinceWake = 0;
    stage.nudge();
  });
}
