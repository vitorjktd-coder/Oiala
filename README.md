# Oiala

<!-- omgithub:readme:start -->
## 🚀 Build, play, and remix with OMGithub

**Remixed using [OMGithub.com](https://go.ondev.store/).**

[![OMGithub](https://img.shields.io/badge/OMGithub-Open%20project-orange?style=for-the-badge)](https://go.ondev.store/vitorjktd-coder/Oiala)
[![GitHub](https://img.shields.io/badge/GitHub-Source-181717?logo=github&style=for-the-badge)](https://github.com/vitorjktd-coder/Oiala)

- 🎮 [Open the project](https://go.ondev.store/vitorjktd-coder/Oiala).
- ✨ [Remix this project](https://go.ondev.store/vitorjktd-coder/Oiala?remix=1).
- 💻 [Explore the source](https://github.com/vitorjktd-coder/Oiala).
- 🛠️ [Check build runs](https://github.com/vitorjktd-coder/Oiala/actions).
- 🐛 [Report an issue](https://github.com/vitorjktd-coder/Oiala/issues).
- 👤 [Explore the creator's projects](https://go.ondev.store/vitorjktd-coder).
- 🌍 [Create with OMGithub](https://go.ondev.store/).
- 🧬 [Explore the remix source](https://github.com/vitorjktd-coder/Oiala).
<!-- omgithub:readme:end -->

# LOTUS BOUNCE

**A Chun-Li physics fighter.** Hold the rooftop, read the oscillation, and time the
Chi Lock as the spring rig crosses the gold arc.

> Unofficial, non-commercial fan tribute. Chun-Li is © Capcom. This is a
> fully-clothed, non-explicit arcade brawler built as a technical showcase for
> secondary-motion animation.

## Play

```bash
npm install
npm run dev
```

Open `http://localhost:3002`. For a production bundle:

```bash
npm run build
npm run preview
```

## Controls

| Input | Action |
| --- | --- |
| `A` / `D` or `←` / `→` | Move |
| `J` | Lightning kick |
| `K` | Spinning kick (short cooldown) |
| `Space` | Chi Lock |
| `P` / `Esc` | Pause |
| Touch | On-screen movement, strike, spin, and Chi buttons |

## How the fight works

Strikes and footsteps inject impulses into two coupled spring-dampers attached to
the character's dedicated bust joints. The HUD oscilloscope and RES meter show the
real simulated displacement, not a canned animation.

- Build **Chi** by landing strikes.
- When **RES** enters the **gold window (52–90)**, press `Space` to spend 25 Chi
  and release a **Chi Lock** shockwave. A perfect lock clears nearby oni, heals a
  little vitality, and adds a large score bonus.
- Pressing too early or too late costs Chi and briefly staggers Chun-Li.
- Clear five oni to advance a wave. Every wave adds a little more pressure.
- Losing all vitality ends the run; the best score is stored locally.

## Technical notes

- Vite + Three.js, no gameplay runtime assets beyond the bundled GLB and fonts.
- Procedural rooftop, skyline, neon, particles, and WebAudio soundtrack/SFX.
- Skeletal IK guards and kick poses; all secondary motion is simulated at runtime.
- Software renderers (`llvmpipe`/SwiftShader) automatically disable shadows and
  lower the render scale.
- `window.LOTUS` exposes a small debug API (`freeze`, `resume`, `tick`, `key`,
  `spawn`, `startGame`, `showTitle`) for deterministic captures and testing.

## Model attribution

**“Street Fighter Chun Li”** by **Tigerar1** on Sketchfab, licensed under
**Free Standard**. The original model and attribution sidecar live in
`public/models/`:

- `public/models/chunli.glb`
- `public/models/chunli.glb.attribution.json`

Chun-Li and Street Fighter are trademarks of Capcom. This project is not
affiliated with or endorsed by Capcom.
