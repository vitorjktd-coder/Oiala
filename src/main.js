import '@fontsource/bebas-neue/400.css';
import '@fontsource/rajdhani/400.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/space-mono/400.css';
import * as THREE from 'three';
import { createWorld, makeGlowTexture, makeSoftTexture } from './world.js';
import { ChunLiRig, loadChunLi } from './rig.js';
import { SoundEngine } from './audio.js';

const $ = (sel) => document.querySelector(sel);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const rand = (a, b) => a + Math.random() * (b - a);

const canvas = $('#game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const gl = renderer.getContext();
const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
const gpuName = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : '';
const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i.test(gpuName);
const RENDER_SCALE = SOFTWARE ? 0.9 : Math.min(window.devicePixelRatio, 1.5);
renderer.setPixelRatio(RENDER_SCALE);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = !SOFTWARE;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(37, window.innerWidth / window.innerHeight, 0.08, 120);
camera.position.set(2.55, 1.62, 4.55);

const world = createWorld(scene);
const audio = new SoundEngine();
const glowTex = makeGlowTexture();
const softTex = makeSoftTexture('255,205,150');

const S = {
  mode: 'loading',
  time: 0,
  gameTime: 0,
  score: 0,
  best: Number(localStorage.getItem('lotus-bounce-best') || 0),
  combo: 0,
  bestCombo: 0,
  comboTimer: 0,
  wave: 1,
  kills: 0,
  health: 100,
  chi: 24,
  chiLocks: 0,
  spawnTimer: 1.5,
  attack: null,
  enemies: [],
  fx: [],
  shake: 0,
  hitStop: 0,
  invuln: 0,
  stun: 0,
  deathTimer: -1,
  moveInput: 0,
  keys: new Set(),
  playerX: 0,
  vx: 0,
  yaw: 0,
  historyL: [],
  historyR: [],
  muted: false,
};
let rig = null;
let aura = null;
let contactShadow = null;

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------
const ui = {
  loading: $('#loading'), loadBar: $('#loadBar'), loadText: $('#loadText'),
  title: $('#title'), hud: $('#hud'), gameover: $('#gameover'), pause: $('#pause'),
  waveNum: $('#waveNum'), scoreNum: $('#scoreNum'), bestScore: $('#bestScore'),
  healthNum: $('#healthNum'), healthBar: $('#healthBar'), healthGhost: $('#healthGhost'), healthState: $('#healthState'),
  combo: $('#combo'), comboNum: $('#comboNum'), announce: $('#announce'),
  chiModule: $('#chiModule'), gaugeFill: $('#gaugeFill'), chiBank: $('#chiBank'), chiValue: $('#chiValue'), chiHint: $('#chiHint'),
  leftSpring: $('#leftSpring'), rightSpring: $('#rightSpring'), resonanceNum: $('#resonanceNum'),
  physicsState: $('#physicsState'), scope: $('#scope'),
  hitVignette: $('#hitVignette'), perfectFlash: $('#perfectFlash'), toast: $('#toast'),
  endTitle: $('#endTitle'), endQuip: $('#endQuip'), endScore: $('#endScore'), endCombo: $('#endCombo'), endWave: $('#endWave'), endLocks: $('#endLocks'),
};

function fmtScore(n) { return String(Math.floor(n)).padStart(6, '0'); }
function setMode(mode) { S.mode = mode; }
function showScreen(el, on) { el.classList.toggle('active', on); }
function toast(msg, ms = 1700) {
  ui.toast.textContent = msg;
  ui.toast.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => ui.toast.classList.remove('show'), ms);
}
function announce(text, sub = '', cls = '') {
  ui.announce.className = `announce ${cls}`;
  ui.announce.querySelector('strong').textContent = text;
  ui.announce.querySelector('span').textContent = sub;
  void ui.announce.offsetWidth;
  ui.announce.classList.add('show');
}

