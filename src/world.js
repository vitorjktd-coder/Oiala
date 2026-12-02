import * as THREE from 'three';

export function makeGlowTexture(inner = 'rgba(255,220,150,1)', outer = 'rgba(255,130,60,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 1, 64, 64, 64);
  g.addColorStop(0, inner);
  g.addColorStop(0.25, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeSoftTexture(color = '255,220,180') {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, `rgba(${color},0.72)`);
  g.addColorStop(0.4, `rgba(${color},0.22)`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function windowsTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#07101b';
  ctx.fillRect(0, 0, 256, 512);
  const colors = ['#ffc46b', '#ffe6b0', '#63e3d0', '#ff7699', '#537da8'];
  for (let y = 18; y < 500; y += 22) {
    for (let x = 14; x < 245; x += 20) {
      if (Math.random() < 0.34) {
        ctx.fillStyle = colors[(Math.random() * colors.length) | 0];
        ctx.globalAlpha = 0.35 + Math.random() * 0.65;
        ctx.fillRect(x, y, 9 + Math.random() * 4, 8);
      }
    }
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = 'rgba(255,200,120,.18)';
    ctx.fillRect(0, Math.random() * 512, 256, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function neonTexture(text, color, vertical = true) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 512);
  ctx.strokeStyle = color;
  ctx.lineWidth = 9;
  ctx.shadowColor = color;
  ctx.shadowBlur = 22;
  ctx.strokeRect(13, 13, 230, 486);
  ctx.fillStyle = '#f9e9c5';
  ctx.shadowBlur = 28;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (vertical) {
    ctx.font = 'bold 86px "Noto Sans CJK JP", "Noto Sans JP", sans-serif';
    const chars = [...text];
    chars.forEach((ch, i) => ctx.fillText(ch, 128, 120 + i * (320 / Math.max(1, chars.length - 1))));
  } else {
    ctx.font = 'bold 96px "Bebas Neue", "Arial Narrow", sans-serif';
    ctx.fillText(text, 128, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWorld(scene) {
  const glowTex = makeGlowTexture();
  const softTex = makeSoftTexture();
  const animated = [];
  const lanterns = [];

  scene.fog = new THREE.FogExp2(0x0b1522, 0.021);

  // Dreamy dusk gradient sky.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(70, 40, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color(0x030711) },
        mid: { value: new THREE.Color(0x18213e) },
        low: { value: new THREE.Color(0x7b3b3b) },
        bottom: { value: new THREE.Color(0x10151e) },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 bottom;
        void main(){
          float h = normalize(vP).y;
          vec3 col = mix(bottom, low, smoothstep(-0.22, 0.05, h));
          col = mix(col, mid, smoothstep(0.02, 0.32, h));
          col = mix(col, top, smoothstep(0.28, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
  );
  scene.add(sky);

  // Moon and its halo.
  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(2.7, 64),
    new THREE.MeshBasicMaterial({ color: 0xffe4b7, transparent: true, opacity: 0.92 })
  );
  moon.position.set(-12, 12.5, -33);
  scene.add(moon);
  const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xffcf9c, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
  moonGlow.scale.set(18, 18, 1);
  moonGlow.position.copy(moon.position);
  scene.add(moonGlow);

  // Warm city haze behind the rooftop.
  const haze = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xff7548, transparent: true, opacity: 0.23, blending: THREE.AdditiveBlending, depthWrite: false }));
  haze.scale.set(20, 9, 1);
  haze.position.set(-2, 3.2, -11);
  scene.add(haze);
  const haze2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0x2b6c91, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
  haze2.scale.set(14, 7, 1);
  haze2.position.set(8, 2.2, -9);
  scene.add(haze2);

  // Stars.
  const starGeo = new THREE.BufferGeometry();
  const starPos = [];
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * Math.PI * 2;
    const e = 0.12 + Math.random() * 0.72;
    const r = 55;
    starPos.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffe3b5, size: 0.13, transparent: true, opacity: 0.72, depthWrite: false }));
  scene.add(stars);

  // Layered skyline: two instanced batches keep the city cheap to draw.
  const winTex = windowsTexture();
  const cityMats = [
    new THREE.MeshBasicMaterial({ map: winTex, color: 0x8a96a8 }),
    new THREE.MeshBasicMaterial({ map: winTex, color: 0x657083 }),
  ];
  const cityGeo = new THREE.BoxGeometry(1, 1, 1);
  const city = new THREE.Group();
  for (let layer = 0; layer < 2; layer++) {
    const count = layer === 0 ? 28 : 18;
    const inst = new THREE.InstancedMesh(cityGeo, cityMats[layer], count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const w = 1.5 + Math.random() * 3.3;
      const h = 2.2 + Math.random() * (layer ? 6.5 : 9.5);
      const d = 1.5 + Math.random() * 3;
      dummy.position.set((Math.random() - 0.5) * (layer ? 52 : 42), h / 2 - 3.0, (layer ? -32 : -23) + (Math.random() - 0.5) * 5);
      dummy.rotation.set(0, (Math.random() - 0.5) * 0.1, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    city.add(inst);
  }
  scene.add(city);

  // Neon signs suspended over the alley.
  const signs = [
    { text: '蓮', color: '#ffc75a', x: -9.2, y: 3.9, z: -9.5, w: 1.45, h: 3.1, horiz: false },
    { text: '華', color: '#65f4cf', x: 6.9, y: 4.3, z: -10.5, w: 1.25, h: 2.7, horiz: false },
    { text: 'KIKO', color: '#ff8a9f', x: 4.5, y: 2.2, z: -8.2, w: 2.1, h: 0.72, horiz: true },
    { text: '龍', color: '#8eb6ff', x: -7.8, y: 5.4, z: -12.5, w: 0.95, h: 2.2, horiz: false },
  ];
  for (const s of signs) {
    const mat = new THREE.MeshBasicMaterial({ map: neonTexture(s.text, s.color, !s.horiz), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), mat);
    sign.position.set(s.x, s.y, s.z);
    sign.rotation.y = -Math.sign(s.x) * 0.12;
    scene.add(sign);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: s.color, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.copy(sign.position);
    halo.scale.set(s.w * 4.2, s.h * 2.2, 1);
    scene.add(halo);
    animated.push({ obj: sign, phase: Math.random() * 6, flicker: Math.random() < 0.5 });
  }

  // Rooftop base.
  const roof = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 34),
    new THREE.MeshStandardMaterial({ color: 0x101a22, roughness: 0.88, metalness: 0.12 })
  );
  roof.rotation.x = -Math.PI / 2;
  roof.position.y = -0.04;
  roof.receiveShadow = true;
  scene.add(roof);

  // Lotus dais.
  const dais = new THREE.Mesh(
    new THREE.CylinderGeometry(4.75, 4.9, 0.22, 96),
    new THREE.MeshStandardMaterial({ color: 0x142832, roughness: 0.34, metalness: 0.55 })
  );
  dais.position.y = 0.02;
  dais.receiveShadow = true;
  scene.add(dais);

  const rimMat = new THREE.MeshBasicMaterial({ color: 0xf0b955, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending });
  for (const [r, tube, y] of [[4.66, 0.025, 0.145], [4.25, 0.012, 0.135], [2.8, 0.008, 0.13]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 160), rimMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    scene.add(ring);
  }

  // Painted lotus seal on the floor.
  const seal = document.createElement('canvas');
  seal.width = seal.height = 1024;
  const sctx = seal.getContext('2d');
  sctx.translate(512, 512);
  sctx.strokeStyle = 'rgba(244,192,94,.8)';
  sctx.fillStyle = 'rgba(244,192,94,.10)';
  sctx.lineWidth = 4;
  for (let ring = 0; ring < 3; ring++) {
    const rr = 175 + ring * 95;
    sctx.beginPath(); sctx.arc(0, 0, rr, 0, Math.PI * 2); sctx.stroke();
    const petals = 12 + ring * 4;
    for (let i = 0; i < petals; i++) {
      sctx.save(); sctx.rotate((i / petals) * Math.PI * 2 + ring * 0.16);
      sctx.beginPath();
      sctx.moveTo(0, -rr);
      sctx.bezierCurveTo(30, -rr + 35, 42, -rr + 85, 0, -rr + 125);
      sctx.bezierCurveTo(-42, -rr + 85, -30, -rr + 35, 0, -rr);
      sctx.stroke();
      if (ring === 0) sctx.fill();
      sctx.restore();
    }
  }
  sctx.beginPath(); sctx.arc(0, 0, 34, 0, Math.PI * 2); sctx.fill();
  const sealTex = new THREE.CanvasTexture(seal);
  sealTex.colorSpace = THREE.SRGBColorSpace;
  const sealMesh = new THREE.Mesh(new THREE.PlaneGeometry(8.1, 8.1), new THREE.MeshBasicMaterial({ map: sealTex, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }));
  sealMesh.rotation.x = -Math.PI / 2;
  sealMesh.position.y = 0.139;
  scene.add(sealMesh);

  // Rune ticks around the rim.
  const runeMat = new THREE.MeshBasicMaterial({ color: 0x68e9cc, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending });
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.006, i % 3 === 0 ? 0.2 : 0.1), runeMat);
    tick.position.set(Math.sin(a) * 4.48, 0.14, Math.cos(a) * 4.48);
    tick.rotation.y = a;
    scene.add(tick);
  }

  // Lantern posts and warm practical lights.
  for (const [x, z, color] of [[-3.85, -1.8, 0xffb45d], [3.9, -1.4, 0xff7c8d], [-4.1, 1.8, 0xffd37b], [4.15, 1.9, 0x69f3d0]]) {
    const post = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 2.2, 8), new THREE.MeshStandardMaterial({ color: 0x19191c, metalness: 0.8, roughness: 0.4 }));
    pole.position.y = 1.1;
    post.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.035, 0.035), pole.material);
    arm.position.set(-Math.sign(x) * 0.28, 2.12, 0);
    post.add(arm);
    const lan = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffd8a1, emissive: color, emissiveIntensity: 3.5, roughness: 0.5 }));
    lan.position.set(-Math.sign(x) * 0.55, 2.0, 0);
    post.add(lan);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.05, 8), pole.material);
    cap.position.set(lan.position.x, lan.position.y + 0.19, 0);
    post.add(cap);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.copy(lan.position);
    glow.scale.set(1.25, 1.25, 1);
    post.add(glow);
    post.position.set(x, 0, z);
    scene.add(post);
    lanterns.push({ light: null, glow, base: glow.material.opacity, phase: Math.random() * 6 });
  }

  // Foreground railing so the rooftop reads as an edge.
  const metal = new THREE.MeshStandardMaterial({ color: 0x242832, metalness: 0.72, roughness: 0.38 });
  for (let i = -8; i <= 8; i++) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.55, 0.045), metal);
    post.position.set(i * 0.62, 0.27, 3.35);
    scene.add(post);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(10, 0.045, 0.045), metal);
  rail.position.set(0, 0.54, 3.35);
  scene.add(rail);
  const rail2 = rail.clone(); rail2.position.y = 0.3; scene.add(rail2);

  // Distant walkway lights.
  for (let i = 0; i < 8; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: i % 2 ? 0xff8b73 : 0x62dbc8, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.set(0.55, 0.55, 1);
    sp.position.set(-6 + i * 1.7, 0.45, 4.5);
    scene.add(sp);
  }

  // Drifting petals.
  const petalCount = 130;
  const petalGeo = new THREE.BufferGeometry();
  const pp = new Float32Array(petalCount * 3);
  const pv = [];
  for (let i = 0; i < petalCount; i++) {
    pp[i * 3] = (Math.random() - 0.5) * 15;
    pp[i * 3 + 1] = Math.random() * 6;
    pp[i * 3 + 2] = (Math.random() - 0.5) * 12;
    pv.push({ y: 0.1 + Math.random() * 0.22, x: (Math.random() - 0.5) * 0.1, phase: Math.random() * 9 });
  }
  petalGeo.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const petalC = document.createElement('canvas');
  petalC.width = petalC.height = 64;
  const pctx = petalC.getContext('2d');
  pctx.fillStyle = '#ffb6c7';
  pctx.beginPath();
  pctx.ellipse(32, 32, 13, 27, Math.PI / 4, 0, Math.PI * 2);
  pctx.fill();
  const petalTex = new THREE.CanvasTexture(petalC);
  petalTex.colorSpace = THREE.SRGBColorSpace;
  const petals = new THREE.Points(petalGeo, new THREE.PointsMaterial({ map: petalTex, size: 0.1, transparent: true, opacity: 0.8, depthWrite: false, color: 0xffc2c9 }));
  scene.add(petals);

  // Fine dust / bokeh in the air.
  const dustGeo = new THREE.BufferGeometry();
  const dp = new Float32Array(180 * 3);
  for (let i = 0; i < 180; i++) {
    dp[i * 3] = (Math.random() - 0.5) * 12;
    dp[i * 3 + 1] = Math.random() * 4;
    dp[i * 3 + 2] = (Math.random() - 0.5) * 10;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: glowTex, color: 0xffc477, size: 0.035, transparent: true, opacity: 0.38, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dust);

  // Moonlight and warm key light.
  const hemi = new THREE.HemisphereLight(0x9fc5e8, 0x2b1018, 1.5);
  scene.add(hemi);
  const moonLight = new THREE.DirectionalLight(0xb9d8ff, 2.1);
  moonLight.position.set(-5, 8, -6);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(768, 768);
  moonLight.shadow.camera.near = 1;
  moonLight.shadow.camera.far = 22;
  moonLight.shadow.camera.left = -6;
  moonLight.shadow.camera.right = 6;
  moonLight.shadow.camera.top = 6;
  moonLight.shadow.camera.bottom = -3;
  moonLight.shadow.bias = -0.0008;
  scene.add(moonLight);
  const key = new THREE.DirectionalLight(0xffd6a8, 3.2);
  key.position.set(3.5, 5.5, 4.5);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 16;
  key.shadow.camera.left = -5;
  key.shadow.camera.right = 5;
  key.shadow.camera.top = 5;
  key.shadow.camera.bottom = -2;
  key.shadow.bias = -0.001;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x4fe6c8, 2.6);
  rim.position.set(-4, 3.4, -3);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xfff0da, 1.35);
  fill.position.set(0.5, 2.4, 6);
  scene.add(fill);

  function update(dt, t) {
    for (const a of animated) {
      if (a.flicker) a.obj.material.opacity = 0.76 + Math.sin(t * 9 + a.phase) * 0.07 + Math.random() * 0.06;
    }
    for (const l of lanterns) {
      const f = 0.85 + Math.sin(t * 3.1 + l.phase) * 0.1 + Math.sin(t * 8.7 + l.phase) * 0.04;
      l.glow.material.opacity = l.base * f;
    }
    const pos = petals.geometry.attributes.position;
    for (let i = 0; i < petalCount; i++) {
      let y = pos.getY(i);
      y += pv[i].y * dt;
      if (y > 6.5) y = -0.2;
      pos.setY(i, y);
      pos.setX(i, pos.getX(i) + Math.sin(t * 0.7 + pv[i].phase) * dt * 0.12 + pv[i].x * dt);
    }
    pos.needsUpdate = true;
    stars.rotation.y = t * 0.003;
    sealMesh.rotation.z = -t * 0.008;
  }

  return { update, moonLight };
}
