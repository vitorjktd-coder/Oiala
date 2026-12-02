import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const V_UP = new THREE.Vector3(0, 1, 0);
const V_RIGHT = new THREE.Vector3(1, 0, 0);
const V_FWD = new THREE.Vector3(0, 0, 1);
const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export class ChunLiRig {
  constructor(gltf) {
    this.root = gltf.scene;
    this.bones = {};
    this.rest = new Map();
    this.clothBones = [];
    this.hips = null;
    this.group = new THREE.Group();
    this.group.add(this.root);
    this.root.traverse((o) => {
      if (o.isBone) {
        this.bones[o.name] = o;
        this.rest.set(o.name, o.quaternion.clone());
      }
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          m.envMapIntensity = 0.8;
          if (m.map) m.map.anisotropy = 8;
        }
      }
    });
    this.root.scale.setScalar(1.0);
    this.root.position.y = 0;
    this.clothBones = Object.keys(this.bones).filter((n) => /(Xtra|Skt|Acc|hair)/i.test(n));
    this.hips = this.bones['Bip001_Pelvis_02'];

    // The mesh ships with two dedicated bust joints. These spring states drive
    // those joints; the HUD reads the exact same values.
    this.spring = {
      L: { p: 0, v: 0, off: 0 },
      R: { p: 0, v: 0, off: 0 },
      H: { p: 0, v: 0, off: 0 },
    };
    this.stepPhase = 0;
    this.lastStepSign = 0;
    this.stunPulse = 0;
    this.time = 0;
    this.attack = null;
    this.spin = 0;
    this.vx = 0;
    this.yaw = 0;
    this.speed = 0;
    this.hitFlash = 0;
    this.healthGlow = 0;
    this.rootY = 0;
  }

  trigger(type) {
    const s = this.spring;
    if (type === 'kick') {
      s.L.v += 2.3;
      s.R.v += 2.85;
      s.H.v += 1.4;
    } else if (type === 'spin') {
      s.L.v += 3.4;
      s.R.v -= 2.6;
      s.H.v += 2.0;
    } else if (type === 'chi') {
      s.L.v += 1.2;
      s.R.v += 1.2;
      s.H.v += 3.2;
      this.healthGlow = 1;
    } else if (type === 'damage') {
      s.L.v -= 3.7;
      s.R.v -= 3.2;
      s.H.v += 2.2;
      this.stunPulse = 1;
    } else if (type === 'step') {
      const sign = Math.sin(this.stepPhase) > 0 ? 1 : -1;
      s.L.v += sign > 0 ? 0.7 : 0.32;
      s.R.v += sign > 0 ? 0.32 : 0.7;
      s.H.v += 0.32;
    }
  }

  updateSprings(dt) {
    const loops = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / loops;
    const k = 162;
    const c = 6.9;
    for (let n = 0; n < loops; n++) {
      for (const key of ['L', 'R', 'H']) {
        const s = this.spring[key];
        const target = key === 'H' ? Math.sin(this.time * 1.7 + (key === 'L' ? 0 : 1)) * 0.0008 : 0;
        const acc = -k * (s.p - target) - c * s.v;
        s.v += acc * h;
        s.p += s.v * h;
        s.p = THREE.MathUtils.clamp(s.p, -0.33, 0.33);
        s.off = damp(s.off, 0, 12, h);
      }
    }
    this.resonanceRaw = (Math.abs(this.spring.L.p) + Math.abs(this.spring.R.p)) * 2.36;
    this.resonance = THREE.MathUtils.clamp(this.resonanceRaw, 0, 1);
    this.resonanceVelocity = this.spring.L.v + this.spring.R.v;
  }

  setAttack(a) {
    this.attack = a;
  }

  poseBone(name, axis, angle) {
    const b = this.bones[name];
    if (!b || Math.abs(angle) < 1e-5) return;
    const pq = b.parent.getWorldQuaternion(_pq);
    const localAxisQ = pq.clone().invert().multiply(_q.setFromAxisAngle(axis, angle)).multiply(pq);
    b.quaternion.premultiply(localAxisQ);
  }

  resetPose() {
    for (const [name, q] of this.rest) {
      const b = this.bones[name];
      if (b) b.quaternion.copy(q);
    }
    this.root.updateMatrixWorld(true);
  }

  aimBoneAt(bone, childName, targetWorld) {
    const child = this.bones[childName];
    if (!child) return;
    const origin = bone.getWorldPosition(new THREE.Vector3());
    const childPos = child.getWorldPosition(new THREE.Vector3());
    const current = childPos.sub(origin);
    const desired = targetWorld.clone().sub(origin);
    if (current.lengthSq() < 1e-8 || desired.lengthSq() < 1e-8) return;
    const q = new THREE.Quaternion().setFromUnitVectors(current.normalize(), desired.normalize());
    const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    const local = pq.clone().invert().multiply(q).multiply(pq);
    bone.quaternion.premultiply(local);
    bone.updateWorldMatrix(false, true);
  }

  poseArm(side, targetLocal, poleLocal) {
    const upperName = side === 'L' ? 'Bip001_L_UpperArm_030' : 'Bip001_R_UpperArm_053';
    const foreName = side === 'L' ? 'Bip001_L_Forearm_031' : 'Bip001_R_Forearm_054';
    const handName = side === 'L' ? 'Bip001_L_Hand_032' : 'Bip001_R_Hand_055';
    const upper = this.bones[upperName];
    const fore = this.bones[foreName];
    const hand = this.bones[handName];
    if (!upper || !fore || !hand) return;

    this.group.updateMatrixWorld(true);
    const S = upper.getWorldPosition(new THREE.Vector3());
    const restFore = fore.getWorldPosition(new THREE.Vector3());
    const restHand = hand.getWorldPosition(new THREE.Vector3());
    const L1 = S.distanceTo(restFore);
    const L2 = restFore.distanceTo(restHand);
    const target = this.group.localToWorld(new THREE.Vector3(targetLocal[0], targetLocal[1], targetLocal[2]));
    let delta = target.clone().sub(S);
    const maxLen = L1 + L2 - 0.002;
    const dist = THREE.MathUtils.clamp(delta.length(), 0.08, maxLen);
    const dir = delta.normalize();
    const T = S.clone().addScaledVector(dir, dist);

    const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const pole = new THREE.Vector3(poleLocal[0], poleLocal[1], poleLocal[2]).applyQuaternion(this.group.quaternion);
    const perp = pole.clone().addScaledVector(dir, -pole.dot(dir));
    if (perp.lengthSq() < 1e-5) perp.set(0, -1, 0);
    perp.normalize();
    const elbow = S.clone().addScaledVector(dir, a).addScaledVector(perp, h);

    this.aimBoneAt(upper, foreName, elbow);
    this.aimBoneAt(fore, handName, T);
  }

  update(dt, t, state = {}) {
    const {
      move = 0, yaw = 0, attacking = null, hit = 0, stunned = 0,
      title = false, wave = 1, victory = 0,
    } = state;
    this.time = t;
    this.speed = damp(this.speed, Math.abs(move), 9, dt);
    this.vx = damp(this.vx, move, 12, dt);
    this.yaw = damp(this.yaw, yaw, 11, dt);
    this.hitFlash = damp(this.hitFlash, hit, 12, dt);
    this.stunPulse = damp(this.stunPulse, 0, 4.5, dt);
    this.healthGlow = damp(this.healthGlow, 0, 1.8, dt);

    // Footfall pumps the spring rig.
    this.stepPhase += dt * (2.0 + this.speed * 4.7);
    const sign = Math.sin(this.stepPhase) > 0 ? 1 : -1;
    if (this.speed > 0.15 && sign !== this.lastStepSign) {
      this.trigger('step');
      this.lastStepSign = sign;
    }

    this.updateSprings(dt);

    this.resetPose();

    // The character faces the camera in the title vignette, otherwise it turns
    // toward the nearest threat.
    this.group.rotation.y = this.yaw;
    const yawQ = new THREE.Quaternion().setFromAxisAngle(V_UP, this.yaw);
    const fwd = V_FWD.clone().applyQuaternion(yawQ);
    const right = V_RIGHT.clone().applyQuaternion(yawQ);
    const up = V_UP;

    const breathe = Math.sin(t * 1.85);
    const sway = Math.sin(t * 1.15);
    const battle = title ? 0.28 : 1;

    // Hips and spine: a small, constant fighting-game idle.
    this.poseBone('Bip001_Pelvis_02', up, sway * 0.035 + Math.sin(this.stepPhase) * this.speed * 0.04);
    this.poseBone('Bip001_Spine_03', fwd, -0.045 - this.speed * 0.03 + breathe * 0.008);
    this.poseBone('Bip001_Spine1_016', up, -sway * 0.025);
    this.poseBone('Bip001_Spine1_016', right, sway * 0.027 + this.vx * 0.02);
    this.poseBone('Bip001_Neck_017', fwd, 0.02 + breathe * 0.006);
    this.poseBone('Bip001_Head_018', up, sway * 0.05);
    this.poseBone('Bip001_Head_018', right, -this.vx * 0.01);

    // Stance + step cycle.
    const step = Math.sin(this.stepPhase);
    const legDrive = this.speed;
    this.poseBone('Bip001_L_Thigh_04', fwd, 0.16 + step * 0.18 * legDrive);
    this.poseBone('Bip001_L_Calf_05', fwd, 0.18 + Math.max(0, -step) * 0.3 * legDrive);
    this.poseBone('Bip001_L_Foot_06', fwd, -0.09 - step * 0.08 * legDrive);
    this.poseBone('Bip001_R_Thigh_010', fwd, -0.08 - step * 0.18 * legDrive);
    this.poseBone('Bip001_R_Calf_011', fwd, 0.23 + Math.max(0, step) * 0.3 * legDrive);
    this.poseBone('Bip001_R_Foot_012', fwd, -0.1 + step * 0.08 * legDrive);

    // Guard: elbows low, forearms folded up toward the chin.
    this.poseBone('Bip001_L_UpperArm_030', up, -0.44 - sway * 0.025);
    this.poseBone('Bip001_L_UpperArm_030', right, -0.67);
    this.poseBone('Bip001_L_UpperArm_030', fwd, 0.06 + breathe * 0.01);
    this.poseBone('Bip001_L_Forearm_031', fwd, 2.52 + sway * 0.035);
    this.poseBone('Bip001_L_Forearm_031', up, -0.25);
    this.poseBone('Bip001_L_Hand_032', fwd, 0.22);
    this.poseBone('Bip001_L_Hand_032', up, -0.18);

    this.poseBone('Bip001_R_UpperArm_053', up, 0.42 + sway * 0.025);
    this.poseBone('Bip001_R_UpperArm_053', right, 0.65);
    this.poseBone('Bip001_R_UpperArm_053', fwd, 0.05 - breathe * 0.01);
    this.poseBone('Bip001_R_Forearm_054', fwd, -2.5 - sway * 0.035);
    this.poseBone('Bip001_R_Forearm_054', up, 0.24);
    this.poseBone('Bip001_R_Hand_055', fwd, -0.22);
    this.poseBone('Bip001_R_Hand_055', up, 0.18);

    if (battle < 0.5) {
      // Title vignette: one hand raised, one hand resting near the sash.
      this.poseBone('Bip001_R_UpperArm_053', up, -0.36);
      this.poseBone('Bip001_R_UpperArm_053', right, 1.02);
      this.poseBone('Bip001_R_UpperArm_053', fwd, -0.16);
      this.poseBone('Bip001_R_Forearm_054', fwd, -1.42);
      this.poseBone('Bip001_R_Forearm_054', up, 0.32);
      this.poseBone('Bip001_R_Hand_055', fwd, 0.22);
      this.poseBone('Bip001_L_Forearm_031', fwd, 2.28);
      this.poseBone('Bip001_L_Forearm_031', up, -0.2);
      this.poseBone('Bip001_L_UpperArm_030', right, -0.5);
      this.poseBone('Bip001_L_UpperArm_030', up, -0.33);
    }

    // Attack poses. The strike timing is mirrored by the game's hitbox.
    let spinOffset = 0;
    if (attacking) {
      const u = THREE.MathUtils.clamp(attacking.t / attacking.duration, 0, 1);
      if (attacking.type === 'kick') {
        const wind = Math.sin(Math.min(1, u / 0.3) * Math.PI * 0.5);
        const fire = u < 0.3 ? 0 : Math.sin(Math.min(1, (u - 0.3) / 0.42) * Math.PI);
        const recoil = Math.max(0, 1 - u / 0.25);
        if (u < 0.3) {
          this.poseBone('Bip001_R_Thigh_010', fwd, -0.45 * wind);
          this.poseBone('Bip001_R_Calf_011', fwd, 1.0 * wind);
          this.poseBone('Bip001_Spine_03', right, 0.1 * wind);
        } else {
          this.poseBone('Bip001_R_Thigh_010', fwd, 1.55 * fire - 0.3 * recoil);
          this.poseBone('Bip001_R_Calf_011', fwd, 0.15 + 0.22 * fire);
          this.poseBone('Bip001_R_Foot_012', fwd, -0.42 * fire);
          this.poseBone('Bip001_Spine_03', right, -0.26 * fire);
          this.poseBone('Bip001_Spine_03', fwd, 0.12 * fire);
          this.poseBone('Bip001_L_Thigh_04', fwd, 0.28 * fire);
          this.poseBone('Bip001_L_UpperArm_030', fwd, -0.5 * fire);
          this.poseBone('Bip001_L_UpperArm_030', up, -0.36 * fire);
          this.poseBone('Bip001_R_UpperArm_053', fwd, 0.42 * fire);
          this.poseBone('Bip001_R_UpperArm_053', up, 0.32 * fire);
        }
      } else if (attacking.type === 'spin') {
        const w = Math.sin(Math.min(1, u / 0.82) * Math.PI * 0.5);
        spinOffset = Math.sin(Math.min(1, u / 0.8) * Math.PI) * Math.PI * 2.0;
        this.poseBone('Bip001_R_Thigh_010', fwd, 1.35 * w);
        this.poseBone('Bip001_R_Thigh_010', right, -0.55 * w);
        this.poseBone('Bip001_R_Calf_011', fwd, 0.1 + 0.3 * w);
        this.poseBone('Bip001_L_Thigh_04', fwd, -0.3 * w);
        this.poseBone('Bip001_Spine_03', right, -0.18 * w);
        this.poseBone('Bip001_L_UpperArm_030', up, -0.9 * w);
        this.poseBone('Bip001_L_UpperArm_030', fwd, 0.55 * w);
        this.poseBone('Bip001_R_UpperArm_053', up, 0.9 * w);
        this.poseBone('Bip001_R_UpperArm_053', fwd, -0.45 * w);
      } else if (attacking.type === 'chi') {
        const w = Math.sin(Math.min(1, u / 0.7) * Math.PI);
        this.poseBone('Bip001_L_UpperArm_030', up, -0.95 * w);
        this.poseBone('Bip001_L_UpperArm_030', fwd, 0.45 * w);
        this.poseBone('Bip001_R_UpperArm_053', up, 0.95 * w);
        this.poseBone('Bip001_R_UpperArm_053', fwd, 0.45 * w);
        this.poseBone('Bip001_L_Forearm_031', fwd, 0.7 * w);
        this.poseBone('Bip001_R_Forearm_054', fwd, 0.7 * w);
        this.poseBone('Bip001_Spine_03', fwd, -0.16 * w);
        this.poseBone('Bip001_Head_018', fwd, -0.1 * w);
      }
    }
    // Hand targets: two-bone IK keeps the guard readable and anatomical.
    if (!attacking) {
      if (title) {
        this.poseArm('L', [0.34, 1.06, 0.25], [1, -0.2, -0.25]);
        this.poseArm('R', [-0.36, 1.47, 0.2], [-1, -0.12, -0.2]);
      } else {
        const bobGuard = Math.sin(t * 1.9) * 0.012;
        this.poseArm('L', [0.2, 1.48 + bobGuard, 0.33], [1, -0.28, -0.2]);
        this.poseArm('R', [-0.24, 1.42 - bobGuard, 0.33], [-1, -0.28, -0.2]);
      }
    }

    this.spin = damp(this.spin, spinOffset, 22, dt);
    this.group.rotation.y = this.yaw + this.spin;

    // Stun / hurt: curl inward.
    if (this.stunPulse > 0.01) {
      const s = this.stunPulse;
      this.poseBone('Bip001_Spine_03', fwd, 0.18 * s);
      this.poseBone('Bip001_Neck_017', fwd, 0.2 * s);
      this.poseBone('Bip001_L_UpperArm_030', fwd, 0.2 * s);
      this.poseBone('Bip001_R_UpperArm_053', fwd, 0.2 * s);
    }

    // Spring-driven bust joints. These are the actual deforming bones.
    const sl = this.spring.L;
    const sr = this.spring.R;
    const sh = this.spring.H;
    this.poseBone('Bone_Bu_L_078', fwd, sl.p * 0.9 + sh.p * 0.3);
    this.poseBone('Bone_Bu_L_078', right, sl.p * 0.14);
    this.poseBone('Bone_Bu_R_080', fwd, sr.p * 0.9 + sh.p * 0.3);
    this.poseBone('Bone_Bu_R_080', right, -sr.p * 0.14);

    // Skirt, ribbons and hair secondary motion.
    const wind = Math.sin(t * 1.3) * 0.02 + this.speed * 0.05;
    for (let i = 0; i < this.clothBones.length; i++) {
      const name = this.clothBones[i];
      const isHair = /hair/i.test(name);
      const isSkirt = /Skt/i.test(name);
      const amount = isHair ? 0.018 : isSkirt ? 0.024 : 0.012;
      const phase = t * (1.2 + (i % 5) * 0.13) + i * 0.71;
      this.poseBone(name, fwd, Math.sin(phase) * amount + this.speed * 0.018 + sh.p * 0.04);
      this.poseBone(name, right, Math.cos(phase * 0.8) * amount * 0.6 - this.vx * 0.012);
    }

    // Ground bob, breathing and recoil.
    const bob = Math.sin(this.stepPhase * 2) * 0.013 * this.speed + Math.sin(t * 1.7) * 0.004;
    this.rootY = damp(this.rootY, bob, 15, dt);
    this.root.position.y = this.rootY;
    this.root.position.x = 0;

    // Slight forward lean when running.
    const lean = this.speed * 0.075;
    this.poseBone('Bip001_Pelvis_02', fwd, lean);

    this.root.updateMatrixWorld(true);
  }

  getWorldBustPosition(side) {
    const b = this.bones[side === 'L' ? 'Bone_Bu_L_078' : 'Bone_Bu_R_080'];
    if (!b) return new THREE.Vector3();
    return b.getWorldPosition(new THREE.Vector3());
  }
}

export async function loadChunLi(renderer, onProgress) {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync('/models/chunli.glb', (ev) => {
    if (ev.lengthComputable && ev.total) onProgress?.(ev.loaded / ev.total);
  });
  return new ChunLiRig(gltf);
}
