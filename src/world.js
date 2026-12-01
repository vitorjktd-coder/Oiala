import * as THREE from "three";
import { clamp, disposeObject, makeRadialTexture, mulberry32 } from "./utils.js";
import {
  createArrowTexture,
  createFacadeTexture,
  createHazardTexture,
  createRoofTexture,
  createShadowTexture,
  createShardTexture,
  createSignTexture,
  createSkylineTexture,
  createSkyMaterial,
  createStarTexture,
  createSunTexture,
  createTowerTexture,
} from "./textures.js";

export const LANES = [-2.25, 0, 2.25];
export const ROOF_WIDTH = 9.4;
const TRACK_CLEAR_BEHIND = 26;
const SPAWN_HORIZON = -176;

const TMP_VEC = new THREE.Vector3();

export class RooftopWorld {
  constructor(scene) {
    this.scene = scene;
    this.platforms = [];
    this.towers = [];
    this.pickups = [];
    this.obstacles = [];
    this.speed = 0;
    this.distance = 0;
    this.platformIndex = 0;
    this.lastFarEdge = 18;
    this.time = 0;
    this.trackGroup = new THREE.Group();
    this.propsGroup = new THREE.Group();
    this.scene.add(this.trackGroup, this.propsGroup);

    this.buildMaterials();
    this.buildSky();
    this.buildLighting();
    this.buildCity();
    this.buildAtmosphere();
    this.resetTrack();
  }

