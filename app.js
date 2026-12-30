"use strict";
const $ = id => document.getElementById(id);
const L = window.BeeLogic;
const SETS = L.buildSets(WORDS);
/* Grades 1-8 (50 each, 8th 100). One Bee=1+2+3, Two Bee=4+5+6,
   Three Bee=7+8 — 150 words each, 450 total. */
const ORD = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];
const GRADE_OPTS = ORD.map((o, i) =>
  ["grade" + (i + 1), o, i === 7 ? "Grade · 100 words · by quarter" : "Grade · 50 words"]);
const QUARTER_OPTS = ORD.slice(0, 4).map((o, i) =>
  ["grade8q" + (i + 1), o + " Quarter", "25 words"]);
const BEE_OPTS = [
  ["one", "🐝 One Bee", "1st + 2nd + 3rd · 150 words"],
  ["two", "🐝 Two Bee", "4th + 5th + 6th · 150 words"],
  ["three", "🏆 Three Bee", "7th + 8th · 150 words"]
];
const LABELS = { grade8a: "8th Grade", grade8b: "8th Grade",
  one: "One Bee", two: "Two Bee", three: "Three Bee" };
ORD.forEach((o, i) => { LABELS["grade" + (i + 1)] = o + " Grade"; });
QUARTER_OPTS.forEach(([k, big]) => { LABELS[k] = "8th Grade · " + big; });
const V = "?v=20261230e";
const AUDIO_FILE = {};
["grade1", "grade2", "grade3", "grade4", "grade5", "grade6", "grade7", "grade8a", "grade8b"]
  .forEach(g => { AUDIO_FILE[g] = "audio-" + g + ".js" + V; });