// ---------------------------------------------------------------------------
// 3D effects
// ---------------------------------------------------------------------------
function addSpriteParticles(pos, color, count = 12, speed = 2.4, scale = 0.11, life = 0.65) {
  for (let i = 0; i < count; i++) {
    const mat = new THREE.SpriteMaterial({
      map: glowTex, color, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(pos.x + rand(-0.08, 0.08), pos.y + rand(-0.08, 0.08), pos.z + rand(-0.08, 0.08));
    const s = rand(scale * 0.5, scale * 1.4);
    sp.scale.set(s, s, 1);
    scene.add(sp);
    S.fx.push({
      type: 'sprite', obj: sp,
      vx: rand(-1, 1) * speed, vy: rand(0.15, 1.4) * speed, vz: rand(-0.6, 1) * speed,
      life: rand(life * 0.55, life), maxLife: life, gravity: 2.4,
    });
  }
}

function addRing(x, z, color, size = 4.4, life = 0.55, y = 0.16) {
  const geo = new THREE.RingGeometry(0.78, 1, 72);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.scale.setScalar(0.2);
  scene.add(mesh);
  S.fx.push({ type: 'ring', obj: mesh, life, maxLife: life, size });
  return mesh;
}

function addLightning(start, dir, color = 0x7effe0, power = 1) {
  for (let arc = 0; arc < 2; arc++) {
    const pts = [];
    const p = start.clone();
    const segments = 9;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const spread = Math.sin(t * Math.PI) * 0.3 * power;
      p.copy(start).addScaledVector(dir, t * 2.1 * power);
      p.x += rand(-spread, spread);
      p.y += rand(-spread, spread) + Math.sin(t * Math.PI) * 0.15;
      p.z += rand(-spread * 0.4, spread * 0.4);
      pts.push(p.clone());
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const line = new THREE.Line(geo, mat);
    scene.add(line);
    S.fx.push({ type: 'line', obj: line, life: 0.24, maxLife: 0.24 });
  }
}

function addAuraBurst(x, z, color = 0xffd06a, big = false) {
  addRing(x, z, color, big ? 8 : 4.8, big ? 0.9 : 0.5);
  if (big) {
    setTimeout(() => addRing(x, z, 0xff7c85, 6, 0.75), 70);
    setTimeout(() => addRing(x, z, 0x7bffdb, 5, 0.7), 140);
  }
  const pos = new THREE.Vector3(x, 1.2, z);
  addSpriteParticles(pos, color, big ? 30 : 14, big ? 4.1 : 2.7, big ? 0.15 : 0.09, big ? 1 : 0.7);
  if (big) {
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.SpriteMaterial({ map: softTex, color: i % 2 ? 0xffd57b : 0x71f5ce, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      sp.position.set(x + rand(-0.6, 0.6), 1 + rand(-0.2, 0.6), z + rand(-0.5, 0.5));
      const s = rand(0.15, 0.5);
      sp.scale.set(s, s, 1);
      scene.add(sp);
      S.fx.push({ type: 'sprite', obj: sp, vx: rand(-1.6, 1.6), vy: rand(0.4, 2.2), vz: rand(-0.5, 1.4), life: rand(0.7, 1.4), maxLife: 1.4, gravity: 0.8 });
    }
  }
}

function updateFx(dt) {
  for (let i = S.fx.length - 1; i >= 0; i--) {
    const f = S.fx[i];
    f.life -= dt;
    if (f.type === 'sprite') {
      f.vy -= f.gravity * dt;
      f.obj.position.x += f.vx * dt;
      f.obj.position.y += f.vy * dt;
      f.obj.position.z += f.vz * dt;
      const t = Math.max(0, f.life / f.maxLife);
      f.obj.material.opacity = t * 0.9;
      const s = f.obj.scale.x * (1 + dt * 0.35);
      f.obj.scale.set(s, s, 1);
    } else if (f.type === 'ring') {
      const t = 1 - Math.max(0, f.life / f.maxLife);
      f.obj.scale.setScalar(0.22 + t * f.size);
      f.obj.material.opacity = (1 - t) * 0.85;
    } else if (f.type === 'line') {
      f.obj.material.opacity = Math.max(0, f.life / f.maxLife) * 0.95;
    }
    if (f.life <= 0) {
      scene.remove(f.obj);
      f.obj.geometry?.dispose();
      f.obj.material?.dispose();
      S.fx.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------------------
// Enemies
// ---------------------------------------------------------------------------
const enemyGeo = {
  body: new THREE.CapsuleGeometry(0.17, 0.46, 4, 8),
  head: new THREE.SphereGeometry(0.145, 16, 12),
  hood: new THREE.ConeGeometry(0.21, 0.32, 12, 1, true),
  hat: new THREE.ConeGeometry(0.33, 0.09, 24, 1, false),
  visor: new THREE.BoxGeometry(0.17, 0.028, 0.03),
  eye: new THREE.BoxGeometry(0.045, 0.012, 0.012),
  cloak: new THREE.ConeGeometry(0.35, 1.2, 9, 1, true),
  arm: new THREE.CapsuleGeometry(0.04, 0.38, 3, 6),
  cuff: new THREE.TorusGeometry(0.075, 0.012, 6, 16),
  ring: new THREE.RingGeometry(0.7, 0.8, 40),
  pad: new THREE.SphereGeometry(0.16, 12, 8),
};
function makeOniFaceTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 320);

  // Deep sockets and narrow, luminous eyes.
  for (const side of [-1, 1]) {
    const ex = 128 + side * 52;
    ctx.save();
    ctx.translate(ex, 122);
    ctx.rotate(side * 0.16);
    ctx.fillStyle = '#080306';
    ctx.beginPath();
    ctx.ellipse(0, 0, 35, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = '#ff244f';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ff3d63';
    ctx.beginPath();
    ctx.ellipse(0, 2, 20, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#43000f';
    ctx.beginPath();
    ctx.ellipse(side * 2, 2, 4, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,238,220,.8)';
    ctx.beginPath();
    ctx.arc(side * -6, -1, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Painted brow.
    ctx.strokeStyle = '#e02a4d';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(128 + side * 24, 94);
    ctx.quadraticCurveTo(128 + side * 54, 82, 128 + side * 84, 99);
    ctx.stroke();

    // Cheek slash.
    ctx.strokeStyle = 'rgba(214,39,70,.8)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(128 + side * 84, 160);
    ctx.quadraticCurveTo(128 + side * 94, 178, 128 + side * 88, 196);
    ctx.stroke();
  }

  // Forehead sigil.
  ctx.save();
  ctx.translate(128, 58);
  ctx.shadowColor = '#ff2d52';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ff4168';
  ctx.beginPath();
  ctx.moveTo(0, -16); ctx.lineTo(10, 0); ctx.lineTo(0, 16); ctx.lineTo(-10, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Nose bridge.
  ctx.strokeStyle = 'rgba(35,8,13,.8)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(128, 140);
  ctx.quadraticCurveTo(122, 166, 128, 174);
  ctx.quadraticCurveTo(135, 166, 132, 160);
  ctx.stroke();

  // Wide oni grin with fangs.
  ctx.fillStyle = '#080306';
  ctx.beginPath();
  ctx.moveTo(70, 218);
  ctx.quadraticCurveTo(128, 206, 186, 218);
  ctx.quadraticCurveTo(174, 252, 128, 256);
  ctx.quadraticCurveTo(82, 252, 70, 218);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f5e5c8';
  for (let i = 0; i < 6; i++) {
    const x = 82 + i * 18;
    const down = i % 2 === 0;
    ctx.beginPath();
    if (down) {
      ctx.moveTo(x, 214);
      ctx.lineTo(x + 9, 214);
      ctx.lineTo(x + 4.5, 231);
    } else {
      ctx.moveTo(x, 249);
      ctx.lineTo(x + 9, 249);
      ctx.lineTo(x + 4.5, 235);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,61,99,.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(70, 218);
  ctx.quadraticCurveTo(128, 206, 186, 218);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const sharedEnemy = {
  body: new THREE.MeshStandardMaterial({ color: 0x0b101a, roughness: 0.5, metalness: 0.45, emissive: 0x110916, emissiveIntensity: 0.3 }),
  cloak: new THREE.MeshStandardMaterial({ color: 0x050912, roughness: 0.95, transparent: true, opacity: 0.94, side: THREE.DoubleSide }),
  metal: new THREE.MeshStandardMaterial({ color: 0x171a27, roughness: 0.3, metalness: 0.82, emissive: 0x170b21, emissiveIntensity: 0.55 }),
  bone: new THREE.MeshStandardMaterial({ color: 0x8d715a, roughness: 0.72, metalness: 0.03, emissive: 0x220a10, emissiveIntensity: 0.16 }),
  face: new THREE.MeshBasicMaterial({ map: makeOniFaceTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  horn: new THREE.MeshStandardMaterial({ color: 0xa87c60, roughness: 0.5, metalness: 0.08, emissive: 0x3d0d16, emissiveIntensity: 0.35 }),
  eye: new THREE.MeshBasicMaterial({ color: 0xff4168 }),
  glow: new THREE.MeshBasicMaterial({ color: 0xff3f6b, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
  scarf: new THREE.MeshBasicMaterial({ color: 0xa92349, transparent: true, opacity: 0.72, side: THREE.DoubleSide }),
};
const sharedEnemyMats = new Set(Object.values(sharedEnemy));
const sharedEnemyGeos = new Set([enemyGeo.ring]);

class Enemy {
  constructor(x, z, wave) {
    this.group = new THREE.Group();
    this.baseY = 0.02;
    this.x = x;
    this.z = z;
    this.hp = 1 + (wave > 4 ? 1 : 0);
    this.maxHp = this.hp;
    this.wave = wave;
    this.state = 'spawn';
    this.timer = 0.7;
    this.strikeDone = false;
    this.flash = 0;
    this.staggerTime = 0;
    this.speed = 1.05 + wave * 0.075 + Math.random() * 0.2;
    this.bobSeed = Math.random() * 10;
    this.dir = Math.sign(-x) || 1;
    this.knock = 0;
    this.dead = false;
    this.deadTime = 0;
    this.bodyMat = sharedEnemy.body.clone();
    this.metalMat = sharedEnemy.metal.clone();
    this.build();
    this.group.position.set(x, this.baseY, z);
    scene.add(this.group);
  }

  build() {
    // A hovering shadow-oni lantern. Abstract, readable, and very cheap.
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), this.bodyMat);
    core.position.y = 1.15;
    core.scale.set(1, 1.12, 0.92);
    core.castShadow = true;
    this.group.add(core);
    this.core = core;

    const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(0.292, 1), new THREE.MeshBasicMaterial({ color: 0xff2f61, wireframe: true, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false }));
    wire.position.copy(core.position);
    wire.scale.copy(core.scale);
    this.group.add(wire);
    this.wire = wire;

    // Porcelain oni mask with a crisp painted face. The face is a single
    // transparent plane so the expression survives at gameplay distance.
    const mask = new THREE.Mesh(new THREE.SphereGeometry(0.195, 20, 14), sharedEnemy.bone);
    mask.scale.set(0.94, 1.16, 0.34);
    mask.position.set(0, 1.22, 0.255);
    mask.castShadow = true;
    this.group.add(mask);
    this.mask = mask;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.345, 0.43), sharedEnemy.face);
    face.position.set(0, 1.222, 0.338);
    this.group.add(face);
    this.face = face;
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.24, 6), sharedEnemy.horn);
      horn.position.set(sx * 0.13, 1.45, 0.16);
      horn.rotation.z = sx * -0.42;
      this.group.add(horn);
    }

    // Three orbital rings form the "cage" around the spirit.
    this.rings = [];
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.43 + i * 0.05, 0.01, 5, 48), sharedEnemy.glow);
      ring.position.y = 1.14;
      ring.material = sharedEnemy.glow.clone();
      ring.material.opacity = 0.45 - i * 0.08;
      ring.rotation.set(Math.PI / 2 + i * 0.65, i * 0.8, i * 0.35);
      this.group.add(ring);
      this.rings.push(ring);
    }

    // Tattered chi ribbons.
    this.coat = [];
    for (let i = 0; i < 4; i++) {
      const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.85 - i * 0.1), sharedEnemy.scarf);
      ribbon.position.set((i - 1.5) * 0.12, 0.7, -0.12 - i * 0.02);
      ribbon.rotation.set(0.1, (i - 1.5) * 0.35, (i - 1.5) * 0.15);
      ribbon.material = sharedEnemy.scarf.clone();
      ribbon.material.opacity = 0.36 + i * 0.06;
      this.group.add(ribbon);
      this.coat.push(ribbon);
    }
    this.scarf = this.coat[1];

    // A thin red ground warning ring (hidden until wind-up).
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff3f62, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
    this.ring = new THREE.Mesh(enemyGeo.ring, ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = -0.02;
    this.group.add(this.ring);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff3a5b, transparent: true, opacity: 0.19, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.set(1.5, 1.5, 1);
    glow.position.y = 1.15;
    this.group.add(glow);
    this.glow = glow;

    this.group.scale.setScalar(0.01);
  }

  hit(damage = 1, fromDir = 1) {
    if (this.dead) return false;
    this.hp -= damage;
    this.flash = 1;
    this.knock = fromDir * 0.85;
    this.state = 'stagger';
    this.timer = 0.36;
    this.ring.material.opacity = 0;
    if (this.hp <= 0) {
      this.die();
      return true;
    }
    return false;
  }

  die() {
    this.dead = true;
    this.state = 'dead';
    this.deadTime = 0;
    addSpriteParticles(new THREE.Vector3(this.x, 1.2, this.z), 0xff6a82, 20, 3.3, 0.13, 0.9);
    addSpriteParticles(new THREE.Vector3(this.x, 1.0, this.z), 0x845dff, 10, 2.3, 0.1, 0.8);
    addRing(this.x, this.z, 0xff6a82, 2.4, 0.38);
  }

  update(dt, t, player) {
    if (this.dead) {
      this.deadTime += dt;
      this.group.scale.setScalar(Math.max(0.001, 1 - this.deadTime * 2.8));
      this.group.position.y = this.baseY + this.deadTime * 0.6;
      this.group.rotation.y += dt * 5;
      if (this.deadTime > 0.6) {
        this.dispose();
        this.removed = true;
      }
      return;
    }

    this.flash = Math.max(0, this.flash - dt * 5.5);
    const white = this.flash * 3.2;
    this.bodyMat.emissive.setRGB(0.07 + white, 0.015 + white * 0.4, 0.1 + white);
    this.bodyMat.emissiveIntensity = 0.4 + this.flash * 2.2;
    this.metalMat.emissiveIntensity = 0.4 + this.flash * 2;

    const dx = player.x - this.x;
    const dist = Math.abs(dx);
    const dir = Math.sign(dx) || this.dir;
    this.dir = dir;

    if (this.knock !== 0) {
      this.x += this.knock * dt;
      this.knock *= Math.pow(0.002, dt);
      if (Math.abs(this.knock) < 0.03) this.knock = 0;
    }

    if (this.state === 'spawn') {
      this.timer -= dt;
      const k = clamp(1 - this.timer / 0.7, 0, 1);
      this.group.scale.setScalar(0.3 + k * 0.7 + Math.sin(k * Math.PI) * 0.1);
      this.ring.material.opacity = 0.6 * (1 - k);
      if (this.timer <= 0) {
        this.state = 'approach';
        this.group.scale.setScalar(1);
      }
    } else if (this.state === 'approach') {
      if (dist > 1.28) {
        this.x += dir * this.speed * dt;
      } else {
        this.state = 'windup';
        this.timer = Math.max(0.34, 0.74 - this.wave * 0.025);
        this.strikeDone = false;
      }
      this.ring.material.opacity = 0;
    } else if (this.state === 'windup') {
      this.timer -= dt;
      this.x += Math.sin(t * 36) * dt * 0.08;
      this.ring.material.opacity = 0.3 + (1 - Math.max(0, this.timer) / 0.74) * 0.6;
      this.group.rotation.z = Math.sin(t * 44) * 0.05;
      if (this.timer <= 0) {
        this.state = 'strike';
        this.timer = 0.28;
        this.strikeDone = false;
        this.group.rotation.z = 0;
        addRing(this.x, this.z, 0xff3b5f, 1.8, 0.3);
      }
    } else if (this.state === 'strike') {
      this.timer -= dt;
      this.x += dir * 4.8 * dt;
      if (!this.strikeDone && Math.abs(player.x - this.x) < 1.32 && player.invuln <= 0) {
        this.strikeDone = true;
        playerHit(12 + this.wave * 1.3, dir);
      }
      if (this.timer <= 0) {
        this.state = 'recover';
        this.timer = 0.62;
      }
    } else if (this.state === 'recover') {
      this.timer -= dt;
      this.x -= dir * 0.75 * dt;
      if (this.timer <= 0) this.state = 'approach';
    } else if (this.state === 'stagger') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.state = 'approach';
        this.timer = 0;
      }
    }

    this.x = clamp(this.x, -5.2, 5.2);
    const bob = Math.sin(t * 2.5 + this.bobSeed) * 0.055;
    this.group.position.x = this.x;
    this.group.position.z = this.z;
    this.group.position.y = this.baseY + bob + 0.02;
    this.group.rotation.y = Math.sin(t * 1.4 + this.bobSeed) * 0.14;
    this.group.rotation.x = this.state === 'strike' ? -0.16 : this.state === 'windup' ? 0.08 : 0;
    this.glow.material.opacity = 0.2 + Math.sin(t * 3 + this.bobSeed) * 0.06 + (this.state === 'windup' ? 0.18 : 0);
    this.core.rotation.y = t * 0.9 + this.bobSeed;
    this.core.rotation.z = Math.sin(t * 1.3 + this.bobSeed) * 0.1;
    this.wire.rotation.copy(this.core.rotation);
    this.mask.position.y = 1.23 + Math.sin(t * 2.1 + this.bobSeed) * 0.015;
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      r.rotation.x += dt * (0.3 + i * 0.22) * (i % 2 ? -1 : 1);
      r.rotation.y += dt * (0.5 - i * 0.12);
    }
    for (let i = 0; i < this.coat.length; i++) {
      const c = this.coat[i];
      c.rotation.x = 0.1 + Math.sin(t * 2.2 + i + this.bobSeed) * 0.12;
      c.rotation.z = (i - 1.5) * 0.12 + Math.sin(t * 1.8 + i) * 0.06;
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.group.traverse((o) => {
      // Sprites use a shared internal geometry in Three.js, so only meshes own
      // their geometry here. Shared enemy materials and the warning-ring
      // geometry survive across waves.
      if (o.isMesh && o.geometry && !sharedEnemyGeos.has(o.geometry)) o.geometry.dispose();
      if (!o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m && !sharedEnemyMats.has(m)) m.dispose();
    });
    scene.remove(this.group);
  }
}

// ---------------------------------------------------------------------------
// Player actions
// ---------------------------------------------------------------------------
function nearestEnemy() {
  let best = null, bestD = 99;
  for (const e of S.enemies) {
    if (e.dead) continue;
    const d = Math.abs(e.x - S.playerX);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

function aimDir() {
  const e = nearestEnemy();
  if (e && Math.abs(e.x - S.playerX) > 0.12) return Math.sign(e.x - S.playerX);
  if (Math.abs(S.moveInput) > 0.1) return Math.sign(S.moveInput);
  return Math.sin(rig?.yaw || 0) >= 0 ? 1 : -1;
}

function startAttack(type) {
  if (S.mode !== 'playing' || S.attack || S.stun > 0 || S.deathTimer >= 0) return;
  if (type === 'spin' && S.spinCooldown > 0) {
    toast('SPIN RECHARGING');
    return;
  }
  const cfg = type === 'kick'
    ? { duration: 0.64, hitAt: 0.275, dir: aimDir() }
    : { duration: 0.9, hitAt: 0.36, dir: aimDir() };
  S.attack = { type, t: 0, duration: cfg.duration, hitAt: cfg.hitAt, dir: cfg.dir, hitDone: false };
  rig.setAttack(S.attack);
  audio.whoosh();
  if (type === 'spin') {
    S.spinCooldown = 3.7;
    addRing(S.playerX, 0.1, 0x76ffe0, 1.9, 0.38);
  }
}

function resolveAttackHit() {
  const a = S.attack;
  if (!a) return;
  rig.trigger(a.type);
  const dir = a.dir;
  let hits = 0;
  const range = a.type === 'spin' ? 2.75 : 1.62;
  for (const e of S.enemies) {
    if (e.dead) continue;
    const dx = e.x - S.playerX;
    const inFront = a.type === 'spin' || Math.sign(dx) === dir || Math.abs(dx) < 0.32;
    if (inFront && Math.abs(dx) <= range) {
      const killed = e.hit(a.type === 'spin' ? 2 : 1, dir);
      hits++;
      const impact = new THREE.Vector3(e.x - 0.15 * dir, 1.15, 0.1);
      addSpriteParticles(impact, a.type === 'spin' ? 0x74ffdc : 0xffc662, 12, 2.4, 0.08, 0.55);
      if (killed) {
        S.kills++;
        addScore(220 + S.wave * 35);
        audio.hit(true);
      } else {
        addScore(70);
        audio.hit(false);
      }
      S.shake = Math.max(S.shake, a.type === 'spin' ? 0.22 : 0.12);
    }
  }

  // Lightning trail at the striking foot.
  const foot = rig?.bones['Bip001_R_Foot_012']?.getWorldPosition(new THREE.Vector3()) || new THREE.Vector3(S.playerX, 1, 0.2);
  const dirVec = new THREE.Vector3(dir, 0.18, 0.08).normalize();
  addLightning(foot, dirVec, a.type === 'spin' ? 0x7dffe2 : 0xffd36d, a.type === 'spin' ? 1.25 : 0.85);
  addRing(S.playerX + dir * 0.6, 0.1, a.type === 'spin' ? 0x75ffda : 0xffcf68, a.type === 'spin' ? 3.8 : 1.9, 0.32);

  if (hits > 0) {
    S.chi = clamp(S.chi + (a.type === 'spin' ? 7 : 9), 0, 100);
    addCombo(hits * (a.type === 'spin' ? 2 : 1));
    S.hitStop = 0.045;
    S.shake = Math.max(S.shake, 0.16);
  } else {
    S.chi = clamp(S.chi + 2, 0, 100);
  }
}

function addCombo(amount = 1) {
  S.combo += amount;
  S.bestCombo = Math.max(S.bestCombo, S.combo);
  S.comboTimer = 2.8;
  ui.comboNum.textContent = S.combo;
  ui.combo.classList.add('show');
  ui.combo.classList.remove('pop');
  void ui.combo.offsetWidth;
  ui.combo.classList.add('pop');
  if (S.combo > 0 && S.combo % 5 === 0) toast(`${S.combo} HIT FLOW · +${S.combo * 20}`);
}

function addScore(n) {
  S.score += Math.floor(n * Math.max(1, S.combo * 0.25));
  if (S.score > S.best) S.best = S.score;
  ui.scoreNum.textContent = fmtScore(S.score);
  ui.bestScore.textContent = `BEST ${fmtScore(S.best)}`;
}

function tryChiLock() {
  if (S.mode !== 'playing' || S.stun > 0 || S.deathTimer >= 0) return;
  const amp = rig?.resonance ?? 0;
  const inBand = amp >= 0.52 && amp <= 0.9;
  if (S.chi < 25) {
    toast('BANK CHI WITH STRIKES');
    audio.ui();
    return;
  }
  if (!inBand) {
    S.chi = Math.max(0, S.chi - 12);
    S.combo = 0;
    S.stun = 0.6;
    rig.trigger('damage');
    audio.hurt();
    S.shake = 0.32;
    flashHit(0.33);
    announce('OFF BALANCE', 'HIT THE GOLD ARC', 'danger');
    toast('THE WINDOW WAS GOLD — NOT NOW');
    return;
  }

  S.chiLocks++;
  S.chi = Math.max(0, S.chi - 30);
  S.combo += 3;
  S.bestCombo = Math.max(S.bestCombo, S.combo);
  S.attack = { type: 'chi', t: 0, duration: 0.9, hitAt: 0.26, dir: 1, hitDone: false };
  rig.setAttack(S.attack);
  rig.trigger('chi');
  audio.chi(true);
  audio.wave();
  S.hitStop = 0.06;
  S.slowmo = 0.55;
  S.shake = 0.38;
  S.perfect = true;
  ui.perfectFlash.style.transition = 'none';
  ui.perfectFlash.style.opacity = '0.9';
  requestAnimationFrame(() => {
    ui.perfectFlash.style.transition = 'opacity .75s ease';
    ui.perfectFlash.style.opacity = '0';
  });
  announce('CHI LOCKED', 'PERFECT RESONANCE', 'perfect');
  addAuraBurst(S.playerX, 0.1, 0xffd36b, true);
  S.chiBonus = true;
  addScore(800);
}

function resolveChiBurst() {
  for (const e of S.enemies) {
    if (e.dead) continue;
    const killed = e.hit(3, Math.sign(e.x - S.playerX) || 1);
    if (killed) { S.kills++; addScore(260); }
  }
  S.health = Math.min(100, S.health + 9);
  addAuraBurst(S.playerX, 0.1, 0xffd36b, true);
  addAuraBurst(S.playerX, 0.1, 0x7dffdb, false);
  S.shake = Math.max(S.shake, 0.48);
}

function playerHit(dmg, fromDir) {
  if (S.mode !== 'playing' || S.invuln > 0 || S.deathTimer >= 0) return;
  S.health = Math.max(0, S.health - dmg);
  S.invuln = 0.9;
  S.combo = 0;
  S.chi = Math.max(0, S.chi - 8);
  S.playerX = clamp(S.playerX - fromDir * 0.32, -4.05, 4.05);
  S.shake = 1;
  S.stun = 0.4;
  rig.trigger('damage');
  audio.hurt();
  flashHit(0.75);
  toast('COMPOSURE HIT');
  if (S.health <= 0) {
    S.deathTimer = 1.35;
    S.attack = null;
    rig.setAttack(null);
    announce('COMPOSURE BROKEN', 'THE ROOFTOP KEEPS ITS SECRETS', 'danger');
  }
}

function flashHit(amount) {
  ui.hitVignette.style.opacity = String(amount);
  setTimeout(() => { ui.hitVignette.style.opacity = '0'; }, 120);
  document.body.animate(
    [{ filter: 'brightness(1.35)' }, { filter: 'brightness(1)' }],
    { duration: 120, easing: 'ease-out' }
  );
}

// ---------------------------------------------------------------------------
// Game lifecycle
// ---------------------------------------------------------------------------
function resetGame() {
  for (const e of S.enemies) e.dispose();
  S.enemies = [];
  for (const f of S.fx) { scene.remove(f.obj); f.obj.geometry?.dispose(); f.obj.material?.dispose(); }
  S.fx = [];
  S.score = 0;
  S.combo = 0;
  S.bestCombo = 0;
  S.comboTimer = 0;
  S.wave = 1;
  S.kills = 0;
  S.health = 100;
  S.chi = 24;
  S.chiLocks = 0;
  S.spawnTimer = 1.7;
  S.attack = null;
  S.shake = 0;
  S.hitStop = 0;
  S.invuln = 0;
  S.stun = 0;
  S.deathTimer = -1;
  S.playerX = 0;
  S.vx = 0;
  S.yaw = 0;
  S.moveInput = 0;
  S.touchMove = 0;
  S.keys.clear();
  S.historyL.length = 0;
  S.historyR.length = 0;
  S.spinCooldown = 0;
  S.slowmo = 0;
  S.perfect = false;
  ui.scoreNum.textContent = fmtScore(0);
  ui.bestScore.textContent = `BEST ${fmtScore(S.best)}`;
  ui.healthNum.textContent = '100';
  ui.healthBar.style.width = '100%';
  ui.healthGhost.style.width = '100%';
  ui.healthState.textContent = 'CENTERED';
  ui.combo.classList.remove('show');
  if (rig) {
    rig.group.position.set(0, 0, 0.12);
    rig.group.rotation.set(0, 0, 0);
    rig.yaw = 0;
    rig.spin = 0;
    rig.setAttack(null);
    rig.root.rotation.set(0, 0, 0);
    rig.root.position.set(0, 0, 0);
    for (const s of Object.values(rig.spring)) { s.p = 0; s.v = 0; }
  }
}

function startGame() {
  audio.init();
  resetGame();
  setMode('playing');
  showScreen(ui.title, false);
  showScreen(ui.gameover, false);
  showScreen(ui.pause, false);
  ui.hud.classList.add('active');
  announce('WAVE 01', 'CLEAR THE ROOFTOP', '');
  setTimeout(() => { if (S.mode === 'playing') announce('FIGHT', 'READ THE BODY · LOCK THE CHI', ''); }, 1100);
  S.spawnTimer = 1.1;
  rig.group.position.x = 0;
}

function showTitle() {
  // The title is a clean character vignette: clear leftover oni, FX, combo
  // banners and hit flashes so returning from a run never leaves debris on it.
  resetGame();
  setMode('title');
  ui.hud.classList.remove('active');
  ui.announce.classList.remove('show');
  ui.toast.classList.remove('show');
  ui.hitVignette.style.opacity = '0';
  ui.perfectFlash.style.opacity = '0';
  showScreen(ui.gameover, false);
  showScreen(ui.pause, false);
  showScreen(ui.title, true);
  if (rig) {
    rig.group.position.set(0.84, 0, 0.15);
    rig.group.rotation.set(0, 0, 0);
    rig.setAttack(null);
  }
}

function endGame() {
  setMode('gameover');
  ui.hud.classList.remove('active');
  showScreen(ui.gameover, true);
  showScreen(ui.title, false);
  ui.endScore.textContent = fmtScore(S.score);
  ui.endCombo.textContent = S.bestCombo;
  ui.endWave.textContent = S.wave;
  ui.endLocks.textContent = S.chiLocks;
  ui.endQuip.textContent = S.score >= S.best && S.score > 0
    ? 'A new rooftop record. The lotus remembers.'
    : S.chiLocks > 2 ? 'The Chi obeyed. The rooftop did not.' : 'The rooftop remembers every bounce. Try again.';
  audio.gameOver();
  localStorage.setItem('lotus-bounce-best', String(Math.floor(S.best)));
}

function togglePause(force) {
  if (S.mode === 'playing') {
    S.mode = 'paused';
    showScreen(ui.pause, true);
  } else if (S.mode === 'paused' && force !== true) {
    S.mode = 'playing';
    showScreen(ui.pause, false);
  }
}

function updateSpawning(dt) {
  S.spawnTimer -= dt;
  const cap = 2 + Math.min(4, Math.floor(S.wave * 0.7));
  if (S.spawnTimer <= 0 && S.enemies.filter((e) => !e.dead).length < cap) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const z = rand(-0.8, 1.15);
    const x = side * rand(2.15, 3.35);
    S.enemies.push(new Enemy(x, z, S.wave));
    S.spawnTimer = Math.max(0.75, 2.15 - S.wave * 0.1) * rand(0.8, 1.15);
    if (Math.random() < 0.4) addRing(x, z, 0xff3e61, 1.6, 0.5);
  }
  const alive = S.enemies.filter((e) => !e.dead);
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      const a = alive[i], b = alive[j];
      const d = b.x - a.x;
      if (Math.abs(d) < 0.8 && Math.abs(b.z - a.z) < 0.9) {
        const push = (0.8 - Math.abs(d)) * 0.5 * Math.sign(d || 1);
        a.x -= push * dt * 3;
        b.x += push * dt * 3;
      }
    }
  }
}