  buildMaterials() {
    const roofTexture = createRoofTexture();
    roofTexture.wrapS = roofTexture.wrapT = THREE.RepeatWrapping;
    roofTexture.repeat.set(2.4, 5);

    const facadeTexture = createFacadeTexture(21, [35, 35, 66], 0.29);
    facadeTexture.wrapS = facadeTexture.wrapT = THREE.RepeatWrapping;

    this.materials = {
      roof: new THREE.MeshStandardMaterial({
        map: roofTexture,
        color: 0xd5d4e7,
        roughness: 0.91,
        metalness: 0.06,
      }),
      facade: new THREE.MeshStandardMaterial({
        map: facadeTexture,
        emissiveMap: facadeTexture,
        emissive: 0xffffff,
        emissiveIntensity: 0.27,
        roughness: 0.8,
        metalness: 0.08,
        color: 0xaaa9c8,
      }),
      wallDark: new THREE.MeshStandardMaterial({ color: 0x171326, roughness: 0.8 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x2c2b40, roughness: 0.55, metalness: 0.55 }),
      metalDark: new THREE.MeshStandardMaterial({ color: 0x12101e, roughness: 0.6, metalness: 0.4 }),
      pink: new THREE.MeshBasicMaterial({ color: 0xff3e8e }),
      pinkSoft: new THREE.MeshBasicMaterial({ color: 0xff83b8 }),
      cyan: new THREE.MeshBasicMaterial({ color: 0x5cecff }),
      amber: new THREE.MeshBasicMaterial({ color: 0xffb55e }),
      lime: new THREE.MeshBasicMaterial({ color: 0xccff6a }),
      hazard: new THREE.MeshStandardMaterial({
        map: createHazardTexture(["#ff2d81", "#100c1d"]),
        emissiveMap: createHazardTexture(["#ff2d81", "#100c1d"]),
        emissive: 0xffffff,
        emissiveIntensity: 0.2,
        roughness: 0.7,
        metalness: 0.2,
      }),
      hazardCyan: new THREE.MeshStandardMaterial({
        map: createHazardTexture(["#47e8ff", "#0d1420"]),
        emissiveMap: createHazardTexture(["#47e8ff", "#0d1420"]),
        emissive: 0xffffff,
        emissiveIntensity: 0.2,
        roughness: 0.7,
        metalness: 0.2,
      }),
      vaultLabel: new THREE.MeshBasicMaterial({
        map: createArrowTexture("VAULT", "#ffb45e"),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
      slideLabel: new THREE.MeshBasicMaterial({
        map: createArrowTexture("SLIDE", "#6feeff"),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
      dodgeLabel: new THREE.MeshBasicMaterial({
        map: createArrowTexture("SHIFT", "#ff86b6"),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
      puddle: new THREE.MeshBasicMaterial({
        map: makeRadialTexture("92,236,255"),
        transparent: true,
        opacity: 0.19,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
      shadow: null,
    };

    this.geometries = {
      box: new THREE.BoxGeometry(1, 1, 1),
      plane: new THREE.PlaneGeometry(1, 1),
      cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
      thinCylinder: new THREE.CylinderGeometry(0.05, 0.05, 1, 6),
      shard: new THREE.OctahedronGeometry(0.17, 0),
      ring: new THREE.TorusGeometry(0.36, 0.018, 5, 24),
      orbShell: new THREE.IcosahedronGeometry(0.34, 1),
    };

    const shadowTexture = createShadowTexture();
    this.materials.shadow = new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.28,
      color: 0x000000,
      depthWrite: false,
    });

    this.pickupMaterials = {
      shard: new THREE.MeshStandardMaterial({
        color: 0x9df8ff,
        emissive: 0x22cfff,
        emissiveIntensity: 1.65,
        metalness: 0.3,
        roughness: 0.25,
      }),
      surge: new THREE.MeshStandardMaterial({
        color: 0xffb1d0,
        emissive: 0xff2b86,
        emissiveIntensity: 2.2,
        metalness: 0.25,
        roughness: 0.25,
      }),
      shield: new THREE.MeshStandardMaterial({
        color: 0xb3fff7,
        emissive: 0x2fe8d4,
        emissiveIntensity: 2.0,
        metalness: 0.25,
        roughness: 0.28,
      }),
    };

    this.glowTextures = {
      cyan: makeRadialTexture("91,240,255"),
      pink: makeRadialTexture("255,86,150"),
      green: makeRadialTexture("118,255,226"),
      amber: makeRadialTexture("255,190,104"),
    };
  }

  buildSky() {
    this.scene.fog = new THREE.FogExp2(0x160d27, 0.0072);
    this.scene.background = new THREE.Color(0x07040f);

    const sky = new THREE.Mesh(new THREE.SphereGeometry(290, 32, 20), createSkyMaterial());
    sky.frustumCulled = false;
    this.scene.add(sky);

    const sun = new THREE.Mesh(
      new THREE.PlaneGeometry(105, 105),
      new THREE.MeshBasicMaterial({
        map: createSunTexture(),
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      })
    );
    sun.position.set(-65, 49, -255);
    this.scene.add(sun);

    const skylineTexture = createSkylineTexture();
    const skylineMaterial = new THREE.MeshBasicMaterial({
      map: skylineTexture,
      transparent: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    const skyline = new THREE.Mesh(new THREE.PlaneGeometry(560, 128), skylineMaterial);
    skyline.position.set(0, 30, -242);
    this.scene.add(skyline);

    // The menu looks back toward the skyline, so it gets its own matching vista.
    const skylineBack = new THREE.Mesh(new THREE.PlaneGeometry(560, 128), skylineMaterial);
    skylineBack.position.set(0, 30, 242);
    skylineBack.rotation.y = Math.PI;
    this.scene.add(skylineBack);

    const sunMaterial = sun.material.clone();
    const sunBack = new THREE.Mesh(new THREE.PlaneGeometry(105, 105), sunMaterial);
    sunBack.position.set(58, 46, 254);
    sunBack.rotation.y = Math.PI;
    this.scene.add(sunBack);

    const starTexture = createStarTexture();
    const starCount = 360;
    const positions = new Float32Array(starCount * 3);
    const rand = mulberry32(80);
    for (let i = 0; i < starCount; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = rand() * Math.PI * 0.42;
      const radius = 245;
      positions[i * 3] = Math.cos(theta) * Math.sin(phi + 0.1) * radius;
      positions[i * 3 + 1] = 22 + Math.cos(phi) * radius * 0.9;
      positions[i * 3 + 2] = Math.sin(theta) * Math.sin(phi + 0.1) * radius;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const stars = new THREE.Points(
      starGeometry,
      new THREE.PointsMaterial({
        map: starTexture,
        color: 0xdbe6ff,
        size: 1.8,
        transparent: true,
        opacity: 0.76,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        toneMapped: false,
      })
    );
    this.scene.add(stars);

    this.buildClouds();
  }

  buildClouds() {
    const texture = makeRadialTexture("180,122,255", 0.7);
    const material = new THREE.SpriteMaterial({
      map: texture,
      color: 0x8b6eb7,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const rand = mulberry32(42);
    for (let i = 0; i < 12; i++) {
      const sprite = new THREE.Sprite(material);
      const scale = 24 + rand() * 52;
      sprite.scale.set(scale, scale * 0.32, 1);
      sprite.position.set(
        (rand() - 0.5) * 210,
        20 + rand() * 80,
        -100 - rand() * 150
      );
      this.scene.add(sprite);
    }
  }

  buildLighting() {
    const hemi = new THREE.HemisphereLight(0x8872ff, 0x16091e, 1.45);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffb7cc, 2.3);
    key.position.set(-16, 25, 12);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x4fe5ff, 1.6);
    rim.position.set(18, 12, -25);
    this.scene.add(rim);

    const fill = new THREE.AmbientLight(0x271a45, 0.9);
    this.scene.add(fill);
  }

  buildCity() {
    const materials = [0, 1, 2, 3, 4].map((i) => {
      const map = createTowerTexture(300 + i * 13, i % 3);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      return new THREE.MeshStandardMaterial({
        map,
        emissiveMap: map,
        emissive: 0xffffff,
        emissiveIntensity: 0.38,
        roughness: 0.88,
        metalness: 0.08,
        color: 0x9c9ac4,
      });
    });

    const signTextures = [
      createSignTexture("NOVA", "NIGHT CLUB", "#ff559b"),
      createSignTexture("KAI", "RAMEN 24H", "#5cecff"),
      createSignTexture("RUSH", "SECTOR 09", "#ffb55e"),
      createSignTexture("VOID", "NO SIGNAL", "#a88aff"),
      createSignTexture(" afterlife", "HOTEL", "#ff6ea8"),
    ];
    const signMaterials = signTextures.map(
      (map) =>
        new THREE.MeshBasicMaterial({
          map,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        })
    );

    const rand = mulberry32(117);
    const bodyGeometry = this.geometries.box;
    for (let i = 0; i < 44; i++) {
      const side = rand() > 0.5 ? 1 : -1;
      const group = new THREE.Group();
      const width = 3.5 + rand() * 7.5;
      const depth = 3.5 + rand() * 8;
      const height = 15 + rand() * 55;
      const baseY = -24;
      const x = side * (10.5 + rand() * 22);
      const z = -165 + rand() * 190;

      const body = new THREE.Mesh(bodyGeometry, materials[Math.floor(rand() * materials.length)]);
      body.scale.set(width, height, depth);
      body.position.y = baseY + height / 2;
      group.add(body);

      const cap = new THREE.Mesh(bodyGeometry, this.materials.metalDark);
      cap.scale.set(width * 0.82, 0.35, depth * 0.82);
      cap.position.y = baseY + height + 0.18;
      group.add(cap);

      if (rand() < 0.42) {
        const neon = new THREE.Mesh(
          bodyGeometry,
          rand() > 0.45 ? this.materials.pink : this.materials.cyan
        );
        neon.scale.set(width + 0.06, 0.06, 0.06);
        neon.position.set(0, baseY + height - 2.6, depth / 2 + 0.02);
        group.add(neon);
      }

      if (rand() < 0.28) {
        const antenna = new THREE.Mesh(this.geometries.thinCylinder, this.materials.metal);
        antenna.scale.y = 5 + rand() * 8;
        antenna.position.set(width * 0.18, baseY + height + antenna.scale.y / 2, 0);
        group.add(antenna);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), this.materials.pink);
        beacon.position.set(width * 0.18, baseY + height + antenna.scale.y, 0);
        group.add(beacon);
      }

      if (rand() < 0.2) {
        const sign = new THREE.Mesh(this.geometries.plane, signMaterials[Math.floor(rand() * signMaterials.length)]);
        sign.scale.set(4.3, 2.15, 1);
        sign.position.set(side * (width * 0.18), baseY + height * 0.57, depth / 2 + 0.08);
        sign.rotation.y = side > 0 ? 0 : Math.PI;
        group.add(sign);
      }

      group.position.set(x, 0, z);
      group.userData.baseZ = z;
      this.trackGroup.add(group);
      this.towers.push(group);
    }

    this.buildSkybridge();
  }

  buildSkybridge() {
    const group = new THREE.Group();
    const beam = new THREE.Mesh(this.geometries.box, this.materials.metalDark);
    beam.scale.set(72, 1.1, 1.6);
    beam.position.set(0, 28, 0);
    group.add(beam);
    const neon = new THREE.Mesh(this.geometries.box, this.materials.pink);
    neon.scale.set(72, 0.045, 0.05);
    neon.position.set(0, 28.55, 0.82);
    group.add(neon);
    group.position.z = -95;
    this.scene.add(group);
    this.skybridge = group;
  }

  buildAtmosphere() {
    const count = 150;
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const rand = mulberry32(66);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rand() - 0.5) * 38;
      positions[i * 3 + 1] = rand() * 13;
      positions[i * 3 + 2] = 12 - rand() * 110;
      speeds[i] = 0.25 + rand() * 0.7;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.atmosphere = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        map: this.glowTextures.amber,
        color: 0xffa56d,
        size: 0.11,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        toneMapped: false,
      })
    );
    this.atmosphere.frustumCulled = false;
    this.atmosphere.userData.speeds = speeds;
    this.scene.add(this.atmosphere);
  }

  resetTrack() {
    this.platforms.forEach((platform) => this.removePlatform(platform));
    this.platforms.length = 0;
    this.pickups.length = 0;
    this.obstacles.length = 0;
    this.platformIndex = 0;
    this.lastFarEdge = 18;

    let near = 20;
    for (let i = 0; i < 7; i++) {
      const length = i === 0 ? 38 : 22 + Math.random() * 15;
      const gap = i === 0 ? 0 : 3 + Math.random() * 3.6;
      near -= gap;
      const platform = this.createPlatform(near, length, i);
      this.platforms.push(platform);
      near = platform.farEdge;
    }

    // Anything already past the start line should never hang between the
    // camera and the runner during the countdown.
    this.pickups.forEach((pickup) => {
      const worldZ = pickup.platform.group.position.z + pickup.localZ;
      if (worldZ > 1.4) {
        pickup.active = false;
        pickup.group.visible = false;
      }
    });

    this.towers.forEach((tower) => {
      tower.position.z = tower.userData.baseZ;
    });
    if (this.skybridge) this.skybridge.position.z = -95;
    this.speed = 0;
    this.distance = 0;
    this.time = 0;
  }

  move(dt, speed) {
    this.speed = speed;
    this.distance += speed * dt;
    this.time += dt;
    const move = speed * dt;

    for (let i = this.platforms.length - 1; i >= 0; i--) {
      const platform = this.platforms[i];
      platform.group.position.z += move;
      platform.farEdge += move;
      platform.nearEdge += move;
      this.updatePlatformPickups(platform);
      for (const obstacle of platform.obstacles) {
        const worldZ = platform.group.position.z + obstacle.localZ;
        // Hide a cleared obstacle as soon as it slips behind the runner. Letting
        // it drift toward the chase camera fills the frame with giant signage.
        if (worldZ > 0.3) obstacle.group.visible = false;
      }
      for (const pickup of platform.pickups) {
        const worldZ = platform.group.position.z + pickup.localZ;
        if (worldZ > 0.35) pickup.group.visible = false;
      }
      if (platform.group.position.z - platform.length / 2 > TRACK_CLEAR_BEHIND) {
        this.removePlatform(platform);
        this.platforms.splice(i, 1);
      }
    }

    this.towers.forEach((tower) => {
      tower.position.z += move * 0.32;
      if (tower.position.z > 42) tower.position.z -= 220;
    });

    if (this.skybridge) {
      this.skybridge.position.z += move * 0.08;
      if (this.skybridge.position.z > 35) this.skybridge.position.z -= 280;
    }

    this.updateAtmosphere(dt, speed);
    this.ensureTrackAhead();
  }

  updateAtmosphere(dt, speed) {
    const positions = this.atmosphere.geometry.attributes.position;
    const speeds = this.atmosphere.userData.speeds;
    for (let i = 0; i < positions.count; i++) {
      let z = positions.getZ(i) + (speed * 0.3 + speeds[i]) * dt;
      let y = positions.getY(i) + Math.sin(this.time + i) * dt * 0.08;
      if (z > 16) {
        z = -100;
        y = Math.random() * 13;
      }
      if (y > 13) y = 0;
      positions.setZ(i, z);
      positions.setY(i, y);
    }
    positions.needsUpdate = true;
  }

  ensureTrackAhead() {
    let last = this.platforms[this.platforms.length - 1];
    let guard = 0;
    while (last && last.farEdge > SPAWN_HORIZON && guard < 3) {
      const gap = 3 + Math.random() * 3.8;
      const near = last.farEdge - gap;
      const length = 22 + Math.random() * 16;
      const platform = this.createPlatform(near, length, this.platformIndex++);
      this.platforms.push(platform);
      last = platform;
      guard++;
    }
  }

  createPlatform(nearEdge, length, index) {
    const group = new THREE.Group();
    const center = nearEdge - length / 2;
    group.position.set(0, 0, center);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(ROOF_WIDTH, 0.52, length), [
      this.materials.facade,
      this.materials.facade,
      this.materials.roof,
      this.materials.wallDark,
      this.materials.facade,
      this.materials.facade,
    ]);
    roof.position.y = -0.26;
    group.add(roof);

    const under = new THREE.Mesh(new THREE.BoxGeometry(ROOF_WIDTH - 0.32, 15, length - 0.32), [
      this.materials.facade,
      this.materials.facade,
      this.materials.wallDark,
      this.materials.wallDark,
      this.materials.facade,
      this.materials.facade,
    ]);
    under.position.y = -8.2;
    group.add(under);

    this.addRoofEdges(group, length);
    this.addPlatformDecor(group, length, index);

    const platform = {
      group,
      length,
      nearEdge,
      farEdge: center - length / 2,
      index,
      obstacles: [],
      pickups: [],
      disposed: false,
    };

    this.addPlatformEvents(platform);
    this.trackGroup.add(group);
    return platform;
  }

  addRoofEdges(group, length) {
    const stripGeo = this.geometries.box;
    const pinkStrip = new THREE.Mesh(stripGeo, this.materials.pink);
    pinkStrip.scale.set(0.035, 0.035, length - 0.7);
    pinkStrip.position.set(-ROOF_WIDTH / 2 + 0.12, 0.026, 0);
    group.add(pinkStrip);

    const cyanStrip = new THREE.Mesh(stripGeo, this.materials.cyan);
    cyanStrip.scale.set(0.035, 0.035, length - 0.7);
    cyanStrip.position.set(ROOF_WIDTH / 2 - 0.12, 0.026, 0);
    group.add(cyanStrip);

    const farStrip = new THREE.Mesh(stripGeo, this.materials.amber);
    farStrip.scale.set(ROOF_WIDTH - 0.5, 0.04, 0.045);
    farStrip.position.set(0, 0.026, -length / 2 + 0.08);
    group.add(farStrip);

    const nearStrip = new THREE.Mesh(stripGeo, this.materials.pinkSoft);
    nearStrip.scale.set(ROOF_WIDTH - 0.5, 0.04, 0.045);
    nearStrip.position.set(0, 0.026, length / 2 - 0.08);
    group.add(nearStrip);

    const warning = new THREE.Mesh(this.geometries.plane, this.materials.hazard);
    warning.scale.set(ROOF_WIDTH - 1.1, 0.62, 1);
    warning.rotation.x = -Math.PI / 2;
    warning.position.set(0, 0.014, -length / 2 + 0.85);
    group.add(warning);
  }

  addPlatformDecor(group, length, index) {
    const rand = mulberry32(500 + index * 19);
    const pieces = 3 + Math.floor(rand() * 3);
    for (let i = 0; i < pieces; i++) {
      const side = rand() > 0.5 ? 1 : -1;
      const x = side * (3.55 + rand() * 0.55);
      const z = (rand() - 0.5) * (length - 5);
      const kind = rand();

      if (kind < 0.34) {
        const ac = new THREE.Group();
        const body = new THREE.Mesh(this.geometries.box, this.materials.metal);
        body.scale.set(1.05, 0.72, 1.25);
        body.position.y = 0.36;
        ac.add(body);
        const fan = new THREE.Mesh(this.geometries.cylinder, this.materials.metalDark);
        fan.scale.set(0.72, 0.03, 0.72);
        fan.position.y = 0.75;
        ac.add(fan);
        const louver = new THREE.Mesh(this.geometries.box, this.materials.cyan);
        louver.scale.set(0.68, 0.025, 0.06);
        louver.position.set(0, 0.39, 0.64);
        ac.add(louver);
        ac.position.set(x, 0, z);
        ac.rotation.y = rand() * Math.PI;
        group.add(ac);
      } else if (kind < 0.6) {
        const duct = new THREE.Mesh(this.geometries.cylinder, this.materials.metal);
        duct.scale.set(0.25, 1.7 + rand() * 1.6, 0.25);
        duct.rotation.z = Math.PI / 2;
        duct.rotation.y = rand() * 0.4;
        duct.position.set(x, 0.25, z);
        group.add(duct);
        const cap = new THREE.Mesh(this.geometries.cylinder, this.materials.pink);
        cap.scale.set(0.28, 0.04, 0.28);
        cap.rotation.z = Math.PI / 2;
        cap.position.set(x + (side > 0 ? -0.8 : 0.8), 0.25, z);
        group.add(cap);
      } else if (kind < 0.78) {
        const tank = new THREE.Group();
        const body = new THREE.Mesh(this.geometries.cylinder, this.materials.metalDark);
        body.scale.set(1.18, 1.55, 1.18);
        body.position.y = 1.45;
        tank.add(body);
        const top = new THREE.Mesh(this.geometries.cylinder, this.materials.metal);
        top.scale.set(1.24, 0.12, 1.24);
        top.position.y = 2.28;
        tank.add(top);
        for (let leg = 0; leg < 4; leg++) {
          const a = (leg / 4) * Math.PI * 2 + Math.PI / 4;
          const support = new THREE.Mesh(this.geometries.thinCylinder, this.materials.metal);
          support.scale.y = 0.9;
          support.position.set(Math.cos(a) * 0.65, 0.45, Math.sin(a) * 0.65);
          tank.add(support);
        }
        tank.position.set(x, 0, z);
        group.add(tank);
      } else {
        const antenna = new THREE.Mesh(this.geometries.thinCylinder, this.materials.metal);
        antenna.scale.y = 2.2 + rand() * 3;
        antenna.position.set(x, antenna.scale.y / 2, z);
        group.add(antenna);
        const lamp = new THREE.Mesh(this.geometries.orbShell, this.materials.pink);
        lamp.scale.setScalar(0.1);
        lamp.position.set(x, antenna.scale.y, z);
        group.add(lamp);
      }
    }

    // A modest puddle of neon reflected on the roof.
    if (rand() < 0.55) {
      const puddle = new THREE.Mesh(this.geometries.plane, this.materials.puddle);
      puddle.scale.set(1.4 + rand() * 2.4, 2.4 + rand() * 3.8, 1);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set((rand() - 0.5) * 3.4, 0.015, (rand() - 0.5) * (length - 4));
      group.add(puddle);
    }
  }

  addPlatformEvents(platform) {
    const index = platform.index;
    const length = platform.length;
    const rand = mulberry32(900 + index * 73);
    if (index === 0) {
      this.addShardLine(platform, 1, -length * 0.24, 7, 2.0, 0.82);
      return;
    }

    let rowCount = index < 3 ? 1 : rand() < 0.58 ? 2 : 1;
    if (index > 9 && rand() < 0.24) rowCount = 3;
    const maxRows = Math.max(1, Math.floor((length - 11) / 8.5));
    rowCount = Math.min(rowCount, maxRows);

    const rowSpots = [];
    for (let i = 0; i < rowCount; i++) {
      const t = rowCount === 1 ? 0.5 : i / (rowCount - 1);
      rowSpots.push(length * 0.2 - t * (length * 0.45));
    }

    rowSpots.forEach((localZ, rowIndex) => {
      const difficulty = clamp(index / 18, 0, 1);
      const roll = rand();
      let type;
      if (roll < 0.36) type = "hurdle";
      else if (roll < 0.66) type = "overhead";
      else type = "crates";

      if (rowIndex === 0 && index < 3) type = index % 2 === 0 ? "hurdle" : "overhead";
      const obstacle = this.createObstacle(type, localZ, platform, rand, difficulty);
      platform.obstacles.push(obstacle);
      this.obstacles.push(obstacle);

      if (type === "overhead") {
        this.addShardLine(platform, 1, localZ + 2.4, 5, 1.7, 0.62);
      } else if (type === "hurdle") {
        this.addShardArc(platform, (localZ + 0.2), 5, 1.65, 0.75);
      } else {
        const openLane = obstacle.openLane ?? 1;
        this.addShardLine(platform, openLane, localZ + 2.2, 4, 1.7, 0.88);
      }
    });

    if (rand() < 0.38) {
      const lane = Math.floor(rand() * 3);
      this.addShardLine(platform, lane, length * 0.34, 5, 1.55, 0.86);
    }

    // Power-ups are rare enough to feel like a treat.
    if (index >= 2 && index % 3 === 1) {
      const kind = rand() < 0.52 ? "shield" : "surge";
      const lane = Math.floor(rand() * 3);
      this.addPowerUp(platform, lane, -length * 0.34, kind);
    }
  }

  createObstacle(type, localZ, platform, rand, difficulty) {
    const group = new THREE.Group();
    group.position.z = localZ;
    let openLane = null;
    let blockedLanes = [0, 1, 2];

    if (type === "hurdle") {
      const bar = new THREE.Mesh(this.geometries.box, this.materials.hazard);
      bar.scale.set(ROOF_WIDTH - 1.35, 0.22, 0.4);
      bar.position.y = 0.63;
      group.add(bar);

      const glow = new THREE.Mesh(this.geometries.box, this.materials.amber);
      glow.scale.set(ROOF_WIDTH - 1.1, 0.035, 0.06);
      glow.position.set(0, 0.81, 0.18);
      group.add(glow);

      [-1, 1].forEach((side) => {
        const post = new THREE.Mesh(this.geometries.box, this.materials.metalDark);
        post.scale.set(0.12, 0.78, 0.12);
        post.position.set(side * (ROOF_WIDTH / 2 - 0.66), 0.39, 0);
        group.add(post);
      });

      const label = new THREE.Mesh(this.geometries.plane, this.materials.vaultLabel);
      label.scale.set(3.2, 1.2, 1);
      label.position.set(0, 1.48, 0.18);
      group.add(label);
    } else if (type === "overhead") {
      const beam = new THREE.Mesh(this.geometries.box, this.materials.hazardCyan);
      beam.scale.set(ROOF_WIDTH - 0.38, 0.32, 0.48);
      beam.position.y = 1.62;
      group.add(beam);

      const glow = new THREE.Mesh(this.geometries.box, this.materials.cyan);
      glow.scale.set(ROOF_WIDTH - 0.2, 0.035, 0.05);
      glow.position.set(0, 1.44, 0.24);
      group.add(glow);

      [-1, 1].forEach((side) => {
        const post = new THREE.Mesh(this.geometries.box, this.materials.metalDark);
        post.scale.set(0.15, 1.8, 0.15);
        post.position.set(side * (ROOF_WIDTH / 2 - 0.2), 0.9, 0);
        group.add(post);
      });

      const label = new THREE.Mesh(this.geometries.plane, this.materials.slideLabel);
      label.scale.set(3.1, 1.16, 1);
      label.position.set(0, 2.28, 0.28);
      group.add(label);
    } else {
      const openOptions = [[2], [0], [1]][Math.floor(rand() * 3)];
      openLane = openOptions[0];
      blockedLanes = [0, 1, 2].filter((lane) => lane !== openLane);
      blockedLanes.forEach((lane, i) => {
        const crate = new THREE.Group();
        const body = new THREE.Mesh(this.geometries.box, this.materials.metalDark);
        body.scale.set(1.32, 1.56, 1.05);
        body.position.y = 0.78;
        crate.add(body);

        const panel = new THREE.Mesh(this.geometries.box, this.materials.wallDark);
        panel.scale.set(1.1, 0.82, 1.08);
        panel.position.set(0, 0.86, 0.01);
        crate.add(panel);

        const edge = new THREE.Mesh(this.geometries.box, this.materials.pink);
        edge.scale.set(1.32, 0.035, 0.035);
        edge.position.set(0, 1.55, 0.54);
        crate.add(edge);

        const tape = new THREE.Mesh(this.geometries.plane, this.materials.dodgeLabel);
        tape.scale.set(1.0, 0.38, 1);
        tape.position.set(0, 0.95, 0.57);
        crate.add(tape);

        crate.position.x = LANES[lane];
        group.add(crate);
      });
    }

    platform.group.add(group);
    return {
      type,
      group,
      localZ,
      platform,
      openLane,
      blockedLanes,
      resolved: false,
      previousZ: platform.group.position.z + localZ,
    };
  }

  addShardLine(platform, lane, centerLocalZ, count, spacing, height) {
    const start = centerLocalZ + ((count - 1) * spacing) / 2;
    for (let i = 0; i < count; i++) {
      this.addPickup(platform, "shard", lane, start - i * spacing, height, 0);
    }
  }

  addShardArc(platform, centerLocalZ, count, radius, height) {
    const spacing = 1.15;
    const start = centerLocalZ + ((count - 1) * spacing) / 2;
    for (let i = 0; i < count; i++) {
      const t = (i / (count - 1)) * 2 - 1;
      const arc = (1 - t * t) * radius;
      this.addPickup(platform, "shard", 1, start - i * spacing, height + arc, 0);
    }
  }

  addPowerUp(platform, lane, localZ, kind) {
    this.addPickup(platform, kind, lane, localZ, 1.1, 0);
  }

  addPickup(platform, kind, lane, localZ, height, phase) {
    const group = new THREE.Group();
    group.position.set(LANES[lane], height, localZ);

    const material = this.pickupMaterials[kind] || this.pickupMaterials.shard;
    const geometry = kind === "shard" ? this.geometries.shard : this.geometries.orbShell;
    const mesh = new THREE.Mesh(geometry, material);
    if (kind !== "shard") mesh.scale.setScalar(1.5);
    group.add(mesh);

    if (kind === "shard") {
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTextures.cyan,
          color: 0x34d8ff,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: true,
        })
      );
      glow.scale.set(0.56, 0.56, 1);
      group.add(glow);
    } else {
      const ring = new THREE.Mesh(this.geometries.ring, this.materials[kind === "surge" ? "pink" : "cyan"]);
      ring.rotation.x = Math.PI / 2;
      ring.scale.setScalar(1.15);
      group.add(ring);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: kind === "surge" ? this.glowTextures.pink : this.glowTextures.green,
          color: kind === "surge" ? 0xff4b9a : 0x69ffe9,
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: true,
        })
      );
      glow.scale.set(1.55, 1.55, 1);
      group.add(glow);
    }

    platform.group.add(group);
    const pickup = {
      kind,
      group,
      lane,
      localZ,
      baseY: height,
      phase: phase + Math.random() * Math.PI * 2,
      active: true,
      platform,
    };
    platform.pickups.push(pickup);
    this.pickups.push(pickup);
    return pickup;
  }

  updatePlatformPickups(platform) {
    for (const pickup of platform.pickups) {
      if (!pickup.active) continue;
      pickup.group.position.y = pickup.baseY + Math.sin(this.time * 3 + pickup.phase) * 0.08;
      pickup.group.rotation.y += 0.02;
      const ring = pickup.group.children[1];
      if (ring && ring.isMesh) ring.rotation.z += 0.018;
    }
  }

  removePlatform(platform) {
    if (platform.disposed) return;
    platform.disposed = true;
    this.trackGroup.remove(platform.group);
    platform.group.traverse((node) => {
      if (node.geometry) node.geometry.dispose();
    });
    platform.pickups.forEach((pickup) => {
      pickup.active = false;
    });
    platform.obstacles.forEach((obstacle) => {
      obstacle.resolved = true;
    });
    this.obstacles = this.obstacles.filter((obstacle) => obstacle.platform !== platform);
    this.pickups = this.pickups.filter((pickup) => pickup.platform !== platform);
  }

  hasRoofAt(z = 0, margin = 0.12) {
    for (const platform of this.platforms) {
      const near = platform.group.position.z + platform.length / 2;
      const far = platform.group.position.z - platform.length / 2;
      if (z <= near - margin && z >= far + margin) return true;
    }
    return false;
  }

  checkObstacleCrossings(player) {
    for (const obstacle of this.obstacles) {
      if (obstacle.resolved) continue;
      const worldZ = obstacle.platform.group.position.z + obstacle.localZ;
      if (obstacle.previousZ < 0 && worldZ >= 0) {
        obstacle.resolved = true;
        const clear = this.isObstacleCleared(obstacle, player);
        if (!clear) return obstacle;
      }
      obstacle.previousZ = worldZ;
    }
    return null;
  }

  isObstacleCleared(obstacle, player) {
    if (obstacle.type === "hurdle") {
      return player.y > 0.8;
    }
    if (obstacle.type === "overhead") {
      return player.sliding && player.y < 0.25;
    }
    // Crates are high enough that they are normally side-stepped, but a clean
    // double-jump can still clear the stack.
    if (player.y > 1.72) return true;
    return !obstacle.blockedLanes.some((lane) => Math.abs(player.x - LANES[lane]) < 0.92);
  }

  collectPickups(player) {
    const collected = [];
    const playerY = player.y + 0.9;
    for (const pickup of this.pickups) {
      if (!pickup.active) continue;
      const worldZ = pickup.platform.group.position.z + pickup.localZ;
      if (Math.abs(worldZ) > 1.1) continue;
      const dx = LANES[pickup.lane] - player.x;
      const dy = pickup.group.position.y - playerY;
      if (dx * dx + dy * dy < 0.72) {
        pickup.active = false;
        pickup.group.visible = false;
        const worldPos = new THREE.Vector3(LANES[pickup.lane], pickup.group.position.y, worldZ);
        collected.push({ kind: pickup.kind, position: worldPos, lane: pickup.lane });
      }
    }
    return collected;
  }

  getDifficulty() {
    return clamp(this.distance / 1400, 0, 1);
  }

  getNearestGapDistance() {
    let nearest = 100;
    const z = 0;
    for (const platform of this.platforms) {
      const far = platform.group.position.z - platform.length / 2;
      if (far < z) nearest = Math.min(nearest, z - far);
    }
    return nearest;
  }

  updateTowerParallax(speed) {
    // Kept for future camera-relative haze effects.
    this.speed = speed;
  }
}