// store can throw (blocked cookies / some webviews) — fall back to memory.
const store = (() => { try { const t = "__bee_test__"; localStorage.setItem(t, "1"); localStorage.removeItem(t); return localStorage; }
  catch (e) { const m = {}; return { getItem: k => k in m ? m[k] : null, setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; } })();
const label = g => LABELS[g] || g;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

let me = null;                       // {account,key}
let practiceModeKind = "bee";        // "bee" | "grade"
let pick = "one";                    // one|two|three|grade1..grade8
let quarterPick = "grade8q1";        // 8th grade practice quarter
let run = null;                      // {kind,key,label,showClue}
let queue = [], idx = 0, results = [], wordStart = 0, locked = false, practiceMode = false;
let advanceTimer = null;
let audio = new Audio();
const loadedAudio = new Set();
function loadAudioFile(g) {
  if (loadedAudio.has(g)) return Promise.resolve();
  return new Promise(resolve => {
    const s = document.createElement("script");
    s.src = AUDIO_FILE[g]; s.async = true;
    s.onload = () => { loadedAudio.add(g); resolve(); };
    s.onerror = () => resolve();               // speechSynthesis fallback covers it
    document.head.appendChild(s);
  });
}
/* Lazy-load only the recordings a set needs (bee mode maps each word
   back to its grade recording). */
const loadAudioFor = key => Promise.all((SETS.audioFor[key] || [key]).map(loadAudioFile));
function speakFallback(word) {
  try { const u = new SpeechSynthesisUtterance(word); u.lang = "en-US"; u.rate = .85;
    speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {}
}
function playWord(w, onended) {
  audio.pause();
  audio.onended = onended || null;
  audio.src = (window.AUDIO_DATA && window.AUDIO_DATA[w.audio]) || w.audio;
  audio.currentTime = 0;
  audio.play().catch(() => { if (onended) onended(); speakFallback(w.word); });
}

function show(id) {
  ["landing", "auth", "home", "dict", "wordlist", "quiz", "done"]
    .forEach(s => $(s).classList.toggle("hide", s !== id));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function refreshMe() { const cur = L.currentAccount(store); if (cur) me = cur; }

/* ---------- Landing: Practice or Word List ---------- */
$("goPractice").onclick = () => {
  refreshMe();
  if (me) showHome();
  else { show("auth"); $("username").focus(); }
};
$("goWordList").onclick = () => openWordList("landing");

/* ---------- Auth ---------- */
let authMode = "create";
function setAuthMode(m) {
  authMode = m;
  $("tabCreate").classList.toggle("sel", m === "create");
  $("tabLogin").classList.toggle("sel", m === "login");
  $("authTitle").textContent = m === "create" ? "Create your account" : "Welcome back";
  $("authBtn").textContent = m === "create" ? "Create account & play ▶" : "Log in & play ▶";
  $("password").autocomplete = m === "create" ? "new-password" : "current-password";
  $("authErr").textContent = "";
}
$("tabCreate").onclick = () => setAuthMode("create");
$("tabLogin").onclick = () => setAuthMode("login");
$("authBack").onclick = () => show("landing");
function doAuth() {
  const res = authMode === "create"
    ? L.createAccount(store, $("username").value, $("password").value)
    : L.login(store, $("username").value, $("password").value);
  if (res.error) {
    $("authErr").textContent = res.error;
    const card = $("auth"); card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
    return;
  }
  me = res; $("password").value = ""; showHome();
}
$("authBtn").onclick = doAuth;
$("password").addEventListener("keydown", e => { if (e.key === "Enter") doAuth(); });
$("username").addEventListener("keydown", e => { if (e.key === "Enter") $("password").focus(); });
$("logout").onclick = () => { L.logout(store); me = null; show("landing"); };

/* ---------- Practice hub: by Bee / by Grade ---------- */
const practiceKey = () =>
  practiceModeKind === "grade" && pick === "grade8" ? quarterPick : pick;
function renderPickTiles() {
  const opts = practiceModeKind === "bee" ? BEE_OPTS : GRADE_OPTS;
  if (!opts.some(o => o[0] === pick)) pick = opts[0][0];
  $("modeBee").classList.toggle("sel", practiceModeKind === "bee");
  $("modeGrade").classList.toggle("sel", practiceModeKind === "grade");
  $("pickLabel").textContent = practiceModeKind === "bee" ? "Choose your bee" : "Choose your grade";
  const box = $("pickTiles");
  box.className = "tiles" + (opts.length === 3 ? " three" : opts.length > 3 ? " four" : "");
  box.innerHTML = "";
  opts.forEach(([k, big, small]) => {
    const b = document.createElement("button");
    b.className = "tile" + (k === pick ? " sel" : "");
    b.innerHTML = `<span class="big">${big}</span><span class="small">${small}</span>`;
    b.onclick = () => { pick = k; renderPickTiles(); loadAudioFor(practiceKey()); };
    box.appendChild(b);
  });
  renderQuarterTiles();
}
function renderQuarterTiles() {
  const showQ = practiceModeKind === "grade" && pick === "grade8";
  $("quarterWrap").classList.toggle("hide", !showQ);
  if (!showQ) return;
  const box = $("quarterTiles");
  box.innerHTML = "";
  QUARTER_OPTS.forEach(([k, big, small]) => {
    const b = document.createElement("button");
    b.className = "tile" + (k === quarterPick ? " sel" : "");
    b.innerHTML = `<span class="big">${big}</span><span class="small">${small}</span>`;
    b.onclick = () => { quarterPick = k; renderQuarterTiles(); loadAudioFor(k); };
    box.appendChild(b);
  });
}
$("modeBee").onclick = () => { practiceModeKind = "bee"; renderPickTiles(); };
$("modeGrade").onclick = () => { practiceModeKind = "grade"; renderPickTiles(); };

function boardHTML() {
  const rows = L.leaderboard(store);
  if (!rows.length) return "";
  if (rows.length < 2) return '<p class="note">🏆 Leaderboard unlocks when at least 2 accounts have played on this browser.</p>';
  const medals = ["🥇", "🥈", "🥉"];
  const order = [rows[1], rows[0], rows[2]].filter(Boolean);
  const pod = '<div class="podium">' + order.map(r => {
    const rank = rows.indexOf(r);
    const cls = rank === 0 ? "first" : rank === 2 ? "third" : "";
    return `<div class="pod ${cls}"><div class="medal">${medals[rank] || ""}</div><div class="pname">${esc(r.name)}</div><div class="pscore">⭐ ${r.totalScore}</div><div class="small">${r.accuracy}% accuracy</div></div>`;
  }).join("") + "</div>";
  return `<div class="boardtitle">🏆 Leaderboard</div>${pod}
  <table><thead><tr><th>#</th><th>Player</th><th>⭐ Score</th><th>Accuracy</th><th>Best run</th><th>Runs</th></tr></thead><tbody>
  ${rows.map((r, i) => `<tr${me && r.name.toLowerCase() === me.key ? ' class="me"' : ""}><td>${medals[i] || i + 1}</td><td>${esc(r.name)}</td><td>${r.totalScore}</td><td>${r.accuracy}%</td><td>${r.best}</td><td>${r.runs}</td></tr>`).join("")}</tbody></table>
  <p class="note">Score = total words spelled correctly across all runs. Every correct word adds ⭐1.</p>`;
}
function missedList() {
  refreshMe();
  return Object.values(me.account.missed || {}).sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
}
function showHome() {
  refreshMe();
  $("helloName").textContent = me.account.name;
  $("totalScore").textContent = me.account.totalScore;
  const n = missedList().length;
  $("dictCount").textContent = n ? `(${n})` : "";
  $("boardHome").innerHTML = boardHTML();
  renderPickTiles();
  show("home");
  loadAudioFor(practiceKey()); // warm only the selected set's recordings
}
$("openDict").onclick = () => {
  const list = missedList();
  $("dictList").innerHTML = list.length ? list.map(m =>
    `<div class="dictword"><span class="w">${esc(m.word)}</span><span class="pos">${esc(m.pos)}</span><span class="countpill">missed ×${m.count}</span>
     <div style="margin-top:8px">${esc(m.def)}</div>
     <div class="small" style="margin-top:5px">${label(m.grade)}${m.lastGuess ? ` · last time you answered: ${esc(m.lastGuess)}` : ""}</div></div>`).join("")
    : '<p class="center" style="font-size:20px;padding:22px 0">🎉 Empty! You haven’t missed any words yet.</p>';
  $("practiceMissed").disabled = !list.length;
  show("dict");
};
$("dictBack").onclick = showHome;

/* ---------- Word List: Bees or Grades, no account ---------- */
let listKind = "bee", listPick = "one", listQuarter = "grade8q1", listReturn = "landing", playingBtn = null;
const listKey = () =>
  listKind === "grade" && listPick === "grade8" ? listQuarter : listPick;
function listWords() {
  if (listKind === "bee") return SETS.bees[listPick];
  return listPick === "grade8" ? SETS.quarters[listQuarter] : SETS.grades[listPick];
}
function renderListQuarterTiles() {
  const box = $("listQuarterTiles");
  box.innerHTML = "";
  QUARTER_OPTS.forEach(([k, big, small]) => {
    const b = document.createElement("button");
    b.className = "tile" + (k === listQuarter ? " sel" : "");
    b.innerHTML = `<span class="big">${big}</span><span class="small">${small}</span>`;
    b.onclick = () => { listQuarter = k; renderListQuarterTiles(); };
    box.appendChild(b);
  });
}
function renderListTiles() {
  const opts = listKind === "bee" ? BEE_OPTS : GRADE_OPTS;
  if (!opts.some(o => o[0] === listPick)) listPick = opts[0][0];
  $("listModeBee").classList.toggle("sel", listKind === "bee");
  $("listModeGrade").classList.toggle("sel", listKind === "grade");
  $("listPickLabel").textContent = listKind === "bee" ? "Step 2 · Choose a bee" : "Step 2 · Choose a grade";
  const box = $("listPickTiles");
  box.className = "tiles" + (opts.length === 3 ? " three" : opts.length > 3 ? " four" : "");
  box.innerHTML = "";
  opts.forEach(([k, big, small]) => {
    const b = document.createElement("button");
    b.className = "tile" + (k === listPick ? " sel" : "");
    b.innerHTML = `<span class="big">${big}</span><span class="small">${small}</span>`;
    b.onclick = () => { listPick = k; renderListTiles(); };
    box.appendChild(b);
  });
}
$("listModeBee").onclick = () => { listKind = "bee"; renderListTiles(); };
$("listModeGrade").onclick = () => { listKind = "grade"; renderListTiles(); };
/* Two-step Go flow: step 1 Bees/Grades -> Go -> step 2 pick -> Go -> words.
   Nothing (options or words) is shown before its Go. */
function listStep(n) {
  [1, 2, 3].forEach(i => $("listStep" + i).classList.toggle("hide", i !== n));
  $("listStepQuarter").classList.toggle("hide", n !== "quarter");
  if (n !== 3) { $("listWords").innerHTML = ""; $("listStatus").textContent = ""; }
}
$("listGo1").onclick = () => { renderListTiles(); listStep(2); };
$("listBack1").onclick = () => listStep(1);
$("listGo2").onclick = () => {
  if (listKind === "grade" && listPick === "grade8") {
    renderListQuarterTiles(); listStep("quarter");
  } else { listStep(3); renderWordList(); }
};
$("listQuarterBack").onclick = () => listStep(2);
$("listQuarterGo").onclick = () => { listStep(3); renderWordList(); };
$("listRestart").onclick = () => { audio.pause(); stopPlayingBtn(); listStep(1); };

async function renderWordList() {
  const key = listKey(), words = listWords() || [];
  $("listStatus").textContent = `${label(key)} · ${words.length} words · loading recordings… 🎧`;
  $("listWords").innerHTML = words.map((w, i) =>
    `<li class="wordrow"><div class="rowline">` +
    `<button class="expandbtn" data-i="${i}" aria-expanded="false" title="Show meaning" aria-label="Show meaning of ${esc(w.word)}"><svg class="chev" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="5 9 12 16 19 9"/></svg></button>` +
    `<span class="num">${i + 1}</span><span class="w">${esc(w.word)}</span>` +
    `<button class="playbtn" data-i="${i}" title="Hear this word" aria-label="Hear ${esc(w.word)}">▶</button></div>` +
    `<div class="worddetail" id="detail-${i}"><span class="pos">${esc(w.pos)}</span>` +
    `<div style="margin-top:10px">${esc(w.def)}</div>` +
    `<div class="sentence">${esc(L.sentenceFor(w)).replace("____", '<span class="blank">____</span>')}</div></div></li>`).join("");
  // Move-on button: next grade, or next 8th-grade quarter (none after 4th)
  const move = $("moveOn");
  const qn = /^grade8q([1-3])$/.exec(key);
  const gn = /^grade([1-7])$/.exec(key);
  if (listKind === "grade" && qn) {
    move.textContent = `Move on to ${ORD[+qn[1]]} quarter →`;
    move.classList.remove("hide");
    move.onclick = () => { listQuarter = "grade8q" + (+qn[1] + 1); renderWordList(); };
  } else if (listKind === "grade" && gn) {
    const nextGrade = ["grade" + (+gn[1] + 1), ORD[+gn[1]]];
    move.textContent = `Move on to ${nextGrade[1]} grade →`;
    move.classList.remove("hide");
    move.onclick = () => {
      listPick = nextGrade[0]; renderListTiles();
      if (listPick === "grade8") { renderListQuarterTiles(); listStep("quarter"); }
      else renderWordList();
    };
  } else move.classList.add("hide");
  await loadAudioFor(key); // lazy-load only this set's recordings
  if (key === listKey()) $("listStatus").textContent = `${label(key)} · ${words.length} words`;
}
function stopPlayingBtn() { if (playingBtn) { playingBtn.classList.remove("playing"); playingBtn.textContent = "▶"; playingBtn = null; } }
$("listWords").addEventListener("click", async e => {
  const play = e.target.closest(".playbtn"), exp = e.target.closest(".expandbtn");
  if (exp) {
    const d = $("detail-" + exp.dataset.i), open = d.classList.toggle("open");
    exp.setAttribute("aria-expanded", String(open));
    exp.closest(".wordrow").classList.toggle("open", open);
    return;
  }
  if (!play) return;
  const w = (listWords() || [])[Number(play.dataset.i)]; if (!w) return;
  await loadAudioFor(listKey());
  stopPlayingBtn();
  playingBtn = play; play.classList.add("playing"); play.textContent = "🔊";
  playWord(w, stopPlayingBtn);
});
function openWordList(from) {
  listReturn = from; renderListTiles(); listStep(1); show("wordlist");
}
$("openWordListHome").onclick = () => openWordList("home");
$("wordListBack").onclick = () => { audio.pause(); stopPlayingBtn();
  if (listReturn === "home" && me) showHome(); else show("landing"); };

/* ---------- Quiz: type it or say it ---------- */
let answerMode = "type";             // "type" | "voice"
let recognition = null, listening = false;
function setAnswerMode(m) {
  answerMode = m;
  $("ansType").classList.toggle("sel", m === "type");
  $("ansVoice").classList.toggle("sel", m === "voice");
  $("micRow").classList.toggle("on", m === "voice");
  const ans = $("answer");
  ans.readOnly = m === "voice";
  ans.placeholder = m === "voice" ? "your spoken spelling appears here…" : "type the spelling…";
  $("quizNote").innerHTML = m === "voice"
    ? "Say the letters, then say <kbd>submit</kbd> — or tap Submit. Say <kbd>clear</kbd> to start over, <kbd>repeat</kbd> to hear the word again."
    : "Press <kbd>Enter</kbd> to submit · the word is never shown before you answer";
  if (m === "type") { stopListening(); ans.focus(); }
}
$("ansType").onclick = () => setAnswerMode("type");
$("ansVoice").onclick = () => setAnswerMode("voice");

function stopListening() {
  if (recognition && listening) { try { recognition.stop(); } catch (e) {} }
  listening = false;
  $("micBtn").classList.remove("listening");
}
$("micBtn").onclick = () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    $("heard").textContent = "🎤 Voice spelling needs Chrome or Edge — typing still works here.";
    return;
  }
  if (listening) { stopListening(); return; }
  recognition = new SR();
  recognition.lang = "en-US";
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.onresult = ev => {
    let finalText = "", interim = "";
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const t = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) finalText += t + " "; else interim += t;
    }
    if (interim) $("heard").textContent = "Heard: " + interim;
    if (!finalText.trim()) return;
    const parsed = L.parseSpoken(finalText);
    if (parsed.command === "clear") { $("answer").value = ""; $("heard").textContent = "Cleared — spell it again."; return; }
    if (parsed.command === "repeat") { play(); return; }
    if (parsed.letters) {
      const ans = $("answer");
      ans.value = (ans.value + parsed.letters).replace(/\s+/g, " ");
      $("heard").textContent = "Heard letters: " + ans.value;
    }
    if (parsed.command === "submit") { stopListening(); submitSpelling(); }
  };
  recognition.onerror = ev => {
    stopListening();
    $("heard").textContent = ev.error === "not-allowed"
      ? "🎤 Microphone blocked — allow mic access, or type it instead."
      : "🎤 Didn’t catch that — tap the mic and try again.";
  };
  recognition.onend = () => { listening = false; $("micBtn").classList.remove("listening"); };
  try {
    recognition.start();
    listening = true;
    $("micBtn").classList.add("listening");
    $("heard").textContent = "🎤 Listening… spell the word letter by letter, then say “submit”.";
  } catch (e) { /* already started */ }
};
$("clearBtn").onclick = () => { $("answer").value = ""; $("heard").textContent = ""; if (answerMode === "type") $("answer").focus(); };

