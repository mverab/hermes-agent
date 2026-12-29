// N <video preload=auto> on hermes-media:// -> 2 s later count ESTABLISHED client
// sockets to the gateway and issue a control call from the same session, with the
// WS-ticket mint's 8 s timeout and retries -> wait for the sockets to be released ->
// seek the first clip -> play the last clip for 8 s.
//
// mp-orig.cjs / mp-fixed.cjs are apps/desktop/electron/media-protocol.ts bundled with
// the repo's esbuild (--platform=node --format=cjs): see VERSIONS.
const { app, BrowserWindow, protocol, net } = require('electron')
const { execSync } = require('child_process')
const { createMediaProtocolHandler } = require(process.env.MP)
const PORT = 18765, N = Number(process.env.N || 8)
setTimeout(() => { console.log('RESULT ' + JSON.stringify({ error: 'harness-timeout' })); app.exit(2) }, 150000)
app.setPath('userData', require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'mp-e2e-')))
protocol.registerSchemesAsPrivileged([{ scheme: 'hermes-media', privileges: { secure: true, standard: true, stream: true, supportFetchAPI: true } }])

function establishedToGateway() {
  if (process.platform === 'win32') {
    // "  TCP    127.0.0.1:50123    127.0.0.1:18765    ESTABLISHED    4242"
    const out = execSync('netstat -ano -p TCP').toString()
    return out.split(/\r?\n/).filter(l => {
      const c = l.trim().split(/\s+/)
      return c[0] === 'TCP' && c[2] === `127.0.0.1:${PORT}` && c[3] === 'ESTABLISHED'
    }).length
  }
  // /proc/net/tcp: field 2 is the remote address, field 3 the state (01 = ESTABLISHED).
  const remote = ':' + PORT.toString(16).toUpperCase().padStart(4, '0')
  return require('fs').readFileSync('/proc/net/tcp', 'utf8').split('\n').filter(l => {
    const c = l.trim().split(/\s+/)
    return c[2]?.endsWith(remote) && c[3] === '01'
  }).length
}

app.whenReady().then(async () => {
  protocol.handle('hermes-media', createMediaProtocolHandler({
    ensureRemoteBearer: async () => null,
    fetchLocal: async () => new Response('', { status: 404 }),
    fetchRemote: (url, headers, method) => net.fetch(url, { bypassCustomProtocolHandlers: true, credentials: 'omit', headers, method }),
    fetchRemoteWithCookies: async () => { throw new Error('unused') },
    resolveLocalFile: async p => p,
    resolveRemoteConnection: async () => ({ authMode: 'token', baseUrl: `http://127.0.0.1:${PORT}`, mode: 'remote', token: 't' })
  }))
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } })
  const vids = Array.from({ length: N }, (_, i) => `<video preload="auto" muted src="hermes-media://remote/clip${i}.mp4"></video>`).join('')
  await win.loadURL('data:text/html,' + encodeURIComponent(`<html><body>${vids}</body></html>`))
  const loadedAt = Date.now()
  const count = () => win.webContents.executeJavaScript(`[...document.querySelectorAll('video')].filter(v => v.readyState >= 1).length`)
  await new Promise(r => setTimeout(r, 2000))
  const conns = establishedToGateway(), loaded = await count()
  // The WS-ticket mint gives up after 8 s and retries, so the control call does the same.
  const attempts = [], t0 = Date.now()
  while (attempts.at(-1) !== 200 && attempts.length < 8) {
    try { attempts.push((await net.fetch(`http://127.0.0.1:${PORT}/api/ping`, { credentials: 'omit', signal: AbortSignal.timeout(8000) })).status) }
    catch (e) { attempts.push(e.name) }
  }
  const control = { attempts, ms: Date.now() - t0 }
  // Idle keep-alive sockets close after uvicorn's 5 s; whatever is still open past that is held.
  let releasedAfter = null
  while (releasedAfter === null && Date.now() - loadedAt < 45000) {
    if (establishedToGateway() === 0) releasedAfter = +((Date.now() - loadedAt) / 1000).toFixed(1)
    else await new Promise(r => setTimeout(r, 250))
  }
  const loadedLater = await count()
  const seek = await win.webContents.executeJavaScript(`new Promise(res => { const v = document.querySelector('video'); const t = performance.now();
    v.addEventListener('seeked', () => res({ ok: true, ms: Math.round(performance.now() - t), at: Math.round(v.currentTime) }), { once: true });
    v.currentTime = v.duration * 0.7; setTimeout(() => res({ ok: false }), 15000) })`)
  const play = await win.webContents.executeJavaScript(`new Promise(res => { const vs = document.querySelectorAll('video'); const v = vs[vs.length - 1]; let w = 0; v.addEventListener('waiting', () => w++); v.play().catch(()=>{}); const s = v.currentTime;
    setTimeout(() => res({ advanced_s: +(v.currentTime - s).toFixed(1), stalls: w, dur: Math.round(v.duration), paused: v.paused, err: v.error && v.error.message, rs: v.readyState }), 8000) })`)
  console.log('RESULT ' + JSON.stringify({ platform: process.platform, electron: process.versions.electron, variant: process.env.VARIANT, n: N, conns_2s: conns, loaded_2s: `${loaded}/${N}`, control, released_after_s: releasedAfter, loaded_after: `${loadedLater}/${N}`, seek, play }))
  app.exit(0)
})
