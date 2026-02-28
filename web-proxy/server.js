const express = require('express');
const axios = require('axios');
const https = require('https');

// create an axios instance that doesn't reject self-signed or unverified certs
const axiosInstance = axios.create({
  httpsAgent: new https.Agent({ rejectUnauthorized: false })
});
const cheerio = require('cheerio');
const morgan = require('morgan');
const { URL } = require('url');

const app = express();
const PORT = process.env.PORT || 3000;

// simple in-memory cache for HTML pages
const cache = new Map(); // key -> {html, headers, timestamp}
const CACHE_TTL = (process.env.CACHE_TTL ? parseInt(process.env.CACHE_TTL,10) : 60) * 1000; // seconds -> ms
function getCached(url) {
  const record = cache.get(url);
  if (!record) return null;
  if (Date.now() - record.timestamp > CACHE_TTL) {
    cache.delete(url);
    return null;
  }
  return record;
}
function setCached(url, html, headers) {
  if (cache.size > 100) {
    // evict oldest
    const firstKey = cache.keys().next().value;
    cache.delete(firstKey);
  }
  cache.set(url, {html, headers, timestamp: Date.now()});
}

app.use(morgan('dev'));
app.use(express.static('public'));

function toProxyUrl(absolute) {
  return '/fetch?url=' + encodeURIComponent(absolute);
}

function makeAbsolute(attr, base) {
  try {
    return new URL(attr, base).toString();
  } catch (e) {
    return attr;
  }
}

app.get('/fetch', async (req, res) => {
  let target = req.query.url;
  if (!target) return res.status(400).send('Missing url parameter');
  target = target.trim();

  // if user provided a simple term without protocol, treat as google search
  if (!/^https?:\/\//i.test(target)) {
    const q = encodeURIComponent(target);
    target = `https://www.google.com/search?q=${q}`;
  }

  try {
    // check cache first for HTML
    const cached = await getCached(target);
    if (cached) {
      res.set(cached.headers);
      return res.send(cached.html);
    }
    const resp = await axiosInstance.get(target, {
      responseType: 'arraybuffer',
      headers: { 'User-Agent': req.headers['user-agent'] || 'Mozilla/5.0' },
      validateStatus: () => true
    });

    const contentType = (resp.headers['content-type'] || '').toLowerCase();

    if (contentType.includes('text/html')) {
      const html = resp.data.toString('utf8');
      const $ = cheerio.load(html, { decodeEntities: false });

      // rewrite links and resources
      const rewriteAttr = (selector, attr) => {
        $(selector).each((i, el) => {
          const val = $(el).attr(attr);
          if (!val) return;
          const abs = makeAbsolute(val, target);
          $(el).attr(attr, toProxyUrl(abs));
        });
      };

      // anchors, links, scripts, images, iframes, forms
      rewriteAttr('a[href]', 'href');
      rewriteAttr('link[href]', 'href');
      rewriteAttr('script[src]', 'src');
      rewriteAttr('img[src]', 'src');
      rewriteAttr('iframe[src]', 'src');
      rewriteAttr('source[src]', 'src');
      rewriteAttr('video[src]', 'src');
      rewriteAttr('audio[src]', 'src');
      rewriteAttr('form[action]', 'action');

      // remove base tags so relative URLs resolve to proxied ones
      $('base').remove();

      // inject a small header so user can navigate back
      // spinner overlay + navigation header
      const header = `<div id="proxy-header" style="position:fixed;left:0;top:0;right:0;background:#222;color:#fff;padding:8px;z-index:9999;">` +
        `<form style="display:inline-block;margin-right:16px;" action="/fetch" method="get">` +
        `<input name="url" value="${escapeHtml(target)}" style="width:60vw;padding:6px"/>` +
        `<button type="submit">Go</button></form>` +
        `<a href="/" style="color:#fff;margin-left:8px">Home</a></div>`;

      const spinner = `<div id="proxy-spinner" style="position:fixed;top:0;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.8);z-index:9998;">` +
        `<div style="border:8px solid #f3f3f3;border-top:8px solid #3498db;border-radius:50%;width:60px;height:60px;animation:spin 1s linear infinite;"></div></div>` +
        `<style>@keyframes spin{0%{transform:rotate(0deg);}100%{transform:rotate(360deg);}}</style>`;

      // script that hides spinner when page has loaded or after timeout
      const hideScript = `<script>(function(){
  function hide(){var s=document.getElementById('proxy-spinner'); if(s) s.style.display='none';}
  if(document.readyState==='complete'){hide();return;}
  window.addEventListener('load',hide);
  document.addEventListener('DOMContentLoaded',hide);
  document.onreadystatechange = function(){ if(document.readyState==='complete') hide(); };
  setTimeout(hide,10000);
})();</script>`;


      $('body').prepend(spinner + header);
      $('body').append(hideScript);

      res.setHeader('content-type', 'text/html; charset=utf-8');
      const out = $.html();
      setCached(target, out, resp.headers);
      return res.send(out);
    }

    // for non-HTML content, passthrough
    if (resp.data) {
      if (resp.headers['content-length']) res.setHeader('content-length', resp.headers['content-length']);
      if (resp.headers['content-type']) res.setHeader('content-type', resp.headers['content-type']);
      return res.send(Buffer.from(resp.data));
    }

    res.status(502).send('Bad response from target');
  } catch (err) {
    console.error(err && err.message);
    res.status(500).send('Fetch error: ' + (err && err.message));
  }
});

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

app.get('/', (req, res) => {
  res.sendFile('index.html', { root: 'public' });
});

const server = app.listen(PORT, () => {
  console.log(`Proxy server listening on http://localhost:${PORT}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`port ${PORT} is already in use; try setting PORT env or stop the other process`);
  } else {
    console.error('server error', err);
  }
});