function startRun(words, isPractice, runInfo) {
  practiceMode = isPractice;
  run = runInfo;
  queue = shuffle(words); idx = 0; results = [];
  show("quiz");
  $("who").textContent = "🐝 " + me.account.name + " · " + run.label;
  setAnswerMode(answerMode);
  showWord();
}
$("begin").onclick = async () => {
  const btn = $("begin"); btn.disabled = true; btn.textContent = "Loading recordings… 🎧";
  const key = practiceKey();
  await loadAudioFor(key);
  btn.disabled = false; btn.textContent = "▶ Start spelling";
  const words = practiceModeKind === "bee" ? SETS.bees[pick]
    : pick === "grade8" ? SETS.quarters[quarterPick] : SETS.grades[pick];
  startRun(words, false, {
    kind: practiceModeKind, key, label: label(key),
    showClue: practiceModeKind === "grade"   // bee practice: no definition/POS
  });
};
$("practiceMissed").onclick = async () => {
  const list = missedList(); if (!list.length) return;
  const byWord = {};
  Object.values(SETS.grades).flat().forEach(w => { byWord[w.word.toLowerCase()] = w; });
  const words = list.map(m => byWord[m.word.toLowerCase()]).filter(Boolean);
  await Promise.all([...new Set(words.map(w => w.srcGrade))].map(loadAudioFile));
  startRun(words, true, { kind: "dict", key: "dict", label: "Wrong-words practice", showClue: true });
};
$("quitBtn").onclick = () => { clearTimeout(advanceTimer); stopListening(); audio.pause(); showHome(); };

