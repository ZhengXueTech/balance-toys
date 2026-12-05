// 平衡玩具網站：離線快取（放在 balance-toys 根目錄）
// 第一次打開課程網頁時，會把課程、摺紙動畫、老鷹 3D 組裝、AR 挑戰需要的檔案全部存起來。
// 之後沒網路也能開；有網路時會在背景抓新版，下次打開就是新的。
const CACHE = 'balance-toys-offline-v1';
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/';
const THREE = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
const GROUPS = {
  lesson: ['lesson/', 'lesson/index.html', 'lesson/manifest.webmanifest',
    'lesson/img/logo.png', 'lesson/img/eagle-painted.jpg', 'lesson/img/partner.jpg',
    'lesson/img/step1.jpg', 'lesson/img/step2.jpg', 'lesson/img/step3.jpg', 'lesson/img/step4.jpg', 'lesson/img/step5.jpg', 'lesson/img/step6.jpg',
    'lesson/img/qr-paper.svg', 'lesson/img/qr-assembly.svg', 'lesson/img/qr-ar.svg', 'lesson/img/qr-home.svg', 'lesson/img/qr-lesson.svg', 'lesson/img/qr-fb.svg'],
  paper: ['paper-bird/', 'paper-bird/index.html', THREE],
  assembly: ['eagle/assembly.html', THREE],
  ar: ['eagle/ar.html', 'eagle/ar_samples/samples.json',
    'eagle/ar_samples/eagle1_bald.jpg', 'eagle/ar_samples/eagle1_doodle.jpg', 'eagle/ar_samples/eagle1_rainbow.jpg',
    'eagle/ar_samples/eagle2_doodle.jpg', 'eagle/ar_samples/eagle2_magpie.jpg', 'eagle/ar_samples/eagle2_phoenix.jpg',
    MP + 'hands.js', MP + 'hands_solution_packed_assets_loader.js', MP + 'hands_solution_packed_assets.data',
    MP + 'hands_solution_simd_wasm_bin.js', MP + 'hands_solution_simd_wasm_bin.wasm', MP + 'hands_solution_simd_wasm_bin.data',
    MP + 'hands.binarypb', MP + 'hand_landmark_lite.tflite']
};
const BASE = new URL('./', self.location).href;
const abs = u => new URL(u, BASE).href;
const ALL = [...new Set(Object.values(GROUPS).flat().map(abs))];
const groupOf = {};
for (const [g, list] of Object.entries(GROUPS)) for (const u of list) (groupOf[abs(u)] ||= []).push(g);

async function tell(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg);
}
async function status() {
  const c = await caches.open(CACHE);
  const have = {}, total = {};
  for (const u of ALL) {
    const hit = !!(await c.match(u));
    for (const g of groupOf[u]) { total[g] = (total[g] || 0) + 1; have[g] = (have[g] || 0) + (hit ? 1 : 0); }
  }
  return { type: 'status', have, total };
}
let filling = null;
function fill() {
  if (filling) return filling;
  filling = (async () => {
    const c = await caches.open(CACHE);
    let done = 0;
    for (const u of ALL) {
      if (!(await c.match(u))) {
        try {
          const r = await fetch(u, { mode: u.startsWith(BASE) ? 'same-origin' : 'cors', cache: 'reload' });
          if (r.ok) await c.put(u, r);
        } catch (e) { /* 這次沒抓到，下次有網路再補 */ }
      }
      done++;
      if (done % 3 === 0 || done === ALL.length) tell({ type: 'progress', done, total: ALL.length });
    }
    tell(await status());
  })().finally(() => { filling = null; });
  return filling;
}

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(fill().catch(() => {})); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => (k.startsWith('balance-toys-offline-') || k.startsWith('balance-lesson-')) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', e => {
  if (e.data === 'status') status().then(s => e.source && e.source.postMessage(s));
  if (e.data === 'fill') fill();
});

const CDN = /^(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)$/;
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const mine = req.url.startsWith(BASE);
  if (!mine && !CDN.test(url.hostname)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const nav = req.mode === 'navigate';
    let hit = await c.match(req, { ignoreSearch: nav });
    if (!hit && nav && url.pathname.endsWith('/')) hit = await c.match(url.origin + url.pathname + 'index.html');
    if (hit && !mine) return hit; // CDN 檔案有版本號，不會變，直接用存的
    const net = fetch(req).then(r => {
      if (r && (r.ok || r.type === 'opaque')) c.put(nav ? url.origin + url.pathname : req, r.clone());
      return r;
    }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    const r = await net;
    return r || hit || Response.error();
  })());
});
