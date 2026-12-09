// RESPONSIVE CHECK: opens every page at six screen widths (small phone → wide desktop), measures layout
// problems the eye misses, and writes a report + screenshots to e2e/.out/responsive/.
//   powershell -File e2e/run-test-stack.ps1 e2e/responsive.mjs                 (everything, ~15 min)
//   powershell -File e2e/run-test-stack.ps1 e2e/responsive.mjs "quick"         (Twilight at 320 / 768 / 1280)
//   … "sizes=320,375;themes=sketchbook;pages=home,event"                           (any subset)
// Runs on the TEST stack with its own accounts and sample data, and deletes them afterwards.
// Exit code 1 when a problem was found (so it can gate a commit), 0 when the layout is clean.
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openBrowser, testSql, sleep, WEB, API } from './lib/browser.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = join(HERE, '.out', 'responsive')
// empty the last run's output (its contents, not the folder: Windows refuses while a shell is inside it)
mkdirSync(OUT, { recursive: true })
for (const old of ['shots', 'profile', 'report.md', 'report.json', 'board.html']) rmSync(join(OUT, old), { recursive: true, force: true })
mkdirSync(join(OUT, 'shots'), { recursive: true })

const SIZES = [
  { w: 320, h: 640, touch: true, label: 'small phone' },
  { w: 375, h: 812, touch: true, label: 'phone' },
  { w: 768, h: 1024, touch: true, label: 'tablet' },
  { w: 1024, h: 768, touch: false, label: 'small laptop' },
  { w: 1280, h: 800, touch: false, label: 'laptop' },
  { w: 1920, h: 1080, touch: false, label: 'desktop' },
]
// Every width in the two themes whose shapes differ most (Comic Pop: thick borders, offset shadows);
// the other six themes at phone width, where space is tightest.
const MAIN = 'premium' // the site's one look (the try-out themes were removed on 2026-11-29)
const FULL_THEMES = [MAIN]
const PHONE_THEMES = []

const args = Object.fromEntries((process.argv[2] ?? '').split(';').filter(Boolean).map((a) => (a.includes('=') ? a.split('=') : [a, 'yes'])))
let runs = [] // [theme, size]
for (const t of FULL_THEMES) for (const s of SIZES) runs.push([t, s])
for (const t of PHONE_THEMES) runs.push([t, SIZES[1]])
if (args.quick) runs = SIZES.filter((s) => [320, 768, 1280].includes(s.w)).map((s) => [MAIN, s])
if (args.sizes) runs = runs.filter(([, s]) => args.sizes.split(',').includes(String(s.w)))
if (args.themes) runs = runs.filter(([t]) => args.themes.split(',').includes(t))

const RUN = `resp${Date.now().toString(36)}`
const PASSWORD = 'Str0ng-Pass-2026!'
const ADMIN = `${RUN}-admin@example.com`
const ANN = `${RUN}-ann@example.com`
const FROM = `Pune${RUN}`
const TO = `Goa${RUN}`
const soon = (days, hours = 0) => new Date(Date.now() + days * 86_400_000 + hours * 3_600_000).toISOString()
const indiaDate = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