function showWord() {
  locked = false;
  const w = queue[idx];
  $("prog").textContent = `Word ${idx + 1} / ${queue.length}`;
  $("fill").style.width = (idx / queue.length * 100) + "%";
  $("clue").innerHTML = run.showClue
    ? `<span class="pos">${esc(w.pos)}</span><p class="def">${esc(w.def)}</p>`
    : `<p class="beeclue">🏆 ${esc(run.label)} — listen carefully, then spell it.</p>`;
  $("feedback").innerHTML = ""; $("feedback").className = "feedback";
  const ans = $("answer");
  ans.value = ""; ans.disabled = false; ans.className = "";
  $("heard").textContent = answerMode === "voice"
    ? "Tap the mic, then spell the word out loud, letter by letter." : "";
  $("submitBtn").disabled = false; $("submitBtn").textContent = "Submit spelling ✓";
  wordStart = performance.now();
  if (answerMode === "type") ans.focus();
  play();
}
function play() { const w = queue[idx]; if (w) playWord(w); }
$("spk").onclick = () => { play(); if (answerMode === "type") $("answer").focus(); };
$("answer").addEventListener("keydown", e => { if (e.key === "Enter") submitSpelling(); });
$("submitBtn").onclick = () => submitSpelling();

function submitSpelling() {
  if (locked) { clearTimeout(advanceTimer); next(); return; }  // Enter/click skips the feedback pause
  const guess = $("answer").value.trim();
  if (!guess) {
    const ans = $("answer");
    ans.classList.remove("shake"); void ans.offsetWidth; ans.classList.add("shake");
    if (answerMode === "type") ans.focus();
    return;
  }
  stopListening();
  locked = true;
  const w = queue[idx];
  const secs = (performance.now() - wordStart) / 1000;
  const ok = L.isCorrect(guess, w);   // capitalization silently required for capitalized words
  results.push({ word: w.word, pos: w.pos, def: w.def, guess, ok, secs, grade: w.srcGrade });
  if (practiceMode && ok) L.removeMissed(store, me.key, w.word);
  $("fill").style.width = ((idx + 1) / queue.length * 100) + "%";
  const fb = $("feedback"), card = $("quiz"), ans = $("answer");
  ans.disabled = true;
  ans.className = ok ? "right" : "wrong";
  $("submitBtn").textContent = idx + 1 < queue.length ? "Next word →" : "See results →";
  if (ok) {
    fb.innerHTML = `<span class="pill">✅ Correct!</span>`;
    fb.className = "feedback good";
    card.classList.remove("bounce"); void card.offsetWidth; card.classList.add("bounce");
    advanceTimer = setTimeout(next, 1050);
  } else {
    fb.innerHTML = `<span class="pill">❌ Not quite — the correct spelling is <b>${esc(w.word)}</b></span>`;
    fb.className = "feedback bad";
    card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
    advanceTimer = setTimeout(next, 3200);
  }
  $("submitBtn").focus();
}
function next() { idx++; if (idx < queue.length) showWord(); else finish(); }

