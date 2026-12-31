/* 每日日文 — 純前端，資料在 data/lessons/ */
(function () {
  "use strict";

  const TOPICS = {
    restaurant: "餐廳", hotel: "飯店", transit: "交通", konbini: "便利商店",
    sight: "景點", shopping: "購物", onsen: "溫泉", souvenir: "伴手禮", other: "其他"
  };
  const TAGS = { word: "單字", menu: "菜單", phrase: "句子", place: "地名" };
  const STORE_KEY = "jpdaily.v1";

  const $app = document.getElementById("app");
  let INDEX = null;            // data/lessons/index.json
  const LESSONS = {};          // id -> lesson json
  let ALL_LOADED = false;

  /* ---------- storage ---------- */
  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
  }
  const S = Object.assign({ words: {}, seen: {}, prefs: { furi: true, slow: false, voiceTip: false }, filter: {} }, load());
  S.prefs = Object.assign({ furi: true, slow: false, voiceTip: false }, S.prefs);
  // 課程以前用日期當 id，改成英文代稱後把舊紀錄搬過來，舊連結也還能開
  const OLD_IDS = {
    "2026-12-27": "restaurant-hoto-fudo", "2026-12-28": "hotel-gracery-shinjuku", "2026-12-29": "transit-kawaguchiko-redline",
    "2026-12-30": "konbini-lawson-kawaguchiko", "2026-12-31": "sight-sensoji", "2027-01-01": "shopping-donki-shibuya",
    "2027-01-02": "onsen-yurari", "2027-01-03": "souvenir-tokyo-gift-palette"
  };
  Object.keys(OLD_IDS).forEach(o => { if (S.seen[o]) { S.seen[OLD_IDS[o]] = true; delete S.seen[o]; } });
  ["vocab", "practice"].forEach(k => { const f = S.filter[k]; if (f && OLD_IDS[f.lesson]) f.lesson = OLD_IDS[f.lesson]; });
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* 空間滿了就算了 */ } }

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  // {漢字|かな} → ruby
  // 假名比漢字長時：兩個字以上就把漢字撐開到跟假名一樣寬（字和字之間平均拉開，前後不留空）；
  // 只有一個漢字時沒辦法拉開，就讓假名伸到旁邊的假名上方，真的放不下才在旁邊留位置
  const rubyOver = (base, rd) => [...base].length >= 2 ? 0 : Math.max(0, ([...rd].length * 0.55 - 1) / 2);
  function rubyTag(base, rd, roomL, roomR) {
    const n = [...base].length, w = [...rd].length * 0.55;
    if (n >= 2 && w > n + 0.05) return `<ruby class="spread" style="--rl:${[...rd].length};--bl:${n}">${esc(base)}<rt>${esc(rd)}</rt></ruby>`;
    const over = rubyOver(base, rd);
    const cap = r => Math.min(0.75, r == null ? 0.75 : r);
    const pl = Math.max(0, over - cap(roomL)), pr = Math.max(0, over - cap(roomR));
    const st = (pl > 0.01 || pr > 0.01) ? ` style="padding-left:${pl.toFixed(2)}em;padding-right:${pr.toFixed(2)}em"` : "";
    return `<ruby${st}>${esc(base)}<rt>${esc(rd)}</rt></ruby>`;
  }
  function furi(s) {
    const str = String(s == null ? "" : s);
    const re = /\{([^|{}]+)\|([^|{}]+)\}/g;
    const ms = [...str.matchAll(re)];
    let out = "", last = 0;
    // 兩組振假名之間隔幾個字：對方用不到的空間都可以用，兩邊都要用時各分一半
    const over = m => rubyOver(m[1], m[2]);
    const gap = (a, b, other) => { const g = [...str.slice(a.index + a[0].length, b.index)].length; return Math.max(g / 2, g - over(other)) + 0.1; }; // 假名字形兩側本來就有一點空白，緊貼時容許 0.1 字
    ms.forEach((m, i) => {
      const roomL = i > 0 ? gap(ms[i - 1], m, ms[i - 1]) : null;
      const roomR = i < ms.length - 1 ? gap(m, ms[i + 1], ms[i + 1]) : null;
      out += esc(str.slice(last, m.index)) + rubyTag(m[1], m[2], roomL, roomR);
      last = m.index + m[0].length;
    });
    return out + esc(str.slice(last));
  }
  function plain(s) { return String(s || "").replace(/\{([^|{}]+)\|([^|{}]+)\}/g, "$1"); }
  function reading(s) { return String(s || "").replace(/\{([^|{}]+)\|([^|{}]+)\}/g, "$2"); }
  function toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2200);
  }
  function shuffle(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function fmtMD(d) {
    const [, m, day] = String(d).split("-");
    return m ? `${Number(m)}月${Number(day)}日` : d;
  }
  function fmtDate(d) {
    const [y, m, day] = String(d).split("-");
    return y ? `${y}/${Number(m)}/${Number(day)}` : d;
  }

  /* ---------- speech (Web Speech API) ---------- */
  let jaVoice = null;
  function pickVoice() {
    if (!("speechSynthesis" in window)) return;
    const vs = speechSynthesis.getVoices().filter(v => /^ja(-|_|$)/i.test(v.lang));
    jaVoice = vs.find(v => /google/i.test(v.name)) || vs.find(v => v.localService) || vs[0] || null;
  }
  if ("speechSynthesis" in window) {
    pickVoice();
    speechSynthesis.onvoiceschanged = pickVoice;
  }
  let speakingBtn = null;
  function speak(text, btn) {
    if (!("speechSynthesis" in window)) { toast("這個瀏覽器不支援語音"); return; }
    speechSynthesis.cancel();
    if (speakingBtn) speakingBtn.classList.remove("speaking");
    speakingBtn = null;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ja-JP";
    if (jaVoice) u.voice = jaVoice;
    u.rate = S.prefs.slow ? 0.7 : 1.0;
    if (btn) {
      btn.classList.add("speaking"); speakingBtn = btn;
      u.onend = u.onerror = () => { btn.classList.remove("speaking"); if (speakingBtn === btn) speakingBtn = null; };
    }
    speechSynthesis.speak(u);
    if (!jaVoice && !speak._warned) {
      speak._warned = true;
      setTimeout(() => { if (!jaVoice) toast("找不到日文語音，請在手機的文字轉語音設定加裝日文"); }, 800);
    }
  }
  // 點日文就念：把要念的假名放在 data-say，語音一律唸假名讀音，地名才不會被唸錯
  function sayAttr(text) {
    return `data-say="${esc(reading(text))}" role="button" tabindex="0"`;
  }
  // 日文＋中文一組
  // 句子用 sent()：日文在上、中文在下；單字用 pair()：日文左、中文右
  function sent(jaHtml, sayText, zhText, extra) {
    return pair(jaHtml, sayText, zhText, extra).replace('<div class="pair">', '<div class="pair stack">');
  }
  // 單字的讀音做成振假名放在漢字上面：漢字的部分配上讀音，假名的部分照原樣
  const KANJI = /[\u3400-\u9fff\uf900-\ufaff々〆ヶ]/;
  function toHira(t) { return t.replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)); }
  function rubyWord(ja, kana) {
    ja = plain(ja || ""); kana = kana || "";
    if (!kana || !KANJI.test(ja)) return esc(ja);
    const runs = ja.match(/[\u3400-\u9fff\uf900-\ufaff々〆ヶ]+|[\u3041-\u3096\u30a1-\u30fa\u30fc]+|[^\u3400-\u9fff\uf900-\ufaff々〆ヶ\u3041-\u3096\u30a1-\u30fa\u30fc]+/g) || [];
    const kind = r => KANJI.test(r[0]) ? "k" : /[\u3041-\u3096\u30a1-\u30fa\u30fc]/.test(r[0]) ? "a" : "p";
    const reEsc = t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = "^" + runs.map(r => kind(r) === "k" ? "(.+?)" : kind(r) === "a" ? reEsc(toHira(r)) : "").join("") + "$";
    const m = new RegExp(pattern).exec(toHira(kana).replace(/[^\u3041-\u3096\u30fc]/g, ""));
    if (!m) return rubyTag(ja, kana, null, null);
    let g = 1;
    return runs.map(r => kind(r) === "k" ? rubyTag(r, m[g++], null, null) : esc(r)).join("");
  }
  function pair(jaHtml, sayText, zhText, extra) {
    return `<div class="pair"><div class="ja say" ${sayAttr(sayText)}>${jaHtml}</div><div class="zh">${esc(zhText || "")}</div>${extra || ""}</div>`;
  }
  // Google 地圖連結：有寫 map 就用，沒寫就用名稱＋地區搜尋
  function mapUrl(name, area, url) {
    if (url && /^https:\/\/(www\.)?google\.[a-z.]+\/maps|^https:\/\/maps\.app\.goo\.gl\//.test(url)) return url;
    const q = [plain(name), area || ""].join(" ").trim();
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
  }
  function mapLink(name, area, url) {
    return `<a class="map-pill" href="${esc(mapUrl(name, area, url))}" target="_blank" rel="noopener" aria-label="在 Google 地圖打開" title="在 Google 地圖打開">${icon("location_on")}</a>`;
  }

  /* ---------- data ---------- */
  async function getJSON(url) {
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(url + " " + r.status);
    return r.json();
  }
  async function loadIndex() {
    if (!INDEX) {
      INDEX = await getJSON("data/lessons/index.json"); // 照 index.json 的順序，不排日期
    }
    return INDEX;
  }
  async function loadLesson(id) {
    if (LESSONS[id]) return LESSONS[id];
    await loadIndex();
    const meta = INDEX.lessons.find(l => l.id === id);
    if (!meta) throw new Error("找不到這一課");
    LESSONS[id] = await getJSON(meta.file);
    return LESSONS[id];
  }
  async function loadAll() {
    await loadIndex();
    if (!ALL_LOADED) {
      await Promise.all(INDEX.lessons.map(l => loadLesson(l.id).catch(() => null)));
      ALL_LOADED = true;
    }
    return INDEX.lessons.map(l => LESSONS[l.id]).filter(Boolean);
  }
  // 把所有課的單字合併成一張表；同一個字（寫法＋讀音）只留一筆，記下出現在哪幾課
  function buildVocab(lessons) {
    const map = new Map();
    lessons.forEach(L => {
      (L.vocab || []).forEach(v => {
        const key = plain(v.ja) + "|" + (v.kana || "");
        if (!map.has(key)) {
          map.set(key, Object.assign({}, v, { key, lessons: [L.id], topics: [L.topic], areas: L.area ? [L.area] : [] }));
        } else {
          const w = map.get(key);
          if (!w.lessons.includes(L.id)) w.lessons.push(L.id);
          if (!w.topics.includes(L.topic)) w.topics.push(L.topic);
          if (L.area && !w.areas.includes(L.area)) w.areas.push(L.area);
        }
      });
    });
    return Array.from(map.values()); // 照課程順序
  }
  function filterVocab(words, f) {
    const q = (f.q || "").trim().toLowerCase();
    return words.filter(w =>
      (!f.tag || w.tag === f.tag) &&
      (!f.topic || w.topics.includes(f.topic)) &&
      (!f.lesson || w.lessons.includes(f.lesson)) &&
      (!f.area || w.areas.includes(f.area)) &&
      (!f.weak || weakness(w) > 1.2) &&
      (!q || [plain(w.ja), w.kana, w.zh].join(" ").toLowerCase().includes(q))
    );
  }

  /* ---------- memory / weighting ---------- */
  function stat(w) { return S.words[w.key] || { r: 0, x: 0, last: 0 }; }
  function weakness(w) {
    const s = stat(w);
    if (!s.r && !s.x) return 1.5;                 // 還沒練過
    return Math.max(0.25, 1 + s.x * 1.5 - s.r * 0.6);
  }
  function record(w, ok) {
    const s = stat(w);
    if (ok) s.r++; else s.x++;
    s.last = Date.now();
    S.words[w.key] = s; save();
  }
  function pickWeighted(words, n) {
    const pool = words.slice(), out = [];
    while (out.length < n && pool.length) {
      const total = pool.reduce((t, w) => t + weakness(w), 0);
      let r = Math.random() * total, i = 0;
      for (; i < pool.length; i++) { r -= weakness(pool[i]); if (r <= 0) break; }
      out.push(pool.splice(Math.min(i, pool.length - 1), 1)[0]);
    }
    return out;
  }

  /* ---------- shared UI ---------- */
  // Material Symbols Rounded 圖示
  function icon(name, cls) { return `<span class="msr${cls ? " " + cls : ""}" aria-hidden="true">${name}</span>`; }
  // 吉祥物：蛋＝主角（問候、空白頁）、花生＝練習、愛心＝鼓勵、雲朵＝回顧、設定、載入、明天見
  const MASCOTS = {
    egg: { file: "img/mascots/egg.webp", name: "蛋蛋" },
    peanut: { file: "img/mascots/peanut.webp", name: "花生" },
    heart: { file: "img/mascots/heart.webp", name: "愛心" },
    cloud: { file: "img/mascots/cloud.webp", name: "雲朵" }
  };
  const MASCOT_ORDER = ["egg", "peanut", "heart", "cloud"];
  function mascot(key, cls, alt) {
    const m = MASCOTS[key];
    return `<img class="mascot ${key}${cls ? " " + cls : ""}" src="${m.file}" alt="${esc(alt == null ? "" : alt)}" ${alt ? "" : 'aria-hidden="true"'} draggable="false" loading="lazy">`;
  }
  // 量出內容右緣到「看得到的視窗右緣」的距離，讓探頭吉祥物的切口剛好貼齊（不受捲軸、開發者工具影響）
  function setEdge() {
    const main = document.querySelector("main"); if (!main) return;
    const vw = document.documentElement.clientWidth;
    const pad = parseFloat(getComputedStyle(main).paddingRight) || 0;
    const edge = Math.max(0, vw - main.getBoundingClientRect().right) + pad;
    document.documentElement.style.setProperty("--edge", Math.floor(edge * 100) / 100 + "px"); // 剛好貼齊螢幕邊，多 1px 就會左右滑
    const top = document.querySelector(".top");
    if (top) document.documentElement.style.setProperty("--top-h", top.offsetHeight + "px");
    const nav = document.querySelector(".tabs");
    if (nav) document.documentElement.style.setProperty("--nav-h", nav.offsetHeight + "px");
  }
  window.addEventListener("resize", setEdge);
  // 分頁列黏在頂部時才換成實色底（平常跟著頁面背景）
  function markStuck() {
    const seg = document.querySelector(".seg-wrap"); if (!seg) return;
    const topH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--top-h")) || 56;
    seg.classList.toggle("stuck", seg.getBoundingClientRect().top <= topH + 1 && window.scrollY > 0);
  }
  window.addEventListener("scroll", markStuck, { passive: true });
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(setEdge).observe(document.documentElement);
  setEdge();
  function mascotFor(d) {
    d = d || new Date(); const day = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    return MASCOT_ORDER[day % 4];
  }
  function todaysMascot() { return mascotFor(new Date()); }
  function dateOf(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || ""));
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  }
  function emptyState(text, key) {
    return `<div class="empty-state">${mascot(key || "egg", "breathe")}<p>${esc(text)}</p></div>`;
  }
  // 答對：愛心跳一下；答錯：花生歪頭（從右下角冒出來一下）
  function react(ok) {
    let el = document.getElementById("reaction");
    if (!el) { el = document.createElement("div"); el.id = "reaction"; el.setAttribute("aria-hidden", "true"); document.body.appendChild(el); }
    el.className = ""; el.innerHTML = mascot(ok ? "heart" : "peanut", ok ? "hop" : "tilt") + `<span class="bubble-say">${ok ? "答對了！" : "再想想～"}</span>`;
    void el.offsetWidth; el.className = "show " + (ok ? "good" : "oops");
    clearTimeout(react._t); react._t = setTimeout(() => { el.className = ""; }, ok ? 1300 : 1700);
  }
  function doneCard(title, sub) {
    return `<section class="card done-card"><div class="done-row">${MASCOT_ORDER.map((k, i) => `<span style="--d:${i * 0.12}s">${mascot(k, "hop-in")}</span>`).join("")}</div>
      <h2 class="done-title">${esc(title)}</h2><p class="sub">${esc(sub)}</p></section>`;
  }
  const TOPIC_ICONS = { restaurant: "restaurant", hotel: "hotel", transit: "train", konbini: "storefront", sight: "photo_camera", shopping: "shopping_bag", onsen: "hot_tub", souvenir: "redeem", other: "explore" };
  const TAG_ORDER = ["word", "menu", "phrase", "place"];

  // 顯示設定面板（振假名／慢速語音／遮中文）
  function sheetHTML() {
    const sw = (key, label, desc, on) => `<button class="switch-row" role="switch" aria-checked="${on}" data-pref="${key}">
      <span class="sw-text"><b>${label}</b><span>${desc}</span></span><span class="sw" aria-hidden="true"></span></button>`;
    return `<div class="sheet-handle"></div><div class="sheet-head">${mascot("cloud", "breathe")}<h2>顯示設定</h2></div>
      ${sw("furi", "振假名", "漢字上面顯示讀音", S.prefs.furi)}
      ${sw("slow", "慢速語音", "點日文時念慢一點", S.prefs.slow)}
      ${sw("hidezh", "遮中文", "先遮住中文，點一下再看", document.body.classList.contains("hide-zh"))}
      <p class="hint">${icon("info", "sm")} 點任何日文就會念出來。語音是手機或瀏覽器內建的合成語音，不是真人錄音。</p>
      <button class="btn primary block" data-act="closeSheet">完成</button>`;
  }
  function openSheet() {
    const sh = document.getElementById("sheet");
    sh.querySelector(".sheet-panel").innerHTML = sheetHTML();
    sh.hidden = false; requestAnimationFrame(() => sh.classList.add("open"));
  }
  function closeSheet() {
    const sh = document.getElementById("sheet");
    sh.classList.remove("open"); setTimeout(() => { sh.hidden = true; }, 200);
  }
  function voiceTip() {
    if (S.prefs.voiceTip) return "";
    return `<div class="tip-row" id="voiceTip">${icon("touch_app")}<span>點任何日文句子或單字就會念出來。右上角 ${icon("tune", "sm")} 可以開振假名、慢速語音和遮中文。</span>
      <button class="icon-btn sm" data-act="dismissTip" aria-label="知道了">${icon("close")}</button></div>`;
  }
  function applyPrefs() { document.body.classList.toggle("no-furi", !S.prefs.furi); }
  function setTab(name) {
    document.querySelectorAll(".tabs a").forEach(a => {
      const on = a.dataset.tab === name;
      a.classList.toggle("on", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }
  function factIcon(zh) {
    if (/營業|時間|休/.test(zh)) return "schedule";
    if (/現金|刷卡|円|付款|價/.test(zh)) return "payments";
    if (/地址|站|走路|分鐘/.test(zh)) return "pin_drop";
    if (/訂位|排隊/.test(zh)) return "group";
    return "info";
  }

  /* ---------- lesson view ---------- */
  const LESSON_TABS = [
    { id: "intro", name: "介紹", icon: "storefront" },
    { id: "talk", name: "對話", icon: "forum" },
    { id: "words", name: "單字", icon: "menu_book" },
    { id: "grammar", name: "文法", icon: "school" },
    { id: "quiz", name: "測驗", icon: "quiz" }
  ];
  let lessonTab = "intro";
  function lessonHTML(L, isToday) {
    const p = L.place || {};
    const T = {};

    // 標題：直接放在背景上（日期＋主題＋吉祥物探頭），今日頁和回顧進來的課都一樣
    const mk = todaysMascot();
    const meta = ((INDEX && INDEX.lessons) || []).find(x => x.id === L.id) || {};
    const done = dateOf(meta.completed);
    let hero = `<section class="today-head"><div class="head-main"><div class="head-text">
        <p class="today-date"><span class="topic">${icon(TOPIC_ICONS[L.topic] || "explore", "sm")}${esc(TOPICS[L.topic] || L.topic)}</span>${L.area ? `<span class="dot" aria-hidden="true">·</span><span class="area">${esc(L.area)}</span>` : ""}${done ? `<span class="dot" aria-hidden="true">·</span><span class="done-on">${icon("check_circle", "sm")}完成於 ${done.getMonth() + 1}月${done.getDate()}日</span>` : ""}</p>
        <h1>${esc(L.title)}</h1>${L.subtitle ? `<p class="sub">${esc(L.subtitle)}</p>` : ""}</div>
        <div class="peek"><img class="mascot wave ${mk}" src="img/mascots/wave-${mk}.webp" alt="${esc(MASCOTS[mk].name)}在揮手" draggable="false"></div></div>`;
    if (p.name) {
      hero += `<div class="hero-place"><span class="jp say place-name" ${sayAttr(p.name)}>${furi(p.name)}</span>
        <a class="map-pill" href="${esc(mapUrl(p.name, p.area, p.map))}" target="_blank" rel="noopener" aria-label="在 Google 地圖打開" title="在 Google 地圖打開">${icon("location_on")}</a></div>`;
    }
    hero += `</section>`;

    // 介紹
    let h = "";
    if (L.intro && L.intro.length) {
      h += `<section class="card"><h2>${icon("auto_stories")}介紹</h2><div class="intro">` + L.intro.map(x => sent(furi(x.ja), x.ja, x.zh)).join("") + `</div></section>`;
    }
    if (L.menu && L.menu.items && L.menu.items.length) {
      h += `<section class="card"><h2>${icon("restaurant_menu")}${esc(L.menu.title || "菜單")}</h2>
        <div class="menu">` + L.menu.items.map((it, i, arr) => (it.group && (i === 0 || arr[i - 1].group !== it.group) ? `<h3 class="menu-group">${esc(it.group)}</h3>` : "") + `<div class="menu-row">${pair(furi(it.ja), it.ja, it.zh)}</div>`).join("") + `</div></section>`;
    }
    if (L.places && L.places.length) {
      h += `<section class="row-section"><div class="row-head"><h2>${icon("location_on")}今日地名</h2></div><div class="hscroll">` + L.places.map(pl => `<article class="card place-card">
        <div class="say place-say" ${sayAttr(pl.kana)}><span class="pl-ja">${rubyWord(pl.ja, pl.kana)}</span></div>
        <div class="zh">${esc(pl.zh || "")}</div>
        <div class="divider"></div>
        <div class="tip">${esc(pl.tip || "")}</div>
        ${mapLink(pl.ja, "", pl.map)}</article>`).join("") + `</div></section>`;
    }
    // 實用資訊和資料來源放在最下面的同一張卡片
    let info = "";
    if (p.facts && p.facts.length) {
      info += `<details class="acc"><summary><h2>${icon("info")}實用資訊</h2>${icon("expand_more", "chev")}</summary>
        <ul class="facts">` + p.facts.map(f => `<li>${icon(factIcon(f.zh))}<div><div>${esc(f.zh)}</div><div class="checked">${esc(f.checked ? "查於 " + fmtDate(f.checked) : "")}${f.sourceNote ? "・" + esc(f.sourceNote) : ""}</div></div></li>`).join("") + `</ul>
        ${p.caution ? `<p class="warn">${icon("warning", "sm")} ${esc(p.caution)}</p>` : ""}</details>`;
    }
    if (L.sources && L.sources.length) {
      info += `<details class="acc"><summary><h2>${icon("link")}資料來源</h2>${icon("expand_more", "chev")}</summary><ul class="sources">` +
        L.sources.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>${x.checked ? ` <span class="checked">查於 ${esc(fmtDate(x.checked))}</span>` : ""}</li>`).join("") +
        `</ul><p class="hint">店家資訊和營業時間會變動，出發前請再確認一次。</p></details>`;
    }
    if (info) h += `<section class="card info-card">${info}</section>`;
    T.intro = h;

    // 對話
    h = "";
    (L.dialogues || []).forEach(d => {
      h += `<section class="card"><h2>${icon("forum")}${esc(d.title)}</h2>${d.scene ? `<p class="sub">${esc(d.scene)}</p>` : ""}` +
        d.lines.map(ln => `<div class="line ${ln.who === "me" ? "me" : ""}"><div class="who">${ln.who === "me" ? "你" : esc(d.staff || "店員")}</div>
          <div class="bubble">${sent(furi(ln.ja), ln.ja, ln.zh, ln.note ? `<div class="note">${icon("lightbulb", "sm")} ${esc(ln.note)}</div>` : "")}</div></div>`).join("") +
        `</section>`;
    });
    if (L.phrases && L.phrases.length) {
      h += `<section class="card"><h2>${icon("chat_bubble")}現在日本人真的會這樣說</h2>` + L.phrases.map(ph => `<div class="item">${sent(furi(ph.ja), ph.ja, ph.zh, ph.note ? `<div class="hint">${esc(ph.note)}</div>` : "")}</div>`).join("") + `</section>`;
    }
    T.talk = h;

    // 單字（分組）
    h = "";
    if (L.vocab && L.vocab.length) {
      h += `<a class="btn primary block" href="#/practice?lesson=${encodeURIComponent(L.id)}">${icon("style")}練習這課的 ${L.vocab.length} 個字</a>`;
      TAG_ORDER.concat(Object.keys(TAGS).filter(t => !TAG_ORDER.includes(t))).forEach(t => {
        const g = L.vocab.filter(v => (v.tag || "word") === t);
        if (g.length) h += `<section class="card"><h2>${esc(TAGS[t] || t)}<span class="count">${g.length}</span></h2>${g.map(vocabRow).join("")}</section>`;
      });
    }
    T.words = h;

    // 文法：這課用到的文法、成對易混的字；敬語多的課另有一塊尊敬語／謙讓語
    h = "";
    const G = L.grammar || {};
    (G.items || []).forEach(g => {
      h += `<section class="card grammar"><h2>${icon("school")}<span>${furi(g.title)}</span></h2>` +
        (g.point ? `<p class="g-point">${furi(g.point)}</p>` : "") +
        ((g.rows && g.rows.length) ? `<div class="g-rows">` + g.rows.map(r => `<div class="g-row">${pair(furi(r.ja), r.say || r.ja, r.zh)}</div>`).join("") + `</div>` : "") +
        (g.explain ? `<div class="g-explain">${(Array.isArray(g.explain) ? g.explain : [g.explain]).map(t => `<p>${furi(t)}</p>`).join("")}</div>` : "") +
        ((g.examples && g.examples.length) ? `<div class="g-ex"><h3>例句</h3>` + g.examples.map(e => `<div class="item">${sent(furi(e.ja), e.ja, e.zh, e.note ? `<div class="hint">${furi(e.note)}</div>` : "")}</div>`).join("") + `</div>` : "") +
        (g.tip ? `<div class="g-tip">${icon("lightbulb", "sm")}<span>${furi(g.tip)}</span></div>` : "") +
        `</section>`;
    });
    if (G.keigo) {
      const K = G.keigo;
      // 每句一張同底色的卡：對象標籤 → 「敬語」「一般說法」兩列同格式方便上下比較 → 中文意思 → 解說
      const krow = (lab, cls, ja) => `<div class="k-row ${cls}"><span class="k-lab">${lab}</span><span class="k-jp say" ${sayAttr(ja)}>${furi(ja)}</span></div>`;
      const grp = (title, sub, list) => (list && list.length) ? `<h3 class="k-h">${esc(title)}<span>${esc(sub)}</span></h3>` + list.map(k => `<div class="k-item">
          ${k.who ? `<div class="k-who">${icon("record_voice_over", "sm")}${esc(k.who)}</div>` : ""}
          <div class="k-pair">${krow("敬語", "k-polite", k.ja)}${k.plain ? krow("一般說法", "k-casual", k.plain) : ""}</div>
          <div class="k-zh zh">${esc(k.zh || "")}</div>
          ${k.note ? `<div class="k-note">${icon("lightbulb", "sm")}<span>${furi(k.note)}</span></div>` : ""}</div>`).join("") : "";
      h += `<section class="card grammar keigo"><h2>${icon("workspace_premium")}敬語</h2>` +
        (K.intro ? `<p class="g-point">${furi(K.intro)}</p>` : "") +
        grp("尊敬語", "抬高對方的動作", K.sonkei) + grp("謙讓語", "放低自己的動作", K.kenjo) + grp("丁寧語・其他", "", K.teinei) +
        `</section>`;
    }
    T.grammar = h;

    // 測驗
    h = "";
    if (L.practice && L.practice.length) {
      h += `<section class="card"><h2>${icon("quiz")}小測驗</h2>` + L.practice.map((q, qi) => `<div class="quiz-q" data-q="${qi}"><div class="q">${qi + 1}. ${furi(q.q)}</div>
        <div class="choices">` + q.choices.map((c, ci) => `<button class="choice" data-qi="${qi}" data-ci="${ci}">${furi(c)}</button>`).join("") +
        `</div><div class="explain" hidden></div></div>`).join("") + `</section>`;
    }
    T.quiz = h;

    const tabs = LESSON_TABS.filter(t => T[t.id]);
    if (!tabs.some(t => t.id === lessonTab)) lessonTab = tabs.length ? tabs[0].id : "intro";
    $app._steps = tabs.map(t => t.id);
    return hero + voiceTip() +
      
      tabs.map(t => `<div class="panel" data-panel="${t.id}" ${t.id === lessonTab ? "" : "hidden"}>${T[t.id]}</div>`).join("");
  }
  // 一步一步：上方分段進度＋「2 / 5 對話」，下方固定的「上一步／下一步」
  // 最上方那排：左邊返回、中間「2 / 5 對話」和分段進度
  function stepHeadHTML(tabs) {
    const i = Math.max(0, tabs.findIndex(t => t.id === lessonTab));
    const today = $app._stepsToday;
    const back = today
      ? `<a class="icon-btn ghost top-btn step-back" href="#/lessons" aria-label="到回顧列表">${icon("history")}</a>`
      : `<a class="icon-btn ghost top-btn step-back" href="#/lessons" aria-label="回到回顧">${icon("arrow_back")}</a>`;
    return back + `<div class="step-mid"><div class="step-label"><b>${i + 1} / ${tabs.length}</b>${tabs[i].name}</div>` +
      `<div class="steps" role="tablist" aria-label="課程步驟">` + tabs.map((t, k) => `<button class="step ${k < i ? "past" : ""}" role="tab" data-ltab="${t.id}" aria-selected="${k === i}" aria-label="${t.name}"></button>`).join("") + `</div></div>`;
  }
  function stepBarHTML(isToday) {
    const tabs = LESSON_TABS.filter(t => ($app._steps || []).includes(t.id));
    if (!tabs.length) return "";
    const i = Math.max(0, tabs.findIndex(t => t.id === lessonTab));
    const prev = tabs[i - 1], next = tabs[i + 1];
    const back = prev ? `<button class="btn tonal step-prev" data-ltab="${prev.id}">${icon("chevron_left")}上一步</button>` : `<span class="step-prev"></span>`;
    let fwd;
    if (next) fwd = `<button class="btn primary step-next" data-ltab="${next.id}">下一步：${next.name}${icon("chevron_right")}</button>`;
    else if (isToday) fwd = `<button class="btn primary step-next" data-act="finishLesson">${icon("check")}看完這課了</button>`;
    else fwd = `<a class="btn primary step-next" href="#/lessons">${icon("check")}回到回顧</a>`;
    return back + fwd;
  }
  function refreshSteps() {
    const tabs = LESSON_TABS.filter(t => ($app._steps || []).includes(t.id));
    const head = document.getElementById("topSteps");
    if (head) { head.innerHTML = tabs.length ? stepHeadHTML(tabs) : ""; head.hidden = !tabs.length; }
    const bar = document.getElementById("stepBar"); if (bar) bar.innerHTML = stepBarHTML(bar.dataset.today === "1");
    // 單字表、練習按鈕和上一課／下一課只在最後一步出現（課程頁沒有底部導覽）
    const notLast = tabs.length > 0 && lessonTab !== tabs[tabs.length - 1].id;
    document.querySelectorAll("[data-last-only]").forEach(el => { el.hidden = notLast; });
  }
  function vocabRow(w) {
    // 單字在左、意思在右同一列（左欄固定比例，各列對齊）；例句在下面
    const word = `<span class="w">${rubyWord(w.ja, w.kana)}</span>`;
    return `<div class="vocab-item">
      <div class="v-head"><div class="v-word say" ${sayAttr(w.kana || w.ja)}>${word}</div>
        <div class="v-mean zh">${esc(w.zh)}</div></div>
      ${w.ex ? `<div class="v-ex"><div class="ja say" ${sayAttr(w.ex)}>${furi(w.ex)}</div><div class="zh">${esc(w.exZh || "")}</div></div>` : ""}
    </div>`;
  }

  async function viewToday() {
    setTab("today");
    const idx = await loadIndex();
    if (!idx.lessons.length) { $app.innerHTML = emptyState("還沒有課程，之後再來看看吧！", "egg"); return; }
    // 今日＝第一個還沒完成的課
    const cur = idx.lessons.find(l => !l.completed);
    if (!cur) { $app.innerHTML = emptyState("目前的課都學完了！新的課加進來就會出現在這裡。", "heart"); return; }
    await viewLesson(cur.id, true);
  }
  async function viewLesson(id, isToday) {
    setTab(isToday ? "today" : "lessons");
    const L = await loadLesson(id);
    S.seen[id] = true; save();
    const idx = await loadIndex();
    const i = idx.lessons.findIndex(l => l.id === id);
    const prev = idx.lessons[i - 1], next = idx.lessons[i + 1];
    if (!$app._lesson || $app._lesson.id !== id) lessonTab = "intro";
    const bye = isToday ? `<div class="see-you">${mascot("cloud", "breathe")}<div><b class="say jp" ${sayAttr("またあした")}>またあした！</b><span>學完這課跟我說，下次就換下一課。</span></div></div>` : "";
    $app._stepsToday = !!isToday;
    const body = lessonHTML(L, isToday);
    // 最後一步的層次：主要動作在底部那顆（看完這課了／回到回顧），
    // 次要是一顆「練習這課的單字」，其他（單字表、上一課、下一課）都是文字連結
    $app.innerHTML = body + `<div class="more-links" data-last-only>
        ${L.vocab && L.vocab.length ? `<a class="btn tonal block" href="#/practice?lesson=${encodeURIComponent(L.id)}">${icon("style")}練習這課的單字</a>` : ""}
        <div class="text-links">
          ${prev ? `<a href="#/lesson/${encodeURIComponent(prev.id)}">${icon("chevron_left", "sm")}上一課</a>` : "<span></span>"}
          <a href="#/vocab">${icon("menu_book", "sm")}單字表</a>
          ${next ? `<a href="#/lesson/${encodeURIComponent(next.id)}">下一課${icon("chevron_right", "sm")}</a>` : "<span></span>"}
        </div></div>` +
      `<div class="step-bar" id="stepBar" data-today="${isToday ? "1" : "0"}">${stepBarHTML(isToday)}</div>`;
    $app._bye = bye;
    document.body.classList.add("has-steps");
    $app._lesson = L;
    refreshSteps();
    window.scrollTo(0, 0);
  }

  /* ---------- lessons list ---------- */
  // 課裡出現過的地區，照第一次出現的順序
  function areasOf(lessons) {
    const out = [];
    lessons.forEach(l => { if (l.area && !out.includes(l.area)) out.push(l.area); });
    return out;
  }
  async function viewLessons() {
    setTab("lessons");
    const idx = await loadIndex();
    const f = S.filter.lessonTopic || "";
    const areas = areasOf(idx.lessons);
    let fa = S.filter.lessonArea || "";
    if (areas.length < 2 || !areas.includes(fa)) fa = "";
    const list = idx.lessons.filter(l => (!f || l.topic === f) && (!fa || l.area === fa));
    const topics = Array.from(new Set(idx.lessons.map(l => l.topic)));
    $app.innerHTML = `<div class="page-head with-mascot"><div><h1>回顧</h1></div>${mascot("cloud", "breathe head-mascot")}</div>
      <div class="chips"><button class="chip ${!f ? "on" : ""}" data-ltopic="">全部</button>${topics.map(t => `<button class="chip ${f === t ? "on" : ""}" data-ltopic="${esc(t)}">${esc(TOPICS[t] || t)}</button>`).join("")}</div>` +
      (areas.length > 1 ? `<div class="filter-row"><label class="pick pick-area">${icon("location_on", "sm pick-ico")}<select data-larea aria-label="地區"><option value="">全部地區</option>${areas.map(a => `<option value="${esc(a)}" ${fa === a ? "selected" : ""}>${esc(a)}</option>`).join("")}</select>${icon("expand_more", "sm pick-chev")}</label></div>` : "") +
      (list.length ? list.map(l => `<a class="card lesson-link" href="#/lesson/${encodeURIComponent(l.id)}">
        <span class="date-pill topic-tile">${icon(TOPIC_ICONS[l.topic] || "explore")}<span>${esc(TOPICS[l.topic] || l.topic)}</span></span>
        <span class="body"><span class="date">${l.area ? `<span class="ar">${icon("location_on", "sm")}${esc(l.area)}</span>` : ""}${l.completed ? `<span class="dot" aria-hidden="true">·</span><span class="done-on">完成於 ${esc(fmtMD(l.completed))}</span>` : ""}${S.seen[l.id] ? "" : ` <b class="unread">未讀</b>`}</span>
        <span class="t">${esc(l.title)}</span>${l.place ? `<span class="sub jp">${esc(plain(l.place))}</span>` : ""}</span>${icon("chevron_right", "chev")}</a>`).join("") : emptyState("這裡還沒有課。", "egg"));
  }

  /* ---------- vocab list ---------- */
  function filterBar(words, f, lessons) {
    delete f.topic; delete f.weak; // 主題和「常錯的」篩選已拿掉，避免舊設定在看不到的地方繼續篩選
    const byDate = lessons; // 照課程順序
    if (f.lesson && !lessons.some(l => l.id === f.lesson)) delete f.lesson;
    const areas = areasOf(lessons);
    if (areas.length < 2 || !areas.includes(f.area)) delete f.area; // 只有一個地區時不顯示，也不篩
    // 課別、類型（和地區）下拉選單放同一排
    return `<div class="filter-row">
      <label class="pick pick-lesson">${icon("event_note", "sm pick-ico")}<select data-f="lesson" aria-label="課別"><option value="">全部課程</option>${byDate.map(l => `<option value="${esc(l.id)}" ${f.lesson === l.id ? "selected" : ""}>${esc(TOPICS[l.topic] || l.topic)}・${esc(l.title)}</option>`).join("")}</select>${icon("expand_more", "sm pick-chev")}</label>
      <label class="pick pick-type">${icon("category", "sm pick-ico")}<select data-f="tag" aria-label="類型"><option value="">全部類型</option>${Object.keys(TAGS).map(t => `<option value="${t}" ${f.tag === t ? "selected" : ""}>${TAGS[t]}</option>`).join("")}</select>${icon("expand_more", "sm pick-chev")}</label>
      ${areas.length > 1 ? `<label class="pick pick-area">${icon("location_on", "sm pick-ico")}<select data-f="area" aria-label="地區"><option value="">全部地區</option>${areas.map(a => `<option value="${esc(a)}" ${f.area === a ? "selected" : ""}>${esc(a)}</option>`).join("")}</select>${icon("expand_more", "sm pick-chev")}</label>` : ""}
    </div>`;
  }
  let searchOpen = false;
  async function viewVocab() {
    setTab("vocab");
    const lessons = await loadAll();
    const words = buildVocab(lessons);
    const f = S.filter.vocab || (S.filter.vocab = {});
    const list = filterVocab(words, f);
    const showSearch = searchOpen || !!f.q;
    $app.innerHTML = `<div class="page-head tools-head"><h1>單字表<span class="head-count">${list.length}</span></h1>
        <div class="head-actions"><button class="icon-btn ghost ${showSearch ? "on" : ""}" data-act="toggleSearch" aria-label="搜尋" aria-expanded="${showSearch}">${icon("search")}</button>
          <details class="pop-menu"><summary class="icon-btn ghost" aria-label="更多">${icon("more_horiz")}</summary>
            <div class="pop"><button data-act="csv">${icon("download", "sm")}匯出 CSV</button><button data-act="copyQuizlet">${icon("content_copy", "sm")}複製給 Quizlet</button></div></details></div></div>
      ${showSearch ? `<label class="search-box">${icon("search")}<input class="search" type="search" placeholder="搜尋日文、假名或中文" aria-label="搜尋單字" value="${esc(f.q || "")}" data-f="q"><button class="icon-btn sm" data-act="closeSearch" aria-label="關閉搜尋">${icon("close")}</button></label>` : ""}
      ${filterBar(words, f, lessons)}
      <section class="card">${list.length ? list.map(vocabRow).join("") : emptyState("沒有符合的字，換個關鍵字試試。", "egg")}</section>
      ${list.length ? `<a class="btn primary block" href="#/practice?from=vocab">${icon("style")}用這 ${list.length} 個字練習</a>` : ""}`;
    $app._words = list;
  }

  /* ---------- export ---------- */
  function csvCell(s) { s = String(s == null ? "" : s); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
  function exportCSV(list) {
    const rows = [["term", "definition", "reading", "tag", "example", "lessons"]].concat(
      list.map(w => [plain(w.ja), `${w.kana ? w.kana + "｜" : ""}${w.zh}`, w.kana || "", TAGS[w.tag] || w.tag || "", plain(w.ex || ""), w.lessons.join(" ")]));
    const csv = "\ufeff" + rows.map(r => r.map(csvCell).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "jp-vocab.csv"; document.body.appendChild(a); a.click(); a.remove();
    toast(`已匯出 ${list.length} 筆`);
  }
  async function copyQuizlet(list) {
    const txt = list.map(w => `${plain(w.ja)}\t${w.kana ? w.kana + "｜" : ""}${w.zh}`).join("\n");
    try { await navigator.clipboard.writeText(txt); toast(`已複製 ${list.length} 筆，到 Quizlet「匯入」貼上`); }
    catch (e) { toast("無法複製，請改用匯出 CSV"); }
  }

  /* ---------- practice ---------- */
  let P = null; // current session
  const MODES = {
    flash: { name: "翻卡", desc: "看日文想意思，點一下翻面", icon: "style" },
    ja2zh: { name: "選中文", desc: "看日文選正確意思", icon: "translate" },
    zh2ja: { name: "選日文", desc: "看中文選正確日文", icon: "edit_note" },
    listen: { name: "聽音選字", desc: "聽發音選出日文", icon: "hearing" }
  };
  async function viewPractice(params) {
    setTab("practice");
    const lessons = await loadAll();
    const words = buildVocab(lessons);
    let f;
    if (params.get("lesson")) f = { lesson: params.get("lesson") };
    else if (params.get("from") === "vocab") f = Object.assign({}, S.filter.vocab || {});
    else f = S.filter.practice || {};
    S.filter.practice = f; save();
    const pool = filterVocab(words, f);
    $app.innerHTML = `<div class="page-head with-mascot"><div><h1>練習</h1></div>${mascot("peanut", "breathe head-mascot")}</div>
      <div class="mode-grid">${Object.keys(MODES).map(m => `<button data-mode="${m}" ${pool.length < (m === "flash" ? 1 : 2) ? "disabled" : ""}><span class="mode-icon">${icon(MODES[m].icon)}</span><b>${MODES[m].name}</b><span>${MODES[m].desc}</span></button>`).join("")}</div>
      <section class="card"><h2>${icon("tune")}練習範圍<span class="count">${pool.length} 個字</span></h2>
      ${filterBar(words, f, lessons).replace(/data-f=/g, "data-pf=").replace(/data-ftag=/g, "data-pftag=").replace(/data-fweak=/g, "data-pfweak=")}
      <label class="field">每回題數<select id="pcount"><option value="10">10 題</option><option value="20">20 題</option><option value="0">全部</option></select></label></section>`;
    $app._pool = pool; $app._all = words;
  }
  function startSession(mode) {
    const pool = $app._pool, all = $app._all;
    const n = Number(document.getElementById("pcount").value) || pool.length;
    P = { mode, queue: pickWeighted(pool, Math.min(n, pool.length)), done: 0, right: 0, missed: [], pool, all };
    P.total = P.queue.length;
    renderCard();
  }
  function distractors(w, field) {
    const same = P.pool.filter(x => x.key !== w.key && x.tag === w.tag && x[field] !== w[field]);
    const other = P.all.filter(x => x.key !== w.key && x[field] !== w[field] && !same.includes(x));
    const picks = shuffle(same).slice(0, 3);
    return picks.concat(shuffle(other).slice(0, 3 - picks.length));
  }
  function renderCard() {
    if (!P.queue.length) return renderResult();
    const w = P.queue[0];
    const head = `<div class="toolbar" style="justify-content:space-between"><span class="hint">${MODES[P.mode].name}・第 ${P.done + 1} 題 / ${P.total}</span>
      <button class="btn small" data-act="quit">結束</button></div>
      <div class="progress"><div style="width:${Math.round(P.done / Math.max(P.total, 1) * 100)}%"></div></div>`;
    if (P.mode === "flash") {
      $app.innerHTML = head + `<section class="card flash" data-act="flip" id="flash">
        <div class="big say" ${sayAttr(w.kana || w.ja)}>${esc(plain(w.ja))}</div><div class="kana" hidden>${esc(w.kana || "")}</div>
        <div class="ans" hidden>${esc(w.zh)}</div>${w.ex ? `<div class="ex" hidden>${furi(w.ex)}</div>` : ""}
        <p class="hint" id="fliphint">點日文聽發音，點卡片其他地方翻面</p></section>
        <div class="toolbar" id="grade" style="justify-content:center" hidden>
          <button class="btn" data-grade="0" style="color:var(--red)">還不熟</button>
          <button class="btn primary" data-grade="1">記得了</button></div>`;
      return;
    }
    let prompt, field, cls = "";
    if (P.mode === "ja2zh") { prompt = `<div class="big say" ${sayAttr(w.kana || w.ja)}>${esc(plain(w.ja))}</div><div class="kana">${esc(w.kana || "")}</div><p class="hint">點日文聽發音</p>`; field = "zh"; }
    else if (P.mode === "zh2ja") { prompt = `<div class="big" style="font-family:var(--tc);font-size:26px">${esc(w.zh)}</div>`; field = "ja"; cls = "jpc"; }
    else { prompt = `<div class="listen say" ${sayAttr(w.kana || w.ja)}>${icon("volume_up")}<span>點這裡再聽一次</span></div>`; field = "ja"; cls = "jpc"; }
    const opts = shuffle([w].concat(distractors(w, field)));
    $app.innerHTML = head + `<section class="card flash" style="cursor:default">${prompt}</section>
      <div class="choices">${opts.map(o => `<button class="choice ${cls}" data-pick="${esc(o.key)}">${esc(field === "zh" ? o.zh : plain(o.ja))}${P.mode === "listen" ? "" : ""}</button>`).join("")}</div>`;
    if (P.mode === "listen") setTimeout(() => speak(reading(w.kana || w.ja), $app.querySelector(".flash .listen")), 250);
  }
  function answer(ok) {
    const w = P.queue.shift();
    record(w, ok);
    if (ok) { P.right++; P.done++; }
    else {
      if (!P.missed.includes(w)) P.missed.push(w);
      // 答錯的字隔幾題再考一次，同一個字一回最多重考 2 次
      w._miss = (w._miss || 0) + 1;
      if (w._miss <= 2) { P.queue.splice(Math.min(3, P.queue.length), 0, w); P.total++; }
      P.done++;
    }
    renderCard();
  }
  function renderResult() {
    P.pool.forEach(w => delete w._miss);
    const pct = Math.round(P.right / Math.max(P.done, 1) * 100);
    $app.innerHTML = doneCard("這回練完了！", `答對 ${P.right} / ${P.done}（${pct}%）`) + `
      ${P.missed.length ? `<section class="card"><h2>這回答錯的字</h2>${P.missed.map(vocabRow).join("")}</section>` : ""}
      <div class="toolbar"><button class="btn primary" data-mode="${P.mode}">再來一回</button><a class="btn" href="#/practice">換模式</a></div>`;
    // 讓「再來一回」用同一個範圍
    $app._pool = P.pool; $app._all = P.all;
    $app.insertAdjacentHTML("beforeend", `<select id="pcount" hidden><option value="${P.total > 10 ? 20 : 10}"></option></select>`);
  }

  /* ---------- events ---------- */
  document.addEventListener("click", e => {
    document.querySelectorAll(".pop-menu[open]").forEach(d => { if (!d.contains(e.target)) d.removeAttribute("open"); });
    const sayEl = e.target.closest("[data-say]");
    if (sayEl && !e.target.closest("a")) {
      // 正在選字（反白）時不要念
      const sel = window.getSelection && String(window.getSelection());
      if (!sel) { speak(sayEl.dataset.say, sayEl); return; }
    }
    const t = e.target.closest("button, [data-act]");
    if (!t) {
      const zh = e.target.closest(".zh");
      if (zh && document.body.classList.contains("hide-zh")) zh.classList.toggle("peek");
      return;
    }
    if (t.dataset.pref) {
      let on;
      if (t.dataset.pref === "hidezh") on = document.body.classList.toggle("hide-zh");
      else { on = S.prefs[t.dataset.pref] = !S.prefs[t.dataset.pref]; save(); applyPrefs(); }
      t.setAttribute("aria-checked", String(on));
      return;
    }
    if (t.dataset.ltab) {
      lessonTab = t.dataset.ltab;
      document.querySelectorAll("[data-panel]").forEach(pn => { pn.hidden = pn.dataset.panel !== lessonTab; });
      refreshSteps();
      // 換一步時回到這一段內容的最上面（剛好在頂部標題列和進度列下方）
      const panel = document.querySelector(`[data-panel="${lessonTab}"]`);
      if (panel) {
        const topH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--top-h")) || 56;
        const target = Math.max(0, Math.round(panel.getBoundingClientRect().top + window.scrollY - topH - 12));
        if (window.scrollY > target) window.scrollTo({ top: target, behavior: "instant" });
      }
      markStuck();
      return;
    }
    const act = t.dataset.act;
    if (act === "openSheet") { openSheet(); return; }
    if (act === "finishLesson") {
      const panel = document.querySelector(`[data-panel="${lessonTab}"]`);
      if (panel && !panel.querySelector(".see-you") && $app._bye) panel.insertAdjacentHTML("beforeend", $app._bye);
      react(true);
      const y = panel && panel.querySelector(".see-you");
      if (y) y.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (act === "closeSheet") { closeSheet(); return; }
    if (act === "dismissTip") { S.prefs.voiceTip = true; save(); const v = document.getElementById("voiceTip"); if (v) v.remove(); return; }
    if (act === "toggleSearch") {
      searchOpen = !(searchOpen || (S.filter.vocab && S.filter.vocab.q));
      if (!searchOpen && S.filter.vocab) { S.filter.vocab.q = ""; save(); }
      viewVocab().then(() => { const n = $app.querySelector("[data-f=q]"); if (n) n.focus(); });
      return;
    }
    if (act === "closeSearch") { e.preventDefault(); searchOpen = false; if (S.filter.vocab) { S.filter.vocab.q = ""; save(); } viewVocab(); return; }
    if (act === "csv") { t.closest("details") && t.closest("details").removeAttribute("open"); exportCSV($app._words || []); return; }
    if (act === "copyQuizlet") { t.closest("details") && t.closest("details").removeAttribute("open"); copyQuizlet($app._words || []); return; }
    if (act === "quit") { P = null; route(); return; }
    if (act === "flip") {
      const c = document.getElementById("flash");
      c.querySelectorAll("[hidden]").forEach(x => x.hidden = false);
      document.getElementById("fliphint").hidden = true;
      document.getElementById("grade").hidden = false;
      return;
    }
    if (t.dataset.grade != null) { if (t.dataset.grade === "1") react(true); answer(t.dataset.grade === "1"); return; }
    if (t.dataset.mode) { startSession(t.dataset.mode); return; }
    if (t.dataset.pick != null) {
      if (t.disabled) return;
      const w = P.queue[0], ok = t.dataset.pick === w.key;
      $app.querySelectorAll(".choice").forEach(b => {
        b.disabled = true;
        if (b.dataset.pick === w.key) b.classList.add("right");
      });
      if (!ok) t.classList.add("wrong");
      react(ok);
      if (P.mode !== "listen") speak(reading(w.kana || w.ja));
      setTimeout(() => { if (location.hash.startsWith("#/practice")) answer(ok); }, ok ? 700 : 1600); // 已經換到別頁就不要再出下一題
      return;
    }
    if (t.dataset.qi != null) {
      const L = $app._lesson, q = L.practice[Number(t.dataset.qi)], ci = Number(t.dataset.ci);
      const box = t.closest(".quiz-q");
      box.querySelectorAll(".choice").forEach((b, i) => { b.disabled = true; if (i === q.answer) b.classList.add("right"); });
      if (ci !== q.answer) t.classList.add("wrong");
      box.dataset.done = ci === q.answer ? "right" : "wrong";
      react(ci === q.answer);
      const ex = box.querySelector(".explain"); ex.hidden = false; ex.innerHTML = furi(q.explain || "");
      const all = [...document.querySelectorAll(".quiz-q")];
      if (all.every(b => b.dataset.done) && !document.querySelector("[data-panel=quiz] .done-card")) {
        const right = all.filter(b => b.dataset.done === "right").length;
        all[all.length - 1].closest(".card").insertAdjacentHTML("afterend", doneCard("這課完成了！", `小測驗答對 ${right} / ${all.length}。學完跟我說一聲，下次就換下一課。`));
      }
      return;
    }
    if (t.dataset.ltopic != null) { S.filter.lessonTopic = t.dataset.ltopic; save(); viewLessons(); return; }
    // 單字表／練習的篩選
    const isP = t.dataset.pftag != null || t.dataset.pfweak != null;
    const fk = isP ? "practice" : "vocab";
    if (t.dataset.ftag != null || t.dataset.pftag != null) {
      const f = S.filter[fk] || (S.filter[fk] = {});
      f.tag = isP ? t.dataset.pftag : t.dataset.ftag; save(); rerender(fk); return;
    }
    if (t.dataset.fweak != null || t.dataset.pfweak != null) {
      const f = S.filter[fk] || (S.filter[fk] = {});
      f.weak = !f.weak; save(); rerender(fk); return;
    }
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !document.getElementById("sheet").hidden) { closeSheet(); return; }
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("[data-say]")) {
      e.preventDefault(); speak(e.target.dataset.say, e.target);
    }
  });
  function rerender(fk) { if (fk === "vocab") viewVocab(); else viewPractice(new URLSearchParams()); }
  document.addEventListener("change", e => {
    const t = e.target;
    const k = t.dataset.f || t.dataset.pf;
    if (t.dataset.larea != null) { S.filter.lessonArea = t.value; save(); viewLessons(); return; }
    if (!k || k === "q") return;
    const fk = t.dataset.pf ? "practice" : "vocab";
    const f = S.filter[fk] || (S.filter[fk] = {});
    f[k] = t.value; save(); rerender(fk);
  });
  let qTimer = null;
  document.addEventListener("input", e => {
    const t = e.target;
    const k = t.dataset.f || t.dataset.pf;
    if (k !== "q") return;
    const fk = t.dataset.pf ? "practice" : "vocab";
    clearTimeout(qTimer);
    qTimer = setTimeout(async () => {
      const f = S.filter[fk] || (S.filter[fk] = {});
      f.q = t.value; save();
      const pos = t.selectionStart;
      await (fk === "vocab" ? viewVocab() : viewPractice(new URLSearchParams()));
      const n = $app.querySelector(fk === "vocab" ? "[data-f=q]" : "[data-pf=q]");
      if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (err) { /* */ } }
    }, 300);
  });

  /* ---------- router ---------- */
  async function route() {
    applyPrefs();
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    const hash = location.hash.replace(/^#\/?/, "");
    const [path, qs] = hash.split("?");
    const parts = path.split("/").map(decodeURIComponent);
    const params = new URLSearchParams(qs || "");
    const sh = document.getElementById("sheet");
    if (sh && !sh.hidden) { sh.classList.remove("open"); sh.hidden = true; } // 換頁時關掉設定面板
    if (parts[0] && parts[0] !== "lesson") $app._lesson = null; // 離開課程頁，下次回來從「介紹」開始
    document.body.classList.remove("has-steps");
    const ts = document.getElementById("topSteps"); if (ts) { ts.hidden = true; ts.innerHTML = ""; }
    try {
      if (!parts[0]) await viewToday();
      else if (parts[0] === "lessons") await viewLessons();
      else if (parts[0] === "lesson" && parts[1] && OLD_IDS[parts[1]]) { location.replace("#/lesson/" + OLD_IDS[parts[1]]); return; }
      else if (parts[0] === "lesson" && parts[1]) await viewLesson(parts[1]);
      else if (parts[0] === "vocab") await viewVocab();
      else if (parts[0] === "practice") await viewPractice(params);
      else await viewToday();
    } catch (err) {
      $app.innerHTML = `<p class="empty">載入失敗：${esc(err.message)}<br>如果是直接點開檔案，請改用網址開啟。</p>`;
    }
  }
  window.addEventListener("hashchange", route);
  route();
})();