// ---------------------------------------------------------------------------------------------------
// The measurements, run INSIDE the page. Returns [{ kind, where, extra }].
// ---------------------------------------------------------------------------------------------------
function measure(touch) {
  const vw = document.documentElement.clientWidth
  const found = []
  const styles = new Map()
  const style = (el) => {
    if (!styles.has(el)) styles.set(el, getComputedStyle(el))
    return styles.get(el)
  }
  const name = (e) => e.tagName.toLowerCase() + (e.classList.length ? '.' + [...e.classList].slice(0, 2).join('.') : '')
  const describe = (el) => {
    let anc = el.parentElement
    while (anc && anc !== document.body && !anc.classList.length) anc = anc.parentElement
    const text = (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.textContent || el.getAttribute('alt') || '').trim().replace(/\s+/g, ' ').slice(0, 26)
    return `${anc && anc !== document.body ? name(anc) + ' › ' : ''}${name(el)}${text ? ` "${text}"` : ''}`
  }
  const add = (kind, el, extra = '') => found.push({ kind, where: el ? describe(el) : 'the page', extra })
  // visible to a person: not hidden by any ancestor (display, visibility, opacity, a closed <details>)
  const shown = (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) return false
    if (el.closest('details:not([open])') && !el.closest('summary')) return false
    const r = el.getBoundingClientRect()
    return r.width > 1 && r.height > 1
  }
  // pictures, placeholders, and the honeypot (an anti-bot field hidden from people on purpose)
  const decorative = (el) => !!el.closest('[aria-hidden="true"], .scene, .skeleton, svg *, .honeypot')
  const fixedOrSticky = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) if (['fixed', 'sticky'].includes(style(e).position)) return e
    return null
  }
  const INTERACTIVE = 'a[href], button, input:not([type=hidden]), select, textarea, [role=button], summary'
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
  const all = [...document.body.querySelectorAll('*')].filter((el) => !['SCRIPT', 'STYLE', 'NOSCRIPT', 'BR', 'OPTION'].includes(el.tagName))
  const content = all.filter((el) => (el.matches(INTERACTIVE) || el.tagName === 'IMG' || ownText(el)) && !decorative(el) && shown(el))
  const interactive = content.filter((el) => el.matches(INTERACTIVE))

  // 1. the whole page scrolls sideways
  const sw = document.documentElement.scrollWidth
  if (sw > vw + 1) {
    // name the culprits: the outermost boxes (with or without text) that reach past the screen's edge
    const beyond = (el) => el.getBoundingClientRect().right > vw + 1
    const inScroller = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(style(p).overflowX)) return true
      return false
    }
    const culprits = all.filter((el) => beyond(el) && !decorative(el) && style(el).position !== 'fixed' && !inScroller(el) && !(el.parentElement && el.parentElement !== document.body && beyond(el.parentElement)))
    add('sideways scroll', null, `page is ${sw}px wide on a ${vw}px screen; widest: ${culprits.slice(0, 3).map((el) => `${describe(el)} (${Math.round(el.getBoundingClientRect().right)}px)`).join(', ') || 'unknown'}`)
  }

  // 2. content outside the screen, or cut off by a box that hides overflow (scroll boxes are fine)
  for (const el of content) {
    const r = el.getBoundingClientRect()
    let clipX = null
    let clipY = null
    let scrollX = false
    let scrollY = false
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const cs = style(p)
      if (!clipX && !scrollX) {
        if (/auto|scroll/.test(cs.overflowX)) scrollX = true
        else if (/hidden|clip/.test(cs.overflowX)) clipX = p
      }
      if (!clipY && !scrollY) {
        if (/auto|scroll/.test(cs.overflowY)) scrollY = true
        else if (/hidden|clip/.test(cs.overflowY)) clipY = p
      }
    }
    if (!scrollX) {
      if (clipX && clipX !== document.body) {
        const pr = clipX.getBoundingClientRect()
        if (r.left < pr.left - 1 || r.right > pr.right + 1) add('cut off', el, `sideways, by ${name(clipX)}`)
      } else if (r.right > vw + 1 || r.left < -1) add('off screen', el, `${Math.round(r.left)}→${Math.round(r.right)}px on a ${vw}px screen`)
    }
    if (!scrollY && clipY && clipY !== document.body) {
      const pr = clipY.getBoundingClientRect()
      if (r.top < pr.top - 2 || r.bottom > pr.bottom + 2) add('cut off', el, `top/bottom, by ${name(clipY)}`)
    }
    // text wider than its own box: spilling over (visible) or truncated (hidden, with or without …)
    if (ownText(el) && style(el).display !== 'inline' && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
      const cs = style(el)
      if (cs.textOverflow === 'ellipsis') add('shortened with …', el, `${el.scrollWidth}px of text in ${el.clientWidth}px`)
      else if (/hidden|clip/.test(cs.overflowX)) add('cut off', el, `its own text: ${el.scrollWidth}px in ${el.clientWidth}px`)
      else if (!/auto|scroll/.test(cs.overflowX)) add('text spills out', el, `${el.scrollWidth}px of text in ${el.clientWidth}px`)
    }
  }

  // 3. elements on top of each other (per line box, so wrapped inline text doesn't count as a big rectangle)
  const flow = content.filter((el) => !fixedOrSticky(el))
  const boxes = flow.map((el) => [...el.getClientRects()].filter((r) => r.width > 1 && r.height > 1))
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3
  for (let i = 0; i < flow.length; i++) {
    for (let j = i + 1; j < flow.length; j++) {
      const a = flow[i]
      const b = flow[j]
      if (a.contains(b) || b.contains(a)) continue
      if (a.tagName === 'LABEL' && (a.control === b || a.htmlFor === b.id)) continue
      if (boxes[i].some((ra) => boxes[j].some((rb) => hit(ra, rb)))) add('overlap', a, `with ${describe(b)}`)
    }
  }

  // 4. touch screens: fingers need ~44px targets; inputs under 16px make iPhones zoom in
  if (touch) {
    for (const el of interactive) {
      const cs = style(el)
      const inText = cs.display === 'inline' && el.parentElement && el.parentElement.textContent.trim().length > el.textContent.trim().length + 3
      if (inText) continue // a link inside a sentence: the sentence is the target
      let target = /checkbox|radio/.test(el.type) ? (el.closest('label') ?? el) : el
      // a "stretched link" (an ::after laid over its card): the whole card is the target
      const after = getComputedStyle(el, '::after')
      if (after.content !== 'none' && after.position === 'absolute') {
        for (let p = el; p && p !== document.body; p = p.parentElement) {
          if (style(p).position !== 'static') {
            target = p
            break
          }
        }
      }
      const r = target.getBoundingClientRect()
      if (r.width < 43.5 || r.height < 43.5) add('small tap target', target, `${Math.round(r.width)}×${Math.round(r.height)}px`)
    }
    for (const el of document.querySelectorAll('input, select, textarea')) {
      if (/checkbox|radio|range|hidden|submit|button/.test(el.type) || !shown(el) || decorative(el)) continue
      const size = parseFloat(style(el).fontSize)
      if (size < 16) add('input text under 16px (iPhone zooms in)', el, `${size}px`)
    }
  }

  // 5. tiny text, distorted images
  for (const el of content) {
    if (ownText(el) && parseFloat(style(el).fontSize) < 12) add('tiny text', el, style(el).fontSize)
    if (el.tagName === 'IMG' && el.naturalWidth && style(el).objectFit === 'fill') {
      const r = el.getBoundingClientRect()
      const want = el.naturalWidth / el.naturalHeight
      if (Math.abs(r.width / r.height - want) / want > 0.03) add('distorted image', el, `${Math.round(r.width)}×${Math.round(r.height)}`)
    }
  }

  // 6. fixed things (the 🎨 button) covering a control even when scrolled to the very end
  const fixed = all.filter((el) => style(el).position === 'fixed' && shown(el) && !decorative(el) && el.matches(INTERACTIVE + ', .theme-picker'))
  if (fixed.length) {
    window.scrollTo(0, document.documentElement.scrollHeight)
    for (const f of fixed) {
      const fr = f.getBoundingClientRect()
      for (const el of interactive) {
        if (f.contains(el) || el.contains(f) || fixedOrSticky(el)) continue
        if ([...el.getClientRects()].some((r) => hit(r, fr))) add('covered by a floating button', el, `by ${describe(f)}`)
      }
    }
    window.scrollTo(0, 0)
  }

  const seen = new Set()
  return found.filter((f) => {
    const k = `${f.kind}|${f.where}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

// ---------------------------------------------------------------------------------------------------
const problems = new Map() // `${kind}|${where}` → { kind, where, extra, hits: Set }
const notes = []
const shots = [] // { page, w, theme, file }
function record(found, page, size, theme) {
  for (const f of found) {
    const k = `${f.kind}|${f.where}`
    if (!problems.has(k)) problems.set(k, { ...f, hits: new Set() })
    problems.get(k).hits.add(`${page} @ ${size.w}${theme === MAIN ? '' : ` (${theme})`}`)
  }
}

async function register(email) {
  const res = await fetch(`${API}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) })
  if (res.status !== 201) throw new Error(`register ${email}: ${res.status} ${await res.text()}`)
}
await register(ADMIN)
await register(ANN)
await new Promise((resolve, reject) => {
  const p = spawn(process.execPath, ['--env-file-if-exists=.env', '--env-file-if-exists=.env.test', 'scripts/set-role.js', ADMIN, 'admin'], { cwd: join(HERE, '..', 'server'), stdio: 'ignore' })
  p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`set-role exited ${code}`))))
})