function finish() {
  stopListening();
  audio.pause();
  const correct = results.filter(r => r.ok).length, total = results.length;
  const acc = total ? Math.round(correct / total * 100) : 0;
  const totalSecs = results.reduce((a, r) => a + r.secs, 0), avg = total ? totalSecs / total : 0;
  let scoreLine = "";
  if (!practiceMode) {
    const acct = L.recordRun(store, me.key, run.key, results);
    refreshMe();
    scoreLine = `<p class="scorebig">⭐ +${correct} added to your score — total <b>${acct.totalScore}</b></p>`;
  } else {
    scoreLine = `<p class="center">Wrong-words practice — score unchanged. ${missedList().length} word(s) still in your list.</p>`;
  }
  const missed = results.filter(r => !r.ok);
  const title = acc === 100 ? "👑 PERFECT SCORE!" : acc >= 90 ? "🏆 Spelling Champion!" : acc >= 70 ? "🚀 Great job!" : "🐝 Keep practicing!";
  $("done").innerHTML = `<div class="resulttitle">${title}</div>
  <p class="center" style="color:var(--muted);font-weight:800">${esc(me.account.name)} · ${esc(run.label)}</p>
  <div class="stats"><div class="stat"><b>${correct}/${total}</b><span>Correct</span></div>
  <div class="stat"><b>${acc}%</b><span>Accuracy</span></div>
  <div class="stat"><b>${avg.toFixed(1)}s</b><span>Average time</span></div>
  <div class="stat"><b>${Math.floor(totalSecs / 60)}m ${Math.round(totalSecs % 60)}s</b><span>Total time</span></div></div>
  ${scoreLine}
  ${missed.length ? `<h3>${practiceMode ? "Still to practice" : "Added to your wrong words"} 📖</h3><ul class="missed">${missed.map(r =>
    `<li><b>${esc(r.word)}</b> — ${esc(r.def)} <span class="small">(you answered: ${esc(r.guess)})</span></li>`).join("")}</ul>`
    : "<p class='center' style='font-size:21px;font-weight:800'>You spelled every single word correctly! 🎉</p>"}
  <div>${boardHTML()}</div>
  <button class="btn" id="againBtn">Play again 🔁</button>
  <button class="btn ghost" id="homeBtn">🏠 Practice home</button>
  <button class="btn ghost" id="landingBtn">🚀 Main menu</button>`;
  show("done");
  $("againBtn").onclick = () => practiceMode ? $("practiceMissed").click() : $("begin").click();
  $("homeBtn").onclick = showHome;
  $("landingBtn").onclick = () => show("landing");
  if (acc >= 70) confetti();
}

