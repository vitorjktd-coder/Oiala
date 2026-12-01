import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clamp, damp } from "./utils.js";
import { createShadowTexture } from "./textures.js";

const UP = new THREE.Vector3(0, 1, 0);

export class Character {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.visual = new THREE.Group();
    this.root.add(this.visual);
    this.scene.add(this.root);

    this.model = null;
    this.mixer = null;
    this.actions = {};
    this.activeAction = null;
    this.runAction = null;
    this.idleAction = null;
    this.loaded = false;

    this.bones = {};
    this.jiggle = {
      chestPitch: 0,
      chestRoll: 0,
      chestPitchV: 0,
      chestRollV: 0,
      hipRoll: 0,
      hipYaw: 0,
      hipRollV: 0,
      hipYawV: 0,
      headPitch: 0,
      headPitchV: 0,
    };
    this.impulses = { lateral: 0, vertical: 0 };
    this.lastLateralVel = 0;
    this.lastVerticalVel = 0;
    this.footstepTimer = 0;
    this.footstepSide = 1;
    this.landScale = 0;
    this.landScaleV = 0;
    this.shieldPulse = 0;
    this.menuTime = 0;

    this.shadow = this.createShadow();
    this.shield = this.createShield();
    this.root.add(this.shield);

    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._v = new THREE.Vector3();
  }

  createShadow() {
    const texture = createShadowTexture();
    texture.userData.owned = true;
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      color: 0x000000,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.3), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.012;
    mesh.renderOrder = 2;
    return mesh;
  }

  createShield() {
    const material = new THREE.MeshBasicMaterial({
      color: 0x35d9ff,
      transparent: true,
      opacity: 0.07,
      wireframe: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.98, 1), material);
    mesh.position.y = 0.95;
    mesh.visible = false;
    mesh.renderOrder = 8;
    return mesh;
  }

  async load(url, onProgress) {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url, (event) => {
      if (onProgress && event.total) onProgress(event.loaded / event.total);
    });
    this.setup(gltf);
    this.loaded = true;
    return gltf;
  }

  setup(gltf) {
    const model = gltf.scene;
    this.model = model;

    // Keep the authored rig intact, but normalize it to a 1.86m game-ready actor.
    model.rotation.y = Math.PI; // Sketchfab faces +Z; the runner travels toward -Z.
    this.visual.add(model);
    this.visual.updateMatrixWorld(true);

    let box = new THREE.Box3().setFromObject(model);
    const targetHeight = 1.82;
    const scale = targetHeight / Math.max(0.001, box.getSize(this._v).y);
    model.scale.multiplyScalar(scale);
    this.visual.updateMatrixWorld(true);

    box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box.min.y;

    this.visual.updateMatrixWorld(true);

    let primaryMesh = null;
    const materialsToReplace = [];
    model.traverse((node) => {
      if (node.isMesh) {
        primaryMesh = primaryMesh || node;
        node.frustumCulled = false;
        node.castShadow = false;
        node.receiveShadow = false;
        const oldMaterial = node.material;
        const map = oldMaterial?.map || null;
        if (map) {
          map.colorSpace = THREE.SRGBColorSpace;
          map.anisotropy = 8;
        }
        const material = new THREE.MeshStandardMaterial({
          name: "Kaia_Skin",
          map,
          color: 0xffffff,
          roughness: 0.72,
          metalness: 0.02,
          emissive: new THREE.Color(0xffffff),
          emissiveMap: map,
          emissiveIntensity: 0.24,
          side: THREE.DoubleSide,
          toneMapped: true,
        });
        node.material = material;
        materialsToReplace.push(oldMaterial);
      }
    });

    if (primaryMesh) {
      // A lightweight inverted hull gives the low-poly heroine a crisp silhouette.
      const outlineMaterial = new THREE.MeshBasicMaterial({
        color: 0x080511,
        side: THREE.BackSide,
        depthWrite: true,
      });
      const outline = new THREE.SkinnedMesh(primaryMesh.geometry, outlineMaterial);
      outline.bind(primaryMesh.skeleton, primaryMesh.bindMatrix);
      outline.bindMode = primaryMesh.bindMode;
      outline.frustumCulled = false;
      outline.renderOrder = -1;
      outline.scale.setScalar(1.018);
      outline.position.copy(primaryMesh.position);
      outline.quaternion.copy(primaryMesh.quaternion);
      outline.matrixAutoUpdate = true;
      if (primaryMesh.parent) primaryMesh.parent.add(outline);
    }

    materialsToReplace.forEach((material) => material?.dispose?.());

    this.root.traverse((node) => {
      if (node.isBone) {
        const name = node.name.toLowerCase();
        if (name.includes("cadera")) this.bones.hips = node;
        else if (name.includes("waist")) this.bones.waist = node;
        else if (name.includes("chest")) this.bones.chest = node;
        else if (name.includes("head")) this.bones.head = node;
      }
    });

    this.mixer = new THREE.AnimationMixer(model);
    gltf.animations.forEach((clip) => {
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      this.actions[clip.name] = action;
    });

    this.runAction = this.findAction(/runreal/i) || this.findAction(/run/i) || this.actions[Object.keys(this.actions)[0]];
    this.idleAction = this.findAction(/idleemotion2/i) || this.findAction(/idle/i) || this.runAction;

    if (this.idleAction) {
      this.idleAction.setLoop(THREE.LoopRepeat, Infinity);
      this.idleAction.play();
      this.activeAction = this.idleAction;
    }

    if (this.runAction) {
      this.runAction.setLoop(THREE.LoopRepeat, Infinity);
      this.runAction.enabled = true;
      this.runAction.setEffectiveWeight(0);
      this.runAction.play();
    }
  }

  findAction(regex) {
    const key = Object.keys(this.actions).find((name) => regex.test(name));
    return key ? this.actions[key] : null;
  }

  setMode(mode) {
    if (!this.mixer) return;
    if (mode === "run") {
      this.crossfadeTo(this.runAction, 0.35);
    } else if (mode === "idle") {
      this.crossfadeTo(this.idleAction, 0.5);
    }
  }

  crossfadeTo(action, duration) {
    if (!action || action === this.activeAction) return;
    const previous = this.activeAction;
    action.reset();
    action.enabled = true;
    action.setEffectiveTimeScale(1);
    action.setEffectiveWeight(1);
    action.play();
    if (previous) previous.crossFadeTo(action, duration, false);
    this.activeAction = action;
  }

  land(intensity = 1) {
    this.landScaleV -= 1.3 * intensity;
    this.impulses.vertical += 1.6 * intensity;
  }

  shift(dir, strength = 1) {
    this.impulses.lateral += dir * 1.1 * strength;
  }

  jump(strength = 1) {
    this.impulses.vertical += 0.9 * strength;
    this.landScaleV -= 0.35 * strength;
  }

  update(dt, state) {
    if (!this.loaded) return;
    const {
      x = 0,
      y = 0,
      z = 0,
      speed = 0,
      maxSpeed = 25,
      lateralVel = 0,
      verticalVel = 0,
      onGround = true,
      sliding = false,
      jumping = false,
      boosting = false,
      shield = false,
      mode = "run",
    } = state;

    this.root.position.set(x, y, z);
    this.root.visible = true;

    this.menuTime += dt;

    if (this.mixer) {
      let timeScale = 1;
      if (mode === "menu") timeScale = 0.8;
      else if (sliding) timeScale = 0.28;
      else if (!onGround) timeScale = 0.72;
      else timeScale = 0.82 + clamp(speed / maxSpeed, 0, 1) * 0.38;
      this.mixer.timeScale = timeScale;
      this.mixer.update(dt);
    }

    // Soft-body secondary motion. These spring offsets are layered on top of the
    // baked run clip, so the character stays athletic and fully clothed while the
    // chest and hips trail her movement with weight.
    const lateralAccel = (lateralVel - this.lastLateralVel) / Math.max(0.001, dt);
    const verticalAccel = (verticalVel - this.lastVerticalVel) / Math.max(0.001, dt);
    this.lastLateralVel = lateralVel;
    this.lastVerticalVel = verticalVel;

    const speedRatio = clamp(speed / maxSpeed, 0, 1.2);
    const stride = this.mixer ? this.mixer.time * Math.PI * 2 : 0;
    const bob = Math.sin(stride * 1.8);

    this.impulses.lateral *= Math.exp(-9 * dt);
    this.impulses.vertical *= Math.exp(-8 * dt);

    const chestForce =
      -lateralAccel * 0.00105 +
      this.impulses.lateral * 0.85 +
      Math.sin(stride * 1.8 + 0.35) * 0.95 * speedRatio;
    const hipForce =
      lateralAccel * 0.00055 -
      this.impulses.lateral * 0.45 +
      Math.sin(stride * 1.8 + 1.1) * 0.62 * speedRatio;

    this.jiggle.chestRollV += (-170 * this.jiggle.chestRoll - 14 * this.jiggle.chestRollV + chestForce) * dt;
    this.jiggle.chestRoll += this.jiggle.chestRollV * dt;
    this.jiggle.chestPitchV +=
      (-160 * this.jiggle.chestPitch - 13 * this.jiggle.chestPitchV + this.impulses.vertical * 0.3 + (verticalAccel < -20 ? 0.5 : 0)) * dt;
    this.jiggle.chestPitch += this.jiggle.chestPitchV * dt;

    this.jiggle.hipRollV += (-150 * this.jiggle.hipRoll - 12 * this.jiggle.hipRollV + hipForce) * dt;
    this.jiggle.hipRoll += this.jiggle.hipRollV * dt;
    this.jiggle.hipYawV += (-130 * this.jiggle.hipYaw - 11 * this.jiggle.hipYawV + lateralAccel * 0.0003) * dt;
    this.jiggle.hipYaw += this.jiggle.hipYawV * dt;

    this.jiggle.chestRoll = clamp(this.jiggle.chestRoll, -0.16, 0.16);
    this.jiggle.chestPitch = clamp(this.jiggle.chestPitch, -0.1, 0.1);
    this.jiggle.hipRoll = clamp(this.jiggle.hipRoll, -0.13, 0.13);
    this.jiggle.hipYaw = clamp(this.jiggle.hipYaw, -0.14, 0.14);

    if (this.bones.chest) {
      this._e.set(this.jiggle.chestPitch, 0, this.jiggle.chestRoll);
      this._q.setFromEuler(this._e);
      this.bones.chest.quaternion.multiply(this._q);
    }
    if (this.bones.waist) {
      this._e.set(this.jiggle.chestPitch * 0.35, this.jiggle.hipYaw * 0.3, this.jiggle.chestRoll * 0.35);
      this._q.setFromEuler(this._e);
      this.bones.waist.quaternion.multiply(this._q);
    }
    if (this.bones.hips) {
      this._e.set(0, this.jiggle.hipYaw, this.jiggle.hipRoll);
      this._q.setFromEuler(this._e);
      this.bones.hips.quaternion.multiply(this._q);
    }
    if (this.bones.head) {
      this._e.set(-this.jiggle.chestPitch * 0.3, -this.jiggle.hipYaw * 0.25, -this.jiggle.chestRoll * 0.2);
      this._q.setFromEuler(this._e);
      this.bones.head.quaternion.multiply(this._q);
    }

    // Whole-body posing and landing compression.
    const targetTilt = sliding ? 0.86 : jumping ? -0.09 : -0.035 + clamp(speedRatio, 0, 1) * -0.035;
    this.visual.rotation.x = damp(this.visual.rotation.x, targetTilt, sliding ? 16 : 7, dt);
    this.visual.rotation.z = damp(this.visual.rotation.z, -lateralVel * 0.008, 9, dt);
    this.visual.rotation.y = damp(this.visual.rotation.y, clamp(-lateralVel * 0.014, -0.16, 0.16), 9, dt);
    const slideOffset = sliding ? -0.35 : 0;
    this.visual.position.y = damp(this.visual.position.y, slideOffset, 15, dt);
    this.visual.position.x = damp(this.visual.position.x, sliding ? -0.04 : 0, 10, dt);

    this.landScaleV += (-170 * this.landScale - 18 * this.landScaleV) * dt;
    this.landScale += this.landScaleV * dt;
    const squash = clamp(this.landScale, -0.12, 0.08);
    this.visual.scale.set(1 - squash * 0.45, 1 + squash, 1 - squash * 0.45);

    // Shadow follows the runner and fades as she leaves the roof.
    const shadowFade = clamp(1 - Math.max(0, y) / 4.2, 0.12, 1);
    this.shadow.position.set(0, 0.012, 0);
    this.shadow.scale.setScalar(1 + Math.max(0, y) * 0.22);
    this.shadow.material.opacity = 0.48 * shadowFade;
    this.shadow.visible = onGround || y < 2.4;

    this.shield.visible = shield;
    if (shield) {
      this.shieldPulse += dt;
      this.shield.rotation.y += dt * 0.6;
      this.shield.rotation.x += dt * 0.22;
      this.shield.material.opacity = 0.045 + Math.sin(this.shieldPulse * 3.2) * 0.02;
      this.shield.scale.setScalar(1 + Math.sin(this.shieldPulse * 2.1) * 0.018);
    }

    // Alternating footstep pulses for dust and subtle camera feedback.
    if (mode === "run" && onGround && !sliding && speed > 1) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        this.footstepTimer = clamp(0.32 - speedRatio * 0.1, 0.16, 0.32);
        this.footstepSide *= -1;
        this.onFootstep?.(this.footstepSide, speedRatio);
      }
    } else {
      this.footstepTimer = 0.1;
    }
  }

  setVisible(value) {
    this.root.visible = value;
  }
}
