/*!
 * app.js — 로또체크메이트(LottoCheckMate) UI 런타임
 * · 모든 계산은 calc.js(로컬) · fetch·XHR·비콘 0건
 * · 외부 통신은 GA4 gtag('event') 핵심 퍼널 4종(slot_spin·saju_generate·dream_convert·favorite_check)만,
 *   이름·생년월일·입력 번호·즐겨찾기 저장 내용 등 PII는 전송하지 않음(gaEvent 화이트리스트)
 * · 이름·생년월일은 메모리에서만 계산(입력값을 저장하지 않음) · 슬롯 보관함은 사용자가 누를 때만 localStorage
 */
(function () {
  "use strict";

  var CFG = window.LOTTOCHECKMATE_CONFIG || {
    SITE_NAME: "로또체크메이트",
    SITE_NAME_EN: "LottoCheckMate",
    SITE_TAGLINE: "로또 6/45 당첨결과·슬롯 추천·사주 오행·실수령 계산을 한 곳에서",
    SITE_URL: "",
    STORAGE_KEYS: { THEME: "lcm_theme", SLOT_HISTORY: "lcm_slot_history", FAVORITES: "lcm_favorites" }
  };
  var STORAGE = CFG.STORAGE_KEYS || { THEME: "lcm_theme", SLOT_HISTORY: "lcm_slot_history", FAVORITES: "lcm_favorites" };
  var C = window.LottoCalc;
  var DRAWS = (window.LOTTO_DRAWS || []).slice().sort(function (a, b) { return b.round - a.round; });
  var NEXT_DRAW = window.LOTTO_NEXT_DRAW || { round: 1257, date: "2027-01-02", weekday: "토", time: "20:35", tz: "KST" };
  var OFFICIAL_URL = "https://www.dhlottery.co.kr/";
  var TAB_NAMES = ["draws", "slot", "saju", "tax", "guide"];
  var BAND_LABELS = ["1~10", "11~20", "21~30", "31~40", "41~45"];

  /* ------------------------------------------------------------ helpers */
  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function ce(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function pad2(n) { return n < 10 ? "0" + n : String(n); }
  function comma(n) {
    n = Math.round(Number(n) || 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  function won(n) { return comma(n) + "원"; }
  function ballClass(n) {
    if (n <= 10) return "b1";
    if (n <= 20) return "b2";
    if (n <= 30) return "b3";
    if (n <= 40) return "b4";
    return "b5";
  }
  function makeBall(n, opts) {
    opts = opts || {};
    var cls = "ball " + ballClass(n);
    if (opts.bonus) cls += " bonus";
    if (opts.sm) cls += " sm";
    if (opts.hit) cls += " hit";
    if (opts.dim) cls += " dim";
    var b = ce("span", cls, pad2(n));
    b.setAttribute("data-n", String(n));
    return b;
  }
  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  function nowStamp() {
    var d = new Date();
    return d.getFullYear() + "." + pad2(d.getMonth() + 1) + "." + pad2(d.getDate()) + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }
  function fileStamp() {
    var d = new Date();
    return "" + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + "-" + pad2(d.getHours()) + pad2(d.getMinutes());
  }
  function stampFromIso(iso) {
    var dt = new Date(iso);
    if (isNaN(dt.getTime())) return String(iso || "");
    return dt.getFullYear() + "." + pad2(dt.getMonth() + 1) + "." + pad2(dt.getDate()) + " " + pad2(dt.getHours()) + ":" + pad2(dt.getMinutes());
  }
  function parseDigits(v) {
    return Number(String(v == null ? "" : v).replace(/[^0-9]/g, "")) || 0;
  }

  /* ------------------------------------------------------------ GA4 (핵심 퍼널 4종만 · PII 0건) */
  var GA4_EVENTS = { slot_spin: true, saju_generate: true, dream_convert: true, favorite_check: true };
  var GA4_PARAM_KEYS = ["spread", "round", "has_hour", "count"];
  function gaEvent(name, params) {
    if (!CFG.GA4_ID || !GA4_EVENTS[name]) return;
    var safe = {};
    if (params) {
      GA4_PARAM_KEYS.forEach(function (k) {
        if (params[k] !== undefined && params[k] !== null) safe[k] = params[k];
      });
    }
    if (typeof window.gtag === "function") {
      try { window.gtag("event", name, safe); } catch (e) {}
    }
  }

  var toastTimer = null;
  function toast(msg) {
    var t = qs("#toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  /* ------------------------------------------------------------ brand / theme */
  function setMeta(prop, content) {
    var m = qs('meta[property="' + prop + '"]') || qs('meta[name="' + prop + '"]');
    if (m) m.setAttribute("content", content);
  }
  function setCanonical(href) {
    var l = qs('link[rel="canonical"]');
    if (!l) {
      l = document.createElement("link");
      l.setAttribute("rel", "canonical");
      document.head.appendChild(l);
    }
    l.setAttribute("href", href);
  }

  function applyBrand() {
    var name = CFG.SITE_NAME || "로또체크메이트";
    var nameEn = CFG.SITE_NAME_EN || "LottoCheckMate";
    var tag = CFG.SITE_TAGLINE || "";
    qsa("[data-site-name]").forEach(function (e) { e.textContent = name; });
    qsa("[data-site-name-en]").forEach(function (e) { e.textContent = nameEn; });
    qsa("[data-site-tagline]").forEach(function (e) { if (tag) e.textContent = tag; });

    var page = document.body ? document.body.getAttribute("data-page") : "home";
    if (page === "legal") document.title = name + " — 법적 고지·개인정보처리방침";
    else document.title = name + " — 로또 6/45 당첨결과·슬롯 추천·사주 오행·실수령 계산기";

    setMeta("og:site_name", name);
    setMeta("og:title", document.title);
    setMeta("twitter:title", document.title);

    var url = String(CFG.SITE_URL || "").replace(/\/+$/, "");
    if (url) {
      var path = page === "legal" ? url + "/legal.html" : url + "/";
      setCanonical(path);
      setMeta("og:url", path);
      setMeta("og:image", url + "/assets/og-card.png");
      setMeta("twitter:image", url + "/assets/og-card.png");
    }
  }

  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }
  function syncThemeButton(theme) {
    var btn = qs("#theme-toggle");
    if (!btn) return;
    btn.textContent = theme === "dark" ? "☀️" : "🌙";
    btn.setAttribute("aria-label", theme === "dark" ? "라이트 모드로 전환" : "다크 모드로 전환");
    btn.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
  }
  function applyTheme(theme) {
    if (theme === "dark") document.documentElement.setAttribute("data-theme", "dark");
    else document.documentElement.removeAttribute("data-theme");
    try { localStorage.setItem(STORAGE.THEME || "lcm_theme", theme); } catch (e) {}
    syncThemeButton(theme);
  }
  function initTheme() {
    syncThemeButton(currentTheme());
    var btn = qs("#theme-toggle");
    if (btn) {
      btn.addEventListener("click", function () {
        applyTheme(currentTheme() === "dark" ? "light" : "dark");
      });
    }
  }

  /* ------------------------------------------------------------ tabs */
  var state = { tab: "draws", currentRound: DRAWS.length ? DRAWS[0].round : 1256 };

  function syncQuickNav(name, quickId) {
    var items = qsa("#quick-nav .qnav-item");
    if (!items.length) return;
    var active = null;
    var i;
    if (quickId) {
      for (i = 0; i < items.length; i++) if (items[i].id === quickId) active = items[i];
    }
    if (!active) {
      for (i = 0; i < items.length; i++) {
        if (items[i].getAttribute("data-qtab") === name) { active = items[i]; break; }
      }
    }
    items.forEach(function (el) {
      var on = el === active;
      el.classList.toggle("is-active", on);
      if (on) el.setAttribute("aria-current", "page"); else el.removeAttribute("aria-current");
    });
  }

  function setTab(name, opts) {
    opts = opts || {};
    if (TAB_NAMES.indexOf(name) < 0) name = "draws";
    state.tab = name;
    qsa("[data-panel]").forEach(function (p) {
      p.hidden = p.getAttribute("data-panel") !== name;
    });
    qsa(".tab-link[data-tab], .bnav-item[data-tab]").forEach(function (a) {
      var on = a.getAttribute("data-tab") === name;
      a.classList.toggle("is-active", on);
      if (on) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    syncQuickNav(name, opts.quickId);
    if (!opts.noHistory) {
      try { history.replaceState(null, "", "#" + name); } catch (e) { /* ignore */ }
    }
    if (!opts.noScroll) window.scrollTo(0, 0);
  }

  function bindNav() {
    qsa("[data-tab]").forEach(function (a) {
      a.addEventListener("click", function (ev) {
        var name = a.getAttribute("data-tab");
        if (TAB_NAMES.indexOf(name) < 0) return;
        ev.preventDefault();
        setTab(name);
      });
    });
    qsa("#quick-nav .qnav-item").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var tab = btn.getAttribute("data-qtab");
        var sel = btn.getAttribute("data-target");
        if (TAB_NAMES.indexOf(tab) < 0) return;
        setTab(tab, { noScroll: true, quickId: btn.id });
        var target = sel ? qs(sel) : null;
        if (!target) return;
        var behavior = prefersReducedMotion() ? "auto" : "smooth";
        var doScroll = function () {
          var panel = qs('[data-panel="' + tab + '"]');
          if (target === panel) {
            window.scrollTo({ top: 0, behavior: behavior });
          } else if (target.scrollIntoView) {
            target.scrollIntoView({ block: "start", behavior: behavior });
          }
        };
        if (window.requestAnimationFrame) requestAnimationFrame(doScroll); else doScroll();
      });
    });
    window.addEventListener("hashchange", function () {
      var h = (location.hash || "").replace("#", "");
      if (TAB_NAMES.indexOf(h) >= 0) setTab(h, { noHistory: true });
    });
    var initial = (location.hash || "").replace("#", "");
    if (TAB_NAMES.indexOf(initial) < 0) initial = "draws";
    setTab(initial, { noHistory: true, noScroll: true });
  }

  /* ------------------------------------------------------------ 1) 당첨결과 */
  function drawByRound(round) {
    for (var i = 0; i < DRAWS.length; i++) if (DRAWS[i].round === round) return DRAWS[i];
    return null;
  }

  function renderHero(round) {
    var draw = drawByRound(round) || DRAWS[0];
    if (!draw) return;
    state.currentRound = draw.round;

    qs("#hero-round").textContent = draw.round + "회";
    qs("#hero-date").textContent = draw.date + " (" + C.weekdayKo(draw.date) + ") 추첨";
    var next = qs("#next-draw-chip");
    if (next) {
      next.textContent = "다음 추첨 " + NEXT_DRAW.round + "회 · " + NEXT_DRAW.date + " (" + NEXT_DRAW.weekday + ") " + NEXT_DRAW.time + " " + NEXT_DRAW.tz;
    }

    var ballsBox = qs("#hero-balls");
    ballsBox.innerHTML = "";
    draw.numbers.forEach(function (n) { ballsBox.appendChild(makeBall(n)); });
    ballsBox.appendChild(ce("span", "ball-plus", "+"));
    ballsBox.appendChild(makeBall(draw.bonus, { bonus: true }));

    qs("#hero-sales").textContent = draw.totalSales ? "총 판매액 " + won(draw.totalSales) : "총 판매액 —";
    qs("#hero-source").textContent = draw.totalSales
      ? "출처: 동행복권 공식 발표 · 언론 보도 실측치"
      : "출처: 동행복권 공식 발표 · 언론 보도 실측치 (총 판매액 미확인)";

    var tbody = qs("#hero-prize-body");
    tbody.innerHTML = "";
    for (var r = 1; r <= 5; r++) {
      var p = draw.prizes && draw.prizes[r] ? draw.prizes[r] : null;
      var tr = ce("tr");
      tr.id = "prize-row-" + r;
      tr.appendChild(ce("td", "pc-rank", r + "등"));

      if (!p || p.amount == null) {
        var tdMiss = ce("td", "pc-amount");
        var link = ce("a", "missing-link", "공식 발표 확인");
        link.href = OFFICIAL_URL;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        tdMiss.appendChild(link);
        tr.appendChild(tdMiss);
        tr.appendChild(ce("td", "pc-net num", "—"));
        tr.appendChild(ce("td", "pc-games num", "—"));
        tr.appendChild(ce("td", "pc-total num", "—"));
      } else {
        var tax = C.calcTax(p.amount);
        var tdAmount = ce("td", "pc-amount num");
        tdAmount.appendChild(document.createTextNode(won(p.amount)));
        if (p.approx) tdAmount.appendChild(ce("span", "approx-badge", "약·보도 근사"));
        tr.appendChild(tdAmount);

        var tdNet = ce("td", "pc-net num");
        tdNet.appendChild(document.createTextNode(won(tax.net)));
        if (tax.isTaxFree) tdNet.appendChild(ce("span", "taxfree-badge", "비과세"));
        else tdNet.appendChild(ce("small", "net-rate", "(" + tax.netRate.toFixed(1) + "%)"));
        tr.appendChild(tdNet);

        tr.appendChild(ce("td", "pc-games num", comma(p.games) + "게임"));
        var total = p.total != null ? p.total : (p.games != null ? p.amount * p.games : null);
        tr.appendChild(ce("td", "pc-total num", total != null ? won(total) : "—"));
      }
      tbody.appendChild(tr);
    }

    var wb = qs("#hero-winner-badges");
    wb.innerHTML = "";
    var p1 = draw.prizes && draw.prizes[1] ? draw.prizes[1] : null;
    if (p1 && p1.auto != null) {
      wb.appendChild(ce("span", "badge", "1등 구매방식"));
      wb.appendChild(ce("span", "badge", "자동 " + p1.auto + "게임"));
      wb.appendChild(ce("span", "badge", "수동 " + p1.manual + "게임"));
      wb.appendChild(ce("span", "badge", "반자동 " + p1.semi + "게임"));
    } else if (!p1) {
      wb.appendChild(ce("span", "badge", "이 회차의 등수별 당첨금은 동행복권 공식 발표에서 확인하세요"));
    }

    var sel = qs("#draw-select");
    if (sel) sel.value = String(draw.round);
    qsa("#draw-history-body tr").forEach(function (row) {
      row.classList.toggle("is-selected", Number(row.getAttribute("data-round")) === draw.round);
    });
  }

  function buildDrawHistory() {
    var sel = qs("#draw-select");
    var tbody = qs("#draw-history-body");
    if (!sel || !tbody) return;

    sel.innerHTML = "";
    DRAWS.forEach(function (d) {
      var opt = document.createElement("option");
      opt.value = String(d.round);
      opt.textContent = d.round + "회 · " + d.date;
      sel.appendChild(opt);
    });
    sel.addEventListener("change", function () { renderHero(Number(sel.value)); });

    tbody.innerHTML = "";
    DRAWS.forEach(function (d) {
      var tr = ce("tr");
      tr.setAttribute("data-round", String(d.round));
      tr.tabIndex = 0;
      tr.appendChild(ce("td", "round-cell", d.round + "회"));
      tr.appendChild(ce("td", "", d.date + " (" + C.weekdayKo(d.date) + ")"));

      var tdNums = ce("td");
      var row = ce("div", "ball-row");
      d.numbers.forEach(function (n) { row.appendChild(makeBall(n, { sm: true })); });
      tdNums.appendChild(row);
      tr.appendChild(tdNums);

      var tdBonus = ce("td");
      tdBonus.appendChild(makeBall(d.bonus, { sm: true, bonus: true }));
      tr.appendChild(tdBonus);

      var p1 = d.prizes && d.prizes[1] ? d.prizes[1] : null;
      tr.appendChild(ce("td", "num", p1 && p1.amount != null ? won(p1.amount) : "—"));
      tr.appendChild(ce("td", "num", p1 && p1.games != null ? comma(p1.games) + "게임" : "—"));

      function choose() {
        renderHero(d.round);
        var hero = qs("#draw-hero");
        if (hero && hero.scrollIntoView) hero.scrollIntoView({ block: "start" });
      }
      tr.addEventListener("click", choose);
      tr.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); choose(); }
      });
      tbody.appendChild(tr);
    });
  }

  /* ------------------------------------------------------------ 내 번호 대조기 */
  function initChecker() {
    var form = qs("#checker-form");
    if (!form) return;
    var inputs = qsa("#checker-inputs .num-input");
    var msg = qs("#checker-msg");
    var resultBox = qs("#checker-result");

    function readRaw() {
      return inputs.map(function (inp) { return inp.value.replace(/[^0-9]/g, ""); });
    }
    function validate(silent) {
      var vals = readRaw();
      var nums = [];
      var bad = [false, false, false, false, false, false];
      var err = "";
      for (var i = 0; i < 6; i++) {
        if (vals[i] === "") {
          if (!silent) err = "번호 6개를 모두 입력해 주세요.";
          continue;
        }
        var n = Number(vals[i]);
        if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 45) {
          bad[i] = true;
          if (!err) err = "1~45 사이 번호만 입력할 수 있어요.";
        } else if (nums.indexOf(n) >= 0) {
          bad[i] = true;
          if (!err) err = "같은 번호를 두 번 입력할 수 없어요.";
        } else {
          nums.push(n);
        }
      }
      inputs.forEach(function (inp, idx) { inp.classList.toggle("is-invalid", bad[idx]); });
      if (err) return { ok: false, error: err, nums: null };
      if (nums.length !== 6) return { ok: false, error: "", nums: null };
      nums.sort(function (a, b) { return a - b; });
      return { ok: true, error: "", nums: nums };
    }

    function renderResult(nums, focusRound) {
      var list = DRAWS.slice(0, 10);
      var best = null;
      var tbody = qs("#checker-result-body");
      tbody.innerHTML = "";

      list.forEach(function (d) {
        var res = C.getRank(nums, d);
        if (res.rank > 0 && (!best || res.rank < best.rank)) best = { rank: res.rank, round: d.round };

        var tr = ce("tr");
        tr.setAttribute("data-round", String(d.round));
        tr.appendChild(ce("td", "round-cell", d.round + "회"));

        var tdNums = ce("td");
        var row = ce("div", "ball-row");
        d.numbers.forEach(function (n) {
          row.appendChild(makeBall(n, { sm: true, hit: nums.indexOf(n) >= 0, dim: nums.indexOf(n) < 0 }));
        });
        row.appendChild(ce("span", "ball-plus", "+"));
        row.appendChild(makeBall(d.bonus, { sm: true, bonus: true, hit: nums.indexOf(d.bonus) >= 0, dim: nums.indexOf(d.bonus) < 0 }));
        tdNums.appendChild(row);
        tr.appendChild(tdNums);

        var matchText = res.matches + "개" + (res.bonusMatch && res.matches === 5 ? " + 보너스" : "");
        tr.appendChild(ce("td", "num", matchText));

        var tdRank = ce("td");
        tdRank.appendChild(ce("span", "rank-badge rank-" + res.rank, res.label));
        tr.appendChild(tdRank);

        var prizeText = "—";
        if (res.rank > 0) {
          var p = d.prizes && d.prizes[res.rank] ? d.prizes[res.rank] : null;
          if (p && p.amount != null) {
            prizeText = won(p.amount) + (p.approx ? " (약)" : "");
          } else {
            prizeText = "공식 발표 확인";
          }
        }
        tr.appendChild(ce("td", "num", prizeText));
        tbody.appendChild(tr);
      });

      var summary = "내 번호 " + nums.map(pad2).join(" · ") + " — ";
      if (best) summary += "최근 10회 최고 등수: " + best.rank + "등 (" + best.round + "회)";
      else summary += "최근 10회 일치 3개 이상인 회차가 없습니다 (낙첨)";
      qs("#checker-summary").textContent = summary;
      resultBox.hidden = false;
      msg.textContent = "";
      msg.classList.remove("ok");
      if (focusRound) {
        var target = resultBox.querySelector('tr[data-round="' + focusRound + '"]');
        if (target) target.classList.add("is-selected");
      }
    }

    function autoGrade() {
      var v = validate(true);
      if (v.ok) {
        renderResult(v.nums);
      } else {
        resultBox.hidden = true;
        if (v.error) { msg.textContent = v.error; msg.classList.remove("ok"); }
        else msg.textContent = "";
      }
    }

    inputs.forEach(function (inp) {
      inp.addEventListener("input", function () {
        inp.value = inp.value.replace(/[^0-9]/g, "").slice(0, 2);
        autoGrade();
      });
      inp.addEventListener("blur", function () {
        var n = Number(inp.value.replace(/[^0-9]/g, ""));
        if (inp.value !== "" && n >= 1 && n <= 45) inp.value = pad2(n);
      });
    });

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var v = validate(false);
      if (!v.ok) {
        msg.textContent = v.error || "번호 6개를 모두 입력해 주세요.";
        msg.classList.remove("ok");
        resultBox.hidden = true;
        return;
      }
      renderResult(v.nums, state.currentRound);
      msg.textContent = "최근 10회 대조 완료";
      msg.classList.add("ok");
    });

    var randBtn = qs("#checker-random");
    if (randBtn) {
      randBtn.addEventListener("click", function () {
        var pool = [];
        for (var n = 1; n <= 45; n++) pool.push(n);
        for (var i = pool.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
        }
        var pick = pool.slice(0, 6).sort(function (a, b) { return a - b; });
        inputs.forEach(function (inp, idx) { inp.value = pad2(pick[idx]); inp.classList.remove("is-invalid"); });
        renderResult(pick);
      });
    }

    var clearBtn = qs("#checker-clear");
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        inputs.forEach(function (inp) { inp.value = ""; inp.classList.remove("is-invalid"); });
        resultBox.hidden = true;
        msg.textContent = "";
        msg.classList.remove("ok");
        if (inputs[0]) inputs[0].focus();
      });
    }
  }

  /* ------------------------------------------------------------ 2) 슬롯 */
  var slotState = {
    fixed: [],
    excluded: [],
    spread: true,
    sound: true,
    animating: false,
    games: [],
    meta: null
  };
  var modalDraft = { fixed: [], excluded: [] };
  var audioCtx = null;

  function ensureAudio() {
    if (!slotState.sound) return null;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") {
        var p = audioCtx.resume();
        if (p && p.catch) p.catch(function () {});
      }
      return audioCtx;
    } catch (e) { return null; }
  }
  function playTone(freq, dur, type, gainVal) {
    var ac = ensureAudio();
    if (!ac) return;
    try {
      var o = ac.createOscillator();
      var g = ac.createGain();
      o.type = type || "sine";
      o.frequency.value = freq;
      var now = ac.currentTime;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(gainVal || 0.06, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.connect(g);
      g.connect(ac.destination);
      o.start(now);
      o.stop(now + dur + 0.02);
    } catch (e) { /* audio is optional */ }
  }
  function playTick() { playTone(720 + Math.random() * 180, 0.035, "square", 0.022); }
  function playDing(idx) { playTone(640 + idx * 80, 0.14, "triangle", 0.06); }

  function toggleSound() {
    slotState.sound = !slotState.sound;
    var btn = qs("#sound-toggle");
    if (btn) {
      btn.setAttribute("aria-pressed", slotState.sound ? "true" : "false");
      btn.textContent = slotState.sound ? "🔊 사운드 ON" : "🔇 사운드 OFF";
    }
    if (slotState.sound) playDing(2);
  }

  function buildGameCard(game, kind) {
    var card = ce("div", "game-card");
    card.setAttribute("data-game", game.key);
    card.setAttribute("data-numbers", game.numbers.join(","));
    card.setAttribute("data-label", game.label || ("게임 " + game.key));

    var head = ce("div", "game-card-head");
    head.appendChild(ce("span", "game-key", game.key));
    var labelText;
    if (kind === "saju") {
      labelText = String(game.label || "").replace(/^[A-E]\s+/, "") || "사주 추천";
    } else {
      labelText = "슬롯 추천 게임";
    }
    head.appendChild(ce("span", "game-label", labelText));
    if (kind === "saju" && game.theme) head.appendChild(ce("span", "game-theme", game.theme));
    card.appendChild(head);

    var row = ce("div", "ball-row");
    game.numbers.forEach(function (n) { row.appendChild(makeBall(n)); });
    card.appendChild(row);

    var st = game.stats || C.numberStats(game.numbers);
    var badges = ce("div", "stat-badges");
    badges.appendChild(ce("span", "mini-badge", "홀 " + st.odd + " : 짝 " + st.even));
    badges.appendChild(ce("span", "mini-badge", "합계 " + st.sum));
    st.bands.forEach(function (count, idx) {
      var b = ce("span", "mini-badge");
      var dot = ce("i", "dot b" + (idx + 1));
      dot.setAttribute("aria-hidden", "true");
      b.appendChild(dot);
      b.appendChild(document.createTextNode(BAND_LABELS[idx] + " " + count));
      b.setAttribute("aria-label", BAND_LABELS[idx] + " 구간 " + count + "개");
      badges.appendChild(b);
    });
    card.appendChild(badges);

    var actions = ce("div", "game-card-actions");
    var favBtn = ce("button", "btn btn-ghost fav-save-btn", "⭐ 즐겨찾기 저장");
    favBtn.type = "button";
    favBtn.setAttribute("data-key", game.key);
    favBtn.setAttribute("data-source", kind === "saju" ? "사주" : "슬롯");
    favBtn.setAttribute("data-numbers", game.numbers.join(","));
    favBtn.addEventListener("click", function () {
      if (kind === "saju") {
        var theme = game.label ? " " + String(game.label).replace(/^[A-E]\s+/, "") : "";
        saveFavorite("사주", game.numbers, "사주 " + game.key + theme);
      } else {
        saveFavorite("슬롯", game.numbers, "슬롯 " + game.key);
      }
    });
    actions.appendChild(favBtn);
    card.appendChild(actions);
    return card;
  }

  function resetReels(container) {
    qsa(".reel", container).forEach(function (r) {
      r.className = "reel";
      var num = r.querySelector(".reel-num");
      if (num) num.textContent = "--";
    });
  }

  function animateLines(container, games, opts) {
    opts = opts || {};
    var reels = qsa(".reel", container);
    var nums = reels.map(function (r) { return r.querySelector(".reel-num"); });

    if (prefersReducedMotion()) {
      resetReels(container);
      games.forEach(function (g, i) { if (opts.onLine) opts.onLine(i); });
      var last = games[games.length - 1].numbers;
      last.forEach(function (n, k) {
        if (!reels[k]) return;
        reels[k].className = "reel stopped " + ballClass(n);
        if (nums[k]) nums[k].textContent = pad2(n);
      });
      if (opts.done) opts.done();
      return Promise.resolve();
    }

    return new Promise(function (resolve) {
      resetReels(container);
      var stopTimes = [260, 360, 460, 560, 660, 760];

      function startLine(i) {
        var target = games[i].numbers;
        var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
        var finished = [false, false, false, false, false, false];
        reels.forEach(function (r, k) {
          r.className = "reel spinning";
          if (nums[k]) nums[k].textContent = pad2(1 + Math.floor(Math.random() * 45));
        });
        var lastTick = 0;
        var timer = setInterval(function () {
          var now = (window.performance && performance.now) ? performance.now() : Date.now();
          var elapsed = now - t0;
          if (elapsed - lastTick > 120) { lastTick = elapsed; playTick(); }
          for (var k = 0; k < 6; k++) {
            if (finished[k]) continue;
            if (elapsed >= stopTimes[k]) {
              finished[k] = true;
              if (nums[k]) nums[k].textContent = pad2(target[k]);
              reels[k].className = "reel stopped bounce " + ballClass(target[k]);
              playDing(k);
            } else {
              if (nums[k]) nums[k].textContent = pad2(1 + Math.floor(Math.random() * 45));
            }
          }
          var allDone = finished[0] && finished[1] && finished[2] && finished[3] && finished[4] && finished[5];
          if (allDone) {
            clearInterval(timer);
            if (opts.onLine) opts.onLine(i);
            if (i + 1 < games.length) {
              setTimeout(function () { startLine(i + 1); }, 130);
            } else {
              if (opts.done) opts.done();
              resolve();
            }
          }
        }, 55);
      }

      startLine(0);
    });
  }

  function handleSpin() {
    if (slotState.animating) return;
    var games;
    try {
      games = C.generateSlotGames({
        fixed: slotState.fixed,
        excluded: slotState.excluded,
        spread: slotState.spread,
        seed: String(Date.now()) + ":" + Math.random()
      });
    } catch (err) {
      toast((err && err.message) || "게임을 만들 수 없어요");
      return;
    }

    slotState.games = games;
    slotState.meta = {
      fixed: slotState.fixed.slice(),
      excluded: slotState.excluded.slice(),
      spread: slotState.spread,
      ts: new Date().toISOString()
    };
    gaEvent("slot_spin", { spread: slotState.spread ? 1 : 0 });

    var results = qs("#slot-results");
    var metaEl = qs("#slot-result-meta");
    var statusEl = qs("#slot-status");
    var btn = qs("#slot-spin");
    var reels = qs("#slot-reels");
    results.innerHTML = "";
    resetReels(reels);
    btn.disabled = true;
    slotState.animating = true;
    metaEl.textContent = "슬롯이 돌아가는 중…";
    statusEl.textContent = "릴이 돌아갑니다… 0 / 5 게임";

    animateLines(reels, games, {
      onLine: function (i) {
        results.appendChild(buildGameCard(games[i], "slot"));
        metaEl.textContent = (i + 1) + " / 5 게임 완료";
        statusEl.textContent = "게임 " + games[i].key + " 멈춤 · " + (i + 1) + " / 5 게임 완료";
      },
      done: function () {
        slotState.animating = false;
        btn.disabled = false;
        var bits = [];
        bits.push(slotState.spread ? "분산 모드 ON" : "분산 모드 OFF");
        if (slotState.meta.fixed.length) bits.push("고정수 " + slotState.meta.fixed.map(pad2).join("·"));
        if (slotState.meta.excluded.length) bits.push("제외수 " + slotState.meta.excluded.length + "개");
        metaEl.textContent = "A~E 5게임 · " + bits.join(" · ");
        statusEl.textContent = "5게임 완성! 복사·이미지 저장·기록 보관을 이용해 보세요";
      }
    });
  }

  function buildPickGrids() {
    [["fixed-grid", "fixed"], ["excluded-grid", "excluded"]].forEach(function (pair) {
      var grid = qs("#" + pair[0]);
      if (!grid) return;
      grid.innerHTML = "";
      for (var n = 1; n <= 45; n++) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "pick-num";
        b.setAttribute("data-num", String(n));
        b.setAttribute("data-role", pair[1]);
        b.setAttribute("aria-pressed", "false");
        b.setAttribute("aria-label", (pair[1] === "fixed" ? "고정수 " : "제외수 ") + n);
        b.textContent = pad2(n);
        b.addEventListener("click", function (ev) {
          var el = ev.currentTarget;
          onPickClick(Number(el.getAttribute("data-num")), el.getAttribute("data-role"));
        });
        grid.appendChild(b);
      }
    });
  }

  function onPickClick(n, role) {
    var msgEl = qs("#modal-msg");
    if (msgEl) msgEl.textContent = "";

    if (role === "fixed") {
      var i = modalDraft.fixed.indexOf(n);
      if (i >= 0) {
        modalDraft.fixed.splice(i, 1);
      } else {
        if (modalDraft.fixed.length >= 5) {
          if (msgEl) msgEl.textContent = "고정수는 최대 5개까지 선택할 수 있어요.";
          return;
        }
        modalDraft.fixed.push(n);
        modalDraft.fixed.sort(function (a, b) { return a - b; });
        var j = modalDraft.excluded.indexOf(n);
        if (j >= 0) modalDraft.excluded.splice(j, 1);
      }
    } else {
      var k = modalDraft.excluded.indexOf(n);
      if (k >= 0) {
        modalDraft.excluded.splice(k, 1);
      } else {
        if (modalDraft.excluded.length >= 39) {
          if (msgEl) msgEl.textContent = "제외수는 최대 39개까지 선택할 수 있어요.";
          return;
        }
        modalDraft.excluded.push(n);
        modalDraft.excluded.sort(function (a, b) { return a - b; });
        var f = modalDraft.fixed.indexOf(n);
        if (f >= 0) modalDraft.fixed.splice(f, 1);
      }
    }
    updateModalUI();
  }

  function updateModalUI() {
    qsa("#fixed-grid .pick-num").forEach(function (b) {
      var n = Number(b.getAttribute("data-num"));
      var on = modalDraft.fixed.indexOf(n) >= 0;
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.classList.toggle("is-fixed", on);
      b.classList.remove("is-excluded");
    });
    qsa("#excluded-grid .pick-num").forEach(function (b) {
      var n = Number(b.getAttribute("data-num"));
      var on = modalDraft.excluded.indexOf(n) >= 0;
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.classList.toggle("is-excluded", on);
      b.classList.remove("is-fixed");
    });
    var fc = qs("#fixed-count-label");
    var ec = qs("#excluded-count-label");
    if (fc) fc.textContent = modalDraft.fixed.length + " / 5";
    if (ec) ec.textContent = modalDraft.excluded.length + " / 39";
  }

  function openFixedModal() {
    modalDraft.fixed = slotState.fixed.slice();
    modalDraft.excluded = slotState.excluded.slice();
    var msgEl = qs("#modal-msg");
    if (msgEl) msgEl.textContent = "";
    updateModalUI();
    var modal = qs("#modal-fixed");
    if (modal) modal.hidden = false;
    var first = qs("#fixed-grid .pick-num");
    if (first) first.focus();
  }
  function closeFixedModal() {
    var modal = qs("#modal-fixed");
    if (modal) modal.hidden = true;
  }
  function applyModal() {
    slotState.fixed = modalDraft.fixed.slice();
    slotState.excluded = modalDraft.excluded.slice();
    closeFixedModal();
    renderFilterSummary();
    toast("고정수·제외수 필터를 적용했어요 · 다음 슬롯부터 반영");
  }
  function clearFilters() {
    slotState.fixed = [];
    slotState.excluded = [];
    renderFilterSummary();
    toast("고정수·제외수 필터를 모두 지웠어요");
  }

  function renderFilterSummary() {
    var box = qs("#slot-filter-summary");
    if (!box) return;
    box.innerHTML = "";
    var total = slotState.fixed.length + slotState.excluded.length;
    var countEl = qs("#slot-filter-count");
    if (countEl) countEl.textContent = String(total);
    var clearBtn = qs("#slot-clear-fixed");
    if (clearBtn) clearBtn.hidden = total === 0;

    if (total === 0) {
      box.appendChild(ce("span", "hint", "고정수·제외수 없음 · 전체 45개 번호에서 추첨합니다."));
      return;
    }
    slotState.fixed.forEach(function (n) {
      var chip = ce("span", "filter-chip fixed", "고정 " + pad2(n));
      var x = ce("button", "", "×");
      x.type = "button";
      x.setAttribute("aria-label", "고정수 " + n + " 제거");
      x.addEventListener("click", function () {
        slotState.fixed = slotState.fixed.filter(function (v) { return v !== n; });
        renderFilterSummary();
      });
      chip.appendChild(x);
      box.appendChild(chip);
    });
    slotState.excluded.forEach(function (n) {
      var chip = ce("span", "filter-chip excluded", "제외 " + pad2(n));
      var x = ce("button", "", "×");
      x.type = "button";
      x.setAttribute("aria-label", "제외수 " + n + " 제거");
      x.addEventListener("click", function () {
        slotState.excluded = slotState.excluded.filter(function (v) { return v !== n; });
        renderFilterSummary();
      });
      chip.appendChild(x);
      box.appendChild(chip);
    });
    box.appendChild(ce("span", "hint", slotState.spread ? "분산 모드 ON" : "분산 모드 OFF"));
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      ta.remove();
      return !!ok;
    } catch (e) { return false; }
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () {
        return Promise.resolve(fallbackCopy(text));
      });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function slotText() {
    var lines = [CFG.SITE_NAME + " 슬롯 추천 5게임 (" + nowStamp() + ")"];
    slotState.games.forEach(function (g) {
      lines.push(g.key + ": " + g.numbers.map(pad2).join(" "));
    });
    var meta = [];
    if (slotState.fixed.length) meta.push("고정수 " + slotState.fixed.map(pad2).join(","));
    if (slotState.excluded.length) meta.push("제외수 " + slotState.excluded.map(pad2).join(","));
    meta.push("분산 모드 " + (slotState.spread ? "ON" : "OFF"));
    lines.push(meta.join(" / "));
    lines.push("1게임당 1/8,145,060 확률은 동일 · 재미·참고용");
    return lines.join("\n");
  }

  function copyAllText() {
    if (!slotState.games.length) { toast("먼저 슬롯을 돌려 주세요"); return; }
    copyText(slotText()).then(function (ok) {
      toast(ok ? "5게임을 클립보드에 복사했어요" : "복사에 실패했어요. 화면에서 길게 눌러 직접 복사해 주세요");
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawSlotCardCanvas() {
    var W = 1080, H = 1350;
    var c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    var ctx = c.getContext("2d");
    if (!ctx) return null;

    /* 주식메이트 패밀리 룩: 클린 화이트/슬레이트 + --brand #1f5fd6 포인트 */
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#ffffff");
    bg.addColorStop(0.58, "#ffffff");
    bg.addColorStop(1, "#eef1f5");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "#1f5fd6";
    ctx.fillRect(0, 0, W, 16);

    ctx.strokeStyle = "rgba(31, 95, 214, 0.10)";
    ctx.lineWidth = 28;
    ctx.beginPath(); ctx.arc(1010, 80, 200, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(40, 1310, 170, 0, Math.PI * 2); ctx.stroke();

    var fontStack = "Pretendard, 'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif";

    /* 브랜드 필 */
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = "800 25px " + fontStack;
    var brandText = CFG.SITE_NAME + " · 슬롯 추천 5게임";
    var bw = ctx.measureText(brandText).width;
    roundRect(ctx, 48, 46, bw + 44, 52, 26);
    ctx.fillStyle = "#e8f0fe";
    ctx.fill();
    ctx.fillStyle = "#0b3f9e";
    ctx.fillText(brandText, 70, 73);

    /* 제목 */
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#101418";
    ctx.font = "900 52px " + fontStack;
    ctx.fillText("이번 주 슬롯 추천 번호", 52, 170);

    ctx.fillStyle = "#5a6572";
    ctx.font = "500 25px " + fontStack;
    var metaBits = [nowStamp(), slotState.spread ? "분산 모드 ON" : "분산 모드 OFF"];
    if (slotState.fixed.length) metaBits.push("고정수 " + slotState.fixed.map(pad2).join("·"));
    if (slotState.excluded.length) metaBits.push("제외수 " + slotState.excluded.length + "개");
    ctx.fillText(metaBits.join(" · "), 52, 214);

    var colors = {
      b1: ["#f5c400", "#1a1400"],
      b2: ["#2563eb", "#ffffff"],
      b3: ["#d92d20", "#ffffff"],
      b4: ["#5a6373", "#ffffff"],
      b5: ["#0f7b3f", "#ffffff"]
    };

    var rowY = 258;
    var rowH = 172;
    slotState.games.forEach(function (game, i) {
      var y = rowY + i * rowH;
      roundRect(ctx, 44, y, W - 88, 150, 26);
      ctx.fillStyle = "#eef1f5";
      ctx.fill();
      ctx.strokeStyle = "#dde3ea";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#1f5fd6";
      ctx.beginPath(); ctx.arc(116, y + 62, 36, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "900 38px " + fontStack;
      ctx.fillText(game.key, 116, y + 65);

      var bx = 208;
      game.numbers.forEach(function (n) {
        var pair = colors[ballClass(n)];
        ctx.fillStyle = pair[0];
        ctx.beginPath(); ctx.arc(bx, y + 62, 42, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = pair[1];
        ctx.font = "900 36px " + fontStack;
        ctx.fillText(pad2(n), bx, y + 65);
        bx += 100;
      });

      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#5a6572";
      ctx.font = "600 24px " + fontStack;
      var st = game.stats || C.numberStats(game.numbers);
      ctx.fillText("홀 " + st.odd + " : 짝 " + st.even + "  ·  합계 " + st.sum + "  ·  번호대 " + st.bands.join("-"), 208, y + 132);
    });

    ctx.strokeStyle = "#dde3ea";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(48, 1156); ctx.lineTo(W - 48, 1156); ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#101418";
    ctx.font = "700 28px " + fontStack;
    ctx.fillText("1게임당 1/8,145,060 확률은 동일 · 재미·참고용", W / 2, 1204);

    ctx.fillStyle = "#5a6572";
    ctx.font = "500 21px " + fontStack;
    ctx.fillText("동행복권·기획예산처·복권위원회 공식·제휴 서비스가 아닌 비공식 정보·재미 서비스입니다.", W / 2, 1248);
    ctx.fillText("만 19세 미만 청소년은 복권을 구매할 수 없습니다. 과도한 구매 주의 · 도박 문제 상담 1336", W / 2, 1284);
    ctx.fillStyle = "#0b3f9e";
    ctx.font = "700 20px " + fontStack;
    ctx.fillText(CFG.SITE_NAME_EN + " · " + CFG.SITE_NAME, W / 2, 1326);

    return c;
  }

  function exportSlotImage() {
    if (!slotState.games.length) { toast("먼저 슬롯을 돌려 주세요"); return; }
    var c = drawSlotCardCanvas();
    if (!c) { toast("이 브라우저에서는 이미지 저장을 지원하지 않아요"); return; }
    var filename = "lottocheckmate-slot-" + fileStamp() + ".png";
    function trigger(url, revoke) {
      var a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (revoke) setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast("이미지 카드 PNG를 저장했어요");
    }
    try {
      if (c.toBlob) {
        c.toBlob(function (blob) {
          if (blob && window.URL && URL.createObjectURL) trigger(URL.createObjectURL(blob), true);
          else trigger(c.toDataURL("image/png"), false);
        }, "image/png");
      } else {
        trigger(c.toDataURL("image/png"), false);
      }
    } catch (e) {
      toast("이미지 저장 중 문제가 생겼어요");
    }
  }

  function loadHistory() {
    try {
      var raw = localStorage.getItem(STORAGE.SLOT_HISTORY || "lcm_slot_history");
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function persistHistory(arr) {
    try { localStorage.setItem(STORAGE.SLOT_HISTORY || "lcm_slot_history", JSON.stringify(arr)); } catch (e) {}
  }
  function saveToHistory() {
    if (!slotState.games.length) { toast("먼저 슬롯을 돌려 주세요"); return; }
    var item = {
      id: Date.now(),
      savedAt: new Date().toISOString(),
      meta: {
        fixed: slotState.meta ? slotState.meta.fixed.slice() : [],
        excluded: slotState.meta ? slotState.meta.excluded.slice() : [],
        spread: slotState.meta ? slotState.meta.spread : slotState.spread
      },
      games: slotState.games.map(function (g) {
        return { key: g.key, label: g.label, numbers: g.numbers.slice(), stats: g.stats };
      })
    };
    var list = loadHistory();
    list.unshift(item);
    list = list.slice(0, 20);
    persistHistory(list);
    renderHistory();
    toast("내 기록 보관함에 저장했어요 (이 브라우저에만)");
  }
  function renderHistory() {
    var box = qs("#slot-history-list");
    if (!box) return;
    var list = loadHistory();
    box.innerHTML = "";
    if (!list.length) {
      box.appendChild(ce("p", "empty-state", "보관한 기록이 없습니다."));
      return;
    }
    list.forEach(function (item) {
      var row = ce("div", "history-item");
      row.setAttribute("data-id", String(item.id));
      var main = ce("div", "history-main");
      var dt = new Date(item.savedAt);
      var when = isNaN(dt.getTime())
        ? String(item.savedAt || "")
        : (dt.getFullYear() + "." + pad2(dt.getMonth() + 1) + "." + pad2(dt.getDate()) + " " + pad2(dt.getHours()) + ":" + pad2(dt.getMinutes()));
      var bits = [when, (item.meta && item.meta.spread) ? "분산 ON" : "분산 OFF"];
      if (item.meta && item.meta.fixed && item.meta.fixed.length) bits.push("고정수 " + item.meta.fixed.map(pad2).join("·"));
      main.appendChild(ce("span", "history-date", bits.join(" · ")));
      var numsText = (item.games || []).map(function (g) {
        return g.key + " " + g.numbers.map(pad2).join(" ");
      }).join("  /  ");
      main.appendChild(ce("span", "history-nums", numsText));
      row.appendChild(main);

      var actions = ce("div", "history-actions");
      var viewBtn = ce("button", "btn btn-ghost", "결과 보기");
      viewBtn.type = "button";
      viewBtn.addEventListener("click", function () {
        if (!item.games || !item.games.length) return;
        slotState.games = item.games;
        slotState.meta = item.meta || { fixed: [], excluded: [], spread: false };
        var results = qs("#slot-results");
        results.innerHTML = "";
        item.games.forEach(function (g) { results.appendChild(buildGameCard(g, "slot")); });
        qs("#slot-result-meta").textContent = "보관함에서 불러옴 · " + when;
        toast("보관한 게임을 불러왔어요");
        var card = qs("#slot-results-card");
        if (card && card.scrollIntoView) card.scrollIntoView({ block: "nearest" });
      });
      var delBtn = ce("button", "btn btn-ghost", "삭제");
      delBtn.type = "button";
      delBtn.addEventListener("click", function () {
        var next = loadHistory().filter(function (x) { return x.id !== item.id; });
        persistHistory(next);
        renderHistory();
      });
      actions.appendChild(viewBtn);
      actions.appendChild(delBtn);
      row.appendChild(actions);
      box.appendChild(row);
    });
  }

  function initSlot() {
    if (!qs("#slot-machine")) return;

    var spreadInput = qs("#slot-spread");
    slotState.spread = spreadInput ? !!spreadInput.checked : true;
    if (spreadInput) {
      spreadInput.addEventListener("change", function () {
        slotState.spread = !!spreadInput.checked;
        renderFilterSummary();
      });
    }

    qs("#slot-spin").addEventListener("click", handleSpin);
    qs("#sound-toggle").addEventListener("click", toggleSound);
    qs("#slot-open-fixed").addEventListener("click", openFixedModal);
    qs("#slot-clear-fixed").addEventListener("click", clearFilters);
    qs("#slot-copy").addEventListener("click", copyAllText);
    qs("#slot-save-img").addEventListener("click", exportSlotImage);
    qs("#slot-save-history").addEventListener("click", saveToHistory);
    var slotFavAll = qs("#slot-fav-all");
    if (slotFavAll) slotFavAll.addEventListener("click", saveAllSlotFavorites);

    var historyClear = qs("#history-clear");
    if (historyClear) {
      historyClear.addEventListener("click", function () {
        persistHistory([]);
        renderHistory();
        toast("보관함을 비웠어요");
      });
    }

    buildPickGrids();
    qsa("[data-close-modal]").forEach(function (el) {
      el.addEventListener("click", closeFixedModal);
    });
    qs("#modal-apply").addEventListener("click", applyModal);
    qs("#modal-reset").addEventListener("click", function () {
      modalDraft.fixed = [];
      modalDraft.excluded = [];
      var msgEl = qs("#modal-msg");
      if (msgEl) msgEl.textContent = "";
      updateModalUI();
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        var modal = qs("#modal-fixed");
        if (modal && !modal.hidden) closeFixedModal();
      }
    });

    renderFilterSummary();
    renderHistory();
  }

  /* ------------------------------------------------------------ 3) 사주·띠 */
  var sajuState = { result: null, animating: false };

  function renderSaju(result) {
    var out = qs("#saju-output");
    if (!out) return;
    out.hidden = false;
    var inp = result.input;
    var z = result.zodiac;
    var el = result.elements;

    qs("#saju-zodiac-title").textContent =
      (inp.name ? "“" + inp.name + "” · " : "") + inp.year + "년 " + inp.month + "월 " + inp.day + "일생 · " + z.label;

    var chips = qs("#saju-zodiac-chips");
    chips.innerHTML = "";
    chips.appendChild(ce("span", "zodiac-chip", z.animal + "띠"));
    chips.appendChild(ce("span", "zodiac-chip", z.ganjiFull + " · 60갑자"));
    chips.appendChild(ce("span", "zodiac-chip", "천간 " + z.stem + "(" + z.stemElement + ")"));
    chips.appendChild(ce("span", "zodiac-chip", "지지 " + z.branch + "(" + z.branchElement + ")"));
    if (z.beforeIpchun) {
      chips.appendChild(ce("span", "zodiac-chip gold", "입춘(2/4) 이전 출생 → " + z.pillarYear + "년 간지 적용"));
    }
    chips.appendChild(ce("span", "zodiac-chip gold", inp.round + "회 기준"));

    var pg = qs("#saju-pillars");
    pg.innerHTML = "";
    [["year", "년주"], ["month", "월주"], ["day", "일주"], ["hour", "시주"]].forEach(function (d) {
      var p = result.pillars[d[0]];
      var card = ce("div", "pillar-card" + (p ? "" : " empty"));
      card.setAttribute("data-pillar", d[0]);
      card.appendChild(ce("span", "pillar-name", d[1]));
      if (p) {
        card.appendChild(ce("span", "pillar-text", p.text));
        card.appendChild(ce("span", "pillar-el", "천간 " + p.stemElement + " · 지지 " + p.branchElement));
      } else {
        card.appendChild(ce("span", "pillar-text", "시간 모름"));
        card.appendChild(ce("span", "pillar-el", "시주 제외"));
      }
      pg.appendChild(card);
    });

    var chart = qs("#saju-elements");
    chart.innerHTML = "";
    var clsMap = { 목: "mok", 화: "hwa", 토: "to", 금: "geum", 수: "su" };
    el.order.forEach(function (key) {
      var row = ce("div", "el-row" + (key === el.deficient ? " is-deficient" : ""));
      row.setAttribute("data-el", key);
      row.setAttribute("data-pct", el.pct[key].toFixed(1));
      row.appendChild(ce("span", "el-name", C.ELEMENT_INFO[key].label));
      var track = ce("div", "el-bar-track");
      var bar = ce("div", "el-bar el-" + clsMap[key]);
      bar.style.width = (el.pct[key] > 0 ? Math.max(el.pct[key], 3) : 0) + "%";
      track.appendChild(bar);
      row.appendChild(track);
      row.appendChild(ce("span", "el-pct", el.pct[key].toFixed(1) + "%"));
      row.appendChild(ce("span", "el-count", el.counts[key] + "개"));
      chart.appendChild(row);
    });

    var adv = qs("#saju-advice");
    adv.innerHTML = "";
    var head = ce("div");
    head.appendChild(document.createTextNode("가장 부족한 오행은 "));
    head.appendChild(ce("strong", "", el.deficientInfo.label + " · " + el.deficientInfo.keyword));
    head.appendChild(document.createTextNode(" (" + el.pct[el.deficient].toFixed(1) + "%)"));
    adv.appendChild(head);
    adv.appendChild(ce("p", "", el.deficientInfo.advice));
    adv.appendChild(ce("p", "", "B 게임은 " + el.deficientInfo.label + " 번호(" + el.deficientInfo.digits + ")를 2개 이상 담았고, C 게임은 " + z.animal + "띠의 지지 오행(" + z.branchElement + ")과 천간 오행(" + z.stemElement + ") 번호를 배치했어요."));
    adv.appendChild(ce("p", "hint", "사주 오행 풀이와 번호 조합은 재미·참고용입니다. 같은 이름·생년월일·시진·회차는 항상 같은 5게임이 나오고, 회차가 바뀌면 새 5게임이 생성됩니다. (시드 " + result.seedCode + ")"));

    var hourText = inp.hourBranch >= 0 ? "시진 " + C.BRANCHES[inp.hourBranch] + "시" : "시간 모름";
    qs("#saju-games-meta").textContent = inp.round + "회 · " + inp.birthDate + " · " + hourText + " · 시드 " + result.seedCode;

    var list = qs("#saju-games");
    list.innerHTML = "";
    result.games.forEach(function (g) { list.appendChild(buildGameCard(g, "saju")); });

    var reels = qs("#saju-reels");
    if (reels) reels.hidden = true;
    var reveal = qs("#saju-slot-reveal");
    if (reveal) reveal.disabled = false;
  }

  function revealSajuWithSlot() {
    var result = sajuState.result;
    if (!result) { toast("먼저 사주 번호를 계산해 주세요"); return; }
    if (sajuState.animating) return;
    var reels = qs("#saju-reels");
    var list = qs("#saju-games");
    var btn = qs("#saju-slot-reveal");
    if (!reels || !list) return;
    reels.hidden = false;
    list.innerHTML = "";
    btn.disabled = true;
    sajuState.animating = true;

    animateLines(reels, result.games, {
      onLine: function (i) { list.appendChild(buildGameCard(result.games[i], "saju")); },
      done: function () {
        sajuState.animating = false;
        btn.disabled = false;
      }
    });
  }

  function initSaju() {
    var form = qs("#saju-form");
    if (!form) return;
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var msgEl = qs("#saju-msg");
      msgEl.textContent = "";
      msgEl.classList.remove("ok");

      var name = qs("#saju-name").value;
      var bd = qs("#saju-birthdate").value;
      var hour = qs("#saju-hour").value;
      var round = qs("#saju-round").value;

      if (!bd) {
        msgEl.textContent = "생년월일을 입력해 주세요.";
        var bdInput = qs("#saju-birthdate");
        if (bdInput && bdInput.focus) bdInput.focus();
        return;
      }

      var result;
      try {
        result = C.generateSajuGames({ name: name, birthDate: bd, hourBranch: Number(hour), round: Number(round) });
      } catch (err) {
        msgEl.textContent = (err && err.message) || "입력을 확인해 주세요.";
        return;
      }
      sajuState.result = result;
      renderSaju(result);
      gaEvent("saju_generate", { round: result.input.round, has_hour: Number(hour) >= 0 ? 1 : 0 });
      toast(result.input.round + "회 사주 5게임을 계산했어요");
    });

    var reveal = qs("#saju-slot-reveal");
    if (reveal) reveal.addEventListener("click", revealSajuWithSlot);
    var sajuFavAll = qs("#saju-fav-all");
    if (sajuFavAll) sajuFavAll.addEventListener("click", saveAllSajuFavorites);
  }

  /* ------------------------------------------------------------ 4) 실수령 계산기 */
  function initTax() {
    var input = qs("#tax-amount");
    if (!input) return;

    function parseAmount() {
      return Number(String(input.value).replace(/[^0-9]/g, "")) || 0;
    }
    function render() {
      var amount = parseAmount();
      var t = C.calcTax(amount);
      qs("#tax-net").textContent = won(t.net);
      qs("#tax-rate").textContent = "실수령률 " + (amount > 0 ? t.netRate.toFixed(1) : "0.0") + "%";
      qs("#tax-gross").textContent = won(t.amount);
      qs("#tax-deduction").textContent = t.isTaxFree ? "— (비과세)" : won(t.ticketDeduction);
      qs("#tax-base").textContent = t.isTaxFree ? "—" : won(t.taxableBase);
      qs("#tax-bracket-note").textContent = t.bracketLabel;
      qs("#tax-income").textContent = won(t.incomeTax);
      qs("#tax-local").textContent = won(t.localTax);
      qs("#tax-total").textContent = won(t.totalTax);
      qs("#tax-bar-tax-label").textContent = won(t.totalTax);
      qs("#tax-bar-net-label").textContent = won(t.net);
      var taxPct = amount > 0 ? (t.totalTax / t.amount * 100) : 0;
      var netPct = amount > 0 ? (t.net / t.amount * 100) : 0;
      qs("#tax-bar-tax").style.width = taxPct.toFixed(2) + "%";
      qs("#tax-bar-net").style.width = netPct.toFixed(2) + "%";
      qs("#tax-result").setAttribute("data-bracket", t.bracket);
      taxState.net = t.net;
      taxState.amount = amount;
      updateDreamCalc(t.net);
    }

    if (parseAmount() > 0) input.value = comma(parseAmount());
    input.addEventListener("input", function () {
      input.value = input.value.replace(/[^0-9]/g, "").slice(0, 15);
      render();
    });
    input.addEventListener("blur", function () {
      var n = parseAmount();
      input.value = n > 0 ? comma(n) : "";
      render();
    });
    qsa("#tax-quick button").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var n = Number(btn.getAttribute("data-amount"));
        input.value = comma(n);
        render();
      });
    });
    render();
  }

  /* ------------------------------------------------------------ 5) D-Day */
  function initDday() {
    var input = qs("#dday-date");
    if (!input) return;

    function setDash() {
      qs("#dday-start").textContent = "—";
      qs("#dday-expire").textContent = "—";
      qs("#dday-left").textContent = "—";
    }
    function render() {
      var val = input.value;
      if (!val) { setDash(); return; }
      var res;
      try { res = C.calcDeadline(val); } catch (e) { setDash(); return; }
      qs("#dday-start").textContent = res.startDate + " (" + res.startWeekday + ")";
      qs("#dday-expire").textContent = res.expireDate + " (" + res.expireWeekday + ")";
      var box = qs("#dday-left-box");
      qs("#dday-left").textContent = res.label;
      box.classList.toggle("dday-expired", res.expired);
      qs("#dday-note").textContent = res.expired
        ? "이 추첨일의 지급기한(" + res.expireDate + ")이 지났습니다. 기한이 지난 당첨금은 지급되지 않습니다."
        : "로또 당첨금은 추첨일 다음 날부터 지급되며, 지급기한은 추첨일로부터 1년(" + res.expireDate + "까지)입니다. 오늘(" + res.today + ") 기준 남은 일수는 " + res.daysLeft + "일입니다.";
    }
    input.addEventListener("input", render);
    input.addEventListener("change", render);
    render();
  }

  /* ------------------------------------------------------------ v2: ⭐ 즐겨찾기 저장함 */
  var favState = { grading: null };

  function loadFavorites() {
    try {
      var raw = localStorage.getItem(STORAGE.FAVORITES || "lcm_favorites");
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function persistFavorites(arr) {
    try { localStorage.setItem(STORAGE.FAVORITES || "lcm_favorites", JSON.stringify(arr)); } catch (e) {}
  }
  function favSourceClass(source) {
    if (source === "슬롯") return "slot";
    if (source === "사주") return "saju";
    if (source === "꿈해몽") return "dream";
    return "etc";
  }
  function saveFavorite(source, numbers, label, opts) {
    opts = opts || {};
    if (!numbers || numbers.length !== 6) return false;
    var nums = numbers.slice().sort(function (a, b) { return a - b; });
    var list = loadFavorites();
    var sig = nums.join(",");
    var dup = list.some(function (it) {
      return it.source === source && (it.numbers || []).join(",") === sig;
    });
    if (dup) {
      if (!opts.silent) toast("이미 즐겨찾기에 저장된 번호예요");
      return false;
    }
    var item = {
      id: Date.now() + "-" + Math.floor(Math.random() * 100000),
      savedAt: new Date().toISOString(),
      source: source,
      label: label || source,
      memo: opts.memo ? String(opts.memo).slice(0, 40) : "",
      numbers: nums
    };
    list.unshift(item);
    list = list.slice(0, 50);
    persistFavorites(list);
    renderFavorites();
    if (!opts.silent) toast("⭐ 즐겨찾기 저장함에 저장했어요 (이 브라우저에만)");
    return true;
  }
  function deleteFavorite(id) {
    var next = loadFavorites().filter(function (x) { return x.id !== id; });
    persistFavorites(next);
    if (favState.grading) delete favState.grading[id];
    renderFavorites();
    toast("즐겨찾기에서 삭제했어요");
  }

  function renderFavorites() {
    var box = qs("#fav-list");
    if (!box) return;
    var list = loadFavorites();
    var countEl = qs("#fav-count");
    if (countEl) countEl.textContent = list.length + "세트";
    box.innerHTML = "";
    if (!list.length) {
      box.appendChild(ce("p", "empty-state", "저장한 즐겨찾기 번호가 없습니다. 슬롯·사주·꿈해몽 결과의 [⭐ 즐겨찾기 저장] 버튼을 누르면 여기에 모여요."));
      var sum0 = qs("#fav-grade-summary");
      if (sum0) sum0.textContent = "";
      return;
    }
    list.forEach(function (item) {
      var row = ce("div", "fav-item");
      row.setAttribute("data-id", String(item.id));
      row.setAttribute("data-source", String(item.source || ""));
      row.setAttribute("data-numbers", (item.numbers || []).join(","));

      var main = ce("div", "fav-main");
      var head = ce("div", "fav-head");
      head.appendChild(ce("span", "fav-source src-" + favSourceClass(item.source), String(item.source || "저장")));
      head.appendChild(ce("strong", "fav-label", item.label || item.source || "내 번호"));
      head.appendChild(ce("span", "fav-time", stampFromIso(item.savedAt)));
      main.appendChild(head);

      var balls = ce("div", "ball-row fav-balls");
      (item.numbers || []).forEach(function (n) { balls.appendChild(makeBall(n, { sm: true })); });
      main.appendChild(balls);

      var memoInput = document.createElement("input");
      memoInput.type = "text";
      memoInput.className = "fav-memo-input";
      memoInput.maxLength = 40;
      memoInput.placeholder = "메모 라벨 (선택)";
      memoInput.value = item.memo || "";
      memoInput.setAttribute("aria-label", (item.label || item.source || "즐겨찾기") + " 메모 라벨");
      memoInput.addEventListener("input", function () {
        var list2 = loadFavorites();
        for (var k = 0; k < list2.length; k++) {
          if (String(list2[k].id) === String(item.id)) { list2[k].memo = memoInput.value.slice(0, 40); break; }
        }
        persistFavorites(list2);
      });
      main.appendChild(memoInput);
      row.appendChild(main);

      var actions = ce("div", "fav-actions");
      if (favState.grading && favState.grading[item.id]) {
        var g = favState.grading[item.id];
        var badge = ce("span", "rank-badge fav-grade-badge rank-" + g.rank, g.rank > 0 ? (g.rank + "등 · " + g.round + "회") : "미당첨");
        badge.setAttribute("data-rank", String(g.rank));
        if (g.round != null) badge.setAttribute("data-round", String(g.round));
        actions.appendChild(badge);
      }
      var del = ce("button", "btn btn-ghost fav-delete", "삭제");
      del.type = "button";
      del.setAttribute("aria-label", (item.label || "즐겨찾기") + " 삭제");
      del.addEventListener("click", function () { deleteFavorite(item.id); });
      actions.appendChild(del);
      row.appendChild(actions);
      box.appendChild(row);
    });
  }

  function gradeFavorites() {
    var list = loadFavorites();
    if (!list.length) { toast("먼저 즐겨찾기에 번호를 저장해 주세요"); return; }
    var recent = DRAWS.slice(0, 10);
    var grading = {};
    var bestAll = null;
    list.forEach(function (item) {
      var best = { rank: 0, round: null, matches: 0 };
      recent.forEach(function (d) {
        var r = C.getRank(item.numbers || [], d);
        if (r.rank > 0 && (best.rank === 0 || r.rank < best.rank)) {
          best = { rank: r.rank, round: d.round, matches: r.matches };
        } else if (r.rank === 0 && r.matches > best.matches) {
          best.matches = r.matches;
        }
      });
      grading[item.id] = best;
      if (best.rank > 0 && (!bestAll || best.rank < bestAll.rank)) {
        bestAll = { rank: best.rank, round: best.round, label: item.label || item.source || "" };
      }
    });
    favState.grading = grading;
    gaEvent("favorite_check", { count: list.length });
    renderFavorites();
    var sum = qs("#fav-grade-summary");
    if (sum) {
      sum.textContent = bestAll
        ? ("저장 " + list.length + "세트 채점 완료 · 최고 등수 " + bestAll.rank + "등 (" + bestAll.round + "회 · " + bestAll.label + ")")
        : ("저장 " + list.length + "세트 채점 완료 · 최근 10회 일치 3개 이상 없음 (미당첨)");
    }
    toast("저장한 " + list.length + "세트를 최근 10회와 채점했어요");
  }

  function saveAllSlotFavorites() {
    if (!slotState.games.length) { toast("먼저 슬롯을 돌려 주세요"); return; }
    var n = 0;
    slotState.games.forEach(function (g) {
      if (saveFavorite("슬롯", g.numbers, "슬롯 " + g.key, { silent: true })) n++;
    });
    renderFavorites();
    toast(n ? ("슬롯 " + n + "게임을 즐겨찾기에 저장했어요") : "이미 즐겨찾기에 저장된 번호예요");
  }
  function saveAllSajuFavorites() {
    var res = sajuState.result;
    if (!res || !res.games || !res.games.length) { toast("먼저 사주 번호를 계산해 주세요"); return; }
    var n = 0;
    res.games.forEach(function (g) {
      var theme = g.label ? " " + String(g.label).replace(/^[A-E]\s+/, "") : "";
      if (saveFavorite("사주", g.numbers, "사주 " + g.key + theme, { silent: true })) n++;
    });
    renderFavorites();
    toast(n ? ("사주 " + n + "게임을 즐겨찾기에 저장했어요") : "이미 즐겨찾기에 저장된 번호예요");
  }
  function initFavoritesPanel() {
    var btn = qs("#fav-grade");
    if (btn) btn.addEventListener("click", gradeFavorites);
    renderFavorites();
  }

  /* ------------------------------------------------------------ v2: ⭐ 헤더 즐겨찾기 모달 */
  function initBookmarkModal() {
    var openBtn = qs("#fav-open");
    var modal = qs("#modal-bookmark");
    if (!openBtn || !modal) return;
    function open() {
      var u = qs("#bookmark-url");
      if (u) u.textContent = location.href;
      modal.hidden = false;
      var c = qs("#bookmark-copy");
      if (c && c.focus) c.focus();
    }
    function close() { modal.hidden = true; }
    openBtn.addEventListener("click", open);
    qsa("[data-close-bookmark]", modal).forEach(function (el) { el.addEventListener("click", close); });
    var copyBtn = qs("#bookmark-copy");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        copyText(location.href).then(function (ok) {
          toast(ok ? "현재 주소를 클립보드에 복사했어요" : "복사에 실패했어요. 주소창의 주소를 직접 복사해 주세요");
        });
      });
    }
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && !modal.hidden) close();
    });
  }

  /* ------------------------------------------------------------ v2: 📺 다음 추첨 카운트다운 */
  var countdownTimer = null;
  function updateCountdown() {
    var timeEl = qs("#countdown-time");
    if (!timeEl) return;
    var res = C.computeNextDraw(Date.now(), NEXT_DRAW);
    timeEl.textContent = res.label;
    var meta = qs("#countdown-meta");
    if (meta) meta.textContent = res.round + "회 · " + res.date + " (" + res.weekday + ") " + res.time + " " + res.tz;
    var chip = qs("#next-draw-chip");
    if (chip) chip.textContent = "다음 추첨 " + res.round + "회 · " + res.date + " (" + res.weekday + ") " + res.time + " " + res.tz;
    var box = qs("#next-draw-countdown");
    if (box) {
      box.setAttribute("data-round", String(res.round));
      box.setAttribute("data-target-ms", String(res.targetMs));
      box.setAttribute("data-label", res.label);
    }
  }
  function initCountdown() {
    if (!qs("#countdown-time")) return;
    updateCountdown();
    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = setInterval(updateCountdown, 1000);
  }

  /* ------------------------------------------------------------ v2: 📊 최근 10회 실측 통계 + 평균 몇 년 계산기 */
  var lifeState = { weekly: 5000 };

  function renderLifeCalc(weekly) {
    var res = C.calcAvgYears(weekly);
    lifeState.weekly = res.weeklySpend;
    qs("#life-games-week").textContent = comma(res.gamesPerWeek) + "게임";
    qs("#life-games-year").textContent = comma(res.gamesPerYear) + "게임";
    qs("#life-years").textContent = res.yearsRounded != null ? ("약 " + comma(res.yearsRounded) + "년") : "—";
    qs("#life-total").textContent = res.totalCostLabel;
    var warn = qs("#life-warn");
    if (warn) warn.hidden = !(res.weeklySpend > 10000);
    var box = qs("#life-calc");
    if (box) {
      box.setAttribute("data-weekly", String(res.weeklySpend));
      box.setAttribute("data-years", res.yearsRounded != null ? String(res.yearsRounded) : "");
      box.setAttribute("data-games-year", String(res.gamesPerYear));
    }
  }

  function initLifeCalc() {
    var range = qs("#life-spend-range");
    var input = qs("#life-spend");
    if (!range || !input) return;
    function clamp(n) { return Math.max(1000, Math.min(100000, n)); }
    function fromRange() {
      var n = clamp(parseDigits(range.value));
      input.value = comma(n);
      renderLifeCalc(n);
    }
    function fromInput(syncAll) {
      var n = clamp(parseDigits(input.value));
      input.value = comma(n);
      range.value = String(syncAll ? Math.round(n / 1000) * 1000 : n);
      renderLifeCalc(n);
    }
    range.addEventListener("input", fromRange);
    range.addEventListener("change", fromRange);
    input.addEventListener("input", function () { fromInput(false); });
    input.addEventListener("blur", function () { fromInput(true); });
    fromRange();
  }

  function initStats() {
    var card = qs("#stats-card");
    if (!card) return;
    var st = C.analyzeDrawStats(DRAWS.slice(0, 10), 10);

    var top = qs("#stats-top5");
    top.innerHTML = "";
    st.top5.forEach(function (t, i) {
      var chip = ce("div", "top5-chip");
      chip.setAttribute("data-n", String(t.n));
      chip.setAttribute("data-count", String(t.count));
      chip.appendChild(ce("span", "top5-rank", String(i + 1)));
      chip.appendChild(makeBall(t.n, { sm: true }));
      chip.appendChild(ce("span", "top5-count", t.count + "회"));
      top.appendChild(chip);
    });

    var missCount = qs("#stats-missing-count");
    if (missCount) missCount.textContent = st.missing.length + "개";
    var missBox = qs("#stats-missing");
    missBox.innerHTML = "";
    st.missing.forEach(function (n) { missBox.appendChild(makeBall(n, { sm: true })); });

    var pl = qs("#stats-parity-label");
    if (pl) pl.textContent = "홀 " + st.odd + " (" + st.oddPct.toFixed(1) + "%) · 짝 " + st.even + " (" + st.evenPct.toFixed(1) + "%)";
    var oddBar = qs("#stats-parity-odd");
    var evenBar = qs("#stats-parity-even");
    if (oddBar) oddBar.style.width = st.oddPct.toFixed(1) + "%";
    if (evenBar) evenBar.style.width = st.evenPct.toFixed(1) + "%";

    var bc = qs("#stats-bands");
    bc.innerHTML = "";
    st.bands.forEach(function (c, i) {
      var row = ce("div", "band-row");
      row.setAttribute("data-band", BAND_LABELS[i]);
      row.setAttribute("data-count", String(c));
      row.appendChild(ce("span", "band-name", BAND_LABELS[i]));
      var track = ce("div", "band-track");
      var bar = ce("div", "band-bar band-b" + (i + 1));
      bar.style.width = (st.totalNumbers > 0 ? (c / st.totalNumbers * 100) : 0).toFixed(1) + "%";
      track.appendChild(bar);
      row.appendChild(track);
      row.appendChild(ce("span", "band-pct", st.bandPcts[i].toFixed(1) + "%"));
      row.appendChild(ce("span", "band-count", c + "개"));
      bc.appendChild(row);
    });

    card.setAttribute("data-total", String(st.totalNumbers));
    card.setAttribute("data-rounds", String(st.rounds));
    initLifeCalc();
  }

  /* ------------------------------------------------------------ v2: 🌙 꿈해몽 키워드 → 회차별 번호 */
  var dreamState = { current: null, animating: false };

  function makeDreamChip(d, popular) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "dream-chip" + (popular ? " popular" : "");
    b.setAttribute("data-id", d.id);
    b.setAttribute("data-keyword", d.keyword);
    b.textContent = d.keyword;
    b.addEventListener("click", function () { selectDream(d.id, true); });
    return b;
  }

  function renderDreamChips(query) {
    var box = qs("#dream-chips");
    if (!box) return;
    var matches = C.searchDreams(query || "");
    box.innerHTML = "";
    matches.forEach(function (d) {
      var chip = makeDreamChip(d, false);
      if (dreamState.current && dreamState.current.id === d.id) chip.classList.add("is-active");
      box.appendChild(chip);
    });
    var countEl = qs("#dream-all-count");
    if (countEl) countEl.textContent = String(query || "").trim() ? ("검색 결과 " + matches.length + "종") : ("전체 " + C.DREAM_KEYWORDS.length + "종");
    var empty = qs("#dream-empty");
    if (empty) empty.hidden = matches.length > 0;
  }

  function selectDream(id, scroll) {
    var roundEl = qs("#dream-round");
    var round = roundEl ? Number(roundEl.value) : NEXT_DRAW.round;
    var res;
    try { res = C.generateDreamNumbers(id, round); } catch (e) { toast((e && e.message) || "꿈 키워드를 찾을 수 없습니다"); return; }
    dreamState.current = res;
    var out = qs("#dream-result");
    if (!out) return;
    out.hidden = false;
    out.setAttribute("data-id", res.id);
    out.setAttribute("data-round", String(res.round));
    out.setAttribute("data-numbers", res.numbers.join(","));
    qs("#dream-title").textContent = "🌙 " + res.keyword;
    qs("#dream-line").textContent = res.line;
    qs("#dream-meta").textContent = res.round + "회 · 시드 " + res.seedCode;
    var balls = qs("#dream-balls");
    balls.innerHTML = "";
    balls.hidden = false;
    res.numbers.forEach(function (n) { balls.appendChild(makeBall(n)); });
    var reels = qs("#dream-reels");
    if (reels) { reels.hidden = true; resetReels(reels); }
    var reveal = qs("#dream-slot-reveal");
    if (reveal) reveal.disabled = false;
    qsa("#dream-panel .dream-chip").forEach(function (ch) {
      ch.classList.toggle("is-active", ch.getAttribute("data-id") === res.id);
    });
    gaEvent("dream_convert", { round: res.round });
    if (scroll && out.scrollIntoView) {
      out.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    }
  }

  function revealDreamWithSlot() {
    var res = dreamState.current;
    if (!res) { toast("먼저 꿈 키워드를 선택해 주세요"); return; }
    if (dreamState.animating) return;
    var reels = qs("#dream-reels");
    var balls = qs("#dream-balls");
    var btn = qs("#dream-slot-reveal");
    if (!reels || !balls) return;
    reels.hidden = false;
    balls.hidden = true;
    if (btn) btn.disabled = true;
    dreamState.animating = true;
    var games = [{ key: "꿈", numbers: res.numbers, stats: res.stats }];
    animateLines(reels, games, {
      done: function () {
        dreamState.animating = false;
        if (btn) btn.disabled = false;
        balls.hidden = false;
      }
    });
  }

  function saveDreamFavorite() {
    var res = dreamState.current;
    if (!res) { toast("먼저 꿈 키워드를 선택해 주세요"); return; }
    saveFavorite("꿈해몽", res.numbers, "꿈해몽 " + res.keyword);
  }

  function copyDreamNumbers() {
    var res = dreamState.current;
    if (!res) { toast("먼저 꿈 키워드를 선택해 주세요"); return; }
    var text = [
      CFG.SITE_NAME + " · 꿈해몽 번호 (" + res.round + "회)",
      "꿈 키워드: " + res.keyword,
      res.line,
      "번호: " + res.numbers.map(pad2).join(" "),
      "꿈해몽과 번호 변환은 재미·참고용이며 당첨을 보장하거나 확률을 높이지 않습니다."
    ].join("\n");
    copyText(text).then(function (ok) {
      toast(ok ? "꿈해몽 번호를 클립보드에 복사했어요" : "복사에 실패했어요. 화면에서 길게 눌러 직접 복사해 주세요");
    });
  }

  function initDream() {
    var panel = qs("#dream-panel");
    if (!panel) return;
    var pop = qs("#dream-popular");
    pop.innerHTML = "";
    C.DREAM_KEYWORDS.filter(function (d) { return d.popular; }).forEach(function (d) {
      pop.appendChild(makeDreamChip(d, true));
    });
    renderDreamChips("");
    var search = qs("#dream-search");
    if (search) search.addEventListener("input", function () { renderDreamChips(search.value); });
    var roundSel = qs("#dream-round");
    if (roundSel) roundSel.addEventListener("change", function () { if (dreamState.current) selectDream(dreamState.current.id, false); });
    var reveal = qs("#dream-slot-reveal");
    if (reveal) reveal.addEventListener("click", revealDreamWithSlot);
    var fav = qs("#dream-fav");
    if (fav) fav.addEventListener("click", saveDreamFavorite);
    var copy = qs("#dream-copy");
    if (copy) copy.addEventListener("click", copyDreamNumbers);
  }

  /* ------------------------------------------------------------ v2: 😱 1등 되면 뭐 하지? 인생 환산기 */
  var taxState = { net: 0, amount: 0 };
  var dreamCalcState = { last: null };

  function formatManwon(n) {
    if (n >= 10000) return comma(Math.round(n / 10000)) + "만 원";
    return won(n);
  }

  function updateDreamCalc(net) {
    var card = qs("#dream-calc");
    if (!card) return;
    if (net === undefined || net === null) net = taxState.net;
    var salaryInput = qs("#dream-salary");
    var livingInput = qs("#dream-living");
    var salary = salaryInput ? parseDigits(salaryInput.value) : 50000000;
    var living = livingInput ? parseDigits(livingInput.value) : 5000000;
    if (salary <= 0) salary = 50000000;
    if (living <= 0) living = 5000000;
    var res = C.calcDreamLife(net, { annualSalary: salary, monthlyLiving: living });
    dreamCalcState.last = res;
    qs("#dream-net-ref").textContent = won(res.net);
    qs("#dream-salary-years").textContent = "약 " + res.salaryYears.toFixed(1) + "년치";
    qs("#dream-living-years").textContent = "약 " + res.livingYears.toFixed(1) + "년";
    qs("#dream-soup").textContent = comma(res.soupBowls) + "그릇";
    qs("#dream-interest").textContent = "세전 " + won(res.interest.monthlyGross) + " · 세후 " + won(res.interest.monthlyNet);
    qs("#dream-salary-label").textContent = "세후 연봉 " + formatManwon(res.annualSalary) + " 기준";
    qs("#dream-living-label").textContent = "월 생활비 " + formatManwon(res.monthlyLiving) + " 기준";
    var aSalary = qs("#assump-salary");
    var aLiving = qs("#assump-living");
    var aSoup = qs("#assump-soup");
    var aInterest = qs("#assump-interest");
    if (aSalary) aSalary.textContent = "세후 연봉 " + formatManwon(res.annualSalary);
    if (aLiving) aLiving.textContent = "월 생활비 " + formatManwon(res.monthlyLiving);
    if (aSoup) aSoup.textContent = "국밥 " + won(res.soupPrice);
    if (aInterest) {
      aInterest.textContent = "예금 연 " + (res.annualRate * 100).toFixed(1) + "% 세후(이자소득세 " + (res.interestTaxRate * 100).toFixed(1) + "% 제외)";
    }
    card.setAttribute("data-net", String(res.net));
    card.setAttribute("data-salary-years", res.salaryYears.toFixed(1));
    card.setAttribute("data-living-years", res.livingYears.toFixed(1));
    card.setAttribute("data-soup", String(res.soupBowls));
    card.setAttribute("data-monthly-gross", String(res.interest.monthlyGross));
    card.setAttribute("data-monthly-net", String(res.interest.monthlyNet));
  }

  function initDreamCalc() {
    var card = qs("#dream-calc");
    if (!card) return;
    var salaryInput = qs("#dream-salary");
    var livingInput = qs("#dream-living");
    function bind(inp) {
      if (!inp) return;
      inp.addEventListener("input", function () {
        inp.value = inp.value.replace(/[^0-9]/g, "").slice(0, 12);
        updateDreamCalc(taxState.net);
      });
      inp.addEventListener("blur", function () {
        var n = parseDigits(inp.value);
        if (n > 0) inp.value = comma(n);
        updateDreamCalc(taxState.net);
      });
    }
    bind(salaryInput);
    bind(livingInput);
    if (salaryInput) salaryInput.value = comma(parseDigits(salaryInput.value) || 50000000);
    if (livingInput) livingInput.value = comma(parseDigits(livingInput.value) || 5000000);
    updateDreamCalc(taxState.net);
    var copyBtn = qs("#dream-calc-copy");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var r = dreamCalcState.last;
        if (!r) return;
        var assumpEl = qs("#dream-calc-assumptions");
        var assumpLine = assumpEl ? assumpEl.textContent.replace(/\s+/g, " ").trim() : "";
        var lines = [
          "😱 1등 되면 뭐 하지? — 세후 실수령 " + won(r.net) + " 기준",
          "· 세후 연봉 " + formatManwon(r.annualSalary) + " → 약 " + r.salaryYears.toFixed(1) + "년치",
          "· 월 생활비 " + formatManwon(r.monthlyLiving) + " → 약 " + r.livingYears.toFixed(1) + "년",
          "· 세후 국밥 한 그릇(" + won(r.soupPrice) + " 가정) → " + comma(r.soupBowls) + "그릇",
          "· 연 " + (r.annualRate * 100).toFixed(1) + "% 예금 단순 가정 → 월 이자 세전 " + won(r.interest.monthlyGross) + " / 세후 " + won(r.interest.monthlyNet) + " (이자소득세 " + (r.interestTaxRate * 100).toFixed(1) + "%)"
        ];
        if (assumpLine) lines.push(assumpLine);
        lines.push("※ 단순 예시이며 금리·세금·상품 조건에 따라 다릅니다. 투자 권유가 아닙니다.");
        var text = lines.join("\n");
        copyText(text).then(function (ok) {
          toast(ok ? "환산 결과 카드를 클립보드에 복사했어요" : "복사에 실패했어요. 화면에서 길게 눌러 직접 복사해 주세요");
        });
      });
    }
  }

  /* ------------------------------------------------------------ init */
  function init() {
    applyBrand();
    initTheme();
    var page = document.body ? document.body.getAttribute("data-page") : "home";
    if (page === "legal") return;

    bindNav();
    buildDrawHistory();
    renderHero(DRAWS.length ? DRAWS[0].round : 1256);
    initCountdown();
    initChecker();
    initFavoritesPanel();
    initBookmarkModal();
    initStats();
    initSlot();
    initSaju();
    initDream();
    initTax();
    initDreamCalc();
    initDday();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
