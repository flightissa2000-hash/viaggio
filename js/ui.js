/* Viaggio UI kit: DOM helper, navigation, audio (human recordings only), sound effects, answer checking, speech, the XP run. */
(function () {
  "use strict";
  const UI = (window.UI = {});

  // ------------------------------------------------------------------ DOM
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "style" && typeof v === "object") { for (const p in v) if (p.startsWith("--")) el.style.setProperty(p, v[p]); else el.style[p] = v[p]; }
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "html") el.innerHTML = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat(3)) {
      if (c == null || c === false) continue;
      el.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  UI.h = h;
  UI.it = (text, cls) => h("span", { lang: "it", class: "it " + (cls || "") }, text);
  UI.esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ------------------------------------------------------------------ navigation
  const stack = [];
  let current = null, cleanups = [];
  UI.onCleanup = (fn) => { if (fn) cleanups.push(fn); };
  function show(fn) {
    for (const c of cleanups) { try { c(); } catch (e) { console.error(e); } }
    cleanups = [];
    UI.stopAudio();
    SP.cancel();
    const app = document.getElementById("app");
    app.textContent = "";
    current = fn;
    fn(app);
    window.scrollTo(0, 0);
  }
  UI.go = (fn) => { if (current) stack.push(current); show(fn); };
  UI.replace = (fn) => show(fn);
  UI.back = () => { const p = stack.pop(); if (p) { show(p); return true; } return false; };
  UI.home = (fn) => { stack.length = 0; show(fn || UI.homeScreen); };
  UI.refresh = () => { if (current) show(current); };
  UI.depth = () => stack.length;

  UI.top = (title, opts) => {
    opts = opts || {};
    return h("div", { class: "topbar" },
      h("button", { class: "iconbtn", "aria-label": "Back", onclick: opts.onback || (() => { UI.back() || UI.home(); }) }, "‹"),
      h("div", { class: "topbar-title" }, title), opts.right || h("span", { class: "topbar-right" }));
  };
  UI.modal = (build, opts) => {
    const m = h("div", { class: "modal" });
    const close = () => { m.remove(); opts && opts.onclose && opts.onclose(); };
    const box = h("div", { class: "modal-box" });
    m.append(box);
    if (!opts || !opts.sticky) m.addEventListener("click", (e) => { if (e.target === m) close(); });
    build(box, close);
    document.body.append(m);
    return close;
  };
  UI.confirm = (text, yes, no) => UI.modal((box, close) => {
    box.append(h("p", null, text), h("div", { class: "row" },
      h("button", { class: "btn ghost", onclick: () => { close(); no && no(); } }, "Cancel"),
      h("button", { class: "btn", onclick: () => { close(); yes(); } }, "OK")));
  });
  const toasts = [];
  UI.toast = (text, cls) => {
    toasts.push(() => {
      const t = h("div", { class: "toast " + (cls || "") }, text);
      document.body.append(t);
      setTimeout(() => { t.remove(); toasts.shift(); if (toasts[0]) toasts[0](); }, 2600);
    });
    if (toasts.length === 1) toasts[0]();
  };

  // ------------------------------------------------------------------ audio: only real recordings are ever played
  let ctx = null, currentSrc = null;
  const cache = new Map();
  function ac() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  UI.ac = ac;
  // iOS only lets sound start inside a touch: unlock on the first one.
  const unlock = () => { try { const a = ac(); const b = a.createBuffer(1, 1, 22050); const s = a.createBufferSource(); s.buffer = b; s.connect(a.destination); s.start(0); } catch (e) { } };
  document.addEventListener("touchend", unlock, { capture: true, once: true });
  document.addEventListener("pointerdown", () => { try { ac(); } catch (e) { } }, { capture: true });
  async function buffer(path) {
    if (cache.has(path)) return cache.get(path);
    const p = (async () => {
      const r = await fetch("audio/" + path);
      if (!r.ok) throw new Error("no audio " + path);
      const data = await r.arrayBuffer();
      return new Promise((res, rej) => ac().decodeAudioData(data, res, rej));
    })();
    cache.set(path, p);
    if (cache.size > 100) cache.delete(cache.keys().next().value);
    p.catch(() => cache.delete(path));
    return p;
  }
  let currentEl = null;
  async function play(path, rate) {
    if (!path || !VG.S.set.sound) return;
    UI.stopAudio();
    if (rate && rate !== 1) {
      // slow replay through an element keeps the pitch natural
      const a = new Audio("audio/" + path);
      a.preservesPitch = true; a.webkitPreservesPitch = true; a.playbackRate = rate;
      currentEl = a;
      return new Promise((res) => { a.onended = res; a.onerror = res; a.play().catch(res); });
    }
    try {
      const b = await buffer(path);
      const a = ac();
      // resume() can stay pending forever without a touch, so don't wait on it for long
      if (a.state !== "running") await Promise.race([a.resume().catch(() => { }), new Promise((r) => setTimeout(r, 400))]);
      if (a.state !== "running") return;
      const s = a.createBufferSource();
      s.buffer = b; s.connect(a.destination); s.start();
      currentSrc = s;
      return new Promise((res) => { s.onended = () => { s.disconnect(); res(); }; setTimeout(res, b.duration * 1000 + 300); });
    } catch (e) { console.warn(e); }
  }
  UI.play = play;
  UI.say = (it, rate) => play(it && it.a, rate);
  UI.saySent = (s, rate) => play(s && s.a, rate);
  UI.preload = (path) => { if (path && VG.S.set.sound) buffer(path).catch(() => { }); };
  UI.stopAudio = () => {
    if (currentSrc) { try { currentSrc.stop(); } catch (e) { } currentSrc = null; }
    if (currentEl) { currentEl.pause(); currentEl = null; }
  };
  // A speaker button; a second tap replays slowly.
  UI.speaker = (path, opts) => {
    opts = opts || {};
    if (!path) return h("span");
    let n = 0;
    const b = h("button", { class: "speaker " + (opts.big ? "big" : ""), "aria-label": "Play recording", onclick: (e) => { e.stopPropagation(); play(path, n++ % 2 ? 0.7 : 1); } }, "🔊");
    return b;
  };

  // Sound effects are synthesised beeps (not voices).
  const SCALE = [0, 2, 4, 7, 9];
  // Beeps are skipped unless the audio clock is really running, with a cap on live voices: if the clock stalls
  // (iOS during a call or before the first touch, headless browsers), scheduled notes never end and would pile up.
  let voices = 0;
  function note(semi, dur, type, vol, when) {
    if (!VG.S.set.sound) return;
    try {
      const a = ac();
      if (a.state !== "running" || voices > 24) return;
      const o = a.createOscillator(), g = a.createGain();
      voices++;
      o.onended = () => { voices--; o.disconnect(); g.disconnect(); };
      const t = a.currentTime + (when || 0);
      o.type = type || "triangle";
      o.frequency.value = 440 * Math.pow(2, semi / 12);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol || 0.14, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(g); g.connect(a.destination);
      o.start(t); o.stop(t + dur + 0.02);
    } catch (e) { }
  }
  const vib = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { } };
  UI.sfx = {
    right(combo) { const i = Math.min(combo || 0, 24); const s = SCALE[i % 5] + 12 * Math.floor(i / 5) - 5; note(s, 0.18); note(s + 12, 0.12, "sine", 0.06, 0.05); vib(10); },
    wrong() { note(-18, 0.25, "sawtooth", 0.08); note(-19, 0.3, "sine", 0.12, 0.03); vib(80); },
    tap() { note(14, 0.05, "sine", 0.05); },
    win() { [0, 4, 7, 12, 7, 12, 16, 19].forEach((n, i) => note(n, 0.35, "triangle", 0.12, i * 0.09)); vib(60); },
    lose() { [-3, -7, -10, -15].forEach((n, i) => note(n, 0.4, "sine", 0.12, i * 0.12)); },
    coin() { note(19, 0.08, "square", 0.035); note(24, 0.2, "square", 0.045, 0.06); },
    ping() { note(12, 0.12, "sine", 0.1); note(19, 0.18, "sine", 0.08, 0.08); },
  };

  // ------------------------------------------------------------------ answer checking: forgiving about accents, articles and small typos
  const ART = /^(il|lo|la|i|gli|le|un|uno|una)\s+|^(l'|un')/;
  const deacc = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
  const norm = (s) => String(s).toLowerCase().replace(/[’`´]/g, "'").replace(/[.!?¡¿,;:"«»()]/g, " ").replace(/\s+/g, " ").replace(/\s'/g, "'").trim();
  UI.norm = norm; UI.deacc = deacc;
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  // targets: list of acceptable answers. Returns {ok, how: exact|accent|article|typo|wrong|gender, want}
  UI.check = function (input, targets, opt) {
    opt = opt || {};
    const inN = norm(input);
    if (!inN) return { ok: false, how: "empty", want: targets[0] };
    for (const t of targets) {
      const tN = norm(t);
      if (inN === tN) return { ok: true, how: "exact", want: t };
    }
    for (const t of targets) {
      const tN = norm(t);
      const lenient = VG.S.set.accents !== "strict";
      if (deacc(inN) === deacc(tN)) return { ok: lenient, how: "accent", want: t };
      const ia = inN.match(ART), ta = tN.match(ART);
      const ib = inN.replace(ART, ""), tb = tN.replace(ART, "");
      if (ta && !ia && deacc(ib) === deacc(tb)) return { ok: true, how: "article", want: t };
      if (ta && ia && deacc(ib) === deacc(tb) && ia[0].trim() !== ta[0].trim()) return { ok: false, how: "gender", want: t };
      if (!opt.exact && deacc(tb).length >= 5 && lev(deacc(ib), deacc(tb)) <= (deacc(tb).length >= 10 ? 2 : 1)) return { ok: true, how: "typo", want: t };
    }
    return { ok: false, how: "wrong", want: targets[0] };
  };
  UI.checkNote = (r) => ({ accent: "Watch the accent", article: "Remember the article", typo: "Almost: check the spelling", gender: "Right word, wrong gender" }[r.how] || "");
  UI.targetsOf = (it) => {
    const out = [it.it];
    if (it.base && it.base !== it.it) out.push(it.base);
    for (const alt of it.it.split(/\s*[;/]\s*/)) if (alt && !out.includes(alt)) out.push(alt);
    return out.map((x) => x.replace(/[?!]$/, ""));
  };

  // ------------------------------------------------------------------ speech: Safari's own recogniser, set to Italian
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const SP = (window.SP = {
    rec: null,
    available() { return !!SR && VG.S.set.voice !== false; },
    listen(fn) {
      SP.cancel();
      let done = false;
      try {
        const r = (SP.rec = new SR());
        r.lang = "it-IT"; r.interimResults = false; r.maxAlternatives = 5; r.continuous = false;
        r.onresult = (e) => {
          if (done) return; done = true;
          const alts = [];
          for (const res of e.results) for (const a of res) alts.push(a.transcript);
          fn({ type: "result", alts });
        };
        r.onerror = (e) => { if (done) return; done = true; fn({ type: "error", code: e.error }); };
        r.onend = () => { if (!done) { done = true; fn({ type: "error", code: "no-speech" }); } };
        r.start();
      } catch (e) { fn({ type: "error", code: "unavailable" }); }
    },
    stop() { try { SP.rec && SP.rec.stop(); } catch (e) { } },
    cancel() { try { if (SP.rec) { SP.rec.onresult = SP.rec.onerror = SP.rec.onend = null; SP.rec.abort(); } } catch (e) { } SP.rec = null; },
    // the transcript contains the target, articles and accents aside (recognisers write numbers as digits)
    matches(alts, target) {
      const nums = { 1: "uno", 2: "due", 3: "tre", 4: "quattro", 5: "cinque", 6: "sei", 7: "sette", 8: "otto", 9: "nove", 10: "dieci", 11: "undici", 12: "dodici", 15: "quindici", 20: "venti", 30: "trenta", 100: "cento" };
      const g = deacc(norm(target)).replace(ART, "");
      return alts.some((a) => {
        const s = " " + deacc(norm(String(a).replace(/\d+/g, (d) => nums[d] || d))) + " ";
        return s.includes(" " + g + " ") || lev(s.trim().replace(ART, ""), g) <= Math.floor(g.length / 6);
      });
    },
  });

  // ------------------------------------------------------------------ timer bar
  UI.timerBar = function (ms, onEnd) {
    const fill = h("i");
    const node = h("div", { class: "timebar" }, fill);
    let start = performance.now(), raf = 0, stopped = false, fired = false;
    const tick = (t) => {
      if (stopped) return;
      const left = 1 - (t - start) / ms;
      fill.style.transform = `scaleX(${Math.max(0, left)})`;
      node.classList.toggle("low", left < 0.3);
      if (left <= 0) { if (!fired) { fired = true; onEnd && onEnd(); } return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return { node, stop() { stopped = true; cancelAnimationFrame(raf); }, elapsed: () => performance.now() - start, restart() { start = performance.now(); fired = false; if (stopped) { stopped = false; raf = requestAnimationFrame(tick); } } };
  };

  // ------------------------------------------------------------------ the XP run: combo and juice
  UI.Run = class {
    constructor(opts) {
      opts = opts || {};
      this.combo = 0; this.best = 0; this.xp = 0; this.right = 0; this.wrong = 0; this.reviewed = 0; this.opts = opts; this.misses = [];
      this.hud = h("div", { class: "hud" });
      this.drawHud();
    }
    mult() { return Math.min(3, 1 + Math.floor(this.combo / 5) * 0.5); }
    drawHud() {
      this.hud.textContent = "";
      this.hud.append(h("span", { class: "hud-xp" }, this.xp, " XP"),
        h("span", { class: "hud-combo" + (this.combo >= 5 ? " hot" : "") }, this.combo >= 2 ? `${this.combo} di fila` : ""),
        this.mult() > 1 ? h("span", { class: "hud-mult" }, "×" + this.mult()) : h("span"));
    }
    // answer(key|null, right, ms, {weak, base, noSrs})
    answer(key, right, ms, opt) {
      opt = opt || {};
      let res = { reviewed: false };
      if (key && !opt.noSrs) res = VG.answerKey(key, right, ms, opt);
      else if (right) VG.day().right++; else VG.day().wrong++;
      VG.quest("right", right ? 1 : 0);
      if (res.reviewed) this.reviewed++;
      if (!right) {
        this.wrong++;
        if (key) this.misses.push(key);
        this.combo = 0;
        UI.sfx.wrong();
        this.drawHud();
        return { xp: 0, ...res };
      }
      this.right++;
      this.combo++;
      this.best = Math.max(this.best, this.combo);
      VG.quest("combo", this.combo, true);
      const base = opt.base || (opt.weak ? 6 : 10);
      const speed = ms < 2000 ? 4 : ms < 4000 ? 2 : 0;
      const gain = VG.xpGain(Math.round((base + speed + (res.reviewed ? 4 : 0)) * this.mult()));
      this.xp += gain;
      UI.sfx.right(this.combo);
      if (this.combo > 0 && this.combo % 10 === 0) UI.burst(`${this.combo} di fila!`, "combo");
      UI.fly("+" + gain);
      this.drawHud();
      VG.maybeStreakNoDue();
      return { xp: gain, ...res };
    }
  };
  UI.fly = (text) => { const f = h("div", { class: "fly" }, text); document.body.append(f); setTimeout(() => f.remove(), 800); };
  UI.burst = (text, cls) => { const b = h("div", { class: "burst " + (cls || "") }, text); document.body.append(b); setTimeout(() => b.remove(), 1100); };
  UI.confetti = () => {
    const box = h("div", { class: "confetti" });
    const colors = ["#009246", "#fff", "#ce2b37", "#f4c542"];
    for (let i = 0; i < 40; i++) box.append(h("i", { style: { left: Math.random() * 100 + "%", background: colors[i % 4], animationDelay: Math.random() * 0.4 + "s", transform: `rotate(${Math.random() * 360}deg)` } }));
    document.body.append(box);
    setTimeout(() => box.remove(), 2200);
  };
  UI.avatar = (p, size) => h("span", { class: "avatar", style: { width: (size || 40) + "px", height: (size || 40) + "px", fontSize: Math.round((size || 40) * 0.58) + "px", background: (p && p.color) || "#ddd" } }, (p && p.emoji) || "🙂");
})();
