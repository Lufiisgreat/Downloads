addEventListener('fetch', event => {
  event.respondWith(handleRequest(event.request));
});

/**
 * Minimal proxy logic adapted for Cloudflare Workers
 */
async function handleRequest(request) {
  const url = new URL(request.url);
  if (url.pathname === '/') {
    return new Response(INDEX_HTML, {
      headers: { 'Content-Type': 'text/html; charset=utf-8' }
    });
  }

  if (url.pathname === '/fetch') {
    const target = url.searchParams.get('url');
    if (!target) return new Response('Missing url parameter', { status: 400 });

    let dest = target.trim();
    if (!/^https?:\/\//i.test(dest)) {
      const q = encodeURIComponent(dest);
      dest = `https://www.google.com/search?q=${q}`;
    }

    // check Cloudflare cache
    const cacheKey = new Request(dest, request);
    const cache = caches.default;
    let cached = await cache.match(cacheKey);
    if (cached) return cached;

    const resp = await fetch(dest, {
      headers: { 'User-Agent': request.headers.get('User-Agent') || 'Mozilla/5.0' }
    });
    const contentType = resp.headers.get('Content-Type') || '';

    if (contentType.toLowerCase().includes('text/html')) {
      let body = await resp.text();
      // rewrite HTML using HTMLRewriter
      body = await rewriteHtml(body, dest);
      const response = new Response(body, resp);
      response.headers.set('Content-Type', 'text/html; charset=utf-8');
      // cache for 60s
      response.headers.set('Cache-Control', 'public, max-age=60');
      eventWaitUntil(cache.put(cacheKey, response.clone()));
      return response;
    }

    // other resources, simply proxy
    return resp;
  }

  return new Response('Not found', { status: 404 });
}

async function rewriteHtml(html, baseUrl) {
  // simple regex replacements for href/src
  // for more advanced parsing use HTMLRewriter
  const re = /(<(?:a|link|script|img|iframe|source|video|audio|form)[^>]+(?:href|src|action)=")(.*?)"/gi;
  return html.replace(re, (m, p1, p2) => {
    const abs = makeAbsolute(p2, baseUrl);
    return p1 + '/fetch?url=' + encodeURIComponent(abs) + '"';
  }).replace(/<base[^>]*>/gi, '')
    .replace(/<body>/i, `<body>${HEADER}${SPINNER}${HIDESCRIPT}`);
}

function makeAbsolute(attr, base) {
  try {
    return new URL(attr, base).toString();
  } catch (e) {
    return attr;
  }
}

const HEADER = `<div id="proxy-header" style="position:fixed;left:0;top:0;right:0;background:#222;color:#fff;padding:8px;z-index:9999;">` +
  `<form style="display:inline-block;margin-right:16px;" action="/fetch" method="get">` +
  `<input name="url" value="" style="width:60vw;padding:6px"/>` +
  `<button type="submit">Go</button></form>` +
  `<a href="/" style="color:#fff;margin-left:8px">Home</a></div>`;

const SPINNER = `<div id="proxy-spinner" style="position:fixed;top:0;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.8);z-index:9998;">` +
  `<div style="border:8px solid #f3f3f3;border-top:8px solid #3498db;border-radius:50%;width:60px;height:60px;animation:spin 1s linear infinite;"></div></div>` +
  `<style>@keyframes spin{0%{transform:rotate(0deg);}100%{transform:rotate(360deg);}}</style>`;

const HIDESCRIPT = `<script>(function(){
  function hide(){var s=document.getElementById('proxy-spinner'); if(s) s.style.display='none';}
  if(document.readyState==='complete'){hide();return;}
  window.addEventListener('load',hide);
  document.addEventListener('DOMContentLoaded',hide);
  document.onreadystatechange = function(){ if(document.readyState==='complete') hide(); };
  setTimeout(hide,10000);
})();</script>`;

const INDEX_HTML = `<!doctype html>
<html>
<head><meta charset="utf-8"/><title>CF Worker Proxy</title></head>
<body>
  <main>
    <h1>Cloudflare Worker Proxy</h1>
    <form id="go" action="/fetch" method="get">
      <input id="url" name="url" type="text" placeholder="https://example.com" required />
      <button type="submit">Go</button>
    </form>
    <p>This runs on Cloudflare Workers.</p>
  </main>
</body>
</html>`;