// 《云阙行 · 第一章：南溟入阙》入口
import * as THREE from 'three';
import { U } from './render/glsl.js';
import { Grade } from './core/grade.js';
import { Player, WALK_SPEED, BRISK_SPEED } from './core/player.js';
import { ROUTE_LENGTH, SEGMENTS, segmentAt, CP_S_ACTUAL } from './core/route.js';
import { SunShadow } from './render/shadow.js';
import { CloudSea } from './render/clouds.js';
import { createSky } from './render/sky.js';
import { Pipeline } from './render/post.js';
import { paintMat } from './render/painterly.js';
import { makeMaterials, buildChapter1 } from './world/chapter1.js';
import { buildVista } from './world/vista.js';

const params = new URLSearchParams(location.search);
const DEV = params.has('dev');
const canvas = document.getElementById('view');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.info.autoReset = false;
const DPR = Number(params.get('dpr') || Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.4, 40000);
camera.layers.enable(2);

const grade = new Grade();
const player = new Player(camera, canvas);
const shadow = new SunShadow();
const clouds = new CloudSea();
const pipeline = new Pipeline(renderer);

const sky = createSky();
scene.add(sky);
// 远景奇观：多层巨构剪影画片（玩家只在步道/栏杆处远观，永不走近）
const vista = buildVista();
scene.add(vista);
if (params.has('novista')) vista.visible = false;
for (const m of clouds.meshes) {
  m.layers.set(2);
  scene.add(m);
}
if (params.has('nocloud')) for (const m of clouds.meshes) m.visible = false;
if (params.has('hidecloud')) {
  const set = params.get('hidecloud').split(',');
  for (const m of clouds.meshes) if (set.includes(m.name)) m.visible = false;
}
if (params.has('dbgcloudshadow')) {
  for (const m of clouds.meshes) {
    m.material.defines = { ...(m.material.defines || {}), DEBUG_CLOUD_SHADOW: 1 };
    m.material.needsUpdate = true;
  }
}

const mats = makeMaterials(paintMat);
if (params.has('dbgshadow')) {
  for (const k in mats) {
    mats[k].defines = { ...(mats[k].defines || {}), DEBUG_SHADOW: 1 };
    mats[k].uniforms.uDbg.value.set(0, 1, 0);
  }
}
if (params.has('dbgid')) {
  // 材质识别色：屋面=品红，檐下望板=青，朱柱=黄，步道=蓝，栏杆=白
  const ID = { roofTile: [1, 0, 1], roofFar: [1, 0, 1], eaveWood: [0, 1, 1], vermilion: [1, 1, 0], vermilionNear: [1, 1, 0], stone: [0, 0, 1], jade: [1, 1, 1] };
  for (const k in mats) {
    mats[k].defines = { ...(mats[k].defines || {}), DEBUG_ID: 1 };
    const c = ID[k] || [0.5, 0.5, 0.5];
    mats[k].uniforms.uDbg.value.set(c[0], c[1], c[2]);
  }
}
const chunks = buildChapter1(mats);
for (const c of chunks) scene.add(c.group);
// 开发期：?hide=0,4 隐藏指定分块（排查投影来源用）
for (const id of (params.get('hide') || '').split(',').filter(Boolean)) {
  const c = chunks.find((x) => String(x.id) === id);
  if (c) c.hidden = true;
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w * DPR, h * DPR, false);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  pipeline.setSize(w, h, DPR);
  const th = Math.tan((camera.fov * Math.PI) / 360);
  U.uTanHalfFov.value.set(th * camera.aspect, th);
  U.uCamNearFar.value.set(camera.near, camera.far);
}
window.addEventListener('resize', resize);
resize();

// ---------- 极简环境浸入（H 键显隐景段题名与操作提示） ----------
const hud = document.getElementById('hud');
const hudSeg = document.getElementById('hud-seg');
const hudInfo = document.getElementById('hud-info');
let hudOn = params.get('hud') !== '0';
let lastSeg = -1;
function updateHud() {
  const seg = segmentAt(player.s);
  if (seg.id !== lastSeg) {
    lastSeg = seg.id;
    hudSeg.textContent = `${seg.name} · ${seg.time}`;
    hudSeg.classList.remove('fade');
    void hudSeg.offsetWidth;
    hudSeg.classList.add('fade');
  }
  const remain = Math.max(0, ROUTE_LENGTH - player.s);
  hudInfo.textContent = `${(player.s / 1000).toFixed(2)} km / ${(ROUTE_LENGTH / 1000).toFixed(2)} km　余 ${(remain / WALK_SPEED / 60).toFixed(0)} 分钟　${player.speed > 2 ? '轻快' : '常速'} ${WALK_SPEED} m/s`;
  hud.classList.toggle('on', hudOn);
}
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyH') { hudOn = !hudOn; updateHud(); }
  if (!DEV) return;
  // 开发期验收快捷键（不作为游戏 UI 暴露）
  if (e.code.startsWith('Digit')) {
    const n = Number(e.code.slice(5));
    if (n >= 1 && n <= 8) player.jump(SEGMENTS[n - 1].s0 + 20);
    if (n === 9) player.jump(ROUTE_LENGTH - 30);
  }
  if (e.code === 'BracketLeft') player.jump(player.s - 50);
  if (e.code === 'BracketRight') player.jump(player.s + 50);
});

