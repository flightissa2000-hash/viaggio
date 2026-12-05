/* Arcade games (solo), and the quiz that friends play against each other. */
(function () {
  "use strict";
  const { h } = UI;
  const G = (window.Games = {});

  // ------------------------------------------------------------------ the shared quiz
  // Built once by whoever starts a game, then sent as plain ids, so both players see exactly the same questions.
  G.poolUpTo = function (maxUnit, filter) {
    let pool = VG.items.filter((it) => it.u < Math.max(1, maxUnit) && (!filter || filter(it)));
    if (pool.length < 12) pool = VG.items.filter((it) => it.u < 3 && (!filter || filter(it)));
    return pool;
  };
  G.buildQuiz = function (opt) {
    const rng = VG.rng(opt.seed || Social.uid());
    const n = opt.n || 10, maxUnit = opt.maxUnit || 1, kinds = opt.kinds || ["m", "p", "l", "c"];
    const pool = G.poolUpTo(maxUnit);
    const audio = pool.filter((it) => it.a);
    const verbs = pool.filter((it) => VG.verbs[it.id]);
    const sents = VG.sentsUpTo(maxUnit, { audio: true });
    const qs = [];
    const usedItems = new Set();
    const distract = (it, src) => rng.shuffle(src.filter((x) => x.id !== it.id && x.en.split(/[;,]/)[0] !== it.en.split(/[;,]/)[0] && x.pos === it.pos)).slice(0, 3).map((x) => x.id)
      .concat(rng.shuffle(src.filter((x) => x.id !== it.id)).slice(0, 3).map((x) => x.id)).filter((v, i, a) => a.indexOf(v) === i).slice(0, 3);
    for (let i = 0; i < n * 3 && qs.length < n; i++) {
      let k = kinds[qs.length % kinds.length];
      if (k === "l" && audio.length < 4) k = "m";
      if (k === "c" && (!verbs.length || !VG.tensesOpenFor(maxUnit).length)) k = "p";
      if (k === "s" && sents.length < 4) k = audio.length >= 4 ? "l" : "m";
      if (k === "s") {
        const s = rng.pick(sents);
        if (usedItems.has("s" + s.id)) continue;
        usedItems.add("s" + s.id);
        const others = rng.shuffle(sents.filter((x) => x.id !== s.id && x.en !== s.en)).slice(0, 3).map((x) => x.id);
        qs.push({ k, sid: s.id, opts: rng.shuffle([s.id, ...others]) });
        continue;
      }
      const src = k === "l" ? audio : k === "c" ? verbs : pool;
      const it = rng.pick(src);
      if (usedItems.has(it.id)) continue;
      usedItems.add(it.id);
      if (k === "c") {
        const tenses = VG.tensesOpenFor(maxUnit).filter((t) => t !== "pp" && VG.verbs[it.id][t]);
        if (!tenses.length) { qs.push({ k: "p", id: it.id, opts: rng.shuffle([it.id, ...distract(it, pool)]) }); continue; }
        const tn = rng.pick(tenses), p = Math.floor(rng() * 6);
        const row = VG.verbs[it.id][tn];
        const wrong = [...new Set(row.filter((f, j) => j !== p && f !== row[p]))];
        const other = VG.verbs[it.id].pres.filter((f) => f !== row[p] && !wrong.includes(f));
        const opts = rng.shuffle([row[p], ...rng.shuffle(wrong.concat(other)).slice(0, 3)]);
        qs.push({ k, id: it.id, tense: tn, p, opts });
        continue;
      }
      qs.push({ k, id: it.id, opts: rng.shuffle([it.id, ...distract(it, k === "l" ? pool : pool)]) });
    }
    return qs;
  };
  VG.tensesOpenFor = function (maxUnit) {
    return Object.keys(VG.TENSES).filter((k) => { const T = VG.TENSES[k]; return T.unit != null && T.unit < maxUnit; });
  };
  const SCORE = (ok, ms, limit) => (ok ? 100 + Math.round(50 * Math.max(0, 1 - ms / limit)) : 0);
  G.SCORE = SCORE;

  // Renders question i into root. answer(choiceIndex, ms) is called once.
  G.renderQ = function (root, q, onPick, opt) {
    opt = opt || {};
    const t0 = performance.now();
    let prompt, labels, correct, itLang = false;
    if (q.k === "s") {
      const s = VG.sents[q.sid];
      prompt = h("div", { class: "prompt" }, h("div", { class: "ask" }, "What did they say?"), h("div", { class: "row center" }, UI.speaker(s.a, { big: true })));
      labels = q.opts.map((id) => VG.sents[id].en);
      correct = q.opts.indexOf(q.sid);
      setTimeout(() => UI.saySent(s), 150);
    } else if (q.k === "c") {
      const it = VG.items[q.id], v = VG.verbs[q.id], T = VG.TENSES[q.tense];
      prompt = h("div", { class: "prompt conj" }, h("div", { class: "ask" }, T.name), h("div", { class: "conj-q" }, h("span", { class: "pron" }, VG.PERSONS[q.p]), h("span", { class: "inf", lang: "it" }, v.inf), h("span", { class: "dim" }, "(" + it.en + ")")));
      labels = q.opts; correct = q.opts.indexOf(v[q.tense][q.p]); itLang = true;
    } else {
      const it = VG.items[q.id];
      if (q.k === "m") { prompt = h("div", { class: "prompt" }, h("div", { class: "ask" }, "What does it mean?"), h("div", { class: "row center" }, Learn.itemWord(it, true))); labels = q.opts.map((id) => VG.items[id].en); }
      else if (q.k === "l") { prompt = h("div", { class: "prompt" }, h("div", { class: "ask" }, "Listen!"), h("div", { class: "row center" }, UI.speaker(it.a, { big: true }))); labels = q.opts.map((id) => VG.items[id].en); setTimeout(() => UI.say(it), 150); }
      else { prompt = h("div", { class: "prompt" }, h("div", { class: "ask" }, "In Italian?"), h("div", { class: "en-big" }, it.en)); labels = q.opts.map((id) => VG.items[id].it); itLang = true; }
      correct = q.opts.indexOf(q.id);
    }
    const grid = h("div", { class: "choices" + (itLang ? " it-choices" : "") });
    let picked = false;
    window.__vgWant = labels[correct];
    const buttons = labels.map((l, i) => h("button", { class: "choice", lang: itLang ? "it" : "en", onclick: () => {
      if (picked) return;
      picked = true;
      const ms = performance.now() - t0, ok = i === correct;
      buttons[i].classList.add(ok ? "right" : "wrong");
      buttons[correct].classList.add("right");
      if (ok) UI.sfx.right(opt.combo ? opt.combo() : 0); else UI.sfx.wrong();
      onPick(ok, ms);
    } }, l));
    grid.append(...buttons);
    root.append(prompt, grid);
    return { lock() { picked = true; buttons[correct].classList.add("right"); }, correct };
  };

  // Plays a quiz alone (async challenge). Calls done({score, per}).
  G.playQuiz = function (title, qs, done, opt) {
    opt = opt || {};
    const LIMIT = 10000;
    const per = [];
    let i = 0, score = 0;
    UI.go((root) => {
      const hud = h("div", { class: "hud" });
      const body = h("div", { class: "ex-body" });
      root.append(h("div", { class: "ex-top" }, h("button", { class: "iconbtn", onclick: () => UI.confirm("Give up? You'll score what you have so far.", () => { while (per.length < qs.length) per.push([0, LIMIT]); end(); }) }, "✕"), h("div", { class: "topbar-title" }, title), hud), body);
      const drawHud = () => { hud.textContent = ""; hud.append(h("span", { class: "hud-xp" }, score, " pts"), h("span", null, `${Math.min(i + 1, qs.length)}/${qs.length}`)); };
      const next = () => {
        if (i >= qs.length) return end();
        drawHud();
        body.textContent = "";
        let timer;
        const vs = opt.theirs ? h("div", { class: "vs-line" }, opt.theirs[i] ? (opt.theirs[i][0] ? `${opt.name} got this in ${(opt.theirs[i][1] / 1000).toFixed(1)}s` : `${opt.name} missed this one`) : "") : null;
        const r = G.renderQ(body, qs[i], (ok, ms) => {
          timer.stop();
          per.push([ok ? 1 : 0, Math.round(ms)]);
          score += SCORE(ok, ms, LIMIT);
          if (vs) body.append(vs);
          i++;
          setTimeout(next, ok ? 700 : 1300);
        });
        timer = UI.timerBar(LIMIT, () => { r.lock(); per.push([0, LIMIT]); UI.sfx.wrong(); i++; setTimeout(next, 1100); });
        body.prepend(timer.node);
        UI.onCleanup(() => timer.stop());
      };
      const end = () => { i = qs.length; done({ score, per }); };
      next();
    });
  };

  // ------------------------------------------------------------------ solo arcade
  G.LIST = [
    { id: "pioggia", name: "Pioggia", en: "Words rain down. Catch the meaning before they land.", icon: "🌧️" },
    { id: "lampo", name: "Lampo", en: "Match Italian and English pairs against the clock.", icon: "⚡" },
    { id: "coniuga", name: "Coniuga", en: "Conjugate as many verbs as you can in 60 seconds.", icon: "🔤" },
    { id: "genere", name: "Il o la?", en: "Masculine or feminine? Sort the nouns, fast.", icon: "⚖️" },
    { id: "orecchio", name: "Orecchio", en: "Real voices: hear it, pick what was said.", icon: "👂" },
  ];
  G.ready = function (id) {
    const known = VG.items.filter((it) => VG.learned(it.id));
    if (id === "coniuga") return VG.tensesOpen().length && known.some((it) => VG.verbs[it.id]) ? true : "Opens after Stazione Termini";
    if (id === "genere") return known.filter((it) => it.g).length >= 8 ? true : "Learn 8 nouns first";
    if (id === "orecchio") return known.filter((it) => it.a).length >= 6 ? true : "Learn 6 words with recordings first";
    return known.length >= 8 ? true : "Learn 8 words first";
  };
  G.start = function (id) {
    const r = G.ready(id);
    if (r !== true) { UI.toast(r); return; }
    VG.day().played[id] = 1;
    G[id]();
  };
  function over(name, score, best, extra) {
    const key = "g-" + name;
    const prev = VG.S.best[key] || 0;
    const rec = score > prev;
    if (rec) VG.S.best[key] = score;
    VG.save(true);
    UI.replace((root) => {
      root.append(h("div", { class: "summary" }, h("h2", null, rec && score ? "Nuovo record!" : "Fine!"),
        h("div", { class: "stats" }, Learn.stat(score, "score"), Learn.stat(Math.max(prev, score), "best"), extra || null),
        h("div", { class: "row" }, h("button", { class: "btn ghost", onclick: () => UI.home() }, "Map"), h("button", { class: "btn", onclick: () => G.start(name) }, "Again"))));
      if (rec && score) { UI.confetti(); UI.sfx.win(); }
    });
  }
  function frame(title, run, onQuit) {
    let root0;
    UI.go((root) => { root0 = root; });
    const body = h("div", { class: "game-body" });
    root0.append(h("div", { class: "ex-top" }, h("button", { class: "iconbtn", onclick: onQuit }, "✕"), h("div", { class: "topbar-title" }, title), run.hud), body);
    return body;
  }

  // Pioggia: words fall; tap the meaning. Due reading cards are used first, and answers count for them.
  G.pioggia = function () {
    const run = new UI.Run();
    let lives = 3, speed = 9000, alive = true, active = null, n = 0;
    const pool = VG.pool("r").all.slice(0, 120);
    const body = frame("Pioggia", run, () => { alive = false; over("pioggia", run.xp, 0); });
    const sky = h("div", { class: "sky" });
    const livesEl = h("div", { class: "lives" });
    const grid = h("div", { class: "choices" });
    body.append(livesEl, sky, grid);
    const drawLives = () => { livesEl.textContent = "❤️".repeat(lives) + "🤍".repeat(3 - lives); };
    drawLives();
    const drop = () => {
      if (!alive) return;
      const it = pool[n++ % pool.length];
      const el = h("div", { class: "drop " + (it.g === "m" ? "g-m" : it.g === "f" ? "g-f" : ""), lang: "it" }, it.it);
      el.style.left = 10 + Math.random() * 50 + "%";
      sky.append(el);
      const t0 = performance.now();
      const dur = speed;
      el.animate([{ transform: "translateY(0)" }, { transform: `translateY(${sky.clientHeight - 40}px)` }], { duration: dur, easing: "linear", fill: "forwards" });
      const opts = VG.shuffle([it, ...VG.distractors(it, 3)]);
      grid.textContent = "";
      let done = false;
      const resolve = (ok) => {
        if (done || !alive) return;
        done = true;
        clearTimeout(active);
        run.answer(it.id + "r", ok, performance.now() - t0, { weak: true });
        el.classList.add(ok ? "pop" : "splash");
        setTimeout(() => el.remove(), 350);
        if (!ok) { lives--; drawLives(); UI.toast(`${it.it} = ${it.en}`); }
        speed = Math.max(3500, speed * 0.96);
        if (lives <= 0) { alive = false; setTimeout(() => over("pioggia", run.xp, 0, Learn.stat(run.right, "caught")), 600); return; }
        setTimeout(drop, 350);
      };
      opts.forEach((o) => grid.append(h("button", { class: "choice", onclick: () => resolve(o === it) }, o.en)));
      active = setTimeout(() => resolve(false), dur);
    };
    UI.onCleanup(() => { alive = false; clearTimeout(active); });
    setTimeout(drop, 400);
  };

  // Lampo: tap an Italian tile then its English partner. 60 seconds; a cleared board refills.
  G.lampo = function () {
    const run = new UI.Run();
    let alive = true;
    const pool = VG.shuffle(VG.pool("r").all.slice(0, 80));
    const body = frame("Lampo", run, () => { alive = false; over("lampo", run.xp, 0); });
    const timer = UI.timerBar(60000, () => { alive = false; over("lampo", run.xp, 0, Learn.stat(run.right, "pairs")); });
    const board = h("div", { class: "pairs" });
    body.append(timer.node, board);
    UI.onCleanup(() => timer.stop());
    let k = 0;
    const deal = () => {
      if (!alive) return;
      const set = [];
      while (set.length < 5) { const it = pool[k++ % pool.length]; if (!set.some((x) => x.en === it.en)) set.push(it); }
      const left = VG.shuffle(set), right = VG.shuffle(set);
      board.textContent = "";
      const colL = h("div", { class: "col" }), colR = h("div", { class: "col" });
      let sel = null, t0 = performance.now(), left_n = 5;
      const pick = (side, it, b) => {
        if (b.classList.contains("gone")) return;
        if (!sel || sel.side === side) { if (sel) sel.b.classList.remove("sel"); sel = { side, it, b }; b.classList.add("sel"); UI.sfx.tap(); if (side === "it") UI.say(it); return; }
        const ok = sel.it === it;
        run.answer(null, ok, performance.now() - t0, { noSrs: true, base: 6 });
        if (ok) { b.classList.add("gone"); sel.b.classList.add("gone"); left_n--; t0 = performance.now(); if (!left_n) setTimeout(deal, 250); }
        else { b.classList.add("shake"); setTimeout(() => b.classList.remove("shake"), 300); }
        sel.b.classList.remove("sel"); sel = null;
      };
      left.forEach((it) => { const b = h("button", { class: "tile big", lang: "it", onclick: () => pick("it", it, b) }, it.it); colL.append(b); });
      right.forEach((it) => { const b = h("button", { class: "tile big en", onclick: () => pick("en", it, b) }, it.en); colR.append(b); });
      board.append(colL, colR);
    };
    deal();
  };

  // Coniuga: 60 seconds of typed conjugations; due conjugation cards come first.
  G.coniuga = function () {
    const run = new UI.Run();
    let alive = true;
    const open = VG.tensesOpen().filter((t) => t !== "pp");
    const due = VG.dueCards().filter((d) => d.sk === "c" && open.includes(d.tense));
    const verbs = VG.items.filter((it) => VG.verbs[it.id] && VG.learned(it.id));
    const body = frame("Coniuga", run, () => { alive = false; over("coniuga", run.right * 10, 0); });
    const timer = UI.timerBar(60000, () => { alive = false; over("coniuga", run.right * 10, 0, Learn.stat(run.right, "right")); });
    const area = h("div");
    body.append(timer.node, area);
    UI.onCleanup(() => timer.stop());
    const next = () => {
      if (!alive) return;
      area.textContent = "";
      let it, tn, key = null;
      const d = due.shift();
      if (d) { it = VG.items[d.id]; tn = d.tense; key = d.key; }
      else { it = VG.shuffle(verbs)[0]; tn = VG.shuffle(open.filter((t) => VG.verbs[it.id][t]))[0] || "pres"; }
      const v = VG.verbs[it.id], p = Math.floor(Math.random() * 6), want = v[tn][p];
      const t0 = performance.now();
      const input = h("input", { class: "answer", lang: "it", autocapitalize: "off", autocomplete: "off", autocorrect: "off", spellcheck: "false", enterkeyhint: "go", placeholder: VG.PERSONS[p] + " …" });
      const go = () => {
        if (!alive) return;
        const r = UI.check(input.value, [want], { exact: true });
        run.answer(key, r.ok, performance.now() - t0, {});
        if (r.ok) VG.quest("conj", 1);
        else UI.toast(`${VG.PERSONS[p]} ${want}`);
        next();
      };
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
      area.append(h("div", { class: "prompt conj" }, h("div", { class: "ask" }, VG.TENSES[tn].name), h("div", { class: "conj-q" }, h("span", { class: "pron" }, VG.PERSONS[p]), h("span", { class: "inf", lang: "it" }, v.inf), h("span", { class: "dim" }, "(" + it.en + ")"))),
        h("div", { class: "answer-row" }, input), h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn", onclick: go }, "OK")));
      input.focus({ preventScroll: true });
    };
    next();
  };

  // Il o la? Nouns without their article: masculine or feminine.
  G.genere = function () {
    const run = new UI.Run();
    let alive = true;
    const nouns = VG.shuffle(VG.items.filter((it) => it.g && VG.learned(it.id)));
    const body = frame("Il o la?", run, () => { alive = false; over("genere", run.xp, 0); });
    const timer = UI.timerBar(45000, () => { alive = false; over("genere", run.xp, 0, Learn.stat(run.right, "right")); });
    const card = h("div", { class: "gender-card" });
    const m = h("button", { class: "btn gbtn g-m" }, "il · lo · l'  ♂");
    const f = h("button", { class: "btn gbtn g-f" }, "la · l'  ♀");
    body.append(timer.node, card, h("div", { class: "row gender-row" }, m, f));
    UI.onCleanup(() => timer.stop());
    let i = 0, cur, t0;
    const next = () => { if (!alive) return; cur = nouns[i++ % nouns.length]; card.textContent = cur.base; card.className = "gender-card"; t0 = performance.now(); };
    const pick = (g) => {
      if (!alive) return;
      const ok = cur.g === g;
      run.answer(null, ok, performance.now() - t0, { noSrs: true, base: 5 });
      card.textContent = cur.it;
      card.classList.add(ok ? "ok" : "bad", cur.g === "m" ? "g-m" : "g-f");
      setTimeout(next, ok ? 350 : 900);
    };
    m.onclick = () => pick("m"); f.onclick = () => pick("f");
    next();
  };

  // Orecchio: real recordings. Hear a word (due listening cards first) and pick what it was.
  G.orecchio = function () {
    const items = VG.pool("e", (it) => !!it.a).all.slice(0, 12);
    const tasks = items.map((it) => ({ kind: "listen", it, key: VG.card(it.id, "e") ? it.id + "e" : null, noRepeat: true }));
    const sents = VG.readableSents({ audio: true, limit: 3 });
    sents.forEach((s) => tasks.splice(Math.floor(Math.random() * tasks.length), 0, { kind: "build", sent: s, listen: true, noRepeat: true }));
    Learn.session({ title: "Orecchio", tasks, onFinish: (res) => over("orecchio", res.xp, 0, Learn.stat(res.right, "heard right")) });
  };
})();
