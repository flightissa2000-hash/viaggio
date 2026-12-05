/* Live 1v1 with a friend, both phones open at once, over an encrypted relay room.
 *   lampo      speed quiz: same question on both phones; right answers score, the faster right answer gets a bonus
 *   ascolto    listening duel: real recordings of whole sentences, pick what was said
 *   costruiamo co-op: each of you holds half the word tiles; build the sentence together, in order
 * The inviter ("host") builds the questions from stops you have both done and sends them, so both play the same game.
 */
(function () {
  "use strict";
  const { h } = UI;
  const D = (window.Duel = {});
  const LIMIT = 10000;
  D.MODES = {
    lampo: { name: "Lampo", icon: "⚡", en: "Speed quiz. Same questions, who's faster?" },
    ascolto: { name: "Ascolto", icon: "🎧", en: "Listening duel with real recordings." },
    costruiamo: { name: "Costruiamo", icon: "🧩", en: "Co-op: you each hold half the words. Build sentences together." },
  };
  const sharedUnits = (f) => Math.max(1, Math.min(VG.unitsDone(), (f.card && f.card.units) || 0));

  // ------------------------------------------------------------------ invite / join
  D.invite = async function (f, mode) {
    const secret = Social.uid() + Social.uid();
    const maxUnit = sharedUnits(f);
    let room, started = false, closed = false, startMsg = null;
    const lobby = UI.modal((box, close) => {
      box.append(h("h3", null, D.MODES[mode].icon, " ", D.MODES[mode].name, " with ", f.name),
        h("p", { class: "waiting" }, "Waiting for ", f.name, " to join…"),
        h("p", { class: "dim small" }, "They'll see the invite when their app is open (it can take up to 20 seconds). The invite lasts 5 minutes."),
        h("button", { class: "btn ghost wide", onclick: () => { closed = true; close(); room && room.send({ t: "bye" }); room && room.stop(); } }, "Cancel"));
    }, { sticky: true });
    room = await Social.room(secret, (x) => {
      if (closed) return;
      if (x.t === "join" && started && startMsg) { room.send(startMsg); return; } // our start got lost: send it again
      if (x.t === "join" && !started) {
        started = true;
        lobby();
        const seed = Social.uid();
        const start = { t: "start", mode, seed, maxUnit };
        if (mode === "lampo") start.qs = Games.buildQuiz({ seed, maxUnit, n: 10, kinds: ["m", "p", "l", "c", "m"] });
        if (mode === "ascolto") start.qs = Games.buildQuiz({ seed, maxUnit, n: 8, kinds: ["s", "l", "s", "s"] });
        if (mode === "costruiamo") start.sids = coopSentences(seed, maxUnit);
        startMsg = start;
        room.send(start);
        play(room, f, start, true);
      }
      if (x.t === "decline") { closed = true; lobby(); room.stop(); UI.toast(`${f.name} can't play right now`); }
    });
    const inv = { t: "inv", room: secret, mode };
    await Social.send(f.code, inv, { noAck: true });
    const again = setInterval(() => { if (started || closed) clearInterval(again); else Social.send(f.code, inv, { noAck: true }); }, 25000);
    setTimeout(() => { if (!started && !closed) { closed = true; lobby(); room.stop(); UI.toast(`${f.name} didn't join this time`); } }, 5 * 60000);
  };

  D.onInvite = function (x) {
    const f = VG.S.friends[Social.normal(x.from)];
    if (!f) return;
    UI.sfx.ping();
    UI.modal((box, close) => {
      const m = D.MODES[x.mode] || D.MODES.lampo;
      box.append(h("div", { class: "row center" }, UI.avatar(f, 56)), h("h3", { class: "center" }, f.name, " wants to play ", m.name, " live!"), h("p", { class: "center dim" }, m.en),
        h("div", { class: "row" },
          h("button", { class: "btn ghost", onclick: async () => { close(); const r = await Social.room(x.room, () => { }); await r.send({ t: "decline" }); r.stop(); } }, "Not now"),
          h("button", { class: "btn", onclick: () => { close(); join(x, f); } }, "Join")));
    }, { sticky: true });
  };
  async function join(x, f) {
    let room, got = false, sentJoin = false;
    const wait = UI.modal((box) => box.append(h("p", { class: "waiting" }, "Connecting to ", f.name, "…")), { sticky: true });
    room = await Social.room(x.room, (m) => {
      if (m.t === "start" && !got) { got = true; wait(); play(room, f, m, false); }
    }, (state) => { if (state === "open" && !got && !sentJoin) { sentJoin = true; room.send({ t: "join" }); } });
    // in case the stream was already open before our handler ran
    const ask = setInterval(() => { if (got || !room) clearInterval(ask); else room.send({ t: "join" }); }, 4000);
    setTimeout(() => { clearInterval(ask); if (!got) { wait(); room.stop(); UI.toast("Couldn't connect. Ask them to invite you again."); } }, 20000);
  }

  function coopSentences(seed, maxUnit) {
    const rng = VG.rng(seed);
    let ss = VG.sentsUpTo(maxUnit).filter((s) => { const n = s.t.filter((t) => t[0] !== -2).length; return n >= 4 && n <= 8; });
    if (ss.length < 5) ss = VG.sents.filter((s) => s.u < 4 && s.x === 0 && s.t.filter((t) => t[0] !== -2).length >= 3);
    const withAudio = ss.filter((s) => s.a);
    return rng.shuffle(withAudio.length >= 5 ? withAudio : ss).slice(0, 5).map((s) => s.id);
  }

  // ------------------------------------------------------------------ play
  function play(room, f, start, host) {
    let lastHeard = Date.now(), ended = false;
    const handlers = [];
    room.onMsg = (x) => { lastHeard = Date.now(); for (const fn of handlers) fn(x); };
    // a ping only when nothing else has been sent lately: the free relay counts every message
    const ping = setInterval(() => { if (Date.now() - (room.lastSent || 0) > 14000) room.send({ t: "ping" }); }, 15000);
    const watchdog = setInterval(() => { if (!ended && Date.now() - lastHeard > 50000) { ended = true; UI.toast(`Lost ${f.name}. The game ended.`); cleanup(); UI.home(); } }, 5000);
    const cleanup = () => { clearInterval(ping); clearInterval(watchdog); room.stop(); if (D._route === route) D._route = null; };
    const route = (x) => room.onMsg(x);
    D._route = route;
    const ctx = { room, f, start, host, on: (fn) => handlers.push(fn), end: () => { ended = true; cleanup(); }, isEnded: () => ended };
    if (start.mode === "costruiamo") coop(ctx); else quiz(ctx);
  }
  // Social.room's callback is fixed at creation, so route everything through D._route.
  const origRoom = Social.room;
  Social.room = async function (secret, onMsg, onState) {
    return origRoom(secret, (x) => { onMsg(x); if (D._route) D._route(x); }, onState);
  };

  // Speed quiz (lampo, ascolto)
  function quiz(ctx) {
    const { room, f, start } = ctx;
    const qs = start.qs;
    const mine = [], theirs = [];
    window.__duel = { mine, theirs, log: [] };
    let i = 0, my = 0, them = 0, qStart = 0, advancing = false, theirEnd = null, onEnd = null;
    ctx.on((x) => {
      if (x.t === "end") {
        const first = !theirEnd; theirEnd = x.mine;
        // ours may have been dropped: answer their list with ours once more (only once, so it can't ping-pong)
        if (first && finishing && !x.re) room.send({ t: "end", mine, re: 1 });
        if (onEnd) onEnd();
      }
      if (x.t === "ans") { window.__duel.log.push(["got", x.i, x.ok, x.ms, i]); theirs[x.i] = [x.ok, x.ms]; maybeAdvance(); }
      if (x.t === "bye" && !theirEnd && i < qs.length) { if (!ctx.isEnded()) { UI.toast(`${f.name} left the game`); finish(true); } }
    });
    let body, scoreEl, timer, qr;
    UI.go((root) => {
      scoreEl = h("div", { class: "duel-score" });
      body = h("div", { class: "ex-body" });
      root.append(h("div", { class: "ex-top" }, h("button", { class: "iconbtn", onclick: () => UI.confirm("Leave the game?", () => { room.send({ t: "bye" }); ctx.end(); UI.home(); }) }, "✕"), scoreEl), body);
      next();
    });
    UI.onCleanup(() => { if (!ctx.isEnded() && !finishing) { room.send({ t: "bye" }); ctx.end(); } });
    function drawScore() {
      scoreEl.textContent = "";
      const me = Social.me();
      scoreEl.append(h("span", { class: "pl" }, UI.avatar(me, 28), h("b", null, my)), h("span", { class: "qn" }, `${Math.min(i + 1, qs.length)}/${qs.length}`), h("span", { class: "pl" }, h("b", null, them), UI.avatar(f, 28)));
    }
    function next() {
      if (i >= qs.length) return finish(false);
      advancing = false;
      drawScore();
      body.textContent = "";
      qStart = performance.now();
      const status = h("div", { class: "vs-line" });
      qr = Games.renderQ(body, qs[i], (ok, ms) => {
        timer.stop();
        mine[i] = [ok ? 1 : 0, Math.round(ms)];
        room.send({ t: "ans", i, ok: ok ? 1 : 0, ms: Math.round(ms) });
        status.textContent = theirs[i] ? "" : `Waiting for ${f.name}…`;
        maybeAdvance();
      });
      body.append(status);
      timer = UI.timerBar(LIMIT, () => { qr.lock(); mine[i] = [0, LIMIT]; room.send({ t: "ans", i, ok: 0, ms: LIMIT }); UI.sfx.wrong(); status.textContent = `Waiting for ${f.name}…`; maybeAdvance(); });
      body.prepend(timer.node);
      // don't wait forever on a friend whose answer got lost
      const qi = i;
      setTimeout(() => { if (i === qi && mine[qi] && !theirs[qi]) { theirs[qi] = [0, LIMIT, "lost"]; maybeAdvance(); } }, LIMIT + 8000);
    }
    function maybeAdvance() {
      if (advancing || !mine[i] || !theirs[i]) return;
      advancing = true;
      const [ok1, ms1] = mine[i], [ok2, ms2] = theirs[i];
      let a = Games.SCORE(ok1, ms1, LIMIT), b = Games.SCORE(ok2, ms2, LIMIT);
      if (ok1 && ok2) { if (ms1 < ms2) a += 25; else if (ms2 < ms1) b += 25; }
      my += a; them += b;
      const line = body.querySelector(".vs-line");
      if (line) line.textContent = ok2 ? `${f.name}: right in ${(ms2 / 1000).toFixed(1)}s` + (ok1 && ms2 < ms1 ? " (faster!)" : "") : `${f.name} missed it`;
      drawScore();
      i++;
      setTimeout(next, 1600);
    }
    // Each phone is the authority on its own answers: at the end both swap full answer lists and score from them,
    // so a message the relay dropped mid-game can't leave the two phones with different results.
    function totals(a, b) {
      let x = 0, y = 0;
      for (let k = 0; k < qs.length; k++) {
        const [o1, m1] = a[k] || [0, LIMIT], [o2, m2] = b[k] || [0, LIMIT];
        x += Games.SCORE(o1, m1, LIMIT); y += Games.SCORE(o2, m2, LIMIT);
        if (o1 && o2) { if (m1 < m2) x += 25; else if (m2 < m1) y += 25; }
      }
      return [x, y];
    }
    let finishing = false;
    function finish(left) {
      if (finishing) return;
      finishing = true;
      body.textContent = "";
      body.append(h("p", { class: "waiting center" }, "Comparing answers with ", f.name));
      room.send({ t: "end", mine });
      const done = () => {
        onEnd = null;
        if (theirEnd) [my, them] = totals(mine, theirEnd);
        room.send({ t: "bye" });
        setTimeout(() => ctx.end(), 4000); // stay a moment so they get our list too
        show(left && !theirEnd);
      };
      if (theirEnd) done(); else { onEnd = done; setTimeout(() => { if (onEnd) done(); }, 9000); }
    }
    function show(left) {
      Social.recordLive(f.code, my, them);
      VG.xpGain(Math.round(my / 20));
      UI.replace((root) => {
        const win = my > them, tie = my === them;
        root.append(h("div", { class: "summary" },
          h("h2", null, left ? "Game over" : win ? "Hai vinto! 🏆" : tie ? "Pareggio!" : `${f.name} wins this one`),
          h("div", { class: "duel-final" }, h("div", null, UI.avatar(Social.me(), 56), h("b", null, my), h("span", null, "You")), h("div", { class: "vs" }, "vs"), h("div", null, UI.avatar(f, 56), h("b", null, them), h("span", null, f.name))),
          h("p", null, recordLine(f.code)),
          h("div", { class: "row" }, h("button", { class: "btn ghost", onclick: () => UI.home() }, "Map"), h("button", { class: "btn", onclick: () => { UI.home(); D.invite(f, start.mode); } }, "Rematch"))));
        if (win) { UI.confetti(); UI.sfx.win(); } else if (!tie) UI.sfx.lose();
      });
    }
  }
  function recordLine(code) {
    const r = VG.S.social.record[code] || { w: 0, l: 0, d: 0 };
    return `Your record: ${r.w} won · ${r.l} lost` + (r.d ? ` · ${r.d} tied` : "");
  }

  // Co-op sentence building. Each player sees only their own tiles; together you place them in order.
  function coop(ctx) {
    const { room, f, start, host } = ctx;
    const sids = start.sids;
    let j = 0, mistakes = 0, t0 = Date.now(), line = [], mineTiles = [], body, info;
    const words = (s) => s.t.filter((t) => t[0] !== -2).map((t) => t[1]);
    ctx.on((x) => {
      if (x.t === "tile" || x.t === "sync") {
        if (x.j > j && line.length) { completeNow(); return; } // they finished a sentence whose last tile never reached us
        if (x.j === j && !waitingNext) for (const [p, w, k] of x.have || [[x.pos, x.w, x.k]]) if (!line[p] || line[p].mine) place(p, w, false, k);
      }
      if (x.t === "miss") { mistakes++; drawInfo(); }
      if (x.t === "bye" && !ctx.isEnded() && !finished) { ctx.end(); UI.toast(`${f.name} left the game`); UI.home(); }
    });
    UI.go((root) => {
      info = h("div", { class: "duel-score" });
      body = h("div", { class: "ex-body" });
      root.append(h("div", { class: "ex-top" }, h("button", { class: "iconbtn", onclick: () => UI.confirm("Leave the game?", () => { room.send({ t: "bye" }); ctx.end(); UI.home(); }) }, "✕"), info), body);
      deal();
    });
    let finished = false;
    UI.onCleanup(() => { if (!ctx.isEnded() && !finished) { room.send({ t: "bye" }); ctx.end(); } });
    const tick = setInterval(drawInfo, 1000);
    UI.onCleanup(() => clearInterval(tick));
    function drawInfo() {
      if (!info) return;
      info.textContent = "";
      info.append(h("span", { class: "pl" }, UI.avatar(Social.me(), 26), " + ", UI.avatar(f, 26)), h("span", { class: "qn" }, `${Math.min(j + 1, sids.length)}/${sids.length}`), h("span", null, "⏱ ", Math.round((Date.now() - t0) / 1000), "s · ✗ ", mistakes));
    }
    function deal() {
      if (j >= sids.length) return finish();
      drawInfo();
      const s = VG.sents[sids[j]];
      const ws = words(s);
      line = new Array(ws.length).fill(null);
      // the same seeded shuffle on both phones; the host takes even tiles, the guest odd
      const order = VG.rng(start.seed + ":" + j).shuffle(ws.map((w, k) => k));
      mineTiles = order.filter((k, n) => (n % 2 === 0) === host).map((k) => ({ k, w: ws[k], used: false }));
      body.textContent = "";
      body.append(h("div", { class: "prompt" }, h("div", { class: "ask" }, "Build it together"), h("div", { class: "en-big" }, s.en)),
        h("div", { class: "tile-line coop", id: "coopline" }), h("div", { class: "ask small" }, "Your tiles (", f.name, " has the others):"), h("div", { class: "tile-pool", id: "coopool" }));
      draw();
    }
    function draw() {
      const s = VG.sents[sids[j]], ws = words(s);
      const ln = body.querySelector("#coopline"), pool = body.querySelector("#coopool");
      ln.textContent = ""; pool.textContent = "";
      window.__vgWant = nextPos() >= 0 ? ws[nextPos()] : null;
      ws.forEach((w, p) => ln.append(h("span", { class: "tile slot" + (line[p] ? (line[p].mine ? " mine" : " theirs") : "") }, line[p] ? line[p].w : "  ")));
      for (const t of mineTiles) if (!t.used) pool.append(h("button", { class: "tile", lang: "it", onclick: () => tap(t) }, t.w));
    }
    function nextPos() { return line.findIndex((x) => !x); }
    // every tile message carries all of our placed tiles, and a stalled board re-sends that list,
    // so one lost message can't leave the two boards different
    function haveList() { return line.map((x, p) => (x && x.mine ? [p, x.w, x.k] : null)).filter(Boolean); }
    let lastMove = Date.now(), lastSync = 0, waitingNext = false;
    const sync = setInterval(() => {
      if (ctx.isEnded() || waitingNext || !line.length) return;
      if (Date.now() - lastMove > 6000 && Date.now() - lastSync > 6000) { lastSync = Date.now(); room.send({ t: "sync", j, have: haveList() }); }
    }, 2000);
    UI.onCleanup(() => clearInterval(sync));
    function completeNow() {
      const ws = words(VG.sents[sids[j]]);
      ws.forEach((w, p) => { if (!line[p]) line[p] = { w, mine: false, k: -1 }; });
      draw();
      sentenceDone();
    }
    function tap(t) {
      const s = VG.sents[sids[j]], ws = words(s), p = nextPos();
      if (p < 0) return;
      if (UI.deacc(ws[p].toLowerCase()) === UI.deacc(t.w.toLowerCase())) {
        t.used = true;
        place(p, t.w, true, t.k);
        room.send({ t: "tile", j, pos: p, w: t.w, k: t.k, have: haveList() });
        UI.sfx.right(p);
      } else {
        mistakes++;
        room.send({ t: "miss", j });
        UI.sfx.wrong();
        drawInfo();
      }
    }
    function place(p, w, mine, k) {
      if (line[p]) {
        // both claimed the same slot at once: the host's tile stays, the other goes back to its owner
        if (line[p].mine === mine) return;
        const hostWins = host ? line[p].mine : !line[p].mine;
        if (hostWins) { if (mine) { const t = mineTiles.find((x) => x.k === k); if (t) t.used = false; } draw(); return; }
        if (line[p].mine) { const t = mineTiles.find((x) => x.k === line[p].k); if (t) t.used = false; }
      }
      line[p] = { w, mine, k };
      lastMove = Date.now();
      draw();
      if (nextPos() < 0) sentenceDone();
    }
    function sentenceDone() {
      if (waitingNext) return;
      waitingNext = true;
      {
        const s = VG.sents[sids[j]];
        UI.saySent(s);
        VG.quest("sent", 1);
        body.append(h("div", { class: "feedback ok" }, h("div", { class: "fb-text" }, h("b", null, "Insieme!"), h("div", { lang: "it" }, s.it))));
        j++;
        setTimeout(() => { waitingNext = false; lastMove = Date.now(); deal(); }, 2200);
      }
    }
    function finish() {
      finished = true;
      room.send({ t: "sync", j, have: [] }); // lets a partner still stuck on the last sentence finish too
      setTimeout(() => ctx.end(), 3000);
      clearInterval(tick); clearInterval(sync);
      const secs = Math.round((Date.now() - t0) / 1000);
      const key = "coop-" + f.code;
      const prev = VG.S.best[key];
      const score = secs + mistakes * 5;
      if (!prev || score < prev) VG.S.best[key] = score;
      VG.quest("friend", 1);
      VG.xpGain(40);
      VG.save(true);
      UI.replace((root) => {
        root.append(h("div", { class: "summary" }, h("h2", null, "Squadra fantastica! 🤝"),
          h("div", { class: "stats" }, Learn.stat(secs + "s", "time"), Learn.stat(mistakes, "mistakes"), Learn.stat(Math.min(prev || score, score) + "", "team best")),
          h("p", { class: "dim" }, "Team score is seconds plus 5 per mistake. Lower is better."),
          h("div", { class: "row" }, h("button", { class: "btn ghost", onclick: () => UI.home() }, "Map"), h("button", { class: "btn", onclick: () => { UI.home(); D.invite(f, "costruiamo"); } }, "Play again"))));
        UI.confetti(); UI.sfx.win();
      });
    }
  }
})();