function registerKillWave() {
  const nextWave = 1 + Math.floor(S.kills / 5);
  if (nextWave > S.wave) {
    S.wave = nextWave;
    S.health = Math.min(100, S.health + 6);
    S.chi = Math.min(100, S.chi + 10);
    S.spawnTimer = 0.6;
    ui.waveNum.textContent = String(S.wave).padStart(2, '0');
    announce(`WAVE ${String(S.wave).padStart(2, '0')}`, S.wave % 3 === 0 ? 'THEY ARE LEARNING' : 'MOMENTUM RISING');
    audio.wave();
    toast('WAVE CLEARED · +6 VITALITY');
  }
}

// ---------------------------------------------------------------------------
// Frame loop
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();
let last = performance.now() / 1000;
let pausedAt = 0;

function updatePlayer(dt, t) {
  const canControl = S.mode === 'playing' && S.deathTimer < 0 && S.stun <= 0;
  let move = 0;
  if (canControl) {
    if (S.keys.has('KeyA') || S.keys.has('ArrowLeft')) move -= 1;
    if (S.keys.has('KeyD') || S.keys.has('ArrowRight')) move += 1;
    if (S.touchMove) move = S.touchMove;
  }
  S.moveInput = damp(S.moveInput, move, 15, dt);
  S.vx = damp(S.vx, S.moveInput * 3.15, 12, dt);
  S.playerX = clamp(S.playerX + S.vx * dt, -4.05, 4.05);

  const target = nearestEnemy();
  let desiredYaw = 0;
  if (target && Math.abs(target.x - S.playerX) > 0.18) {
    desiredYaw = Math.atan2(target.x - S.playerX, target.z - 0.12);
  } else if (Math.abs(S.vx) > 0.15) {
    desiredYaw = Math.sign(S.vx) * Math.PI * 0.48;
  }
  S.yaw = damp(S.yaw, desiredYaw, 8, dt);

  S.invuln = Math.max(0, S.invuln - dt);
  S.stun = Math.max(0, S.stun - dt);
  S.spinCooldown = Math.max(0, S.spinCooldown - dt);
  if (S.comboTimer > 0) {
    S.comboTimer -= dt;
    if (S.comboTimer <= 0) {
      S.combo = 0;
      ui.combo.classList.remove('show');
    }
  }

  if (S.attack) {
    S.attack.t += dt;
    if (!S.attack.hitDone && S.attack.t >= S.attack.hitAt) {
      S.attack.hitDone = true;
      if (S.attack.type === 'chi') resolveChiBurst();
      else resolveAttackHit();
    }
    if (S.attack.t >= S.attack.duration) {
      S.attack = null;
      rig.setAttack(null);
    }
  }
}

