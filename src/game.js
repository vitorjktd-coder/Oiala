import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Character } from "./character.js";
import { RooftopWorld, LANES } from "./world.js";
import { AudioEngine } from "./audio.js";
import { UI } from "./ui.js";
import { clamp, damp, easeOutCubic, makeRadialTexture } from "./utils.js";

const GRAVITY = 34;
const BASE_SPEED = 15.4;
const MAX_SPEED = 27;
const BEST_KEY = "neon-vault-best-score";

class Effects {
  constructor(scene) {
    this.scene = scene;
    this.max = 380;
    this.positions = new Float32Array(this.max * 3);
    this.colors = new Float32Array(this.max * 3);
    this.baseColors = new Float32Array(this.max * 3);
    this.velocities = new Float32Array(this.max * 3);
    this.life = new Float32Array(this.max);
    this.maxLife = new Float32Array(this.max);
    this.cursor = 0;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(this.colors, 3));
    this.geometry = geometry;
    this.material = new THREE.PointsMaterial({
      map: makeRadialTexture("255,255,255"),
      size: 0.15,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  burst(position, color = 0x8defff, count = 14, speed = 3.2, life = 0.55, gravity = -6, spread = 1) {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const angle = Math.random() * Math.PI * 2;
      const velocity = speed * (0.35 + Math.random() * 0.8);
      this.positions[idx * 3] = position.x + (Math.random() - 0.5) * 0.2 * spread;
      this.positions[idx * 3 + 1] = position.y + (Math.random() - 0.5) * 0.12;
      this.positions[idx * 3 + 2] = position.z + (Math.random() - 0.5) * 0.2 * spread;
      this.velocities[idx * 3] = Math.cos(angle) * velocity * spread;
      this.velocities[idx * 3 + 1] = (Math.random() * 0.85 + 0.2) * velocity;
      this.velocities[idx * 3 + 2] = Math.sin(angle) * velocity * spread;
      this.baseColors[idx * 3] = c.r;
      this.baseColors[idx * 3 + 1] = c.g;
      this.baseColors[idx * 3 + 2] = c.b;
      this.colors[idx * 3] = c.r;
      this.colors[idx * 3 + 1] = c.g;
      this.colors[idx * 3 + 2] = c.b;
      this.maxLife[idx] = life * (0.6 + Math.random() * 0.65);
      this.life[idx] = this.maxLife[idx];
      this.velocities[idx * 3 + 1] += gravity * 0.15;
    }
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.colors[i * 3] = 0;
        this.colors[i * 3 + 1] = 0;
        this.colors[i * 3 + 2] = 0;
        continue;
      }
      this.positions[i * 3] += this.velocities[i * 3] * dt;
      this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;
      this.velocities[i * 3 + 1] -= 12 * dt;
      const fade = Math.max(0, this.life[i] / this.maxLife[i]);
      this.colors[i * 3] = this.baseColors[i * 3] * fade;
      this.colors[i * 3 + 1] = this.baseColors[i * 3 + 1] * fade;
      this.colors[i * 3 + 2] = this.baseColors[i * 3 + 2] * fade;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
  }
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 380);
    this.camera.position.set(0.2, 1.93, -4.35);
    this.cameraLook = new THREE.Vector3(1.5, 1.03, 0);

    this.clock = new THREE.Clock();
    this.time = 0;
    this.menuTime = 0;
    this.state = "loading";
    this.score = 0;
    this.shards = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.bestCombo = 1;
    this.distance = 0;
    this.speed = 0;
    this.shake = 0;
    this.shakeV = 0;
    this.trailTimer = 0;
    this.slideDustTimer = 0;
    this.countdownTimer = 0;
    this.cameraBlend = 0;
    this.deathCause = "hit";
    this.deathDir = 1;
    this.gameOverShown = false;
    this.bestScore = this.readBest();
    this.muted = false;

    this.player = this.freshPlayer();
    this.audio = new AudioEngine();
    this.ui = new UI(this);
    this.character = new Character(this.scene);
    this.world = null;
    this.composer = null;
    this.bloom = null;

    this.speedFx = document.querySelector("#speed-fx");
    this._cameraPos = new THREE.Vector3();
    this._cameraTarget = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();
    this._particlePos = new THREE.Vector3();
    this._gapVec = new THREE.Vector3();

    this.loop = this.loop.bind(this);
    this.resize = this.resize.bind(this);
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onPointerDown = this.onPointerDown.bind(this);
    this.onPointerUp = this.onPointerUp.bind(this);

    window.addEventListener("resize", this.resize);
    window.addEventListener("keydown", this.onKeyDown, { passive: false });
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("pointerup", this.onPointerUp);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.state === "running") this.togglePause();
    });

    this.ui.setSound(this.muted);
    this.audio.setMuted(this.muted);
  }

  readBest() {
    try {
      return Number(localStorage.getItem(BEST_KEY)) || 0;
    } catch {
      return 0;
    }
  }

  saveBest(score) {
    try {
      localStorage.setItem(BEST_KEY, String(score));
    } catch {
      /* storage can be unavailable in private mode */
    }
  }

  freshPlayer() {
    return {
      x: 0,
      y: 0,
      z: 0,
      lane: 1,
      targetLane: 1,
      lateralVel: 0,
      verticalVel: 0,
      onGround: true,
      wasAirborne: false,
      jumps: 0,
      spacing: 0,
      sliding: false,
      slideTimer: 0,
      jumpBuffer: 0,
      coyoteTimer: 0,
      boostTimer: 0,
      shieldTimer: 0,
      invulnTimer: 0,
      deathTimer: 0,
      deathCause: "hit",
    };
  }

  async init() {
    this.ui.setLoading(0.05, "Compiling skyline shaders…");
    try {
      await document.fonts.ready;
    } catch {
      /* font loading is best-effort */
    }

    this.world = new RooftopWorld(this.scene);
    this.effects = new Effects(this.scene);

    this.ui.setLoading(0.18, "Loading Kaia…");
    try {
      await this.character.load(`${import.meta.env.BASE_URL}models/runner.glb`, (progress) => {
        this.ui.setLoading(0.18 + progress * 0.62, "Loading Kaia… " + Math.round(progress * 100) + "%");
      });
    } catch (error) {
      console.error("Character failed to load", error);
      this.ui.setLoading(1, "Character signal lost — check the console.");
      throw error;
    }

    this.character.onFootstep = (side, ratio) => {
      if (this.state !== "running") return;
      const pos = this._particlePos.set(this.player.x + side * 0.14, 0.03, 0.2);
      this.effects.burst(pos, 0xff8fbd, 3, 1.4, 0.32, -2, 0.4);
    };

    this.ui.setLoading(0.9, "Wiring the rooftop grid…");
    this.buildComposer();
    this.resize();

    this.character.setMode("idle");
    this.world.pickups.forEach((pickup) => {
      pickup.group.visible = false;
    });
    this.ui.showStart(this.bestScore);
    this.ui.setLoading(1, "Ready.");
    this.renderer.setAnimationLoop(this.loop);

    await new Promise((resolve) => window.setTimeout(resolve, 450));
    this.ui.hideLoading();
    this.state = "menu";
    this.clock.start();

    window.__NEON_VAULT__ = this;
  }

  buildComposer() {
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const size = new THREE.Vector2(window.innerWidth, window.innerHeight);
    this.bloom = new UnrealBloomPass(size, 0.72, 0.5, 1.14);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const mobile = width < 760;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.35 : 1.65));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setSize(width, height);
      this.bloom?.setSize(width, height);
    }
  }

  startRun() {
    if (this.state === "loading" || this.state === "countdown") return;
    this.audio.unlock().then(() => {
      if (this.state === "running" || this.state === "countdown") this.audio.startMusic();
    });

    this.world.resetTrack();
    this.player = this.freshPlayer();
    this.score = 0;
    this.shards = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.bestCombo = 1;
    this.distance = 0;
    this.speed = 0;
    this.trailTimer = 0;
    this.slideDustTimer = 0;
    this.deathCause = "hit";
    this.gameOverShown = false;
    this.menuTime = 0;
    this.countdownTimer = 0;
    this.cameraBlend = 0;
    this.shake = 0;

    this.character.root.rotation.set(0, 0, 0);
    this.character.visual.rotation.set(0, 0, 0);
    this.character.setMode("run");
    this.character.setVisible(true);
    this.ui.enterRun();
    this.ui.setCombo(1, true);
    this.ui.countdown("3");
    this.state = "countdown";

    if (this.audio.musicRunning) {
      this.audio.stopMusic(0.1);
    }
    this.audio.startMusic();
  }

  returnToMenu() {
    this.state = "menu";
    this.audio.stopMusic(0.2);
    this.world.resetTrack();
    this.player = this.freshPlayer();
    this.score = 0;
    this.shards = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.speed = 0;
    this.distance = 0;
    this.character.root.rotation.set(0, 0, 0);
    this.character.visual.rotation.set(0, 0, 0);
    this.character.visual.position.set(0, 0, 0);
    this.character.visual.scale.set(1, 1, 1);
    this.character.setMode("idle");
    this.menuTime = 0;
    this.camera.position.set(0.2, 1.93, -4.35);
    this.cameraLook.set(1.5, 1.03, 0);
    this.camera.fov = 45;
    this.camera.updateProjectionMatrix();
    this.world.pickups.forEach((pickup) => {
      pickup.group.visible = false;
    });
    this.ui.hideCountdown();
    this.ui.hidePause();
    this.ui.hideGameOver();
    this.ui.showStart(this.bestScore);
    this.speedFx.classList.remove("is-on");
  }

  togglePause() {
    if (this.state === "running") {
      this.state = "paused";
      this.audio.stopMusic(0.1);
      this.ui.showPause();
    } else if (this.state === "paused") {
      this.resume();
    }
  }

  resume() {
    if (this.state !== "paused") return;
    this.state = "running";
    this.ui.hidePause();
    this.audio.unlock().then(() => this.audio.startMusic());
  }

  toggleSound() {
    this.audio.unlock();
    this.muted = !this.muted;
    this.audio.setMuted(this.muted);
    this.ui.setSound(this.muted);
    if (!this.muted && (this.state === "running" || this.state === "countdown") && !this.audio.musicRunning) {
      this.audio.startMusic();
    }
  }

  action(act) {
    if (this.state === "menu" && act === "jump") {
      this.startRun();
      return;
    }
    if (this.state !== "running") return;
    if (act === "left") this.shiftLane(-1);
    else if (act === "right") this.shiftLane(1);
    else if (act === "jump") this.jump();
    else if (act === "slide") this.slide();
    else if (act === "pause") this.togglePause();
  }

  shiftLane(direction) {
    const next = clamp(this.player.targetLane + direction, 0, 2);
    if (next === this.player.targetLane) {
      this.shake = Math.max(this.shake, 0.015);
      return;
    }
    this.player.targetLane = next;
    this.player.lane = next;
    this.character.shift(direction, 1);
    this.shake = Math.min(0.08, this.shake + 0.012);
    this.audio.sfxNoise(0.08, 0.012, "bandpass", 1500);
  }

  jump() {
    if (this.state !== "running") return;
    const p = this.player;
    p.sliding = false;
    p.slideTimer = 0;
    if (p.onGround || p.coyoteTimer > 0) {
      p.vy = 13.1;
      p.onGround = false;
      p.coyoteTimer = 0;
      p.jumps = 1;
      p.wasAirborne = true;
      this.audio.jump(false);
      this.character.jump(1);
      this.effects.burst(this._particlePos.set(p.x, 0.05, 0), 0xffb0cf, 9, 1.9, 0.36, -4, 0.7);
    } else if (p.jumps < 2) {
      p.vy = 11.2;
      p.jumps = 2;
      this.audio.jump(true);
      this.character.jump(1.25);
      this.shake = Math.min(0.1, this.shake + 0.025);
      this.effects.burst(this._particlePos.set(p.x, p.y + 0.5, 0), 0x7feeff, 13, 2.7, 0.4, -3, 0.8);
    } else {
      p.jumpBuffer = 0.14;
    }
  }

  slide() {
    if (this.state !== "running") return;
    const p = this.player;
    if (p.onGround) {
      if (!p.sliding) this.audio.slide();
      p.sliding = true;
      p.slideTimer = 0.68;
      this.shake = Math.min(0.12, this.shake + 0.015);
    } else {
      p.vy = Math.min(p.vy, -16);
      p.wasAirborne = true;
    }
  }

  loop() {
    const dt = Math.min(this.clock.getDelta(), 0.045);
    if (this.state === "loading") return;
    this.time += dt;
    this.update(dt);
    this.render();
    this.ui.updateHUD(this);
  }

  update(dt) {
    if (this.state === "menu") {
      this.menuTime += dt;
      this.character.update(dt, {
        x: 0,
        y: 0,
        z: 0,
        speed: 0,
        maxSpeed: MAX_SPEED,
        onGround: true,
        mode: "menu",
        shield: false,
        boosting: false,
      });
      this.world.updateAtmosphere(dt, 0.8);
      this.effects.update(dt);
      this.updateCamera(dt);
      return;
    }

    if (this.state === "countdown") {
      this.updateCountdown(dt);
      this.updateCamera(dt);
      this.effects.update(dt);
      return;
    }

    if (this.state === "running") {
      this.updateRunning(dt);
      this.updateCamera(dt);
      this.effects.update(dt);
      return;
    }

    if (this.state === "dying") {
      this.updateDying(dt);
      this.updateCamera(dt);
      this.effects.update(dt);
      return;
    }

    if (this.state === "paused") {
      return;
    }

    if (this.state === "gameover") {
      this.effects.update(dt);
      this.cameraLook.lerp(this._lookTarget.set(this.player.x, Math.max(0.4, this.player.y + 0.8), -2.8), 1 - Math.exp(-2 * dt));
      this.camera.lookAt(this.cameraLook);
    }
  }

  updateCountdown(dt) {
    const p = this.player;
    const previous = this.countdownTimer;
    this.countdownTimer += dt;
    this.cameraBlend = clamp(this.countdownTimer / 2.5, 0, 1);

    if (previous < 0.82 && this.countdownTimer >= 0.82) this.ui.countdown("2");
    if (previous < 1.64 && this.countdownTimer >= 1.64) this.ui.countdown("1");
    if (this.countdownTimer >= 2.46) {
      this.state = "running";
      this.ui.countdown("GO");
      window.setTimeout(() => this.ui.hideCountdown(), 500);
      this.ui.toast("FIND YOUR LINE", "", 1200);
      this.speed = BASE_SPEED * 0.7;
      this.cameraBlend = 0;
      this.character.setMode("run");
    }

    this.character.update(dt, {
      x: p.x,
      y: p.y,
      z: 0,
      speed: BASE_SPEED * 0.7,
      maxSpeed: MAX_SPEED,
      lateralVel: 0,
      verticalVel: 0,
      onGround: true,
      mode: "run",
      shield: false,
      boosting: false,
    });
  }

  updateRunning(dt) {
    const p = this.player;
    this.audio.setIntensity(clamp(this.speed / MAX_SPEED, 0, 1));

    const difficulty = this.world.getDifficulty();
    const targetSpeed = Math.min(MAX_SPEED, BASE_SPEED + difficulty * 7 + (p.boostTimer > 0 ? 6.2 : 0));
    this.speed = damp(this.speed, targetSpeed, p.boostTimer > 0 ? 4.5 : 2.4, dt);
    this.distance = this.world.distance;

    const targetX = LANES[p.targetLane];
    const prevX = p.x;
    p.x = damp(p.x, targetX, 13.5, dt);
    p.lateralVel = (p.x - prevX) / Math.max(0.001, dt);

    const hasRoof = this.world.hasRoofAt(0);
    if (p.onGround) {
      if (hasRoof) {
        p.y = 0;
        p.vy = 0;
        p.coyoteTimer = 0.09;
        p.jumps = 0;
      } else {
        p.onGround = false;
        p.wasAirborne = true;
        p.vy = 0;
      }
    }

    if (!p.onGround) {
      p.vy -= GRAVITY * dt;
      p.y += p.vy * dt;
      p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
      if (hasRoof && p.y <= 0) {
        const impact = clamp(Math.abs(p.vy) / 17, 0.15, 1.25);
        p.y = 0;
        p.vy = 0;
        p.onGround = true;
        p.wasAirborne = false;
        p.jumps = 0;
        this.character.land(impact);
        this.audio.land();
        this.shake = Math.min(0.22, this.shake + impact * 0.08);
        this.effects.burst(this._particlePos.set(p.x, 0.04, 0), 0xffb067, 10 + Math.round(impact * 7), 2.1, 0.38, -3, 0.8);
        if (p.jumpBuffer > 0) {
          p.jumpBuffer = 0;
          this.jump();
        }
      }
    }

    p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);

    if (p.sliding) {
      p.slideTimer -= dt;
      if (p.slideTimer <= 0 || !p.onGround) {
        p.sliding = false;
        p.slideTimer = 0;
      } else {
        this.slideDustTimer -= dt;
        if (this.slideDustTimer <= 0) {
          this.slideDustTimer = 0.075;
          this.effects.burst(
            this._particlePos.set(p.x + (Math.random() - 0.5) * 0.5, 0.05, 0.4),
            0xff8fc6,
            2,
            1.1,
            0.3,
            -2,
            0.3
          );
        }
      }
    }

    p.boostTimer = Math.max(0, p.boostTimer - dt);
    p.shieldTimer = Math.max(0, p.shieldTimer - dt);

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) this.combo = 1;
    }

    this.score += this.speed * dt * (1.1 + this.combo * 0.035);

    this.world.move(dt, this.speed);

    const hit = this.world.checkObstacleCrossings(p);
    if (hit) this.handleHit(hit);

    if (this.state !== "running") return;

    const collected = this.world.collectPickups(p);
    for (const pickup of collected) {
      this.onPickup(pickup);
    }

    if (p.boostTimer > 0) {
      this.trailTimer -= dt;
      if (this.trailTimer <= 0) {
        this.trailTimer = 0.055;
        this.effects.burst(
          this._particlePos.set(p.x + (Math.random() - 0.5) * 0.35, p.y + Math.random() * 0.8, 0.5),
          0xff4b9a,
          2,
          1.2,
          0.45,
          -0.5,
          0.35
        );
      }
    }

    if (p.y < -2.7) {
      this.die("fall");
      return;
    }

    this.character.update(dt, {
      x: p.x,
      y: p.y,
      z: 0,
      speed: this.speed,
      maxSpeed: MAX_SPEED,
      lateralVel: p.lateralVel,
      verticalVel: p.vy,
      onGround: p.onGround,
      sliding: p.sliding,
      jumping: !p.onGround,
      boosting: p.boostTimer > 0,
      shield: p.shieldTimer > 0,
      mode: "run",
    });

    const ratio = clamp(this.speed / MAX_SPEED, 0, 1);
    this.bloom.strength = damp(this.bloom.strength, 0.62 + ratio * 0.18 + (p.boostTimer > 0 ? 0.12 : 0), 3, dt);
    this.shake = damp(this.shake, 0, 5.5, dt);
    this.shakeV = damp(this.shakeV, 0, 5.5, dt);
    this.audio.setIntensity(ratio);
  }

  onPickup(pickup) {
    const p = this.player;
    if (pickup.kind === "shard") {
      this.shards++;
      this.combo = Math.min(8, this.combo + 1);
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.comboTimer = 2.7;
      this.score += 24 * this.combo;
      this.audio.collect(this.shards - 1);
      this.effects.burst(pickup.position, 0x69f2ff, 7, 2.2, 0.42, -2, 0.55);
      return;
    }

    if (pickup.kind === "surge") {
      p.boostTimer = Math.max(p.boostTimer, 5.4);
      this.score += 90;
      this.audio.power();
      this.ui.toast("SURGE ONLINE", "pink", 1500);
      this.effects.burst(pickup.position, 0xff3e8e, 22, 4.2, 0.7, -2, 1.2);
      this.shake = Math.max(this.shake, 0.08);
      this.ui.flash();
      return;
    }

    if (pickup.kind === "shield") {
      p.shieldTimer = Math.max(p.shieldTimer, 12);
      this.score += 90;
      this.audio.power();
      this.ui.toast("DEFLECTOR ACTIVE", "", 1500);
      this.effects.burst(pickup.position, 0x70ffe4, 22, 4, 0.65, -2, 1.2);
      this.shake = Math.max(this.shake, 0.05);
    }
  }

  handleHit(obstacle) {
    const p = this.player;
    if (p.invulnTimer > 0) return;
    this.shake = 0.28;
    this.ui.flash();
    if (p.shieldTimer > 0) {
      p.shieldTimer = 0;
      p.invulnTimer = 1.4;
      p.sliding = false;
      p.slideTimer = 0;
      this.combo = 1;
      this.comboTimer = 0;
      this.speed = Math.max(9, this.speed * 0.72);
      this.audio.shieldBreak();
      this.ui.toast("DEFLECTOR BROKEN", "pink", 1500);
      this.effects.burst(this._particlePos.set(p.x, 1, 0.1), 0x6feeff, 24, 4.5, 0.6, -2, 1.3);
      const push = p.x < 0 ? 1 : -1;
      p.x += push * 0.25;
      return;
    }

    this.die("hit", obstacle);
  }

  die(cause, obstacle = null) {
    if (this.state !== "running") return;
    this.state = "dying";
    this.deathCause = cause;
    this.player.deathTimer = 0;
    this.player.deathCause = cause;
    this.player.deathDir = this.player.x < 0 ? 1 : -1;
    this.player.wasAirborne = true;
    this.audio.hit();
    this.audio.death();
    this.audio.stopMusic(0.3);
    this.ui.flash();
    this.shake = 0.42;
    if (obstacle) {
      this.effects.burst(this._particlePos.set(this.player.x, 0.8, 0.2), 0xffb55e, 18, 3.8, 0.55, -2, 1.2);
    }
  }

  updateDying(dt) {
    const p = this.player;
    p.deathTimer += dt;
    this.speed = damp(this.speed, 0, 3.5, dt);
    this.shake = damp(this.shake, 0, 3, dt);

    if (this.deathCause === "fall") {
      p.vy -= GRAVITY * 0.85 * dt;
      p.y += p.vy * dt;
      p.x = damp(p.x, p.x, 2, dt);
    } else {
      p.x += p.deathDir * 1.8 * dt;
      p.y = Math.max(0, p.y);
      this.character.root.rotation.z += p.deathDir * dt * 1.8;
      this.character.root.rotation.x = damp(this.character.root.rotation.x, 0.8, 5, dt);
      this.world.move(dt, this.speed * 0.3);
    }

    this.character.update(dt, {
      x: p.x,
      y: p.y,
      z: 0,
      speed: this.speed * 0.4,
      maxSpeed: MAX_SPEED,
      lateralVel: 0,
      verticalVel: p.vy,
      onGround: this.deathCause !== "fall",
      sliding: false,
      jumping: true,
      boosting: false,
      shield: false,
      mode: "run",
    });

    if (p.deathTimer > 1.05 && !this.gameOverShown) {
      this.gameOverShown = true;
      this.state = "gameover";
      this.finishRun();
    }
  }

  finishRun() {
    const finalScore = Math.floor(this.score);
    const newBest = finalScore > this.bestScore;
    if (newBest) {
      this.bestScore = finalScore;
      this.saveBest(finalScore);
    }
    this.ui.showGameOver({
      score: finalScore,
      distance: Math.floor(this.world.distance),
      shards: this.shards,
      bestCombo: this.bestCombo,
      newBest,
      cause: this.deathCause,
    });
    this.audio.stopMusic(0.3);
    this.speedFx.classList.remove("is-on");
  }

  updateCamera(dt) {
    if (this.state === "menu") {
      // Narrow screens use a centered, pulled-back portrait so the heroine stays
      // in frame above the stacked title treatment instead of falling off-screen.
      const portrait = this.camera.aspect < 1.25;
      const sway = Math.sin(this.menuTime * 0.22) * (portrait ? 0.07 : 0.2);
      if (portrait) {
        this._cameraTarget.set(0.2 + sway, 1.8 + Math.sin(this.menuTime * 0.7) * 0.012, -8.0);
        this._lookTarget.set(0.38, 0.0, 0);
      } else {
        this._cameraTarget.set(0.2 + sway, 1.93 + Math.sin(this.menuTime * 0.7) * 0.018, -4.35);
        this._lookTarget.set(1.5, 1.03, 0);
      }
      this.camera.position.lerp(this._cameraTarget, 1 - Math.exp(-3.2 * dt));
      this.cameraLook.lerp(this._lookTarget, 1 - Math.exp(-4.2 * dt));
      this.camera.fov = damp(this.camera.fov, 45, 4, dt);
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.cameraLook);
      return;
    }

    if (this.state === "countdown") {
      // A short, readable dolly-in from behind. It frames the line ahead and
      // settles into the chase camera before control is handed to the player.
      const eased = easeOutCubic(clamp(this.cameraBlend, 0, 1));
      const sway = Math.sin(this.time * 1.4) * 0.035 * (1 - eased);
      this._cameraTarget.set(this.player.x * 0.12 + sway, 2.85 - eased * 0.35, 5.7 - eased * 1.35);
      this._lookTarget.set(this.player.x * 0.16, 1.1, -5.2);
      this.camera.position.copy(this._cameraTarget);
      this.cameraLook.lerp(this._lookTarget, 1 - Math.exp(-12 * dt));
      this.camera.fov = damp(this.camera.fov, 50 + eased * 4, 7, dt);
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.cameraLook);
      return;
    }

    const p = this.player;
    const speedRatio = clamp(this.speed / MAX_SPEED, 0, 1);
    const shakeX = (Math.random() - 0.5) * this.shake;
    const shakeY = (Math.random() - 0.5) * this.shake;
    const boosting = p.boostTimer > 0;

    if (this.state === "dying" || this.state === "gameover") {
      this._cameraTarget.set(
        damp(this.camera.position.x, 0.9, 1.5, dt),
        3.55 + Math.sin(this.time * 0.7) * 0.03,
        6.65
      );
      this._lookTarget.set(
        p.x * 0.15,
        this.deathCause === "fall" ? Math.max(-1.5, p.y + 1.7) : 0.9,
        -2.4
      );
      this.camera.position.lerp(this._cameraTarget, 1 - Math.exp(-2.4 * dt));
      this.cameraLook.lerp(this._lookTarget, 1 - Math.exp(-3 * dt));
      this.camera.fov = damp(this.camera.fov, 54, 2.5, dt);
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.cameraLook);
      return;
    }

    const bob = Math.sin(this.time * 7.5) * 0.018 * speedRatio;
    this._cameraTarget.set(
      p.x * 0.17 + shakeX,
      2.5 + p.y * 0.34 + bob + shakeY,
      4.35 + speedRatio * 0.22 + (boosting ? 0.16 : 0)
    );
    this._lookTarget.set(
      p.x * 0.24 + shakeX * 0.4,
      1.03 + p.y * 0.67,
      -4.75
    );

    const follow = this.state === "running" ? 7.8 : 3.1;
    this.camera.position.lerp(this._cameraTarget, 1 - Math.exp(-follow * dt));
    this.cameraLook.lerp(this._lookTarget, 1 - Math.exp(-9 * dt));
    const targetFov = 54 + speedRatio * 6 + (boosting ? 5 : 0);
    this.camera.fov = damp(this.camera.fov, targetFov, 4, dt);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.cameraLook);
  }

  render() {
    if (!this.composer) return;
    this.composer.render();
  }

  onKeyDown(event) {
    const code = event.code;
    const handled = [
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ArrowDown",
      "Space",
      "KeyA",
      "KeyD",
      "KeyW",
      "KeyS",
    ].includes(code);
    if (handled) event.preventDefault();

    if (code === "Escape" || code === "KeyP") {
      if (this.state === "running" || this.state === "paused") this.togglePause();
      return;
    }

    if (this.state === "menu" && (code === "Enter" || code === "Space")) {
      this.startRun();
      return;
    }

    if (this.state === "gameover" && code === "Enter") {
      this.startRun();
      return;
    }

    if (this.state === "paused" && (code === "Space" || code === "Enter")) {
      this.resume();
      return;
    }

    if (event.repeat || this.state !== "running") return;
    if (code === "ArrowLeft" || code === "KeyA") this.action("left");
    else if (code === "ArrowRight" || code === "KeyD") this.action("right");
    else if (code === "ArrowUp" || code === "KeyW" || code === "Space") this.action("jump");
    else if (code === "ArrowDown" || code === "KeyS") this.action("slide");
  }

  onPointerDown(event) {
    if (event.pointerType === "mouse") return;
    this._pointerStart = {
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
      id: event.pointerId,
    };
  }

  onPointerUp(event) {
    if (!this._pointerStart || this._pointerStart.id !== event.pointerId) return;
    const start = this._pointerStart;
    this._pointerStart = null;
    if (this.state !== "running") return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const elapsed = performance.now() - start.time;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (Math.max(absX, absY) < 26 && elapsed < 320) {
      this.action("jump");
    } else if (absX > absY) {
      this.action(dx > 0 ? "right" : "left");
    } else if (dy < 0) {
      this.action("jump");
    } else {
      this.action("slide");
    }
  }
}
