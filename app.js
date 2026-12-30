"use strict";
const $ = id => document.getElementById(id);
const L = window.BeeLogic;
const GRADES = [["grade6","6th","Grade"],["grade7","7th","Grade"],["grade8a","8th","Grade A"],["grade8b","8th","Grade B"]];
const V = "?v=20261229f";
const AUDIO_FILE = { grade6:"audio-grade6.js"+V, grade7:"audio-grade7.js"+V, grade8a:"audio-grade8a.js"+V, grade8b:"audio-grade8b.js"+V };
// store can throw (blocked cookies / some webviews) — that used to
// kill every button. Fall back to in-memory storage so the app still runs.
const store = (() => { try { const t="__bee_test__"; localStorage.setItem(t,"1"); localStorage.removeItem(t); return localStorage; }
  catch(e){ const m={}; return { getItem:k=>k in m?m[k]:null, setItem:(k,v)=>{m[k]=String(v)}, removeItem:k=>{delete m[k]} }; } })();
const label = g => { const x = GRADES.find(v => v[0] === g); return x ? x[1] + " " + x[2] : g; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const shuffle = a => { a=[...a]; for (let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; };

let grade = "grade6", me = null;               // {account,key}
let queue = [], idx = 0, results = [], wordStart = 0, locked = false, practiceMode = false;
let advanceTimer = null;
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
  $("authTitle").textContent = m === "create" ? "Create your account" : "Welcome back";
  $("authBtn").textContent = m === "create" ? "Create account & play ▶" : "Log in & play ▶";
  $("password").autocomplete = m === "create" ? "new-password" : "current-password";
  $("authErr").textContent = "";
}
$("tabCreate").onclick = () => setAuthMode("create");
$("tabLogin").onclick = () => setAuthMode("login");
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
$("logout").onclick = () => { L.logout(store); me = null; show("auth"); $("username").focus(); };

function show(id) {
  ["auth","home","dict","wordlist","quiz","done"].forEach(s => $(s).classList.toggle("hide", s !== id));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function refreshMe() { const cur = L.currentAccount(store); if (cur) me = cur; }

/* ---------- Home / leaderboard / dictionary ---------- */
GRADES.forEach(([k, big, small]) => {
  const b = document.createElement("button");
  b.className = "grade" + (k === grade ? " sel" : "");
  b.innerHTML = `<span class="big">${big}</span><span class="small">${small} · 50 words</span>`;
  b.onclick = () => { grade = k; document.querySelectorAll("#grades .grade").forEach(x => x.classList.remove("sel")); b.classList.add("sel"); loadAudioFor(k); };
  $("grades").appendChild(b);
});
function boardHTML() {
  const rows = L.leaderboard(store);
  if (!rows.length) return "";
  if (rows.length < 2) return '<p class="note">🏆 Leaderboard unlocks when at least 2 accounts have played on this browser.</p>';
  const medals = ["🥇","🥈","🥉"];
  const order = [rows[1], rows[0], rows[2]].filter(Boolean);
  const pod = '<div class="podium">' + order.map(r => {
    const rank = rows.indexOf(r);
    const cls = rank === 0 ? "first" : rank === 2 ? "third" : "";
    return `<div class="pod ${cls}"><div class="medal">${medals[rank]||""}</div><div class="pname">${esc(r.name)}</div><div class="pscore">⭐ ${r.totalScore}</div><div class="small">${r.accuracy}% accuracy</div></div>`;
  }).join("") + "</div>";
  return `<div class="boardtitle">🏆 Leaderboard</div>${pod}
  <table><thead><tr><th>#</th><th>Player</th><th>⭐ Score</th><th>Accuracy</th><th>Best run</th><th>Runs</th></tr></thead><tbody>
  ${rows.map((r,i)=>`<tr${me&&r.name.toLowerCase()===me.key?' class="me"':""}><td>${medals[i]||i+1}</td><td>${esc(r.name)}</td><td>${r.totalScore}</td><td>${r.accuracy}%</td><td>${r.best}/50</td><td>${r.runs}</td></tr>`).join("")}</tbody></table>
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
    `<div class="dictword"><span class="w">${esc(m.word)}</span><span class="pos">${esc(m.pos)}</span><span class="countpill">missed ×${m.count}</span>
     <div style="margin-top:8px">${esc(m.def)}</div>
     <div class="small" style="margin-top:5px">${label(m.grade)}${m.lastGuess ? ` · last time you typed: ${esc(m.lastGuess)}` : ""}</div></div>`).join("")
    : '<p class="center" style="font-size:20px;padding:22px 0">🎉 Empty! You haven’t missed any words yet.</p>';
  $("practiceMissed").disabled = !list.length;
  show("dict");
};
$("dictBack").onclick = showHome;

/* ---------- Word list (no account needed) ---------- */
let listGrade = "grade6", listReturn = "auth", playingBtn = null;
GRADES.forEach(([k, big, small]) => {
  const b = document.createElement("button");
  b.className = "grade" + (k === listGrade ? " sel" : "");
  b.innerHTML = `<span class="big">${big}</span><span class="small">${small} · 50 words</span>`;
  b.onclick = () => { listGrade = k;
    document.querySelectorAll("#listGrades .grade").forEach(x => x.classList.remove("sel"));
    b.classList.add("sel"); renderWordList(); };
  $("listGrades").appendChild(b);
});
async function renderWordList() {
  const g = listGrade, words = WORDS[g] || [];
  $("listStatus").textContent = `Loading ${label(g)} recordings… 🎧`;
  $("listWords").innerHTML = words.map((w, i) =>
    `<li class="wordrow"><span class="num">${i + 1}</span><span class="w">${esc(w.word)}</span>` +
    `<button class="playbtn" data-i="${i}" title="Hear ${esc(w.word)}" aria-label="Hear ${esc(w.word)}">▶</button></li>`).join("");
  await loadAudioFor(g); // lazy-load only this grade's recordings
  if (g === listGrade) $("listStatus").textContent = `${label(g)} · ${words.length} words`;
}
function stopPlayingBtn() { if (playingBtn) { playingBtn.classList.remove("playing"); playingBtn.textContent = "▶"; playingBtn = null; } }
$("listWords").addEventListener("click", e => {
  const btn = e.target.closest(".playbtn"); if (!btn) return;
  const w = (WORDS[listGrade] || [])[Number(btn.dataset.i)]; if (!w) return;
  audio.pause(); stopPlayingBtn();
  playingBtn = btn; btn.classList.add("playing"); btn.textContent = "🔊";
  audio.onended = stopPlayingBtn;
  audio.src = (window.AUDIO_DATA && window.AUDIO_DATA[w.audio]) || w.audio;
  audio.currentTime = 0;
  audio.play().catch(() => { stopPlayingBtn();
    try { const u = new SpeechSynthesisUtterance(w.word); u.lang = "en-US"; u.rate = .85;
      speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (err) {} });
});
function openWordList(from) { listReturn = from; show("wordlist"); renderWordList(); }
$("openWordList").onclick = () => openWordList("auth");
$("openWordListHome").onclick = () => openWordList("home");
$("wordListBack").onclick = () => { audio.pause(); stopPlayingBtn();
  if (listReturn === "home" && me) showHome(); else show("auth"); };

/* ---------- Quiz (typing) ---------- */
function startRun(words, isPractice) {
  practiceMode = isPractice;
  queue = shuffle(words); idx = 0; results = [];
  show("quiz");
  $("who").textContent = "🐝 " + me.account.name + " · " + (isPractice ? "Dictionary practice" : label(grade));
  showWord();
}
$("begin").onclick = async () => {
  const btn = $("begin"); btn.disabled = true; btn.textContent = "Loading recordings… 🎧";
  await loadAudioFor(grade);
  btn.disabled = false; btn.textContent = "▶ Start spelling";
  startRun(WORDS[grade], false);
};
$("practiceMissed").onclick = async () => {
  const list = missedList(); if (!list.length) return;
  const byWord = {};
  Object.values(WORDS).flat().forEach(w => { byWord[w.word.toLowerCase()] = w; });
  const words = list.map(m => byWord[m.word.toLowerCase()]).filter(Boolean);
  await Promise.all([...new Set(list.map(m => m.grade))].map(loadAudioFor));
  startRun(words, true);
};
$("quitBtn").onclick = () => { clearTimeout(advanceTimer); audio.pause(); showHome(); };

function showWord() {
  locked = false;
  const w = queue[idx];
  $("prog").textContent = `Word ${idx+1} / ${queue.length}`;
  $("fill").style.width = (idx / queue.length * 100) + "%";
  $("pos").textContent = w.pos; $("def").textContent = w.def;
  $("feedback").innerHTML = ""; $("feedback").className = "feedback";
  const ans = $("answer");
  ans.value = ""; ans.disabled = false; ans.className = "";
  $("submitBtn").disabled = false; $("submitBtn").textContent = "Submit spelling ✓";
  wordStart = performance.now();
  ans.focus();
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
$("spk").onclick = () => { play(); $("answer").focus(); };
$("answer").addEventListener("keydown", e => { if (e.key === "Enter") submitSpelling(); });
$("submitBtn").onclick = () => submitSpelling();

function submitSpelling() {
  if (locked) { clearTimeout(advanceTimer); next(); return; }  // Enter/click skips the feedback pause
  const guess = $("answer").value.trim();
  if (!guess) {
    const ans = $("answer");
    ans.classList.remove("shake"); void ans.offsetWidth; ans.classList.add("shake");
    ans.focus(); return;
  }
  locked = true;
  const w = queue[idx];
  const secs = (performance.now() - wordStart) / 1000;
  const ok = L.isCorrect(guess, w);
  results.push({ word: w.word, pos: w.pos, def: w.def, guess, ok, secs });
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
  audio.pause();
  const correct = results.filter(r => r.ok).length, total = results.length;
  const acc = total ? Math.round(correct / total * 100) : 0;
  const totalSecs = results.reduce((a, r) => a + r.secs, 0), avg = total ? totalSecs / total : 0;
  let scoreLine = "";
  if (!practiceMode) {
    const acct = L.recordRun(store, me.key, grade, results);
    refreshMe();
    scoreLine = `<p class="scorebig">⭐ +${correct} added to your score — total <b>${acct.totalScore}</b></p>`;
  } else {
    scoreLine = `<p class="center">Dictionary practice — score unchanged. ${missedList().length} word(s) still in your dictionary.</p>`;
  }
  const missed = results.filter(r => !r.ok);
  const title = acc === 100 ? "👑 PERFECT SCORE!" : acc >= 90 ? "🏆 Spelling Champion!" : acc >= 70 ? "🔥 Great job!" : "🐝 Keep practicing!";
  $("done").innerHTML = `<div class="resulttitle">${title}</div>
  <p class="center" style="color:var(--muted);font-weight:800">${esc(me.account.name)} · ${practiceMode ? "Dictionary practice" : label(grade)}</p>
  <div class="stats"><div class="stat"><b>${correct}/${total}</b><span>Correct</span></div>
  <div class="stat"><b>${acc}%</b><span>Accuracy</span></div>
  <div class="stat"><b>${avg.toFixed(1)}s</b><span>Average time</span></div>
  <div class="stat"><b>${Math.floor(totalSecs/60)}m ${Math.round(totalSecs%60)}s</b><span>Total time</span></div></div>
  ${scoreLine}
  ${missed.length ? `<h3>Added to your dictionary 📖</h3><ul class="missed">${missed.map(r =>
    `<li><b>${esc(r.word)}</b> — ${esc(r.def)} <span class="small">(you typed: ${esc(r.guess)})</span></li>`).join("")}</ul>`
    : "<p class='center' style='font-size:21px;font-weight:800'>You spelled every single word correctly! 🎉</p>"}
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
  const cols = ["#ff5d47","#00b8a9","#6c5ce7","#ffc531","#ff8fab"];
  const ps = Array.from({length:190}, () => ({x:Math.random()*c.width,y:-20-Math.random()*c.height*.5,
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
  if (!L || typeof WORDS === "undefined") { document.body.insertAdjacentHTML("beforeend",
    '<p style="text-align:center;font-weight:900;padding:20px">⚠️ The app files didn’t load. Please refresh the page.</p>'); return; }
  const cur = L.currentAccount(store);
  if (cur) { me = cur; showHome(); }
  else { show("auth"); $("username").focus(); }
})();
