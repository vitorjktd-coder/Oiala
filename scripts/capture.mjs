import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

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

const isTransient = (error) =>
  /timeout|timed out|ECONN|ENOTFOUND|EAI_AGAIN|ERR_CONNECTION|ERR_NAME|ERR_NETWORK|Target closed|browser has disconnected|browser closed/i.test(
    error?.message || '',
  )

const url = process.env.CAPTURE_URL
const output = process.env.CAPTURE_DIR
if (!url || !output) fail('Set CAPTURE_URL and CAPTURE_DIR.', 1)

let parsedUrl
try {
  parsedUrl = new URL(url)
} catch {
  fail(`CAPTURE_URL is not a valid URL: ${url}`, 1)
}
if (!/^https?:$/.test(parsedUrl.protocol)) {
  fail('CAPTURE_URL must use http or https.', 1)
}

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outputDir = resolve(output)
if (outputDir === projectRoot || outputDir.startsWith(projectRoot + sep)) {
  fail(`CAPTURE_DIR must be outside the project source: ${outputDir}`, 1)
}

await timed('create capture directory', () => {
  mkdirSync(outputDir, { recursive: true })
  log(`output ${outputDir}`)
})

const runtime = join(process.env.HOME, '.local/share/omgithub-playwright')
const require = createRequire(join(runtime, 'package.json'))
let chromium
try {
  ;({ chromium } = require('playwright'))
} catch (error) {
  fail(`could not load Playwright: ${error.message}`, 75)
}

const configPath = join(runtime, process.platform === 'darwin' ? 'metal.json' : 'linux.json')
let config
try {
  config = JSON.parse(readFileSync(configPath, 'utf8'))
} catch (error) {
  fail(`could not read Playwright config: ${error.message}`, 75)
}
if (process.platform === 'linux' && !process.env.DISPLAY) {
  const displayFile = join(runtime, 'display')
  if (existsSync(displayFile)) {
    process.env.DISPLAY = ':' + readFileSync(displayFile, 'utf8').trim()
  }
}

const viewports = [
  {
    name: 'desktop',
    options: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
  },
  {
    name: 'mobile',
    options: {
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
    },
  },
]

let browser
const defects = []

