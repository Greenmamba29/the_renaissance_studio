import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * Mounts a WebGL scene in `el`. It draws only while something moves and the stage is on screen.
 * Sideways drags and the arrow keys turn the scene; vertical swipes still scroll the page.
 * Without WebGL the poster image already inside `el` stays, and this returns null.
 */
export function createStage(el, { fov = 32, exposure = 1, env = 0.6, maxYaw = 1.2, frame, build }) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = env;
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);

  const pivot = new THREE.Group();
  scene.add(pivot);
  const turn = { yaw: 0, want: 0 };
  let visible = false;
  let queued = false;
  let last = 0;
  const tick = build({ scene, pivot, camera, renderer });

  const draw = (now) => {
    queued = false;
    if (!visible) return;
    const dt = Math.min((now - last) / 1000 || 0, 0.05);
    last = now;
    turn.yaw += (turn.want - turn.yaw) * (1 - Math.exp(-dt * 10));
    pivot.rotation.y = turn.yaw;
    const moving = tick(dt) || Math.abs(turn.want - turn.yaw) > 0.001;
    renderer.render(scene, camera);
    if (moving) wake();
  };
  const wake = () => {
    if (queued || !visible) return;
    queued = true;
    requestAnimationFrame(draw);
  };
  // After a rest the first frame must not count the idle time.
  const nudge = () => {
    if (!queued) last = performance.now();
    wake();
  };

  new ResizeObserver(([e]) => {
    const { width, height } = e.contentRect;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    frame(camera, camera.aspect);
    camera.updateProjectionMatrix();
    nudge();
  }).observe(el);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) nudge();
  }).observe(el);

  let from = null;
  const rotate = (d) => {
    turn.want = clamp(turn.want + d, -maxYaw, maxYaw);
    nudge();
  };
  el.addEventListener('pointerdown', (e) => {
    from = e.clientX;
  });
  addEventListener('pointermove', (e) => {
    if (from === null) return;
    rotate((e.clientX - from) * 0.008);
    from = e.clientX;
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => (from = null));
  el.addEventListener('keydown', (e) => {
    if (e.target !== el || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    rotate(e.key === 'ArrowLeft' ? -0.2 : 0.2);
  });

  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  el.append(canvas);
  el.classList.add('is-live');
  return { nudge, canvas, camera, scene, rotate };
}
