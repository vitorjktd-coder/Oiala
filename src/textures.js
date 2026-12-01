import * as THREE from "three";
import { canvasTexture, mulberry32 } from "./utils.js";

export function createRoofTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const rand = mulberry32(77);
    ctx.fillStyle = "#232239";
    ctx.fillRect(0, 0, w, h);

    // Large concrete panels.
    for (let y = 0; y < h; y += 128) {
      for (let x = 0; x < w; x += 128) {
        const shade = 30 + Math.floor(rand() * 10);
        ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 18})`;
        ctx.fillRect(x + 1, y + 1, 126, 126);
        ctx.strokeStyle = "rgba(7,7,18,.55)";
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, 126, 126);
        ctx.strokeStyle = "rgba(255,255,255,.025)";
        ctx.strokeRect(x + 3, y + 3, 122, 122);
      }
    }

    // Scuffs, seams and little rooftop marks.
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = `rgba(180,180,210,${0.015 + rand() * 0.04})`;
      ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 20, 1);
    }
    ctx.strokeStyle = "rgba(74,60,102,.42)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.moveTo(rand() * w, rand() * h);
      ctx.lineTo(rand() * w, rand() * h);
      ctx.stroke();
    }

    // Faint hazard service marking.
    ctx.save();
    ctx.translate(30, 352);
    ctx.rotate(-0.08);
    ctx.strokeStyle = "rgba(255,180,72,.12)";
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, 92, 54);
    ctx.restore();
  });
}

export function createFacadeTexture(seed = 4, tint = [43, 42, 82], density = 0.34) {
  return canvasTexture(256, 512, (ctx, w, h) => {
    const rand = mulberry32(seed);
    ctx.fillStyle = `rgb(${tint[0]},${tint[1]},${tint[2]})`;
    ctx.fillRect(0, 0, w, h);

    const cols = 8;
    const rows = 18;
    const cellW = w / cols;
    const cellH = h / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const pad = 5;
        const wx = x * cellW + pad;
        const wy = y * cellH + pad;
        const ww = cellW - pad * 2;
        const wh = cellH - pad * 2;
        const lit = rand() < density;
        if (lit) {
          const palette = ["255,191,106", "112,231,255", "255,107,168", "213,180,255"];
          const color = palette[Math.floor(rand() * palette.length)];
          ctx.fillStyle = `rgba(${color},${0.45 + rand() * 0.45})`;
          ctx.fillRect(wx, wy, ww, wh);
          ctx.fillStyle = "rgba(255,255,255,.2)";
          ctx.fillRect(wx, wy, ww, Math.max(1, wh * 0.12));
        } else {
          ctx.fillStyle = `rgba(9,8,21,${0.55 + rand() * 0.3})`;
          ctx.fillRect(wx, wy, ww, wh);
        }
      }
    }

    // Vertical mullions and grime.
    ctx.strokeStyle = "rgba(8,7,18,.65)";
    ctx.lineWidth = 2;
    for (let x = 0; x <= cols; x++) {
      ctx.beginPath();
      ctx.moveTo(x * cellW, 0);
      ctx.lineTo(x * cellW, h);
      ctx.stroke();
    }
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = `rgba(0,0,0,${rand() * 0.12})`;
      ctx.fillRect(rand() * w, rand() * h, rand() * 30, 1);
    }
  });
}

export function createTowerTexture(seed, hueMode = 0) {
  return canvasTexture(256, 512, (ctx, w, h) => {
    const rand = mulberry32(seed);
    ctx.fillStyle = hueMode === 1 ? "#16142b" : hueMode === 2 ? "#101b2c" : "#181527";
    ctx.fillRect(0, 0, w, h);

    const cols = 12;
    const rows = 28;
    const cw = w / cols;
    const ch = h / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const lit = rand() < 0.32;
        if (!lit) continue;
        const palette =
          hueMode === 1
            ? ["255,110,165", "255,182,102", "143,245,255"]
            : hueMode === 2
              ? ["91,233,255", "140,124,255", "194,255,130"]
              : ["255,179,92", "255,111,157", "118,223,255"];
        const color = palette[Math.floor(rand() * palette.length)];
        const alpha = 0.35 + rand() * 0.55;
        ctx.fillStyle = `rgba(${color},${alpha})`;
        ctx.fillRect(x * cw + 2, y * ch + 2, cw - 4, ch * 0.55);
      }
    }

    const glow = ctx.createLinearGradient(0, h, 0, h * 0.65);
    glow.addColorStop(0, "rgba(255,118,180,.1)");
    glow.addColorStop(1, "rgba(255,118,180,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  });
}

export function createHazardTexture(colors = ["#ff2d81", "#100c1d"]) {
  return canvasTexture(256, 64, (ctx, w, h) => {
    ctx.fillStyle = colors[1];
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = colors[0];
    for (let x = -h; x < w + h; x += 34) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 17, h);
      ctx.lineTo(x + 17 + h, 0);
      ctx.lineTo(x + h, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "rgba(255,255,255,.2)";
    ctx.fillRect(0, 0, w, 2);
  });
}

export function createArrowTexture(label = "VAULT", color = "#ffb45e") {
  return canvasTexture(512, 192, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "400 118px 'Bebas Neue', sans-serif";
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 22;
    ctx.fillText(label, w / 2, h / 2 + 2);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,.65)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(65, h - 20);
    ctx.lineTo(w - 65, h - 20);
    ctx.stroke();
  });
}

export function createSignTexture(text, sub, color = "#ff4d99", align = "left") {
  return canvasTexture(512, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = align;
    const x = align === "center" ? w / 2 : 28;
    ctx.font = "400 150px 'Bebas Neue', sans-serif";
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 26;
    ctx.fillText(text, x, 144);
    ctx.shadowBlur = 0;
    ctx.font = "800 21px 'Manrope', sans-serif";
    ctx.fillStyle = "rgba(255,255,255,.6)";
    ctx.letterSpacing = "8px";
    ctx.fillText(sub, x + 4, 196);
  });
}

export function createSkylineTexture() {
  return canvasTexture(2048, 512, (ctx, w, h) => {
    const rand = mulberry32(98);
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, "rgba(13,8,29,0)");
    gradient.addColorStop(0.42, "rgba(14,9,31,.5)");
    gradient.addColorStop(1, "rgba(7,4,16,1)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    let x = 0;
    while (x < w) {
      const bw = 25 + rand() * 80;
      const bh = 80 + rand() * 330;
      const hue = 12 + rand() * 15;
      ctx.fillStyle = `rgba(${hue},${hue - 1},${hue + 16},.95)`;
      ctx.fillRect(x, h - bh, bw, bh);
      if (rand() < 0.28) {
        ctx.fillStyle = "rgba(255,76,145,.28)";
        ctx.fillRect(x + 3, h - bh + 4, bw - 6, 2);
      }
      const cols = Math.max(1, Math.floor(bw / 10));
      const rows = Math.floor(bh / 16);
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          if (rand() < 0.16) {
            ctx.fillStyle =
              rand() > 0.5 ? "rgba(255,199,120,.3)" : "rgba(125,229,255,.25)";
            ctx.fillRect(x + 4 + i * 10, h - bh + 9 + j * 16, 3, 4);
          }
        }
      }
      x += bw + 4 + rand() * 12;
    }
  });
}

export function createSunTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const r = w * 0.43;
    const gradient = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
    gradient.addColorStop(0, "rgba(255,240,185,1)");
    gradient.addColorStop(0.38, "rgba(255,186,95,1)");
    gradient.addColorStop(0.72, "rgba(255,92,135,.9)");
    gradient.addColorStop(1, "rgba(255,70,140,0)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Retro horizontal cutouts.
    ctx.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 8; i++) {
      const yy = cy + 78 + i * 16;
      ctx.fillRect(cx - 160, yy, 320, 3 + i * 1.15);
    }
    ctx.globalCompositeOperation = "source-over";
  });
}

export function createShadowTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(0,0,0,.7)");
    g.addColorStop(0.5, "rgba(0,0,0,.32)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function createStarTexture() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(220,238,255,.6)");
    g.addColorStop(1, "rgba(180,210,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function createShardTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.rotate(Math.PI / 4);
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 44);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.4, "rgba(111,248,255,.85)");
    g.addColorStop(1, "rgba(79,214,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-44, -44, 88, 88);
  });
}

export function createSkyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color("#050311") },
      midColor: { value: new THREE.Color("#2b1249") },
      lowColor: { value: new THREE.Color("#8d2858") },
      horizonColor: { value: new THREE.Color("#ff7a5d") },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 lowColor;
      uniform vec3 horizonColor;
      varying vec3 vWorldPosition;
      void main() {
        vec3 dir = normalize(vWorldPosition);
        float h = dir.y;
        vec3 col = mix(lowColor, horizonColor, smoothstep(-0.02, 0.13, h));
        col = mix(col, midColor, smoothstep(0.10, 0.43, h));
        col = mix(col, topColor, smoothstep(0.42, 0.9, h));
        float band = smoothstep(0.07, 0.09, abs(h - 0.055));
        col *= mix(0.86, 1.0, band);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function markTextureOwned(material, ownsMap = true) {
  material.userData.ownsMap = ownsMap;
  return material;
}
