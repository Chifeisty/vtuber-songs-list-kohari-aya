/* VtuberSongsList 离线缓存
   ---------------------------------------------------------------------------
   GitHub Pages 把 max-age 写死 600 秒，回访每 10 分钟就要重新验证一遍
   CSS/JS；姿势图更是每次切主题都要现拉。这个 worker 把 shell 和图片留在
   本地，回访基本零网络。

   缓存键统一去掉 query（线上调试常用 ?v=xxx），免得同一份文件存多份。
   改了样式/脚本/图片之后，记得把下面 VERSION 的尾缀换一个字母，否则
   老缓存不会失效。 */
var VERSION = "vsl-20261217c";

function key(path) {
  return new URL(path, self.registration.scope).href;
}

var SHELL = [
  key("./"),
  key("./index.html"),
  key("./styles.css"),
  key("./app.js"),
  key("./tv3d.js"),
  key("./data/streamer.js"),
  key("./data/pinyin.js"),
  key("./assets/portrait.webp"),
  key("./assets/favicon.png"),
  key("./assets/apple-touch-icon.png"),
  key("./assets/fonts/fusion-pixel-subset.woff2")
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(VERSION).then(function (cache) {
      /* 逐个存：addAll 只要有一个请求失败就整个 install 失败。
         图片和转场视频交给页面空闲时逐张塞进来，install 里一次拉
         1.6MB 会把 worker 卡在 installing，还跟首屏抢带宽 */
      return Promise.all(SHELL.map(function (url) {
        return cache.add(url).catch(function () {});
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (name) {
        if (name.indexOf("vsl-") === 0 && name !== VERSION) return caches.delete(name);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;

  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* 用户按了硬刷（Ctrl+F5），别拦着——否则新版本发上去怎么刷都是旧的 */
  if (req.cache === "reload" || req.cache === "no-cache") return;

  /* 导航先走网络，断网时退回缓存的 index.html */
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(VERSION).then(function (cache) {
          cache.put(key("./index.html"), copy);
        });
        return res;
      }).catch(function () {
        return caches.match(key("./index.html")) || Response.error();
      })
    );
    return;
  }

  /* CSS / JS / 数据：先给缓存秒开，同时后台换新版。
     这样发版后第一次进来还是旧样式，刷新一次就是新的——比一直卡在
     cache-first 上强。 */
  var isCode = /\.(?:css|js)$/.test(url.pathname);
  if (isCode) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then(function (hit) {
        var network = fetch(req).then(function (res) {
          if (res.ok) {
            var copy = res.clone();
            caches.open(VERSION).then(function (cache) {
              cache.put(url.origin + url.pathname, copy);
            });
          }
          return res;
        }).catch(function () {
          return hit || Response.error();
        });
        return hit || network;
      })
    );
    return;
  }

  /* 图片 / 视频：内容改了就换文件名或改 VERSION，所以可以放心 cache-first */
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res.ok) {
          var copy = res.clone();
          caches.open(VERSION).then(function (cache) {
            cache.put(url.origin + url.pathname, copy);
          });
        }
        return res;
      });
    })
  );
});
