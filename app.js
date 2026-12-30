"use strict";
const $ = id => document.getElementById(id);
const L = window.BeeLogic;
const GRADES = [["grade6","6th Grade"],["grade7","7th Grade"],["grade8a","8th Grade A"],["grade8b","8th Grade B"]];
const AUDIO_FILE = { grade6:"audio-grade6.js", grade7:"audio-grade7.js", grade8a:"audio-grade8a.js", grade8b:"audio-grade8b.js" };
const label = g => (GRADES.find(x => x[0] === g) || [])[1] || g;
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const shuffle = a => { a=[...a]; for (let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; };

let grade = "grade6", me = null;               // {account,key}
let queue = [], idx = 0, results = [], wordStart = 0, locked = false, practiceMode = false;
let audio = new Audio();
const loadedAudio = new Set();
function loadAudioFor(g) {
  if (loadedAudio.has(g)) return Promise.resolve();
  return new Promise(resolve => {
    const s = document.createElement("script");
    s.src = AUDIO_FILE[g]; s.async = true;
    s.onload = () => { loadedAudio.add(g); resolve(); };
    s.onerror = () => resolve();               // speechSynthesis fallback covers it
    document.head.appendChild(s);
  });
}

/* ---------- Auth ---------- */
let authMode = "create";
function setAuthMode(m) {
  authMode = m;
  $("tabCreate").classList.toggle("sel", m === "create");
  $("tabLogin").classList.toggle("sel", m === "login");
  $("authBtn").textContent = m === "create" ? "Create account & play ▶" : "Log in & play ▶";
  $("password").autocomplete = m === "create" ? "new-password" : "current-password";
  $("authErr").textContent = "";
}
$("tabCreate").onclick = () => setAuthMode("create");
$("tabLogin").onclick = () => setAuthMode("login");
function doAuth() {
  const name = $("username").value, pass = $("password").value;
  const res = authMode === "create"
    ? L.createAccount(localStorage, name, pass)
    : L.login(localStorage, name, pass);
  if (res.error) { $("authErr").textContent = res.error; return; }
  me = res; $("password").value = ""; showHome();
}
$("authBtn").onclick = doAuth;
$("password").addEventListener("keydown", e => { if (e.key === "Enter") doAuth(); });
$("username").addEventListener("keydown", e => { if (e.key === "Enter") $("password").focus(); });
$("logout").onclick = () => { L.logout(localStorage); me = null; show("auth"); };

function show(id) {
  ["auth","home","dict","quiz","done"].forEach(s => $(s).classList.toggle("hide", s !== id));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function refreshMe() { const cur = L.currentAccount(localStorage); if (cur) me = cur; }

/* ---------- Home / leaderboard / dictionary ---------- */
GRADES.forEach(([k, text]) => {
  const b = document.createElement("button");
  b.className = "grade" + (k === grade ? " sel" : ""); b.textContent = text;
  b.onclick = () => { grade = k; document.querySelectorAll(".grade").forEach(x => x.classList.remove("sel")); b.classList.add("sel"); loadAudioFor(k); };
  $("grades").appendChild(b);
});
function boardHTML() {
  const rows = L.leaderboard(localStorage);
  if (!rows.length) return "";
  if (rows.length < 2) return '<p class="note">🏆 Leaderboard unlocks when at least 2 accounts have played on this browser.</p>';
  const medals = ["🥇","🥈","🥉"];
  const order = [rows[1], rows[0], rows[2]].filter(Boolean);
  const pod = '<div class="podium">' + order.map(r => {
    const rank = rows.indexOf(r);
    return `<div class="pod ${rank===0?"first":""}"><div class="medal">${medals[rank]||""}</div><b>${esc(r.name)}</b><div>⭐ ${r.totalScore}</div><div class="small">${r.accuracy}% accuracy</div></div>`;
  }).join("") + "</div>";
  return `<h2 style="text-align:center">🏆 Leaderboard</h2>${pod}
  <table><tr><th>#</th><th>Player</th><th>⭐ Score</th><th>Accuracy</th><th>Best run</th><th>Runs</th></tr>
  ${rows.map((r,i)=>`<tr${me&&r.name.toLowerCase()===me.key?' style="color:#fde68a;font-weight:800"':""}><td>${medals[i]||i+1}</td><td>${esc(r.name)}</td><td>${r.totalScore}</td><td>${r.accuracy}%</td><td>${r.best}/50</td><td>${r.runs}</td></tr>`).join("")}</table>
  <p class="note">Score = total words spelled correctly across all runs. Every correct word adds ⭐1.</p>`;
}
function missedList() {
  refreshMe();
  return Object.values(me.account.missed || {}).sort((a,b) => b.count - a.count || a.word.localeCompare(b.word));
}
function showHome() {
  refreshMe();
  $("helloName").textContent = me.account.name;
  $("totalScore").textContent = me.account.totalScore;
  const n = missedList().length;
  $("dictCount").textContent = n ? `(${n})` : "";
  $("boardHome").innerHTML = boardHTML();
  show("home");
  loadAudioFor(grade); // warm only the selected grade, not all 200 recordings
}
$("openDict").onclick = () => {
  const list = missedList();
  $("dictList").innerHTML = list.length ? list.map(m =>
    `<div class="dictword"><b>${esc(m.word)}</b><span class="countpill">missed ×${m.count}</span>
     <div><span class="pos">${esc(m.pos)}</span> <span class="small">${label(m.grade)}</span></div>
     <div style="margin-top:6px">${esc(m.def)}</div>
     ${m.lastGuess ? `<div class="small">Last time you spelled: ${esc(m.lastGuess)}</div>` : ""}</div>`).join("")
    : '<p style="text-align:center;font-size:19px">🎉 Empty! You haven’t missed any words yet.</p>';
  $("practiceMissed").disabled = !list.length;
  show("dict");
};
$("dictBack").onclick = showHome;

/* ---------- Quiz ---------- */
async function startRun(words, isPractice) {
  practiceMode = isPractice;
  queue = shuffle(words); idx = 0; results = [];
  show("quiz");
  $("who").textContent = "🐝 " + me.account.name + " · " + (isPractice ? "Dictionary practice" : label(grade));
  showWord();
}
$("begin").onclick = async () => {
  const btn = $("begin"); btn.disabled = true; btn.textContent = "Loading recordings… 🎧";
  await loadAudioFor(grade);
  btn.disabled = false; btn.textContent = "🎤 Start spelling out loud ▶";
  startRun(WORDS[grade], false);
};
$("practiceMissed").onclick = async () => {
  const list = missedList(); if (!list.length) return;
  const byWord = {};
  Object.values(WORDS).flat().forEach(w => { byWord[w.word.toLowerCase()] = w; });
  const words = list.map(m => byWord[m.word.toLowerCase()]).filter(Boolean);
  const gradesNeeded = [...new Set(list.map(m => m.grade))];
  await Promise.all(gradesNeeded.map(loadAudioFor));
  startRun(words, true);
};

function showWord() {
  locked = false;
  const w = queue[idx];
  $("prog").textContent = `Word ${idx+1} / ${queue.length}`;
  $("fill").style.width = (idx / queue.length * 100) + "%";
  $("pos").textContent = w.pos; $("def").textContent = w.def;
  $("feedback").textContent = ""; $("feedback").className = "feedback";
  clearSpelling();
  setMicStatus(micSupported()
    ? "Tap the mic and spell the word out loud, letter by letter."
    : "🎤 Voice spelling needs Chrome or Edge — this browser can’t hear you. Open this page in Chrome/Edge to play.");
  wordStart = performance.now();
  play();
}
function play() {
  const w = queue[idx]; if (!w) return;
  audio.pause();
  audio.src = (window.AUDIO_DATA && window.AUDIO_DATA[w.audio]) || w.audio;
  audio.currentTime = 0;
  audio.play().catch(() => {
    try { const u = new SpeechSynthesisUtterance(w.word); u.lang = "en-US"; u.rate = .85;
      speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {}
  });
}
$("spk").onclick = play;

/* ---------- Voice spelling (no typing) ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const micSupported = () => !!SR;
let recog = null, listening = false, wantListening = false;
let finalTranscript = "", interimTranscript = "", heardLetters = "";

function setMicStatus(t) { $("micStatus").textContent = t; }
function renderTiles() {
  const letters = heardLetters;
  $("tiles").innerHTML = letters
    ? [...letters].map(ch => `<span class="tile">${ch === " " ? "␣" : esc(ch)}</span>`).join("")
    : '<span class="tile empty">?</span><span class="tile empty">?</span><span class="tile empty">?</span>';
  const heard = (finalTranscript + " " + interimTranscript).trim();
  $("heard").textContent = heard ? "Heard: “" + heard + "”" : "";
}
function clearSpelling() {
  finalTranscript = ""; interimTranscript = ""; heardLetters = ""; renderTiles();
}
function applyTranscript() {
  const parsed = L.parseSpoken(finalTranscript + " " + interimTranscript);
  if (parsed.command === "clear" && !parsed.letters) {
    clearSpelling(); setMicStatus("Cleared! Spell it again 🎤"); return;
  }
  if (parsed.command === "repeat" && !parsed.letters) { play(); return; }
  heardLetters = parsed.letters;
  renderTiles();
  if (parsed.command === "submit") submitSpelling();
}
function startListening() {
  if (!micSupported()) {
    setMicStatus("🎤 This browser can’t do voice spelling. Please open Flame Spelling Bee in Chrome or Edge.");
    return;
  }
  if (listening) { stopListening(); return; }
  recog = new SR();
  recog.lang = "en-US"; recog.continuous = true; recog.interimResults = true; recog.maxAlternatives = 1;
  wantListening = true;
  recog.onstart = () => { listening = true; $("mic").classList.add("listening");
    setMicStatus("🔴 Listening… spell it letter by letter, then say “submit”."); };
  recog.onresult = e => {
    interimTranscript = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) finalTranscript += " " + t;
      else interimTranscript += t;
    }
    applyTranscript();
  };
  recog.onerror = e => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") {
      wantListening = false;
      setMicStatus("🚫 Mic blocked. Allow microphone access for this site, then tap the mic again.");
    } else if (e.error === "no-speech") {
      setMicStatus("🤔 I didn’t hear anything — tap the mic and spell it out loud.");
    } else if (e.error !== "aborted") {
      setMicStatus("🎤 Mic hiccup (" + e.error + ") — tap the mic to try again.");
    }
  };
  recog.onend = () => {
    listening = false; $("mic").classList.remove("listening");
    if (wantListening && !locked && !$("quiz").classList.contains("hide")) {
      try { recog.start(); } catch (e) { /* already running */ }
    } else if (!locked) {
      setMicStatus(heardLetters
        ? "Tap Submit, say “submit”, or tap the mic to keep spelling."
        : "Tap the mic and spell the word out loud, letter by letter.");
    }
  };
  try { recog.start(); } catch (e) { setMicStatus("🎤 Couldn’t start the mic — tap it again."); }
}
function stopListening() {
  wantListening = false;
  if (recog && listening) { try { recog.stop(); } catch (e) {} }
  $("mic").classList.remove("listening");
}
$("mic").onclick = () => { if (!locked) startListening(); };
$("clearBtn").onclick = () => { if (!locked) { clearSpelling(); setMicStatus("Cleared! Tap the mic and spell it again 🎤"); } };
$("submitBtn").onclick = () => submitSpelling();