function updateEnemies(dt, t) {
  for (const e of S.enemies) {
    if (!e.removed) e.update(dt, t, { x: S.playerX, invuln: S.invuln });
  }
  S.enemies = S.enemies.filter((e) => !e.removed);
}

function damp(a, b, lambda, dt) { return lerp(a, b, 1 - Math.exp(-lambda * dt)); }

function updateUI(dt) {
  const amp = rig?.resonance ?? 0;
  const inBand = amp >= 0.52 && amp <= 0.9;
  const funded = S.chi >= 25;

  ui.gaugeFill.style.strokeDasharray = `${(amp * 75).toFixed(2)} 100`;
  ui.gaugeFill.style.stroke = inBand ? '#f2bd5b' : '#5df0c5';
  ui.chiModule.classList.toggle('ready', inBand && funded && S.mode === 'playing');
  ui.chiHint.textContent = !funded ? 'BUILD CHI' : inBand ? 'LOCK IT' : 'WAIT FOR GOLD';
  ui.chiBank.style.width = `${S.chi}%`;
  ui.chiValue.textContent = String(Math.round(S.chi)).padStart(2, '0');

  ui.leftSpring.textContent = (rig?.spring.L.p ?? 0).toFixed(2);
  ui.rightSpring.textContent = (rig?.spring.R.p ?? 0).toFixed(2);
  ui.resonanceNum.textContent = String(Math.round(amp * 100)).padStart(2, '0');
  ui.physicsState.textContent = !rig ? 'OFFLINE' : amp > 0.88 ? 'OVERDRIVE' : amp > 0.52 ? 'IN WINDOW' : amp > 0.24 ? 'OSCILLATING' : 'STABLE';
  ui.physicsState.style.color = inBand ? '#f2bd5b' : amp > 0.88 ? '#ff5d7e' : '#5df0c5';

  ui.healthNum.textContent = String(Math.round(S.health));
  ui.healthBar.style.width = `${S.health}%`;
  ui.healthGhost.style.width = `${S.health}%`;
  document.querySelector('.vital-panel').classList.toggle('low', S.health < 32);
  ui.healthState.textContent = S.health > 65 ? 'CENTERED' : S.health > 30 ? 'SHAKEN' : 'CRITICAL';

  ui.waveNum.textContent = String(S.wave).padStart(2, '0');
  ui.scoreNum.textContent = fmtScore(S.score);
  ui.bestScore.textContent = `BEST ${fmtScore(S.best)}`;

  const st = document.querySelector('.round-pill i');
  if (st) st.style.opacity = S.wave > 1 ? '1' : '.5';

  drawScope(amp, inBand);
}

