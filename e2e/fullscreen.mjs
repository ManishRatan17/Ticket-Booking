// FULL-SCREEN CHECK: the category animation and the Coming soon page must cover the WHOLE screen, above
// the navbar, at every width; the animation must play at least 1.3 s before the page opens.
//   powershell -File e2e/run-test-stack.ps1 e2e/fullscreen.mjs      (npm run check:fullscreen, ~1 min)
// Signs in once with a temporary customer account and deletes it afterwards. Exit code 1 on a problem.
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'
import { openBrowser, testSql, sleep, WEB, API } from './lib/browser.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '.out', 'fullscreen')
mkdirSync(OUT, { recursive: true })
const WIDTHS = [
  { w: 375, h: 812, touch: true },
  { w: 768, h: 1024, touch: true },
  { w: 1280, h: 800, touch: false },
  { w: 1920, h: 1080, touch: false },
]
// the train: at least one whole pass (0.35 s start + 2 s crossing, lib/categories.js), never cut off halfway
const MIN_MS = 2350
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
const { send, evaluate, waitFor, fill } = b
const RUN = `full${Date.now().toString(36)}`
const EMAIL = `${RUN}-user@example.com`
const PASSWORD = 'Str0ng-Pass-2026!'
let exitCode = 0
try {
  const reg = await fetch(`${API}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  })
  if (reg.status !== 201) throw new Error(`register ${EMAIL}: ${reg.status} ${await reg.text()}`)

  await send('Network.clearBrowserCookies')
  await send('Page.navigate', { url: `${WEB}/login` })
  if (!(await waitFor("!document.querySelector('.wsr-overlay') && document.querySelector('#email')", 60000))) {
    throw new Error('the login form never appeared')
  }
  await fill('#email', EMAIL)
  await fill('#password', PASSWORD)
  await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Log in').click()")
  if (!(await waitFor("location.pathname !== '/login' && !document.querySelector('.wsr-overlay')", 15000))) {
    throw new Error('signing in stayed on /login')
  }

  for (const size of WIDTHS) {
    await send('Emulation.setDeviceMetricsOverride', { width: size.w, height: size.h, deviceScaleFactor: 1, mobile: size.touch })
    // the category animation (Train): opened from the home page, measured mid-animation
    await send('Page.navigate', { url: `${WEB}/` })
    if (!(await waitFor("!document.querySelector('.wsr-overlay') && document.querySelector('.category-card.category--train') && document.readyState === 'complete'", 60000))) throw new Error('the home page did not load')
    await sleep(600)
    // where is the train at the moment the page starts opening? (it must have left the screen)
    await evaluate(`window.__trainAtLeave = null;
      new MutationObserver((changes, watcher) => {
        const overlay = document.querySelector('.ct-overlay--leaving')
        const train = document.querySelector('.train-scene__train')
        if (!overlay || !train) return
        const r = train.getBoundingClientRect()
        window.__trainAtLeave = { left: Math.round(r.left), right: Math.round(r.right), width: innerWidth }
        watcher.disconnect()
      }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })`)
    await evaluate("window.scrollTo(0, document.documentElement.scrollHeight); window.__t0 = performance.now(); document.querySelector('.category-card.category--train').click()")
    await sleep(500)
    for (const p of await evaluate(`(${covers.toString()})('.ct-overlay')`)) problems.push(`animation @ ${size.w}: ${p}`)
    const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 60 })
    writeFileSync(join(OUT, `animation--${size.w}.jpg`), Buffer.from(shot.data, 'base64'))
    if (!(await waitFor("location.pathname === '/book/train'", 15000))) problems.push(`animation @ ${size.w}: the train page never opened`)
    else {
      const ms = Math.round(await evaluate('performance.now() - window.__t0'))
      if (ms < MIN_MS) problems.push(`animation @ ${size.w}: the page opened after ${ms} ms (the minimum is ${MIN_MS})`)
      const at = await evaluate('window.__trainAtLeave')
      if (!at) problems.push(`animation @ ${size.w}: never saw the scene start to leave`)
      else if (!(at.left >= at.width - 1 || at.right <= 1)) problems.push(`animation @ ${size.w}: the page started opening with the train still on screen (${at.left}→${at.right} of ${at.width}px)`)
      console.log(`  ${size.w}px: the train page opened after ${ms} ms${at ? `; the train was at ${at.left}→${at.right} (off screen: ${at.left >= at.width - 1 || at.right <= 1})` : ''}`)
    }
    if (!(await waitFor("document.querySelector('.category-page.category--train') && window.scrollY === 0", 3000))) problems.push(`train @ ${size.w}: did not open at the top`)
    await evaluate('history.back()')
    if (!(await waitFor("document.querySelector('.category-card.category--bus') && window.scrollY === 0", 5000))) problems.push(`home @ ${size.w}: Back did not return to the top`)
    await evaluate("window.scrollTo(0, document.documentElement.scrollHeight); document.querySelector('.category-card.category--bus').click()")
    if (!(await waitFor("document.querySelector('.category-page.category--bus') && window.scrollY === 0", 15000))) problems.push(`bus @ ${size.w}: did not open at the top`)
    // Coming soon (Movie), opened directly
    await send('Page.navigate', { url: `${WEB}/book/movie` })
    if (!(await waitFor("!document.querySelector('.wsr-overlay') && document.querySelector('.coming-soon__card')", 20000))) problems.push(`coming soon @ ${size.w}: never appeared`)
    else {
      await sleep(500)
      for (const p of await evaluate(`(${covers.toString()})('.coming-soon')`)) problems.push(`coming soon @ ${size.w}: ${p}`)
    }
  }
  console.log(problems.length ? `${problems.length} problems:\n  ${problems.join('\n  ')}` : 'full screen at every width; the train always passed the whole way before the page opened')
  exitCode = problems.length ? 1 : 0
} catch (err) {
  console.error(`ERROR: ${err.stack ?? err.message}`)
  exitCode = 2
} finally {
  await testSql(`DELETE FROM users WHERE email = '${EMAIL}';`)
  await b.close()
  process.exit(exitCode)
}
