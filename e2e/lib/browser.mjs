// A tiny headless-Chrome driver over the DevTools protocol (Node's built-in WebSocket: no Puppeteer to install).
// Used by the browser checks in e2e/ against the TEST stack (run-test-stack.ps1).
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'

export const WEB = 'http://localhost:5199'
export const API = 'http://localhost:5099'
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'

export async function openBrowser(profileDir, port = 9335) {
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`, '--window-size=1366,900', '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' })
  let wsUrl
  for (let i = 0; i < 50 && !wsUrl; i++) {
    await sleep(200)
    try {
      wsUrl = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl
    } catch {
      // Chrome is still starting
    }
  }
  if (!wsUrl) throw new Error(`Chrome did not start (set CHROME_PATH if it is not at ${CHROME})`)
  const ws = new WebSocket(wsUrl)
  await new Promise((r) => ws.addEventListener('open', r))
  let id = 0
  const pending = new Map()
  ws.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data)
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id)
      pending.delete(msg.id)
      clearTimeout(p.timer)
      if (msg.error) p.reject(new Error(msg.error.message))
      else p.resolve(msg.result)
    }
    // a dialog (alert / confirm / prompt) would block the page, and every later call, forever
    if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } }))
  })
  // Every call has a time limit: a page that stops answering fails that call instead of freezing the run.
  const send = (method, params = {}, timeoutMs = 60_000) =>
    new Promise((resolve, reject) => {
      const i = ++id
      const timer = setTimeout(() => {
        pending.delete(i)
        reject(new Error(`${method} got no answer in ${timeoutMs / 1000} s`))
      }, timeoutMs)
      pending.set(i, { resolve, reject, timer })
      ws.send(JSON.stringify({ id: i, method, params }))
    })
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'evaluate failed')
    return r.result.value
  }
  async function waitFor(condition, ms = 15000) {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (await evaluate(`(() => { try { return !!(${condition}) } catch { return false } })()`)) return true
      await sleep(100)
    }
    return false
  }
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.confirm = () => true;' })

  // Sets an input's value the way React notices it.
  const fill = (selector, value) =>
    evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)});
      const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(String(value))});
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`)
  // An API call from inside the page (uses the page's login cookie).
  const apiCall = (method, path, body, idempotencyKey) =>
    evaluate(`fetch('/api${path}', { method: '${method}', headers: { 'Content-Type': 'application/json'${idempotencyKey ? `, 'Idempotency-Key': '${idempotencyKey}'` : ''} }, body: ${body ? `JSON.stringify(${JSON.stringify(body)})` : 'undefined'} }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`)

  async function close() {
    ws.close()
    chrome.kill()
    await sleep(500)
    try {
      rmSync(profileDir, { recursive: true, force: true })
    } catch {
      // Chrome may still hold a file for a moment; it's a temporary folder
    }
  }
  return { send, evaluate, waitFor, fill, apiCall, close }
}

// Runs SQL on the TEST database (the Docker container from docker-compose.yml).
export function testSql(sql) {
  return new Promise((resolve) => {
    const p = spawn('docker', ['exec', 'ticketing-postgres', 'sh', '-c', `psql -U "$POSTGRES_USER" -d ticketing_test -c "${sql.replace(/"/g, '\\"')}"`], { stdio: 'ignore' })
    p.on('exit', resolve)
  })
}