// ---------- 主循环 ----------
const focus = new THREE.Vector3();
const fwd = new THREE.Vector3();
let last = performance.now();
let frames = 0, fpsT = 0, fps = 0;
const stats = { tris: 0, calls: 0, fps: 0 };

function applyGrade() {
  const st = grade.state;
  U.uKeyDir.value.copy(grade.keyDir);
  U.uKeyCol.value.copy(st.keyCol);
  U.uKeyPow.value = st.keyPowEff;
  U.uAmbSky.value.copy(st.ambSky);
  U.uAmbGnd.value.copy(st.ambGnd);
  U.uShadowTint.value.copy(st.shadowTint);
  U.uFogCol.value.copy(st.fog);
  U.uFogSunCol.value.copy(st.fogSun);
  U.uFogDensity.value = st.fogDensity;
  U.uSkyTop.value.copy(st.skyTop);
  U.uSkyMid.value.copy(st.skyMid);
  U.uSkyLow.value.copy(st.skyLow);
  U.uCloudLit.value.copy(st.cloudLit);
  U.uCloudShade.value.copy(st.cloudShade);
  U.uCloudDeep.value.copy(st.cloudDeep);
  U.uAbyssLit.value.copy(st.abyssLit);
  U.uAbyssShade.value.copy(st.abyssShade);
  U.uStars.value = st.stars;
  U.uLamp.value = st.lamp;
  U.uMoon.value = st.stars > 0.25 ? 1 : 0;
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  renderer.info.reset();

  player.update(dt);
  grade.update(player.s);
  applyGrade();
  U.uTime.value = t;

  camera.getWorldDirection(fwd);
  focus.copy(camera.position).addScaledVector(fwd, 70);
  focus.y = camera.position.y;
  shadow.update(renderer, scene, focus, grade.keyDir);

  for (const c of chunks) {
    const d = camera.position.distanceTo(c.center);
    c.group.visible = !c.hidden && d < c.maxDist + c.radius;
  }
  clouds.update(camera.position);

  pipeline.render(scene, camera, grade.state, t);

  stats.tris = renderer.info.render.triangles;
  stats.calls = renderer.info.render.calls;
  stats.mainTris = pipeline.stats ? pipeline.stats.tris : 0;
  stats.mainCalls = pipeline.stats ? pipeline.stats.calls : 0;
  frames++; fpsT += dt;
  if (fpsT > 0.5) { fps = frames / fpsT; stats.fps = fps; frames = 0; fpsT = 0; }
  updateHud();
  requestAnimationFrame(frame);
}

// ---------- 启动 ----------
const startOverlay = document.getElementById('start');
function begin() {
  startOverlay.classList.add('gone');
  player.enabled = true;
  if (canvas.requestPointerLock) {
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  }
}
startOverlay.addEventListener('click', begin);
if (params.has('auto')) { startOverlay.classList.add('gone'); }

if (params.has('s')) {
  player.jump(Number(params.get('s')), {
    yawOffset: Number(params.get('yaw') || 0) * Math.PI / 180,
    pitch: Number(params.get('pitch') || 0) * Math.PI / 180,
    lat: Number(params.get('lat') || 0),
  });
}

// 开发/验收接口
window.__tour = {
  ready: true,
  length: ROUTE_LENGTH,
  cpS: CP_S_ACTUAL,
  jump: (s, o) => player.jump(s, o || {}),
  look: (yaw, pitch) => { player.yaw = yaw; player.pitch = pitch; },
  stats: () => ({ ...stats, s: player.s, seg: segmentAt(player.s).name, x: player.x, y: player.y, z: player.z }),
  chunkInfo: () => chunks.map((c) => ({ id: c.id, name: c.name, tris: Math.round(c.tris), visible: c.group.visible })),
  gradeState: () => ({ ...grade.state, keyDir: grade.keyDir.toArray() }),
  player, grade, scene, camera, renderer, THREE, mats, shadow, pipeline, chunkList: chunks, U,
};

requestAnimationFrame(frame);
