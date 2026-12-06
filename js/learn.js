/* Lessons, reviews and every exercise type. */
(function () {
  "use strict";
  const { h } = UI;
  const L = (window.Learn = {});

  // ------------------------------------------------------------------ pieces
  const genderCls = (it) => (it.g === "m" ? "g-m" : it.g === "f" ? "g-f" : "");
  L.itemWord = (it, big) => h("span", { class: "itword " + genderCls(it) + (big ? " big" : ""), lang: "it" }, it.it);
  function exampleFor(it) {
    const ids = VG.sentsByItem[it.id] || [];
    let best = null;
    for (const id of ids) {
      const s = VG.sents[id];
      if (s.x) continue;
      const score = (s.a ? 0 : 100) + (s.u > it.u ? 50 : 0) + Math.abs(s.it.length - 28);
      if (!best || score < best[0]) best = [score, s];
    }
    return best && best[1];
  }
  L.exampleFor = exampleFor;
  function sentLine(s, opts) {
    opts = opts || {};
    return h("div", { class: "sent" + (opts.small ? " small" : "") }, UI.speaker(s.a), h("div", null, h("div", { class: "it", lang: "it" }, s.it), opts.noEn ? null : h("div", { class: "en" }, s.en)));
  }
  L.sentLine = sentLine;
  const credit = (s) => (s && s.tid ? h("a", { class: "credit", href: "https://tatoeba.org/sentences/show/" + s.tid, target: "_blank", rel: "noopener" }, "Tatoeba #" + s.tid) : null);

  function feedback(root, ok, html, next, opts) {
    opts = opts || {};
    const bar = h("div", { class: "feedback " + (ok ? "ok" : "bad") },
      h("div", { class: "fb-text" }, h("b", null, ok ? (opts.title || VG.shuffle(["Bravo!", "Giusto!", "Perfetto!", "Esatto!", "Ottimo!"])[0]) : (opts.title || "Not quite")), html ? h("div", { html }) : null),
      h("button", { class: "btn " + (ok ? "" : "danger"), onclick: () => { bar.remove(); next(); } }, "Continue"));
    root.append(bar);
    setTimeout(() => bar.querySelector("button").focus({ preventScroll: true }), 50);
  }

  // ------------------------------------------------------------------ exercises. Each calls done({ok, ms, hinted, weak})
  const EX = (L.EX = {});

  EX.teach = function (root, t, done) {
    const it = t.it, ex = exampleFor(it);
    root.append(h("div", { class: "teach card" },
      h("div", { class: "teach-tag" }, t.review ? "Again" : "New " + (it.pos === "phrase" ? "phrase" : "word")),
      h("div", { class: "teach-main" }, UI.speaker(it.a, { big: true }), L.itemWord(it, true)),
      h("div", { class: "teach-en" }, it.en),
      it.g ? h("div", { class: "teach-meta" }, it.g === "m" ? "masculine" : "feminine", it.pl ? " · plural: " : "", it.pl ? UI.it(it.pl) : null) : null,
      VG.verbs[it.id] ? h("div", { class: "teach-meta" }, "io ", UI.it(VG.verbs[it.id].pres[0]), " · tu ", UI.it(VG.verbs[it.id].pres[1]), " · noi ", UI.it(VG.verbs[it.id].pres[3])) : null,
      ex ? h("div", { class: "teach-ex" }, sentLine(ex), credit(ex)) : null,
      !it.a ? h("div", { class: "teach-noaudio" }, "No native recording yet for this one.") : null),
      h("div", { class: "row teach-nav" },
        t.back ? h("button", { class: "btn ghost", onclick: t.back }, "‹ Back") : null,
        h("button", { class: "btn grow", onclick: () => done({ ok: true, teach: true }) }, "Got it")));
    setTimeout(() => UI.say(it), 250);
  };

  function choices(root, prompt, opts, correctIdx, done, extra) {
    extra = extra || {};
    const t0 = performance.now();
    let answered = false;
    const grid = h("div", { class: "choices" + (extra.it ? " it-choices" : "") });
    window.__vgWant = opts[correctIdx];
    opts.forEach((o, i) => {
      const b = h("button", { class: "choice", lang: extra.it ? "it" : "en", onclick: () => {
        if (answered) return;
        answered = true;
        const ok = i === correctIdx, ms = performance.now() - t0;
        b.classList.add(ok ? "right" : "wrong");
        grid.children[correctIdx].classList.add("right");
        if (extra.onAnswer) extra.onAnswer(ok);
        if (ok) { setTimeout(() => done({ ok, ms, weak: true }), 650); }
        else feedback(root, false, extra.reveal || "", () => done({ ok, ms, weak: true }));
      } }, o);
      grid.append(b);
    });
    root.append(prompt, grid);
  }

  EX.meaning = function (root, t, done) {
    const it = t.it;
    const ds = VG.distractors(it, 3);
    const opts = VG.shuffle([it, ...ds]);
    choices(root, h("div", { class: "prompt" }, h("div", { class: "ask" }, "What does this mean?"), h("div", { class: "row center" }, L.itemWord(it, true))),
      opts.map((o) => o.en), opts.indexOf(it), done, { reveal: `<span lang="it">${UI.esc(it.it)}</span> = ${UI.esc(it.en)}`, onAnswer: () => UI.say(it) });
  };
  EX.listen = function (root, t, done) {
    const it = t.it;
    const ds = VG.distractors(it, 3);
    const opts = VG.shuffle([it, ...ds]);
    choices(root, h("div", { class: "prompt" }, h("div", { class: "ask" }, "Listen. What did you hear?"), h("div", { class: "row center" }, UI.speaker(it.a, { big: true }))),
      opts.map((o) => o.en), opts.indexOf(it), (r) => { if (r.ok) VG.quest("listen", 1); done(r); }, { reveal: `<span lang="it">${UI.esc(it.it)}</span> = ${UI.esc(it.en)}` });
    setTimeout(() => UI.say(it), 200);
  };
  EX.pickItalian = function (root, t, done) {
    const it = t.it;
    const ds = VG.distractors(it, 3);
    const opts = VG.shuffle([it, ...ds]);
    choices(root, h("div", { class: "prompt" }, h("div", { class: "ask" }, "How do you say it in Italian?"), h("div", { class: "en-big" }, it.en)),
      opts.map((o) => o.it), opts.indexOf(it), done, { it: true, onAnswer: () => UI.say(it) });
  };

  // Typed answer, with a mic where the device can listen. Accents on iPhone: hold the vowel key.
  function typed(root, promptNode, targets, done, opt) {
    opt = opt || {};
    window.__vgWant = targets[0];
    const t0 = performance.now();
    const input = h("input", { class: "answer", lang: "it", autocapitalize: "off", autocomplete: "off", autocorrect: "off", spellcheck: "false", enterkeyhint: "done", placeholder: opt.placeholder || "Type in Italian" });
    let hinted = false, finished = false;
    const finish = (r, spoken) => {
      if (finished) return;
      finished = true;
      input.blur();
      const ms = performance.now() - t0;
      if (opt.onAnswer) opt.onAnswer(r);
      const want = UI.esc(r.want);
      if (r.ok) {
        const note = UI.checkNote(r);
        feedback(root, true, (note ? note + ": " : "") + (r.how !== "exact" || spoken ? `<span lang="it">${want}</span>` : "") + (opt.after ? " " + opt.after : ""), () => done({ ok: true, ms, hinted: hinted || r.how === "article" || r.how === "typo" }));
      } else {
        feedback(root, false, (r.how === "gender" ? UI.checkNote(r) + ". " : "") + `Answer: <span lang="it">${want}</span>` + (opt.after ? " " + opt.after : ""), () => done({ ok: false, ms }));
      }
    };
    const submit = () => { if (input.value.trim()) finish(UI.check(input.value, targets, opt)); };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
    const row = h("div", { class: "answer-row" }, input);
    if (SP.available() && !opt.noMic) {
      const mic = h("button", { class: "mic", "aria-label": "Say it" }, "🎤");
      mic.onclick = () => {
        if (finished) return;
        input.blur();
        SP.listen((ev) => {
          if (ev.type === "cancel" || finished) return;
          if (ev.type === "result") {
            VG.quest("speak", 1);
            const heard = ev.alts[0] || "";
            const ok = targets.some((tg) => SP.matches(ev.alts, tg));
            input.value = heard;
            finish(ok ? { ok: true, how: "exact", want: targets[0] } : { ok: false, how: "wrong", want: targets[0] }, true);
          } else UI.toast(SP.errorText(ev));
        });
      };
      row.append(mic);
    }
    const hintBtn = opt.hint ? h("button", { class: "btn ghost small", onclick: () => { hinted = true; input.placeholder = opt.hint; hintBtn.remove(); } }, "Hint") : null;
    root.append(promptNode, row, h("div", { class: "row" }, hintBtn, h("span", { class: "grow" }), h("button", { class: "btn", onclick: submit }, "Check")),
      h("div", { class: "accent-keys" }, ..."àèéìòù".split("").map((c) => h("button", { class: "key", onpointerdown: (e) => { e.preventDefault(); const p = input.selectionStart ?? input.value.length; input.value = input.value.slice(0, p) + c + input.value.slice(p); input.setSelectionRange(p + 1, p + 1); input.focus(); } }, c))));
    setTimeout(() => input.focus({ preventScroll: true }), 80);
  }
  EX.produce = function (root, t, done) {
    const it = t.it;
    const hint = it.it.replace(/[^\s']/g, (c, i) => (i === 0 || it.it[i - 1] === " " || it.it[i - 1] === "'" ? c : "·"));
    typed(root, h("div", { class: "prompt" }, h("div", { class: "ask" }, it.g ? "Say it in Italian, with the article" : "Say it in Italian"), h("div", { class: "en-big" }, it.en)),
      UI.targetsOf(it), done, { hint: t.hint !== false ? hint : null, onAnswer: () => UI.say(it) });
  };
  EX.conj = function (root, t, done) {
    const v = VG.verbs[t.it.id], T = VG.TENSES[t.tense];
    const p = t.person != null ? t.person : Math.floor(Math.random() * 6);
    let want, show;
    if (t.tense === "pp") {
      const auxT = v.aux === "essere" ? ["sono", "sei", "è", "siamo", "siete", "sono"] : ["ho", "hai", "ha", "abbiamo", "avete", "hanno"];
      let part = v.pp;
      if (v.aux === "essere" && p >= 3) part = part.replace(/o$/, "i");
      want = auxT[p] + " " + part;
      show = want;
    } else { want = v[t.tense][p]; show = want; }
    const pron = VG.PERSONS[p];
    typed(root, h("div", { class: "prompt conj" }, h("div", { class: "ask" }, T.name, " · ", h("i", null, T.en)),
      h("div", { class: "conj-q" }, h("span", { class: "pron" }, pron), h("span", { class: "inf", lang: "it" }, v.inf), h("span", { class: "dim" }, "(" + t.it.en + ")"))),
      [want], (r) => { if (r.ok) VG.quest("conj", 1); done(r); }, { exact: true, noMic: false, placeholder: pron + " …", hint: null, after: v.aux === "essere" && t.tense === "pp" ? "(with essere the ending agrees: -o/-a/-i/-e)" : "" });
  };
  EX.say = function (root, t, done) {
    // pronunciation practice: hear it, say it
    const it = t.it;
    const target = it.base || it.it;
    root.append(h("div", { class: "prompt" }, h("div", { class: "ask" }, "Listen, then say it"), h("div", { class: "row center" }, UI.speaker(it.a, { big: true }), L.itemWord(it, true)), h("div", { class: "en" }, it.en)));
    const status = h("div", { class: "say-status" });
    const mic = h("button", { class: "mic big" }, "🎤");
    let tries = 0;
    let over = false;
    mic.onclick = () => {
      if (over) return;
      status.textContent = "";
      SP.listen((ev) => {
        if (ev.type === "cancel") return;
        if (ev.type !== "result") { status.textContent = SP.errorText(ev); return; }
        tries++;
        VG.quest("speak", 1);
        const ok = SP.matches(ev.alts, target);
        status.textContent = "Heard: " + ev.alts[0];
        if (ok || tries >= 3) over = true;
        if (ok || tries >= 3) feedback(root, ok, ok ? "" : `Keep practising: <span lang="it">${UI.esc(it.it)}</span>`, () => done({ ok, ms: 3000, noSrs: true }), { title: ok ? "Perfetto!" : "Close enough for now" });
      });
    };
    root.append(h("div", { class: "row center" }, mic), status, h("button", { class: "btn ghost small", onclick: () => done({ ok: true, ms: 3000, noSrs: true, skipped: true }) }, "Can't talk now"));
    setTimeout(() => UI.say(it), 250);
  };

  // Sentence tiles. listen: hear it (no English) and rebuild it.
  const tilesOf = (s) => s.t.map((t) => t[1]).filter((w) => /[A-Za-zÀ-ÿ0-9]/.test(w));
  EX.build = function (root, t, done) {
    const s = t.sent;
    const words = tilesOf(s);
    const extra = VG.shuffle(VG.items.filter((x) => VG.learned(x.id) && x.pos !== "phrase" && !words.includes(x.base) && !x.base.includes(" "))).slice(0, Math.min(3, Math.max(1, Math.floor(words.length / 3)))).map((x) => x.base);
    const bank = VG.shuffle(words.concat(extra).map((w, i) => ({ w, i })));
    window.__vgWant = words;
    const t0 = performance.now();
    const line = h("div", { class: "tile-line" });
    const pool = h("div", { class: "tile-pool" });
    const picked = [];
    const redraw = () => {
      line.textContent = ""; pool.textContent = "";
      for (const p of picked) line.append(h("button", { class: "tile", lang: "it", onclick: () => { picked.splice(picked.indexOf(p), 1); UI.sfx.tap(); redraw(); } }, p.w));
      for (const b of bank) if (!picked.includes(b)) pool.append(h("button", { class: "tile", lang: "it", onclick: () => { picked.push(b); UI.sfx.tap(); redraw(); } }, b.w));
    };
    redraw();
    const prompt = t.listen
      ? h("div", { class: "prompt" }, h("div", { class: "ask" }, "Listen and build what you hear"), h("div", { class: "row center" }, UI.speaker(s.a, { big: true })))
      : h("div", { class: "prompt" }, h("div", { class: "ask" }, "Build this in Italian"), h("div", { class: "en-big" }, s.en));
    root.append(prompt, line, pool, h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn", onclick: () => {
      const got = picked.map((p) => p.w).join(" ");
      const ok = UI.deacc(UI.norm(got)) === UI.deacc(UI.norm(words.join(" ")));
      const ms = performance.now() - t0;
      if (ok) VG.quest("sent", 1);
      if (t.listen && ok) VG.quest("listen", 1);
      UI.saySent(s);
      feedback(root, ok, `<span lang="it">${UI.esc(s.it)}</span><br><span class="dim">${UI.esc(s.en)}</span>`, () => done({ ok, ms }));
    } }, "Check")), credit(s));
    if (t.listen) setTimeout(() => UI.saySent(s), 250);
  };
  // Fill the gap with the right word.
  EX.cloze = function (root, t, done) {
    const s = t.sent, it = t.it;
    const idx = s.t.findIndex((x) => x[0] === it.id);
    const surface = s.t[idx][1];
    const others = VG.distractors(it, 3, { pred: (x) => x.pos === it.pos || it.pos === "phrase" }).map((x) => x.base);
    const opts = VG.shuffle([surface, ...others]);
    const parts = s.t.map((x, i) => (i === idx ? h("span", { class: "gap" }, "____") : h("span", null, x[1])));
    const sentNode = h("div", { class: "cloze it", lang: "it" });
    parts.forEach((p, i) => { if (i && /[\wÀ-ÿ]/.test(s.t[i][1]) && !/'$/.test(s.t[i - 1][1])) sentNode.append(" "); sentNode.append(p); });
    choices(root, h("div", { class: "prompt" }, h("div", { class: "ask" }, "Fill the gap"), sentNode, h("div", { class: "en dim" }, s.en)),
      opts, opts.indexOf(surface), (r) => { UI.saySent(s); done(r); }, { it: true, reveal: `<span lang="it">${UI.esc(s.it)}</span>` });
  };

  // ------------------------------------------------------------------ a session: a queue of tasks; misses come back
  L.session = function (opts) {
    const run = new UI.Run();
    const queue = opts.tasks.slice();
    let total = queue.filter((t) => t.kind !== "teach" && t.kind !== "grammar").length, doneN = 0;
    let quitting = false;
    UI.go((root) => {
      const prog = h("i");
      const bar = h("div", { class: "progress" }, prog);
      const body = h("div", { class: "ex-body" });
      root.append(h("div", { class: "ex-top" }, h("button", { class: "iconbtn", "aria-label": "Quit", onclick: () => { UI.confirm("Leave this session? Answers so far are saved.", () => { quitting = true; finish(true); }); } }, "✕"), bar, run.hud), body);
      // cards (new words, grammar) shown since the last question: "Back" steps through these
      let seen = [];
      const goBack = (t) => () => { UI.stopAudio(); queue.unshift(seen.pop(), t); next(true); };
      const next = (fromBack) => {
        if (quitting) return;
        prog.style.transform = `scaleX(${total ? doneN / total : 1})`;
        const t = queue.shift();
        window.__vgTask = t ? t.kind : "done";
        if (!t) return finish(false);
        body.textContent = "";
        body.className = "ex-body ex-" + t.kind;
        window.scrollTo(0, 0);
        const isCard = t.kind === "teach" || t.kind === "grammar";
        if (!isCard) seen = [];
        const back = isCard && seen.length ? goBack(t) : null;
        const forward = () => { seen.push(t); next(); };
        if (t.kind === "grammar") return grammarCard(body, t.unit, forward, back);
        if (t.kind === "dialogue") return dialogue(body, t.unit, run, () => { doneN++; next(); });
        EX[t.kind](body, isCard ? { ...t, back } : t, (r) => {
          if (r.teach) { if (opts.onTeach && !t.taught) opts.onTeach(t.it); t.taught = true; return forward(); }
          const key = r.noSrs || opts.noSrs ? null : t.key || null;
          run.answer(key, r.ok, r.ms || 4000, { weak: r.weak, hinted: r.hinted, noSrs: !key });
          if (opts.onAnswer) opts.onAnswer(t, r);
          if (!r.ok && !t.noRepeat) {
            // missed items come back a few questions later
            const again = { ...t, again: true };
            queue.splice(Math.min(queue.length, 3), 0, again);
            total++;
          }
          doneN++;
          next();
        });
      };
      const finish = (early) => {
        const res = { right: run.right, wrong: run.wrong, xp: run.xp, best: run.best, reviewed: run.reviewed, early };
        if (opts.onFinish) opts.onFinish(res);
        else summary(res, opts);
      };
      next();
    });
  };
  function summary(res, opts) {
    UI.replace((root) => {
      const acc = res.right + res.wrong ? Math.round((100 * res.right) / (res.right + res.wrong)) : 100;
      root.append(h("div", { class: "summary" },
        h("h2", null, opts.title || "Fatto!"),
        h("div", { class: "stats" }, stat(res.xp, "XP"), stat(acc + "%", "accuracy"), stat(res.best, "best run"), stat(res.reviewed, "reviewed")),
        VG.dueCount() ? h("p", null, VG.dueCount(), " still due today.") : h("p", null, "Nothing left due today. ", VG.day().cleared ? "Reviews cleared!" : ""),
        h("button", { class: "btn wide", onclick: () => UI.home() }, "Back to the map")));
      if (acc >= 80) UI.sfx.win();
    });
  }
  const stat = (v, label) => h("div", { class: "stat" }, h("b", null, v), h("span", null, label));
  L.stat = stat;

  function grammarCard(body, u, next, back) {
    body.append(h("div", { class: "card grammar" }, h("div", { class: "teach-tag" }, "Grammar"), h("h3", null, u.grammar.title), h("div", { class: "g-body", html: u.grammar.html })),
      h("div", { class: "row teach-nav" }, back ? h("button", { class: "btn ghost", onclick: back }, "‹ Back") : null, h("button", { class: "btn grow", onclick: next }, "Andiamo!")));
  }
  L.grammarCard = grammarCard;

  // Role-play: you are B. Pick what B says next, from lines that don't belong.
  function dialogue(body, u, run, done) {
    const lines = u.dialogue;
    const others = VG.units.filter((x) => x.dialogue.length && x !== u).flatMap((x) => x.dialogue.filter((l) => l.who === "B"));
    const chat = h("div", { class: "chat" });
    body.append(h("div", { class: "ask" }, "Conversation at ", u.place, ". You are ", h("b", null, "B"), "."), chat);
    const opts = h("div", { class: "choices it-choices" });
    body.append(opts);
    let i = 0;
    const bubble = (l, mine) => {
      const b = h("div", { class: "bubble " + (mine ? "me" : "them") }, h("div", { class: "it", lang: "it" }, l.it), h("div", { class: "en" }, l.en), l.a ? UI.speaker(l.a) : null);
      chat.append(b);
      b.scrollIntoView({ behavior: "smooth", block: "end" });
      if (l.a) UI.play(l.a);
    };
    const step = () => {
      opts.textContent = "";
      if (i >= lines.length) {
        body.append(h("button", { class: "btn wide", onclick: done }, "Continue"));
        return;
      }
      const l = lines[i];
      if (l.who !== "B") { bubble(l, false); i++; setTimeout(step, 700); return; }
      const wrong = VG.shuffle(others).slice(0, 2);
      window.__vgWant = l.it;
      const set = VG.shuffle([l, ...wrong]);
      const t0 = performance.now();
      set.forEach((o) => opts.append(h("button", { class: "choice", lang: "it", onclick: (e) => {
        const ok = o === l;
        run.answer(null, ok, performance.now() - t0, { noSrs: true, base: 8 });
        if (!ok) { e.currentTarget.classList.add("wrong"); return; }
        bubble(l, true); i++; setTimeout(step, 500);
      } }, o.it)));
    };
    step();
  }

  // ------------------------------------------------------------------ building tasks
  // Lessons teach in groups of five: meet them, recognise them, hear them, produce them, then see them in sentences.
  L.lessonTasks = function (u) {
    const tasks = [];
    if (u.grammar) tasks.push({ kind: "grammar", unit: u });
    const items = u.items.map((i) => VG.items[i]);
    const taught = new Set();
    for (let g = 0; g < items.length; g += 5) {
      const grp = items.slice(g, g + 5);
      for (const it of grp) { tasks.push({ kind: "teach", it }); taught.add(it.id); }
      for (const it of VG.shuffle(grp)) tasks.push({ kind: "meaning", it, key: null });
      for (const it of VG.shuffle(grp.filter((x) => x.a))) tasks.push({ kind: "listen", it });
      for (const it of VG.shuffle(grp)) tasks.push({ kind: it.pos === "phrase" || it.it.length > 14 ? "pickItalian" : "produce", it });
    }
    // sentences that use this unit's words and nothing unknown
    const extra = new Set(u.items);
    const sents = VG.readableSents({ focus: items, extra, limit: 4 }).filter((s) => s.it.split(" ").length >= 2);
    sents.forEach((s, i) => {
      const it = items.find((x) => s.t.some((t) => t[0] === x.id));
      if (i % 2 === 0 && it) tasks.push({ kind: "cloze", sent: s, it });
      else tasks.push({ kind: s.a && i % 3 === 1 ? "build" : "build", sent: s, listen: !!s.a && i === 3 });
    });
    const sayable = items.filter((x) => x.a);
    if (SP.available() && sayable.length) tasks.push({ kind: "say", it: VG.shuffle(sayable)[0] });
    if (u.dialogue && u.dialogue.length) tasks.push({ kind: "dialogue", unit: u });
    return tasks;
  };

  L.startLesson = function (u) {
    const gate = VG.gate();
    if (!gate.open) { UI.toast(`Clear your ${gate.due} reviews first`); return L.startReview(); }
    const taught = new Set();
    L.session({
      title: u.place,
      tasks: L.lessonTasks(u),
      onTeach: (it) => { taught.add(it.id); },
      onFinish: (res) => {
        if (res.early) { for (const id of taught) VG.enroll(id, 3); VG.save(true); UI.home(); return; }
        for (const id of u.items) VG.enroll(id, res.wrong <= 2 ? 3 : 2);
        const acc = res.right / Math.max(1, res.right + res.wrong);
        const stars = acc >= 0.95 ? 3 : acc >= 0.8 ? 2 : 1;
        VG.finishUnit(u.key, stars);
        VG.S.coins += 5 * stars;
        VG.markStudied();
        VG.save(true);
        UI.replace((root) => {
          const ch = VG.chapterBy[u.ch];
          root.append(h("div", { class: "summary" },
            h("div", { class: "stamp", style: { borderColor: ch.color, color: ch.color } }, u.place),
            h("h2", null, "Tappa completata!"),
            h("div", { class: "stars" }, "★".repeat(stars) + "☆".repeat(3 - stars)),
            h("div", { class: "stats" }, stat(res.xp, "XP"), stat(Math.round(acc * 100) + "%", "accuracy"), stat("+" + 5 * stars, "coins"), stat(VG.knownCount(), "words known")),
            h("p", null, "These words now come back in your reviews, spaced out so they stick."),
            h("button", { class: "btn wide", onclick: () => UI.home() }, "Continue the trip")));
          UI.confetti(); UI.sfx.win();
        });
      },
    });
  };

  // Due cards, worst first. Every skill gets its own exercise.
  L.reviewTasks = function (limit) {
    const due = VG.dueCards(limit || 30);
    return due.map((d) => {
      const it = VG.items[d.id];
      if (d.sk === "c") return { kind: "conj", it, tense: d.tense, key: d.key };
      if (d.sk === "e") return { kind: "listen", it, key: d.key };
      if (d.sk === "s") return { kind: it.pos === "phrase" && it.it.length > 18 ? "pickItalian" : "produce", it, key: d.key, hint: false };
      // well-known readings get tested in context when a sentence allows
      if (d.c.s > 8) {
        const s = VG.readableSents({ focus: [it], limit: 1 })[0];
        if (s && s.t.some((t) => t[0] === it.id)) return { kind: "cloze", it, sent: s, key: d.key };
      }
      return { kind: "meaning", it, key: d.key };
    });
  };
  L.startReview = function () {
    const tasks = L.reviewTasks(30);
    if (!tasks.length) { UI.toast("Nothing due. Nice!"); return; }
    L.session({ title: "Ripasso fatto!", tasks });
  };
  // Practice what you know without touching the schedule: sentences and conjugations.
  L.startPractice = function (kind) {
    const tasks = [];
    if (kind === "sent") {
      const ss = VG.readableSents({ limit: 10 });
      if (ss.length < 3) { UI.toast("Learn a few more words first"); return; }
      ss.forEach((s, i) => tasks.push({ kind: "build", sent: s, listen: !!s.a && i % 2 === 1, noRepeat: true }));
    } else if (kind === "conj") {
      const open = VG.tensesOpen();
      const verbs = VG.items.filter((it) => VG.verbs[it.id] && VG.learned(it.id));
      if (!verbs.length || !open.length) { UI.toast("Conjugation opens after the second stop in Rome"); return; }
      for (let i = 0; i < 12; i++) { const it = VG.shuffle(verbs)[0]; const tn = VG.shuffle(open.filter((x) => VG.verbs[it.id][x]))[0]; if (tn) tasks.push({ kind: "conj", it, tense: tn, noRepeat: true }); }
    } else if (kind === "listen") {
      const ss = VG.readableSents({ audio: true, limit: 10, allowStranger: true });
      if (ss.length < 3) { UI.toast("Learn a few more words first"); return; }
      ss.forEach((s) => tasks.push({ kind: "build", sent: s, listen: true, noRepeat: true }));
    } else if (kind === "speak") {
      const its = VG.shuffle(VG.items.filter((it) => VG.learned(it.id) && it.a)).slice(0, 8);
      if (!its.length) { UI.toast("Learn a few words first"); return; }
      its.forEach((it) => tasks.push({ kind: "say", it, noRepeat: true }));
    }
    L.session({ title: "Pratica", tasks, noSrs: true });
  };
})();
