/* ETERNAL NIKAH — every value is derived from one timestamp; nothing is incremented. */
(function () {
  "use strict";
  var DAY = 86400000, HOUR = 3600000, MIN = 60000;

  /* ================= TIME ENGINE (pure functions) ================= */
  var fmtCache = {};
  function wallParts(ms, tz) {
    var f = fmtCache[tz] || (fmtCache[tz] = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", second: "numeric"
    }));
    var p = {};
    f.formatToParts(new Date(ms)).forEach(function (x) { if (x.type !== "literal") p[x.type] = +x.value; });
    return { y: p.year, mo: p.month, d: p.day, h: p.hour % 24, mi: p.minute, s: p.second, ms: ((ms % 1000) + 1000) % 1000 };
  }
  // Wall-clock reading expressed as if it were UTC, for calendar arithmetic.
  function asUTC(p) { return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s, p.ms || 0); }
  function zonedToEpoch(p, tz) {
    var wall = asUTC(p), guess = wall;
    for (var i = 0; i < 3; i++) guess = wall - (asUTC(wallParts(guess, tz)) - guess);
    return guess;
  }
  function daysInMonth(y, mo) { return new Date(Date.UTC(y, mo, 0)).getUTCDate(); }
  // Add calendar months; a missing day (31st, 29 Feb) falls back to the month's last day.
  function addMonths(p, n) {
    var idx = p.y * 12 + (p.mo - 1) + n, y = Math.floor(idx / 12), mo = idx - y * 12 + 1;
    return { y: y, mo: mo, d: Math.min(p.d, daysInMonth(y, mo)), h: p.h, mi: p.mi, s: p.s, ms: p.ms || 0 };
  }
  function parseStart(cfg) {
    var epoch = Date.parse(cfg.startISO);
    if (!isFinite(epoch)) return null;
    return { parts: wallParts(epoch, cfg.timeZone), epoch: epoch };
  }
  function elapsed(start, now, tz) {
    var total = Math.max(0, now - start.epoch);
    var wallNow = asUTC(wallParts(start.epoch + total, tz));
    var s = start.parts;
    var n = wallParts(start.epoch + total, tz);
    var months = (n.y - s.y) * 12 + (n.mo - s.mo);
    if (asUTC(addMonths(s, months)) > wallNow) months--;
    months = Math.max(0, months);
    var rest = Math.max(0, wallNow - asUTC(addMonths(s, months)));
    return {
      totalMs: total,
      years: Math.floor(months / 12), months: months % 12,
      days: Math.floor(rest / DAY), hours: Math.floor(rest / HOUR) % 24,
      minutes: Math.floor(rest / MIN) % 60, seconds: Math.floor(rest / 1000) % 60,
      totalDays: Math.floor(total / DAY), totalHours: Math.floor(total / HOUR),
      dayH: Math.floor(total / HOUR) % 24, min: Math.floor(total / MIN) % 60,
      sec: Math.floor(total / 1000) % 60, ms: Math.floor(total % 1000)
    };
  }
  function anniversary(start, k, tz) { return zonedToEpoch(addMonths(start.parts, 12 * k), tz); }
  function nextAnniversary(start, now, tz) {
    var k = Math.max(1, wallParts(now, tz).y - start.parts.y - 1);
    while (anniversary(start, k, tz) <= now) k++;
    return { k: k, epoch: anniversary(start, k, tz) };
  }
  // Which anniversary falls on today's Dhaka date (0 = none).
  function anniversaryToday(start, now, tz) {
    var n = wallParts(now, tz), k = n.y - start.parts.y;
    if (k < 1) return 0;
    var a = addMonths(start.parts, 12 * k);
    return a.mo === n.mo && a.d === n.d ? k : 0;
  }
  function split(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    return { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 };
  }
  var engine = { wallParts: wallParts, zonedToEpoch: zonedToEpoch, addMonths: addMonths, parseStart: parseStart,
    elapsed: elapsed, anniversary: anniversary, nextAnniversary: nextAnniversary, anniversaryToday: anniversaryToday, split: split };
  if (typeof module !== "undefined" && module.exports) { module.exports = engine; return; }

  /* ================= PAGE ================= */
  var cfg = window.NIKAH_CONFIG || {}, TZ = cfg.timeZone || "Asia/Dhaka";
  var root = document.documentElement;
  var $ = function (id) { return document.getElementById(id); };
  var all = function (q) { return Array.prototype.slice.call(document.querySelectorAll(q)); };
  var start = parseStart(cfg);
  root.classList.add("js");

  function store(k, v) { try { if (v === undefined) return localStorage.getItem("nikah:" + k); localStorage.setItem("nikah:" + k, v); } catch (e) { return null; } }
  function pad(n, w) { return String(n).padStart(w || 2, "0"); }
  function num(n) { return n.toLocaleString("en-US"); }
  function setText(id, value, animate) {
    var el = $(id);
    if (el.textContent === value) return;
    el.textContent = value;
    if (animate && !calm) { el.classList.remove("tick"); void el.offsetWidth; el.classList.add("tick"); }
  }
  var toastTimer;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }
  function longDate(ms) {
    return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" }).format(ms);
  }

  /* ---- notices ---- */
  function notice(msg) { var n = $("notice"); n.hidden = !msg; if (msg && n.textContent !== msg) n.textContent = msg; }
  if (!start) notice("startISO in config.js could not be read.");

  /* ---- clock: high-resolution, re-anchored to the system clock ---- */
  var base = Date.now() - performance.now();
  function clockNow() {
    var wall = Date.now(), fine = base + performance.now();
    if (Math.abs(fine - wall) > 20) { base = wall - performance.now(); return wall; } // sleep or clock change
    return fine;
  }
  // Optional cross-check against the web server's Date header. It only warns; it never moves the timestamp.
  function checkClock() {
    if (!/^https?:/.test(location.protocol) || !navigator.onLine || !window.fetch) return;
    var sent = Date.now();
    fetch("config.js?t=" + sent, { method: "HEAD", cache: "no-store" }).then(function (res) {
      var server = Date.parse(res.headers.get("date")) + (+res.headers.get("age") || 0) * 1000;
      if (!isFinite(server)) return;
      var off = (sent + Date.now()) / 2 - server, n = $("clockWarn");
      n.hidden = Math.abs(off) < 120000;
      n.textContent = "This device’s clock appears to be about " + Math.round(Math.abs(off) / 60000) +
        " minutes " + (off > 0 ? "fast" : "slow") + ". Please correct it so the duration is accurate.";
    }).catch(function () {});
  }
  checkClock();
  addEventListener("online", checkClock);

  /* ---- counters ---- */
  var lastSecond = -1, stageVisible = true, current = null;
  function durationText(e) {
    return "Mama ❤️ Mami — married for " + e.years + " years, " + e.months + " months, " + e.days + " days, " +
      e.hours + " hours, " + e.minutes + " minutes, " + e.seconds + " seconds\n" +
      "Total: " + num(e.totalDays) + " days (" + num(e.totalHours) + " hours)\n" +
      "Since " + longDate(start.epoch) + ", 6:18:50 PM (Asia/Dhaka)";
  }
  function renderSecond(now) {
    renderClock(now);
    if (!start) return;
    var e = current = elapsed(start, now, TZ);
    var future = now < start.epoch;
    if (future) {
      var w = split(start.epoch - now);
      notice("The Nikah completes in " + w.d + "d " + pad(w.h) + "h " + pad(w.m) + "m " + pad(w.s) + "s. Counting begins at that moment.");
    } else notice("");
    setText("cY", pad(e.years), true); setText("cMo", pad(e.months), true); setText("cD", pad(e.days), true);
    setText("cH", pad(e.hours), true); setText("cMi", pad(e.minutes), true); setText("cS", pad(e.seconds), true);
    setText("tDays", num(e.totalDays), true); setText("dH", pad(e.dayH)); setText("dMi", pad(e.min)); setText("dS", pad(e.sec), true);
    setText("tHours", num(e.totalHours), true); setText("hMi", pad(e.min)); setText("hS", pad(e.sec), true);
    var nx = nextAnniversary(start, now, TZ), left = split(nx.epoch - now);
    setText("nextLabel", "Year " + nx.k + " · " + longDate(nx.epoch) + ", 6:18:50 PM");
    setText("nD", num(left.d)); setText("nH", pad(left.h)); setText("nM", pad(left.m)); setText("nS", pad(left.s));
    if (!$("ambientView").hidden) setText("ambientTime", num(e.totalDays) + " days · " + pad(e.dayH) + ":" + pad(e.min) + ":" + pad(e.sec));
    renderMilestones(now);
    checkAnniversary(now);
  }
  function renderFine(now) {
    if (!start || !stageVisible) return;
    var total = Math.max(0, now - start.epoch), live = total > 0;
    // Browsers limit timer precision, so digits below a millisecond are simulated for display.
    setText("hMs", pad(Math.floor(total % 1000), 3));
    setText("hUs", pad(live ? Math.floor(total % 1 * 1000) : 0, 3));
    setText("hNs", pad(live ? Math.floor(Math.random() * 1000) : 0, 3));
  }

  /* ---- milestones ---- */
  var MILESTONES = [["1 Day Together", "d", 1], ["7 Days Together", "d", 7], ["30 Days Together", "d", 30], ["100 Days Together", "d", 100],
    ["365 Days Together", "d", 365], ["1 Year Together", "y", 1], ["2 Years Together", "y", 2], ["5 Years Together", "y", 5],
    ["10 Years Together", "y", 10], ["25 Years Together", "y", 25], ["50 Years Together", "y", 50]];
  var items = MILESTONES.map(function (m) {
    var li = document.createElement("li");
    var b = document.createElement("b"), when = document.createElement("small"), state = document.createElement("small");
    b.textContent = m[0]; state.className = "state";
    li.append(b, when, state); $("milestones").appendChild(li);
    var at = start ? (m[1] === "d" ? start.epoch + m[2] * DAY : anniversary(start, m[2], TZ)) : 0;
    if (start) when.textContent = longDate(at);
    return { li: li, state: state, at: at };
  });
  function renderMilestones(now) {
    var upcoming = false;
    items.forEach(function (it) {
      var done = now >= it.at, left = split(it.at - now), text;
      if (done) text = "✓ Reached, Alhamdulillah";
      else if (it.at - now < DAY) text = "In " + left.h + "h " + pad(left.m) + "m";
      else { var days = Math.ceil((it.at - now) / DAY); text = "In " + num(days) + (days === 1 ? " day" : " days"); }
      if (it.state.textContent !== text) it.state.textContent = text;
      it.li.classList.toggle("done", done);
      it.li.classList.toggle("next-up", !done && !upcoming);
      if (!done) upcoming = true;
    });
  }

  /* ---- anniversary celebration (once per page visit per day) ---- */
  var celebrated = "";
  function checkAnniversary(now) {
    var k = anniversaryToday(start, now, TZ), p = wallParts(now, TZ), key = p.y + "-" + p.mo + "-" + p.d;
    if (!k || celebrated === key) return;
    celebrated = key;
    var at = anniversary(start, k, TZ);
    $("celText").textContent = "Today is Mama and Mami’s anniversary — year " + k + (now < at ? ", completing at 6:18:50 PM." : ", completed at 6:18:50 PM.");
    var box = $("petals"); box.textContent = "";
    for (var i = 0; i < 24; i++) {
      var s = document.createElement("i");
      s.style.left = (i * 4.2) + "%"; s.style.animationDelay = (-(i * 7 % 24) / 4) + "s";
      box.appendChild(s);
    }
    $("celebrate").hidden = false; $("celClose").focus();
  }
  $("celClose").onclick = function () { $("celebrate").hidden = true; $("petals").textContent = ""; };

  /* ---- Bangladesh clock (independent of the marriage date) ---- */
  var lang = store("lang") === "bn" ? "bn" : "en";
  function renderClock(now) {
    var loc = lang === "bn" ? "bn-BD" : "en-US";
    var f = function (o) { o.timeZone = TZ; return new Intl.DateTimeFormat(loc, o).format(now); };
    setText("clockTime", f({ hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true }));
    setText("clockDate", f({ weekday: "long", day: "numeric", month: "long", year: "numeric" }));
    setText("clockDay", f({ weekday: "long" })); setText("clockNum", f({ day: "numeric" }));
    setText("clockMonth", f({ month: "long" })); setText("clockYear", f({ year: "numeric" }));
  }
  function applyLang() {
    var bn = lang === "bn";
    $("btnLang").textContent = bn ? "English" : "বাংলা";
    $("btnLang").setAttribute("aria-pressed", bn);
    var labels = bn ? ["বার", "তারিখ", "মাস", "বছর"] : ["Day", "Date", "Month", "Year"];
    ["lblDay", "lblDate", "lblMonth", "lblYear"].forEach(function (id, i) { $(id).textContent = labels[i]; });
  }
  $("btnLang").onclick = function () { lang = lang === "bn" ? "en" : "bn"; store("lang", lang); applyLang(); renderClock(clockNow()); };

  /* ---- theme & reduced motion ---- */
  function setTheme(t) {
    root.dataset.theme = t; $("btnTheme").setAttribute("aria-pressed", t === "light");
    document.querySelector('meta[name="theme-color"]').content = t === "light" ? "#f7f4ea" : "#03211a";
  }
  setTheme(store("theme") === "light" ? "light" : "dark");
  $("btnTheme").onclick = function () { var t = root.dataset.theme === "light" ? "dark" : "light"; setTheme(t); store("theme", t); };

  var prefersCalm = window.matchMedia("(prefers-reduced-motion: reduce)");
  var calm = store("calm") === null ? prefersCalm.matches : store("calm") === "1";
  function applyCalm() { root.classList.toggle("calm", calm); $("btnMotion").setAttribute("aria-pressed", calm); }
  applyCalm();
  $("btnMotion").onclick = function () { calm = !calm; store("calm", calm ? "1" : "0"); applyCalm(); toast(calm ? "Reduced motion on" : "Reduced motion off"); };

  /* ---- optional ambient sound (generated, off by default) ---- */
  var audio = null, soundOn = false;
  $("btnSound").onclick = function () {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return toast("Sound is not supported on this device");
    if (!audio) {
      var ctx = new AC(), gain = ctx.createGain(), filter = ctx.createBiquadFilter();
      gain.gain.value = 0; filter.type = "lowpass"; filter.frequency.value = 700;
      filter.connect(gain); gain.connect(ctx.destination);
      [146.83, 220, 293.66, 369.99].forEach(function (hz, i) {
        var o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
        o.frequency.value = hz; g.gain.value = 0.22 / (i + 1);
        lfo.frequency.value = 0.05 + i * 0.023; depth.gain.value = 0.1 / (i + 1);
        lfo.connect(depth); depth.connect(g.gain); o.connect(g); g.connect(filter); o.start(); lfo.start();
      });
      audio = { ctx: ctx, gain: gain };
    }
    soundOn = !soundOn;
    this.setAttribute("aria-pressed", soundOn);
    if (soundOn) audio.ctx.resume();
    audio.gain.gain.setTargetAtTime(soundOn ? 0.18 : 0, audio.ctx.currentTime, 0.6);
    if (!soundOn) setTimeout(function () { if (!soundOn) audio.ctx.suspend(); }, 3000);
  };

  /* ---- share / copy ---- */
  function copy(text, done) {
    function fallback() {
      var a = document.createElement("textarea"); a.value = text; a.setAttribute("readonly", "");
      a.style.position = "fixed"; a.style.opacity = "0"; ($("stage") || document.body).appendChild(a); a.select();
      var ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
      a.remove(); toast(ok ? done : "Copy is not available in this browser");
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { toast(done); }, fallback);
    else fallback();
  }
  $("btnShare").onclick = function () {
    var data = { title: "Eternal Nikah", text: "ONE NIKAH. TWO LIVES. ONE BEAUTIFUL JOURNEY.", url: location.href.split("#")[0] };
    if (navigator.share) navigator.share(data).catch(function (e) { if (e.name !== "AbortError") copy(data.url, "Link copied"); });
    else copy(data.url, "Link copied");
  };
  $("btnCopy").onclick = function () {
    if (!start) return toast("The start time could not be read");
    if (clockNow() < start.epoch) return toast("The marriage duration has not started yet");
    copy(durationText(elapsed(start, clockNow(), TZ)), "Duration copied");
  };

  /* ---- fullscreen (CSS fallback for iPhone) ---- */
  var stage = $("stage"), fullBtn = $("btnFull");
  function fullState(on) { fullBtn.textContent = on ? "Exit fullscreen" : "Fullscreen"; fullBtn.setAttribute("aria-pressed", on); }
  function pseudo(on) { stage.classList.toggle("pseudo-full", on); document.body.classList.toggle("locked", on); fullState(on); }
  fullBtn.onclick = function () {
    if (document.fullscreenElement) return document.exitFullscreen();
    if (stage.classList.contains("pseudo-full")) return pseudo(false);
    if (stage.requestFullscreen) stage.requestFullscreen().catch(function () { pseudo(true); });
    else pseudo(true);
  };
  document.addEventListener("fullscreenchange", function () { fullState(!!document.fullscreenElement); });

  /* ---- ambient mode ---- */
  function ambient(on) {
    $("ambientView").hidden = !on; document.body.classList.toggle("ambient", on);
    $("btnAmbient").setAttribute("aria-pressed", on); lastSecond = -1;
    (on ? $("ambientExit") : $("btnAmbient")).focus({ preventScroll: true });
  }
  $("btnAmbient").onclick = function () { ambient(true); };
  $("ambientExit").onclick = function () { ambient(false); };
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (!$("ambientView").hidden) ambient(false);
    if (stage.classList.contains("pseudo-full")) pseudo(false);
    if (!$("celebrate").hidden) $("celClose").click();
  });

  /* ---- scroll reveal, parallax, tilt ---- */
  var io = "IntersectionObserver" in window;
  function whenSeen(el, fn, opts) {
    if (!io) return fn();
    var o = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { o.disconnect(); fn(); } }, opts);
    o.observe(el);
  }
  all(".reveal").forEach(function (el) { whenSeen(el, function () { el.classList.add("in"); }, { threshold: 0.08 }); });
  if (io) new IntersectionObserver(function (es) { stageVisible = es[es.length - 1].isIntersecting; }).observe(stage);

  var layers = all(".layer"), scrollQueued = false;
  addEventListener("scroll", function () {
    if (scrollQueued || calm) return;
    scrollQueued = true;
    requestAnimationFrame(function () {
      scrollQueued = false;
      layers.forEach(function (l) {
        var d = +l.dataset.depth;
        // bounded drift so layers never leave the viewport
        l.style.setProperty("--py", (-Math.sin(scrollY / 900) * d * 220).toFixed(1) + "px");
      });
    });
  }, { passive: true });

  if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    var rig = document.querySelector(".rig");
    addEventListener("pointermove", function (e) {
      if (calm) return;
      rig.style.setProperty("--ry", ((e.clientX / innerWidth - 0.5) * 24).toFixed(1) + "deg");
      rig.style.setProperty("--rx", ((0.5 - e.clientY / innerHeight) * 16).toFixed(1) + "deg");
    }, { passive: true });
    all(".tilt").forEach(function (card) {
      card.addEventListener("pointermove", function (e) {
        if (calm) return;
        var r = card.getBoundingClientRect();
        card.style.setProperty("--ty", (((e.clientX - r.left) / r.width - 0.5) * 7).toFixed(2) + "deg");
        card.style.setProperty("--tx", ((0.5 - (e.clientY - r.top) / r.height) * 6).toFixed(2) + "deg");
      });
      card.addEventListener("pointerleave", function () { card.style.removeProperty("--tx"); card.style.removeProperty("--ty"); });
    });
  }

  /* ---- particles: fixed pool, ~30 fps ---- */
  var canvas = $("particles"), g = canvas.getContext("2d"), dots = [], lastDraw = 0;
  function sizeCanvas() {
    var dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var count = innerWidth < 700 ? 22 : 48;
    while (dots.length < count) dots.push({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.6, v: 4 + Math.random() * 9, p: Math.random() * 6.28 });
    dots.length = count;
  }
  sizeCanvas(); addEventListener("resize", sizeCanvas);
  function drawParticles(t) {
    if (calm || t - lastDraw < 33) return;
    var dt = Math.min((t - lastDraw) / 1000, 0.1); lastDraw = t;
    var w = innerWidth, h = innerHeight;
    g.clearRect(0, 0, w, h); g.fillStyle = root.dataset.theme === "light" ? "#a98227" : "#f3dc94";
    dots.forEach(function (d) {
      d.y -= d.v * dt / h; if (d.y < -0.02) { d.y = 1.02; d.x = Math.random(); }
      g.globalAlpha = 0.25 + 0.35 * (1 + Math.sin(t / 900 + d.p)) / 2;
      g.beginPath(); g.arc(d.x * w + Math.sin(t / 2600 + d.p) * 12, d.y * h, d.r, 0, 6.283); g.fill();
    });
  }

  /* ---- YouTube: loads only when seen; one muted autoplay attempt ---- */
  var player = null, ready = false, loading = false, wantSound = false, autoTried = false;
  var vStatus = $("vStatus");
  function say(msg) { vStatus.textContent = msg; }
  function videoFail(msg) {
    ready = false; loading = false;
    if (player && player.destroy) try { player.destroy(); } catch (e) {}
    player = null; $("playerHost").textContent = ""; $("poster").hidden = false; say(msg);
  }
  function loadAPI(cb) {
    if (window.YT && window.YT.Player) return cb();
    window.onYouTubeIframeAPIReady = cb;
    var s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api";
    var timeout = setTimeout(fail, 12000);
    function fail() { clearTimeout(timeout); if (!(window.YT && window.YT.Player)) { s.remove(); videoFail("The video could not load. Check the connection or use “Watch on YouTube”."); } }
    s.onerror = fail; s.onload = function () { clearTimeout(timeout); };
    document.head.appendChild(s);
  }
  function createPlayer(autoplay) {
    if (player || loading) return;
    if (!navigator.onLine) return say("You are offline. The video needs an internet connection.");
    loading = true; say("Loading video…");
    loadAPI(function () {
      var f = document.createElement("iframe");
      var q = "autoplay=" + (autoplay ? 1 : 0) + "&mute=" + (wantSound ? 0 : 1) + "&playsinline=1&rel=0&enablejsapi=1";
      if (/^https?:/.test(location.protocol)) q += "&origin=" + encodeURIComponent(location.origin);
      f.src = "https://www.youtube.com/embed/" + cfg.youtubeId + "?" + q;
      f.title = "A Beautiful Memory — wedding video";
      f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      f.referrerPolicy = "strict-origin-when-cross-origin";
      $("playerHost").appendChild(f);
      player = new YT.Player(f, { events: {
        onReady: function () {
          ready = true; loading = false; $("poster").hidden = true; say("");
          if (autoplay) setTimeout(function () {
            if (ready && player.getPlayerState() !== 1 && player.getPlayerState() !== 3) say("Autoplay was blocked. Press Play.");
          }, 2500);
          syncButtons();
        },
        onStateChange: syncButtons,
        onAutoplayBlocked: function () { say("Autoplay was blocked. Press Play."); },
        onError: function (e) {
          var why = e.data === 101 || e.data === 150 ? "Embedding is not allowed for this video." :
            e.data === 100 ? "The video is unavailable or private." : "The player reported error " + e.data + ".";
          videoFail(why + " Use “Watch on YouTube”.");
        }
      } });
    });
  }
  function syncButtons() {
    if (!ready) return;
    var playing = player.getPlayerState() === 1;
    $("vPlay").textContent = playing ? "Pause" : "Play";
    if (playing) say("");
    setTimeout(function () { if (ready) $("vMute").textContent = player.isMuted() ? "Unmute" : "Mute"; }, 150);
  }
  function manualPlay() {
    if (!ready) return createPlayer(true);
    if (player.getPlayerState() === 1) player.pauseVideo(); else player.playVideo();
  }
  $("vPlay").onclick = manualPlay;
  $("poster").onclick = manualPlay;
  $("vMute").onclick = function () {
    if (!ready) { wantSound = true; return createPlayer(true); }
    if (player.isMuted()) { player.unMute(); this.textContent = "Mute"; } else { player.mute(); this.textContent = "Unmute"; }
  };
  $("thumb").onerror = function () { this.style.display = "none"; };
  if (io) whenSeen($("videoCard"), function () {
    if (!autoTried && !calm && navigator.onLine) { autoTried = true; createPlayer(true); }
  }, { threshold: 0.6 });

  /* ---- map: lazy, retried when back online ---- */
  var mapWanted = false, mapLoaded = false;
  function loadMap() {
    if (!mapWanted || mapLoaded || !navigator.onLine) return;
    mapLoaded = true;
    var f = document.createElement("iframe");
    f.src = "https://www.google.com/maps?q=" + cfg.latitude + "," + cfg.longitude + "&output=embed";
    f.title = "Map of " + cfg.latitude + ", " + cfg.longitude; f.loading = "lazy"; f.referrerPolicy = "no-referrer-when-downgrade";
    $("map").appendChild(f);
  }
  whenSeen($("map"), function () { mapWanted = true; loadMap(); }, { rootMargin: "300px" });
  addEventListener("online", loadMap);

  /* ---- the single loop. rAF pauses in background tabs; the next frame catches up. ---- */
  function frame(t) {
    var now = clockNow(), sec = Math.floor(now / 1000);
    if (sec !== lastSecond) { lastSecond = sec; renderSecond(now); }
    renderFine(now);
    drawParticles(t);
    requestAnimationFrame(frame);
  }
  applyLang();
  renderSecond(clockNow());
  requestAnimationFrame(frame);
  addEventListener("pageshow", function () { lastSecond = -1; });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) lastSecond = -1; });

  if ("serviceWorker" in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register("sw.js").catch(function () {});
})();
