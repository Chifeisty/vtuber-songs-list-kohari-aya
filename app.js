(function () {
  "use strict";

  /* 一个仓库只服务一位主播：数据从 data/streamer.js 直接读，没有"选人"这一层 */
  var data = window.STREAMER;
  if (!data || !Array.isArray(data.songs)) return;

  /* 四个页面共用一套外壳，切换只换视图，不重新加载文档。
     「歌单」是亮色的曲目表；「海报墙」单独成页，全屏暗色 Folia 墙；
     立绘舞台放在「炸虾是GOAT」；关于页讲站。 */
  var PAGES = {
    songs: { label: "歌单", title: "点歌单", desc: "按语言、歌手筛选的曲目表" },
    wall: { label: "海报墙", title: "海报墙", desc: "三种陈列：无限墙 · 唱片环 · 策展墙" },
    goat: { label: "炸虾是GOAT", title: "炸虾是GOAT", desc: "滚动看她换姿势、换衣服" },
    about: { label: "关于", title: "关于", desc: "这份歌单怎么来的，本站约定" }
  };
  var currentPage = null;

  var root = document.documentElement;
  /* WAAPI 的 easing 不吃 var()，直接从 CSS 读同一份曲线，别让 JS 和 CSS 各跑一套 */
  var MOTION_EASE = (function () {
    var value = window.getComputedStyle(root).getPropertyValue("--ease").trim();
    return value || "cubic-bezier(.22,.72,.28,1)";
  })();

  /* 双屏场景：本页停在副屏、人去看另一屏的直播时，窗口会 blur。
     常驻动画继续跑会抢合成线程，直播就卡成静帧。失焦即全部暂停，
     回来自动恢复——不新增开关，也不该让用户手动管这件事。 */
  var idle = false;
  var blurred = false;
  var hidden = false;
  function setIdle(next) {
    if (idle === next) return;
    idle = next;
    root.classList.toggle("is-idle", next);
    document.dispatchEvent(new CustomEvent("vsl:idlechange", { detail: { idle: next } }));
  }
  /* 窗口失焦和标签隐藏是两件事：双屏时切去直播窗口，标签仍可见但窗口 blur；
     单屏切标签则是窗口还在、标签 hidden。任一成立就该降频，不能互相覆盖。
     两个标志分开维护，不靠运行时的 hasFocus()——某些窗口管理器下它不可靠。 */
  function syncIdle() { setIdle(blurred || hidden); }
  window.addEventListener("blur", function () { blurred = true; syncIdle(); });
  window.addEventListener("focus", function () { blurred = false; syncIdle(); });
  document.addEventListener("visibilitychange", function () {
    hidden = document.hidden;
    syncIdle();
  });
  /* 初始推断一次：后台打开的新标签没有 focus 事件，靠 hasFocus 直接进 idle。
     只在初始化读这一回，后续全靠事件维护。 */
  blurred = !document.hasFocus();
  hidden = document.hidden;
  syncIdle();

  var list = document.getElementById("list");
  var songListEl = document.getElementById("songList");
  var empty = document.getElementById("empty");
  var search = document.getElementById("search");
  var clear = document.getElementById("clear");
  var count = document.getElementById("songCount");
  var countLabel = document.getElementById("countLabel");
  var updatedAt = document.getElementById("updatedAt");
  var samplePill = document.getElementById("samplePill");
  var toast = document.getElementById("toast");
  var progress = document.getElementById("progress");
  var palette = document.getElementById("palette");
  var paletteDialog = palette.querySelector(".palette__dialog");
  var paletteInput = document.getElementById("paletteInput");
  var paletteResults = document.getElementById("paletteResults");
  var paletteFooter = palette.querySelector(".palette__footer");
  var tvPrompt = document.getElementById("tvPrompt");
  var tvPromptGo = document.getElementById("tvPromptGo");
  var tvPromptDismiss = document.getElementById("tvPromptDismiss");
  var tvPromptTitle = document.getElementById("tvPromptTitle");
  var tvPromptArtist = document.getElementById("tvPromptArtist");
  var toTop = document.getElementById("toTop");

  var LANG_LABELS = { jp: "日文", zh: "中文", en: "英文" };
  var coverCount;
  var artistTally;
  var langOptions;
  var versionOptions;
  var artistOptions;
  var activeLang = "all";
  var activeVersion = "all";
  var activeArtist = "all";
  var dropdowns = [];
  var paletteMatches = [];
  var paletteIndex = 0;
  var toastTimer;
  var paletteClosing = false;
  var paletteCloseTimer = 0;
  var paletteHeightAnim = null;
  var tvPromptOpen = false;
  var tvPromptSong = null;
  var tvPromptHideTimer = 0;
  var tvPromptShowTimer = 0;
  var wallFlight = { raf: 0, active: false, foundTimer: 0 };

  /* 品牌色写成 --brand-*，不要直接写 --accent：行内样式优先级最高，
     直接写会把两套新皮肤（莱茵生命 / 心之怪盗）按死成粉色。
     CSS 那边再用 --accent: var(--brand-accent) 转接一次。 */
  function hexToRgb(hex) {
    var m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return "";
    var v = m[1];
    if (v.length === 3) v = v[0] + v[0] + v[1] + v[1] + v[2] + v[2];
    return [
      parseInt(v.slice(0, 2), 16),
      parseInt(v.slice(2, 4), 16),
      parseInt(v.slice(4, 6), 16)
    ].join(", ");
  }

  function applyData() {
    if (data.accent) {
      root.style.setProperty("--brand-accent", data.accent);
      /* 跟着主色走的那批半透明描边/光晕需要一个 rgb 分量 */
      var rgb = hexToRgb(data.accent);
      if (rgb) root.style.setProperty("--brand-accent-rgb", rgb);
    }
    if (data.accentDeep) root.style.setProperty("--brand-accent-deep", data.accentDeep);
    if (data.accentSoftDay) root.style.setProperty("--brand-accent-soft-day", data.accentSoftDay);
    if (data.accentSoftNight) root.style.setProperty("--brand-accent-soft-night", data.accentSoftNight);
    document.getElementById("brandText").textContent = data.name || "";
    count.textContent = String(data.songs.length);
    updatedAt.textContent = data.updatedAt || "—";
    samplePill.hidden = !data.sample;
  }

  applyData();

  /* ---------- 主题恢复 ----------
     必须在舞台初始化之前，舞台才知道首穿哪套；老访客存的可能是任意值，
     只认白名单，认不出当默认糖果粉。主题和造型已经解耦：themeOutfit 只在
     没有手动选过造型时给一个"第一眼好看"的默认值，之后各管各的。 */
  var THEME_KEY = "vsl-theme";
  var THEMES = ["light", "night", "rhine", "p5"];
  var THEME_LABELS = { light: "糖果粉", night: "深夜", rhine: "莱茵生命", p5: "心之怪盗" };
  var savedTheme = window.localStorage.getItem(THEME_KEY);
  if (THEMES.indexOf(savedTheme) !== -1 && savedTheme !== "light") {
    root.setAttribute("data-theme", savedTheme);
  }

  /* 造型是 goat 页自己选的，主题按钮不再插手。非法值交给舞台回退默认值。 */
  var OUTFIT_KEY = "vsl-outfit";
  var savedOutfit = window.localStorage.getItem(OUTFIT_KEY);

  /* ---------- 首屏舞台 ----------
     进度分母只有舞台自己：(scrollY - stageTop) / (stageHeight - 视口高)。
     如果用整页进度，歌单从 25 首涨到 200 首就会把五个姿势压进前 1/8，
     同样的滚动距离连换好几张，看着像在抽搐——这正是要避开的坑。
     姿势表在 data.poses 里，加一张只改数组，起点/终点自动重算。 */
  var STAGE = (function () {
    var el = document.getElementById("stage");
    var layer = document.getElementById("stagePoses");
    var meter = document.getElementById("stageMeter");
    if (!el || !layer) return null;

    /* 服装表：outfits 每套一组姿势，造型由 goat 页的下拉自己选。
       themeOutfit 只是首次访问、没手动选过时的默认搭配。
       两项都不填也能跑——退到 data.outfit，再退到 poses / portrait，
       fork 换主播的人不用先做素材分级。 */
    var outfits = data.outfits && typeof data.outfits === "object" ? data.outfits : null;
    var themeOutfit = data.themeOutfit && typeof data.themeOutfit === "object" ? data.themeOutfit : {};

    /* 页面上的「几套造型 / 几张立绘」也跟着数据走：fork 换素材时别让人改两处 */
    (function () {
      var countEl = document.getElementById("poseCount");
      var outfitEl = document.getElementById("outfitCount");
      if (!countEl || !outfitEl) return;
      var names = outfits ? Object.keys(outfits) : [];
      var seen = Object.create(null);
      var total = 0;
      function add(src) {
        if (!src || seen[src]) return;
        seen[src] = true;
        total++;
      }
      if (outfits) names.forEach(function (name) {
        (outfits[name] || []).forEach(add);
      });
      if (!total) {
        (Array.isArray(data.poses) ? data.poses : data.portrait ? [data.portrait] : []).forEach(add);
      }
      countEl.textContent = String(total);
      outfitEl.textContent = String(Math.max(1, names.length));
    })();
    var defaultKey =
      outfits && data.outfit && outfits[data.outfit]
        ? data.outfit
        : outfits
        ? Object.keys(outfits)[0]
        : null;

    var copy = el.querySelector(".stage__copy");
    var cue = document.getElementById("stageCue");
    var countEl = document.getElementById("stageCount");

    function pad2(v) { return v < 10 ? "0" + v : String(v); }

    var currentKey = null;
    var currentSet = null;
    /* 建过的套留着不销毁：img 节点一在，src 就不重设，浏览器连缓存查找和
       解码都省了。四套一共 14 个 img，常驻内存比每次重建便宜得多。
       这也是"加载过的图永远不再请求"的真正保证——不依赖 SW 装没装上。 */
    var setCache = Object.create(null);
    var lifted = Object.create(null);
    var imgs = [];
    var ticks = [];
    var token = 0;
    var lastP = -1;
    var lastTick = -1;
    var live = false;
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function listFor(key) {
      if (outfits && key && outfits[key] && outfits[key].length) return outfits[key];
      if (outfits && defaultKey) return outfits[defaultKey];
      if (Array.isArray(data.poses) && data.poses.length) return data.poses;
      return data.portrait ? [data.portrait] : [];
    }

    function resolve(key) {
      return outfits && key && outfits[key] ? key : defaultKey;
    }

    /* ---------- 后台预取 ----------
       切主题最贵的是那一套图：国内链路上一张 100KB 要 2~4 秒。
       首屏带宽让出来之后一张一张塞进缓存，鼠标扫过主题项时立刻
       把对应那套插到队首——多数情况下点到之前图就已经到了。 */
    var prefetched = Object.create(null);
    var preloadQueue = [];
    var preloadTimer = 0;
    var preloading = false;

    function fetchOne(src, done) {
      prefetched[src] = true;
      var img = new Image();
      img.decoding = "async";
      var settled = false;
      function finish() {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        done();
      }
      var guard = setTimeout(finish, 8000);
      img.onload = finish;
      img.onerror = finish;
      img.src = src;
    }

    function pump() {
      if (preloading || !preloadQueue.length) return;
      preloading = true;
      var src = preloadQueue.shift();
      fetchOne(src, function () {
        preloading = false;
        /* 后台标签页里拉得更慢，别跟前台抢 */
        preloadTimer = setTimeout(pump, document.hidden ? 1800 : 700);
      });
    }

    function queuePrefetch(sources, urgent) {
      var add = sources.filter(function (src) {
        return !prefetched[src] && preloadQueue.indexOf(src) === -1;
      });
      if (!add.length) return;
      preloadQueue = urgent ? add.concat(preloadQueue) : preloadQueue.concat(add);
      clearTimeout(preloadTimer);
      preloadTimer = setTimeout(pump, urgent ? 0 : 1400);
    }

    function schedulePrefetch() {
      var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      /* 省流量模式、2G 不后台拉图，留给真正要看的人 */
      if (conn && (conn.saveData || /2g/.test(conn.effectiveType || ""))) return;
      if (!outfits) return;
      var mine = outfits[currentKey] || [];
      var rest = [];
      /* 后台只补各套的首张：一张 100KB 上下，够让"点主题→看到人"接住。
         整套的其余 4 张交给 hover / 真正选中之后，别一进站就偷跑 1.6MB */
      Object.keys(outfits).forEach(function (name) {
        var first = outfits[name] && outfits[name][0];
        if (first && rest.indexOf(first) === -1 && mine.indexOf(first) === -1) rest.push(first);
      });
      queuePrefetch(rest, false);
    }

    /* 一套衣服 = 一个 .stage__set。换装是整层推走、整层推入，
       不是逐张替换——逐张换会在中途出现"穿新衣的上半身 + 旧衣的下半身"。 */
    function buildSet(key) {
      var list = listFor(key);
      var set = document.createElement("div");
      set.className = "stage__set";
      set.dataset.outfit = key || "default";

      var nodes = list.map(function (src, i) {
        var slot = document.createElement("div");
        slot.className = "stage__slot";
        var img = document.createElement("img");
        img.className = "stage__pose";
        img.alt = "";
        img.decoding = "async";
        /* 图到位后淡入，别让空白槽突然蹦出一个人 */
        img.style.opacity = "0";
        img.style.transition = "opacity var(--dur-2) var(--ease)";
        function mark() { img.style.opacity = "1"; }
        img.addEventListener("load", mark, { once: true });
        img.addEventListener("error", mark, { once: true });
        if (i === 0) {
          img.setAttribute("fetchpriority", "high");
          img.src = src;
          if (img.complete) mark();
        } else {
          /* 首张先走，其余等首帧画完再拉：一套 4~5 张加起来半兆多，
             一起吃首屏带宽会把字体和列表的渲染往后挤。
             不要先设 src 再 remove——那会真的发一个请求再掐掉 */
          img.dataset.src = src;
        }
        slot.appendChild(img);
        set.appendChild(slot);
        return img;
      });

      return { el: set, imgs: nodes };
    }

    function lift(nodes, key) {
      if (key && lifted[key]) return;
      if (key) lifted[key] = true;
      nodes.forEach(function (img) {
        if (!img.dataset.src) return;
        img.src = img.dataset.src;
        img.removeAttribute("data-src");
      });
    }

    function getSet(key) {
      if (!setCache[key]) setCache[key] = buildSet(key);
      return setCache[key];
    }

    /* 切走只是藏起来：保留 DOM 和已解码的位图。visibility 不影响正在跑的
       WAAPI 动画，动画结束后再 cancel 释放合成层。 */
    function hideSet(el) {
      if (!el) return;
      el.classList.remove("is-changing");
      el.style.visibility = "hidden";
      if (el.getAnimations) {
        el.getAnimations().forEach(function (a) { a.cancel(); });
      }
    }

    function showSet(el) {
      if (!el) return;
      el.style.visibility = "visible";
    }

    function whenReady(img, ms) {
      return new Promise(function (resolved) {
        if (!img || img.complete) return resolved();
        var timer = setTimeout(done, ms);
        function done() {
          clearTimeout(timer);
          img.removeEventListener("load", done);
          img.removeEventListener("error", done);
          resolved();
        }
        img.addEventListener("load", done);
        img.addEventListener("error", done);
      });
    }

    function syncMeter() {
      ticks = [];
      if (!meter) return;
      meter.replaceChildren();
      imgs.forEach(function () {
        var tick = document.createElement("span");
        tick.className = "stage__tick";
        meter.appendChild(tick);
      });
      ticks = Array.prototype.slice.call(meter.children);
      lastTick = -1;
    }

    function paint(p) {
      var n = imgs.length;

      if (n > 1) {
        var pos = p * (n - 1);
        var i = Math.min(n - 2, Math.floor(pos));
        var f = pos - i;
        /* 段内前 70% 稳稳停在当前姿势，只在后 30% 完成擦除。
           窗口越窄，用户越不容易停在"两张半截人"的中间态；
           真停住了还有下面的 snapToPose 负责归位。 */
        var t = f <= 0.7 ? 0 : (f - 0.7) / 0.3;
        t = t * t * (3 - 2 * t);

        for (var k = 0; k < n; k++) {
          var node = imgs[k];
          /* 两张图固定在同一个位置，只推裁剪边界：新图从右往左盖过旧图。
             平移整张图会让两个人物同时露出半截（人物几乎占满画布宽），
             裁剪不会，看起来是同一个人被替换掉 */
          if (k === i) {
            node.style.clipPath = t > 0.002 ? "inset(0 " + (t * 100).toFixed(2) + "% 0 0)" : "none";
          } else if (k === i + 1) {
            node.style.clipPath = "inset(0 0 0 " + ((1 - t) * 100).toFixed(2) + "%)";
          } else {
            node.style.clipPath = "inset(0 100% 0 0)";
          }
        }

        var tickIndex = t > 0.5 ? i + 1 : i;
        if (tickIndex !== lastTick) {
          lastTick = tickIndex;
          ticks.forEach(function (tick, idx) {
            tick.classList.toggle("is-active", idx === tickIndex);
          });
          if (countEl) countEl.textContent = pad2(tickIndex + 1) + " / " + pad2(n);
        }
      } else if (imgs[0]) {
        /* 只有一张（或某套只配了一张）时不能走上面的裁剪分支：
           n === 1 会让 i 算成 -1，全部被裁没 */
        imgs[0].style.clipPath = "none";
        if (lastTick !== 0) {
          lastTick = 0;
          ticks.forEach(function (tick, idx) {
            tick.classList.toggle("is-active", idx === 0);
          });
          if (countEl) countEl.textContent = "01 / 01";
        }
      }

      if (copy) {
        /* 前 18% 留给标题，之后在 32% 的距离里退干净。
           退得太晚会在中间留一层灰字浮在立绘上，像重影 */
        var fade = Math.max(0, Math.min(1, (p - 0.18) / 0.32));
        copy.style.opacity = (1 - fade).toFixed(3);
        copy.style.transform = "translate3d(0," + (-fade * 28).toFixed(1) + "px,0)";
      }

      /* 文案退场后左半屏会空出来，让主体随进度往中间走一段补位。
         位移量按屏宽取，窄屏在 CSS 里已经改成居中，不参与这条。 */
      var travel = Math.min(window.innerWidth * 0.3, 420);
      layer.style.setProperty("--stage-shift", (-p * travel).toFixed(1) + "px");
      /* 刻度条用同一份进度画连续填充，不再靠"第几格亮"猜位置 */
      if (meter) meter.style.setProperty("--stage-p", (p * 100).toFixed(2) + "%");

      if (cue) {
        cue.style.opacity = p > 0.62 ? Math.min(1, (p - 0.62) / 0.2).toFixed(2) : "0";
        var cueText = p > 0.9 ? "到底了 · 回歌单" : "继续向下 · 下一张";
        if (cue.textContent !== cueText) cue.textContent = cueText;
      }
    }

    /* 换上一套衣服。animate=false 用于首屏；immediate=true 表示不等图就绪，
       直接挂上去（首屏本来就要等第一张，藏起来反而多闪一次空白）。 */
    function mount(key, animate, immediate) {
      var target = resolve(key);
      if (!target) return;
      var built = getSet(target);
      var mine = ++token;
      var prevSet = currentSet;
      if (prevSet === built.el) return;

      if (!immediate) {
        built.el.style.opacity = "0";
        /* 等新衣服到位时旧姿势先虚一下，点主题立刻有反馈，
           而不是干等半秒什么都没发生 */
        if (prevSet) prevSet.classList.add("is-changing");
      }
      /* 快速连点：这套的推入动画可能还没跑完，fill:both 把 transform
         锁在半路。先取消，让它回到 CSS 原位再重新推。 */
      if (built.el.getAnimations) {
        built.el.getAnimations().forEach(function (a) { a.cancel(); });
      }
      if (!built.el.isConnected) layer.appendChild(built.el);
      showSet(built.el);

      function commit() {
        if (mine !== token) {
          hideSet(built.el);
          if (prevSet) prevSet.classList.remove("is-changing");
          return;
        }
        built.el.style.opacity = "";
        if (prevSet) prevSet.classList.remove("is-changing");
        currentSet = built.el;
        currentKey = target;
        imgs = built.imgs;
        syncMeter();
        paint(lastP < 0 ? 0 : lastP);
        /* 万一当前这套只有一张、换到多张的那套才需要接管滚动 */
        if (imgs.length > 1) goLive();
        lift(built.imgs, target);

        if (!prevSet) return;
        if (!animate || reduce) {
          hideSet(prevSet);
          return;
        }

        /* 整套左推右进：两个完整的人交替，中间不会露出半截拼接。
           走的是合成层变换，跟滚动里那条 clip-path 各管各的，互不打架。
           旧套左移让位后不是硬切消失，而是化成雾散掉——后 45% 同时
           加模糊、提亮、微缩、降透明度。duration 比新套长，等散完再收。 */
        var DUR = 560;
        var FADE = 760;
        var EASE = MOTION_EASE;
        built.el.animate(
          [
            { transform: "translate3d(100%,0,0)", opacity: 0.35 },
            { transform: "translate3d(0,0,0)", opacity: 1 }
          ],
          { duration: DUR, easing: EASE, fill: "both" }
        );
        /* 等图期间旧套被 is-changing 糊过一层，第一帧继承当前 filter，
           否则会先"啪"地变清晰再化雾，中间跳一下 */
        var startFilter = window.getComputedStyle(prevSet).filter;
        if (!startFilter || startFilter === "none") startFilter = "blur(0px)";
        var gone = prevSet.animate(
          [
            { transform: "translate3d(0,0,0) scale(1)", opacity: 1, filter: startFilter, offset: 0 },
            { transform: "translate3d(-58%,0,0) scale(0.99)", opacity: 1, filter: "blur(0.6px) brightness(1)", offset: 0.55 },
            { transform: "translate3d(-100%,0,0) scale(0.96)", opacity: 0,
              filter: "blur(18px) brightness(1.45) saturate(0.6)", offset: 1 }
          ],
          { duration: FADE, easing: EASE, fill: "both" }
        );
        var drop = function () {
          if (prevSet === currentSet) return;
          hideSet(prevSet);
        };
        gone.finished.then(drop).catch(drop);
        /* finished 在后台标签页可能一直不 resolve，兜底自己收 */
        setTimeout(drop, FADE + 320);
      }

      if (immediate) commit();
      else whenReady(built.imgs[0], 520).then(commit);
    }

    var top = 0;
    var range = 1;
    var frame = 0;

    function measure() {
      var rect = el.getBoundingClientRect();
      top = rect.top + window.scrollY;
      range = Math.max(1, el.offsetHeight - window.innerHeight);
    }

    function onScroll() {
      /* 舞台现在只在「炸虾是GOAT」这一页：别的页滚动再长也不该驱动它。
         首屏加载时视图还是 hidden，几何为 0，进页时由 vsl:pagechange 重量。 */
      if (!live || root.getAttribute("data-page") !== "goat") return;
      if (frame) return;
      frame = requestAnimationFrame(function () {
        frame = 0;
        var p = (window.scrollY - top) / range;
        if (p < 0) p = 0;
        else if (p > 1) p = 1;
        if (Math.abs(p - lastP) < 0.0008) return;
        lastP = p;
        paint(p);
        scheduleSnap();
      });
    }

    /* 滚动停下后如果恰好卡在两张姿势的擦除中间，自动归位到最近那张的
       稳定区。不然一松手就是两个半截人拼在一起，怎么看都像坏了。
       稳定中心取每段的 0.35：擦除结束还有一截缓冲，不会一归位就又开切。 */
    var snapTimer = 0;
    var snapping = false;

    function snapToPose() {
      if (!live || snapping || root.getAttribute("data-page") !== "goat") return;
      var n = imgs.length;
      if (n < 2) return;
      var p = (window.scrollY - top) / range;
      /* 舞台两端的尽头不归位，否则用户想滚去页尾会被拽回来 */
      if (p < 0.02 || p > 0.98) return;
      var pos = p * (n - 1);
      var i = Math.min(n - 2, Math.floor(pos));
      var f = pos - i;
      if (f <= 0.7 || f >= 1) return;
      var targetPos = Math.min(n - 1, (f > 0.85 ? i + 1 : i) + 0.35);
      var targetY = top + (targetPos / (n - 1)) * range;
      snapping = true;
      window.scrollTo({ top: targetY, behavior: reduce ? "auto" : "smooth" });
      /* 平滑滚动期间会持续触发 scroll，用标志挡住重复归位；
         时间兜底防止 scrollend 在某些浏览器不兑现 */
      window.setTimeout(function () { snapping = false; }, reduce ? 60 : 620);
    }

    function scheduleSnap() {
      window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(snapToPose, 220);
    }

    function onResize() {
      if (root.getAttribute("data-page") !== "goat") return;
      measure();
      lastP = -1;
      onScroll();
    }

    function goLive() {
      if (live || reduce) return;
      live = true;
      /* 能接管滚动才撑高舞台；撑高一屏就等于多给一屏滚动空间 */
      el.classList.add("is-live");
      syncBar();
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onResize, { passive: true });
      document.addEventListener("vsl:pagechange", function () {
        /* 离开 goat 后别再归位，不然下一页滚到一半会被拽回舞台 */
        window.clearTimeout(snapTimer);
        snapping = false;
        /* 切回歌单时 stage 刚从 hidden 里出来，几何要重量 */
        requestAnimationFrame(onResize);
      });
      lastP = -1;
      onScroll();
    }

    /* 顶栏高度是 sticky 舞台的起算点，量一次写进 --barh */
    function syncBar() {
      var bar = document.querySelector(".topbar");
      root.style.setProperty("--barh", (bar ? bar.offsetHeight : 68) + "px");
      measure();
    }

    /* HTML 里那张占位图先清掉，整套由脚本重建（避免和第一套重复挂载） */
    layer.replaceChildren();

    var initTheme = root.getAttribute("data-theme") || "light";
    mount(savedOutfit || themeOutfit[initTheme] || defaultKey, false, true);
    if (imgs.length > 1) goLive();
    schedulePrefetch();

    return {
      refresh: function () {
        measure();
        lastP = -1;
        onScroll();
      },
      current: function () { return currentKey; },
      /* 造型下拉调用：整套衣服推走再推入。跟主题扩散各走各的，互不触发。 */
      setOutfit: function (key, animate) {
        var target = resolve(key);
        if (!target || target === currentKey) return;
        mount(target, animate !== false, false);
      },
      /* 鼠标扫过造型项 / 触屏按下时抢先拉那一套 */
      prefetch: function (key, onlyFirst) {
        if (!outfits || !outfits[key]) return;
        queuePrefetch(onlyFirst ? outfits[key].slice(0, 1) : outfits[key], true);
      }
    };
  })();


  function normalize(text) {
    return String(text || "").toLowerCase().replace(/\s+/g, "");
  }

  /* ---------- 拼音搜索 ----------
     中文站通用做法：原文、全拼、首字母、混拼（zhoujl / zhoujielun）都能命中，
     多音字按全部读音匹配；排序上原文命中 > 标题拼音 > 歌手/备注拼音。
     表在 data/pinyin.js（GB2312 6763 字按音节分组，约 28KB），
     表缺席就退化成纯原文子串匹配，不会报错。 */
  var PY_READINGS = (function () {
    var groups = window.PINYIN_SYLLABLES;
    if (!groups) return null;
    var map = Object.create(null);
    Object.keys(groups).forEach(function (syllable) {
      var chars = groups[syllable];
      for (var i = 0; i < chars.length; i++) {
        var ch = chars[i];
        if (!map[ch]) map[ch] = [];
        map[ch].push(syllable);
      }
    });
    return map;
  })();

  function toInitials(text) {
    if (!PY_READINGS) return "";
    var out = "";
    var source = String(text || "").toLowerCase();
    for (var i = 0; i < source.length; i++) {
      var ch = source[i];
      var readings = PY_READINGS[ch];
      if (readings && readings.length) out += readings[0].charAt(0);
      /* 英文与数字原样留下：「恋爱ing」→ laing，「Wui229」→ wui229 */
      else if (/[a-z0-9]/.test(ch)) out += ch;
      else if (ch === " ") out += " ";
    }
    return out;
  }

  /* 把文本拆成连续可拼音/字母匹配的片段：汉字存全部读音，英文数字存字面字符，
     空格和标点断开片段，避免把「周杰伦 中文」拼成跨字段的假匹配。 */
  function toPinyinRuns(text) {
    if (!PY_READINGS) return [];
    var runs = [];
    var current = null;
    var source = String(text || "").toLowerCase();
    for (var i = 0; i < source.length; i++) {
      var ch = source[i];
      var readings = PY_READINGS[ch];
      if (readings) {
        if (!current) { current = []; runs.push(current); }
        current.push(readings);
      } else if (/[a-z0-9]/.test(ch)) {
        if (!current) { current = []; runs.push(current); }
        current.push([ch]);
      } else {
        current = null;
      }
    }
    return runs;
  }

  /* 逐字前缀匹配：每个汉字可吞掉查询里的 1..n 个字母（必须是某个读音的前缀），
     所以 zhou、zjl、zhoujl、zhoujielun、jielun 都能命中「周杰伦」。 */
  function matchRun(run, index, token, pos, memo) {
    if (pos === token.length) return true;
    if (index >= run.length) return false;
    var key = index + ":" + pos;
    if (key in memo) return memo[key];
    var readings = run[index];
    for (var r = 0; r < readings.length; r++) {
      var py = readings[r];
      var maxK = Math.min(py.length, token.length - pos);
      for (var k = 1; k <= maxK; k++) {
        if (token.substr(pos, k) !== py.substr(0, k)) break;
        if (matchRun(run, index + 1, token, pos + k, memo)) {
          memo[key] = true;
          return true;
        }
      }
    }
    memo[key] = false;
    return false;
  }

  function pinyinTokenInRuns(runs, token) {
    if (!runs || !runs.length || !token) return false;
    for (var i = 0; i < runs.length; i++) {
      var run = runs[i];
      var memo = Object.create(null);
      for (var start = 0; start < run.length; start++) {
        if (matchRun(run, start, token, 0, memo)) return true;
      }
    }
    return false;
  }

  /* 按空格/逗号切词，全部命中才算（AND）。
     以前 normalize 把空格吃掉，「周杰伦 安静」这种两段查询直接失效。 */
  function tokenize(value) {
    return String(value || "")
      .toLowerCase()
      .split(/[\s,，、·]+/)
      .filter(Boolean);
  }

  /* 复制是这站最高频的动作，Android 补一记 8ms 触感；
     iOS 没有 vibrate，靠行内打勾和 toast 兜住 */
  function haptic() {
    if (typeof navigator.vibrate !== "function") return;
    try {
      navigator.vibrate(8);
    } catch (error) {
      /* 被策略拦掉就算了，不值得为震动写降级 */
    }
  }

  function flash(message) {
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove("is-visible");
    }, 1800);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      /* 全站 user-select: none，这里必须显式放开，否则 select() 选不中，execCommand 拿不到内容 */
      area.style.webkitUserSelect = "text";
      area.style.userSelect = "text";
      document.body.appendChild(area);
      area.select();
      try {
        var ok = document.execCommand("copy");
        document.body.removeChild(area);
        ok ? resolve() : reject(new Error("copy failed"));
      } catch (error) {
        document.body.removeChild(area);
        reject(error);
      }
    });
  }

  function copySong(song) {
    haptic();
    copyText(song.title).then(
      function () { flash("已复制：" + song.title); },
      function () { flash("复制失败，请检查浏览器的剪贴板权限"); }
    );
  }

  /* ---------- 唱片封套墙 ----------
     视觉与布局照 Folia 的 Bravais 海报墙：12 列（手机 6 列）单位格 + 8px 缝隙，
     每 12（手机 6）张按一套模板拼成大小不一的满版封面：6×4、4×4、3×4、3×2、2×2……
     模板必须拼满整块、不留空洞；不同块轮换变体与镜像，整面墙就不会退化成等大网格。
     桌面未筛选时是一面可以按住拖拽的无限墙：2×2 块里 48 个位置把 36 首循环排满，
     相机没有边界，块坐标按视口范围用对象池回收；搜索 / 筛选后退回有限拼贴，
     手机端保持纵向拼贴滚动。
     封面来自 data/streamer.js 的 cover 字段（本地 assets/covers）。 */
  var WALL_GAP = 8;
  var WALL_MOBILE_QUERY = "(max-width: 760px)";

  /* 桌面 12 列模板：块高 8 行、12 张，四套变体来自 Folia 的 12×8 块模板 */
  var WALL_DESKTOP_FULL = [
    { h: 8, slots: [[0,0,3,2],[3,0,6,4],[9,0,3,2],[0,2,3,2],[9,2,3,4],[0,4,4,4],[4,4,2,2],[6,4,3,2],[4,6,2,2],[6,6,2,2],[8,6,2,2],[10,6,2,2]] },
    { h: 8, slots: [[0,0,2,3],[2,0,2,3],[4,0,2,3],[6,0,6,4],[0,3,6,2],[6,4,2,4],[8,4,2,4],[10,4,2,2],[0,5,2,3],[2,5,2,3],[4,5,2,3],[10,6,2,2]] },
    { h: 8, slots: [[0,0,6,4],[6,0,6,3],[6,3,4,3],[10,3,2,2],[0,4,4,2],[4,4,2,2],[10,5,2,3],[0,6,2,2],[2,6,2,2],[4,6,2,2],[6,6,2,2],[8,6,2,2]] },
    { h: 8, slots: [[0,0,2,2],[2,0,2,2],[4,0,4,3],[8,0,2,4],[10,0,2,4],[0,2,2,3],[2,2,2,2],[4,3,4,3],[2,4,2,2],[8,4,4,4],[0,5,2,3],[2,6,6,2]] }
  ];
  /* 搜索 / 筛选后不足 12 张的余数模板：1 到 11 张都拼成一块满格的紧凑小拼贴 */
  var WALL_DESKTOP_REM = [null,
    { h: 4, slots: [[3,0,6,4]] },
    { h: 4, slots: [[0,0,6,4],[6,0,6,4]] },
    { h: 4, slots: [[0,0,3,4],[3,0,6,4],[9,0,3,4]] },
    { h: 4, slots: [[0,0,6,4],[6,0,3,4],[9,0,3,2],[9,2,3,2]] },
    { h: 4, slots: [[0,0,3,2],[0,2,3,2],[3,0,6,4],[9,0,3,2],[9,2,3,2]] },
    { h: 6, slots: [[0,0,6,4],[6,0,3,3],[9,0,3,3],[0,4,4,2],[4,4,2,2],[6,3,6,3]] },
    { h: 6, slots: [[0,0,6,2],[0,2,6,2],[6,0,3,3],[9,0,3,3],[0,4,4,2],[4,4,2,2],[6,3,6,3]] },
    { h: 6, slots: [[0,0,3,4],[3,0,3,4],[6,0,3,3],[9,0,3,3],[0,4,2,2],[2,4,2,2],[4,4,2,2],[6,3,6,3]] },
    { h: 6, slots: [[0,0,3,4],[3,0,3,4],[6,0,3,3],[9,0,3,3],[0,4,2,2],[2,4,2,2],[4,4,2,2],[6,3,3,3],[9,3,3,3]] },
    { h: 8, slots: [[0,0,3,2],[0,2,3,2],[3,0,6,4],[9,0,3,2],[9,2,3,2],[0,4,6,4],[6,4,3,2],[9,4,3,2],[6,6,3,2],[9,6,3,2]] },
    { h: 10, slots: [[0,0,3,2],[0,2,3,2],[3,0,6,4],[9,0,3,2],[9,2,3,2],[0,4,6,4],[6,4,3,3],[9,4,3,3],[0,8,4,2],[4,8,2,2],[6,7,6,3]] }
  ];

  /* 手机 6 列模板：块高 9~11 行、6 张，全宽大图与半宽图交错 */
  var WALL_MOBILE_FULL = [
    { h: 10, slots: [[0,0,6,3],[0,3,3,3],[3,3,3,3],[0,6,3,2],[3,6,3,2],[0,8,6,2]] },
    { h: 9, slots: [[0,0,3,5],[3,0,3,2],[3,2,3,3],[0,5,3,2],[3,5,3,2],[0,7,6,2]] },
    { h: 9, slots: [[3,0,3,5],[0,0,3,2],[0,2,3,3],[0,5,3,2],[3,5,3,2],[0,7,6,2]] },
    { h: 11, slots: [[0,0,3,4],[3,0,3,4],[0,4,3,5],[3,4,3,3],[3,7,3,2],[0,9,6,2]] }
  ];
  var WALL_MOBILE_REM = [null,
    { h: 4, slots: [[1,0,4,4]] },
    { h: 4, slots: [[0,0,3,4],[3,0,3,4]] },
    { h: 6, slots: [[0,0,6,3],[0,3,3,3],[3,3,3,3]] },
    { h: 7, slots: [[0,0,3,4],[3,0,3,4],[0,4,3,3],[3,4,3,3]] },
    { h: 8, slots: [[0,0,6,3],[0,3,3,3],[3,3,3,3],[0,6,3,2],[3,6,3,2]] }
  ];

  var WALL_DESKTOP = { id: "desktop", cols: 12, blocks: WALL_DESKTOP_FULL, order: [0, 2, 1, 3], remainders: WALL_DESKTOP_REM };
  var WALL_MOBILE = { id: "mobile", cols: 6, blocks: WALL_MOBILE_FULL, order: [0, 1, 2, 3], remainders: WALL_MOBILE_REM };
  var wallMode = "";

  /* 无限墙的世界单位（px）：单位格 86 + 缝隙 8 = 步距 94；
     块跨距 12×94=1128、8×94=752，块内卡片宽高 = 跨数×94 - 8（2×2 卡 180，6×4 卡 556×368）。
     数值和 Folia 在 1440 屏上的 128 世界格 ×0.76 缩放基本一致，且不需要整体缩放文字。 */
  var INF_CELL = 86;
  var INF_PITCH = INF_CELL + WALL_GAP;           /* 94 */
  var INF_BLOCK_W = INF_PITCH * 12;              /* 1128 */
  var INF_BLOCK_H = INF_PITCH * 8;               /* 752 */
  var INF_DRAG_THRESHOLD = 6;
  var INF_INERTIA = { minSpeed: 60, maxSpeed: 3200, timeConstant: 300, restSpeed: 24 };

  var wallEl = document.querySelector(".wall");
  var wallHint = document.getElementById("wallHint");

  var currentSongIndex = -1;
  var wallInfiniteActive = false;
  var wallRendered = false;
  var wallResizeRaf = 0;
  /* 陈列方式：「无限墙」沿用原 Folia 无限拖拽；「唱片环」是立体封面转盘；
     「策展墙」是杂志式滚动展陈。选择写进 localStorage，下次直接回到同一种。 */
  var wallDisplay = "infinite";

  var infinite = {
    pool: [],
    map: Object.create(null),
    camX: 0,
    camY: 0,
    viewW: 0,
    viewH: 0,
    raf: 0,
    drag: null,
    suppressClick: false
  };

  function isWallMobile() {
    var mobile = false;
    try {
      mobile = !!(window.matchMedia && window.matchMedia(WALL_MOBILE_QUERY).matches);
    } catch (error) {
      mobile = false;
    }
    return mobile;
  }

  function wallSpec() {
    return isWallMobile() ? WALL_MOBILE : WALL_DESKTOP;
  }

  /* ---------- 磁贴骨架：有限拼贴与无限墙共用，可重复填歌 ---------- */
  function markTileCopied(tile, song) {
    tile.classList.add("is-copied");
    tile.setAttribute("aria-label", "已复制 " + song.title + " — " + song.artist);
    clearTimeout(tile._copiedTimer);
    tile._copiedTimer = setTimeout(function () {
      tile.classList.remove("is-copied");
      var idx = parseInt(tile.dataset.songIndex, 10);
      var cur = data.songs[idx];
      if (cur) tile.setAttribute("aria-label", "复制 " + cur.title + " — " + cur.artist);
    }, 1500);
  }

  function buildTileSkeleton(orderIndex, eager) {
    var tile = document.createElement("button");
    tile.type = "button";
    tile.className = "tile reveal";
    if (orderIndex !== undefined) tile.style.setProperty("--i", String(Math.min(orderIndex, 10)));

    var parts = { tile: tile };

    var art = document.createElement("img");
    art.className = "tile__art";
    art.alt = "";
    art.decoding = "async";
    art.loading = eager ? "eager" : "lazy";
    art.draggable = false;
    art.addEventListener("error", function () {
      tile.classList.add("is-fallback");
      art.hidden = true;
    });
    parts.art = art;

    var shade = document.createElement("span");
    shade.className = "tile__shade";
    shade.setAttribute("aria-hidden", "true");

    var tint = document.createElement("span");
    tint.className = "tile__tint";
    tint.setAttribute("aria-hidden", "true");

    var badge = document.createElement("span");
    badge.className = "tile__badge";
    badge.setAttribute("aria-hidden", "true");
    var idx = document.createElement("span");
    idx.className = "tile__index";
    badge.appendChild(idx);
    var lang = document.createElement("span");
    lang.className = "tile__lang";
    badge.appendChild(lang);
    parts.index = idx;
    parts.lang = lang;

    var body = document.createElement("span");
    body.className = "tile__body";
    var title = document.createElement("strong");
    title.className = "tile__title";
    var artist = document.createElement("small");
    artist.className = "tile__artist";
    body.appendChild(title);
    body.appendChild(artist);
    parts.title = title;
    parts.artist = artist;

    var copy = document.createElement("span");
    copy.className = "tile__copy";
    copy.setAttribute("aria-hidden", "true");
    copy.innerHTML =
      '<svg class="tile__copy-icon" viewBox="0 0 24 24">' +
      '<rect x="9" y="9" width="11" height="11" rx="2"/>' +
      '<path d="M15 5H6a2 2 0 0 0-2 2v9"/>' +
      "</svg>" +
      '<svg class="tile__done-icon" viewBox="0 0 24 24">' +
      '<path d="m5 12.5 4.5 4.5L19 7"/>' +
      "</svg>";

    tile.appendChild(art);
    tile.appendChild(shade);
    tile.appendChild(tint);
    tile.appendChild(badge);
    tile.appendChild(body);
    tile.appendChild(copy);

    tile.addEventListener("click", function () {
      var songIndex = parseInt(tile.dataset.songIndex, 10);
      var song = data.songs[songIndex];
      if (!song) return;
      copySong(song);
      markTileCopied(tile, song);
    });

    return parts;
  }

  function fillTile(parts, song, songIndex) {
    var tile = parts.tile;
    tile.dataset.songIndex = String(songIndex);
    tile.setAttribute("aria-label", "复制 " + song.title + " — " + song.artist);
    parts.index.textContent = String(songIndex + 1).padStart(2, "0");
    var langLabel = song.lang ? (LANG_LABELS[song.lang] || song.lang) : "";
    parts.lang.textContent = langLabel;
    parts.lang.hidden = !langLabel;
    parts.title.textContent = song.title;
    var subtitle = song.artist || "";
    if (song.note) subtitle += (subtitle ? " · " : "") + song.note;
    if (song.version) subtitle = (subtitle ? song.version + " · " : song.version) + subtitle;
    parts.artist.textContent = subtitle;
    parts.art.hidden = false;
    if (song.cover) {
      tile.classList.remove("is-fallback");
      if (parts.art.getAttribute("src") !== song.cover) parts.art.src = song.cover;
    } else {
      tile.classList.add("is-fallback");
      parts.art.removeAttribute("src");
    }
    tile.classList.remove("is-copied");
    tile.classList.toggle("is-current", songIndex === currentSongIndex);
  }

  function makeTile(song, songIndex, orderIndex) {
    var parts = buildTileSkeleton(orderIndex, orderIndex < 12);
    parts.tile.style.setProperty("--i", String(Math.min(orderIndex, 10)));
    fillTile(parts, song, songIndex);
    return parts.tile;
  }

  function syncCurrentTiles() {
    if (!list) return;
    var tiles = list.querySelectorAll(".tile");
    for (var i = 0; i < tiles.length; i++) {
      tiles[i].classList.toggle("is-current", parseInt(tiles[i].dataset.songIndex, 10) === currentSongIndex);
    }
  }

  /* ---------- 有限拼贴布局：手机端 / 搜索筛选后的避洞拼贴 ---------- */
  function placeWallTile(tile, slot, rowOffset) {
    var x = slot[0], y = slot[1], cols = slot[2], rows = slot[3];
    tile.style.gridColumn = (x + 1) + " / span " + cols;
    tile.style.gridRow = (rowOffset + y + 1) + " / span " + rows;
    tile.dataset.cols = String(cols);
    tile.dataset.rows = String(rows);
  }

  /* 按顺序把当前可见磁贴铺进整块 + 余数模板；块与块之间换变体与朝向 */
  function layoutWallTiles() {
    if (!list || wallInfiniteActive) return;
    var spec = wallSpec();
    list.style.setProperty("--wall-cols", String(spec.cols));
    var tiles = list.querySelectorAll(".tile");
    var blockSize = spec.blocks[0].slots.length;
    var fullBlocks = Math.floor(tiles.length / blockSize);
    var remainder = tiles.length % blockSize;
    var index = 0;
    var rowOffset = 0;
    for (var b = 0; b < fullBlocks; b++) {
      var block = spec.blocks[spec.order[b % spec.order.length]];
      for (var s = 0; s < block.slots.length; s++) {
        placeWallTile(tiles[index++], block.slots[s], rowOffset);
      }
      rowOffset += block.h;
    }
    if (remainder > 0) {
      var tail = spec.remainders[remainder];
      for (var t = 0; t < tail.slots.length; t++) {
        placeWallTile(tiles[index++], tail.slots[t], rowOffset);
      }
    }
    wallMode = spec.id;
    updateWallMetrics();
  }

  /* 单位格宽 = (列表宽 - 缝隙总宽) / 列数；每张磁贴再按自己的宽度算撑满缝隙的悬停倍数 */
  function updateWallMetrics() {
    if (!list || wallInfiniteActive) return;
    var spec = wallSpec();
    if (spec.id !== wallMode) {
      layoutWallTiles();
      return;
    }
    var width = list.clientWidth;
    var cols = spec.cols;
    var cell = (width - (cols - 1) * WALL_GAP) / cols;
    if (!(cell > 0)) return;
    list.style.setProperty("--wall-cell", cell.toFixed(3) + "px");
    var tiles = list.querySelectorAll(".tile");
    for (var i = 0; i < tiles.length; i++) {
      var span = parseInt(tiles[i].dataset.cols, 10) || 1;
      var tileWidth = span * cell + (span - 1) * WALL_GAP;
      if (tileWidth > 0) {
        tiles[i].style.setProperty("--tile-pop", ((tileWidth + WALL_GAP) / tileWidth).toFixed(4));
      }
    }
  }

  /* ---------- 无限墙：块对象池 + 无边界相机 ---------- */
  function reflectSlot(slot, flip) {
    var x = slot[0], y = slot[1], cols = slot[2], rows = slot[3];
    if (flip & 1) x = 12 - x - cols;
    if (flip & 2) y = 8 - y - rows;
    return [x, y, cols, rows];
  }

  /* 块坐标哈希：决定每块用哪种镜像，重复的 2×2 周期里也有变化 */
  function hashBlock(cellX, cellY, localIndex) {
    var h = (Math.imul(cellX | 0, 0x9e3779b1) ^ Math.imul(cellY | 0, 0x85ebca6b) ^ Math.imul(localIndex + 1, 0x27d4eb2f)) | 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h ^= h >>> 12;
    return h >>> 0;
  }

  function createInfiniteBlock() {
    var el = document.createElement("div");
    el.className = "wall-block";
    el.hidden = true;
    var tiles = [];
    for (var i = 0; i < 12; i++) {
      var parts = buildTileSkeleton(i, true);
      parts.tile.classList.add("wall-tile");
      parts.tile.style.setProperty("--i", String(i));
      el.appendChild(parts.tile);
      tiles.push(parts);
    }
    return { el: el, tiles: tiles, bx: null, by: null, key: "" };
  }

  /* 某块某槽位在无限世界里的位置（模板变体 + 坐标哈希镜像，块内排版与 assignInfiniteBlock 一致） */
  function infiniteTileRect(bx, by, slotIndex) {
    var cellX = Math.floor(bx / 2);
    var localCol = bx - cellX * 2;
    var cellY = Math.floor(by / 2);
    var localRow = by - cellY * 2;
    var localIndex = localRow * 2 + localCol;
    var template = WALL_DESKTOP_FULL[(localCol + localRow * 2) % 4];
    var flip = hashBlock(cellX, cellY, localIndex) % 4;
    var slot = reflectSlot(template.slots[slotIndex], flip);
    var x = slot[0] * INF_PITCH;
    var y = slot[1] * INF_PITCH;
    var w = slot[2] * INF_PITCH - WALL_GAP;
    var h = slot[3] * INF_PITCH - WALL_GAP;
    return {
      relX: x,
      relY: y,
      w: w,
      h: h,
      cx: bx * INF_BLOCK_W + x + w / 2,
      cy: by * INF_BLOCK_H + y + h / 2,
      area: slot[2] * slot[3]
    };
  }

  function assignInfiniteBlock(block, bx, by) {
    var cellX = Math.floor(bx / 2);
    var localCol = bx - cellX * 2;
    var cellY = Math.floor(by / 2);
    var localRow = by - cellY * 2;
    var localIndex = localRow * 2 + localCol;
    var baseSlot = localIndex * 12;
    var songCount = data.songs.length;

    block.el.hidden = false;
    block.el.dataset.bx = String(bx);
    block.el.dataset.by = String(by);
    block.el.style.transform = "translate3d(" + (bx * INF_BLOCK_W) + "px," + (by * INF_BLOCK_H) + "px,0)";
    block.bx = bx;
    block.by = by;
    block.key = bx + "," + by;

    for (var i = 0; i < 12; i++) {
      var parts = block.tiles[i];
      var rect = infiniteTileRect(bx, by, i);
      parts.tile.style.left = rect.relX + "px";
      parts.tile.style.top = rect.relY + "px";
      parts.tile.style.width = rect.w + "px";
      parts.tile.style.height = rect.h + "px";
      parts.tile.style.setProperty("--tile-pop", ((rect.w + WALL_GAP) / rect.w).toFixed(4));
      var songIndex = (baseSlot + i) % songCount;
      fillTile(parts, data.songs[songIndex], songIndex);
    }
  }

  function ensureInfinitePool() {
    if (!wallEl) return false;
    var w = wallEl.clientWidth;
    var h = wallEl.clientHeight;
    if (!(w > 0 && h > 0)) return false;
    infinite.viewW = w;
    infinite.viewH = h;
    var cols = Math.ceil(w / INF_BLOCK_W) + 1;
    var rows = Math.ceil(h / INF_BLOCK_H) + 1;
    var needed = cols * rows;
    while (infinite.pool.length < needed) {
      var block = createInfiniteBlock();
      list.appendChild(block.el);
      infinite.pool.push(block);
    }
    return true;
  }

  /* 只保留当前视口会碰到的块；离开的块隐藏后进自由池，新进视口的块拿它顶替 */
  function updateInfiniteBlocks() {
    if (!wallInfiniteActive || !infinite.viewW || !infinite.viewH) return;
    var w = infinite.viewW, h = infinite.viewH;
    var minBx = Math.floor((-infinite.camX) / INF_BLOCK_W);
    var maxBx = Math.floor((-infinite.camX + w - 0.001) / INF_BLOCK_W);
    var minBy = Math.floor((-infinite.camY) / INF_BLOCK_H);
    var maxBy = Math.floor((-infinite.camY + h - 0.001) / INF_BLOCK_H);
    var desired = [];
    var desiredSet = Object.create(null);
    for (var by = minBy; by <= maxBy; by++) {
      for (var bx = minBx; bx <= maxBx; bx++) {
        var key = bx + "," + by;
        desired.push(key);
        desiredSet[key] = true;
      }
    }
    var free = [];
    for (var i = 0; i < infinite.pool.length; i++) {
      var block = infinite.pool[i];
      if (block.key && desiredSet[block.key]) continue;
      if (block.key) {
        delete infinite.map[block.key];
        block.key = "";
      }
      block.el.hidden = true;
      free.push(block);
    }
    for (var j = 0; j < desired.length; j++) {
      var want = desired[j];
      if (infinite.map[want]) continue;
      if (!free.length) {
        var extra = createInfiniteBlock();
        list.appendChild(extra.el);
        infinite.pool.push(extra);
        free.push(extra);
      }
      var target = free.pop();
      var comma = want.indexOf(",");
      var nbx = parseInt(want.slice(0, comma), 10);
      var nby = parseInt(want.slice(comma + 1), 10);
      assignInfiniteBlock(target, nbx, nby);
      infinite.map[want] = target;
    }
  }

  function applyInfiniteCamera() {
    if (!list || !wallInfiniteActive) return;
    list.style.transform = "translate3d(" + infinite.camX.toFixed(2) + "px," + infinite.camY.toFixed(2) + "px,0)";
    updateInfiniteBlocks();
  }

  function setInfiniteCamera(x, y) {
    infinite.camX = x;
    infinite.camY = y;
    applyInfiniteCamera();
  }

  function mountInfiniteWall() {
    wallInfiniteActive = true;
    infinite.map = Object.create(null);
    for (var i = 0; i < infinite.pool.length; i++) {
      var block = infinite.pool[i];
      block.key = "";
      block.bx = null;
      block.by = null;
      block.el.hidden = true;
    }
    list.replaceChildren();
    for (var j = 0; j < infinite.pool.length; j++) list.appendChild(infinite.pool[j].el);
    if (wallEl) wallEl.classList.add("wall--infinite");
    list.classList.add("list--infinite");
    if (wallHint) wallHint.hidden = false;
    wallMode = "infinite";
    if (ensureInfinitePool()) applyInfiniteCamera();
  }

  function unmountInfiniteWall() {
    if (!wallInfiniteActive) return;
    stopWallDrag();
    wallInfiniteActive = false;
    if (wallEl) wallEl.classList.remove("wall--infinite", "is-dragging");
    if (list) {
      list.classList.remove("list--infinite");
      list.style.transform = "";
    }
    if (wallHint) wallHint.hidden = true;
    for (var i = 0; i < infinite.pool.length; i++) infinite.pool[i].el.hidden = true;
    infinite.map = Object.create(null);
    wallMode = "";
  }

  /* ---------- 拖拽漫游与松手惯性（鼠标 / 触控笔；手机纵向滚动用有限墙） ---------- */
  function stopWallInertia() {
    if (infinite.raf) cancelAnimationFrame(infinite.raf);
    infinite.raf = 0;
  }

  function stopWallDrag() {
    stopWallInertia();
    if (infinite.drag && wallEl && wallEl.releasePointerCapture) {
      try { wallEl.releasePointerCapture(infinite.drag.id); } catch (error) { /* 已释放 */ }
    }
    infinite.drag = null;
    if (wallEl) wallEl.classList.remove("is-dragging");
  }

  function onWallPointerDown(event) {
    if (!wallInfiniteActive || infinite.drag) return;
    if (event.button !== 0 || !event.isPrimary) return;
    if (event.pointerType === "touch") return;
    if (wallFlight.active) stopWallFlight();
    if (wallEl && wallEl.classList.contains("has-found")) clearFoundTiles();
    stopWallInertia();
    infinite.suppressClick = false;
    infinite.drag = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      camX: infinite.camX,
      camY: infinite.camY,
      lastX: event.clientX,
      lastY: event.clientY,
      lastT: event.timeStamp,
      vx: 0,
      vy: 0,
      moved: false
    };
  }

  function onWallPointerMove(event) {
    var drag = infinite.drag;
    if (!drag || drag.id !== event.pointerId) return;
    var dx = event.clientX - drag.startX;
    var dy = event.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < INF_DRAG_THRESHOLD) return;
      drag.moved = true;
      infinite.suppressClick = true;
      if (wallEl) {
        wallEl.classList.add("is-dragging");
        if (wallEl.setPointerCapture) {
          try { wallEl.setPointerCapture(event.pointerId); } catch (error) { /* 不支持捕获也能继续 */ }
        }
      }
    }
    if (event.cancelable) event.preventDefault();
    var dt = event.timeStamp - drag.lastT;
    if (dt > 0) {
      drag.vx = (event.clientX - drag.lastX) / dt * 1000;
      drag.vy = (event.clientY - drag.lastY) / dt * 1000;
      drag.lastT = event.timeStamp;
    }
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    setInfiniteCamera(drag.camX + dx, drag.camY + dy);
  }

  function onWallPointerUp(event) {
    var drag = infinite.drag;
    if (!drag || drag.id !== event.pointerId) return;
    infinite.drag = null;
    if (wallEl) {
      wallEl.classList.remove("is-dragging");
      if (wallEl.hasPointerCapture && wallEl.hasPointerCapture(event.pointerId)) {
        try { wallEl.releasePointerCapture(event.pointerId); } catch (error) { /* 已释放 */ }
      }
    }
    if (!drag.moved) return;
    /* 拖完那一下 click 不能顺手复制了封套；没有 click 时下一拍自动解除 */
    setTimeout(function () { infinite.suppressClick = false; }, 0);
    var reduce = false;
    try { reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (error) { reduce = false; }
    var stale = event.timeStamp - drag.lastT > 80;
    var speed = Math.hypot(drag.vx, drag.vy);
    if (reduce || stale || speed < INF_INERTIA.minSpeed) return;

    var scale = Math.min(speed, INF_INERTIA.maxSpeed) / speed;
    var vx = drag.vx * scale;
    var vy = drag.vy * scale;
    var x = infinite.camX;
    var y = infinite.camY;
    var last = 0;
    var started = 0;
    var tau = INF_INERTIA.timeConstant;
    function coast(now) {
      if (!wallInfiniteActive) { infinite.raf = 0; return; }
      if (!started) { started = now; last = now; }
      var dt = Math.min(50, now - last) / 1000;
      last = now;
      x += vx * dt;
      y += vy * dt;
      var decay = Math.exp(-dt * 1000 / tau);
      vx *= decay;
      vy *= decay;
      setInfiniteCamera(x, y);
      if (Math.hypot(vx, vy) > INF_INERTIA.restSpeed && now - started < 2400) {
        infinite.raf = requestAnimationFrame(coast);
      } else {
        infinite.raf = 0;
      }
    }
    infinite.raf = requestAnimationFrame(coast);
  }

  function onWallPointerCancel(event) {
    if (!infinite.drag || infinite.drag.id !== event.pointerId) return;
    stopWallDrag();
  }

  function onWallClickCapture(event) {
    if (!infinite.suppressClick) return;
    infinite.suppressClick = false;
    if (event.detail !== 0) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  if (wallEl) {
    wallEl.addEventListener("pointerdown", onWallPointerDown);
    wallEl.addEventListener("click", onWallClickCapture, true);
    window.addEventListener("pointermove", onWallPointerMove, { passive: false });
    window.addEventListener("pointerup", onWallPointerUp);
    window.addEventListener("pointercancel", onWallPointerCancel);
    window.addEventListener("blur", stopWallDrag);
  }

  function queueSyncWallLayout() {
    if (wallResizeRaf) return;
    wallResizeRaf = requestAnimationFrame(function () {
      wallResizeRaf = 0;
      syncWallLayout();
    });
  }

  function handleWallViewportChange() {
    if (!wallEl || wallEl.clientWidth === 0) return;
    if (wallInfiniteActive) {
      if (ensureInfinitePool()) applyInfiniteCamera();
    } else {
      updateWallMetrics();
    }
  }

  /* 海报墙独立成页后始终展示完整歌单：桌面无限墙，手机 6 列纵向拼贴 */
  function renderWall() {
    if (!list) return;
    wallRendered = true;
    if (wallEl && wallEl.classList.contains("has-found")) clearFoundTiles();
    var wantInfinite = !isWallMobile() && data.songs.length > 0;
    if (wantInfinite) {
      mountInfiniteWall();
    } else {
      if (wallInfiniteActive) unmountInfiniteWall();
      list.replaceChildren.apply(
        list,
        INDEX.map(function (item, order) {
          item.el.style.setProperty("--i", String(Math.min(order, 10)));
          return item.el;
        })
      );
      layoutWallTiles();
    }
    if (list) {
      list.classList.remove("is-ready");
      clearTimeout(wallReadyTimer);
      wallReadyTimer = setTimeout(function () {
        if (list) list.classList.add("is-ready");
      }, 1300);
    }
  }

  /* 顶栏高度写进 --barh：无限墙 / 唱片环按它算满屏高度，减弱动效下舞台不接管也能量准 */
  function syncTopbarHeight() {
    var bar = document.querySelector(".topbar");
    if (!bar) return;
    var h = bar.offsetHeight;
    if (h > 0) root.style.setProperty("--barh", h + "px");
  }

  /* 视口变化、换页或换陈列方式：只驱动当前显示中的那一块 */
  function syncWallLayout() {
    if (!wallEl || currentPage !== "wall") return;
    syncTopbarHeight();
    syncWallModeThumb();
    if (wallDisplay === "infinite") {
      if (wallEl.clientWidth === 0) return;
      if (!wallRendered) {
        renderWall();
        return;
      }
      var wantInfinite = !isWallMobile() && data.songs.length > 0;
      if (wantInfinite !== wallInfiniteActive) {
        renderWall();
        return;
      }
      handleWallViewportChange();
      return;
    }
    if (wallDisplay === "ring") {
      ensureRingBuilt();
      ringLayout();
      return;
    }
    if (wallDisplay === "curated") {
      ensureCuratedBuilt();
      curatedOnShow();
    }
  }

  /* ==========================================================================
     海报墙 · 陈列方式切换（无限墙 / 唱片环 / 策展墙）
     --------------------------------------------------------------------------
     三种陈列共用同一个全屏暗色墙页，顶栏下方一条悬浮玻璃分段条切换。
     选择存 localStorage；切到非「无限墙」时暂停拖拽与自动飞行，防止隐藏节点继续跑动画。
     ========================================================================== */
  var ringPanelEl = document.getElementById("ringPanel");
  var ringStageEl = document.getElementById("ringStage");
  var ringOrbitEl = document.getElementById("ringOrbit");
  var ringPrevBtn = document.getElementById("ringPrev");
  var ringNextBtn = document.getElementById("ringNext");
  var ringIndexEl = document.getElementById("ringIndex");
  var ringTotalEl = document.getElementById("ringTotal");
  var ringTitleEl = document.getElementById("ringTitle");
  var ringArtistEl = document.getElementById("ringArtist");
  var ringMetaEl = ringPanelEl ? ringPanelEl.querySelector(".ring-meta") : null;
  var curatedPanelEl = document.getElementById("curatedPanel");
  var curatedEl = document.getElementById("curatedWall");
  var wallModesEl = document.getElementById("wallModes");
  var wallModeButtons = wallModesEl ? Array.prototype.slice.call(wallModesEl.querySelectorAll(".wall-mode")) : [];
  var wallThumbEl = wallModesEl ? wallModesEl.querySelector(".wall-modes__thumb") : null;

  var WALL_DISPLAY_KEY = "vsl-wall-display";
  var WALL_DISPLAYS = ["infinite", "ring", "curated"];
  wallDisplay = (function () {
    var saved = "";
    try { saved = window.localStorage.getItem(WALL_DISPLAY_KEY) || ""; } catch (error) { saved = ""; }
    return WALL_DISPLAYS.indexOf(saved) !== -1 ? saved : "infinite";
  })();

  /* html 上挂了 scroll-behavior: smooth：程序性回到顶部 / 逐帧滚动必须临时关掉它，
     否则每帧 scrollTo 都会变成新的平滑动画，长距离定位会一直追不上目标 */
  function setInstantWindowScroll(on) {
    document.documentElement.style.scrollBehavior = on ? "auto" : "";
  }

  function scrollWindowInstant(y) {
    var style = document.documentElement.style;
    var prev = style.scrollBehavior;
    style.scrollBehavior = "auto";
    window.scrollTo(0, y);
    style.scrollBehavior = prev;
  }

  function pad2(value) {
    return value < 10 ? "0" + value : String(value);
  }

  /* 歌手 + 备注 + 版本，纯文本（HTML 侧自行转义） */
  function songCredit(song) {
    var sub = song.artist || "";
    if (song.note) sub += (sub ? " · " : "") + song.note;
    if (song.version) sub += (sub ? " · " : "") + song.version;
    return sub;
  }

  function wallDisplayPanel(mode) {
    if (mode === "infinite") return wallEl;
    if (mode === "ring") return ringPanelEl;
    if (mode === "curated") return curatedPanelEl;
    return null;
  }

  function applyWallDisplayChrome(animate) {
    root.setAttribute("data-wall-display", wallDisplay);
    if (wallEl) wallEl.hidden = wallDisplay !== "infinite";
    if (ringPanelEl) ringPanelEl.hidden = wallDisplay !== "ring";
    if (curatedPanelEl) curatedPanelEl.hidden = wallDisplay !== "curated";
    for (var i = 0; i < wallModeButtons.length; i++) {
      var btn = wallModeButtons[i];
      var on = btn.getAttribute("data-wall-mode") === wallDisplay;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.tabIndex = on ? 0 : -1;
    }
    if (animate) {
      var panel = wallDisplayPanel(wallDisplay);
      if (panel) {
        panel.classList.remove("is-panel-in");
        void panel.offsetWidth;
        panel.classList.add("is-panel-in");
        clearTimeout(panel._panelInTimer);
        panel._panelInTimer = setTimeout(function () {
          panel.classList.remove("is-panel-in");
        }, 520);
      }
    }
  }

  function syncWallModeThumb() {
    if (!wallModesEl || !wallThumbEl) return;
    var active = null;
    for (var i = 0; i < wallModeButtons.length; i++) {
      if (wallModeButtons[i].classList.contains("is-active")) active = wallModeButtons[i];
    }
    if (!active) return;
    var width = active.offsetWidth;
    if (!width) return;
    var modesRect = wallModesEl.getBoundingClientRect();
    var activeRect = active.getBoundingClientRect();
    wallThumbEl.style.width = width + "px";
    wallThumbEl.style.transform = "translateX(" + (activeRect.left - modesRect.left).toFixed(2) + "px)";
    wallModesEl.classList.add("has-thumb");
  }

  function setWallDisplay(mode) {
    if (WALL_DISPLAYS.indexOf(mode) === -1) mode = "infinite";
    if (mode === wallDisplay) return;
    var prev = wallDisplay;
    wallDisplay = mode;
    try { window.localStorage.setItem(WALL_DISPLAY_KEY, mode); } catch (error) { /* 隐私模式忽略 */ }
    if (prev === "ring" && mode !== "ring") ringPause();
    if (prev === "curated" && mode !== "curated") clearCuratedFound();
    if (prev === "infinite" && mode !== "infinite") {
      stopWallDrag();
      if (wallFlight.active) stopWallFlight();
      clearFoundTiles();
    }
    applyWallDisplayChrome(true);
    if (currentPage !== "wall") return;
    scrollWindowInstant(0);
    if (mode === "infinite") {
      requestAnimationFrame(function () {
        syncWallLayout();
        syncWallModeThumb();
      });
    } else if (mode === "ring") {
      ensureRingBuilt();
      ringLayout();
      syncWallModeThumb();
    } else if (mode === "curated") {
      ensureCuratedBuilt();
      curatedOnShow();
      syncWallModeThumb();
    }
  }

  if (wallModesEl) {
    wallModesEl.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest(".wall-mode") : null;
      if (!btn || !wallModesEl.contains(btn)) return;
      setWallDisplay(btn.getAttribute("data-wall-mode"));
    });
    wallModesEl.addEventListener("keydown", function (event) {
      var key = event.key;
      if (key !== "ArrowLeft" && key !== "ArrowRight" && key !== "Home" && key !== "End") return;
      var idx = wallModeButtons.indexOf(document.activeElement);
      if (idx === -1) return;
      event.preventDefault();
      var next;
      if (key === "Home") next = 0;
      else if (key === "End") next = wallModeButtons.length - 1;
      else next = (idx + (key === "ArrowRight" ? 1 : -1) + wallModeButtons.length) % wallModeButtons.length;
      var target = wallModeButtons[next];
      setWallDisplay(target.getAttribute("data-wall-mode"));
      target.focus();
    });
  }

  applyWallDisplayChrome(false);
  syncTopbarHeight();
  window.addEventListener("resize", syncTopbarHeight, { passive: true });
  window.addEventListener("load", function () {
    syncTopbarHeight();
    syncWallModeThumb();
  });

  /* ==========================================================================
     唱片环：36 张封面立在一圈 3D 圆环上，正面最大最亮，地面是带纹路的黑胶转盘。
     拖动 / 滚轮 / 方向键旋转，松手带惯性并吸附到最近一张；点两侧封面转到正面，
     点正面封面复制歌名。电视抽中跳转时，环会转到那张封面并给一圈聚焦脉冲。
     ========================================================================== */
  var ringState = {
    built: false,
    eventsBound: false,
    items: [],
    count: 0,
    step: 10,
    angle: 0,
    vel: 0,
    target: 0,
    mode: "idle",        /* idle | drag | coast | snap | fly */
    raf: 0,
    lastFrame: 0,
    drag: null,
    suppressClick: false,
    fly: null,
    size: 220,
    radius: 820,
    persp: 2000,
    frontScale: 1.7,
    gain: 0.038,
    front: -1,
    metaTicked: false,
    wheelAccum: 0,
    wheelLastT: 0,
    landedIndex: undefined,
    foundTimer: 0
  };

  function ringBuildItem(i) {
    var song = data.songs[i];
    var item = document.createElement("button");
    item.type = "button";
    item.className = "ring-item";
    item.tabIndex = -1;
    item.dataset.songIndex = String(i);
    item.setAttribute("aria-label", "复制 " + song.title + " — " + song.artist);

    var frame = document.createElement("span");
    frame.className = "ring-item__frame";

    var art = document.createElement("img");
    art.className = "ring-item__art";
    art.alt = "";
    art.decoding = "async";
    art.loading = i < 10 ? "eager" : "lazy";
    art.draggable = false;
    if (song.cover) {
      art.src = song.cover;
      art.addEventListener("error", function () {
        art.hidden = true;
        item.classList.add("is-fallback");
      });
    } else {
      item.classList.add("is-fallback");
    }

    var sheen = document.createElement("span");
    sheen.className = "ring-item__sheen";
    sheen.setAttribute("aria-hidden", "true");

    var veil = document.createElement("span");
    veil.className = "ring-item__veil";
    veil.setAttribute("aria-hidden", "true");

    frame.appendChild(art);
    frame.appendChild(sheen);
    frame.appendChild(veil);

    var mirror = document.createElement("img");
    mirror.className = "ring-item__mirror";
    mirror.alt = "";
    mirror.decoding = "async";
    mirror.draggable = false;
    mirror.setAttribute("aria-hidden", "true");
    if (song.cover) mirror.src = song.cover;

    var label = document.createElement("span");
    label.className = "ring-item__label";
    label.setAttribute("aria-hidden", "true");
    label.textContent = song.title;

    var done = document.createElement("span");
    done.className = "ring-item__done";
    done.setAttribute("aria-hidden", "true");
    done.innerHTML = '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7"/></svg>';

    item.appendChild(frame);
    item.appendChild(mirror);
    item.appendChild(label);
    item.appendChild(done);
    return item;
  }

  function ensureRingBuilt() {
    if (ringState.built || !ringOrbitEl) return;
    ringState.built = true;
    var count = data.songs.length;
    ringState.count = count;
    ringState.step = count > 0 ? 360 / count : 10;
    ringOrbitEl.replaceChildren();
    ringState.items = [];
    for (var i = 0; i < count; i++) {
      var item = ringBuildItem(i);
      ringOrbitEl.appendChild(item);
      ringState.items.push(item);
    }
    if (ringTotalEl) ringTotalEl.textContent = "/ " + pad2(count);
    if (!ringState.eventsBound) {
      ringState.eventsBound = true;
      ringBindEvents();
    }
  }

  function ringModAngle(angle) {
    return ((angle + 180) % 360 + 360) % 360 - 180;
  }

  function ringNearestAngle(angle) {
    return Math.round(angle / ringState.step) * ringState.step;
  }

  function ringFrontIndex(angle) {
    var count = ringState.count;
    if (!count) return -1;
    return ((Math.round(-angle / ringState.step) % count) + count) % count;
  }

  function ringLayout() {
    if (!ringStageEl) return;
    ensureRingBuilt();
    var w = ringStageEl.clientWidth;
    var h = ringStageEl.clientHeight;
    if (!(w > 0 && h > 0) || !ringState.count) return;
    var mobile = w <= 760;
    var stepRad = ringState.step * Math.PI / 180;
    var sinStep = Math.sin(stepRad);
    if (!(sinStep > 0.02)) sinStep = 0.17365;
    /* F：正面封面在屏幕上的边长；k：环半径占透视距离的比例（决定透视强度）；
       spacing：相邻封面中心的屏幕间距 / F。由这三个量反推透视距离、半径和真实边长。 */
    var F = mobile ? Math.max(190, Math.min(w * 0.62, h * 0.5, 300))
      : Math.max(220, Math.min(w * 0.3, h * 0.52, 360));
    var k = mobile ? 0.36 : 0.42;
    var spacing = mobile ? 0.66 : 0.84;
    var size = F * (1 - k);
    var persp = spacing * F * (1 - k) / (k * sinStep);
    var radius = k * persp;
    if (!(persp > radius + 80) || !(size > 0)) return;
    ringState.size = size;
    ringState.radius = radius;
    ringState.persp = persp;
    ringState.frontScale = 1 / (1 - k);
    ringState.gain = 180 / (Math.PI * radius * ringState.frontScale);
    ringStageEl.style.setProperty("--ring-size", size.toFixed(2) + "px");
    ringStageEl.style.setProperty("--ring-persp", persp.toFixed(1) + "px");
    ringRender();
  }

  function ringSetFront(index) {
    if (index === ringState.front) return;
    var prev = ringState.front;
    ringState.front = index;
    if (prev >= 0 && ringState.items[prev]) ringState.items[prev].classList.remove("is-front");
    var item = ringState.items[index];
    if (item) item.classList.add("is-front");
    var song = data.songs[index];
    if (!song) return;
    if (ringIndexEl) ringIndexEl.textContent = pad2(index + 1);
    if (ringTitleEl) ringTitleEl.textContent = song.title;
    if (ringArtistEl) ringArtistEl.textContent = songCredit(song);
    if (ringStageEl) {
      ringStageEl.setAttribute("aria-label",
        "立体唱片环。正面是 " + song.title + "，" + song.artist +
        "。左右方向键旋转，回车复制正面歌名；也可以拖动、滚轮或点两侧封面。");
    }
    if (ringMetaEl) {
      if (ringState.metaTicked) {
        ringMetaEl.classList.remove("is-tick");
        void ringMetaEl.offsetWidth;
        ringMetaEl.classList.add("is-tick");
      }
      ringState.metaTicked = true;
    }
  }

  function ringRender() {
    if (!ringStageEl || !ringState.built || !ringState.count) return;
    var count = ringState.count;
    var items = ringState.items;
    var step = ringState.step;
    var angle = ringState.angle;
    var radius = ringState.radius.toFixed(1);
    for (var i = 0; i < count; i++) {
      var theta = ringModAngle(angle + i * step);
      var abs = Math.abs(theta);
      var item = items[i];
      if (!item) continue;
      var hidden = abs > 78;
      if (hidden !== item._ringHidden) {
        item._ringHidden = hidden;
        item.style.visibility = hidden ? "hidden" : "visible";
        item.setAttribute("aria-hidden", hidden ? "true" : "false");
      }
      var rightSide = theta > 0;
      if (rightSide !== item._ringRight) {
        item._ringRight = rightSide;
        item.classList.toggle("is-right", rightSide);
      }
      item.style.transform = "rotateY(" + theta.toFixed(2) + "deg) translateZ(" + radius + "px)";
      if (!hidden) {
        /* 远离正面的封面：先压暗再淡出；倒影只留给正面附近几张，避免地面糊成一片 */
        var op = abs > 64 ? (78 - abs) / 14 : 1;
        if (op > 1) op = 1;
        item.style.opacity = op.toFixed(3);
        var dim = Math.min(1, abs / 68);
        dim = Math.min(0.9, Math.pow(dim, 1.15) * 0.94);
        item.style.setProperty("--ring-dim", dim.toFixed(3));
        var mir = abs >= 30 ? 0 : Math.pow(1 - abs / 30, 1.6) * 0.26;
        item.style.setProperty("--ring-mirror", mir.toFixed(3));
      }
    }
    ringStageEl.style.setProperty("--ring-spin", (-angle).toFixed(2) + "deg");
    ringSetFront(ringFrontIndex(angle));
  }

  function ringKick() {
    if (!ringState.raf) {
      ringState.lastFrame = 0;
      ringState.raf = requestAnimationFrame(ringTick);
    }
  }

  function ringCancelMotion() {
    if (ringState.raf) cancelAnimationFrame(ringState.raf);
    ringState.raf = 0;
    ringState.lastFrame = 0;
    ringState.fly = null;
    ringState.vel = 0;
  }

  function ringTick(now) {
    ringState.raf = 0;
    if (ringState.mode === "idle" || ringState.mode === "drag") {
      ringState.lastFrame = 0;
      return;
    }
    if (currentPage !== "wall" || wallDisplay !== "ring") {
      ringState.mode = "idle";
      ringState.lastFrame = 0;
      return;
    }
    var dt = ringState.lastFrame ? Math.min(0.04, (now - ringState.lastFrame) / 1000) : 0.016;
    ringState.lastFrame = now;

    if (ringState.mode === "coast") {
      var decay = Math.exp(-dt * 3.2);
      var nextV = ringState.vel * decay;
      ringState.angle += (ringState.vel + nextV) * 0.5 * dt;
      ringState.vel = nextV;
      if (Math.abs(ringState.vel) < 34) {
        ringState.target = ringNearestAngle(ringState.angle);
        ringState.mode = "snap";
      }
    } else if (ringState.mode === "snap") {
      /* 欠阻尼弹簧：k=140、c=20（阻尼比约 0.85），吸附时带一点柔和收势 */
      var k = 140;
      var c = 20;
      var substeps = Math.max(1, Math.ceil(dt / 0.005));
      var hStep = dt / substeps;
      for (var s = 0; s < substeps; s++) {
        var accel = -k * (ringState.angle - ringState.target) - c * ringState.vel;
        ringState.vel += accel * hStep;
        ringState.angle += ringState.vel * hStep;
      }
      if (Math.abs(ringState.angle - ringState.target) < 0.025 && Math.abs(ringState.vel) < 0.8) {
        ringState.angle = ringModAngle(ringState.target);
        ringState.target = ringState.angle;
        ringState.vel = 0;
        ringState.mode = "idle";
      }
    } else if (ringState.mode === "fly" && ringState.fly) {
      var fly = ringState.fly;
      if (!fly.started) fly.started = now;
      var t = Math.min(1, (now - fly.started) / fly.duration);
      var eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      ringState.angle = fly.from + (fly.to - fly.from) * eased;
      ringState.vel = 0;
      if (t >= 1) {
        var landed = fly.songIndex;
        ringState.fly = null;
        ringState.angle = ringModAngle(fly.to);
        ringState.target = ringState.angle;
        ringState.mode = "idle";
        ringState.landedIndex = landed;
      }
    }

    ringRender();
    if (ringState.mode !== "idle") {
      ringState.raf = requestAnimationFrame(ringTick);
    } else {
      ringState.lastFrame = 0;
      if (ringState.landedIndex !== undefined) {
        var landedIdx = ringState.landedIndex;
        ringState.landedIndex = undefined;
        ringMarkFound(landedIdx);
      }
    }
  }

  function ringPause() {
    ringCancelMotion();
    ringState.wheelAccum = 0;
    if (ringState.drag) {
      var dragId = ringState.drag.id;
      ringState.drag = null;
      if (ringStageEl) {
        ringStageEl.classList.remove("is-dragging");
        if (ringStageEl.hasPointerCapture && ringStageEl.hasPointerCapture(dragId)) {
          try { ringStageEl.releasePointerCapture(dragId); } catch (error) { /* 已释放 */ }
        }
      }
    }
    if (ringState.mode !== "idle") {
      ringState.angle = ringModAngle(ringNearestAngle(ringState.angle));
      ringState.target = ringState.angle;
      ringState.vel = 0;
      ringState.mode = "idle";
      if (ringState.built) ringRender();
    }
  }

  function ringSnapTo(target, carryVel) {
    ringState.target = target;
    ringState.mode = "snap";
    if (!carryVel) ringState.vel = 0;
    ringKick();
  }

  /* delta = +1 切到下一张（右侧那张转到正面），-1 上一张 */
  function ringStepBy(delta) {
    if (!ringState.built) ensureRingBuilt();
    if (!ringState.count) return;
    ringClearFound();
    var base;
    if (ringState.mode === "snap") {
      base = ringState.target;
    } else if (ringState.mode === "fly") {
      ringCancelMotion();
      base = ringNearestAngle(ringState.angle);
    } else {
      base = ringNearestAngle(ringState.angle);
    }
    ringState.target = base - delta * ringState.step;
    ringState.vel = 0;
    if (prefersReducedMotion()) {
      ringState.angle = ringModAngle(ringState.target);
      ringState.target = ringState.angle;
      ringState.mode = "idle";
      ringRender();
      return;
    }
    ringState.mode = "snap";
    ringKick();
  }

  function ringClearFound() {
    clearTimeout(ringState.foundTimer);
    ringState.foundTimer = 0;
    if (ringPanelEl) ringPanelEl.classList.remove("has-found");
    for (var i = 0; i < ringState.items.length; i++) ringState.items[i].classList.remove("is-found");
  }

  function ringMarkFound(songIndex) {
    ringClearFound();
    var item = ringState.items[songIndex];
    if (!item) return;
    void item.offsetWidth;
    item.classList.add("is-found");
    if (ringPanelEl) ringPanelEl.classList.add("has-found");
    ringState.foundTimer = setTimeout(function () {
      item.classList.remove("is-found");
      if (ringPanelEl) ringPanelEl.classList.remove("has-found");
    }, 3800);
  }

  function ringMarkCopied(item, song) {
    item.classList.add("is-copied");
    item.setAttribute("aria-label", "已复制 " + song.title + " — " + song.artist);
    clearTimeout(item._copiedTimer);
    item._copiedTimer = setTimeout(function () {
      item.classList.remove("is-copied");
      item.setAttribute("aria-label", "复制 " + song.title + " — " + song.artist);
    }, 1500);
  }

  /* 电视抽中后把唱片环转到那张封面，落到正面时打聚焦脉冲 */
  function ringFlyToSong(songIndex) {
    if (!ringStageEl) return;
    ensureRingBuilt();
    if (!ringState.count) return;
    if (ringStageEl.clientWidth > 0) ringLayout();
    if (songIndex < 0 || songIndex >= ringState.count) return;
    ringClearFound();
    var targetBase = -songIndex * ringState.step;
    var diff = ringModAngle(targetBase - ringState.angle);
    var from = ringState.angle;
    var to = from + diff;
    if (ringState.drag) {
      var dragId = ringState.drag.id;
      ringState.drag = null;
      ringStageEl.classList.remove("is-dragging");
      if (ringStageEl.hasPointerCapture && ringStageEl.hasPointerCapture(dragId)) {
        try { ringStageEl.releasePointerCapture(dragId); } catch (error) { /* 已释放 */ }
      }
    }
    ringCancelMotion();
    try { ringStageEl.focus({ preventScroll: true }); } catch (error) { /* 忽略 */ }
    if (prefersReducedMotion() || Math.abs(diff) < 0.01) {
      ringState.angle = ringModAngle(to);
      ringState.target = ringState.angle;
      ringState.mode = "idle";
      ringRender();
      ringMarkFound(songIndex);
      return;
    }
    var duration = Math.max(520, Math.min(1500, 420 + Math.abs(diff) * 4.2));
    ringState.fly = { from: from, to: to, started: 0, duration: duration, songIndex: songIndex };
    ringState.mode = "fly";
    ringKick();
  }

  function ringItemActivate(idx, item) {
    var song = data.songs[idx];
    if (!song) return;
    ringClearFound();
    if (idx === ringState.front) {
      copySong(song);
      ringMarkCopied(item, song);
      return;
    }
    var targetBase = -idx * ringState.step;
    var diff = ringModAngle(targetBase - ringState.angle);
    var target = ringState.angle + diff;
    if (ringState.raf) cancelAnimationFrame(ringState.raf);
    ringState.raf = 0;
    ringState.lastFrame = 0;
    ringState.fly = null;
    if (prefersReducedMotion() || Math.abs(diff) < 0.01) {
      ringState.angle = ringModAngle(target);
      ringState.target = ringState.angle;
      ringState.vel = 0;
      ringState.mode = "idle";
      ringRender();
      return;
    }
    ringState.target = target;
    ringState.vel = 0;
    ringState.mode = "snap";
    ringKick();
  }

  function ringCopyFront() {
    var song = data.songs[ringState.front];
    var item = ringState.items[ringState.front];
    if (!song || !item) return;
    copySong(song);
    ringMarkCopied(item, song);
  }

  function ringUpdateDrag(event) {
    var drag = ringState.drag;
    if (!drag || drag.id !== event.pointerId) return;
    var dx = event.clientX - drag.startX;
    var dy = event.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      ringState.suppressClick = true;
      if (ringStageEl) {
        ringStageEl.classList.add("is-dragging");
        if (ringStageEl.setPointerCapture) {
          try { ringStageEl.setPointerCapture(event.pointerId); } catch (error) { /* 忽略 */ }
        }
      }
    }
    if (event.cancelable) event.preventDefault();
    ringState.angle = drag.startAngle + dx * ringState.gain;
    var dt = event.timeStamp - drag.lastT;
    if (dt > 0) {
      var inst = (event.clientX - drag.lastX) * ringState.gain / (dt / 1000);
      drag.v = drag.v * 0.62 + inst * 0.38;
      drag.lastT = event.timeStamp;
    }
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    ringRender();
  }

  function onRingPointerDown(event) {
    if (wallDisplay !== "ring" || currentPage !== "wall") return;
    if (ringState.drag) return;
    if (event.button !== 0 || !event.isPrimary) return;
    if (event.target && event.target.closest && event.target.closest(".ring-arrow")) return;
    /* 拖动中不聚焦按钮本身也行；这里保持默认焦点行为，点击才触发 click */
    ringClearFound();
    ringState.suppressClick = false;
    ringCancelMotion();
    ringState.mode = "drag";
    ringState.drag = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startAngle: ringState.angle,
      lastX: event.clientX,
      lastY: event.clientY,
      lastT: event.timeStamp,
      moved: false,
      v: 0
    };
  }

  function onRingPointerMove(event) {
    if (!ringState.drag) return;
    ringUpdateDrag(event);
  }

  function onRingPointerUp(event) {
    var drag = ringState.drag;
    if (!drag || drag.id !== event.pointerId) return;
    ringState.drag = null;
    if (ringStageEl) {
      ringStageEl.classList.remove("is-dragging");
      if (ringStageEl.hasPointerCapture && ringStageEl.hasPointerCapture(event.pointerId)) {
        try { ringStageEl.releasePointerCapture(event.pointerId); } catch (error) { /* 已释放 */ }
      }
    }
    if (!drag.moved) {
      ringState.mode = "idle";
      var nearest = ringNearestAngle(ringState.angle);
      if (Math.abs(nearest - ringState.angle) > 0.05) {
        if (prefersReducedMotion()) {
          ringState.angle = ringModAngle(nearest);
          ringState.target = ringState.angle;
          ringState.mode = "idle";
          ringRender();
        } else {
          ringState.target = nearest;
          ringState.vel = 0;
          ringState.mode = "snap";
          ringKick();
        }
      }
      return;
    }
    setTimeout(function () { ringState.suppressClick = false; }, 0);
    var stale = event.timeStamp - drag.lastT > 90;
    var speed = stale ? 0 : drag.v;
    if (speed > 820) speed = 820;
    if (speed < -820) speed = -820;
    if (prefersReducedMotion() || Math.abs(speed) < 30) {
      var target = ringNearestAngle(ringState.angle);
      if (prefersReducedMotion()) {
        ringState.angle = ringModAngle(target);
        ringState.target = ringState.angle;
        ringState.vel = 0;
        ringState.mode = "idle";
        ringRender();
      } else {
        ringState.vel = 0;
        ringState.target = target;
        ringState.mode = "snap";
        ringKick();
      }
      return;
    }
    ringState.vel = speed;
    ringState.mode = "coast";
    ringKick();
  }

  function onRingPointerCancel(event) {
    var drag = ringState.drag;
    if (!drag || drag.id !== event.pointerId) return;
    ringState.drag = null;
    ringCancelMotion();
    if (ringStageEl) {
      ringStageEl.classList.remove("is-dragging");
      if (ringStageEl.hasPointerCapture && ringStageEl.hasPointerCapture(event.pointerId)) {
        try { ringStageEl.releasePointerCapture(event.pointerId); } catch (error) { /* 已释放 */ }
      }
    }
    ringState.angle = ringModAngle(ringNearestAngle(ringState.angle));
    ringState.target = ringState.angle;
    ringState.mode = "idle";
    ringState.suppressClick = false;
    ringRender();
  }

  function onRingWheel(event) {
    if (wallDisplay !== "ring" || currentPage !== "wall") return;
    if (event.ctrlKey) return;
    event.preventDefault();
    var raw = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!raw) return;
    /* 鼠标滚轮一格（deltaMode 行或 |delta| >= 90）固定切一张；
       触控板的小步连续滚动才累加，避免一格滚轮连跳好几张 */
    ringState.wheelLastT = event.timeStamp || 0;
    if (event.deltaMode !== 0 || Math.abs(raw) >= 90) {
      ringState.wheelAccum = 0;
      ringStepBy(raw > 0 ? 1 : -1);
      return;
    }
    ringState.wheelAccum += raw;
    if (Math.abs(ringState.wheelAccum) >= 48) {
      var dir = ringState.wheelAccum > 0 ? 1 : -1;
      ringState.wheelAccum = 0;
      ringStepBy(dir);
    }
  }

  function onRingKeyDown(event) {
    if (wallDisplay !== "ring" || currentPage !== "wall") return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      ringStepBy(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      ringStepBy(1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      ringClearFound();
      ringCopyFront();
    }
  }

  function onRingClickCapture(event) {
    if (ringState.suppressClick) {
      if (event.detail !== 0) {
        event.preventDefault();
        event.stopPropagation();
      }
      ringState.suppressClick = false;
      return;
    }
    if (wallDisplay !== "ring" || currentPage !== "wall") return;
    var item = event.target && event.target.closest ? event.target.closest(".ring-item") : null;
    if (!item || !ringOrbitEl || !ringOrbitEl.contains(item)) return;
    var idx = parseInt(item.dataset.songIndex, 10);
    if (isNaN(idx)) return;
    ringItemActivate(idx, item);
  }

  function ringBindEvents() {
    if (!ringStageEl) return;
    ringStageEl.addEventListener("pointerdown", onRingPointerDown);
    window.addEventListener("pointermove", onRingPointerMove, { passive: false });
    window.addEventListener("pointerup", onRingPointerUp);
    window.addEventListener("pointercancel", onRingPointerCancel);
    ringStageEl.addEventListener("wheel", onRingWheel, { passive: false });
    ringStageEl.addEventListener("keydown", onRingKeyDown);
    ringStageEl.addEventListener("click", onRingClickCapture, true);
    if (ringPrevBtn) {
      ringPrevBtn.addEventListener("click", function () {
        ringClearFound();
        ringStepBy(-1);
      });
    }
    if (ringNextBtn) {
      ringNextBtn.addEventListener("click", function () {
        ringClearFound();
        ringStepBy(1);
      });
    }
    window.addEventListener("blur", function () {
      if (ringState.drag) onRingPointerCancel({ pointerId: ringState.drag.id });
    });
  }

  /* ==========================================================================
     策展墙：把 36 张封面排成一本可以滚动的展册，九个展间各用一种陈列语言——
     序章 / 三联画 / 纸上展签 / 胶片长卷 / 叠印拼贴 / 黑胶抽出 / 阶梯 / 印样 / 终章。
     每首歌只出现一次，全部可点击复制；滚动时逐块揭开，装饰字带轻微视差。
     ========================================================================== */
  var curatedBuilt = false;
  var curatedObserver = null;
  var curatedParallaxEls = [];
  var curatedFoundEl = null;
  var curatedFoundTimer = 0;
  var curatedScrollRaf = 0;

  function curEsc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      if (ch === "&") return "&amp;";
      if (ch === "<") return "&lt;";
      if (ch === ">") return "&gt;";
      if (ch === '"') return "&quot;";
      return "&#39;";
    });
  }

  function curLang(song) {
    return LANG_LABELS[song.lang] || song.lang || "其他";
  }

  function curArtHTML(song, index) {
    var img = song.cover
      ? '<img class="cur-img" src="' + curEsc(song.cover) + '" alt="" loading="' + (index < 10 ? "eager" : "lazy") + '" decoding="async" draggable="false">'
      : "";
    return '<span class="cur-art">' + img +
      '<span class="cur-done" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7"/></svg></span>' +
      "</span>";
  }

  function curRoomHead(no, kicker, name, firstIdx, lastIdx) {
    return '<header class="cur-room__head cur-rv">' +
      '<span class="cur-room__no">' + pad2(no) + "</span>" +
      '<span class="cur-room__kicker">' + curEsc(kicker) + "</span>" +
      '<span class="cur-room__name">' + curEsc(name) + "</span>" +
      '<span class="cur-room__rule" aria-hidden="true"></span>' +
      '<span class="cur-room__range">' + pad2(firstIdx + 1) + " — " + pad2(lastIdx + 1) + "</span>" +
      "</header>";
  }

  function curPrintHTML(index, extraClass, mini, tape) {
    var song = data.songs[index];
    var num = pad2(index + 1);
    var cap = '<span class="cur-print__cap">' +
      '<span class="cur-print__title">' + curEsc(song.title) + "</span>" +
      '<span class="cur-print__sub">' + curEsc(songCredit(song)) + "</span>" +
      (mini ? "" : '<span class="cur-print__foot"><i>' + curEsc(curLang(song)) + "</i><i>NO. " + num + "</i></span>") +
      "</span>";
    return '<button type="button" class="cur-hit cur-print ' + extraClass + '" data-song-index="' + index +
      '" aria-label="复制 ' + curEsc(song.title) + " — " + curEsc(song.artist) + '">' +
      (tape ? '<span class="cur-tape" aria-hidden="true"></span>' : "") +
      curArtHTML(song, index) + cap + "</button>";
  }

  function curRoomOverture(idx, total) {
    var song = data.songs[idx];
    var num = pad2(idx + 1);
    return '<section class="cur-room cur-room--overture" aria-label="序章">' +
      '<div class="cur-hero">' +
        '<span class="cur-hero__ghost" aria-hidden="true" data-cur-speed="-0.14">CURATED</span>' +
        '<div class="cur-hero__copy">' +
          '<p class="cur-hero__kicker cur-rv"><i aria-hidden="true"></i>Exhibition · 策展墙</p>' +
          '<h2 class="cur-hero__title cur-rv" style="--d:1">封面，<br><em>不止</em> <span class="cur-hero__outline">一面</span>。</h2>' +
          '<p class="cur-hero__lede cur-rv" style="--d:2">同一份歌单，换一种看法。这里按杂志的节奏，把每一张封面装进不同的展间——三联画、纸上展签、胶片、拼贴、黑胶、阶梯、印样，慢慢往下逛。</p>' +
          '<div class="cur-hero__meta cur-rv" style="--d:3">' +
            "<span>" + total + " Covers</span><span>9 Rooms</span><span>Scroll <i aria-hidden=\"true\">↓</i></span>" +
          "</div>" +
        "</div>" +
        '<div class="cur-hero__art cur-rv" style="--d:2">' +
          '<span class="cur-hero__plate" aria-hidden="true"></span>' +
          '<span class="cur-hero__stamp" aria-hidden="true">CURATED<br>WALL</span>' +
          '<button type="button" class="cur-hit cur-print cur-print--hero" data-song-index="' + idx +
            '" aria-label="复制 ' + curEsc(song.title) + " — " + curEsc(song.artist) + '">' +
            '<span class="cur-hero__no" aria-hidden="true">' + num + "</span>" +
            curArtHTML(song, idx) +
            '<span class="cur-print__cap">' +
              '<span class="cur-print__title">' + curEsc(song.title) + "</span>" +
              '<span class="cur-print__sub">' + curEsc(songCredit(song)) + "</span>" +
              '<span class="cur-print__foot"><i>' + curEsc(curLang(song)) + "</i><i>NO. " + num + " / " + pad2(total) + "</i></span>" +
            "</span>" +
          "</button>" +
          '<p class="cur-hero__tip" aria-hidden="true"><i></i>点击封面复制歌名</p>' +
        "</div>" +
      "</div>" +
    "</section>";
  }

  function curRoomTriptych(list) {
    var head = curRoomHead(2, "TRIPTYCH", "三联画", list[0], list[list.length - 1]);
    var cells = "";
    for (var i = 0; i < list.length; i++) {
      var idx = list[i];
      var song = data.songs[idx];
      var num = pad2(idx + 1);
      cells += '<div class="cur-trip-cell cur-rv" style="--d:' + (i + 1) + '">' +
        '<button type="button" class="cur-hit cur-trip' + (i === 1 ? " cur-trip--mid" : "") +
          '" data-song-index="' + idx + '" aria-label="复制 ' + curEsc(song.title) + " — " + curEsc(song.artist) + '">' +
          curArtHTML(song, idx) +
          '<span class="cur-trip__veil" aria-hidden="true"></span>' +
          '<span class="cur-trip__no" aria-hidden="true">' + num + "</span>" +
          '<span class="cur-trip__lang" aria-hidden="true">' + curEsc(curLang(song)) + "</span>" +
          '<span class="cur-trip__copy">' +
            "<strong>" + curEsc(song.title) + "</strong>" +
            "<small>" + curEsc(songCredit(song)) + "</small>" +
            '<i aria-hidden="true">No.' + num + " · 点击复制</i>" +
          "</span>" +
        "</button>" +
      "</div>";
    }
    return '<section class="cur-room cur-room--trip" aria-label="三联画">' + head +
      '<div class="cur-triptych cur-scroll">' + cells + "</div></section>";
  }

  function curRoomPaper(list) {
    var head = curRoomHead(3, "CATALOGUE NOTE", "纸上展签", list[0], list[list.length - 1]);
    var prints = '<div class="cur-paper__print cur-paper__print--main cur-rv" style="--d:1">' +
      curPrintHTML(list[0], "cur-print--paper", false, false) + "</div>";
    if (list[1] != null) {
      prints += '<div class="cur-paper__print cur-paper__print--side cur-rv" style="--d:2">' +
        curPrintHTML(list[1], "cur-print--mini", true, true) + "</div>";
    }
    var range = pad2(list[0] + 1) + (list[1] != null ? " — " + pad2(list[1] + 1) : "");
    return '<section class="cur-room cur-room--paper" aria-label="纸上展签">' + head +
      '<div class="cur-paper cur-rv">' +
        '<div class="cur-paper__copy">' +
          '<p class="cur-paper__kicker">Kohari Aya · Song List</p>' +
          '<h3 class="cur-paper__title">有些歌，<br>值得占<br><em>一整页。</em></h3>' +
          '<p class="cur-paper__lede">有些歌适合待在列表里，有些歌适合被放大。把封面印在纸上，留一点白，像一本旧杂志的跨页——翻到这里，就慢一点。</p>' +
          '<p class="cur-paper__note"><span>纸上展签</span><span>' + range + "</span></p>" +
        "</div>" +
        '<div class="cur-paper__prints">' + prints + "</div>" +
      "</div>" +
    "</section>";
  }

  function curRoomFilm(list, total) {
    var head = curRoomHead(4, "FILM STRIP", "胶片长卷", list[0], list[list.length - 1]);
    var frames = "";
    for (var i = 0; i < list.length; i++) {
      var idx = list[i];
      var song = data.songs[idx];
      var num = pad2(idx + 1);
      frames += '<button type="button" class="cur-hit cur-frame" data-song-index="' + idx +
        '" aria-label="复制 ' + curEsc(song.title) + " — " + curEsc(song.artist) + '">' +
        curArtHTML(song, idx) +
        '<span class="cur-frame__veil" aria-hidden="true"></span>' +
        '<span class="cur-frame__mark" aria-hidden="true">' + num + "A</span>" +
        '<span class="cur-frame__cap"><b>' + curEsc(song.title) + "</b><small>" + curEsc(song.artist) + "</small></span>" +
      "</button>";
    }
    return '<section class="cur-room cur-room--film" aria-label="胶片长卷">' + head +
      '<div class="cur-film cur-rv">' +
        '<div class="cur-film__perfs cur-film__perfs--top" aria-hidden="true"></div>' +
        '<div class="cur-film__row cur-scroll">' + frames + "</div>" +
        '<div class="cur-film__perfs cur-film__perfs--bottom" aria-hidden="true"></div>' +
        '<span class="cur-film__label cur-film__label--l" aria-hidden="true">VSL ' + pad2(total) + " · SAFETY FILM</span>" +
        '<span class="cur-film__label cur-film__label--r" aria-hidden="true">ROLL 02 · ' + pad2(list.length) + " FRAMES</span>" +
      "</div>" +
    "</section>";
  }

  function curRoomCollage(list) {
    var head = curRoomHead(5, "OVERLAP", "叠印拼贴", list[0], list[list.length - 1]);
    var items = "";
    for (var i = 0; i < list.length && i < 4; i++) {
      items += '<div class="cur-collage__item cur-collage__item--' + (i + 1) + ' cur-rv" style="--d:' + i + '">' +
        curPrintHTML(list[i], "cur-print--snap", true, true) +
      "</div>";
    }
    return '<section class="cur-room cur-room--collage" aria-label="叠印拼贴">' + head +
      '<div class="cur-collage">' +
        '<span class="cur-collage__word" aria-hidden="true" data-cur-speed="0.1">Scrapbook</span>' +
        items +
      "</div>" +
    "</section>";
  }

  function curRoomVinyl(list) {
    var head = curRoomHead(6, "VINYL SLEEVE", "黑胶抽出", list[0], list[list.length - 1]);
    var cells = "";
    for (var i = 0; i < list.length; i++) {
      var idx = list[i];
      var song = data.songs[idx];
      var num = pad2(idx + 1);
      cells += '<div class="cur-vinyl__cell cur-rv" style="--d:' + i + '">' +
        '<span class="cur-vinyl__ghost" aria-hidden="true">' + num + "</span>" +
        '<div class="cur-vinyl__deck">' +
          '<span class="cur-vinyl__disc" aria-hidden="true"></span>' +
          '<button type="button" class="cur-hit cur-sleeve" data-song-index="' + idx +
            '" aria-label="复制 ' + curEsc(song.title) + " — " + curEsc(song.artist) + '">' +
            curArtHTML(song, idx) +
          "</button>" +
        "</div>" +
        '<div class="cur-vinyl__cap">' +
          '<span class="cur-vinyl__idx"><i>' + num + "</i>" + curEsc(curLang(song)) + "</span>" +
          "<strong>" + curEsc(song.title) + "</strong>" +
          "<small>" + curEsc(songCredit(song)) + "</small>" +
          '<span class="cur-vinyl__cue" aria-hidden="true">抽出黑胶 · 点击复制</span>' +
        "</div>" +
      "</div>";
    }
    return '<section class="cur-room cur-room--vinyl" aria-label="黑胶抽出">' + head +
      '<div class="cur-vinyl">' + cells + "</div></section>";
  }

  function curRoomStairs(list) {
    var head = curRoomHead(7, "STAIRCASE", "阶梯", list[0], list[list.length - 1]);
    var steps = "";
    for (var i = 0; i < list.length; i++) {
      var idx = list[i];
      var song = data.songs[idx];
      var num = pad2(idx + 1);
      steps += '<div class="cur-step cur-rv" style="--i:' + i + "; --d:" + (i + 1) + '">' +
        '<span class="cur-step__no" aria-hidden="true">' + num + "</span>" +
        '<span class="cur-step__line" aria-hidden="true"></span>' +
        '<button type="button" class="cur-hit cur-step__card" data-song-index="' + idx +
          '" aria-label="复制 ' + curEsc(song.title) + " — " + curEsc(song.artist) + '">' +
          curArtHTML(song, idx) +
        "</button>" +
        '<div class="cur-step__cap"><strong>' + curEsc(song.title) + "</strong><small>" +
          curEsc(songCredit(song)) + "</small></div>" +
      "</div>";
    }
    return '<section class="cur-room cur-room--stairs" aria-label="阶梯">' + head +
      '<div class="cur-stairs cur-scroll">' +
        '<span class="cur-stairs__ghost" aria-hidden="true" data-cur-speed="0.08">Side B</span>' +
        steps +
      "</div>" +
    "</section>";
  }

  function curRoomContact(list, total) {
    var head = curRoomHead(8, "CONTACT SHEET", "印样", list[0], list[list.length - 1]);
    var cells = "";
    for (var i = 0; i < list.length; i++) {
      var idx = list[i];
      var song = data.songs[idx];
      var num = pad2(idx + 1);
      var picked = i === 4 || (list.length < 5 && i === list.length - 1);
      cells += '<div class="cur-sheet__cell cur-rv" style="--d:' + (i % 3 + 1) + '">' +
        '<button type="button" class="cur-hit cur-proof' + (picked ? " cur-proof--picked" : "") +
          '" data-song-index="' + idx + '" aria-label="复制 ' + curEsc(song.title) + " — " + curEsc(song.artist) + '">' +
          curArtHTML(song, idx) +
          '<span class="cur-proof__cap"><b>' + num + "</b><span>" + curEsc(song.title) +
            "</span><small>" + curEsc(songCredit(song)) + "</small></span>" +
        "</button>" +
      "</div>";
    }
    return '<section class="cur-room cur-room--sheet" aria-label="印样">' + head +
      '<div class="cur-sheet cur-rv">' +
        '<div class="cur-sheet__head" aria-hidden="true"><span>KOHARI AYA · CONTACT SHEET</span><span>ROLL 03 / ' +
          pad2(list.length) + " FRAMES</span><span>VSL " + pad2(total) + "</span></div>" +
        '<div class="cur-sheet__grid">' + cells + "</div>" +
        '<div class="cur-sheet__foot" aria-hidden="true"><span>▸ 点击任意印样复制歌名</span><span>CURATED WALL · 2026</span></div>' +
      "</div>" +
    "</section>";
  }

  function curRoomOutro(list, total) {
    var prints = "";
    for (var i = 0; i < list.length && i < 2; i++) {
      prints += '<div class="cur-encore__print cur-encore__print--' + (i + 1) + ' cur-rv" style="--d:' + i + '">' +
        curPrintHTML(list[i], i === 0 ? "cur-print--encore" : "cur-print--encore cur-print--mini", i === 1, false) +
      "</div>";
    }
    return '<section class="cur-room cur-room--outro" aria-label="终章">' +
      '<div class="cur-encore">' +
        '<span class="cur-encore__ghost" aria-hidden="true" data-cur-speed="-0.1">ENCORE</span>' +
        prints +
        '<div class="cur-encore__copy cur-rv" style="--d:2">' +
          '<p class="cur-encore__kicker">FIN · 终章</p>' +
          '<h2 class="cur-encore__title">还没听够？</h2>' +
          '<p class="cur-encore__lede">按 <kbd>Ctrl</kbd> + <kbd>K</kbd> 摇一首，或者回到歌单慢慢挑。</p>' +
          '<div class="cur-encore__actions">' +
            '<button type="button" class="cur-encore__btn" id="curatedOpenPalette"><span>打开抽歌台</span><kbd>Ctrl K</kbd></button>' +
            '<a class="cur-encore__link" href="?page=songs" data-page-link="songs">回到点歌单 <span aria-hidden="true">→</span></a>' +
          "</div>" +
        "</div>" +
        '<p class="cur-encore__foot" aria-hidden="true">KOHARI AYA · FAN-MADE PLAYLIST · ' + pad2(total) + " CUTS · CURATED WALL</p>" +
      "</div>" +
    "</section>";
  }

  function buildCuratedHTML() {
    var total = data.songs.length;
    if (!total) return "";
    var cursor = 0;
    function take(n) {
      var list = [];
      for (var i = 0; i < n; i++) {
        if (cursor < total) list.push(cursor++);
      }
      return list;
    }
    var parts = [];
    var hero = take(1);
    if (hero.length) parts.push(curRoomOverture(hero[0], total));
    var trip = take(3);
    if (trip.length) parts.push(curRoomTriptych(trip));
    var paper = take(2);
    if (paper.length) parts.push(curRoomPaper(paper));
    var film = take(6);
    if (film.length) parts.push(curRoomFilm(film, total));
    var collage = take(4);
    if (collage.length) parts.push(curRoomCollage(collage));
    var vinyl = take(4);
    if (vinyl.length) parts.push(curRoomVinyl(vinyl));
    var stairs = take(5);
    if (stairs.length) parts.push(curRoomStairs(stairs));
    var middle = [];
    while (cursor < total - 2) middle.push(cursor++);
    if (middle.length) parts.push(curRoomContact(middle, total));
    var outro = [];
    while (cursor < total) outro.push(cursor++);
    if (outro.length) parts.push(curRoomOutro(outro, total));
    return parts.join("");
  }

  function ensureCuratedBuilt() {
    if (curatedBuilt || !curatedEl) return;
    curatedBuilt = true;
    curatedEl.innerHTML = buildCuratedHTML();
    curatedParallaxEls = Array.prototype.slice.call(curatedEl.querySelectorAll("[data-cur-speed]"));
    if (typeof IntersectionObserver === "function") {
      curatedObserver = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (!entries[i].isIntersecting) continue;
          entries[i].target.classList.add("is-in");
          curatedObserver.unobserve(entries[i].target);
        }
      }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });
      var rv = curatedEl.querySelectorAll(".cur-rv");
      for (var j = 0; j < rv.length; j++) curatedObserver.observe(rv[j]);
    } else {
      var all = curatedEl.querySelectorAll(".cur-rv");
      for (var k = 0; k < all.length; k++) all[k].classList.add("is-in");
    }
    curatedEl.addEventListener("click", onCuratedClick);
    curatedEl.addEventListener("error", onCuratedImgError, true);
  }

  function onCuratedClick(event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var paletteBtn = target.closest("#curatedOpenPalette");
    if (paletteBtn && curatedEl.contains(paletteBtn)) {
      openPalette();
      return;
    }
    var hit = target.closest(".cur-hit");
    if (!hit || !curatedEl.contains(hit)) return;
    var idx = parseInt(hit.dataset.songIndex, 10);
    var song = data.songs[idx];
    if (!song) return;
    copySong(song);
    markCuratedCopied(hit, song);
  }

  function onCuratedImgError(event) {
    var img = event.target;
    if (!img || !img.classList || !img.classList.contains("cur-img")) return;
    var art = img.closest ? img.closest(".cur-art") : null;
    if (art) art.classList.add("is-fallback");
    img.hidden = true;
  }

  function markCuratedCopied(hit, song) {
    hit.classList.add("is-copied");
    hit.setAttribute("aria-label", "已复制 " + song.title + " — " + song.artist);
    clearTimeout(hit._copiedTimer);
    hit._copiedTimer = setTimeout(function () {
      hit.classList.remove("is-copied");
      hit.setAttribute("aria-label", "复制 " + song.title + " — " + song.artist);
    }, 1500);
  }

  function curatedParallax() {
    if (!curatedParallaxEls.length) return;
    var reduce = prefersReducedMotion();
    var vh = window.innerHeight || 1;
    for (var i = 0; i < curatedParallaxEls.length; i++) {
      var el = curatedParallaxEls[i];
      var speed = parseFloat(el.getAttribute("data-cur-speed")) || 0;
      if (!speed) continue;
      if (reduce) {
        el.style.translate = "";
        continue;
      }
      var r = el.getBoundingClientRect();
      if (r.bottom < -260 || r.top > vh + 260) continue;
      var p = (r.top + r.height / 2 - vh / 2) / vh;
      if (p < -1.5) p = -1.5;
      else if (p > 1.5) p = 1.5;
      el.style.translate = "0 " + (p * speed * vh).toFixed(1) + "px";
    }
  }

  function onCuratedScroll() {
    if (currentPage !== "wall" || wallDisplay !== "curated") return;
    if (curatedScrollRaf) return;
    curatedScrollRaf = requestAnimationFrame(function () {
      curatedScrollRaf = 0;
      curatedParallax();
    });
  }

  function curatedOnShow() {
    ensureCuratedBuilt();
    if (!curatedEl) return;
    requestAnimationFrame(function () {
      if (currentPage !== "wall" || wallDisplay !== "curated") return;
      var vh = window.innerHeight;
      var nodes = curatedEl.querySelectorAll(".cur-rv:not(.is-in)");
      for (var i = 0; i < nodes.length; i++) {
        var r = nodes[i].getBoundingClientRect();
        if (r.top < vh * 0.92 && r.bottom > 0) {
          nodes[i].classList.add("is-in");
          if (curatedObserver) curatedObserver.unobserve(nodes[i]);
        }
      }
      curatedParallax();
    });
  }

  function clearCuratedFound() {
    clearTimeout(curatedFoundTimer);
    curatedFoundTimer = 0;
    if (curatedEl) curatedEl.classList.remove("has-found");
    if (curatedFoundEl) curatedFoundEl.classList.remove("is-found");
    curatedFoundEl = null;
  }

  function markCuratedFound(hit) {
    clearCuratedFound();
    curatedFoundEl = hit;
    void hit.offsetWidth;
    hit.classList.add("is-found");
    if (curatedEl) curatedEl.classList.add("has-found");
    curatedFoundTimer = setTimeout(function () {
      if (curatedFoundEl !== hit) return;
      hit.classList.remove("is-found");
      if (curatedEl) curatedEl.classList.remove("has-found");
      curatedFoundEl = null;
    }, 3800);
  }

  /* 电视抽中确认后：把对应封面滚到屏幕正中并打聚焦脉冲；
     横向展卷（胶片 / 三联画 / 阶梯手机端）先把横向滚动对齐，再纵向平滑落到中心 */
  function flyToCuratedCover(songIndex, tries) {
    ensureCuratedBuilt();
    if (!curatedEl || !curatedPanelEl || curatedPanelEl.hidden) return;
    var hit = curatedEl.querySelector('.cur-hit[data-song-index="' + songIndex + '"]');
    if (!hit) {
      if ((tries || 0) < 24) {
        requestAnimationFrame(function () { flyToCuratedCover(songIndex, (tries || 0) + 1); });
      }
      return;
    }
    stopWallFlight();
    clearCuratedFound();
    /* 目标外层可能还在待揭开的位移里（translate 26px），先让它直接落位，
       否则量到的坐标会偏 26px，落定后就对不齐屏幕正中 */
    var rv = hit.closest ? hit.closest(".cur-rv") : null;
    if (rv) rv.classList.add("is-in", "is-jump-target");
    var scroller = hit.closest ? hit.closest(".cur-scroll") : null;
    if (scroller) {
      var sr = scroller.getBoundingClientRect();
      var hr = hit.getBoundingClientRect();
      var wantLeft = scroller.scrollLeft + (hr.left + hr.width / 2) - (sr.left + sr.width / 2);
      var maxLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
      wantLeft = Math.max(0, Math.min(maxLeft, wantLeft));
      scroller.scrollLeft = wantLeft;
    }
    var rect = hit.getBoundingClientRect();
    if (!(rect.height > 0)) {
      if ((tries || 0) < 24) {
        requestAnimationFrame(function () { flyToCuratedCover(songIndex, (tries || 0) + 1); });
      }
      return;
    }
    var vh = window.innerHeight;
    var targetY = window.scrollY + rect.top + rect.height / 2 - vh / 2;
    var maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
    targetY = Math.max(0, Math.min(maxScroll, targetY));
    if (prefersReducedMotion() || Math.abs(targetY - window.scrollY) < 2) {
      scrollWindowInstant(targetY);
      markCuratedFound(hit);
      return;
    }
    var startY = window.scrollY;
    var started = 0;
    var duration = 880;
    setInstantWindowScroll(true);
    wallFlight.active = true;
    function step(now) {
      if (!wallFlight.active) { setInstantWindowScroll(false); return; }
      if (!started) started = now;
      var t = Math.min(1, (now - started) / duration);
      var eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      window.scrollTo(0, startY + (targetY - startY) * eased);
      if (t < 1) {
        wallFlight.raf = requestAnimationFrame(step);
      } else {
        window.scrollTo(0, targetY);
        setInstantWindowScroll(false);
        wallFlight.active = false;
        wallFlight.raf = 0;
        markCuratedFound(hit);
      }
    }
    wallFlight.raf = requestAnimationFrame(step);
  }

  window.addEventListener("scroll", onCuratedScroll, { passive: true });

  /* ---------- 搜索索引 ----------
     每首歌预生成两套可搜串：原文（标题/歌手/备注/版本/语言）和它的拼音首字母。
     两个都只在数据加载时算一次，输入时只做 indexOf。 */
  var INDEX = data.songs.map(function (song) {
    var raw = [
      song.title,
      song.artist,
      song.note,
      song.version,
      LANG_LABELS[song.lang] || song.lang
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return {
      song: song,
      raw: raw,
      initials: toInitials(raw),
      pinyinRuns: toPinyinRuns(raw),
      titleRuns: toPinyinRuns(String(song.title || "").toLowerCase()),
      el: null
    };
  });

  /* 点歌单曲目表的行节点：亮色列表用，与暗色海报墙的磁贴互不干扰 */
  function makeSongRow(item, index) {
    var song = item.song;
    var row = document.createElement("button");
    row.type = "button";
    row.className = "track";
    row.dataset.songIndex = String(index);
    row.setAttribute("aria-label", "复制 " + song.title + " — " + song.artist);

    var idx = document.createElement("span");
    idx.className = "track__index";
    idx.textContent = String(index + 1).padStart(2, "0");
    idx.setAttribute("aria-hidden", "true");

    var coverWrap = document.createElement("span");
    coverWrap.className = "track__cover-wrap";
    coverWrap.setAttribute("aria-hidden", "true");
    if (song.cover) {
      var cover = document.createElement("img");
      cover.className = "track__cover";
      cover.alt = "";
      cover.loading = index < 12 ? "eager" : "lazy";
      cover.decoding = "async";
      cover.draggable = false;
      cover.src = song.cover;
      cover.addEventListener("error", function () {
        cover.hidden = true;
        coverWrap.classList.add("is-fallback");
      });
      coverWrap.appendChild(cover);
    } else {
      coverWrap.classList.add("is-fallback");
    }

    var main = document.createElement("span");
    main.className = "track__main";
    var title = document.createElement("strong");
    title.className = "track__title";
    title.textContent = song.title;
    var artist = document.createElement("small");
    artist.className = "track__artist";
    var subtitle = song.artist || "";
    if (song.note) subtitle += (subtitle ? " · " : "") + song.note;
    if (song.version) subtitle = (subtitle ? song.version + " · " : song.version) + subtitle;
    artist.textContent = subtitle;
    main.appendChild(title);
    main.appendChild(artist);

    var tag = document.createElement("span");
    tag.className = "track__tag";
    tag.setAttribute("aria-hidden", "true");
    tag.textContent = LANG_LABELS[song.lang] || song.lang || "其他";

    var copy = document.createElement("span");
    copy.className = "track__copy";
    copy.setAttribute("aria-hidden", "true");
    copy.innerHTML =
      '<svg class="track__copy-icon" viewBox="0 0 24 24">' +
      '<rect x="9" y="9" width="11" height="11" rx="2"/>' +
      '<path d="M15 5H6a2 2 0 0 0-2 2v9"/>' +
      "</svg>" +
      '<svg class="track__done-icon" viewBox="0 0 24 24">' +
      '<path d="m5 12.5 4.5 4.5L19 7"/>' +
      "</svg>";

    row.appendChild(idx);
    row.appendChild(coverWrap);
    row.appendChild(main);
    row.appendChild(tag);
    row.appendChild(copy);

    row.addEventListener("click", function () {
      copySong(song);
      row.classList.add("is-copied");
      clearTimeout(row._copiedTimer);
      row._copiedTimer = setTimeout(function () {
        row.classList.remove("is-copied");
      }, 1500);
    });
    return row;
  }

  /* 节点一次建好，之后只重排；点歌单用 row，海报墙用 el */
  INDEX.forEach(function (item, i) {
    item.el = makeTile(item.song, i, i);
    item.row = makeSongRow(item, i);
  });

  /* 视口变化：单位格 / 无限池跟着重算；窄屏与筛选在有限拼贴和无限墙之间切换 */
  if (typeof ResizeObserver === "function") {
    var wallResizeObserver = new ResizeObserver(queueSyncWallLayout);
    wallResizeObserver.observe(wallEl || list);
  }
  window.addEventListener("resize", queueSyncWallLayout, { passive: true });

  function hits(item, tokens) {
    for (var i = 0; i < tokens.length; i++) {
      var token = tokens[i];
      if (item.raw.indexOf(token) !== -1) continue;
      /* 拼音只对纯字母数字的 token 生效，中文 token 去比字母串没有意义 */
      if (/^[a-z0-9]+$/.test(token) && pinyinTokenInRuns(item.pinyinRuns, token)) continue;
      return false;
    }
    return true;
  }

  /* ---------- 命运滚轮 ----------
     老虎机式随机选歌：窗口里常驻 7 个槽位，rAF 只改 track 的小数位移；
     整格时才换文案，所以一帧的 DOM 操作数是常数，跟歌单长度无关。

     运动模型参考业界转轮（pixi-reels 的 NORMAL 档：满速 30 槽/秒、加速 ~300ms、
     末段渐进减速，高速段用运动模糊拖影）：
       · 巡航速度固定 28 行/秒，不再随随机圈数变快变慢；
       · 加速 300ms、减速 1400ms；速度对时间走 smoothstep（S 形），
         位移是速度的积分，加减速接缝处速度连续，起点终点速度均为 0；
       · 只有正向、不回拉、不过冲；整段由距离决定，最短 5.1 秒。 */
  var REEL_SLOTS = 7;               /* 必须是奇数，中间那格才是结果 */
  var REEL_CENTER = (REEL_SLOTS - 1) / 2;
  var REEL_SPEED = 28;              /* 行/秒（业界 NORMAL 为 30 槽/秒，上限 30） */
  var REEL_ACCEL_MS = 300;
  var REEL_DECEL_MS = 1400;
  var REEL_MIN_MS = 5100;
  var REEL_ACCEL_S = REEL_ACCEL_MS / 1000;
  var REEL_DECEL_S = REEL_DECEL_MS / 1000;
  /* 总时长 = 距离/速度 + (加速时长+减速时长)/2；反解出满足最短时长所需的最小距离 */
  var REEL_MIN_DIST = Math.ceil(REEL_SPEED * (REEL_MIN_MS / 1000 - (REEL_ACCEL_S + REEL_DECEL_S) / 2));
  var reelEl = document.getElementById("reel");
  var reelTrack = document.getElementById("reelTrack");
  var reelWindow = document.getElementById("reelWindow");
  var reelBtn = document.getElementById("reelBtn");
  var reelCopy = document.getElementById("reelCopy");
  var reelLive = document.getElementById("reelLive");
  var reelSlots = [];
  var reelState = {
    pool: INDEX.slice(), /* 电视抽歌始终从完整歌单里抽，不受点歌单筛选影响 */
    pos: 0,          /* 浮点位置：中心槽对应的 pool 下标 */
    whole: -1,
    target: 0,
    song: null,
    spinning: false,
    raf: 0
  };

  function reelMod(n, len) { return ((n % len) + len) % len; }

  var reelRandBuf = new Uint32Array(1);
  /* 无偏均匀随机整数 [0, n)：优先 crypto.getRandomValues + 拒绝采样，避免取模偏差；
     不支持时退回 Math.random。 */
  function reelRandomInt(n) {
    if (n <= 1) return 0;
    if (window.crypto && window.crypto.getRandomValues) {
      var limit = Math.floor(0x100000000 / n) * n;
      var x;
      do {
        window.crypto.getRandomValues(reelRandBuf);
        x = reelRandBuf[0];
      } while (x >= limit);
      return x % n;
    }
    return Math.floor(Math.random() * n);
  }

  function buildReelSlots() {
    if (!reelTrack) return;
    var frag = document.createDocumentFragment();
    for (var i = 0; i < REEL_SLOTS; i++) {
      var slot = document.createElement("div");
      slot.className = "reel__slot" + (i === REEL_CENTER ? " is-center" : "");
      var title = document.createElement("b");
      var artist = document.createElement("span");
      slot.appendChild(title);
      slot.appendChild(artist);
      frag.appendChild(slot);
      reelSlots.push({ el: slot, title: title, artist: artist });
    }
    reelTrack.appendChild(frag);
  }

  function reelPaintText(whole) {
    var pool = reelState.pool;
    for (var j = 0; j < REEL_SLOTS; j++) {
      var song = pool.length ? pool[reelMod(whole + j - REEL_CENTER, pool.length)].song : null;
      var slot = reelSlots[j];
      var title = song ? song.title : "—";
      var artist = song ? (song.artist || "") : "";
      if (slot.title.textContent !== title) slot.title.textContent = title;
      if (slot.artist.textContent !== artist) slot.artist.textContent = artist;
      slot.artist.hidden = !artist;
    }
  }

  /* 基准偏移让第 0 格的中心槽正好落在窗口中央；frac 决定这一帧往上挪多少 */
  function reelOffset(frac) {
    var itemH = reelSlots.length ? reelSlots[0].el.offsetHeight : 52;
    var winH = reelWindow ? reelWindow.clientHeight : itemH * 1.8;
    return -(REEL_CENTER + 0.5) * itemH + winH / 2 - frac * itemH;
  }

  function reelDraw() {
    var whole = Math.floor(reelState.pos);
    if (whole !== reelState.whole) {
      reelState.whole = whole;
      reelPaintText(whole);
    }
    if (reelTrack) {
      var frac = reelState.pos - whole;
      reelTrack.style.transform = "translate3d(0," + reelOffset(frac).toFixed(2) + "px,0)";
    }
  }

  /* 速度对时间的 S 曲线：u=0 和 u=1 处斜率都是 0（加减速的接缝不突兀） */
  function reelSmooth(u) {
    u = Math.min(1, Math.max(0, u));
    return u * u * (3 - 2 * u);
  }

  /* 给定经过秒数 elapsed 与总距离 dist（行），返回已滚过的行数（可为小数）。 */
  function reelTravel(elapsed, dist) {
    var v = REEL_SPEED, ta = REEL_ACCEL_S, td = REEL_DECEL_S;
    var accelDist = v * ta * 0.5;
    var decelDist = v * td * 0.5;
    var cruiseDist = Math.max(0, dist - accelDist - decelDist);
    var cruiseTime = cruiseDist / v;
    if (elapsed <= 0) return 0;
    if (elapsed >= ta + cruiseTime + td) return dist;
    if (elapsed < ta) {
      var u = elapsed / ta;
      /* 速度 = v * smoothstep(u)；积分 = u^3 - u^4/2 */
      return v * ta * (u * u * u - 0.5 * u * u * u * u);
    }
    if (elapsed < ta + cruiseTime) return accelDist + v * (elapsed - ta);
    var q = (elapsed - ta - cruiseTime) / td;
    /* 速度 = v * (1 - smoothstep(q))；积分 = q - q^3 + q^4/2 */
    return accelDist + cruiseDist + v * td * (q - q * q * q + 0.5 * q * q * q * q);
  }

  function resetReel() {
    if (reelState.raf) cancelAnimationFrame(reelState.raf);
    reelState.raf = 0;
    reelState.spinning = false;
    reelState.target = 0;
    reelState.song = null;
    reelState.pos = 0;
    reelState.whole = -1;
    currentSongIndex = -1;
    syncCurrentTiles();
    if (tvPromptOpen || tvPromptShowTimer) hideTvPrompt(false);
    if (reelEl) reelEl.classList.remove("is-done", "is-settled");
    if (reelBtn) { reelBtn.disabled = false; reelBtn.textContent = "摇"; }
    if (reelCopy) reelCopy.hidden = true;
    if (reelTrack) reelTrack.dataset.speed = "0";
    reelDraw();
  }

  function settleReel() {
    var pool = reelState.pool;
    reelState.spinning = false;
    reelState.raf = 0;
    var song = pool.length ? pool[reelMod(reelState.target, pool.length)].song : null;
    reelState.song = song;
    if (reelTrack) reelTrack.dataset.speed = "0";
    currentSongIndex = song ? data.songs.indexOf(song) : -1;
    syncCurrentTiles();
    if (reelEl) {
      reelEl.classList.add("is-done");
      /* 先撤再加，连抽两次也能重播落定那一下 */
      reelEl.classList.remove("is-settled");
      void reelEl.offsetWidth;
      reelEl.classList.add("is-settled");
    }
    if (reelBtn) { reelBtn.disabled = false; reelBtn.textContent = "摇"; }
    if (reelCopy) reelCopy.hidden = !song;
    if (song && reelLive) reelLive.textContent = "抽中：" + song.title + "，" + song.artist;
    /* 让电视先落定一下，再把提示从屏幕里弹出来 */
    clearTimeout(tvPromptShowTimer);
    if (song && palette && !palette.hidden && !paletteClosing) {
      tvPromptShowTimer = setTimeout(function () {
        if (reelState.song === song && !reelState.spinning) showTvPrompt(song);
      }, 260);
    }
  }

  function spinReel() {
    if (!reelState.pool.length) {
      flash("没有可抽的歌，放宽筛选再摇");
      return;
    }
    if (reelState.spinning) return;
    clearTimeout(tvPromptShowTimer);
    hideTvPrompt(true);
    clearFoundTiles();

    var len = reelState.pool.length;
    /* 从当前位置续着往前滚。先等概率选最终落点（同曲不连抽），再反推整数格距离：
       巡航速度保持恒定，总时长只随偏移在约 5.1~6.0 秒间变化。 */
    var from = reelState.pos;
    var ceilFrom = Math.ceil(from);
    var baseIdx = reelMod(ceilFrom + REEL_MIN_DIST, len);
    var prevIdx = len > 1 ? reelMod(Math.floor(from + 1e-9), len) : -1;
    var pick;
    if (len > 1) {
      pick = reelRandomInt(len - 1);
      if (pick >= prevIdx) pick += 1;
    } else {
      pick = 0;
    }
    var dist = REEL_MIN_DIST + reelMod(pick - baseIdx, len);
    reelState.target = ceilFrom + dist;
    reelState.spinning = true;
    reelState.whole = -1;
    currentSongIndex = -1;
    syncCurrentTiles();
    if (reelEl) reelEl.classList.remove("is-done", "is-settled");
    if (reelCopy) reelCopy.hidden = true;
    if (reelBtn) { reelBtn.disabled = true; reelBtn.textContent = "…"; }
    if (reelLive) reelLive.textContent = "";

    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || idle) {
      reelState.pos = reelState.target;
      if (reelTrack) reelTrack.dataset.speed = "0";
      reelDraw();
      settleReel();
      return;
    }

    var started = 0;
    var lastNow = 0;
    function tick(now) {
      if (!started) { started = now; lastNow = now; }
      /* 每帧按当前 target 重算总时长：抽到一半改筛选时 target 会变，动画仍能连续落定 */
      var travelDist = reelState.target - from;
      var totalMs = (travelDist / REEL_SPEED + (REEL_ACCEL_S + REEL_DECEL_S) / 2) * 1000;
      var elapsedMs = Math.min(now - started, totalMs);
      var prevPos = reelState.pos;
      reelState.pos = from + reelTravel(elapsedMs / 1000, travelDist);
      reelDraw();
      var dt = Math.max(1, now - lastNow);
      lastNow = now;
      if (reelTrack) {
        var rowsPerSec = Math.abs(reelState.pos - prevPos) * 1000 / dt;
        /* 供 3D 纹理做运动模糊拖影；末帧/静止归零，收尾自动清焦 */
        reelTrack.dataset.speed = elapsedMs >= totalMs || rowsPerSec < 0.15 ? "0" : rowsPerSec.toFixed(1);
      }
      if (elapsedMs < totalMs) {
        reelState.raf = requestAnimationFrame(tick);
      } else {
        reelState.pos = reelState.target;
        if (reelTrack) reelTrack.dataset.speed = "0";
        reelDraw();
        settleReel();
      }
    }
    reelState.raf = requestAnimationFrame(tick);
  }

  buildReelSlots();

  if (reelBtn) reelBtn.addEventListener("click", spinReel);
  if (reelCopy) reelCopy.addEventListener("click", function () {
    if (reelState.song) copySong(reelState.song);
  });
  if (reelWindow) reelWindow.addEventListener("click", function () {
    if (reelEl && reelEl.classList.contains("is-done") && reelState.song) copySong(reelState.song);
  });
  /* hidden 视图里量不到高度，切回歌单或改窗口尺寸后要把偏移重算一次 */
  document.addEventListener("vsl:pagechange", function () {
    if (currentPage !== "wall") {
      stopWallDrag();
      if (wallFlight.active) stopWallFlight();
      ringPause();
      clearCuratedFound();
    }
    syncWallLayout();
    if (!reelState.spinning) reelDraw();
  });
  window.addEventListener("resize", function () {
    if (!reelState.spinning) reelDraw();
  }, { passive: true });

  var wallReadyTimer = 0;

  function render() {
    var tokens = tokenize(search.value);
    var visible = [];

    for (var i = 0; i < INDEX.length; i++) {
      var item = INDEX[i];
      var song = item.song;
      if (activeLang !== "all" && song.lang !== activeLang) continue;
      if (activeVersion !== "all") {
        if (activeVersion === "cover" ? !song.version : Boolean(song.version)) continue;
      }
      if (activeArtist !== "all" && song.artist !== activeArtist) continue;
      if (tokens.length && !hits(item, tokens)) continue;
      visible.push(item);
    }

    if (songListEl) {
      songListEl.replaceChildren.apply(
        songListEl,
        visible.map(function (entry) { return entry.row; })
      );
    }

    empty.hidden = visible.length !== 0;
    clear.hidden = search.value.length === 0;
    var isFiltered = visible.length !== data.songs.length;
    count.textContent = isFiltered
      ? visible.length + " / " + data.songs.length
      : String(data.songs.length);
    countLabel.textContent = isFiltered ? "首匹配" : "首收录";
  }

  function closeAllDropdowns() {
    dropdowns.forEach(function (dropdown) { dropdown.close(); });
  }

  function setupDropdown(el, options, onSelect, initialValue) {
    var trigger = el.querySelector(".dropdown__trigger");
    var valueEl = el.querySelector(".dropdown__value");
    var panel = el.querySelector(".dropdown__panel");
    var optionsEl = el.querySelector('[data-role="options"]');
    var searchInput = el.querySelector(".dropdown__search input");
    var current = initialValue || "all";

    function build(visibleOptions) {
      optionsEl.replaceChildren();
      if (!visibleOptions.length) {
        var none = document.createElement("div");
        none.className = "dropdown__empty";
        none.textContent = "没有匹配的歌手";
        optionsEl.appendChild(none);
        return;
      }
      visibleOptions.forEach(function (option) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = "dropdown__option" + (option.value === current ? " is-selected" : "");
        button.setAttribute("role", "option");
        button.setAttribute("aria-selected", option.value === current ? "true" : "false");
        button.dataset.value = option.value;

        var label = document.createElement("span");
        label.textContent = option.label;
        button.appendChild(label);

        if (typeof option.count === "number") {
          var tally = document.createElement("span");
          tally.className = "dropdown__count";
          tally.textContent = String(option.count);
          button.appendChild(tally);
        }

        button.addEventListener("click", function () {
          current = option.value;
          valueEl.textContent = option.label;
          el.classList.toggle("is-filtered", option.value !== "all");
          close();
          trigger.focus();
          onSelect(option.value);
        });
        optionsEl.appendChild(button);
      });
    }

    function open() {
      closeAllDropdowns();
      panel.hidden = false;
      el.classList.add("is-open");
      trigger.setAttribute("aria-expanded", "true");
      if (searchInput) searchInput.value = "";
      build(options);
      if (searchInput) {
        setTimeout(function () { searchInput.focus(); }, 0);
      }
    }

    function close() {
      panel.hidden = true;
      el.classList.remove("is-open");
      trigger.setAttribute("aria-expanded", "false");
    }

    trigger.addEventListener("click", function () {
      if (panel.hidden) open(); else close();
    });

    if (searchInput) {
      searchInput.addEventListener("input", function () {
        var q = normalize(searchInput.value);
        /* 歌手名也吃首字母：在这格里打 zjl 就能筛出周杰伦。
           只在输入是纯字母数字时才走拼音分支——否则打「周」会被转成 z，
           把所有 z 开头的歌手一起带出来。 */
        var alnum = /^[a-z0-9]+$/.test(q) ? q : "";
        build(options.filter(function (option) {
          if (option.value === "all") return true;
          var label = normalize(option.label);
          if (label.indexOf(q) !== -1) return true;
          return !!(alnum && pinyinTokenInRuns(toPinyinRuns(label), alnum));
        }));
      });
    }

    function setOptions(nextOptions, nextValue) {
      options = nextOptions;
      current = nextValue || "all";
      var selected = options.filter(function (option) { return option.value === current; })[0];
      valueEl.textContent = selected ? selected.label : "全部";
      el.classList.toggle("is-filtered", current !== "all");
      build(options);
    }

    var api = {
      root: el,
      close: close,
      isOpen: function () { return !panel.hidden; },
      setOptions: setOptions
    };
    dropdowns.push(api);
    return api;
  }

  function buildFilterOptions() {
    coverCount = data.songs.filter(function (song) { return Boolean(song.version); }).length;
    artistTally = {};
    data.songs.forEach(function (song) {
      artistTally[song.artist] = (artistTally[song.artist] || 0) + 1;
    });
    /* 语言只列真实出现过的，避免出现"英文 0"这种点了必空的分支 */
    var langTally = {};
    data.songs.forEach(function (song) {
      if (song.lang) langTally[song.lang] = (langTally[song.lang] || 0) + 1;
    });
    langOptions = [{ value: "all", label: "全部", count: data.songs.length }].concat(
      ["jp", "zh", "en"]
        .filter(function (key) { return Boolean(langTally[key]); })
        .map(function (key) {
          return { value: key, label: LANG_LABELS[key], count: langTally[key] };
        })
    );
    versionOptions = [
      { value: "all", label: "全部" },
      { value: "cover", label: "翻唱 / Cover", count: coverCount },
      { value: "original", label: "原唱", count: data.songs.length - coverCount }
    ];
    /* 一条翻唱都没有时，"版本"这个筛子只剩两个指向同一份名单的选项，纯噪声。
       等数据里出现 version 字段，它自己会回来。 */
    if (!coverCount) {
      document.getElementById("versionDropdown").hidden = true;
      document.querySelector(".filters").classList.add("filters--two");
    }
    artistOptions = [{ value: "all", label: "全部", count: data.songs.length }].concat(
      Object.keys(artistTally)
        .sort(function (a, b) { return a.localeCompare(b, "zh-CN"); })
        .map(function (artist) {
          return { value: artist, label: artist, count: artistTally[artist] };
        })
    );
  }

  buildFilterOptions();

  var langDropdown = setupDropdown(document.getElementById("langDropdown"), langOptions, function (value) {
    activeLang = value;
    render();
  });
  var versionDropdown = setupDropdown(document.getElementById("versionDropdown"), versionOptions, function (value) {
    activeVersion = value;
    render();
  });
  var artistDropdown = setupDropdown(document.getElementById("artistDropdown"), artistOptions, function (value) {
    activeArtist = value;
    render();
  });

  /* ---------- 造型下拉：只在 goat 页出现，跟主题彻底分开 ----------
     选完存 localStorage，重进站点还穿这件；主题按钮只改配色，不再插手衣服。 */
  var outfitDropdownEl = document.getElementById("outfitDropdown");
  if (outfitDropdownEl && STAGE && data.outfits) {
    var outfitLabels = data.outfitLabels || {};
    var outfitOptions = Object.keys(data.outfits).map(function (key) {
      return { value: key, label: outfitLabels[key] || key, count: (data.outfits[key] || []).length };
    });
    var outfitDropdown = setupDropdown(outfitDropdownEl, outfitOptions, function (value) {
      if (STAGE) STAGE.setOutfit(value, true);
      window.localStorage.setItem(OUTFIT_KEY, value);
    }, STAGE.current());
    outfitDropdown.setOptions(outfitOptions, STAGE.current());

    /* 扫过选项就把那套插到预取队首；跟主题菜单的 hover 无关，别再串台 */
    var outfitPanel = outfitDropdownEl.querySelector(".dropdown__panel");
    function warmOutfit(event) {
      var btn = event.target.closest ? event.target.closest(".dropdown__option") : null;
      if (btn && btn.dataset.value && STAGE) STAGE.prefetch(btn.dataset.value);
    }
    if (outfitPanel) {
      outfitPanel.addEventListener("pointerover", warmOutfit, { passive: true });
      outfitPanel.addEventListener("focusin", warmOutfit);
    }
  }

  /* ---------- 左上角切换器：换的是页面 ---------- */
  var navDropdown = document.getElementById("navDropdown");
  var navTrigger = navDropdown.querySelector(".dropdown__trigger");
  var navLabel = navDropdown.querySelector(".dropdown__value");
  var navPanel = navDropdown.querySelector(".dropdown__panel");
  var navOptionsEl = navDropdown.querySelector('[data-role="options"]');

  var NAV_ICONS = {
    songs: '<svg class="nav-icon nav-icon--songs" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h11M4 17h7"/></svg>',
    wall: '<svg class="nav-icon nav-icon--wall" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="10" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="16" width="7" height="4" rx="1"/></svg>',
    goat: '<svg class="nav-icon nav-icon--goat" viewBox="0 0 24 24" aria-hidden="true"><path d="m4 8 3.4 3L12 5l4.6 6L20 8l-1.4 10H5.4Z"/><path d="M5.4 18h13.2"/></svg>',
    about: '<svg class="nav-icon nav-icon--about" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.4"/><path d="M12 11.2v5.1"/><path d="M12 7.8h.01"/></svg>'
  };

  function buildNavOptions() {
    navOptionsEl.replaceChildren();
    Object.keys(PAGES).forEach(function (id) {
      var meta = PAGES[id];
      var button = document.createElement("button");
      button.type = "button";
      button.className = "dropdown__option nav-option" + (id === currentPage ? " is-selected" : "");
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", id === currentPage ? "true" : "false");
      button.insertAdjacentHTML("afterbegin", NAV_ICONS[id]);

      var text = document.createElement("span");
      text.className = "nav-option__text";

      var name = document.createElement("span");
      name.className = "nav-option__name";
      name.textContent = meta.label;

      var desc = document.createElement("span");
      desc.className = "nav-option__desc";
      desc.textContent = meta.desc;

      text.appendChild(name);
      text.appendChild(desc);
      button.appendChild(text);

      button.addEventListener("click", function () {
        closeNav();
        navTrigger.focus();
        setPage(id, { push: true });
      });
      navOptionsEl.appendChild(button);
    });
  }

  function openNav() {
    closeAllDropdowns();
    buildNavOptions();
    navPanel.hidden = false;
    navDropdown.classList.add("is-open");
    navTrigger.setAttribute("aria-expanded", "true");
  }

  function closeNav() {
    navPanel.hidden = true;
    navDropdown.classList.remove("is-open");
    navTrigger.setAttribute("aria-expanded", "false");
  }

  navTrigger.addEventListener("click", function () {
    if (navPanel.hidden) openNav(); else closeNav();
  });

  /* 注册进 dropdowns，点空白处和 Esc 才能一起收起来 */
  dropdowns.push({
    root: navDropdown,
    close: closeNav,
    isOpen: function () { return !navPanel.hidden; }
  });

  /* ---------- 页面路由 ----------
     四个页面是同一份文档里的四个视图，切换不重新加载。
     URL 只用一个 ?page=，刷新和分享都能回到同一页。 */
  var views = {};
  Array.prototype.forEach.call(document.querySelectorAll("[data-view]"), function (el) {
    views[el.getAttribute("data-view")] = el;
  });

  function pageFromUrl() {
    var raw = new URLSearchParams(window.location.search).get("page");
    return PAGES[raw] ? raw : "songs";
  }

  function playPageEnter(el) {
    el.classList.remove("is-entering");
    /* 读一次布局强制重排，同一个动画才能重新触发 */
    void el.offsetWidth;
    el.classList.add("is-entering");
  }

  /* ---------- 回歌单的重转场 ----------
     只有「别的页 → 歌单」走这一步。看完 goat 页或关于页要回去点歌，
     那一刻值得一次重转场；平时的页间切换还是 420ms 位移+模糊。
     素材缺失、浏览器不支持 VP9、用户开了减弱动效，三种情况都直接回落成普通切换，
     不能因为一个装饰性动画把导航卡住。 */
  var sceneLayer = document.getElementById("sceneLayer");
  var sceneVideo = document.getElementById("sceneVideo");
  var sceneBusy = false;
  var sceneSwapped = false;
  /* 素材缺失过一次就不再试，免得每次点回歌单都往控制台扔一条 404 */
  var sceneFailed = false;
  /* 这段转场是装饰，不是功能：有人嫌它挡路、有人流量紧张，得让人关掉。
     存 "on"/"off" 而不是布尔，只认 "off" —— 没有任何键（老访客、新标签页）默认开 */
  var SCENE_PREF_KEY = "vsl-scene";
  var sceneEnabled = window.localStorage.getItem(SCENE_PREF_KEY) !== "off";
  /* 素材 4s 的节奏：0–1.5s 刀出鞘、1.5–3.2s 人物回头、3.5s 斩击、之后是刀光余韵。
     原速播太拖，1.25 倍速把整个过程压到 3.2s；
     比例常量认的是"素材自身的节奏"，所以加速不会把卡点甩掉。 */
  var SCENE_RATE = 1.25;
  /* 斩击落在素材 85.5% 处：此刻换掉视图（正好在模糊谷底，看不见切换），
     刀光紧跟 2.3% 爆开，把新页面"劈"出来 */
  var SCENE_SWAP_AT = 0.855;
  var SCENE_FLASH_AT = 0.878;
  /* 素材实际时长。ffmpeg 出来的带 alpha 的 WebM 容器里常缺 Duration，
     video.duration 会读成 NaN，所以这里必须有常量兜底；换素材时一起改。 */
  var SCENE_DURATION_MS = 4000;
  /* 收尾兜底：视频不触发 ended（解码过半失败之类）也要能关掉这一层 */
  var SCENE_TAIL_MS = 400;

  function sceneUsable() {
    return !!sceneLayer && !!sceneVideo && !sceneBusy && !sceneFailed && sceneEnabled &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
      !!sceneVideo.canPlayType('video/webm; codecs="vp9"');
  }

  /* 预热：把 preload 从 none 提到 auto，离开歌单页时顺手把素材拉进缓存。
     失败会走 onerror，最坏结果是下次转场回落成普通切换，不影响导航 */
  function warmScene() {
    if (idle) return;
    if (!sceneEnabled) return;
    if (!sceneVideo || sceneFailed || sceneBusy) return;
    if (sceneVideo.preload === "auto") return;
    sceneVideo.preload = "auto";
    try { sceneVideo.load(); } catch (err) {}
  }

  /* 首屏不跟着抢带宽：等 load 之后 1.2s 再拉素材。
     线上这 1.25MB 要十几秒才下得完，只在离开歌单时才预热根本来不及。 */
  function scheduleWarm() {
    window.setTimeout(warmScene, 1200);
  }
  if (document.readyState === "complete") scheduleWarm();
  else window.addEventListener("load", scheduleWarm);

  /* 失焦时不拉那 373KB：用户一开页面就切去直播的话，这段下载纯属跟直播抢带宽。
     等回到本页再预热，第一次转场还有 readyState<2 的 1.4s 兜底。 */
  document.addEventListener("vsl:idlechange", function (e) {
    if (!e.detail.idle) warmScene();
  });

  function runScene(swap) {
    if (!sceneUsable()) { swap(); return; }
    /* 素材还没缓冲到可播就硬起播的话，play() 会停在第一帧，等到定时器强行关层，
       用户看到的就是「没有动画」。这里给它 1.4s 准备时间，超时按普通切换走，
       宁可少一次转场，也不能让导航卡在空白画面上。 */
    if (sceneVideo.readyState < 2) {
      var settled = false;
      var giveUpTimer = 0;
      function proceed() {
        if (settled) return;
        settled = true;
        window.clearTimeout(giveUpTimer);
        sceneVideo.removeEventListener("canplay", proceed);
        runScene(swap);
      }
      function abandon() {
        if (settled) return;
        settled = true;
        window.clearTimeout(giveUpTimer);
        sceneVideo.removeEventListener("canplay", proceed);
        swap();
      }
      sceneVideo.addEventListener("canplay", proceed);
      giveUpTimer = window.setTimeout(abandon, 1400);
      /* 触发浏览器真正开始拉数据 */
      try { sceneVideo.load(); } catch (err) {}
      return;
    }
    sceneBusy = true;
    sceneSwapped = false;
    var closed = false;
    var swapTimer = 0;
    var closeTimer = 0;
    var d = sceneVideo.duration;
    var srcMs = (d && isFinite(d) && d > 0) ? d * 1000 : SCENE_DURATION_MS;
    var total = srcMs / SCENE_RATE;
    var rootStyle = document.documentElement.style;

    function doSwap() {
      if (sceneSwapped) return;
      sceneSwapped = true;
      swap();
    }
    function close() {
      if (closed) return;
      closed = true;
      window.clearTimeout(swapTimer);
      window.clearTimeout(closeTimer);
      sceneLayer.classList.remove("is-on");
      /* 撤掉驱动三幕动画的类。此刻内容已经清晰落定在最终位置，撤掉不会跳帧 */
      document.body.classList.remove("scene-push");
      document.documentElement.classList.remove("scene-transitioning");
      window.setTimeout(function () {
        sceneLayer.hidden = true;
        sceneVideo.pause();
        rootStyle.removeProperty("--scene-dur");
        rootStyle.removeProperty("--scene-flash-delay");
        sceneBusy = false;
      }, 320);
    }

    sceneVideo.onerror = function () { sceneFailed = true; doSwap(); close(); };
    sceneVideo.onended = function () { doSwap(); close(); };
    /* duration 拿得到就用进度判断，拿不到就靠下面的定时器 */
    sceneVideo.ontimeupdate = function () {
      var dur = sceneVideo.duration;
      if (dur > 0 && isFinite(dur) && sceneVideo.currentTime / dur >= SCENE_SWAP_AT) doSwap();
    };

    /* 时间轴先写进 CSS 变量，页面动画和视频同一帧起跑，刀光才对得上斩击 */
    rootStyle.setProperty("--scene-dur", Math.round(total) + "ms");
    rootStyle.setProperty("--scene-flash-delay", Math.round(total * SCENE_FLASH_AT) + "ms");
    document.documentElement.classList.add("scene-transitioning");

    sceneLayer.hidden = false;
    /* 读一次布局，让 is-on 的淡入和下面这组 animation 每回都从 0 开始 */
    void sceneLayer.offsetWidth;
    sceneLayer.classList.add("is-on");
    /* 内容退后、顶栏变 HUD、暗角压上来——全靠这一个类 */
    document.body.classList.add("scene-push");

    try { sceneVideo.currentTime = 0; } catch (err) {}
    sceneVideo.playbackRate = SCENE_RATE;
    var playing = sceneVideo.play();
    if (playing && playing.catch) playing.catch(function () { doSwap(); close(); });

    swapTimer = window.setTimeout(doSwap, Math.round(total * SCENE_SWAP_AT));
    closeTimer = window.setTimeout(close, Math.round(total + SCENE_TAIL_MS));
  }

  function applyPage(page, opts) {
    Object.keys(views).forEach(function (id) {
      views[id].hidden = id !== page;
    });

    navLabel.textContent = PAGES[page].label;
    navDropdown.setAttribute("data-page", page);
    root.setAttribute("data-page", page);
    document.title = data.name + " · " + PAGES[page].title;
    navTrigger.setAttribute("aria-label", "切换页面，当前：" + PAGES[page].label);

    if (opts.push) {
      var url = new URL(window.location.href);
      if (page === "songs") url.searchParams.delete("page");
      else url.searchParams.set("page", page);
      window.history.pushState({ page: page }, "", url.toString());
    }

    scrollWindowInstant(0);
    if (opts.animate !== false) playPageEnter(views[page]);
    updateScrollUI();
    /* 换页后卡片宽度变了，飘落带要重新算；画布那边监听这个事件 */
    document.dispatchEvent(new CustomEvent("vsl:pagechange"));
  }

  function setPage(page, options) {
    var opts = options || {};
    if (!PAGES[page]) page = "songs";
    if (page === currentPage) return;

    var from = currentPage;
    currentPage = page;

    /* 素材 1.25MB，等点回歌单那一刻才去下就晚了：一离开歌单页就开始预热，
       回来时直接从缓存起播，第一帧不会空等 */
    if (page !== "songs") warmScene();

    /* 首屏、同页、以及主动关掉动画的场景不进转场 */
    if (page === "songs" && from && from !== "songs" && opts.scene !== false) {
      runScene(function () {
        /* 这里刻意不要 420ms 的位移淡入：那一层交给 sceneContentPush 的回弹接管，
           两个动画叠一起会互相拉扯，回弹的过冲会被抹平 */
        applyPage(page, { push: opts.push, animate: false });
      });
      return;
    }
    applyPage(page, opts);
  }

  window.addEventListener("popstate", function () {
    setPage(pageFromUrl(), { push: false });
  });

  /* 站内所有 data-page-link 都走同一套切换，键盘/中键仍然交给浏览器 */
  document.addEventListener("click", function (event) {
    var link = event.target.closest ? event.target.closest("[data-page-link]") : null;
    if (!link) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    var target = link.getAttribute("data-page-link");
    /* 已经在目标页时，点品牌就当"回到顶部"，不要什么都不发生 */
    if (target === currentPage) {
      var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
      return;
    }
    setPage(target, { push: true });
  });

  /* ---------- 关于页：本站说明 + 歌单统计 ---------- */
  var MISSING_ARTIST = "未标注";

  function renderAboutPage() {
    /* 歌手数按"能报得出名字的人"算，未标注那几条单独计一栏，
       这样两边的数加起来不会重复，也不会把未标注混成一位歌手 */
    var artists = {};
    var missing = 0;
    data.songs.forEach(function (song) {
      var artist = String(song.artist || "").trim();
      if (!artist || artist === MISSING_ARTIST) {
        missing += 1;
        return;
      }
      artists[artist] = true;
    });

    document.getElementById("statSongs").textContent = String(data.songs.length);
    document.getElementById("statArtists").textContent = String(Object.keys(artists).length);
    document.getElementById("statMissing").textContent = String(missing);
    document.getElementById("statUpdated").textContent = data.updatedAt || "—";
    document.getElementById("brandHex").textContent = String(data.accent || "#FE688D").toUpperCase();

    document.getElementById("aboutLede").textContent =
      (data.profile && data.profile.lede) || data.tagline || "";

    var body = document.getElementById("profileBody");
    body.replaceChildren();
    ((data.profile && data.profile.paragraphs) || []).forEach(function (text) {
      var p = document.createElement("p");
      p.textContent = text;
      body.appendChild(p);
    });

    var notes = document.getElementById("profileNotes");
    notes.replaceChildren();
    (data.notes || []).forEach(function (note) {
      var li = document.createElement("li");
      var title = document.createElement("b");
      title.textContent = note.title;
      var text = document.createElement("span");
      text.textContent = note.text;
      li.appendChild(title);
      li.appendChild(text);
      notes.appendChild(li);
    });
  }

  renderAboutPage();

  /* 数据进场滚动：用 IntersectionObserver 而不是直接跑，
     关于页初始是 hidden 的，提前数完用户就看不到那一下了。
     日期不是纯数字，不参与；减弱动效直接保留最终值。 */
  if (window.IntersectionObserver && !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) {
    var countObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        countObserver.unobserve(entry.target);
        var el = entry.target;
        var target = parseInt(el.textContent.replace(/[^\d]/g, ""), 10);
        if (!isFinite(target) || target <= 0) return;
        var started = 0;
        el.textContent = "0";
        function tick(now) {
          if (!started) started = now;
          var k = Math.min((now - started) / 620, 1);
          var eased = 1 - Math.pow(1 - k, 3);
          el.textContent = String(Math.round(target * eased));
          if (k < 1) window.requestAnimationFrame(tick);
          else el.textContent = String(target);
        }
        window.requestAnimationFrame(tick);
      });
    }, { threshold: 0.6 });
    ["statSongs", "statArtists", "statMissing"].forEach(function (id) {
      countObserver.observe(document.getElementById(id));
    });
  }

  setPage(pageFromUrl(), { animate: false });

  function syncPaletteActive() {
    var items = paletteResults.querySelectorAll(".palette__item");
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle("is-active", i === paletteIndex);
    }
    var active = items[paletteIndex];
    if (active && active.scrollIntoView) {
      active.scrollIntoView({ block: "nearest" });
    }
  }

  /* 搜索面板里命中的顺序要讲究一点：标题开头 > 标题包含 > 拼音命中 > 歌手/备注。
     主列表不排序（歌单顺序是主播的排列，不能乱动），只有这块浮层按相关度来。 */
  function paletteRank(item, tokens) {
    if (!tokens.length) return 0;
    var joined = tokens.join("");
    var title = item.song.title.toLowerCase();
    var alnum = /^[a-z0-9]+$/.test(joined);
    if (title.indexOf(joined) === 0) return 0;
    if (title.indexOf(joined) !== -1) return 1;
    if (alnum && pinyinTokenInRuns(item.titleRuns, joined)) return 2;
    if (item.raw.indexOf(joined) !== -1) return 3;
    if (alnum && pinyinTokenInRuns(item.pinyinRuns, joined)) return 4;
    return 5;
  }

  function prefersReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (error) {
      return false;
    }
  }

  /* ---------- 浮层高度平滑过渡：搜索框输入导致结果区出现 / 行数变化时不再硬跳 ---------- */
  function cancelPaletteHeightAnim() {
    if (paletteHeightAnim) {
      try { paletteHeightAnim.cancel(); } catch (error) { /* 已结束 */ }
      paletteHeightAnim = null;
    }
    if (paletteDialog) paletteDialog.style.height = "";
  }

  function animatePaletteHeight(update) {
    if (!paletteDialog || palette.hidden || paletteClosing) {
      update();
      return;
    }
    var before = paletteDialog.getBoundingClientRect().height;
    if (paletteHeightAnim) {
      try { paletteHeightAnim.cancel(); } catch (error) { /* 已结束 */ }
      paletteHeightAnim = null;
    }
    paletteDialog.style.height = "";
    update();
    if (prefersReducedMotion()) return;
    var after = paletteDialog.getBoundingClientRect().height;
    if (!(before > 0) || Math.abs(after - before) < 0.5) return;
    paletteDialog.style.height = before + "px";
    void paletteDialog.offsetHeight;
    var anim = paletteDialog.animate(
      [{ height: before + "px" }, { height: after + "px" }],
      { duration: 300, easing: "cubic-bezier(0.22, 0.72, 0.28, 1)" }
    );
    paletteHeightAnim = anim;
    anim.onfinish = function () {
      if (paletteHeightAnim !== anim) return;
      paletteHeightAnim = null;
      paletteDialog.style.height = "";
    };
    anim.oncancel = function () {
      if (paletteHeightAnim === anim) paletteHeightAnim = null;
    };
  }

  function renderPaletteAnimated() {
    animatePaletteHeight(renderPalette);
  }

  /* ---------- 电视抽选提示：从屏幕里弹出的 CRT 风格确认牌 ---------- */
  function hideTvPrompt(immediate) {
    if (!tvPrompt) return;
    clearTimeout(tvPromptHideTimer);
    clearTimeout(tvPromptShowTimer);
    tvPromptOpen = false;
    tvPromptSong = null;
    if (immediate || tvPrompt.hidden) {
      tvPrompt.classList.remove("is-in", "is-leaving", "is-committing");
      tvPrompt.hidden = true;
      return;
    }
    tvPrompt.classList.remove("is-in");
    tvPrompt.classList.add("is-leaving");
    tvPromptHideTimer = setTimeout(function () {
      tvPrompt.hidden = true;
      tvPrompt.classList.remove("is-leaving");
    }, 170);
  }

  /* 提示牌放在浮层下方空白区（不遮挡电视）：按对话框底边和剩余高度居中 */
  function positionTvPrompt() {
    if (!tvPrompt || tvPrompt.hidden || !paletteDialog) return;
    var vw = document.documentElement.clientWidth || window.innerWidth;
    var vh = window.innerHeight;
    var dialogRect = paletteDialog.getBoundingClientRect();
    var promptH = tvPrompt.offsetHeight || 160;
    var margin = 18;
    var minTop = dialogRect.bottom + 26;
    var room = vh - minTop - margin;
    var top;
    if (room >= promptH) {
      top = minTop + (room - promptH) * 0.42;
    } else {
      top = Math.max(12, vh - promptH - margin);
    }
    tvPrompt.style.left = Math.round(vw / 2) + "px";
    tvPrompt.style.top = Math.round(top) + "px";
  }

  function showTvPrompt(song) {
    if (!tvPrompt || !palette || palette.hidden || paletteClosing || !song) return;
    clearTimeout(tvPromptShowTimer);
    clearTimeout(tvPromptHideTimer);
    tvPromptSong = song;
    tvPromptTitle.textContent = song.title;
    tvPromptArtist.textContent = song.artist + (song.note ? " · " + song.note : "");
    tvPromptGo.setAttribute("aria-label", "跳转到 " + song.title + " 的封面");
    tvPrompt.hidden = false;
    tvPrompt.classList.remove("is-leaving", "is-in", "is-committing");
    positionTvPrompt();
    void tvPrompt.offsetWidth;
    tvPrompt.classList.add("is-in");
    tvPromptOpen = true;
    try { tvPromptGo.focus({ preventScroll: true }); } catch (error) { tvPromptGo.focus(); }
  }

  function paletteFocusable() {
    var items = [paletteInput];
    if (paletteResults && !paletteResults.hidden) {
      items = items.concat(Array.prototype.slice.call(paletteResults.querySelectorAll("button")));
    }
    if (tvPromptOpen && tvPrompt && !tvPrompt.hidden) {
      if (tvPromptGo) items.push(tvPromptGo);
      if (tvPromptDismiss) items.push(tvPromptDismiss);
    }
    return items;
  }

  function trapPaletteTab(event) {
    if (event.key !== "Tab") return;
    var focusable = paletteFocusable();
    if (!focusable.length) return;
    var position = focusable.indexOf(document.activeElement);
    if (event.shiftKey && position <= 0) {
      event.preventDefault();
      focusable[focusable.length - 1].focus();
    } else if (!event.shiftKey && position >= focusable.length - 1) {
      event.preventDefault();
      focusable[0].focus();
    } else if (position === -1) {
      event.preventDefault();
      focusable[0].focus();
    }
  }

  /* ---------- 关闭浮层：普通关闭轻收，确认跳转时做 CRT 扫描线收束动画 ---------- */
  function finishPaletteClose() {
    clearTimeout(paletteCloseTimer);
    paletteCloseTimer = 0;
    paletteClosing = false;
    cancelPaletteHeightAnim();
    hideTvPrompt(true);
    if (palette) {
      palette.hidden = true;
      palette.classList.remove("is-closing", "is-jumping", "has-query");
      palette.removeAttribute("aria-busy");
    }
    document.body.classList.remove("palette-open");
    if (paletteInput) paletteInput.value = "";
    if (paletteResults) paletteResults.replaceChildren();
    if (paletteFooter) paletteFooter.hidden = true;
  }

  function closePalette() {
    if (!palette || palette.hidden || paletteClosing) return;
    if (prefersReducedMotion()) {
      finishPaletteClose();
      return;
    }
    paletteClosing = true;
    palette.classList.remove("is-jumping");
    palette.classList.add("is-closing");
    clearTimeout(paletteCloseTimer);
    paletteCloseTimer = setTimeout(finishPaletteClose, 240);
  }

  function confirmTvPrompt() {
    if (!tvPromptOpen || !tvPromptSong || paletteClosing || !palette || palette.hidden) return;
    var songIndex = data.songs.indexOf(tvPromptSong);
    if (songIndex < 0) return;
    triggerPaletteJump(songIndex);
  }

  function triggerPaletteJump(songIndex) {
    if (paletteClosing || !palette || palette.hidden) return;
    paletteClosing = true;
    clearTimeout(paletteCloseTimer);
    if (prefersReducedMotion()) {
      finishPaletteClose();
      flyToSongCover(songIndex);
      return;
    }
    palette.classList.remove("is-closing");
    palette.classList.add("is-jumping");
    if (tvPrompt) tvPrompt.classList.add("is-committing");
    paletteCloseTimer = setTimeout(function () {
      finishPaletteClose();
      flyToSongCover(songIndex);
    }, 420);
  }

  /* ---------- 关闭后弹簧飞行：把抽中的封面送到屏幕正中 ---------- */
  function stopWallFlight() {
    if (wallFlight.raf) cancelAnimationFrame(wallFlight.raf);
    wallFlight.raf = 0;
    wallFlight.active = false;
    setInstantWindowScroll(false);
    if (wallEl) wallEl.classList.remove("wall--flying");
  }

  function clearFoundTiles() {
    if (wallEl) wallEl.classList.remove("has-found");
    if (!list) return;
    clearTimeout(wallFlight.foundTimer);
    var found = list.querySelectorAll(".tile.is-found");
    for (var i = 0; i < found.length; i++) found[i].classList.remove("is-found");
  }

  function markFoundTile(tile) {
    if (!tile) return;
    tile.classList.remove("is-found");
    void tile.offsetWidth;
    tile.classList.add("is-found");
    if (wallEl) wallEl.classList.add("has-found");
    clearTimeout(wallFlight.foundTimer);
    wallFlight.foundTimer = setTimeout(function () {
      tile.classList.remove("is-found");
      if (wallEl) wallEl.classList.remove("has-found");
    }, 3800);
  }

  function findInfiniteCoverTarget(songIndex) {
    var count = data.songs.length;
    if (!count || !infinite.viewW || !infinite.viewH) return null;
    var centerX = infinite.viewW / 2 - infinite.camX;
    var centerY = infinite.viewH / 2 - infinite.camY;
    var cellW = INF_BLOCK_W * 2;
    var cellH = INF_BLOCK_H * 2;
    var baseCellX = Math.floor(centerX / cellW);
    var baseCellY = Math.floor(centerY / cellH);
    var best = null;
    for (var cy = baseCellY - 1; cy <= baseCellY + 1; cy++) {
      for (var cx = baseCellX - 1; cx <= baseCellX + 1; cx++) {
        for (var localIndex = 0; localIndex < 4; localIndex++) {
          var localCol = localIndex % 2;
          var localRow = Math.floor(localIndex / 2);
          var baseSlot = localIndex * 12;
          for (var slotIndex = 0; slotIndex < 12; slotIndex++) {
            if ((baseSlot + slotIndex) % count !== songIndex) continue;
            var bx = cx * 2 + localCol;
            var by = cy * 2 + localRow;
            var rect = infiniteTileRect(bx, by, slotIndex);
            var dist = Math.hypot(rect.cx - centerX, rect.cy - centerY);
            /* 综合距离与封面面积：优先把离得近的大封面送到屏幕正中 */
            var score = dist - rect.area * 55;
            if (!best || score < best.score) {
              best = {
                bx: bx,
                by: by,
                slotIndex: slotIndex,
                cx: rect.cx,
                cy: rect.cy,
                w: rect.w,
                h: rect.h,
                score: score
              };
            }
          }
        }
      }
    }
    return best;
  }

  function startInfiniteCoverFlight(target) {
    if (!target) return;
    if (window.scrollY) scrollWindowInstant(0);
    ensureInfinitePool();
    updateInfiniteBlocks();
    /* 墙页在顶栏下方；按浏览器视口正中反算墙内坐标，保证封面落在屏幕正中间 */
    var wallRect = wallEl ? wallEl.getBoundingClientRect() : { left: 0, top: 0 };
    var viewCenterX = document.documentElement.clientWidth / 2 - wallRect.left;
    var viewCenterY = window.innerHeight / 2 - wallRect.top;
    var targetCamX = viewCenterX - target.cx;
    var targetCamY = viewCenterY - target.cy;
    clearFoundTiles();
    if (prefersReducedMotion() || !wallEl) {
      setInfiniteCamera(targetCamX, targetCamY);
      var blockAtRest = infinite.map[target.bx + "," + target.by];
      markFoundTile(blockAtRest ? blockAtRest.tiles[target.slotIndex].tile : null);
      return;
    }
    wallFlight.active = true;
    wallEl.classList.add("wall--flying");
    var startX = infinite.camX;
    var startY = infinite.camY;
    var vx = 0;
    var vy = 0;
    /* 欠阻尼弹簧：刚度 120、阻尼 15.5（阻尼比约 0.7），起步有加速度、到位轻微回弹 */
    var stiffness = 120;
    var damping = 15.5;
    var started = 0;
    var last = 0;
    function step(now) {
      if (!wallFlight.active) return;
      if (!started) { started = now; last = now; }
      var dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      var substeps = Math.max(1, Math.ceil(dt / 0.004));
      var h = dt / substeps;
      for (var i = 0; i < substeps; i++) {
        var ax = -stiffness * (infinite.camX - targetCamX) - damping * vx;
        var ay = -stiffness * (infinite.camY - targetCamY) - damping * vy;
        vx += ax * h;
        vy += ay * h;
        infinite.camX += vx * h;
        infinite.camY += vy * h;
      }
      applyInfiniteCamera();
      var remaining = Math.hypot(targetCamX - infinite.camX, targetCamY - infinite.camY);
      var speed = Math.hypot(vx, vy);
      if ((remaining < 0.6 && speed < 7) || now - started > 1900) {
        infinite.camX = targetCamX;
        infinite.camY = targetCamY;
        applyInfiniteCamera();
        wallFlight.active = false;
        wallFlight.raf = 0;
        if (wallEl) wallEl.classList.remove("wall--flying");
        var block = infinite.map[target.bx + "," + target.by];
        markFoundTile(block ? block.tiles[target.slotIndex].tile : null);
        return;
      }
      wallFlight.raf = requestAnimationFrame(step);
    }
    wallFlight.raf = requestAnimationFrame(step);
  }

  function flyToFiniteCover(songIndex, tries) {
    if (!list) return;
    var tile = list.querySelector('.tile[data-song-index="' + songIndex + '"]');
    if (!tile) {
      if ((tries || 0) < 24) {
        requestAnimationFrame(function () { flyToFiniteCover(songIndex, (tries || 0) + 1); });
      }
      return;
    }
    clearFoundTiles();
    /* 刚切到墙页时手机磁贴还在播入场位移，直接落定，mount 完再量居中坐标 */
    if (list && !list.classList.contains("is-ready")) {
      list.classList.add("is-ready");
      clearTimeout(wallReadyTimer);
    }
    var rect = tile.getBoundingClientRect();
    var maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    var targetY = window.scrollY + rect.top + rect.height / 2 - window.innerHeight / 2;
    targetY = Math.max(0, Math.min(maxScroll, targetY));
    if (prefersReducedMotion() || Math.abs(targetY - window.scrollY) < 1) {
      scrollWindowInstant(targetY);
      markFoundTile(tile);
      return;
    }
    var startY = window.scrollY;
    var started = 0;
    var duration = 760;
    stopWallFlight();
    setInstantWindowScroll(true);
    wallFlight.active = true;
    function step(now) {
      if (!wallFlight.active) { setInstantWindowScroll(false); return; }
      if (!started) started = now;
      var t = Math.min(1, (now - started) / duration);
      var eased = 1 - Math.pow(1 - t, 3);
      var overshoot = Math.sin(t * Math.PI) * 10 * (1 - t);
      window.scrollTo(0, startY + (targetY - startY) * eased + overshoot);
      if (t < 1) {
        wallFlight.raf = requestAnimationFrame(step);
      } else {
        window.scrollTo(0, targetY);
        setInstantWindowScroll(false);
        wallFlight.active = false;
        wallFlight.raf = 0;
        markFoundTile(tile);
      }
    }
    wallFlight.raf = requestAnimationFrame(step);
  }

  function startCoverFlight(songIndex) {
    if (songIndex < 0) return;
    stopWallFlight();
    clearFoundTiles();
    /* 按当前陈列方式定位：唱片环转到正面，策展墙滚到对应展品，无限墙用弹簧镜头居中 */
    if (wallDisplay === "ring") {
      ringFlyToSong(songIndex);
      return;
    }
    if (wallDisplay === "curated") {
      flyToCuratedCover(songIndex, 0);
      return;
    }
    if (wallInfiniteActive && wallEl && wallEl.clientWidth > 0) {
      if (ensureInfinitePool()) {
        applyInfiniteCamera();
        var target = findInfiniteCoverTarget(songIndex);
        if (target) {
          startInfiniteCoverFlight(target);
          return;
        }
      }
    }
    flyToFiniteCover(songIndex, 0);
  }

  function flyToSongCover(songIndex) {
    var launch = function () {
      if (wallDisplay === "infinite") {
        if ((!wallRendered || (!wallInfiniteActive && !isWallMobile())) && wallEl && wallEl.clientWidth > 0) {
          renderWall();
        }
        syncCurrentTiles();
      }
      currentSongIndex = songIndex;
      requestAnimationFrame(function () {
        startCoverFlight(songIndex);
      });
    };
    if (currentPage !== "wall") {
      /* 海报墙是独立页面：抽中确认后直接切到全屏暗色墙，再把封面飞到正中 */
      setPage("wall", { push: true, scene: false, animate: false });
      requestAnimationFrame(function () {
        requestAnimationFrame(launch);
      });
      return;
    }
    if (wallDisplay === "infinite" && !wallRendered) renderWall();
    launch();
  }

  function renderPalette() {
    var tokens = tokenize(paletteInput.value);
    paletteResults.replaceChildren();
    if (tokens.length && (tvPromptOpen || tvPromptShowTimer)) hideTvPrompt(false);

    /* 打开时只留一个搜索框：没输入就不列任何曲目，也不显示底部操作提示。
       搜索结果出现后才展开结果区和快捷键说明；清空输入会重新收起。 */
    if (!tokens.length) {
      paletteMatches = [];
      paletteIndex = 0;
      palette.classList.remove("has-query");
      paletteResults.hidden = true;
      if (paletteFooter) paletteFooter.hidden = true;
      return;
    }

    palette.classList.add("has-query");
    paletteResults.hidden = false;
    paletteMatches = INDEX.map(function (item, index) {
      return { song: item.song, index: index, item: item };
    })
      .filter(function (entry) {
        return hits(entry.item, tokens);
      })
      .sort(function (a, b) {
        return paletteRank(a.item, tokens) - paletteRank(b.item, tokens) || a.index - b.index;
      })
      .slice(0, 12);

    if (paletteIndex >= paletteMatches.length) paletteIndex = 0;

    if (!paletteMatches.length) {
      if (paletteFooter) paletteFooter.hidden = true;
      var none = document.createElement("div");
      none.className = "palette__empty";
      none.textContent = "没有匹配的歌，换个词试试";
      paletteResults.appendChild(none);
      return;
    }

    if (paletteFooter) paletteFooter.hidden = false;
    var group = document.createElement("div");
    group.className = "palette__group";
    group.textContent = "搜索结果 · " + paletteMatches.length;
    paletteResults.appendChild(group);

    paletteMatches.forEach(function (item, i) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "palette__item" + (i === paletteIndex ? " is-active" : "");

      var main = document.createElement("span");
      var title = document.createElement("span");
      title.className = "palette__item-title";
      title.textContent = item.song.title;
      var artist = document.createElement("span");
      artist.className = "palette__item-artist";
      artist.textContent = item.song.artist + (item.song.version ? " · " + item.song.version : "");
      main.appendChild(title);
      main.appendChild(artist);

      var lang = document.createElement("span");
      lang.className = "palette__lang";
      lang.textContent = LANG_LABELS[item.song.lang] || item.song.lang || "其他";

      var hint = document.createElement("span");
      hint.className = "palette__count";
      hint.textContent = String(item.index + 1).padStart(2, "0");

      button.appendChild(main);
      button.appendChild(lang);
      button.appendChild(hint);
      button.addEventListener("mouseenter", function () {
        paletteIndex = i;
        syncPaletteActive();
      });
      button.addEventListener("click", function () {
        copySong(item.song);
        closePalette();
      });
      paletteResults.appendChild(button);
    });
  }

  function openPalette() {
    closeAllDropdowns();
    if (paletteClosing) finishPaletteClose();
    clearTimeout(paletteCloseTimer);
    paletteCloseTimer = 0;
    paletteClosing = false;
    cancelPaletteHeightAnim();
    hideTvPrompt(true);
    palette.hidden = false;
    palette.classList.remove("is-closing", "is-jumping", "has-query");
    document.body.classList.add("palette-open");
    paletteInput.value = "";
    paletteIndex = 0;
    renderPalette();
    /* 电视从隐藏浮层里显示出来，先按真实高度把轨道中心对齐；
       tv3d 的循环发现尺寸变了会按新窗口高度重画屏幕纹理 */
    reelDraw();
    setTimeout(function () {
      if (!palette.hidden && !paletteClosing && !tvPromptOpen) paletteInput.focus();
    }, 0);
  }

  /* 中文输入法在拼写阶段会一路触发 input，那时框里是「haoxiangni」这种拼音串，
     直接重排会闪一遍空结果。合成结束再渲染一次就够。 */
  var composing = false;
  paletteInput.addEventListener("compositionstart", function () {
    composing = true;
  });
  paletteInput.addEventListener("compositionend", function () {
    composing = false;
    paletteIndex = 0;
    renderPaletteAnimated();
  });
  paletteInput.addEventListener("input", function (event) {
    if (composing || event.isComposing) return;
    paletteIndex = 0;
    renderPaletteAnimated();
  });

  paletteInput.addEventListener("keydown", function (event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (paletteMatches.length) {
        paletteIndex = (paletteIndex + 1) % paletteMatches.length;
        syncPaletteActive();
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (paletteMatches.length) {
        paletteIndex = (paletteIndex - 1 + paletteMatches.length) % paletteMatches.length;
        syncPaletteActive();
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (tvPromptOpen) {
        confirmTvPrompt();
        return;
      }
      var selected = paletteMatches[paletteIndex];
      if (selected) {
        copySong(selected.song);
        closePalette();
      }
    }
  });

  palette.addEventListener("keydown", function (event) {
    if (event.key === "Tab") trapPaletteTab(event);
  });

  if (tvPromptGo) tvPromptGo.addEventListener("click", confirmTvPrompt);
  if (tvPromptDismiss) {
    tvPromptDismiss.addEventListener("click", function () {
      hideTvPrompt(false);
      if (!palette.hidden && !paletteClosing) paletteInput.focus();
    });
  }
  window.addEventListener("resize", function () {
    if (tvPromptOpen) positionTvPrompt();
  }, { passive: true });

  palette.querySelector("[data-close]").addEventListener("click", closePalette);
  var openPaletteBtn = document.getElementById("openPaletteBtn");
  if (openPaletteBtn) openPaletteBtn.addEventListener("click", openPalette);

  search.addEventListener("compositionstart", function () {
    composing = true;
  });
  search.addEventListener("compositionend", function () {
    composing = false;
    render();
  });
  search.addEventListener("input", function (event) {
    if (composing || event.isComposing) return;
    render();
  });
  clear.addEventListener("click", function () {
    search.value = "";
    render();
    search.focus();
  });

  document.addEventListener("click", function (event) {
    dropdowns.forEach(function (dropdown) {
      if (!dropdown.root.contains(event.target)) dropdown.close();
    });
  });

  document.addEventListener("keydown", function (event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (palette.hidden) openPalette(); else closePalette();
      return;
    }
    if (event.key === "Escape") {
      if (!palette.hidden) {
        if (tvPromptOpen) {
          hideTvPrompt(false);
          if (!paletteClosing) paletteInput.focus();
        } else {
          closePalette();
        }
        return;
      }
      var openDropdown = dropdowns.filter(function (dropdown) { return dropdown.isOpen(); })[0];
      if (openDropdown) {
        openDropdown.close();
        return;
      }
      if (document.activeElement === search) {
        search.value = "";
        render();
        search.blur();
      }
    }
  });

  /* ---------- 主题 ----------
     四套皮肤：糖果粉（日间）/ 深夜 / 莱茵生命 / 心之怪盗。
     从"点亮/熄灭"换成单选菜单：四个状态用循环按钮点起来像抽奖，
     连点三下不知道会停在哪，也看不见还有哪些可选。 */
  /* THEME_KEY / THEMES / THEME_LABELS 与 localStorage 恢复已挪到文件顶部：
     舞台在前面就要根据主题决定穿哪套衣服，恢复太晚会挂成默认兔耳外套。
     深色皮肤才要压暗飘落粒子：白底小人放到黑底上会抢注意力 */
  var DARK_THEMES = { night: true, p5: true };

  var themeMenu = document.getElementById("themeMenu");
  var themeToggle = document.getElementById("themeToggle");
  var themePanel = document.getElementById("themePanel");
  var themeOptions = Array.prototype.slice.call(themePanel.querySelectorAll("[data-theme-value]"));
  var isTransitioning = false;

  function currentTheme() {
    var stored = root.getAttribute("data-theme");
    return THEMES.indexOf(stored) !== -1 ? stored : "light";
  }

  function syncTheme() {
    var theme = currentTheme();
    themeOptions.forEach(function (btn) {
      var on = btn.getAttribute("data-theme-value") === theme;
      btn.setAttribute("aria-checked", on ? "true" : "false");
      btn.classList.toggle("is-current", on);
    });
    themeToggle.setAttribute("aria-expanded", String(!themePanel.hidden));
    themeToggle.title = "切换主题（当前：" + THEME_LABELS[theme] + "）";
  }

  function applyTheme(name) {
    root.setAttribute("data-theme", name);
    window.localStorage.setItem(THEME_KEY, name);
    syncTheme();
    /* 这里刻意不碰 STAGE：皮肤只管配色，穿哪套由 goat 页的造型下拉说了算。 */
  }

  /* 传 rect 而不是元素：调用方要先收起菜单再换肤，收起来之后元素就没位置了 */
  function revealOrigin(rect) {
    if (!rect) rect = themeToggle.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      radius: Math.max(
        Math.hypot(rect.left, rect.top),
        Math.hypot(window.innerWidth - rect.left, rect.top),
        Math.hypot(rect.left, window.innerHeight - rect.top),
        Math.hypot(window.innerWidth - rect.left, window.innerHeight - rect.top)
      )
    };
  }

  function cleanupTransition() {
    root.classList.remove("theme-transitioning");
    root.style.removeProperty("--vt-x");
    root.style.removeProperty("--vt-y");
    root.style.removeProperty("--vt-radius");
    isTransitioning = false;
  }

  /* 换肤时那圈"从点到面"的扩散：起点用被点的那一项，
     视线从菜单走向整页，比从按钮中心炸开更连贯 */
  function switchTheme(name, originRect) {
    if (name === currentTheme()) return;
    if (isTransitioning) { applyTheme(name); return; }

    var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var canAnimate = typeof document.startViewTransition === "function" && !reduceMotion;

    if (!canAnimate) {
      applyTheme(name);
      return;
    }

    var origin = revealOrigin(originRect);
    root.style.setProperty("--vt-x", origin.x + "px");
    root.style.setProperty("--vt-y", origin.y + "px");
    root.style.setProperty("--vt-radius", origin.radius + "px");

    var transition;
    var applied = false;
    /* 换色只做一次：扩散回调、兜底定时器、失败分支三处都可能来叫它 */
    function commit() {
      if (applied) return;
      applied = true;
      applyTheme(name);
    }

    isTransitioning = true;
    root.classList.add("theme-transitioning");

    try {
      transition = document.startViewTransition(commit);
    } catch (error) {
      cleanupTransition();
      commit();
      return;
    }

    /* 兜底：扩散动画 400ms，640ms 还没收到 finished（后台标签页、内嵌框架里常见），
       就自己收尾。theme-transitioning 留在 html 上会让整页失去所有过渡，
       那比少一段换肤动画糟得多 */
    window.setTimeout(function () {
      commit();
      if (isTransitioning) cleanupTransition();
    }, 640);

    transition.ready.catch(function () {});
    transition.finished.then(
      cleanupTransition,
      function () {
        commit();
        cleanupTransition();
      }
    );
  }

  function openThemeMenu() {
    closeAllDropdowns();
    themePanel.hidden = false;
    themeMenu.classList.add("is-open");
    themeToggle.setAttribute("aria-expanded", "true");
    /* 打开就把焦点放到当前项：键盘用户 Tab 进来后上下键即可换肤 */
    var active = themePanel.querySelector(".theme-option.is-current") || themeOptions[0];
    if (active) active.focus();
  }

  function closeThemeMenu() {
    themePanel.hidden = true;
    themeMenu.classList.remove("is-open");
    themeToggle.setAttribute("aria-expanded", "false");
  }

  themeToggle.addEventListener("click", function () {
    if (themePanel.hidden) {
      openThemeMenu();
    } else closeThemeMenu();
  });

  themeOptions.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var next = btn.getAttribute("data-theme-value");
      /* 先量坐标、再收菜单、最后换肤：菜单在快照里就已经是收起状态，
         否则那层圆形扩散会从一张"还开着菜单"的旧快照里长出来，看着像残影 */
      var rect = btn.getBoundingClientRect();
      closeThemeMenu();
      switchTheme(next, rect);
      themeToggle.focus();
    });
  });

  /* 和筛选下拉共用"点空白处 / Esc 收起"，外层的 document 监听已经写好了 */
  dropdowns.push({
    root: themeMenu,
    close: closeThemeMenu,
    isOpen: function () { return !themePanel.hidden; }
  });

  /* 菜单里上下键移动、Home/End 跳到首尾，方向键在单选组里本来就是这么用的 */
  themePanel.addEventListener("keydown", function (event) {
    var index = themeOptions.indexOf(document.activeElement);
    if (index === -1) return;
    var next = -1;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = index + 1;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = themeOptions.length - 1;
    else return;
    event.preventDefault();
    themeOptions[(next + themeOptions.length) % themeOptions.length].focus();
  });

  syncTheme();


  /* ---------- 转场开关 ----------
     和主题按钮同一行，排在主题左边：主题是长期偏好，这个更接近临时开关。
     关掉后 setPage 走普通的 420ms 切换，素材也不再下载。 */
  var sceneToggle = document.getElementById("sceneToggle");

  function syncSceneToggle() {
    root.setAttribute("data-scene", sceneEnabled ? "on" : "off");
    sceneToggle.setAttribute("aria-pressed", sceneEnabled ? "true" : "false");
    sceneToggle.title = sceneEnabled ? "转场动画：已开启" : "转场动画：已关闭";
  }

  sceneToggle.addEventListener("click", function () {
    sceneEnabled = !sceneEnabled;
    window.localStorage.setItem(SCENE_PREF_KEY, sceneEnabled ? "on" : "off");
    syncSceneToggle();
    /* 关掉后别再为一个装饰去拉那 373KB。正在播的这场让它走完，
       此刻 pause 会把画面冻在半路，等定时器关层反而更难看 */
    if (!sceneEnabled && !sceneBusy && sceneVideo) {
      sceneVideo.preload = "none";
      try { sceneVideo.pause(); } catch (err) {}
    }
  });

  syncSceneToggle();

  function updateScrollUI() {
    var doc = document.documentElement;
    var range = doc.scrollHeight - doc.clientHeight;
    var ratio = range > 0 ? doc.scrollTop / range : 0;
    if (ratio < 0) ratio = 0;
    if (ratio > 1) ratio = 1;
    /* 进度条宽度和端点头像都读同一个变量，两者永远不会错位 */
    progress.style.setProperty("--p", (ratio * 100).toFixed(3) + "%");
    progress.classList.toggle("is-active", doc.scrollTop > 6);
    toTop.classList.toggle("is-visible", doc.scrollTop > window.innerHeight * 0.85);
  }

  toTop.addEventListener("click", function () {
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    toTop.blur();
  });

  /* 按钮落点：右侧空白带够宽就站进带子里、贴着卡片右边缘，否则退回右下角。
     贴卡片而不是飘在带子正中——带宽随窗口变，居中会让它在 1920 屏上离内容
     三百多像素，像走丢了。带子的边界和飘落粒子同源（[data-rail]）。 */
  function placeToTop() {
    var rail = document.querySelector(".view:not([hidden]) [data-rail]");
    var size = toTop.offsetWidth || 56;
    var gutter = rail ? document.documentElement.clientWidth - rail.getBoundingClientRect().right : 0;
    var gap = 28;      /* 与卡片的距离 */
    var edge = 14;     /* 与视口右边缘的最小距离 */
    var fits = gutter > size + gap + edge;
    toTop.classList.toggle("to-top--rail", fits);
    if (fits) {
      var offset = Math.max(edge, Math.round(gutter - size - gap));
      root.style.setProperty("--to-top-right", offset + "px");
    }
  }

  window.addEventListener("scroll", updateScrollUI, { passive: true });
  window.addEventListener("resize", updateScrollUI, { passive: true });
  window.addEventListener("resize", placeToTop, { passive: true });
  document.addEventListener("vsl:pagechange", placeToTop);
  updateScrollUI();

  render();
  /* 列表渲染完之后再定位：渲染前页面不够高、没有滚动条，
     量出来的视口宽度会比最终宽 15px，按钮会偏半格 */
  placeToTop();
  window.addEventListener("load", placeToTop);

  /* ============ 两侧空白区飘落的打 call ============
     画布铺满视口、z-index 0，main 用 z-index 1 把内容压在它上面，
     所以粒子可以画在任何位置，但只在卡片之外的空隙里看得见。
     可落带由 .board 的真实边界算出来，窄屏没有带就不启动。 */
  (function petalsFall() {
    var canvas = document.getElementById("petals");
    if (!canvas || !canvas.getContext) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    var pctx = canvas.getContext("2d");
    var img = new Image();
    var ready = false;
    img.onload = function () { ready = true; };
    img.src = "assets/memes/da-call.png";

    var vw = 0;
    var vh = 0;
    var bands = [];
    var drops = [];
    var rafId = 0;
    var lastTime = 0;
    var running = false;

    function rand(a, b) { return a + Math.random() * (b - a); }

    function makeDrop(initial) {
      var band = bands[Math.floor(Math.random() * bands.length)];
      var size = rand(26, 48);
      var baseX = rand(band[0] + size * 0.5 + 4, Math.max(band[0] + size * 0.5 + 5, band[1] - size * 0.5 - 4));
      return {
        band: band,
        size: size,
        baseX: baseX,
        x: baseX,
        /* 首屏直接铺满整条高度，否则开场要等好几秒才有东西掉下来 */
        y: initial ? rand(0, vh) : rand(-160, -size),
        vy: rand(14, 46),
        g: rand(16, 44),
        vx: rand(-13, 13),
        swayAmp: rand(5, 17),
        swayFreq: rand(0.22, 0.62),
        swayPhase: rand(0, Math.PI * 2),
        rot: rand(0, Math.PI * 2),
        spin: rand(-1.9, 1.9),
        alpha: rand(0.55, 0.9),
        t: 0
      };
    }

    function start() {
      if (running || !drops.length) return;
      running = true;
      lastTime = 0;
      rafId = requestAnimationFrame(frame);
    }

    function stop() {
      if (!running) return;
      running = false;
      cancelAnimationFrame(rafId);
    }

    function frame(now) {
      var dt = lastTime ? (now - lastTime) / 1000 : 0.016;
      lastTime = now;
      /* 切回标签页时 dt 会很大，钳住避免粒子瞬移 */
      if (dt > 0.05) dt = 0.05;
      step(dt);
      draw();
      rafId = requestAnimationFrame(frame);
    }

    function step(dt) {
      var floor = vh + 140;
      for (var i = 0; i < drops.length; i++) {
        var p = drops[i];
        p.t += dt;
        p.vy = Math.min(p.vy + p.g * dt, 170);
        p.y += p.vy * dt;
        p.baseX += p.vx * dt;
        /* 横向摆动叠在匀速漂移上，看起来像被空气托着，不是直直往下掉 */
        p.x = p.baseX + Math.sin(p.swayPhase + p.t * p.swayFreq * Math.PI * 2) * p.swayAmp;
        p.rot += p.spin * dt;

        /* 摆出带子就往回弹，避免飘到卡片上被切成两半 */
        var lo = p.band[0] + p.size * 0.5;
        var hi = p.band[1] - p.size * 0.5;
        if (p.baseX < lo) {
          p.baseX = lo;
          p.vx = Math.abs(p.vx);
        } else if (p.baseX > hi) {
          p.baseX = hi;
          p.vx = -Math.abs(p.vx);
        }

        if (p.y > floor) drops[i] = makeDrop(false);
      }
    }

    function draw() {
      pctx.clearRect(0, 0, vw, vh);
      if (!ready) return;
      /* 白底小人放到深色背景上对比度会翻倍，压一档免得抢注意力 */
      var dim = DARK_THEMES[document.documentElement.getAttribute("data-theme")] ? 0.6 : 1;
      for (var i = 0; i < drops.length; i++) {
        var p = drops[i];
        var a = p.alpha * dim;
        /* 顶部淡入、底部淡出，避免凭空出现或凭空消失 */
        if (p.y < p.size) a *= Math.max(0, (p.y + p.size) / (p.size * 2));
        if (p.y > vh - 100) a *= Math.max(0, (vh + 60 - p.y) / 160);
        if (a <= 0.01) continue;
        pctx.save();
        pctx.globalAlpha = a;
        pctx.translate(p.x, p.y);
        pctx.rotate(p.rot);
        pctx.drawImage(img, -p.size / 2, -p.size / 2, p.size, p.size);
        pctx.restore();
      }
    }

    function measure() {
      vw = window.innerWidth;
      vh = window.innerHeight;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      canvas.style.width = vw + "px";
      canvas.style.height = vh + "px";
      pctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      bands = [];
      /* 只认当前这一页的内容边界：歌单页的整面墙铺满视口，粒子带按搜索区边界留，
         其他页仍然用内容容器 */
      var rail = document.querySelector(".view:not([hidden]) [data-petal-rail]") ||
        document.querySelector(".view:not([hidden]) [data-rail]");
      if (rail) {
        var r = rail.getBoundingClientRect();
        if (r.left > 104) bands.push([0, r.left]);
        if (vw - r.right > 104) bands.push([r.right, vw]);
      }

      drops = [];
      if (!bands.length) {
        stop();
        pctx.clearRect(0, 0, vw, vh);
        return;
      }

      var wide = 0;
      for (var i = 0; i < bands.length; i++) wide += bands[i][1] - bands[i][0];
      var count = Math.min(24, Math.max(3, Math.round(wide / 38)));
      for (var j = 0; j < count; j++) drops.push(makeDrop(true));
      start();
    }

    document.addEventListener("vsl:idlechange", function (e) {
      if (e.detail.idle) stop();
      else if (!document.hidden) start();
    });

    document.addEventListener("vsl:pagechange", measure);

    var resizeTimer;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(measure, 180);
    });

    measure();
  })();

  /* ---------- Service Worker ----------
     把 shell 和姿势图留在本地，回访基本零网络。注册失败（无 SW、
     本地 file:// 打开、权限被拒）静默退回普通网络，不影响页面。 */
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    /* 不等 load：注册本身不占带宽，越早开始缓存越好；
       挂在 load 上在慢网络里偶尔会错过时机 */
    try {
      navigator.serviceWorker.register("./sw.js").catch(function () {});
    } catch (e) {}
  }
})();
