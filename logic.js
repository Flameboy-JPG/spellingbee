// Pure logic for Flame Spelling Bee: spoken-letter parsing + local accounts.
// Works in browser (window.BeeLogic) and Node (module.exports) for tests.
(function (root) {
  "use strict";
  var LETTER_WORDS = {
    a:"a", ay:"a", aye:"a", eh:"a",
    b:"b", bee:"b", be:"b",
    c:"c", cee:"c", see:"c", sea:"c",
    d:"d", dee:"d",
    e:"e", ee:"e",
    f:"f", ef:"f", eff:"f",
    g:"g", gee:"g",
    h:"h", aitch:"h", haitch:"h",
    i:"i", eye:"i",
    j:"j", jay:"j",
    k:"k", kay:"k",
    l:"l", el:"l", ell:"l",
    m:"m", em:"m",
    n:"n", en:"n",
    o:"o", oh:"o", owe:"o",
    p:"p", pee:"p", pea:"p",
    q:"q", cue:"q", queue:"q",
    r:"r", ar:"r", are:"r",
    s:"s", ess:"s",
    t:"t", tee:"t", tea:"t",
    u:"u", you:"u", yoo:"u",
    v:"v", vee:"v",
    w:"w", "double-u":"w", doubleyou:"w",
    x:"x", ex:"x",
    y:"y", why:"y",
    z:"z", zee:"z", zed:"z",
    // NATO alphabet
    alpha:"a", alfa:"a", bravo:"b", charlie:"c", delta:"d", echo:"e",
    foxtrot:"f", golf:"g", hotel:"h", india:"i", juliett:"j", juliet:"j",
    kilo:"k", lima:"l", mike:"m", november:"n", oscar:"o", papa:"p",
    quebec:"q", romeo:"r", sierra:"s", tango:"t", uniform:"u",
    victor:"v", whiskey:"w", whisky:"w", xray:"x", "x-ray":"x",
    yankee:"y", zulu:"z"
  };
  var COMMANDS = { submit:1, done:1, finished:1, enter:1, check:1, "that's it":1, "thats it":1 };
  var IGNORED = { lowercase:1, letter:1, letters:1, spell:1, spelling:1, the:1, word:1, is:1, and:1, then:1, um:1, uh:1 };

  // Parse a speech transcript into spelled letters.
  // Handles "a b c", "ay bee cee", NATO, "double l", hyphens ("s-e-l-f"),
  // "hyphen"/"dash" -> "-", "space" -> " ", and voice commands.
  // Returns { letters, command } where command is "submit"|"clear"|"repeat"|null.
  function parseSpoken(transcript) {
    var raw = String(transcript || "").toLowerCase().trim();
    var command = null;
    // Whole-utterance commands first
    var cleaned = raw.replace(/[.!?]+$/g, "").trim();
    if (COMMANDS[cleaned]) return { letters: "", command: "submit" };
    if (cleaned === "clear" || cleaned === "start over" || cleaned === "restart" || cleaned === "delete") {
      return { letters: "", command: "clear" };
    }
    if (cleaned === "repeat" || cleaned === "say it again" || cleaned === "hear it again") {
      return { letters: "", command: "repeat" };
    }
    // Trailing command, e.g. "s o r c e r e s s submit"
    var tokens = raw.replace(/[.,!?;:"]/g, " ").split(/\s+/).filter(Boolean);
    if (tokens.length > 1 && COMMANDS[tokens[tokens.length - 1]]) {
      command = "submit";
      tokens = tokens.slice(0, -1);
    }
    var out = "", capNext = false;
    for (var i = 0; i < tokens.length; i++) {
      var tok = tokens[i];
      if (tok === "capital" || tok === "uppercase" || tok === "big") { capNext = true; continue; }
      if (IGNORED[tok]) continue;
      if (tok === "double" && i + 1 < tokens.length) {
        var nxt = LETTER_WORDS[tokens[i + 1]] || (tokens[i + 1].length === 1 ? tokens[i + 1] : null);
        if (nxt) { out += nxt + nxt; i++; continue; }
      }
      if (tok === "hyphen" || tok === "dash" || tok === "-") { out += "-"; continue; }
      if (tok === "space") { out += " "; continue; }
      if (tok === "apostrophe") { out += "'"; continue; }
      if (LETTER_WORDS[tok]) { out += capNext ? LETTER_WORDS[tok].toUpperCase() : LETTER_WORDS[tok]; capNext = false; continue; }
      // Hyphenated letters: s-e-l-f
      if (/^[a-z](-[a-z])+$/.test(tok)) { out += tok.replace(/-/g, ""); continue; }
      // Single character
      if (/^[a-z]$/.test(tok)) { out += capNext ? tok.toUpperCase() : tok; capNext = false; continue; }
      // Anything else (whole words, filler) is ignored, so saying the
      // word itself instead of spelling it never counts.
    }
    return { letters: out.replace(/\s+/g, " ").trim(), command: command };
  }

  function normalizeAnswer(s) {
    return String(s || "").toLowerCase().trim().replace(/\s+/g, " ");
  }
  function hasCapital(word) { return /[A-Z]/.test(String(word || "")); }
  // Capitalization is REQUIRED for words that are capitalized in the list
  // (Senegal, Polaroid, Sierra Leone...): exact case must match.
  // All-lowercase words accept any case.
  function matchesExact(guess, target) {
    var g = String(guess || "").trim().replace(/\s+/g, " ");
    if (!g) return false;
    if (hasCapital(target)) return g === target;
    return g.toLowerCase() === String(target).toLowerCase();
  }
  function isCorrect(guess, wordObj) {
    if (matchesExact(guess, wordObj.word)) return true;
    return (wordObj.alt || []).some(function (a) { return matchesExact(guess, a); });
  }
  // True when the letters are right but capitalization is wrong.
  function caseOnlyWrong(guess, wordObj) {
    if (isCorrect(guess, wordObj)) return false;
    var g = normalizeAnswer(guess);
    if (g === normalizeAnswer(wordObj.word)) return true;
    return (wordObj.alt || []).some(function (a) { return g === normalizeAnswer(a); });
  }


  // ---- Sets: grades 1-8 (50 each, 8th 100) and bees (150 each) ----
  // One Bee = grades 1+2+3, Two Bee = 4+5+6, Three Bee = 7+8.
  function tag(words, src) {
    return (words || []).map(function (w) {
      var c = {}; for (var k in w) c[k] = w[k]; c.srcGrade = src; return c;
    });
  }
  // Exact printed order from the 2026-2027 School Spelling Bee Study List
  // photos (row by row, page 1 then page 2 per bee). Bee practice and the
  // bee word list follow this order; grade sets keep their own order.
  var SCHOOL_BEE_ORDER = {"one": ["ran", "wind", "leg", "dirt", "rod", "good", "most", "hurt", "shy", "bunny", "down", "steps", "drink", "silly", "sick", "path", "mist", "stars", "truck", "fire", "still", "hello", "bush", "late", "pump", "shell", "yarn", "wings", "sharp", "easy", "body", "house", "rich", "shift", "heart", "tusk", "shoot", "seal", "even", "dive", "claws", "crack", "come", "fine", "winter", "apple", "sound", "mossy", "yellow", "shine", "chips", "beans", "mouth", "spray", "year", "truth", "paper", "rabbit", "feed", "tallest", "inside", "frozen", "speak", "cliffs", "whale", "market", "flock", "crunch", "lizard", "beware", "sparkle", "sweater", "nurse", "wrong", "hopped", "money", "cabin", "darkness", "always", "sprout", "carve", "shadows", "morning", "alive", "earth", "friend", "lovely", "return", "half", "swift", "grandfather", "footprints", "fear", "thirsty", "peer", "gentle", "riddle", "voice", "peach", "pancake", "illness", "lead", "groan", "sloth", "knit", "cloak", "parade", "whistle", "total", "indoors", "trouble", "relax", "finish", "holiday", "safety", "stout", "spiders", "entire", "library", "guide", "hospital", "mustard", "company", "ginger", "narrow", "medium", "pennies", "hiking", "foolish", "afraid", "remember", "result", "charming", "source", "pearls", "tangy", "beasts", "shivering", "barge", "grumpily", "smoothly", "cottage", "humble", "seventy", "dangle", "distance", "breeze", "soared", "frazzled", "bamboo"], "two": ["buttons", "cuddle", "puffy", "tiptoed", "clever", "basement", "burlap", "wetlands", "invite", "butterflies", "kelp", "property", "carefully", "sniffling", "beneath", "tractor", "permit", "awning", "fickle", "relief", "lunar", "boycotting", "molten", "elite", "woven", "proclaim", "thimble", "custody", "granola", "warrior", "rigid", "fierce", "laughter", "salary", "disappear", "hurdler", "lounge", "jovial", "inferior", "December", "duration", "dictionary", "business", "reinstate", "examine", "versus", "lullaby", "opposite", "tissues", "marlin", "Halloween", "compliment", "compromise", "incident", "Japanese", "investment", "bifocals", "cutlery", "chisel", "fundraiser", "geologist", "bellowed", "organism", "quail", "atmosphere", "disappointment", "truant", "pamphlet", "helium", "suggested", "chimpanzees", "desperate", "annoyance", "interruption", "concentrate", "pi\u00f1ata", "territory", "stragglers", "albino", "ridiculous", "monorail", "exploratory", "indigo", "bratwurst", "alphabetical", "integrity", "Oregon", "rebuttal", "prejudice", "solidarity", "calico", "sputnik", "cartridge", "segregation", "tortillas", "civilian", "fertilizer", "apprentice", "synthetic", "Caesar", "glamorous", "salamanders", "suspension", "sorceress", "fictitious", "convertible", "snarkiness", "singularity", "collateral", "initiation", "mascara", "battalion", "precedent", "materialize", "magnesium", "perimeter", "haddock", "optometrist", "meticulous", "cosmodrome", "hypothermia", "schnauzer", "megahertz", "regolith", "arthritis", "persnickety", "insurrection", "pheasants", "pentathlete", "Senegal", "fascism", "duende", "predecessor", "Polaroid", "reservoir", "matrilineal", "conscious", "arnica", "carrion", "glaucoma", "piteously", "adrenaline", "elliptical", "staccato", "iridium", "romerillo", "cemetery", "dachshund", "rendezvous", "Aeolus"], "three": ["newt", "thrummed", "censers", "lapels", "generosity", "burnished", "embankment", "unrelenting", "wallowing", "imperial", "mortar", "arsonists", "mewling", "generator", "persistent", "authority", "panoramic", "Doberman", "dominion", "decisively", "gauntlets", "inanimate", "lemmings", "auditory", "appetizing", "sentinels", "frequency", "self-sufficient", "prospective", "subscription", "blithely", "conspicuous", "preconception", "procession", "tenuous", "perpendicular", "hemisphere", "seminal", "saxophone", "torrential", "reluctance", "consulate", "canter", "sauntered", "propeller", "modish", "cuisine", "juniper", "settee", "unconscious", "influenza", "palazzo", "finesse", "foliage", "odorant", "irrelevant", "curriculum", "quizzically", "diplomatically", "enigmatic", "increments", "crocheted", "calibrate", "hypothesis", "reassurance", "apologetic", "credenza", "comprehensible", "protectorate", "Delaware", "phenomenon", "trenchant", "pulmonary", "undulating", "alleviate", "despondent", "approximation", "phantasmal", "legation", "echolocation", "glycerin", "brazier", "diffidence", "conflagration", "alabaster", "arachnid", "butane", "thermotaxis", "arugula", "pathologically", "cataract", "inaugurate", "vibrometer", "affinities", "quiche", "bioluminescence", "mayonnaise", "embodiment", "euphemism", "chickadee", "sputum", "porpoises", "acolyte", "asymmetric", "cerulean", "psychological", "innocuous", "sharpei", "cul-de-sac", "assemblage", "Tripoli", "endothermy", "electrolytes", "leprosy", "neurological", "\u00e9clair", "ototoxic", "eureka", "mysticetes", "irascibility", "Aphrodite", "annelids", "Eritrea", "a cappella", "bogong moth", "kerosene", "forsythia", "Amharic", "yakuza", "Pennsylvania", "salicylic acid", "Gloucester", "sensilla", "ampulla", "stomatopods", "prosciutto", "eponymous", "solenodon", "frankincense", "chitinous", "Presbyterian", "Sierra Leone", "trichobothria", "Krio", "lactobacillus", "Bildungsroman", "Cappadocia", "Addis Ababa", "spes phthisica", "vibrissae"]};
  function orderBee(words, order) {
    var byWord = {};
    words.forEach(function (w) { byWord[w.word.toLowerCase()] = w; });
    // Photo prints "sharpei"; app data spells it "shar-pei".
    if (byWord["shar-pei"]) byWord["sharpei"] = byWord["shar-pei"];
    return order.map(function (name) { return byWord[name.toLowerCase()]; }).filter(Boolean);
  }
  function buildSets(WORDS) {
    var g = {};
    for (var i = 1; i <= 7; i++) g["grade" + i] = tag(WORDS["grade" + i], "grade" + i);
    g.grade8 = tag(WORDS.grade8a, "grade8a").concat(tag(WORDS.grade8b, "grade8b"));
    // 8th grade only: quarters of 25 in list order.
    var quarters = {};
    for (var q = 1; q <= 4; q++) {
      quarters["grade8q" + q] = g.grade8.slice((q - 1) * 25, q * 25);
    }
    return {
      grades: g,
      quarters: quarters,
      bees: {
        one: orderBee(g.grade1.concat(g.grade2, g.grade3), SCHOOL_BEE_ORDER.one),
        two: orderBee(g.grade4.concat(g.grade5, g.grade6), SCHOOL_BEE_ORDER.two),
        three: orderBee(g.grade7.concat(g.grade8), SCHOOL_BEE_ORDER.three)
      },
      audioFor: {
        grade1: ["grade1"], grade2: ["grade2"], grade3: ["grade3"],
        grade4: ["grade4"], grade5: ["grade5"], grade6: ["grade6"],
        grade7: ["grade7"], grade8: ["grade8a", "grade8b"],
        grade8q1: ["grade8a"], grade8q2: ["grade8a"],
        grade8q3: ["grade8b"], grade8q4: ["grade8b"],
        one: ["grade1", "grade2", "grade3"],
        two: ["grade4", "grade5", "grade6"],
        three: ["grade7", "grade8a", "grade8b"]
      }
    };
  }

  // Example sentence with a blank where the word goes. Never contains
  // the word itself. Templates vary by part of speech + a hash of the
  // word so the list does not read identically row after row.
  var SENTENCES = {
    noun: [
      "The astronaut wrote about the ____ in the mission log.",
      "Everyone on the space station was talking about the ____.",
      "She pointed at the ____ through the telescope.",
      "The ____ was the most interesting part of the exhibit."
    ],
    "plural noun": [
      "The ____ drifted past the window of the spacecraft.",
      "We counted the ____ in the photograph from orbit.",
      "The museum display was full of ____."
    ],
    "proper noun": [
      "We learned about ____ on our map of the world.",
      "The rocket crew sent a postcard from ____.",
      "____ was marked with a gold star on the classroom globe."
    ],
    adjective: [
      "It was a very ____ day aboard the space station.",
      "The comet looked ____ against the dark sky.",
      "She gave a ____ answer that impressed the whole crew."
    ],
    verb: [
      "The crew decided to ____ before the launch window closed.",
      "He promised to ____ as soon as the signal arrived.",
      "They had to ____ carefully in zero gravity."
    ],
    adverb: [
      "She answered ____ and smiled at the judges.",
      "The satellite moved ____ across the night sky.",
      "He spelled the word ____, letter by letter."
    ],
    preposition: [
      "She used the word ____ in her sentence about the rocket launch.",
      "The teacher wrote ____ on the board as today's mystery word."
    ],
    interjection: [
      "\"____!\" she shouted when the rocket lifted off.",
      "The crowd yelled \"____!\" as the capsule splashed down."
    ]
  };
  function sentenceFor(wordObj) {
    var list = SENTENCES[wordObj.pos] || SENTENCES.noun;
    var h = 0, w = String(wordObj.word || "");
    for (var i = 0; i < w.length; i++) h = (h * 31 + w.charCodeAt(i)) >>> 0;
    return list[h % list.length];
  }

  // ---- Local accounts (localStorage only; NOT secure, browser-local) ----
  var ACCOUNTS_KEY = "flameBeeAccountsV2";
  var SESSION_KEY = "flameBeeSessionV2";
  function loadAccounts(storage) {
    try { return JSON.parse(storage.getItem(ACCOUNTS_KEY) || "{}") || {}; }
    catch (e) { return {}; }
  }
  function saveAccounts(storage, accounts) {
    storage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  }
  // Simple salted hash (SHA-256 when available handled by caller; this is
  // the synchronous fallback). Local-only convenience, not real security.
  function hashPassword(password, salt) {
    var str = salt + "::" + password;
    var h1 = 0x811c9dc5, h2 = 0x01000193;
    for (var round = 0; round < 64; round++) {
      for (var i = 0; i < str.length; i++) {
        h1 ^= str.charCodeAt(i);
        h1 = Math.imul(h1, 0x01000193) >>> 0;
        h2 = (Math.imul(h2 ^ h1, 31) + i + round) >>> 0;
      }
      str = h1.toString(16) + ":" + h2.toString(16) + ":" + salt;
    }
    return h1.toString(16) + "-" + h2.toString(16);
  }
  function newAccount(name, password) {
    var salt = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    return {
      name: name, salt: salt, passHash: hashPassword(password, salt),
      totalScore: 0, totalCorrect: 0, totalAnswered: 0, runs: 0, best: 0,
      missed: {}, createdAt: new Date().toISOString()
    };
  }
  function createAccount(storage, name, password) {
    name = String(name || "").trim();
    if (name.length < 2) return { error: "Username needs at least 2 characters." };
    if (!password || password.length < 4) return { error: "Password needs at least 4 characters." };
    var accounts = loadAccounts(storage);
    var key = name.toLowerCase();
    if (accounts[key]) return { error: "That username is taken on this browser. Log in instead." };
    accounts[key] = newAccount(name, password);
    saveAccounts(storage, accounts);
    storage.setItem(SESSION_KEY, key);
    return { account: accounts[key], key: key };
  }
  function login(storage, name, password) {
    var accounts = loadAccounts(storage);
    var key = String(name || "").trim().toLowerCase();
    var acct = accounts[key];
    if (!acct) return { error: "No account with that username on this browser." };
    if (acct.passHash !== hashPassword(password || "", acct.salt)) {
      return { error: "Wrong password." };
    }
    storage.setItem(SESSION_KEY, key);
    return { account: acct, key: key };
  }
  function currentAccount(storage) {
    var key = storage.getItem(SESSION_KEY);
    if (!key) return null;
    var acct = loadAccounts(storage)[key];
    return acct ? { account: acct, key: key } : null;
  }
  function logout(storage) { storage.removeItem(SESSION_KEY); }

  // Add a finished run: correct count adds to cumulative score; missed
  // words go into the account dictionary.
  function recordRun(storage, key, grade, results) {
    var accounts = loadAccounts(storage);
    var acct = accounts[key];
    if (!acct) return null;
    var correct = results.filter(function (r) { return r.ok; }).length;
    acct.totalScore += correct;
    acct.totalCorrect += correct;
    acct.totalAnswered += results.length;
    acct.runs += 1;
    if (correct > acct.best) acct.best = correct;
    results.forEach(function (r) {
      if (!r.ok) {
        var mk = r.word.toLowerCase();
        var prev = acct.missed[mk];
        acct.missed[mk] = {
          word: r.word, pos: r.pos || "", def: r.def || "", grade: r.grade || grade,
          count: (prev ? prev.count : 0) + 1, lastGuess: r.guess || "",
          lastMissedAt: new Date().toISOString()
        };
      }
    });
    saveAccounts(storage, accounts);
    return acct;
  }
  function removeMissed(storage, key, word) {
    var accounts = loadAccounts(storage);
    if (accounts[key]) {
      delete accounts[key].missed[String(word).toLowerCase()];
      saveAccounts(storage, accounts);
    }
  }
  function leaderboard(storage) {
    var accounts = loadAccounts(storage);
    return Object.keys(accounts).map(function (k) {
      var a = accounts[k];
      return {
        name: a.name, totalScore: a.totalScore, totalCorrect: a.totalCorrect,
        totalAnswered: a.totalAnswered, runs: a.runs, best: a.best,
        accuracy: a.totalAnswered ? Math.round(a.totalCorrect / a.totalAnswered * 100) : 0
      };
    }).sort(function (x, y) {
      return y.totalScore - x.totalScore || y.accuracy - x.accuracy || y.best - x.best;
    });
  }

  var api = {
    parseSpoken: parseSpoken, normalizeAnswer: normalizeAnswer, isCorrect: isCorrect,
    buildSets: buildSets, sentenceFor: sentenceFor,
    hasCapital: hasCapital, caseOnlyWrong: caseOnlyWrong,
    loadAccounts: loadAccounts, saveAccounts: saveAccounts, hashPassword: hashPassword,
    createAccount: createAccount, login: login, currentAccount: currentAccount,
    logout: logout, recordRun: recordRun, removeMissed: removeMissed,
    leaderboard: leaderboard, ACCOUNTS_KEY: ACCOUNTS_KEY, SESSION_KEY: SESSION_KEY
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.BeeLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