function submitSpelling() {
  if (locked) return;
  const guess = heardLetters.trim();
  if (!guess) { setMicStatus("🎤 Spell it out loud first — tap the mic and say each letter."); return; }
  locked = true; stopListening();
  const w = queue[idx];
  const secs = (performance.now() - wordStart) / 1000;
  const ok = L.isCorrect(guess, w);
  results.push({ word: w.word, pos: w.pos, def: w.def, guess, ok, secs });
  if (practiceMode && ok) L.removeMissed(localStorage, me.key, w.word);
  const fb = $("feedback"), card = $("quiz");
  if (ok) {
    fb.innerHTML = "✅ Correct!"; fb.className = "feedback good";
    card.classList.remove("bounce"); void card.offsetWidth; card.classList.add("bounce");
    setTimeout(next, 1000);
  } else {
    fb.innerHTML = `❌ Not quite. The correct spelling is <b>${esc(w.word)}</b>`;
    fb.className = "feedback bad";
    card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
    setTimeout(next, 3000);
  }
}
function next() { idx++; if (idx < queue.length) showWord(); else finish(); }

function finish() {
  stopListening();
  const correct = results.filter(r => r.ok).length, total = results.length;
  const acc = total ? Math.round(correct / total * 100) : 0;
  const totalSecs = results.reduce((a, r) => a + r.secs, 0), avg = total ? totalSecs / total : 0;
  let scoreLine = "";
  if (!practiceMode) {
    const acct = L.recordRun(localStorage, me.key, grade, results);
    refreshMe();
    scoreLine = `<p style="text-align:center;font-size:19px">⭐ +${correct} added to your score — total <b>${acct.totalScore}</b></p>`;
  } else {
    scoreLine = `<p style="text-align:center">Dictionary practice — score unchanged. ${missedList().length} word(s) still in your dictionary.</p>`;
  }
  const missed = results.filter(r => !r.ok);
  const title = acc === 100 ? "👑 PERFECT SCORE!" : acc >= 90 ? "🏆 Spelling Champion!" : acc >= 70 ? "🔥 Great job!" : "🐝 Keep practicing!";
  $("done").innerHTML = `<h2 style="text-align:center;font-size:36px;margin:4px">${title}</h2>
  <p style="text-align:center">${esc(me.account.name)} · ${practiceMode ? "Dictionary practice" : label(grade)}</p>
  <div class="stats"><div class="stat"><b>${correct}/${total}</b>Correct</div>
  <div class="stat"><b>${acc}%</b>Accuracy</div>
  <div class="stat"><b>${avg.toFixed(1)}s</b>Average time</div>
  <div class="stat"><b>${Math.floor(totalSecs/60)}m ${Math.round(totalSecs%60)}s</b>Total time</div></div>
  ${scoreLine}
  ${missed.length ? `<h3>Added to your dictionary 📖</h3><ul class="missed">${missed.map(r =>
    `<li><b>${esc(r.word)}</b> — ${esc(r.def)} <span class="small">(you spelled: ${esc(r.guess)})</span></li>`).join("")}</ul>`
    : "<p style='text-align:center;font-size:20px'>You spelled every single word correctly! 🎉</p>"}
  <div>${boardHTML()}</div>
  <button class="btn" id="againBtn">Play again 🔁</button>
  <button class="btn ghost" id="homeBtn">🏠 Home</button>`;
  show("done");
  $("againBtn").onclick = () => practiceMode ? $("practiceMissed").click() : $("begin").click();
  $("homeBtn").onclick = showHome;
  if (acc >= 70) confetti();
}

