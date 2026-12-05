/* Viaggio engine: data, save file, FSRS scheduling, skills, review gate, streak, XP, quests, rank.
 *
 * Every item (word or phrase) has up to three separately scheduled skills:
 *   r  read    see the Italian -> know what it means
 *   e  ear     hear a real recording -> know what it means (only items that have a human recording)
 *   s  say     see the English -> produce the Italian (typed, or spoken where the device can listen)
 * r (and e) start when an item is taught; s unlocks once recognition has settled, so production is never tested first.
 * Verbs also get conjugation cards, one per tense, keyed "<itemId>c<tense>", once the tense has been taught.
 */
(function () {
  "use strict";
  const DAY = 86400000, MIN = 60000;
  const SKILL_NAME = { r: "Reading", e: "Listening", s: "Speaking", c: "Conjugation" };
  const TENSES = {
    pres: { name: "presente", en: "present", unit: 1 },
    pp: { name: "passato prossimo", en: "perfect", unit: 17 },
    impf: { name: "imperfetto", en: "imperfect", unit: 24 },
    fut: { name: "futuro", en: "future", unit: 25 },
    cond: { name: "condizionale", en: "conditional", unit: 27 },
    cong: { name: "congiuntivo", en: "subjunctive", chapter: "umbria" },
    congi: { name: "congiuntivo imperfetto", en: "past subjunctive", chapter: "trentino" },
  };
  const PERSONS = ["io", "tu", "lui/lei", "noi", "voi", "loro"];

  // ------------------------------------------------------------------ FSRS 4.5 (default weights, 90% retention)
  const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755];
  const clampD = (d) => Math.min(10, Math.max(1, d));
  const initD = (g) => clampD(W[4] - (g - 3) * W[5]);
  const retrievability = (elapsedDays, s) => Math.pow(1 + (19 / 81) * elapsedDays / s, -0.5);
  function fsrsNext(card, g, now) {
    const t = Math.max(0, (now - card.l) / DAY);
    const R = retrievability(t, card.s);
    const d = clampD(W[7] * initD(3) + (1 - W[7]) * (card.d - W[6] * (g - 3)));
    let s;
    if (g === 1) s = Math.min(card.s, W[11] * Math.pow(d, -W[12]) * (Math.pow(card.s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - R)));
    else s = card.s * (Math.exp(W[8]) * (11 - d) * Math.pow(card.s, -W[9]) * (Math.exp(W[10] * (1 - R)) - 1) * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1) + 1);
    return { s: Math.max(0.1, s), d };
  }

  // ------------------------------------------------------------------ time: a "day" rolls over at 4am
  const now = () => (VG._clock ? VG._clock() : Date.now());
  function dayStart(t) {
    const d = new Date(t - 4 * 3600000);
    d.setHours(0, 0, 0, 0);
    return d.getTime() + 4 * 3600000;
  }
  const ymd = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const dayKey = (t) => ymd(new Date(dayStart(t)));
  const endOfToday = (t) => dayStart(t) + DAY;
  // Weeks run Monday to Sunday: friends compare the XP of the same week.
  function weekKey(t) {
    const d = new Date(dayStart(t));
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return ymd(d);
  }

  // ------------------------------------------------------------------ save file
  const SAVE = "viaggio.json";
  const fresh = () => ({
    v: 1, created: now(), cards: {}, units: {}, xp: 0, coins: 30, freezes: 1, week: {},
    streak: { n: 0, best: 0, last: null }, day: null, best: {}, history: {}, ach: {},
    set: { newCap: 12, sound: true, voice: true, accents: "lenient" },
    profile: null, friends: {}, social: { inbox: [], sent: {}, seen: {}, games: [], record: {} },
  });
  function loadSave() {
    let txt = "";
    try { txt = localStorage.getItem(SAVE) || ""; } catch (e) { }
    if (!txt) return fresh();
    try { return Object.assign(fresh(), JSON.parse(txt)); } catch (e) { return fresh(); }
  }
  let saveTimer = 0;
  function save(immediate) {
    clearTimeout(saveTimer);
    const write = () => { try { localStorage.setItem(SAVE, JSON.stringify(VG.S)); } catch (e) { console.error("save failed", e); } };
    if (immediate) write(); else saveTimer = setTimeout(write, 800);
  }
  window.addEventListener("pagehide", () => save(true));
  document.addEventListener("visibilitychange", () => { if (document.hidden) save(true); });

  const VG = (window.VG = { DAY, MIN, SKILL_NAME, TENSES, PERSONS, now, dayKey, dayStart, weekKey, save, retrievability });

  // ------------------------------------------------------------------ data
  VG.load = async function (base) {
    base = base || "data/";
    const j = async (n) => (await fetch(base + n)).json();
    const [items, unitsFile, sents, verbs] = await Promise.all([j("items.json"), j("units.json"), j("sents.json"), j("verbs.json")]);
    VG.items = items; VG.sents = sents; VG.verbs = verbs;
    VG.units = unitsFile.units; VG.chapters = unitsFile.chapters; VG.handUnits = unitsFile.hand;
    VG.chapterBy = {};
    for (const c of VG.chapters) VG.chapterBy[c.key] = c;
    VG.sentsByItem = {};
    for (const s of sents) for (const t of s.t) if (t[0] >= 0) (VG.sentsByItem[t[0]] = VG.sentsByItem[t[0]] || []).push(s.id);
    for (const s of sents) for (const p of s.ph || []) (VG.sentsByItem[p] = VG.sentsByItem[p] || []).push(s.id);
    VG.S = loadSave();
    rollDay();
  };

  // ------------------------------------------------------------------ cards
  const ck = (id, sk) => id + sk;
  const card = (id, sk) => VG.S.cards[ck(id, sk)];
  const learned = (id) => !!card(id, "r");
  VG.card = card; VG.learned = learned;
  VG.hasAudio = (it) => !!(it && it.a);

  function newCard(t, g) {
    g = g || 3;
    return { s: Math.max(W[g - 1], 0.4), d: initD(g), l: t, due: t, n: 0, lap: 0 };
  }
  function scheduleInterval(c, t, g) {
    let days = c.s;
    if (c.n <= 1) days = Math.min(days, 1);
    else if (c.n === 2) days = Math.min(days, 3);
    days = Math.min(365, days * (0.95 + Math.random() * 0.1));
    if (g === 1) { c.due = t + 10 * MIN; return; }
    c.due = days < 0.5 ? t + days * DAY : dayStart(t + Math.max(1, Math.round(days)) * DAY) + 60000;
  }

  // Called when an item has been taught: reading starts, and listening too if a real recording exists.
  VG.enroll = function (id, g) {
    const t = now();
    if (card(id, "r")) return;
    for (const sk of VG.hasAudio(VG.items[id]) ? ["r", "e"] : ["r"]) {
      const c = newCard(t, g || 3);
      c.n = 1;
      scheduleInterval(c, t, g || 3);
      if (sk === "e") c.due = dayStart(t + DAY) + 60000;
      VG.S.cards[ck(id, sk)] = c;
    }
    day().new++;
  };

  // Production unlocks once reading has settled; conjugation once the verb is known and its tense taught.
  function unlockNext(id) {
    const t = now();
    const start = (key) => {
      const c = newCard(t);
      c.s = 1;
      c.due = dayStart(t + DAY) + 60000;
      VG.S.cards[key] = c;
    };
    const r = card(id, "r");
    if (r && !card(id, "s") && r.s >= 3) start(ck(id, "s"));
    const s = card(id, "s");
    if (VG.verbs[id] && s && s.s >= 2) for (const tn of VG.tensesOpen()) if (VG.verbs[id][tn] && !VG.S.cards[id + "c" + tn]) start(id + "c" + tn);
  }
  VG.tensesOpen = function () {
    const out = [];
    for (const k in TENSES) {
      const T = TENSES[k];
      if (T.unit != null ? VG.isDone("u" + T.unit) : VG.units.some((u) => u.ch === T.chapter && VG.isDone(u.key))) out.push(k);
    }
    return out;
  };

  /* Records one attempt. Returns {grade, reviewed, lapse}.
   * - fast and right is worth more than slow and right
   * - weak answers (multiple choice) can't earn Easy
   * - a right answer on a card that isn't due doesn't move it: playing can't fake long-term memory
   * - a wrong answer always counts, due or not */
  VG.answerKey = function (key, right, ms, opt) {
    opt = opt || {};
    const t = now();
    const c = VG.S.cards[key];
    const d = day();
    if (right) d.right++; else d.wrong++;
    if (!c) return { grade: 0, reviewed: false };
    const fast = opt.fast || 3000, slow = opt.slow || 9000;
    const g = !right ? 1 : ms > slow || opt.hinted ? 2 : ms < fast && !opt.weak ? 4 : 3;
    const isDue = c.due <= endOfToday(t);
    const sameDay = t - c.l < DAY / 2;
    if (!right) {
      if (!sameDay) { const f = fsrsNext(c, 1, t); c.s = f.s; c.d = f.d; c.lap++; }
      c.l = t; c.n++; c.due = t + 10 * MIN; c.fail = 1;
      d.reviews++;
      save();
      return { grade: 1, reviewed: true, lapse: true };
    }
    if (!isDue) { save(); return { grade: g, reviewed: false }; }
    if (c.fail || sameDay) {
      delete c.fail;
      c.l = t; c.n++; c.due = dayStart(t + DAY) + 60000;
    } else {
      const f = fsrsNext(c, g, t);
      c.s = f.s; c.d = f.d; c.l = t; c.n++;
      scheduleInterval(c, t, g);
    }
    d.reviews++;
    const id = parseInt(key);
    unlockNext(id);
    checkCleared();
    save();
    return { grade: g, reviewed: true };
  };
  VG.answer = (id, sk, right, ms, opt) => VG.answerKey(ck(id, sk), right, ms, opt);

  // ------------------------------------------------------------------ queues
  const skillOf = (k) => (k.includes("c") ? "c" : k[k.length - 1]);
  function dueCards(limit) {
    const t = now(), end = endOfToday(t), out = [];
    for (const k in VG.S.cards) {
      const c = VG.S.cards[k];
      if (c.due <= end) out.push({ key: k, id: parseInt(k), sk: skillOf(k), tense: k.includes("c") ? k.split("c")[1] : null, c, r: retrievability(Math.max(0, (t - c.l) / DAY), c.s) });
    }
    out.sort((a, b) => (b.c.fail ? 1 : 0) - (a.c.fail ? 1 : 0) || a.r - b.r);
    return limit ? out.slice(0, limit) : out;
  }
  function dueCount() {
    const end = endOfToday(now());
    let n = 0;
    for (const k in VG.S.cards) if (VG.S.cards[k].due <= end) n++;
    return n;
  }
  function forecast(days) {
    const out = new Array(days).fill(0), t = dayStart(now());
    for (const k in VG.S.cards) {
      const i = Math.floor((VG.S.cards[k].due - t) / DAY);
      if (i < days) out[Math.max(0, i)]++;
    }
    return out;
  }
  VG.dueCards = dueCards; VG.dueCount = dueCount; VG.forecast = forecast;

  // The core rule: new lessons stay locked until today's reviews are done.
  VG.gate = function () {
    const due = dueCount();
    if (due > 0) return { open: false, why: "review", due };
    if (day().new >= VG.S.set.newCap) return { open: true, overCap: true, due: 0 };
    return { open: true, due: 0 };
  };
  function checkCleared() {
    const d = day();
    if (!d.cleared && dueCount() === 0 && d.reviews + d.right > 0) {
      d.cleared = true;
      markStudied();
      quest("clear", 1, true);
      VG.onCleared && VG.onCleared();
    }
  }
  VG.checkCleared = checkCleared;

  // Retained = average recall chance across an item's skills is still at least 80%. This falls if you stop reviewing.
  function itemRecall(id, t) {
    t = t || now();
    let n = 0, sum = 0;
    for (const sk of ["r", "e", "s"]) {
      const c = card(id, sk);
      if (!c) continue;
      sum += retrievability(Math.max(0, (t - c.l) / DAY), c.s); n++;
    }
    return n ? sum / n : 0;
  }
  VG.itemRecall = itemRecall;
  VG.retained = function () {
    const t = now();
    let n = 0, total = 0;
    for (const k in VG.S.cards) {
      if (!k.endsWith("r")) continue;
      total++;
      if (itemRecall(parseInt(k), t) >= 0.8) n++;
    }
    return { n, total };
  };
  VG.knownCount = function () {
    let n = 0;
    for (const k in VG.S.cards) if (k.endsWith("r")) n++;
    return n;
  };

  // ------------------------------------------------------------------ day, streak, xp
  function day() { rollDay(); return VG.S.day; }
  function rollDay() {
    const S = VG.S, k = dayKey(now());
    if (S.day && S.day.k === k) return;
    if (S.day) S.history[S.day.k] = { xp: S.day.xp, rev: S.day.reviews, nw: S.day.new, ok: S.day.right, bad: S.day.wrong, clr: !!S.day.cleared };
    S.day = { k, new: 0, reviews: 0, right: 0, wrong: 0, xp: 0, cleared: false, q: {}, paid: {}, played: {} };
    if (S.streak.last) {
      const missed = Math.round((dayStart(now()) - new Date(S.streak.last + "T04:00:00").getTime()) / DAY) - 1;
      if (missed > 0) {
        if (S.freezes >= missed) { S.freezes -= missed; S.streak.saved = missed; }
        else { S.streak.lost = S.streak.n; S.streak.n = 0; }
      }
    }
  }
  VG.day = day;
  function markStudied() {
    const S = VG.S, k = day().k;
    if (S.streak.last === k) return;
    S.streak.n++;
    S.streak.best = Math.max(S.streak.best, S.streak.n);
    S.streak.last = k;
    save();
  }
  VG.markStudied = markStudied;
  // On a day with nothing due, the streak still takes real work: at least ten right answers.
  VG.maybeStreakNoDue = function () {
    const d = day();
    if (dueCount() === 0 && d.right >= 10) { checkCleared(); markStudied(); }
  };

  VG.xpGain = function (n) {
    const S = VG.S;
    const before = VG.level().lv;
    S.xp += n;
    day().xp += n;
    const wk = weekKey(now());
    S.week[wk] = (S.week[wk] || 0) + n;
    quest("xp", n);
    const after = VG.level().lv;
    if (after > before) { S.coins += 20; VG.onLevelUp && VG.onLevelUp(after); }
    return n;
  };
  VG.weekXp = (t) => VG.S.week[weekKey(t || now())] || 0;
  VG.level = function () {
    let lv = 1, need = 400, xp = VG.S.xp;
    while (xp >= need) { xp -= need; lv++; need = 300 + lv * 150; }
    return { lv, xp, need };
  };
  // Your rank is what you actually retain, so it can drop.
  const RANKS = [[0, "Turista", "Tourist"], [50, "Viaggiatore", "Traveller"], [150, "Esploratore", "Explorer"], [400, "Ospite", "Guest"],
    [800, "Vicino di casa", "Neighbour"], [1500, "Paesano", "Villager"], [2500, "Cittadino", "Citizen"], [3500, "Oratore", "Orator"], [4500, "Madrelingua", "Native-like"]];
  VG.rank = function () {
    const n = VG.retained().n;
    let i = 0;
    while (i + 1 < RANKS.length && n >= RANKS[i + 1][0]) i++;
    return { i, name: RANKS[i][1], en: RANKS[i][2], n, next: RANKS[i + 1] ? RANKS[i + 1][0] : null, nextName: RANKS[i + 1] ? RANKS[i + 1][1] : null, floor: RANKS[i][0] };
  };
  VG.cefr = function () {
    const n = VG.retained().n;
    return n < 400 ? "A1" : n < 900 ? "A2" : n < 1800 ? "B1" : n < 3200 ? "B2" : "C1";
  };

  // ------------------------------------------------------------------ quests: the date picks four, so friends get the same ones
  const QUESTS = [
    { id: "xp", goal: 300, text: "Earn 300 XP", coins: 10 },
    { id: "right", goal: 40, text: "Get 40 answers right", coins: 10 },
    { id: "combo", goal: 12, text: "Reach a 12 combo", coins: 15, max: 1 },
    { id: "speak", goal: 8, text: "Say 8 things out loud", coins: 15 },
    { id: "listen", goal: 15, text: "Understand 15 recordings", coins: 10 },
    { id: "conj", goal: 15, text: "Conjugate 15 verbs", coins: 15 },
    { id: "sent", goal: 6, text: "Build 6 sentences", coins: 10 },
    { id: "friend", goal: 1, text: "Play a friend", coins: 20 },
  ];
  function questsFor(k) {
    let x = 7;
    for (let i = 0; i < k.length; i++) x = (x * 31 + k.charCodeAt(i)) % 2147483647;
    const rnd = (n) => { x = (x * 48271 + 11) % 2147483647; return Math.floor(x / 2147483647 * n); };
    const out = [{ id: "clear", goal: 1, text: "Clear today's reviews", coins: 20, max: 1 }];
    const pool = QUESTS.slice();
    for (let i = 0; i < 3; i++) out.push(pool.splice(rnd(pool.length), 1)[0]);
    return out;
  }
  VG.quests = function () {
    const d = day();
    return questsFor(d.k).map((q) => ({ ...q, p: Math.min(q.goal, d.q[q.id] || 0), done: !!d.paid[q.id] }));
  };
  function quest(id, n, absolute) {
    if (!n) return;
    const d = day();
    d.q[id] = absolute ? Math.max(d.q[id] || 0, n) : (d.q[id] || 0) + n;
    for (const q of questsFor(d.k)) {
      if (q.id !== id || d.paid[id] || d.q[id] < q.goal) continue;
      d.paid[id] = 1;
      VG.S.coins += q.coins;
      VG.onQuest && VG.onQuest(q);
    }
  }
  VG.quest = quest;

  // ------------------------------------------------------------------ the trip
  VG.isDone = (key) => !!VG.S.units[key];
  VG.nextUnit = function () {
    for (const u of VG.units) if (!VG.isDone(u.key)) return u;
    return null;
  };
  VG.unitsDone = function () { let n = 0; for (const u of VG.units) if (VG.isDone(u.key)) n++; else break; return n; };
  VG.finishUnit = function (key, stars) {
    const prev = VG.S.units[key];
    VG.S.units[key] = { stars: Math.max(stars || 1, prev ? prev.stars : 0), at: now() };
    save();
  };

  // Items a game may draw from. Due ones first, so games clear reviews.
  VG.pool = function (sk, filter) {
    const t = now(), end = endOfToday(t), due = [], rest = [];
    for (const it of VG.items) {
      if (filter && !filter(it)) continue;
      const c = card(it.id, sk) || (sk !== "r" && card(it.id, "r"));
      if (!c) continue;
      (card(it.id, sk) && c.due <= end ? due : rest).push({ it, r: retrievability(Math.max(0, (t - c.l) / DAY), c.s) });
    }
    due.sort((a, b) => a.r - b.r);
    rest.sort((a, b) => a.r - b.r);
    return { due: due.map((x) => x.it), rest: rest.map((x) => x.it), all: due.concat(rest).map((x) => x.it) };
  };

  // Mistaken-for material: same kind of word, never the same meaning.
  VG.distractors = function (it, n, opt) {
    opt = opt || {};
    const out = [], seen = new Set([it.it, it.en, it.base]);
    const first = (s) => s.split(/[;,]/)[0].trim().toLowerCase();
    const take = (list) => {
      for (const x of list) {
        if (out.length >= n) break;
        if (seen.has(x.it) || seen.has(x.en) || first(x.en) === first(it.en) || x.base === it.base) continue;
        if (opt.pred && !opt.pred(x)) continue;
        seen.add(x.it); seen.add(x.en); out.push(x);
      }
    };
    const known = shuffle(VG.items.filter((x) => learned(x.id)));
    take(known.filter((x) => x.pos === it.pos));
    take(known);
    if (out.length < n) take(shuffle(VG.items.filter((x) => x.u <= it.u + 2 && x.pos === it.pos)).slice(0, 80));
    if (out.length < n) take(shuffle(VG.items.slice(0, 600)));
    return out;
  };
  function shuffle(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  VG.shuffle = shuffle;
  // A repeatable random sequence, so two friends get the same questions from the same seed.
  VG.rng = function (seed) {
    let x = 0;
    for (const ch of String(seed)) x = (x * 31 + ch.charCodeAt(0)) % 2147483647;
    if (!x) x = 1;
    const next = () => { x = (x * 48271) % 2147483647; return x / 2147483647; };
    next.pick = (a) => a[Math.floor(next() * a.length)];
    next.shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
    return next;
  };

  // Sentences you can read: every word in it learned (at most one stranger when allowStranger).
  VG.readableSents = function (opt) {
    opt = opt || {};
    const out = [];
    const ids = opt.focus ? [...new Set(opt.focus.flatMap((it) => VG.sentsByItem[it.id] || []))] : VG.sents.map((s) => s.id);
    for (const id of ids) {
      const s = VG.sents[id];
      if (opt.audio && !s.a) continue;
      if (opt.maxUnit != null && s.u > opt.maxUnit) continue;
      let unknown = s.x || 0, known = 0;
      for (const t of s.t) if (t[0] >= 0) { if (learned(t[0]) || (opt.extra && opt.extra.has(t[0]))) known++; else unknown++; }
      if (known >= 1 && unknown <= (opt.allowStranger ? 1 : 0)) out.push(s);
    }
    return shuffle(out).slice(0, opt.limit || 50);
  };
  // Sentences from units up to n (for a friend who has done n units): used to build fair shared games.
  VG.sentsUpTo = (n, opt) => VG.sents.filter((s) => s.u < n && s.x === 0 && (!opt || !opt.audio || s.a));

  VG.resetAll = function () { const keep = VG.S.profile; VG.S = fresh(); VG.S.profile = keep; rollDay(); save(true); };
})();
