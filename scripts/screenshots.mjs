// Remakes the pictures in docs/images and the icons from the demo page.
// Needs Playwright (npm i --no-save playwright) and ffmpeg for the GIF.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { PAGES, serve, state } from '../demo/server.mjs'

const PORT = 4174
const OUT = new URL('../docs/images/', import.meta.url).pathname
const STEPS = {
  normal: { used: 141200, cacheRead: 4310000, week: 61 },
  wrap: { used: 203800, cacheRead: 9120000, week: 72 },
  over: { used: 231600, cacheRead: 14800000, week: 83 },
}
const server = await serve(PORT)
const browser = await chromium.launch()

const HIDE = '.demo { display: none !important } .cbar-pulse { animation: none !important }'
const open = async (theme, numbers, { width = 860, height = 470, scale = 2, details = false } = {}) => {
  Object.assign(state, numbers)
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale })
  await page.goto(`http://localhost:${PORT}${PAGES.thread}&theme=${theme}`)
  await page.addStyleTag({ content: HIDE })
  await page.waitForSelector('.cbar-idle')
  if (details) await page.click('[data-act=open]')
  await page.waitForTimeout(900) // let the bar settle on the box
  return page
}
const clipOf = async (page, pad) => {
  const b = await page.locator('.cbar-bar').boundingBox()
  return { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + pad + 5 }
}

for (const theme of ['light', 'dark']) {
  const page = await open(theme, STEPS.wrap, { height: 760, details: true })
  await page.screenshot({ path: `${OUT}details-${theme}.png`, clip: await clipOf(page, 14) })
  await page.close()
}
for (const [step, numbers] of Object.entries(STEPS)) {
  const page = await open('light', numbers)
  await page.screenshot({ path: `${OUT}state-${step}-light.png`, clip: await clipOf(page, 14) })
  await page.close()
}

// The GIF: one thread growing from normal to "Hand over now".
{
  const dir = mkdtempSync(`${tmpdir()}/context-bar-`)
  const frames = 26
  const one = async i => {
    const p = i / (frames - 1)
    const page = await open('dark', { used: 141200 + p * 90400, cacheRead: 4310000 + p * 10490000, week: 61 + Math.round(p * 22) }, { height: 420, scale: 1 })
    await page.screenshot({ path: `${dir}/f${String(i).padStart(2, '0')}.png` })
    await page.close()
  }
  for (let i = 0; i < frames; i++) await one(i)
  const filter = 'tpad=start_mode=clone:start_duration=0.8:stop_mode=clone:stop_duration=2,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none'
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '6', '-i', `${dir}/f%02d.png`, '-vf', filter, `${OUT}growing.gif`])
}

const icon = readFileSync(new URL('../icons/icon.svg', import.meta.url), 'utf8')
for (const size of [16, 32, 48, 128]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px}</style>${icon}`)
  await page.screenshot({ path: new URL(`../icons/${size}.png`, import.meta.url).pathname, omitBackground: true })
  await page.close()
}
await browser.close()
server.close()
