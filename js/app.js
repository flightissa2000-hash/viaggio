/* Screens: onboarding, the trip map, practice, friends, profile. */
(function () {
  "use strict";
  const { h } = UI;
  let tab = "map";

  // ------------------------------------------------------------------ shell
  function tabs() {
    const turn = Social.myTurn().length + VG.S.social.inbox.length;
    const t = (id, icon, label, badge) => h("button", { class: "tab" + (tab === id ? " on" : ""), onclick: () => { tab = id; UI.home(); } }, h("span", { class: "ti" }, icon), h("span", null, label), badge ? h("i", { class: "badge" }, badge) : null);
    return h("nav", { class: "tabs" }, t("map", "🗺️", "Viaggio", VG.dueCount() ? "" : ""), t("play", "🎲", "Pratica"), t("friends", "👥", "Amici", turn || ""), t("me", "🙂", "Io"));
  }
  function header() {
    const lv = VG.level();
    return h("header", { class: "head" },
      h("div", { class: "brand" }, h("span", { class: "flag" }), "Viaggio"),
      h("div", { class: "chips" },
        h("span", { class: "chip", title: "Streak" }, "🔥 ", VG.S.streak.n),
        h("span", { class: "chip", title: "Coins" }, "🪙 ", VG.S.coins),
        h("span", { class: "chip", title: "Level" }, "Lv ", lv.lv)));
  }
  UI.homeScreen = function (root) {
    if (!VG.S.profile) return onboarding(root);
    root.append(header());
    const main = h("main", { class: "main" });
    root.append(main, tabs());
    ({ map: mapTab, play: playTab, friends: friendsTab, me: meTab })[tab](main);
  };

  // ------------------------------------------------------------------ onboarding
  function onboarding(root) {
    let emoji = Social.EMOJI[0], color = Social.COLORS[0];
    const name = h("input", { class: "answer", placeholder: "Your name", maxlength: 20, autocomplete: "nickname" });
    const preview = h("div", { class: "row center" });
    const drawPrev = () => { preview.textContent = ""; preview.append(UI.avatar({ emoji, color }, 72)); };
    drawPrev();
    const emojis = h("div", { class: "emoji-grid" }, Social.EMOJI.map((e) => h("button", { class: "emoji", onclick: () => { emoji = e; drawPrev(); } }, e)));
    const colors = h("div", { class: "emoji-grid" }, Social.COLORS.map((c) => h("button", { class: "swatch", style: { background: c }, onclick: () => { color = c; drawPrev(); } })));
    root.append(h("div", { class: "onboard" },
      h("div", { class: "hero" }, h("span", { class: "flag big" }), h("h1", null, "Viaggio"), h("p", null, "A trip through Italy, from your first ", h("i", null, "ciao"), " to real conversations.")),
      h("ol", { class: "how" },
        h("li", null, "Each stop on the map teaches words, a bit of grammar and a real conversation."),
        h("li", null, "Every recording is a real Italian voice: no robots."),
        h("li", null, "Reviews come back right before you'd forget. New stops open once today's reviews are done."),
        h("li", null, "Add friends with a code, race them live, or send challenges.")),
      h("h3", null, "Make your traveller"), preview, name, emojis, colors,
      h("button", { class: "btn wide", onclick: () => { Social.makeProfile(name.value || "Viaggiatore", emoji, color); Social.start(); UI.home(); } }, "Partiamo! (Let's go)")));
  }

  // ------------------------------------------------------------------ map
  function questsBox() {
    const qs = VG.quests();
    const done = qs.filter((q) => q.done).length;
    return h("details", { class: "card quests" }, h("summary", null, "Today's goals ", h("span", { class: "dim" }, `${done}/${qs.length}`)),
      qs.map((q) => h("div", { class: "quest" + (q.done ? " done" : "") }, h("span", null, q.done ? "✅ " : "", q.text), h("span", { class: "qbar" }, h("i", { style: { width: (100 * q.p) / q.goal + "%" } })), h("span", { class: "dim" }, "🪙", q.coins))));
  }
  function reviewBox() {
    const due = VG.dueCount();
    const d = VG.day();
    if (due) return h("button", { class: "card review-cta", onclick: () => Learn.startReview() }, h("div", null, h("b", null, "Ripasso"), h("div", { class: "dim" }, `${due} to review. New stops open when you're done.`)), h("span", { class: "big-n" }, due));
    return h("div", { class: "card review-done" }, d.cleared ? "✅ Reviews cleared for today." : "Nothing to review right now.", d.new >= VG.S.set.newCap ? h("div", { class: "dim" }, `You've met ${d.new} new words today: more is fine, but they'll all come back tomorrow.`) : null);
  }
  function mapTab(main) {
    main.append(reviewBox(), questsBox());
    const next = VG.nextUnit();
    const gate = VG.gate();
    const curCh = next ? next.ch : VG.chapters[VG.chapters.length - 1].key;
    const chIdx = VG.chapters.findIndex((c) => c.key === curCh);
    const showAll = mapTab.all;
    VG.chapters.forEach((ch, ci) => {
      const units = VG.units.filter((u) => u.ch === ch.key);
      if (!units.length) return;
      const doneN = units.filter((u) => VG.isDone(u.key)).length;
      const far = ci > chIdx + 1 && !showAll;
      if (far) return;
      const sec = h("section", { class: "chapter", style: { "--c": ch.color } },
        h("div", { class: "ch-head" }, h("div", null, h("h2", null, ch.name), h("div", { class: "dim" }, ch.city, " · ", units[0].lvl, units[units.length - 1].lvl !== units[0].lvl ? "–" + units[units.length - 1].lvl : "")), h("span", { class: "ch-n" }, doneN, "/", units.length)));
      const collapsed = ci < chIdx && !sec.open;
      const path = h("div", { class: "path" });
      const list = ci < chIdx ? units.slice(-1) : ci === chIdx ? units : units.slice(0, 3);
      if (ci < chIdx) path.append(h("button", { class: "btn ghost small", onclick: (e) => { e.currentTarget.remove(); path.textContent = ""; units.forEach((u, i) => path.append(stop(u, i, next, gate))); } }, `Show all ${units.length} stops`));
      list.forEach((u, i) => path.append(stop(u, units.indexOf(u), next, gate)));
      if (ci > chIdx && units.length > 3) path.append(h("div", { class: "dim small center" }, `…and ${units.length - 3} more stops`));
      sec.append(path);
      main.append(sec);
      void collapsed;
    });
    if (!showAll && chIdx + 2 < VG.chapters.length) main.append(h("button", { class: "btn ghost wide", onclick: () => { mapTab.all = true; UI.refresh(); } }, "Show the whole trip"));
    // keep the current stop in view
    setTimeout(() => { const c = document.querySelector(".stop.current"); if (c) c.scrollIntoView({ block: "center" }); }, 30);
  }
  function stop(u, i, next, gate) {
    const done = VG.isDone(u.key), cur = next && next.key === u.key;
    const locked = !done && !cur;
    const st = VG.S.units[u.key];
    const node = h("div", { class: "stop" + (done ? " done" : "") + (cur ? " current" : "") + (locked ? " locked" : ""), style: { marginLeft: (Math.sin(i * 0.9) * 18 + 20) + "%" } },
      h("button", { class: "pin", disabled: locked, onclick: () => openUnit(u) }, done ? "✓" : cur ? "▶" : "•"),
      h("div", { class: "stop-label" }, h("b", null, u.place), h("span", null, u.title), st ? h("span", { class: "stars-s" }, "★".repeat(st.stars)) : null));
    if (cur) node.append(h("button", { class: "btn small go", onclick: () => openUnit(u) }, gate.open ? "Start" : "Review first"));
    return node;
  }
  function openUnit(u) {
    const done = VG.isDone(u.key);
    UI.modal((box, close) => {
      const items = u.items.map((i) => VG.items[i]);
      box.append(h("div", { class: "teach-tag" }, VG.chapterBy[u.ch].name, " · ", u.lvl),
        h("h3", null, u.place), h("p", { class: "dim" }, u.title, u.grammar ? " · Grammar: " + u.grammar.title : "", u.dialogue.length ? " · Conversation" : ""),
        h("div", { class: "word-chips" }, items.slice(0, 24).map((it) => h("span", { class: "wchip " + (it.g === "m" ? "g-m" : it.g === "f" ? "g-f" : ""), lang: "it" }, it.it))),
        h("div", { class: "row" },
          u.grammar ? h("button", { class: "btn ghost", onclick: () => { close(); UI.go((root) => { root.append(UI.top(u.grammar.title)); const b = h("div", { class: "ex-body" }); root.append(b); Learn.grammarCard(b, u, () => UI.back()); }); } }, "Grammar") : null,
          h("span", { class: "grow" }),
          h("button", { class: "btn", onclick: () => { close(); Learn.startLesson(u); } }, done ? "Replay" : "Start")));
    });
  }

  // ------------------------------------------------------------------ practice + arcade
  function playTab(main) {
    main.append(h("h2", { class: "sec" }, "Practice"), h("div", { class: "grid2" },
      tile("🧱", "Sentences", "Build sentences from words you know", () => Learn.startPractice("sent")),
      tile("🎧", "Listening", "Real recordings, rebuild what you hear", () => Learn.startPractice("listen")),
      tile("🔤", "Conjugation", "Verb forms for the tenses you've met", () => Learn.startPractice("conj")),
      SP.available() ? tile("🎤", "Speaking", "Hear it, say it", () => Learn.startPractice("speak")) : tile("🎤", "Speaking", "Your browser can't listen here", () => UI.toast("Speech recognition isn't available in this browser"))));
    main.append(h("p", { class: "dim small" }, "Practice never changes your review schedule. Only reviews and the arcade's due cards do."));
    main.append(h("h2", { class: "sec" }, "Arcade"), h("div", { class: "grid2" }, Games.LIST.map((g) => {
      const r = Games.ready(g.id);
      const best = VG.S.best["g-" + g.id];
      return tile(g.icon, g.name, r === true ? g.en + (best ? ` · Best ${best}` : "") : r, () => Games.start(g.id), r !== true);
    })));
  }
  const tile = (icon, name, sub, fn, dim) => h("button", { class: "gtile" + (dim ? " dim" : ""), onclick: fn }, h("span", { class: "gicon" }, icon), h("b", null, name), h("span", null, sub));

  // ------------------------------------------------------------------ friends
  function friendsTab(main, quiet) {
    const me = Social.me();
    const codeBox = h("div", { class: "card mycode" },
      h("div", { class: "dim" }, "Your friend code"),
      h("div", { class: "code" }, me.code),
      h("div", { class: "row" },
        h("button", { class: "btn ghost small", onclick: () => { navigator.clipboard && navigator.clipboard.writeText(me.code); UI.toast("Copied"); } }, "Copy"),
        navigator.share ? h("button", { class: "btn small", onclick: () => navigator.share({ title: "Viaggio", text: `Add me on Viaggio! My friend code is ${me.code}`, url: location.href.split("#")[0] }).catch(() => { }) }, "Share") : null));
    const input = h("input", { class: "answer", placeholder: "Friend's code (XXXX-XXXX)", autocapitalize: "characters", autocomplete: "off", autocorrect: "off", spellcheck: "false" });
    const add = h("div", { class: "card" }, h("b", null, "Add a friend"), h("div", { class: "answer-row" }, input), h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn", onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { await Social.addFriend(input.value); UI.toast("Request sent"); UI.refresh(); }
      catch (err) { UI.toast(err.message || "Couldn't reach the relay. Try again."); b.disabled = false; }
    } }, "Add")));
    main.append(codeBox);
    for (const r of VG.S.social.inbox.filter((x) => x.kind === "req")) {
      main.append(h("div", { class: "card req" }, UI.avatar(r, 40), h("div", { class: "grow" }, h("b", null, r.name), h("div", { class: "dim small" }, "wants to be friends")),
        h("button", { class: "btn ghost small", onclick: () => { Social.decline(r); UI.refresh(); } }, "No"), h("button", { class: "btn small", onclick: async () => { await Social.accept(r); UI.refresh(); } }, "Accept")));
    }
    for (const g of Social.myTurn()) {
      const f = VG.S.friends[g.with];
      if (!f) continue;
      main.append(h("div", { class: "card req turn" }, UI.avatar(f, 40), h("div", { class: "grow" }, h("b", null, f.name, " challenged you"), h("div", { class: "dim small" }, `${g.theirs} points to beat`)),
        h("button", { class: "btn small", onclick: () => playChallenge(g, f) }, "Play")));
    }
    const fs = Social.friends();
    if (fs.length) main.append(leaderboard(fs));
    main.append(h("h2", { class: "sec" }, "Friends"));
    if (!fs.length) main.append(h("p", { class: "dim" }, "No friends yet. Share your code, or add theirs below."));
    for (const f of fs) main.append(friendCard(f));
    main.append(add);
    const recent = VG.S.social.games.filter((g) => g.done).slice(-6).reverse();
    if (recent.length) {
      main.append(h("h2", { class: "sec" }, "Recent challenges"));
      for (const g of recent) { const f = VG.S.friends[g.with]; if (f) main.append(h("div", { class: "card hist" }, UI.avatar(f, 28), h("span", { class: "grow" }, f.name), h("b", { class: g.mine > g.theirs ? "won" : g.mine < g.theirs ? "lost" : "" }, g.mine, " – ", g.theirs))); }
    }
    // fetch friends' latest cards once, then redraw the numbers (not again: that redraw doesn't fetch)
    if (fs.length && !quiet) Social.refreshAll().then(() => {
      const m = document.querySelector(".main");
      if (tab === "friends" && UI.depth() === 0 && !document.querySelector(".modal") && document.activeElement !== input && !input.value && m && m.contains(codeBox)) { m.textContent = ""; friendsTab(m, true); }
    });
  }
  function leaderboard(fs) {
    const wk = VG.weekKey(VG.now());
    const me = Social.me();
    const rows = [{ name: "You", p: me, xp: VG.weekXp(), me: true }].concat(fs.filter((f) => f.status === "ok").map((f) => ({ name: f.name, p: f, xp: (f.card && f.card.week && f.card.week[wk]) || 0 })));
    rows.sort((a, b) => b.xp - a.xp);
    const max = Math.max(1, ...rows.map((r) => r.xp));
    return h("div", { class: "card board" }, h("b", null, "This week"), h("span", { class: "dim small" }, " · resets Monday"),
      rows.map((r, i) => h("div", { class: "brow" + (r.me ? " me" : "") }, h("span", { class: "rk" }, ["🥇", "🥈", "🥉"][i] || i + 1), UI.avatar(r.p, 28), h("span", { class: "bn" }, r.name), h("span", { class: "bbar" }, h("i", { style: { width: (100 * r.xp) / max + "%" } })), h("b", null, r.xp))));
  }
  function friendCard(f) {
    const c = f.card;
    const rec = VG.S.social.record[f.code] || { w: 0, l: 0, d: 0 };
    const pending = Social.pendingFor(f.code).filter((g) => g.mine != null);
    const node = h("div", { class: "card friend" },
      h("div", { class: "row" }, UI.avatar(f, 44), h("div", { class: "grow" }, h("b", null, f.name || f.code), h("div", { class: "dim small" },
        f.status === "pending" ? "Request sent: waiting for them" : c ? `${c.cefr} · ${c.retained} words · 🔥 ${c.streak} · stop ${c.units}` : "Not seen in the last 12 hours")),
        h("div", { class: "rec" }, h("b", null, rec.w, "–", rec.l), h("span", { class: "dim small" }, "you–them"))));
    if (f.status === "ok") {
      if (c) {
        const wk = VG.weekKey(VG.now());
        const mine = VG.weekXp(), theirs = (c.week && c.week[wk]) || 0;
        node.append(h("div", { class: "h2h" }, h("span", null, "You ", h("b", null, mine)), h("span", { class: "h2hbar" }, h("i", { class: "a", style: { flex: Math.max(1, mine) } }), h("i", { class: "b", style: { flex: Math.max(1, theirs) } })), h("span", null, h("b", null, theirs), " ", f.name)));
      }
      if (pending.length) node.append(h("div", { class: "dim small" }, `Waiting for ${f.name} to play your challenge (${pending[0].mine} pts)`));
      node.append(h("div", { class: "row" },
        h("button", { class: "btn ghost small", onclick: () => friendMenu(f) }, "⋯"),
        h("span", { class: "grow" }),
        h("button", { class: "btn small ghost", onclick: () => newChallenge(f) }, "📨 Challenge"),
        h("button", { class: "btn small", onclick: () => liveMenu(f) }, "⚡ Play live")));
    }
    return node;
  }
  function friendMenu(f) {
    UI.modal((box, close) => {
      box.append(h("h3", null, f.name), h("p", { class: "dim" }, "Code ", f.code),
        h("button", { class: "btn ghost wide", onclick: () => { close(); Social.refreshCard(f.code).then(() => UI.refresh()); } }, "Refresh"),
        h("button", { class: "btn danger wide", onclick: () => { close(); UI.confirm(`Remove ${f.name} from your friends?`, () => { Social.remove(f.code); UI.refresh(); }); } }, "Remove friend"));
    });
  }
  function liveMenu(f) {
    UI.modal((box, close) => {
      box.append(h("h3", null, "Play live with ", f.name), h("p", { class: "dim small" }, "Both of you need the app open. Questions come from stops you've both done."),
        Object.entries(Duel.MODES).map(([k, m]) => h("button", { class: "gtile wide", onclick: () => { close(); Duel.invite(f, k); } }, h("span", { class: "gicon" }, m.icon), h("b", null, m.name), h("span", null, m.en))));
    });
  }
  function newChallenge(f) {
    const maxUnit = Math.max(1, Math.min(VG.unitsDone(), (f.card && f.card.units) || 0));
    const qs = Games.buildQuiz({ maxUnit, n: 10 });
    UI.modal((box, close) => {
      box.append(h("h3", null, "Challenge ", f.name), h("p", null, "10 quick questions from the stops you've both done. You play now; ", f.name, " gets the same questions and tries to beat your score."),
        h("div", { class: "row" }, h("button", { class: "btn ghost", onclick: close }, "Cancel"), h("button", { class: "btn", onclick: () => {
          close();
          Games.playQuiz("Sfida vs " + f.name, qs, async (res) => {
            await Social.sendChallenge(f.code, "quiz", qs, res.score, res.per);
            UI.replace((root) => root.append(h("div", { class: "summary" }, h("h2", null, res.score, " points"), h("p", null, "Challenge sent to ", f.name, ". You'll see the result here when they've played."),
              h("button", { class: "btn wide", onclick: () => { tab = "friends"; UI.home(); } }, "Back to friends"))));
          });
        } }, "Play")));
    });
  }
  function playChallenge(g, f) {
    Games.playQuiz("Sfida da " + f.name, g.qs, async (res) => {
      await Social.answerChallenge(g, res.score, res.per);
      UI.replace((root) => {
        const win = g.mine > g.theirs, tie = g.mine === g.theirs;
        root.append(h("div", { class: "summary" }, h("h2", null, win ? "Hai vinto! 🏆" : tie ? "Pareggio!" : `${f.name} wins`),
          h("div", { class: "duel-final" }, h("div", null, UI.avatar(Social.me(), 56), h("b", null, g.mine), h("span", null, "You")), h("div", { class: "vs" }, "vs"), h("div", null, UI.avatar(f, 56), h("b", null, g.theirs), h("span", null, f.name))),
          h("button", { class: "btn wide", onclick: () => newChallenge(f) }, "Challenge them back"), h("button", { class: "btn ghost wide", onclick: () => { tab = "friends"; UI.home(); } }, "Friends")));
        if (win) { UI.confetti(); UI.sfx.win(); }
      });
    }, { theirs: g.theirPer, name: f.name });
  }

  // ------------------------------------------------------------------ me
  function meTab(main) {
    const p = Social.me(), rank = VG.rank(), ret = VG.retained();
    main.append(h("div", { class: "card me-card" }, UI.avatar(p, 64), h("div", null, h("h2", null, p.name), h("div", null, rank.name, " ", h("span", { class: "dim" }, "(" + rank.en + ")")), h("div", { class: "dim small" }, "About ", VG.cefr(), " by words you retain"))),
      h("div", { class: "stats" }, Learn.stat(ret.n, "words retained"), Learn.stat(VG.knownCount(), "words met"), Learn.stat(VG.S.streak.best, "best streak"), Learn.stat(VG.unitsDone(), "stops done")),
      rank.next ? h("p", { class: "dim small" }, `${rank.next - ret.n} more retained words to reach ${rank.nextName}. Your rank can drop if words fade, so keep up the reviews.`) : null);
    const fc = VG.forecast(14), max = Math.max(1, ...fc);
    main.append(h("div", { class: "card" }, h("b", null, "Reviews coming up"), h("div", { class: "forecast" }, fc.map((n, i) => h("div", { class: "fcol" }, h("i", { style: { height: (60 * n) / max + "px" } }), h("span", null, i ? (i % 7 === 0 ? "+" + i : "") : "now"))))));
    const set = VG.S.set;
    const toggle = (label, key) => h("label", { class: "setrow" }, h("span", null, label), h("input", { type: "checkbox", checked: set[key] !== false, onchange: (e) => { set[key] = e.target.checked; VG.save(true); } }));
    main.append(h("div", { class: "card settings" }, h("b", null, "Settings"),
      toggle("Sound and recordings", "sound"),
      toggle("Use the microphone", "voice"),
      h("label", { class: "setrow" }, h("span", null, "Accents must be exact"), h("input", { type: "checkbox", checked: set.accents === "strict", onchange: (e) => { set.accents = e.target.checked ? "strict" : "lenient"; VG.save(true); } })),
      h("label", { class: "setrow" }, h("span", null, "New words a day before a warning"), h("select", { onchange: (e) => { set.newCap = +e.target.value; VG.save(true); } }, [8, 12, 16, 20, 30].map((n) => h("option", { value: n, selected: set.newCap === n }, n)))),
      h("label", { class: "setrow" }, h("span", null, "Edit traveller"), h("button", { class: "btn ghost small", onclick: editProfile }, "Edit"))));
    main.append(h("div", { class: "card small" }, h("b", null, "Install on iPhone or iPad"), h("p", { class: "dim" }, "In Safari, tap Share, then ", h("b", null, "Add to Home Screen"), ". Viaggio then opens full screen and works offline for lessons and reviews.")));
    main.append(h("div", { class: "card small credits" }, h("b", null, "Voices and sources"), h("p", { class: "dim" }, "Every recording is a real person. Sentences and their recordings come from Tatoeba (text CC BY 2.0 FR; audio CC BY 4.0, by the speaker named on each sentence's page). Word recordings come from Lingua Libre (Wikimedia Commons, CC BY-SA 4.0). Dictionary data comes from Wiktionary via kaikki.org (CC BY-SA), and word frequency from OpenSubtitles via FrequencyWords (CC BY-SA 4.0)."),
      h("button", { class: "btn ghost small", onclick: showCredits }, "Who recorded the voices")));
    main.append(h("div", { class: "row" }, h("button", { class: "btn ghost small danger-text", onclick: () => UI.confirm("Erase all progress on this device? Friends and your code stay.", () => { VG.resetAll(); UI.home(); }) }, "Reset progress")));
  }
  function editProfile() {
    const p = Social.me();
    let emoji = p.emoji, color = p.color;
    UI.modal((box, close) => {
      const name = h("input", { class: "answer", value: p.name, maxlength: 20 });
      const prev = h("div", { class: "row center" });
      const draw = () => { prev.textContent = ""; prev.append(UI.avatar({ emoji, color }, 64)); };
      draw();
      box.append(prev, name, h("div", { class: "emoji-grid" }, Social.EMOJI.map((e) => h("button", { class: "emoji", onclick: () => { emoji = e; draw(); } }, e))),
        h("div", { class: "emoji-grid" }, Social.COLORS.map((c) => h("button", { class: "swatch", style: { background: c }, onclick: () => { color = c; draw(); } }))),
        h("button", { class: "btn wide", onclick: () => { p.name = name.value.trim().slice(0, 20) || p.name; p.emoji = emoji; p.color = color; VG.save(true); Social.publishCard(true); close(); UI.refresh(); } }, "Save"));
    });
  }
  async function showCredits() {
    let c = null;
    try { c = await (await fetch("data/credits.json")).json(); } catch (e) { }
    UI.modal((box) => {
      box.append(h("h3", null, "Voices"));
      if (!c) { box.append(h("p", null, "Credits list not available offline.")); return; }
      box.append(h("p", { class: "dim small" }, "Word recordings (Lingua Libre, CC BY-SA 4.0):"), h("ul", null, c.words.map(([who, n]) => h("li", null, who, " · ", n, " words"))),
        h("p", { class: "dim small" }, "Sentence recordings (Tatoeba):"), h("ul", null, c.sents.map(([who, lic, n]) => h("li", null, who, " · ", lic, " · ", n, " sentences"))));
    });
  }

  // ------------------------------------------------------------------ boot
  VG.onQuest = (q) => { UI.toast(`Goal done: ${q.text} (+${q.coins} 🪙)`, "gold"); UI.sfx.coin(); };
  VG.onLevelUp = (lv) => { UI.toast(`Level ${lv}! +20 🪙`, "gold"); };
  VG.onCleared = () => { UI.toast("Reviews cleared! New stops are open.", "gold"); };
  Social.onInvite = (x) => Duel.onInvite(x);
  Social.onChange = () => { if (UI.depth() === 0 && !document.querySelector(".modal")) UI.refresh(); };
  async function boot() {
    try { await VG.load(); }
    catch (e) { document.getElementById("app").textContent = "Couldn't load Viaggio's data. Check your connection and reload."; console.error(e); return; }
    UI.home();
    Social.start();
    const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !/[?&]sw=1/.test(location.search);
    if ("serviceWorker" in navigator && location.protocol !== "file:" && !local) navigator.serviceWorker.register("sw.js").catch((e) => console.warn("sw", e));
  }
  window.VGApp = { setTab: (t) => { tab = t; UI.home(); } };
  boot();
})();