function drawScope(amp, inBand) {
  const cv = ui.scope;
  const ctx = cv.getContext('2d');
  const w = cv.width, h = cv.height;
  ctx.clearRect(0, 0, w, h);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(243,232,207,0.07)';
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, (h / 4) * i);
    ctx.lineTo(w, (h / 4) * i);
    ctx.stroke();
  }
  ctx.strokeStyle = inBand ? 'rgba(242,189,91,0.22)' : 'rgba(93,240,197,0.09)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();

  const plot = (arr, color, glow) => {
    if (arr.length < 2) return;
    ctx.beginPath();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = color;
    ctx.shadowColor = glow;
    ctx.shadowBlur = 8;
    for (let i = 0; i < arr.length; i++) {
      const x = (i / (arr.length - 1)) * w;
      const y = h / 2 - clamp(arr[i] / 0.33, -1.5, 1.5) * h * 0.46;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  };
  plot(S.historyL, 'rgba(93,240,197,0.92)', 'rgba(93,240,197,0.7)');
  plot(S.historyR, 'rgba(255,93,126,0.9)', 'rgba(255,93,126,0.65)');

  // Gold window stripe along the right edge.
  const grad = ctx.createLinearGradient(w - 8, 0, w, 0);
  grad.addColorStop(0, 'rgba(242,189,91,0)');
  grad.addColorStop(1, inBand ? 'rgba(242,189,91,.75)' : 'rgba(242,189,91,.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(w - 8, 0, 8, h);
}

function updateCamera(dt) {
  const isTitle = S.mode === 'title' || S.mode === 'loading';
  const enemy = nearestEnemy();
  let focusX = S.playerX;
  if (enemy && !isTitle) focusX = S.playerX * 0.6 + clamp(enemy.x, S.playerX - 2.6, S.playerX + 2.6) * 0.4;
  const base = isTitle
    ? new THREE.Vector3(2.55, 1.62, 4.55)
    : new THREE.Vector3(1.28 + S.playerX * 0.16, 1.48, 5.25);
  const look = isTitle
    ? new THREE.Vector3(0.62, 1.04, 0)
    : new THREE.Vector3(focusX * 0.32, 0.99, 0.08);

  const targetFov = isTitle || S.mode === 'gameover' ? 37 : 41;
  if (Math.abs(camera.fov - targetFov) > 0.02) {
    camera.fov = damp(camera.fov, targetFov, 4, dt);
    camera.updateProjectionMatrix();
  }

  if (S.mode === 'gameover') {
    base.set(1.2 + S.playerX * 0.2, 1.38, 4.35);
    look.set(S.playerX * 0.2, 0.92, 0.1);
  }

  const speed = isTitle ? 1.6 : 4.2;
  camera.position.x = damp(camera.position.x, base.x + Math.sin(S.time * 0.23) * 0.08 * (isTitle ? 1 : 0.3), speed, dt);
  camera.position.y = damp(camera.position.y, base.y, speed, dt);
  camera.position.z = damp(camera.position.z, base.z, speed, dt);

  const shake = S.shake * 0.14;
  if (shake > 0.001) {
    camera.position.x += rand(-shake, shake);
    camera.position.y += rand(-shake, shake) * 0.7;
    camera.position.z += rand(-shake, shake) * 0.4;
  }
  camera.lookAt(look);
  S.shake = Math.max(0, S.shake - dt * 4.2);
}

function updateAura(dt) {
  if (!rig) return;
  const amp = rig.resonance;
  aura.position.set(S.playerX, 1.15, -0.15);
  aura.material.opacity = 0.13 + amp * 0.2 + (S.attack?.type === 'chi' ? 0.25 : 0);
  aura.material.color.setHex(S.mode === 'playing' ? (amp > 0.52 ? 0xffd36a : 0x6fe6da) : 0xffb75d);
  aura.scale.set(2.4 + amp * 0.7, 3.0 + amp * 0.8, 1);
  if (contactShadow) {
    contactShadow.position.set(S.playerX, 0.148, 0.18);
    contactShadow.material.opacity = 0.48 - amp * 0.07;
  }
}

function update(dt) {
  S.time += dt;
  let simDt = dt;
  if (S.hitStop > 0) {
    S.hitStop -= dt;
    simDt = dt * 0.08;
  } else if (S.slowmo > 0) {
    S.slowmo -= dt;
    simDt = dt * 0.35;
  }
  if (S.mode !== 'paused') S.gameTime += simDt;

  world.update(dt, S.time);

  if (rig) {
    if (S.mode === 'title') {
      rig.group.position.x = damp(rig.group.position.x, 0.84, 2.5, dt);
      rig.group.position.z = 0.15;
      rig.update(dt, S.time, { title: true, yaw: 0.12 + Math.sin(S.time * 0.32) * 0.11, move: 0 });
      S.playerX = rig.group.position.x;
      S.yaw = 0.12;
    } else if (S.mode === 'playing' || S.mode === 'paused' || S.mode === 'gameover') {
      if (S.mode === 'playing') {
        updatePlayer(simDt, S.gameTime);
        updateEnemies(simDt, S.gameTime);
        updateSpawning(simDt);
        registerKillWave();
        if (S.deathTimer >= 0) {
          S.deathTimer -= dt;
          if (S.deathTimer <= 0 && S.mode === 'playing') endGame();
        }
      }
      rig.group.position.x = damp(rig.group.position.x, S.playerX, 20, dt);
      rig.group.position.z = 0.12;
      rig.update(simDt, S.gameTime, {
        move: S.vx / 3.15,
        yaw: S.yaw,
        attacking: S.attack,
        hit: S.invuln > 0.45 ? 1 : 0,
        stunned: S.stun,
        title: false,
      });
    }
    updateAura(dt);
  }

  updateFx(simDt);
  updateCamera(dt);
  updateUI(dt);

  if (S.mode === 'playing') {
    S.historyL.push(rig?.spring.L.p ?? 0);
    S.historyR.push(rig?.spring.R.p ?? 0);
    if (S.historyL.length > 94) { S.historyL.shift(); S.historyR.shift(); }
  }

  // Pulse the chi module in sync with the actual rig.
  if (S.mode === 'playing') {
    const ready = (rig?.resonance ?? 0) >= 0.52 && (rig?.resonance ?? 0) <= 0.9 && S.chi >= 25;
    ui.chiModule.style.filter = ready ? `drop-shadow(0 0 ${6 + (rig?.resonance || 0) * 12}px rgba(242,189,91,.32))` : 'none';
  }
}

let running = true;
function loop(nowMs) {
  if (!running) return;
  requestAnimationFrame(loop);
  const now = nowMs / 1000;
  let dt = Math.min(0.045, now - last);
  last = now;
  if (dt <= 0) dt = 1 / 60;
  update(dt);
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Space') {
    if (S.mode === 'playing') tryChiLock();
    else if (S.mode === 'title') startGame();
    else if (S.mode === 'gameover') startGame();
    return;
  }
  if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); return; }
  if (S.mode !== 'playing') return;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft' || e.code === 'KeyD' || e.code === 'ArrowRight') S.keys.add(e.code);
  if (e.code === 'KeyJ') startAttack('kick');
  if (e.code === 'KeyK') startAttack('spin');
});
window.addEventListener('keyup', (e) => S.keys.delete(e.code));
window.addEventListener('blur', () => { S.keys.clear(); if (S.mode === 'playing') togglePause(true); });

