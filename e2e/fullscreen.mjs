// FULL-SCREEN CHECK: the category animation and the Coming soon page must cover the WHOLE screen, above
// the navbar, at every width; the animation must play at least 1.3 s before the page opens.
//   powershell -File e2e/run-test-stack.ps1 e2e/fullscreen.mjs      (npm run check:fullscreen, ~1 min)
// No accounts or data needed (the home page and the categories are public). Exit code 1 on a problem.
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'
import { openBrowser, sleep, WEB } from './lib/browser.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '.out', 'fullscreen')
mkdirSync(OUT, { recursive: true })
const WIDTHS = [
  { w: 375, h: 812, touch: true },
  { w: 768, h: 1024, touch: true },
  { w: 1280, h: 800, touch: false },
  { w: 1920, h: 1080, touch: false },
]
const MIN_MS = 1300
const problems = []

// Inside the page: does `selector` cover the screen, and is it what a tap at each edge would hit?
function covers(selector) {
  const el = document.querySelector(selector)
  if (!el) return [`${selector} is not on the page`]
  const r = el.getBoundingClientRect()
  const W = document.documentElement.clientWidth
  const H = window.innerHeight
  const out = []
  if (r.left > 0.5 || r.top > 0.5 || r.right < W - 0.5 || r.bottom < H - 0.5) out.push(`covers ${Math.round(r.left)},${Math.round(r.top)} → ${Math.round(r.right)},${Math.round(r.bottom)} of a ${W}×${H} screen`)
  const points = { 'top-left': [2, 2], 'top-centre (the navbar)': [W / 2, 20], 'top-right': [W - 2, 2], 'bottom-left': [2, H - 2], 'bottom-right': [W - 2, H - 2] }
  for (const [name, [x, y]] of Object.entries(points)) {
    const hit = document.elementFromPoint(x, y)
    if (!hit || !el.contains(hit)) out.push(`at the ${name}, the top element is ${hit ? hit.tagName.toLowerCase() + (hit.className ? '.' + String(hit.className).split(' ')[0] : '') : 'nothing'}`)
  }
  return out
}

const b = await openBrowser(join(OUT, 'profile'), 9336)
const { send, evaluate, waitFor } = b
let exitCode = 0
try {
  for (const size of WIDTHS) {
    await send('Emulation.setDeviceMetricsOverride', { width: size.w, height: size.h, deviceScaleFactor: 1, mobile: size.touch })
    // the category animation (Train): opened from the home page, measured mid-animation
    await send('Page.navigate', { url: `${WEB}/` })
    if (!(await waitFor("document.querySelector('.category-card.category--train') && document.readyState === 'complete'", 60000))) throw new Error('the home page did not load')
    await sleep(600)
    await evaluate("window.__t0 = performance.now(); document.querySelector('.category-card.category--train').click()")
    await sleep(500)
    for (const p of await evaluate(`(${covers.toString()})('.ct-overlay')`)) problems.push(`animation @ ${size.w}: ${p}`)
    const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 60 })
    writeFileSync(join(OUT, `animation--${size.w}.jpg`), Buffer.from(shot.data, 'base64'))
    if (!(await waitFor("location.pathname === '/book/train'", 15000))) problems.push(`animation @ ${size.w}: the train page never opened`)
    else {
      const ms = Math.round(await evaluate('performance.now() - window.__t0'))
      if (ms < MIN_MS) problems.push(`animation @ ${size.w}: the page opened after ${ms} ms (the minimum is ${MIN_MS})`)
      console.log(`  ${size.w}px: the train page opened after ${ms} ms`)
    }
    // Coming soon (Movie), opened directly
    await send('Page.navigate', { url: `${WEB}/book/movie` })
    if (!(await waitFor("document.querySelector('.coming-soon__card')", 20000))) problems.push(`coming soon @ ${size.w}: never appeared`)
    else {
      await sleep(500)
      for (const p of await evaluate(`(${covers.toString()})('.coming-soon')`)) problems.push(`coming soon @ ${size.w}: ${p}`)
    }
  }
  console.log(problems.length ? `${problems.length} problems:\n  ${problems.join('\n  ')}` : 'full screen at every width, and never shorter than 1.3 s')
  exitCode = problems.length ? 1 : 0
} catch (err) {
  console.error(`ERROR: ${err.stack ?? err.message}`)
  exitCode = 2
} finally {
  await b.close()
  process.exit(exitCode)
}