const b = await openBrowser(join(OUT, 'profile'))
const { send, evaluate, waitFor, fill, apiCall } = b

const READY = "(document.querySelector('.navbar') || document.querySelector('.console') || document.querySelector('.coming-soon__card')) && document.readyState === 'complete' && !document.querySelector('.skeleton') && !document.querySelector('.wsr-overlay')"
async function go(path, ready = READY) {
  await send('Page.navigate', { url: WEB + path })
  if (!(await waitFor(ready, 20000))) notes.push(`slow or never ready: ${path}`)
  await sleep(550) // the page's fade-in
}
async function login(email) {
  await send('Network.clearBrowserCookies')
  await go('/login')
  if (!(await waitFor("document.querySelector('#email')", 60000))) throw new Error('the login form never appeared')
  await fill('#email', email)
  await fill('#password', PASSWORD)
  await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Log in').click()")
  await waitFor("location.pathname !== '/login'")
  await sleep(500)
}
async function setSize(size) {
  await send('Emulation.setDeviceMetricsOverride', { width: size.w, height: size.h, deviceScaleFactor: 1, mobile: size.touch })
  await send('Emulation.setTouchEmulationEnabled', size.touch ? { enabled: true, maxTouchPoints: 5 } : { enabled: false })
}
async function shoot(file) {
  const { cssContentSize } = await send('Page.getLayoutMetrics')
  const img = await send('Page.captureScreenshot', { format: 'jpeg', quality: 55, captureBeyondViewport: true, clip: { x: 0, y: 0, width: cssContentSize.width, height: Math.min(cssContentSize.height, 3000), scale: 1 } })
  writeFileSync(join(OUT, 'shots', file), Buffer.from(img.data, 'base64'))
}