$('#startBtn').addEventListener('click', () => { audio.init(); audio.ui(); startGame(); });
$('#retryBtn').addEventListener('click', () => { audio.init(); startGame(); });
$('#titleBtn').addEventListener('click', () => { audio.ui(); showTitle(); });
$('#resumeBtn').addEventListener('click', () => { audio.ui(); togglePause(); });
$('#quitBtn').addEventListener('click', () => { audio.ui(); showScreen(ui.pause, false); showTitle(); });
$('#pauseBtn').addEventListener('click', () => togglePause());
$('#muteBtn').addEventListener('click', () => {
  S.muted = !S.muted;
  audio.setMuted(S.muted);
  $('#muteBtn').textContent = S.muted ? '×' : '♪';
  $('#muteBtn').style.color = S.muted ? 'var(--coral)' : '';
});

document.querySelectorAll('[data-move]').forEach((b) => {
  const set = (v) => { S.touchMove = v; };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); set(b.dataset.move === 'left' ? -1 : 1); });
  b.addEventListener('pointerup', () => set(0));
  b.addEventListener('pointercancel', () => set(0));
  b.addEventListener('pointerleave', () => set(0));
});
document.querySelectorAll('[data-action]').forEach((b) => {
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const a = b.dataset.action;
    if (a === 'strike') startAttack('kick');
    if (a === 'spin') startAttack('spin');
    if (a === 'chi') tryChiLock();
  });
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function boot() {
  let progress = 0;
  const progTimer = setInterval(() => {
    progress = Math.min(0.92, progress + rand(0.015, 0.045));
    ui.loadBar.style.width = `${progress * 100}%`;
    ui.loadText.textContent = `CALIBRATING SPRING RIG · ${Math.round(progress * 100)}%`;
  }, 90);

  try {
    rig = await loadChunLi(renderer, (p) => {
      progress = Math.max(progress, Math.min(0.9, p));
      ui.loadBar.style.width = `${progress * 100}%`;
    });
    clearInterval(progTimer);
    ui.loadBar.style.width = '100%';
    ui.loadText.textContent = 'RIG ONLINE · ENTERING ROOFTOP';
    scene.add(rig.group);
    rig.group.position.set(0.84, 0, 0.15);

    // The glow behind the character.
    aura = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softTex, color: 0xffb75d, transparent: true, opacity: 0.18,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    aura.scale.set(2.6, 3.3, 1);
    aura.position.set(0.84, 1.15, -0.15);
    scene.add(aura);

    // Soft contact shadow beneath the character.
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const cx = c.getContext('2d');
    const grad = cx.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, 'rgba(0,0,0,.8)');
    grad.addColorStop(0.5, 'rgba(0,0,0,.28)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = grad; cx.fillRect(0, 0, 256, 256);
    const shadowTex = new THREE.CanvasTexture(c);
    contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.25, 1.1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.5, depthWrite: false }));
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0.84, 0.148, 0.18);
    scene.add(contactShadow);

    setTimeout(() => {
      ui.loading.classList.remove('active');
      showTitle();
    }, 450);
  } catch (err) {
    clearInterval(progTimer);
    console.error(err);
    ui.loadText.textContent = 'RIG ERROR · CHECK CONSOLE';
    ui.loadBar.style.background = '#ff5d7e';
  }
}

window.LOTUS = { S, scene, renderer, camera, SOFTWARE, gpuName, get rig() { return rig; }, startGame, showTitle, freeze: () => { running = false; renderer.render(scene, camera); }, resume: () => { if (!running) { running = true; last = performance.now() / 1000; requestAnimationFrame(loop); } }, tick: (dt) => update(dt), key: (code) => { if (code === 'KeyJ') startAttack('kick'); if (code === 'KeyK') startAttack('spin'); if (code === 'Space') tryChiLock(); }, spawn: (x = 3) => S.enemies.push(new Enemy(x, 0.5, S.wave)) };

boot();
requestAnimationFrame(loop);
