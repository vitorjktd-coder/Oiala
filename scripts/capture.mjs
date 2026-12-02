import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const startedAt = performance.now()
const log = (message) => console.log(`[capture] ${message}`)
const timed = async (label, fn) => {
  const start = performance.now()
  try {
    return await fn()
  } finally {
    console.log(`[timing] ${label}: ${(performance.now() - start).toFixed(0)} ms`)
  }
}

class CaptureError extends Error {
  constructor(message, exitCode) {
    super(message)
    this.exitCode = exitCode
  }
}

const fail = (message, exitCode) => {
  throw new CaptureError(message, exitCode)
}

const url = process.env.CAPTURE_URL
const output = process.env.CAPTURE_DIR
if (!url || !output) fail('Set CAPTURE_URL and CAPTURE_DIR.', 1)

const outputDir = resolve(output)
await timed('create capture directory', () => {
  mkdirSync(outputDir, { recursive: true })
  log(`output ${outputDir}`)
})

const runtime = join(process.env.HOME, '.local/share/omgithub-playwright')
const require = createRequire(join(runtime, 'package.json'))
const { chromium } = require('playwright')
const configPath = join(runtime, process.platform === 'darwin' ? 'metal.json' : 'linux.json')
const config = JSON.parse(readFileSync(configPath, 'utf8'))
if (process.platform === 'linux' && !process.env.DISPLAY) {
  const displayFile = join(runtime, 'display')
  if (existsSync(displayFile)) {
    process.env.DISPLAY = ':' + readFileSync(displayFile, 'utf8').trim()
  }
}

let browser
const defects = []

try {
  browser = await timed('launch chromium', () =>
    chromium.launch({ ...config.browser.launchOptions, timeout: 30000 }).catch((error) => {
      fail(`browser launch failed: ${error.message}`, 75)
    }),
  )

  for (const [name, width, height] of [['desktop', 1280, 720], ['mobile', 390, 844]]) {
    const page = await timed(`new ${name} page`, () =>
      browser.newPage({ viewport: { width, height } }).catch((error) => {
        fail(`could not open ${name} page: ${error.message}`, 75)
      }),
    )
    page.setDefaultTimeout(30000)

    const pageDefects = []
    page.on('pageerror', (error) => {
      console.error(`[capture] ${name} page error: ${error.message}`)
      pageDefects.push(error.message)
    })
    page.on('response', (response) => {
      try {
        if (response.status() >= 400 && new URL(response.url()).origin === new URL(url).origin) {
          pageDefects.push(`HTTP ${response.status()}: ${response.url()}`)
        }
      } catch {
        // Ignore malformed or non-HTTP responses.
      }
    })

    const response = await timed(`navigate ${name}`, () =>
      page.goto(url, { waitUntil: 'load', timeout: 45000 }).catch((error) => {
        fail(`navigation failed: ${error.message}`, 75)
      }),
    )
    if (!response?.ok()) {
      const status = response?.status()
      const transient = !response || [408, 429, 500, 502, 503, 504].includes(status)
      fail(`HTTP ${status} loading ${url}`, transient ? 75 : 1)
    }

    await timed(`wait for rendered app ${name}`, () =>
      page
        .waitForFunction(
          () => {
            const title = document.querySelector('#title')
            const loading = document.querySelector('#loading')
            return Boolean(
              window.LOTUS?.S &&
                window.LOTUS.S.mode !== 'loading' &&
                title?.classList.contains('active') &&
                !loading?.classList.contains('active'),
            )
          },
          null,
          { timeout: 90000 },
        )
        .catch((error) => fail(`app did not finish rendering: ${error.message}`, 1)),
    )

    await timed(`wait for fonts ${name}`, () =>
      page
        .waitForFunction(() => document.fonts.status === 'loaded', null, { timeout: 30000 })
        .catch((error) => fail(`fonts did not load: ${error.message}`, 1)),
    )

    // Enter gameplay so the capture proves the interactive scene and HUD.
    await timed(`start gameplay ${name}`, () =>
      page.locator('#startBtn').click({ timeout: 15000 }).catch((error) => {
        fail(`start button failed: ${error.message}`, 1)
      }),
    )
    await timed(`wait for gameplay ${name}`, () =>
      page
        .waitForFunction(() => window.LOTUS?.S?.mode === 'playing', null, { timeout: 30000 })
        .catch((error) => fail(`gameplay did not start: ${error.message}`, 1)),
    )
    // Let the camera transition settle before reading the canvas back.
    await timed(`settle ${name}`, () => page.waitForTimeout(3000))

    const rendered = await timed(`inspect canvas ${name}`, () =>
      page.evaluate(() => {
        const canvas = document.querySelector('canvas#game')
        const gl = canvas?.getContext('webgl2') || canvas?.getContext('webgl')
        return {
          width: canvas?.width || 0,
          height: canvas?.height || 0,
          calls: window.LOTUS?.renderer?.info?.render?.calls || 0,
          contextLost: gl?.isContextLost?.() ?? true,
        }
      }),
    )
    if (!rendered.width || !rendered.height || rendered.contextLost || !rendered.calls) {
      fail(`canvas not rendering: ${JSON.stringify(rendered)}`, 1)
    }

    // Freeze the render loop, then force one final frame so the software
    // rasteriser has a presented canvas to read back.
    await timed(`freeze ${name}`, () =>
      page
        .evaluate(() => {
          window.LOTUS?.freeze?.()
          window.LOTUS?.renderer?.render(window.LOTUS.scene, window.LOTUS.camera)
        })
        .catch((error) => {
          fail(`could not freeze the scene: ${error.message}`, 1)
        }),
    )
    await timed(`settle frozen frame ${name}`, () => page.waitForTimeout(600))

    const path = join(outputDir, `final-${name}.png`)
    await timed(`screenshot ${name}`, () =>
      page
        .screenshot({ path, timeout: 120000, animations: 'disabled' })
        .catch((error) => {
          if (error.name === 'TimeoutError' || !browser.isConnected()) {
            fail(`screenshot failed: ${error.message}`, 75)
          }
          fail(`screenshot failed: ${error.message}`, 1)
        }),
    )
    log(`${name} -> ${path} (${rendered.width}x${rendered.height}, ${rendered.calls} draw calls)`)

    if (pageDefects.length) defects.push(...pageDefects.map((item) => `${name}: ${item}`))
    await timed(`close ${name} page`, () =>
      page.close().catch((error) => console.error(`[capture] page close failed: ${error.message}`)),
    )
  }

  if (defects.length) fail(`rendering defects: ${defects.join('; ')}`, 1)
  log(`complete in ${(performance.now() - startedAt).toFixed(0)} ms`)
} catch (error) {
  console.error(`[capture] ${error.message}`)
  process.exitCode = error.exitCode || 1
} finally {
  if (browser) {
    await timed('close browser', () =>
      browser.close().catch((error) => {
        console.error(`[capture] browser close failed: ${error.message}`)
        if (!process.exitCode) process.exitCode = 75
      }),
    )
  }
}
