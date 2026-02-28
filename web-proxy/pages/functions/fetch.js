export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const target = url.searchParams.get('url');
  if (!target) return new Response('Missing url parameter', { status: 400 });

  let dest = target.trim();
  if (!/^https?:\/\//i.test(dest)) {
    const q = encodeURIComponent(dest);
    dest = `https://www.google.com/search?q=${q}`;
  }

  const resp = await fetch(dest, {
    headers: { 'User-Agent': request.headers.get('User-Agent') || 'Mozilla/5.0' }
  });
  const contentType = resp.headers.get('Content-Type') || '';

  if (contentType.toLowerCase().includes('text/html')) {
    let body = await resp.text();
    body = body.replace(/(<(?:a|link|script|img|iframe|source|video|audio|form)[^>]+(?:href|src|action)=\")(.*?)\"/gi,
      (m, p1, p2) => {
        const abs = new URL(p2, dest).toString();
        return p1 + '/functions/fetch?url=' + encodeURIComponent(abs) + '"';
      }).replace(/<base[^>]*>/gi, '')
      .replace(/<body>/i, `<body>${HEADER}${SPINNER}${HIDESCRIPT}`);

    return new Response(body, resp);
  }

  return resp;
}

const HEADER = `<div id=\"proxy-header\" style=\"position:fixed;left:0;top:0;right:0;background:#222;color:#fff;padding:8px;z-index:9999;\">` +
  `<form style=\"display:inline-block;margin-right:16px;\" action=\"/functions/fetch\" method=\"get\">` +
  `<input name=\"url\" value=\"\" style=\"width:60vw;padding:6px\"/>` +
  `<button type=\"submit\">Go</button></form>` +
  `<a href=\"/\" style=\"color:#fff;margin-left:8px\">Home</a></div>`;

const SPINNER = `<div id=\"proxy-spinner\" style=\"position:fixed;top:0;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.8);z-index:9998;\">` +
  `<div style=\"border:8px solid #f3f3f3;border-top:8px solid #3498db;border-radius:50%;width:60px;height:60px;animation:spin 1s linear infinite;\"></div></div>` +
  `<style>@keyframes spin{0%{transform:rotate(0deg);}100%{transform:rotate(360deg);}}</style>`;

const HIDESCRIPT = `<script>(function(){
  function hide(){var s=document.getElementById('proxy-spinner'); if(s) s.style.display='none';}
  if(document.readyState==='complete'){hide();return;}
  window.addEventListener('load',hide);
  document.addEventListener('DOMContentLoaded',hide);
  document.onreadystatechange = function(){ if(document.readyState==='complete') hide(); };
  setTimeout(hide,10000);
})();</script>`;