let exitCode = 0
try {
  // ---------- sample data: as the admin
  await login(ADMIN)
  const ev = await apiCall('POST', '/admin/events', { name: `${RUN} Indie Night`, totalTickets: 120, saleStartsAt: new Date(Date.now() - 60_000).toISOString(), pricePaise: 49_900 })
  await apiCall('POST', '/admin/events', { name: `${RUN} Jazz Evening with a rather long name for small screens`, totalTickets: 80, saleStartsAt: soon(2), pricePaise: 79_900 })
  const eventId = ev.body.event.id
  const t1 = await apiCall('POST', '/admin/bus/trips', { operator: 'Shivneri Travels', busNumber: 'MH12 AB 1234', from: FROM, to: TO, departsAt: soon(3), arrivesAt: soon(3, 4), farePaise: 65_000, rows: 8, seatColumns: 'ABCD' })
  const t2 = await apiCall('POST', '/admin/bus/trips', { operator: 'Neeta Volvo', busNumber: 'MH14 XY 9876', from: FROM, to: TO, departsAt: soon(3, 5), arrivesAt: soon(3, 10), farePaise: 89_000, rows: 10, seatColumns: 'ABC' })
  const t4 = await apiCall('POST', '/admin/bus/trips', { operator: 'Cancel Me Travels', busNumber: 'MH01 CX 1111', from: FROM, to: TO, departsAt: soon(4), arrivesAt: soon(4, 6), farePaise: 50_000, rows: 4, seatColumns: 'ABCD' })
  // a sleeper bus with two decks (lower L…, upper U…), 2 + 1 berths
  const t3 = await apiCall('POST', '/admin/bus/trips', { operator: 'VRL Sleeper', busNumber: 'KA01 SL 4321', from: FROM, to: TO, departsAt: soon(3, 8), arrivesAt: soon(3, 18), farePaise: 129_900, rows: 6, seatColumns: 'ABC', berthType: 'sleeper', decks: 2 })
  const train = await apiCall('POST', '/admin/train/trips', { trainNumber: '12123', trainName: 'Deccan Queen', from: FROM, to: TO, departsAt: soon(3), arrivesAt: soon(3, 3), classes: [{ code: '3A', farePaise: 190_000, coaches: 2, berthsPerCoach: 64 }, { code: 'SL', farePaise: 75_000, coaches: 3, berthsPerCoach: 72 }, { code: 'CC', farePaise: 95_000, coaches: 1, berthsPerCoach: 4 }] })

  // ---------- the customer's things: a held event order, a paid bus ticket, a bus + a train waiting for passengers
  await login(ANN)
  const hold = await apiCall('POST', `/events/${eventId}/holds`, { quantity: 2 })
  const order = await apiCall('POST', '/orders', { holdId: hold.body.hold.id }, crypto.randomUUID())
  const paid = await apiCall('POST', `/bus/trips/${t2.body.trip.id}/holds`, { seats: ['2A', '2B'] }, crypto.randomUUID())
  await apiCall('POST', `/bus/bookings/${paid.body.booking.id}/confirm`, { passengers: [{ seat: '2A', name: 'Ann Sharma', age: 30, gender: 'female' }, { seat: '2B', name: 'Ravi Sharma', age: 33, gender: 'male' }] })
  await apiCall('POST', `/bus/bookings/${paid.body.booking.id}/pay/fake`, { outcome: 'success' })
  const busHeld = await apiCall('POST', `/bus/trips/${t1.body.trip.id}/holds`, { seats: ['1A', '1B'] }, crypto.randomUUID())
  // the sleeper bus: a paid booking (a woman on the lower deck, a man upstairs), then an unpaid hold
  const sleeperPaid = await apiCall('POST', `/bus/trips/${t3.body.trip.id}/holds`, { seats: ['L1A', 'U2C'] }, crypto.randomUUID())
  await apiCall('POST', `/bus/bookings/${sleeperPaid.body.booking.id}/confirm`, { passengers: [{ seat: 'L1A', name: 'Ann Sharma', age: 30, gender: 'female' }, { seat: 'U2C', name: 'Ravi Sharma', age: 33, gender: 'male' }] })
  await apiCall('POST', `/bus/bookings/${sleeperPaid.body.booking.id}/pay/fake`, { outcome: 'success' })
  await sleep(1200)
  await apiCall('POST', `/bus/trips/${t3.body.trip.id}/holds`, { seats: ['L2B'] }, crypto.randomUUID())
  const trainHeld = await apiCall('POST', `/train/trips/${train.body.trip.id}/holds`, { classCode: 'SL', travellers: 2 }, crypto.randomUUID())
  const sup = await apiCall('POST', '/support/requests', { kind: 'question', message: 'Can I change the name on my ticket after paying? Asking for my brother.' })
  const supId = sup.body?.request?.id ?? sup.body?.id
  await sleep(1200)
  const date = indiaDate(soon(3))
  const COMING_SOON = "document.querySelector('.coming-soon__card') && document.readyState === 'complete'"

  const groups = [
    {
      who: ANN,
      pages: [
        ['home', '/'],
        ['events', '/events'],
        ['event', `/events/${eventId}`],
        ['checkout', `/checkout/${order.body.order.id}`],
        ['train', '/book/train'],
        ['train-results', `/book/train?from=${FROM}&to=${TO}&date=${date}`],
        ['bus-results', `/book/bus?from=${FROM}&to=${TO}&date=${date}`],
        ['bus-seats', `/book/bus/trips/${t1.body.trip.id}`],
        ['bus-sleeper', `/book/bus/trips/${t3.body.trip.id}`],
        ['bus-passengers', `/book/bus/bookings/${busHeld.body.booking.id}`],
        ['train-passengers', `/book/train/bookings/${trainHeld.body.booking.id}`],
        ['bus-ticket', `/book/bus/bookings/${paid.body.booking.id}`],
        ['my-bookings', '/orders'],
        ['account', '/account'],
        ['help', '/support'],
        ...(supId ? [['support-request', `/support/${supId}`]] : []),
        ['movie-soon', '/book/movie', COMING_SOON],
        ['flight-soon', '/book/flight', COMING_SOON],
      ],
    },
    {
      who: ADMIN,
      pages: [
        ['admin-overview', '/admin'],
        ['admin-events', '/admin/events'],
        ['admin-event', `/admin/events/${eventId}`],
        ['admin-bus', '/admin/bus'],
        ['admin-train', '/admin/train'],
        ['admin-bus-add', '/admin/bus?add=1'], // the add forms (with the fare limit hints)
        ['admin-train-add', '/admin/train?add=1'],
        ['admin-bus-trip', `/admin/bus/trips/${t2.body.trip.id}`],
        ['admin-train-trip', `/admin/train/trips/${train.body.trip.id}`],
        ['admin-support', '/admin/support'],
        ['admin-refunds', '/admin/refunds'],
        ['admin-restrictions', '/admin/restrictions'],
        ['admin-users', '/admin/users'],
        ['admin-system', '/admin/system'],
        ['admin-audit', '/admin/audit'],
      ],
    },
    {
      who: null,
      pages: [
        ['login', '/login'],
        ['register', '/register'],
        ['forgot-password', '/forgot-password'],
        ['reset-password', '/reset-password?token=not-a-real-token'],
        ['not-found', '/no-such-page'],
      ],
    },
  ]
  const onlyPages = args.pages ? args.pages.split(',') : null
  let checked = 0
  for (const group of groups) {
    if (group.who) await login(group.who)
    else {
      await send('Network.clearBrowserCookies')
      await go('/login')
    }
    for (const [theme, size] of runs) {
      await setSize(size)
      // the emulated device must report what a real one does, or the touch-only CSS is never checked
      const media = await evaluate("[matchMedia('(pointer: coarse)').matches, matchMedia('(hover: hover)').matches]")
      if (media[0] !== size.touch || media[1] === size.touch) notes.push(`emulation: at ${size.w}px pointer:coarse=${media[0]}, hover:hover=${media[1]}`)
      for (const [page, path, ready] of group.pages) {
        if (onlyPages && !onlyPages.includes(page)) continue
        // one page that hangs or breaks is reported and the run goes on (it once froze a whole run)
        try {
          await go(path, ready)
          record(await evaluate(`(${measure.toString()})(${size.touch})`), page, size, theme)
          checked++
          {
            const file = `${page}--${size.w}${theme === MAIN ? '' : `--${theme}`}.jpg`
            await shoot(file)
            shots.push({ page, w: size.w, theme, file })
          }
        } catch (err) {
          record([{ kind: 'page failed to load or measure', where: page, extra: err.message }], page, size, theme)
          await send('Page.stopLoading', {}, 10_000).catch(() => {})
        }
      }
    }

    // ---------- "Log in to book" returns the user to where they left off (not /)
    {
      const returnProblem = (msg) => problems.set(`login-return|${msg}`, { kind: 'login return', where: msg, extra: '', hits: new Set(['train-results @ 1280']) })
      const target = `/book/train?from=${encodeURIComponent(FROM)}&to=${encodeURIComponent(TO)}&date=${date}`
      await send('Network.clearBrowserCookies')
      await go(target)
      if (!(await waitFor("document.querySelector('a.class-row__book[href=\"/login\"]')", 15000))) {
        returnProblem('missing "Log in to book" link while signed out')
      } else {
        await evaluate("document.querySelector('a.class-row__book[href=\"/login\"]').click()")
        if (!(await waitFor("location.pathname === '/login' && document.querySelector('#email')", 15000))) {
          returnProblem('clicking "Log in to book" did not open /login')
        } else {
          await fill('#email', BUYER)
          await fill('#password', PASSWORD)
          await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Log in').click()")
          if (!(await waitFor("location.pathname !== '/login'", 15000))) {
            returnProblem('logging in stayed on /login')
          } else {
            await sleep(200)
            const landed = await evaluate('location.pathname + location.search')
            if (landed !== target) returnProblem(`after login landed on ${landed} (expected ${target})`)
          }
        }
      }
    }
  }

  // ---------- the phone menu: opens, shows every link on screen, closes on Escape / a tap outside / a link
  if (!onlyPages) {
    await login(ANN)
    await setSize(SIZES[1])
    await go('/')
    const toggle = "document.querySelector('.navbar__toggle')"
    const isOpen = `${toggle}.getAttribute('aria-expanded') === 'true'`
    const menu = (msg) => problems.set(`menu|${msg}`, { kind: 'phone menu', where: msg, extra: '', hits: new Set(['home @ 375']) })
    if (!(await evaluate(`!!${toggle} && getComputedStyle(${toggle}).display !== 'none'`))) menu('no ☰ button at 375px')
    else {
      await evaluate(`${toggle}.click()`)
      await sleep(350)
      if (!(await evaluate(isOpen))) menu('☰ does not open the menu')
      const off = await evaluate("[...document.querySelectorAll('#main-nav a, #main-nav button')].filter((a) => { const r = a.getBoundingClientRect(); return r.width < 1 || r.right > innerWidth || r.bottom > innerHeight }).map((a) => a.textContent.trim())")
      if (off.length) menu(`menu items hidden or off screen: ${off.join(', ')}`)
      await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))")
      await sleep(250)
      if (await evaluate(isOpen)) menu('Escape does not close the menu')
      if (!(await evaluate(isOpen))) await evaluate(`${toggle}.click()`)
      await sleep(250)
      await evaluate("document.querySelector('main').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.querySelector('main').click()")
      await sleep(250)
      if (await evaluate(isOpen)) menu('a tap outside does not close the menu')
      if (!(await evaluate(isOpen))) await evaluate(`${toggle}.click()`)
      await sleep(250)
      await evaluate("[...document.querySelectorAll('#main-nav a')].find((a) => a.textContent.trim() === 'Events').click()")
      await sleep(600)
      if (await evaluate(isOpen)) menu('choosing a link does not close the menu')
      // the phone menu's Account group: the account pages and Log out
      const group = await evaluate(`${toggle}.click(), new Promise((r) => setTimeout(() => r([...document.querySelectorAll('.navbar__account-group a, .navbar__account-group button')].map((a) => a.textContent.trim())), 300))`)
      for (const want of ['Account & devices', 'Help & requests', 'Log out']) if (!group.includes(want)) menu(`the phone menu has no "${want}" (it has: ${group.join(', ')})`)
    }

    // ---------- the account menu (laptops): opens, shows the account pages and Log out, closes on Escape / a tap outside
    await setSize(SIZES[4])
    await go('/')
    const accountMenu = (msg) => problems.set(`account|${msg}`, { kind: 'account menu', where: msg, extra: '', hits: new Set(['home @ 1280']) })
    const btn = "document.querySelector('.account-menu__button')"
    const expanded = `${btn}?.getAttribute('aria-expanded') === 'true'`
    if (!(await evaluate(`!!${btn} && ${btn}.checkVisibility()`))) accountMenu('no account menu button at 1280px')
    else {
      await evaluate(`${btn}.click()`)
      await sleep(300)
      const panel = await evaluate("(() => { const p = document.querySelector('.account-menu__panel'); if (!p) return null; const r = p.getBoundingClientRect(); return { inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, items: [...p.querySelectorAll('a, button')].map((a) => a.textContent.trim()), email: p.textContent.includes('@') } })()")
      if (!panel) accountMenu('the account button does not open a panel')
      else {
        if (!panel.inside) accountMenu('the account panel goes off the screen')
        if (!panel.email) accountMenu('the account panel does not say who is signed in')
        for (const want of ['My bookings', 'Account & devices', 'Help & requests', 'Log out']) if (!panel.items.includes(want)) accountMenu(`the account panel has no "${want}"`)
      }
      await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))")
      await sleep(250)
      if (await evaluate(expanded)) accountMenu('Escape does not close the account menu')
      else if (!(await evaluate(`document.activeElement === ${btn}`))) accountMenu('after Escape the keyboard focus is not back on the account button')
      await evaluate(`${btn}.click()`)
      await sleep(250)
      await evaluate("document.querySelector('main').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))")
      await sleep(250)
      if (await evaluate(expanded)) accountMenu('a tap outside does not close the account menu')
    }

    // ---------- back links: opened directly (like a shared link or a refresh, so no browser history), each
    // inner page's back link must lead to the search results for that trip's route and day
    const backLink = (msg, page) => problems.set(`back|${msg}`, { kind: 'back link', where: msg, extra: '', hits: new Set([`${page} @ 1280`]) })
    const wantResults = (kind) => `/book/${kind}?${new URLSearchParams({ from: FROM, to: TO, date })}`
    for (const [page, path, kind] of [
      ['bus-seats', `/book/bus/trips/${t1.body.trip.id}`, 'bus'],
      ['bus-passengers', `/book/bus/bookings/${busHeld.body.booking.id}`, 'bus'],
      ['train-passengers', `/book/train/bookings/${trainHeld.body.booking.id}`, 'train'],
    ]) {
      await go(path)
      const href = await evaluate("document.querySelector('.back-link a')?.getAttribute('href') ?? null")
      if (href === null) backLink('no back link at the top', page)
      else if (href !== wantResults(kind)) backLink(`goes to ${href}, not the results for this trip (${wantResults(kind)})`, page)
      else {
        await evaluate("document.querySelector('.back-link a').click()")
        const shown = await waitFor("document.querySelector('.trip-card')", 15000)
        if (!shown) backLink('following it does not show the trip in the results', page)
      }
    }

    // ---------- the From / To suggestions (CitySearch): a train found by its name, picked with the keyboard on a
    // small phone (the list stays on screen, options finger-sized); a route picked with a click on a laptop;
    // Escape and a tap outside close the list. The rules themselves are tested in citySuggestions.test.js.
    {
      const suggestProblem = (msg, size) => problems.set(`suggest|${msg}`, { kind: 'search suggestions', where: msg, extra: '', hits: new Set([`train @ ${size}`]) })
      const list = "document.querySelector('#from-suggestions')"
      const key = (k) => evaluate(`document.querySelector('#from').dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true }))`)
      const places = () => evaluate("[document.querySelector('#from').value, document.querySelector('#to').value]")

      await setSize(SIZES[0])
      await go('/book/train')
      await evaluate("document.querySelector('#from').focus()")
      if (await evaluate(`!!${list}`)) suggestProblem('suggestions opened before typing in the box', 320)
      await fill('#from', 'deccan')
      if (!(await waitFor(`${list} && ${list}.textContent.includes('12123 Deccan Queen')`, 15000))) suggestProblem('typing "deccan" does not suggest the train 12123 Deccan Queen', 320)
      else {
        const box = await evaluate(`(() => { const r = ${list}.getBoundingClientRect(); const small = [...${list}.querySelectorAll('[role=option]')].filter((o) => o.getBoundingClientRect().height < 44).length; return { inside: r.left >= 0 && r.right <= innerWidth, small, expanded: document.querySelector('#from').getAttribute('aria-expanded') } })()`)
        if (!box.inside) suggestProblem('the suggestion list goes off the screen', 320)
        if (box.small) suggestProblem(`${box.small} suggestions are shorter than 44px (too small for a finger)`, 320)
        if (box.expanded !== 'true') suggestProblem('the box does not say it is open (aria-expanded)', 320)
        // the train for this run is the one on its own route: move to it with ↓ and pick it with Enter
        const index = await evaluate(`[...${list}.querySelectorAll('[role=option]')].findIndex((o) => o.textContent.includes(${JSON.stringify(`${FROM} → ${TO}`)}))`)
        if (index < 0) suggestProblem("the train's suggestion does not show its route", 320)
        else {
          for (let i = 0; i <= index; i++) await key('ArrowDown')
          await sleep(100)
          await key('Enter')
          await sleep(200)
          const [from, to] = await places()
          if (from !== FROM || to !== TO) suggestProblem(`choosing the train with ↓ and Enter filled From "${from}", To "${to}" (want ${FROM} → ${TO})`, 320)
          if (await evaluate(`!!${list}`)) suggestProblem('the list stays open after choosing', 320)
        }
      }

      await setSize(SIZES[4])
      await go('/book/train')
      await evaluate("document.querySelector('#from').focus()")
      await fill('#from', FROM)
      if (!(await waitFor(`${list} && ${list}.textContent.includes(${JSON.stringify(`${FROM} → ${TO}`)})`, 15000))) suggestProblem(`typing the city does not suggest its route ${FROM} → ${TO}`, 1280)
      else {
        if (!(await evaluate(`${list}.textContent.includes('12123 Deccan Queen')`))) suggestProblem("the route's suggestion does not name its train", 1280)
        await key('Escape')
        await sleep(150)
        if (await evaluate(`!!${list}`)) suggestProblem('Escape does not close the suggestions', 1280)
        // typing the same text again is no change for React: clear the box first, so the list really reopens
        const reopen = async () => {
          await fill('#from', '')
          await fill('#from', FROM)
          return waitFor(`${list} && ${list}.textContent.includes(${JSON.stringify(`${FROM} → ${TO}`)})`, 5000)
        }
        if (!(await reopen())) suggestProblem('typing again does not reopen the suggestions', 1280)
        else {
          await evaluate("document.querySelector('main').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))")
          await sleep(150)
          if (await evaluate(`!!${list}`)) suggestProblem('a tap outside does not close the suggestions', 1280)
        }
        if (await reopen()) {
          await evaluate(`[...${list}.querySelectorAll('[role=option]')].find((o) => o.textContent.includes(${JSON.stringify(`${FROM} → ${TO}`)})).click()`)
          await sleep(200)
          const [from, to] = await places()
          if (from !== FROM || to !== TO) suggestProblem(`clicking the route filled From "${from}", To "${to}"`, 1280)
        }
      }
    }

    // ---------- "Log in to book" returns the user to where they left off (not /)
    {
      const returnProblem = (msg) => problems.set(`login-return|${msg}`, { kind: 'login return', where: msg, extra: '', hits: new Set(['train-results @ 1280']) })
      const target = `/book/train?from=${encodeURIComponent(FROM)}&to=${encodeURIComponent(TO)}&date=${date}`
      await send('Network.clearBrowserCookies')
      await go(target)
      if (!(await waitFor("document.querySelector('a.class-row__book[href=\"/login\"]')", 15000))) {
        returnProblem('missing "Log in to book" link while signed out')
      } else {
        await evaluate("document.querySelector('a.class-row__book[href=\"/login\"]').click()")
        if (!(await waitFor("location.pathname === '/login' && document.querySelector('#email')", 15000))) {
          returnProblem('clicking "Log in to book" did not open /login')
        } else {
          await fill('#email', BUYER)
          await fill('#password', PASSWORD)
          await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Log in').click()")
          if (!(await waitFor("location.pathname !== '/login'", 15000))) {
            returnProblem('logging in stayed on /login')
          } else {
            await sleep(200)
            const landed = await evaluate('location.pathname + location.search')
            if (landed !== target) returnProblem(`after login landed on ${landed} (expected ${target})`)
          }
        }
      }
    }

    // ---------- upcoming trips before any search on /book/train and /book/bus
    {
      const upcomingProblem = (msg, page) => problems.set(`upcoming|${page}|${msg}`, { kind: 'upcoming trips', where: msg, extra: '', hits: new Set([`${page} @ 1280`]) })
      for (const [page, heading] of [
        ['/book/train', 'Upcoming trains'],
        ['/book/bus', 'Upcoming buses'],
      ]) {
        await go(page)
        if (!(await waitFor(`document.querySelector('.trip-results__title')?.textContent.includes('${heading}')`, 15000))) {
          upcomingProblem(`does not show "${heading}" before searching`, page)
        } else {
          const state = await evaluate("({ days: document.querySelectorAll('.trip-day__title').length, cards: document.querySelectorAll('.trip-card').length })")
          if (!state.days) upcomingProblem('missing day group headings', page)
          if (!state.cards) upcomingProblem('no upcoming trip cards rendered', page)
        }
      }
    }

    // ---------- "Log in to book" returns the user to where they left off (not /)
    {
      const returnProblem = (msg) => problems.set(`login-return|${msg}`, { kind: 'login return', where: msg, extra: '', hits: new Set(['train-results @ 1280']) })
      const target = `/book/train?from=${encodeURIComponent(FROM)}&to=${encodeURIComponent(TO)}&date=${date}`
      await send('Network.clearBrowserCookies')
      await go(target)
      if (!(await waitFor("document.querySelector('a.class-row__book[href=\"/login\"]')", 15000))) {
        returnProblem('missing "Log in to book" link while signed out')
      } else {
        await evaluate("document.querySelector('a.class-row__book[href=\"/login\"]').click()")
        if (!(await waitFor("location.pathname === '/login' && document.querySelector('#email')", 15000))) {
          returnProblem('clicking "Log in to book" did not open /login')
        } else {
          await fill('#email', BUYER)
          await fill('#password', PASSWORD)
          await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Log in').click()")
          if (!(await waitFor("location.pathname !== '/login'", 15000))) {
            returnProblem('logging in stayed on /login')
          } else {
            await sleep(200)
            const landed = await evaluate('location.pathname + location.search')
            if (landed !== target) returnProblem(`after login landed on ${landed} (expected ${target})`)
          }
        }
      }
    }

    // ---------- the admin console: admins never see the booking side; they land on the Overview
    await login(ADMIN)
    const consoleProblem = (msg, page) => problems.set(`console|${msg}`, { kind: 'admin console', where: msg, extra: '', hits: new Set([`${page} @ 1280`]) })
    for (const path of ['/', '/events', `/events/${eventId}`, '/book/train', `/book/bus/trips/${t1.body.trip.id}`, '/orders', '/support']) {
      await go(path)
      const where = await evaluate('location.pathname')
      if (where !== '/admin') consoleProblem(`an admin opening ${path} stays on ${where} (expected the Overview, /admin)`, path)
    }
    await go('/admin')
    const shell = await evaluate("({ console: !!document.querySelector('.console__sidebar'), navbar: !!document.querySelector('.navbar'), booking: !!document.querySelector('.home-search, .category-card, .trip-search') })")
    if (!shell.console) consoleProblem('the Overview has no console sidebar', '/admin')
    if (shell.navbar) consoleProblem('the customer navbar shows in the console', '/admin')
    if (shell.booking) consoleProblem('booking parts show in the console', '/admin')
    await go('/account')
    if ((await evaluate('location.pathname')) !== '/account') consoleProblem('an admin cannot open their account page', '/account')

    await login(ADMIN)
    // ---------- the admin cancels a trip through its page (the server's rules are tested in admin-trips.test.js)
    {
      const cancelProblem = (msg) => problems.set(`cancel|${msg}`, { kind: 'admin: cancel a trip', where: msg, extra: '', hits: new Set(['admin-bus-trip @ 1280']) })
      await go(`/admin/bus/trips/${t4.body.trip.id}`)
      if (!(await waitFor("document.querySelector('#cancel-reason')", 15000))) cancelProblem('no cancel form on an upcoming trip')
      else {
        await fill('#cancel-reason', 'The bus broke down')
        await evaluate("document.querySelector('.danger-zone button[type=submit]').click()") // the confirm() dialog answers yes (see the browser setup)
        if (!(await waitFor("[...document.querySelectorAll('.pill')].some((p) => p.textContent === 'Cancelled')", 15000))) cancelProblem('the page does not show the trip as cancelled')
        else if (await evaluate("!!document.querySelector('#cancel-reason')")) cancelProblem('the cancel form is still there after cancelling')
        const reasonShown = await evaluate("document.body.innerText.includes('The bus broke down')")
        if (!reasonShown) cancelProblem('the reason is not shown')
      }
    }

    // ---------- saved travellers: give passengers with "Remember" ticked; the next booking offers them; the account lists them
    await login(ANN)
    const travellerProblem = (msg, page) => problems.set(`travellers|${msg}`, { kind: 'saved travellers', where: msg, extra: '', hits: new Set([`${page} @ 1280`]) })
    await go(`/book/bus/bookings/${busHeld.body.booking.id}`)
    if (!(await waitFor("document.querySelector('#p0-name')", 15000))) travellerProblem('no passenger form', 'bus-passengers')
    else {
      for (const [i, p] of [['0', { name: 'Ann Sharma', age: 30, gender: 'female' }], ['1', { name: 'Ravi Sharma', age: 33, gender: 'male' }]]) {
        await fill(`#p${i}-name`, p.name)
        await fill(`#p${i}-age`, p.age)
        await fill(`#p${i}-gender`, p.gender)
      }
      const ticked = await evaluate("document.querySelector('.remember-travellers input')?.checked")
      if (!ticked) travellerProblem('"Remember these travellers" is not ticked by default', 'bus-passengers')
      await evaluate("document.querySelector('.passenger-form button[type=submit]').click()")
      if (!(await waitFor("!document.querySelector('#p0-name')", 15000))) travellerProblem('the passenger details were not accepted', 'bus-passengers')
      await sleep(800) // the save runs after the details are accepted
      await go(`/book/train/bookings/${trainHeld.body.booking.id}`)
      const chips = (await waitFor("document.querySelectorAll('.saved-chip').length >= 2", 10000)) ? await evaluate("[...document.querySelectorAll('.saved-chip__name')].map((c) => c.textContent)") : []
      if (!chips.includes('Ann Sharma') || !chips.includes('Ravi Sharma')) travellerProblem(`the next booking does not offer the saved travellers (offers: ${chips.join(', ') || 'none'})`, 'train-passengers')
      else {
        await evaluate("[...document.querySelectorAll('.saved-chip')].find((c) => c.textContent.includes('Ravi Sharma')).click()")
        await sleep(200)
        const row = await evaluate("({ name: document.querySelector('#p0-name').value, age: document.querySelector('#p0-age').value, gender: document.querySelector('#p0-gender').value })")
        if (row.name !== 'Ravi Sharma' || row.age !== '33' || row.gender !== 'male') travellerProblem(`tapping a saved traveller fills the form wrongly (${JSON.stringify(row)})`, 'train-passengers')
        if (await evaluate("[...document.querySelectorAll('.saved-chip__name')].some((c) => c.textContent === 'Ravi Sharma')")) travellerProblem('a traveller already in the form is still offered', 'train-passengers')
      }
      await go('/account')
      const listed = await evaluate("[...document.querySelectorAll('.traveller-row strong')].map((s) => s.textContent)")
      if (!listed.includes('Ann Sharma') || !listed.includes('Ravi Sharma')) travellerProblem(`the account page does not list them (lists: ${listed.join(', ') || 'none'})`, 'account')
    }
    await send('Emulation.clearDeviceMetricsOverride')
  }

  // ---------- the report
  const list = [...problems.values()].sort((a, b) => a.kind.localeCompare(b.kind) || b.hits.size - a.hits.size)
  const INFO = new Set(['shortened with …']) // deliberate (long emails in the navbar chip): listed, not counted
  const real = list.filter((p) => !INFO.has(p.kind))
  const byKind = {}
  for (const p of real) byKind[p.kind] = (byKind[p.kind] ?? 0) + 1
  const md = [
    `# Responsive check: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    '',
    `${checked} page views (${[...new Set(runs.map(([t]) => t))].join(', ')} at ${[...new Set(runs.map(([, s]) => s.w))].join(' / ')} px). **${real.length} problems**${real.length ? ': ' + Object.entries(byKind).map(([k, n]) => `${k} ${n}`).join(', ') : ''}.`,
    '',
    ...notes.map((n) => `- note: ${n}`),
    '',
  ]
  let kind = ''
  for (const p of list) {
    if (p.kind !== kind) {
      kind = p.kind
      md.push('', `## ${kind}${INFO.has(kind) ? ' (deliberate, for information)' : ''}`, '', '| Where | Detail | Seen on |', '|---|---|---|')
    }
    const hits = [...p.hits]
    md.push(`| \`${p.where.replace(/\|/g, '/')}\` | ${p.extra.replace(/\|/g, '/')} | ${hits.slice(0, 6).join(', ')}${hits.length > 6 ? ` … +${hits.length - 6}` : ''} |`)
  }
  writeFileSync(join(OUT, 'report.md'), md.join('\n'))
  writeFileSync(join(OUT, 'report.json'), JSON.stringify(list.map((p) => ({ ...p, hits: [...p.hits] })), null, 2))

  // a board of the screenshots: one row per page, one column per width
  const pagesShot = [...new Set(shots.map((s) => s.page))]
  const widths = [...new Set(shots.filter((s) => s.theme === MAIN).map((s) => s.w))]
  const cell = (s) => (s ? `<a href="shots/${s.file}" target="_blank"><img loading="lazy" src="shots/${s.file}"></a>` : '<span></span>')
  writeFileSync(
    join(OUT, 'board.html'),
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Responsive Board</title>
<style>body{margin:0;font-family:system-ui,sans-serif;background:#f1f5f9;color:#1e293b}h1{margin:20px 24px 4px}p{margin:0 24px 16px;color:#64748b}
table{border-collapse:separate;border-spacing:10px;margin:0 14px}th{font-size:.8rem;color:#64748b;text-align:left;vertical-align:top}td{vertical-align:top;background:#fff;border-radius:8px;padding:6px}
img{display:block;max-height:420px;max-width:260px;border:1px solid #e2e8f0;border-radius:4px}</style>
<h1>Responsive board</h1><p>${real.length} problems (see report.md). Click a picture for the full page.</p>
<table><tr><th></th>${widths.map((w) => `<th>${w}px · ${SIZES.find((s) => s.w === w).label}</th>`).join('')}${shots.some((s) => s.theme === 'comic-pop') ? '<th>375 Comic Pop</th>' : ''}</tr>
${pagesShot
  .map(
    (p) =>
      `<tr><th>${p}</th>${widths.map((w) => `<td>${cell(shots.find((s) => s.page === p && s.w === w && s.theme === MAIN))}</td>`).join('')}${shots.some((s) => s.theme === 'comic-pop') ? `<td>${cell(shots.find((s) => s.page === p && s.w === 375 && s.theme === 'comic-pop'))}</td>` : ''}</tr>`,
  )
  .join('\n')}
</table>`,
  )
  console.log(`${checked} page views · ${real.length} problems${real.length ? ' (' + Object.entries(byKind).map(([k, n]) => `${k}: ${n}`).join(', ') + ')' : ''}`)
  console.log(`report: ${join(OUT, 'report.md')}`)
  if (notes.length) console.log(notes.join('\n'))
  exitCode = real.length ? 1 : 0
} catch (err) {
  console.error(`ERROR: ${err.stack ?? err.message}`)
  exitCode = 2
} finally {
  await testSql(`BEGIN;
    DELETE FROM refunds WHERE booking_kind='bus' AND booking_id IN (SELECT b.id FROM bus_bookings b JOIN bus_trips t ON t.id=b.trip_id WHERE t.origin = '${FROM}');
    DELETE FROM bus_trips WHERE origin = '${FROM}'; DELETE FROM train_trips WHERE origin = '${FROM}';
    DELETE FROM sold_tickets WHERE event_id IN (SELECT id FROM events WHERE name LIKE '${RUN}%');
    DELETE FROM orders WHERE event_id IN (SELECT id FROM events WHERE name LIKE '${RUN}%');
    DELETE FROM support_requests WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${RUN}-%');
    DELETE FROM events WHERE name LIKE '${RUN}%';
    UPDATE users SET role='user' WHERE email LIKE '${RUN}-%'; DELETE FROM users WHERE email LIKE '${RUN}-%'; COMMIT;`)
  await b.close()
  process.exit(exitCode)
}
