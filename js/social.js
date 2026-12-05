/* Friends without accounts, over the ntfy.sh relay.
 *
 * Your friend code (e.g. K7QM-2XWA) is your address. From it come two relay topics (hashed, so the code itself never
 * appears on the relay) and an AES key, so the relay only ever holds encrypted bytes:
 *   card   your public card (name, XP this week, streak, words retained, stops done), re-posted while you use the app
 *   inbox  messages to you: friend requests, challenges, results, live-duel invites, acknowledgements
 * Anyone who has your code can read your card and write to your inbox, which is what sharing a friend code means.
 * ntfy keeps messages for about 12 hours, so every message is re-sent until the friend's app acknowledges it.
 * This is the stand-in for a real server: Relay is the only part that talks to the network.
 */
(function () {
  "use strict";
  const RELAY = (window.VIAGGIO_RELAY || "https://ntfy.sh").replace(/\/$/, "") + "/";
  const enc = new TextEncoder(), dec = new TextDecoder();
  const Social = (window.Social = {});

  // ------------------------------------------------------------------ crypto
  const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const hex = (buf) => Array.from(new Uint8Array(buf)).map((x) => x.toString(16).padStart(2, "0")).join("");
  const normal = (code) => String(code).toUpperCase().replace(/[^A-Z2-9]/g, "");
  Social.normal = normal;
  const fmt = (code) => normal(code).replace(/^(.{4})(.{4})$/, "$1-$2");
  Social.fmt = fmt;
  async function topic(kind, secret) { return "vg-" + kind[0] + "-" + hex(await crypto.subtle.digest("SHA-256", enc.encode("viaggio-" + kind + ":" + secret))).slice(0, 32); }
  const keys = new Map();
  async function keyOf(secret) {
    if (keys.has(secret)) return keys.get(secret);
    const p = (async () => {
      const base = await crypto.subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveKey"]);
      return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("viaggio-key-v1"), iterations: 20000 }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    })();
    keys.set(secret, p);
    return p;
  }
  async function seal(obj, secret) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyOf(secret), enc.encode(JSON.stringify(obj))));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
    return "v1:" + b64(out);
  }
  async function open(text, secret) {
    if (!text || !text.startsWith("v1:")) throw new Error("not ours");
    const b = unb64(text.slice(3));
    return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(0, 12) }, await keyOf(secret), b.subarray(12))));
  }
  Social._seal = seal; Social._open = open; Social._topic = topic;

  // ------------------------------------------------------------------ relay: the only network code
  const Relay = (Social.Relay = {
    async post(top, body) {
      const r = await fetch(RELAY + top, { method: "POST", body });
      if (!r.ok) throw new Error("relay " + r.status);
      return r.json();
    },
    async poll(top, since) {
      const r = await fetch(RELAY + top + "/json?poll=1&since=" + (since || "12h"));
      if (!r.ok) throw new Error("relay " + r.status);
      const out = [];
      for (const line of (await r.text()).split("\n")) {
        if (!line.trim()) continue;
        try { const m = JSON.parse(line); if (m.event === "message") out.push(m); } catch (e) { }
      }
      return out;
    },
    // live: server-sent events; returns a stop function
    listen(top, onMsg, onState, sinceFn) {
      let es = null, stopped = false, retry = 0;
      const start = () => {
        if (stopped) return;
        const since = (sinceFn && sinceFn()) || Math.floor(Date.now() / 1000 - 30);
        es = new EventSource(RELAY + top + "/sse?since=" + since);
        es.onopen = () => { retry = 0; onState && onState("open"); };
        es.onmessage = (e) => { try { const m = JSON.parse(e.data); if (m.event === "message") onMsg(m); } catch (err) { } };
        es.onerror = () => { onState && onState("error"); if (es.readyState === 2 && !stopped) { setTimeout(start, Math.min(30000, 2000 * ++retry)); } };
      };
      start();
      return () => { stopped = true; if (es) es.close(); };
    },
  });

  // ------------------------------------------------------------------ profile
  const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
  Social.newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8))).map((x) => ABC[x % 32]).join("").replace(/^(.{4})/, "$1-");
  Social.uid = () => hex(crypto.getRandomValues(new Uint8Array(8)));
  Social.EMOJI = ["🍕", "🍝", "🍦", "☕", "🍋", "🛵", "⛵", "🏛️", "🎭", "⚽", "🌋", "🐟", "🦉", "🐺", "🌻", "🎨"];
  Social.COLORS = ["#ce2b37", "#009246", "#1f618d", "#f4c542", "#8e44ad", "#e67e22", "#16a085", "#34495e"];
  Social.me = () => VG.S && VG.S.profile;
  Social.makeProfile = function (name, emoji, color) {
    VG.S.profile = { code: Social.newCode(), name: String(name).trim().slice(0, 20) || "Viaggiatore", emoji, color, created: VG.now() };
    VG.save(true);
    Social.publishCard(true);
  };
  Social.validCode = (code) => normal(code).length === 8 && [...normal(code)].every((c) => ABC.includes(c));

  function cardData() {
    const p = Social.me(), wk = VG.weekKey(VG.now()), last = VG.weekKey(VG.now() - 7 * VG.DAY);
    return { code: p.code, name: p.name, emoji: p.emoji, color: p.color, xp: VG.S.xp, week: { [wk]: VG.weekXp(), [last]: VG.S.week[last] || 0 },
      streak: VG.S.streak.last && VG.S.streak.last >= VG.dayKey(VG.now() - VG.DAY) ? VG.S.streak.n : 0, retained: VG.retained().n, units: VG.unitsDone(), cefr: VG.cefr(), at: VG.now() };
  }
  let lastCard = 0, lastCardFp = "";
  Social.publishCard = async function (force) {
    const p = Social.me();
    if (!p) return;
    const c = cardData();
    const fp = JSON.stringify([c.name, c.emoji, c.color, c.xp, c.streak, c.retained, c.units]);
    if (!force && fp === lastCardFp && VG.now() - lastCard < 4 * 3600000) return;
    if (!force && VG.now() - lastCard < 60000) return;
    try {
      await Relay.post(await topic("card", normal(p.code)), await seal(c, normal(p.code)));
      lastCard = VG.now(); lastCardFp = fp;
    } catch (e) { console.warn("card", e); }
  };
  Social.fetchCard = async function (code) {
    const n = normal(code);
    const msgs = await Relay.poll(await topic("card", n), "12h");
    let best = null;
    for (const m of msgs) {
      try { const c = await open(m.message, n); if (c.code && normal(c.code) === n && (!best || c.at > best.at)) best = c; } catch (e) { }
    }
    return best;
  };

  // ------------------------------------------------------------------ messages
  async function send(toCode, msg, opts) {
    const p = Social.me();
    msg = { ...msg, uid: msg.uid || Social.uid(), from: p.code, name: p.name, emoji: p.emoji, color: p.color, at: VG.now() };
    if (!opts || !opts.noAck) VG.S.social.sent[msg.uid] = { to: normal(toCode), msg, at: VG.now(), last: VG.now() };
    VG.save();
    try { await Relay.post(await topic("inbox", normal(toCode)), await seal(msg, normal(toCode))); }
    catch (e) { console.warn("send failed, will retry", e); if (VG.S.social.sent[msg.uid]) VG.S.social.sent[msg.uid].last = 0; }
    return msg;
  }
  Social.send = send;
  // Re-send anything not yet acknowledged once it may have aged off the relay; give up after four days.
  async function resend() {
    const t = VG.now();
    for (const uid in VG.S.social.sent) {
      const s = VG.S.social.sent[uid];
      if (t - s.at > 4 * VG.DAY) { delete VG.S.social.sent[uid]; continue; }
      if (t - s.last > 6 * 3600000) {
        s.last = t;
        try { await Relay.post(await topic("inbox", s.to), await seal(s.msg, s.to)); } catch (e) { s.last = 0; }
      }
    }
  }
  // Messages arrive over one live subscription while the app is open, plus a catch-up poll when it opens.
  // ntfy.sh allows about one request every 5 seconds per IP (two phones on one Wi-Fi share that), so nothing polls on a timer.
  let ackQueue = {}, ackTimer = 0;
  async function ingest(raw) {
    const p = Social.me();
    if (!p) return [];
    const me = normal(p.code), seen = VG.S.social.seen, fresh = [];
    for (const m of raw) {
      if (m.id && !raw.catchup) VG.S.social.lastId = m.id;
      let x;
      try { x = await open(m.message, me); } catch (e) { continue; }
      if (!x.uid || seen[x.uid]) continue;
      seen[x.uid] = VG.now();
      if (x.t !== "ack") (ackQueue[x.from] = ackQueue[x.from] || []).push(x.uid);
      fresh.push(x);
    }
    for (const x of fresh) handle(x);
    // acknowledgements are batched, so a burst of messages costs one reply
    clearTimeout(ackTimer);
    ackTimer = setTimeout(() => { const q = ackQueue; ackQueue = {}; for (const code in q) send(code, { t: "ack", uids: q[code] }, { noAck: true }); }, 3000);
    VG.save();
    if (fresh.some((x) => x.t !== "ack")) Social.onChange && Social.onChange(fresh);
    return fresh;
  }
  let polling = null, lastPoll = 0;
  Social.poll = function (force) {
    const p = Social.me();
    if (!p || polling) return polling || Promise.resolve([]);
    if (!force && VG.now() - lastPoll < 60000) return Promise.resolve([]);
    polling = (async () => {
      lastPoll = VG.now();
      const msgs = await Relay.poll(await topic("inbox", normal(p.code)), "12h");
      const fresh = await ingest(msgs);
      const seen = VG.S.social.seen;
      for (const k in seen) if (VG.now() - seen[k] > 6 * VG.DAY) delete seen[k];
      return fresh;
    })().catch((e) => { console.warn("poll", e); return []; }).finally(() => { polling = null; });
    return polling;
  };

  function friendFrom(x) {
    const code = normal(x.from);
    const f = VG.S.friends[code] || (VG.S.friends[code] = { code, since: VG.now(), status: "ok" });
    f.name = x.name; f.emoji = x.emoji; f.color = x.color;
    return f;
  }
  function handle(x) {
    const S = VG.S, code = normal(x.from);
    if (x.t === "ack") { for (const u of x.uids || []) delete S.social.sent[u]; return; }
    if (x.t === "req") {
      if (S.friends[code] && S.friends[code].status !== "blocked") { friendFrom(x).status = "ok"; send(code, { t: "acc" }); return; }
      S.social.inbox.push({ kind: "req", code, name: x.name, emoji: x.emoji, color: x.color, at: x.at, uid: x.uid });
      return;
    }
    if (S.friends[code] && S.friends[code].status === "blocked") return;
    if (x.t === "acc") { const f = friendFrom(x); f.status = "ok"; UI.toast(`${x.name} accepted your friend request`); return; }
    if (x.t === "unfriend") { delete S.friends[code]; return; }
    if (!S.friends[code]) return; // only friends can challenge you
    friendFrom(x);
    if (x.t === "ch") {
      if (S.social.games.some((g) => g.gid === x.gid)) return;
      S.social.games.push({ gid: x.gid, with: code, mode: x.mode, qs: x.qs, theirs: x.score, theirPer: x.per, mine: null, at: x.at, by: "them" });
      UI.toast(`${x.name} sent you a challenge!`);
      return;
    }
    if (x.t === "chres") {
      const g = S.social.games.find((g) => g.gid === x.gid);
      if (g && g.theirs == null) { g.theirs = x.score; g.theirPer = x.per; settle(g); UI.toast(`${x.name} played your challenge`); }
      return;
    }
    if (x.t === "inv") {
      if (VG.now() - x.at > 5 * 60000) return;
      // invites are re-sent until answered, so show each room only once
      const seen = (Social._invSeen = Social._invSeen || new Set());
      if (seen.has(x.room)) return;
      seen.add(x.room);
      Social.onInvite && Social.onInvite(x);
      return;
    }
  }

  // ------------------------------------------------------------------ friends
  Social.addFriend = async function (code) {
    const n = normal(code), me = Social.me();
    if (!Social.validCode(n)) throw new Error("That doesn't look like a friend code");
    if (n === normal(me.code)) throw new Error("That's your own code");
    // a request from them already waiting? then this is an accept
    const waiting = VG.S.social.inbox.find((r) => r.kind === "req" && r.code === n);
    if (waiting) return Social.accept(waiting);
    VG.S.friends[n] = Object.assign(VG.S.friends[n] || {}, { code: n, since: VG.now(), status: "pending" });
    VG.save(true);
    await send(n, { t: "req" });
    Social.refreshCard(n);
  };
  Social.accept = async function (req) {
    VG.S.social.inbox = VG.S.social.inbox.filter((r) => r !== req);
    VG.S.friends[req.code] = { code: req.code, name: req.name, emoji: req.emoji, color: req.color, since: VG.now(), status: "ok" };
    VG.save(true);
    await send(req.code, { t: "acc" });
    Social.refreshCard(req.code);
  };
  Social.decline = function (req) { VG.S.social.inbox = VG.S.social.inbox.filter((r) => r !== req); VG.save(true); };
  Social.remove = function (code) { delete VG.S.friends[code]; VG.S.social.games = VG.S.social.games.filter((g) => g.with !== code); VG.save(true); send(code, { t: "unfriend" }, { noAck: true }); };
  Social.refreshCard = async function (code) {
    try {
      const c = await Social.fetchCard(code);
      const f = VG.S.friends[code];
      if (c && f) { f.card = c; f.name = c.name; f.emoji = c.emoji; f.color = c.color; VG.save(); }
      return c;
    } catch (e) { return null; }
  };
  Social.refreshAll = async function () {
    await Promise.all(Object.keys(VG.S.friends).map((c) => Social.refreshCard(c)));
  };
  Social.friends = () => Object.values(VG.S.friends).filter((f) => f.status !== "blocked");

  // ------------------------------------------------------------------ async challenges
  // The challenger builds the questions (from stops both have done) and plays first; the friend plays the same ones.
  Social.sendChallenge = async function (code, mode, qs, score, per) {
    const gid = Social.uid();
    VG.S.social.games.push({ gid, with: code, mode, qs, mine: score, myPer: per, theirs: null, at: VG.now(), by: "me" });
    VG.quest("friend", 1);
    await send(code, { t: "ch", gid, mode, qs, score, per });
  };
  Social.answerChallenge = async function (g, score, per) {
    g.mine = score; g.myPer = per;
    settle(g);
    VG.quest("friend", 1);
    await send(g.with, { t: "chres", gid: g.gid, score, per });
  };
  function settle(g) {
    if (g.mine == null || g.theirs == null || g.done) return;
    g.done = VG.now();
    const r = (VG.S.social.record[g.with] = VG.S.social.record[g.with] || { w: 0, l: 0, d: 0 });
    if (g.mine > g.theirs) { r.w++; VG.S.coins += 15; } else if (g.mine < g.theirs) r.l++; else r.d++;
    VG.save(true);
  }
  Social.recordLive = function (code, mine, theirs) {
    const r = (VG.S.social.record[code] = VG.S.social.record[code] || { w: 0, l: 0, d: 0 });
    if (mine > theirs) { r.w++; VG.S.coins += 15; } else if (mine < theirs) r.l++; else r.d++;
    VG.quest("friend", 1);
    VG.save(true);
  };
  Social.pendingFor = (code) => VG.S.social.games.filter((g) => g.with === code && !g.done);
  Social.myTurn = () => VG.S.social.games.filter((g) => g.mine == null && !g.done);

  // ------------------------------------------------------------------ live rooms
  Social.room = async function (secret, onMsg, onState) {
    const top = await topic("room", secret);
    const me = normal(Social.me().code);
    const stop = Relay.listen(top, async (m) => {
      try { const x = await open(m.message, secret); if (x.from !== me) onMsg(x); } catch (e) { }
    }, onState);
    return {
      lastSent: 0,
      async send(msg) {
        this.lastSent = Date.now();
        for (let i = 0; i < 3; i++) {
          try { await Relay.post(top, await seal({ ...msg, from: me, ts: Date.now() }, secret)); return true; }
          catch (e) { console.warn("room send", e); await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
        }
        UI.toast("The free relay is busy. If the game stalls, try again in a few minutes.");
        return false;
      },
      stop,
    };
  };

  // Background: one live subscription to the inbox while the app is visible; catch up and re-send on opening.
  let stopListen = null, hiddenAt = 0, resendTimer = 0;
  async function listen() {
    if (stopListen || !Social.me()) return;
    const top = await topic("inbox", normal(Social.me().code));
    stopListen = Relay.listen(top, (m) => ingest([m]), null, () => VG.S.social.lastId);
  }
  Social.start = function () {
    if (!Social.me()) return;
    Social.poll(true).then(() => { listen(); resend(); Social.publishCard(); });
    clearInterval(resendTimer);
    resendTimer = setInterval(() => { if (!document.hidden) { resend(); Social.publishCard(); } }, 10 * 60000);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hiddenAt = Date.now(); if (stopListen) { stopListen(); stopListen = null; } return; }
    if (!Social.me()) return;
    // iOS suspends the page in the background: catch up on what arrived, then listen again
    if (Date.now() - hiddenAt > 30000) Social.poll(true).then(listen); else listen();
    Social.publishCard();
  });
})();