function confetti() {
  const c = $("confetti"), x = c.getContext("2d");
  c.width = innerWidth; c.height = innerHeight;
  const cols = ["#fbbf24","#f97316","#ef4444","#fde68a","#fff"];
  const ps = Array.from({length:180}, () => ({x:Math.random()*c.width,y:-20-Math.random()*c.height*.5,
    w:6+Math.random()*8,h:8+Math.random()*10,vy:2+Math.random()*4,vx:-2+Math.random()*4,
    r:Math.random()*Math.PI,vr:-.1+Math.random()*.2,col:cols[Math.floor(Math.random()*cols.length)]}));
  let t = 0;
  (function frame(){ x.clearRect(0,0,c.width,c.height);
    ps.forEach(p => { p.y+=p.vy; p.x+=p.vx; p.r+=p.vr; x.save(); x.translate(p.x,p.y); x.rotate(p.r);
      x.fillStyle=p.col; x.fillRect(-p.w/2,-p.h/2,p.w,p.h); x.restore(); });
    if (++t < 240) requestAnimationFrame(frame); else x.clearRect(0,0,c.width,c.height);
  })();
}

/* ---------- Boot: account required ---------- */
(function boot() {
  const cur = L.currentAccount(localStorage);
  if (cur) { me = cur; showHome(); }
  else show("auth");
  renderTiles();
})();