function confetti() {
  const c = $("confetti"), x = c.getContext("2d");
  c.width = innerWidth; c.height = innerHeight;
  const cols = ["#37e0ff", "#8b7bff", "#ff7ad9", "#ffd94d", "#3dffb0"];
  const ps = Array.from({ length: 190 }, () => ({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * .5,
    w: 6 + Math.random() * 8, h: 8 + Math.random() * 10, vy: 2 + Math.random() * 4, vx: -2 + Math.random() * 4,
    r: Math.random() * Math.PI, vr: -.1 + Math.random() * .2, col: cols[Math.floor(Math.random() * cols.length)] }));
  let t = 0;
  (function frame() { x.clearRect(0, 0, c.width, c.height);
    ps.forEach(p => { p.y += p.vy; p.x += p.vx; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r);
      x.fillStyle = p.col; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore(); });
    if (++t < 240) requestAnimationFrame(frame); else x.clearRect(0, 0, c.width, c.height);
  })();
}

/* ---------- Boot: landing with Practice / Word List ---------- */
(function boot() {
  if (!L || typeof WORDS === "undefined") { document.body.insertAdjacentHTML("beforeend",
    '<p style="text-align:center;font-weight:900;padding:20px">⚠️ The app files didn’t load. Please refresh the page.</p>'); return; }
  const cur = L.currentAccount(store);
  if (cur) me = cur;
  show("landing");
})();