try {
  browser = await timed('launch chromium', () =>
    chromium
      .launch({ ...(config.browser?.launchOptions || {}), timeout: 60000 })
      .catch((error) => fail(`browser launch failed: ${error.message}`, 75)),
  )

  for (const { name, options } of viewports) {
    const pageDefects = []
    const context = await timed(`new ${name} context`, () =>
      browser.newContext(options).catch((error) => {
        fail(`could not open ${name} context: ${error.message}`, 75)
      }),
    )
    const page = await timed(`new ${name} page`, () =>
      context.newPage().catch((error) => {
        fail(`could not open ${name} page: ${error.message}`, 75)
      }),
    )
    page.setDefaultTimeout(60000)
    page.setDefaultNavigationTimeout(90000)

    page.on('pageerror', (error) => {
      console.error(`[capture] ${name} page error: ${error.message}`)
      pageDefects.push(`page error: ${error.message}`)
    })
    page.on('response', (response) => {
      try {
        if (response.status() >= 400 && new URL(response.url()).origin === parsedUrl.origin) {
          pageDefects.push(`HTTP ${response.status()}: ${response.url()}`)
        }
      } catch {
        // Ignore malformed or non-HTTP responses.
      }
    })

    try {
      const response = await timed(`navigate ${name}`, () =>
        page
          .goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 })
          .catch((error) => {
            fail(`navigation failed: ${error.message}`, isTransient(error) ? 75 : 1)
          }),
      )
      if (!response) fail(`no HTTP response loading ${url}`, 75)
      if (!response.ok()) {
        const status = response.status()
        const transient = status === 408 || status === 429 || status >= 500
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
            { timeout: 120000, polling: 250 },
          )
          .catch((error) => fail(`app did not finish rendering: ${error.message}`, 1)),
      )

      await timed(`wait for fonts ${name}`, () =>
        page
          .waitForFunction(() => document.fonts.status === 'loaded', null, {
            timeout: 30000,
            polling: 250,
          })
          .catch((error) => fail(`fonts did not load: ${error.message}`, 1)),
      )

      // Enter gameplay so the capture proves the interactive scene and HUD.
      // A DOM click avoids Playwright's stability wait, which can never settle
      // while CSS animations run under software rendering.
      await timed(`start gameplay ${name}`, async () => {
        const clicked = await page
          .evaluate(() => {
            const button = document.querySelector('#startBtn')
            if (!button) return false
            button.click()
            return true
          })
          .catch((error) => fail(`could not click start: ${error.message}`, 1))
        if (!clicked) fail('start button is missing from the title screen', 1)

        try {
          await page.waitForFunction(() => window.LOTUS?.S?.mode === 'playing', null, {
            timeout: 30000,
            polling: 100,
          })
        } catch {
          // Keep the capture resilient if the button is temporarily covered or
          // disabled, but still prove the scene can render gameplay.
          await page.evaluate(() => window.LOTUS?.startGame?.()).catch(() => {})
          await page
            .waitForFunction(() => window.LOTUS?.S?.mode === 'playing', null, {
              timeout: 30000,
              polling: 100,
            })
            .catch((error) => fail(`gameplay did not start: ${error.message}`, 1))
        }
      })

      await timed(`wait for gameplay HUD ${name}`, () =>
        page
          .waitForFunction(
            () =>
              window.LOTUS?.S?.mode === 'playing' &&
              document.querySelector('#hud')?.classList.contains('active'),
            null,
            { timeout: 20000, polling: 100 },
          )
          .catch((error) => fail(`gameplay HUD did not activate: ${error.message}`, 1)),
      )

      // Let the camera transition settle before reading the canvas back.
      await timed(`settle ${name}`, () => page.waitForTimeout(3000))

      const rendered = await timed(`inspect canvas ${name}`, () =>
        page.evaluate(() => {
          const canvas = document.querySelector('canvas#game')
          const gl = canvas?.getContext('webgl2') || canvas?.getContext('webgl')
          return {
            mode: window.LOTUS?.S?.mode,
            width: canvas?.width || 0,
            height: canvas?.height || 0,
            calls: window.LOTUS?.renderer?.info?.render?.calls || 0,
            contextLost: gl?.isContextLost?.() ?? true,
          }
        }),
      )
      if (
        rendered.mode !== 'playing' ||
        !rendered.width ||
        !rendered.height ||
        rendered.contextLost ||
        !rendered.calls
      ) {
        fail(`canvas not rendering: ${JSON.stringify(rendered)}`, 1)
      }

      // Freeze the render loop, then force one final frame so the software
      // rasteriser has a presented canvas to read back.
      await timed(`freeze ${name}`, () =>
        page
          .evaluate(() => {
            window.LOTUS?.freeze?.()
            const renderer = window.LOTUS?.renderer
            if (renderer && window.LOTUS.scene && window.LOTUS.camera) {
              renderer.render(window.LOTUS.scene, window.LOTUS.camera)
            }
          })
          .catch((error) => fail(`could not freeze the scene: ${error.message}`, 1)),
      )
      await timed(`settle frozen frame ${name}`, () => page.waitForTimeout(600))

      const path = join(outputDir, `final-${name}.png`)
      await timed(`screenshot ${name}`, () =>
        page
          .screenshot({ path, type: 'png', timeout: 180000, animations: 'disabled', caret: 'hide' })
          .catch((error) => {
            if (isTransient(error) || !browser.isConnected()) {
              fail(`screenshot failed: ${error.message}`, 75)
            }
            fail(`screenshot failed: ${error.message}`, 1)
          }),
      )
      log(`${name} -> ${path} (${rendered.width}x${rendered.height}, ${rendered.calls} draw calls)`)
    } finally {
      if (pageDefects.length) defects.push(...pageDefects.map((item) => `${name}: ${item}`))
      await timed(`close ${name} page`, () =>
        page
          .close()
          .catch((error) => console.error(`[capture] page close failed: ${error.message}`)),
      )
      await timed(`close ${name} context`, () =>
        context
          .close()
          .catch((error) => console.error(`[capture] context close failed: ${error.message}`)),
      )
    }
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
