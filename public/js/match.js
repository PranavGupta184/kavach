/*
 * Kavach phrase matching.
 *
 * Kavach never tries to understand everything a person says. It only has to
 * spot one sentence she chose and said at setup. This file turns
 * recogniser output (Devanagari, Bengali or Latin script, any spelling) into
 * comparable word tokens, scores how well a stream of speech contains her
 * sentence *in her order*, and applies the detection rules:
 *
 *   - alert at score >= 0.75
 *   - or two partial matches >= 0.6 within 6 s
 *   - a near miss (0.5 to 0.75) opens 30 s of heightened listening, where >= 0.6 fires
 *
 * Works in the browser (window.KavachMatch) and in Node (module.exports) so the
 * same code is unit tested.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- scripts

  function makeTable(def) {
    return {
      vowels: def.vowels, matras: def.matras, cons: def.cons,
      virama: def.virama, nukta: def.nukta || null, nuktaMap: def.nuktaMap || {},
      signs: def.signs, digits: def.digits,
    };
  }

  const DEVANAGARI = makeTable({
    vowels: { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऍ': 'e', 'ऑ': 'o' },
    matras: { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॅ': 'e', 'ॉ': 'o' },
    cons: {
      'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
      'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
      'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
      'ष': 'sh', 'स': 's', 'ह': 'h', 'ळ': 'l', 'क़': 'k', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh',
      'फ़': 'f', 'य़': 'y',
    },
    virama: '्', nukta: '़',
    nuktaMap: { k: 'k', kh: 'kh', g: 'g', j: 'z', d: 'r', dh: 'rh', ph: 'f', y: 'y' },
    signs: { 'ं': 'n', 'ँ': '', 'ः': 'h', '।': ' ', '॥': ' ', 'ऽ': '' },
    digits: '०१२३४५६७८९',
  });

  const BENGALI = makeTable({
    vowels: { 'অ': 'a', 'আ': 'aa', 'ই': 'i', 'ঈ': 'ee', 'উ': 'u', 'ঊ': 'oo', 'ঋ': 'ri', 'এ': 'e', 'ঐ': 'oi', 'ও': 'o', 'ঔ': 'ou' },
    matras: { 'া': 'aa', 'ি': 'i', 'ী': 'ee', 'ু': 'u', 'ূ': 'oo', 'ৃ': 'ri', 'ে': 'e', 'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou' },
    cons: {
      'ক': 'k', 'খ': 'kh', 'গ': 'g', 'ঘ': 'gh', 'ঙ': 'ng', 'চ': 'ch', 'ছ': 'chh', 'জ': 'j', 'ঝ': 'jh', 'ঞ': 'n',
      'ট': 't', 'ঠ': 'th', 'ড': 'd', 'ঢ': 'dh', 'ণ': 'n', 'ত': 't', 'থ': 'th', 'দ': 'd', 'ধ': 'dh', 'ন': 'n',
      'প': 'p', 'ফ': 'ph', 'ব': 'b', 'ভ': 'bh', 'ম': 'm', 'য': 'j', 'র': 'r', 'ল': 'l', 'শ': 'sh', 'ষ': 'sh',
      'স': 's', 'হ': 'h', 'ড়': 'r', 'ঢ়': 'rh', 'য়': 'y', 'ৎ': 't',
    },
    virama: '্', nukta: '়',
    nuktaMap: { d: 'r', dh: 'rh', j: 'y' },
    signs: { 'ং': 'ng', 'ঁ': '', 'ঃ': 'h', '।': ' ' },
    digits: '০১২৩৪৫৬৭৮৯',
  });

  const TABLES = [DEVANAGARI, BENGALI];

  function tableFor(ch) {
    for (const t of TABLES) {
      if (t.cons[ch] !== undefined || t.vowels[ch] !== undefined || t.matras[ch] !== undefined ||
          t.signs[ch] !== undefined || ch === t.virama || ch === t.nukta || t.digits.includes(ch)) return t;
    }
    return null;
  }

  /** Transliterate Devanagari and Bengali to rough Latin; other scripts pass through. */
  function transliterate(input) {
    const s = String(input || '').normalize('NFC');
    let out = '';
    let pendingA = false; // inherent vowel after a consonant
    let lastCons = '';
    const flush = () => { if (pendingA) out += 'a'; pendingA = false; };

    for (const ch of s) {
      const t = tableFor(ch);
      if (!t) {
        // Word boundary or non-Indic: Hindi drops the final inherent vowel ("dal", not "dala").
        pendingA = false;
        out += ch;
        continue;
      }
      if (t.cons[ch] !== undefined) {
        flush();
        out += t.cons[ch];
        lastCons = t.cons[ch];
        pendingA = true;
      } else if (t.matras[ch] !== undefined) {
        pendingA = false;
        out += t.matras[ch];
      } else if (ch === t.virama) {
        pendingA = false;
      } else if (ch === t.nukta) {
        const repl = t.nuktaMap[lastCons];
        if (repl && out.endsWith(lastCons)) { out = out.slice(0, -lastCons.length) + repl; lastCons = repl; }
      } else if (t.vowels[ch] !== undefined) {
        flush();
        out += t.vowels[ch];
      } else if (t.signs[ch] !== undefined) {
        flush();
        out += t.signs[ch];
      } else {
        const d = t.digits.indexOf(ch);
        if (d >= 0) { flush(); out += String(d); }
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- folding

  /**
   * Fold one Latin word so common spelling variants collapse:
   * aa/a, ee/i, oo/u, w/v, z/j, ph/f, sh/s, aspirates (kh/k, bh/b...), double letters.
   * Non-Latin words (e.g. Tamil) are returned lowercased so same-script matching still works.
   */
  function foldWord(word) {
    let w = String(word || '').toLowerCase();
    if (!/[a-z]/.test(w)) return w;
    w = w.replace(/[^a-z0-9]/g, '');
    w = w.replace(/ph/g, 'f')
      .replace(/q/g, 'k')
      .replace(/ck/g, 'k')
      .replace(/x/g, 'ks')
      .replace(/w/g, 'v')
      .replace(/z/g, 'j')
      .replace(/sh/g, 's')
      .replace(/ee/g, 'i')
      .replace(/oo/g, 'u')
      .replace(/([kgcjtdpbr])h/g, '$1')
      .replace(/(.)\1+/g, '$1');
    // A trailing silent "h" ("nahin" / "nahi" style variants keep working with Dice anyway).
    if (w.length > 2 && w.endsWith('h')) w = w.slice(0, -1);
    return w;
  }

  // The recogniser writes numbers either way ("nine" or "9"), so both get one form.
  // Words that are also common non-number words (to, too, for, no, won…) are left out.
  const NUM_CANON = new Map(Object.entries({
    zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
    ek: '1', teen: '3', char: '4', chaar: '4', panch: '5', paanch: '5', saat: '7', aath: '8', nau: '9', das: '10',
  }).map(([w, d]) => [foldWord(w), d]));

  /** Text from the recogniser -> list of folded word tokens. */
  function tokens(text) {
    const latin = transliterate(text).normalize('NFC').toLowerCase().replace(/['’]/g, '');
    return latin
      .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .map(foldWord)
      .filter(Boolean)
      .map((w) => NUM_CANON.get(w) || w);
  }

  // ---------------------------------------------------------------- similarity

  function levenshtein(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    let prev = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }

  function bigrams(w) {
    const out = [];
    const s = Array.from(w);
    for (let i = 0; i < s.length - 1; i++) out.push(s[i] + s[i + 1]);
    return out;
  }

  function dice(a, b) {
    const A = bigrams(a), B = bigrams(b);
    if (!A.length || !B.length) return a === b ? 1 : 0;
    const counts = new Map();
    for (const g of A) counts.set(g, (counts.get(g) || 0) + 1);
    let hit = 0;
    for (const g of B) {
      const c = counts.get(g);
      if (c) { hit++; counts.set(g, c - 1); }
    }
    return (2 * hit) / (A.length + B.length);
  }

  /** Similarity of two folded words, 0..1. */
  function wordSim(a, b) {
    if (a === b) return 1;
    const la = Array.from(a).length, lb = Array.from(b).length;
    const lev = 1 - levenshtein(Array.from(a), Array.from(b)) / Math.max(la, lb, 1);
    return Math.max(lev, dice(a, b));
  }

  /** Cost of hearing word t where she said word p. Small mishearings are cheap. */
  function subCost(p, t) {
    const s = wordSim(p, t);
    return s >= 0.5 ? 1 - s : 1;
  }

  /**
   * How well does the transcript contain the phrase, in order? 0..1.
   * Semi-global word alignment: the phrase may sit anywhere inside longer speech,
   * but words must come in her order. One lost word in a 6-word sentence still
   * scores ~0.83; the same words shuffled score far lower.
   */
  function containScore(phraseTokens, transcriptTokens) {
    const P = phraseTokens, T = transcriptTokens;
    const n = P.length, m = T.length;
    if (!n || !m) return 0;
    let prev = new Array(m + 1).fill(0); // free start anywhere in the transcript
    for (let i = 1; i <= n; i++) {
      const cur = [i];
      for (let j = 1; j <= m; j++) {
        cur[j] = Math.min(
          prev[j] + 1,                               // phrase word missing
          cur[j - 1] + 1,                            // extra word spoken inside the phrase
          prev[j - 1] + subCost(P[i - 1], T[j - 1])  // same or misheard word
        );
      }
      prev = cur;
    }
    let best = Infinity;
    for (let j = 0; j <= m; j++) best = Math.min(best, prev[j]); // free end
    return Math.max(0, 1 - best / n);
  }

  /** Symmetric whole-phrase similarity (setup checks). 0..1 */
  function phraseSimilarity(a, b) {
    const A = Array.isArray(a) ? a : tokens(a);
    const B = Array.isArray(b) ? b : tokens(b);
    const n = A.length, m = B.length;
    if (!n || !m) return 0;
    let prev = [];
    for (let j = 0; j <= m; j++) prev[j] = j;
    for (let i = 1; i <= n; i++) {
      const cur = [i];
      for (let j = 1; j <= m; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + subCost(A[i - 1], B[j - 1]));
      }
      prev = cur;
    }
    return Math.max(0, 1 - prev[m] / Math.max(n, m));
  }

  /** Best score of the transcript against any of her stored repetitions. */
  function scorePhrase(variants, transcriptTokens) {
    let best = 0;
    for (const v of variants || []) best = Math.max(best, containScore(v, transcriptTokens));
    return best;
  }

  // ---------------------------------------------------------------- setup rules

  // Words an attacker would recognise. Folded forms, plus Tamil/Bengali script.
  const ALARM_WORDS = [
    'bachao', 'bacao', 'bachav', 'bacav', 'bachaav', 'banchao', 'help', 'helpline', 'police', 'polis', 'pulis',
    'madad', 'sos', 'emergency', 'emerjensi', 'chodo', 'chhodo', 'codo', 'chhod', 'vachva', 'vacva', 'vachava',
    'kapathu', 'kaapaathu', 'kappathu', 'kapatu', 'udhavi', 'udavi', 'sahajya', 'sahajjo', 'danger', 'khatra',
    'katra', 'raksha', 'raksa', 'save', 'rescue', 'thana', 'tana', '112', '100', '181', '1091',
    'காப்பாத்து', 'காப்பாற்று', 'காப்பாத்துங்க', 'உதவி', 'போலீஸ்', 'সাহায্য', 'পুলিশ',
  ].map((w) => (/[a-z]/i.test(w) ? foldWord(w) : w));

  // Phrases people say all the time; a trigger here would fire by accident.
  const COMMON_PHRASES = [
    'kya haal hai', 'kaise ho aap', 'theek hai koi baat nahi', 'haan ji theek hai', 'chalo theek hai',
    'khana kha liya kya', 'kahan ho tum', 'main ghar aa rahi hoon', 'main aa rahi hoon', 'good morning to you',
    'how are you doing', 'i am on my way', 'see you later then', 'thank you so much', 'ok see you soon',
    'kemon acho tumi', 'ami bari jacchi', 'eppadi irukeenga', 'saapteengala', 'kasa kay theek',
    'mi ghari yete', 'ठीक है कोई बात नहीं', 'क्या हाल है', 'आप कैसे हो', 'मैं घर आ रही हूँ', 'खाना खा लिया क्या',
  ].map(tokens);

  const MIN_WORDS = 3, MAX_WORDS = 8;
  const AGREE = 0.85, DIFFERENT = 0.5;

  /**
   * Check a proposed secret sentence.
   * @returns {{ok:boolean, reason?:'length'|'alarm'|'common'|'similar', tokens:string[]}}
   */
  function validatePhrase(text, opts) {
    const toks = Array.isArray(text) ? text : tokens(text);
    if (toks.length < MIN_WORDS || toks.length > MAX_WORDS) return { ok: false, reason: 'length', tokens: toks };
    for (const t of toks) {
      for (const a of ALARM_WORDS) {
        if (t === a || (a.length >= 4 && wordSim(t, a) >= 0.85)) return { ok: false, reason: 'alarm', tokens: toks };
      }
    }
    for (const c of COMMON_PHRASES) {
      if (phraseSimilarity(toks, c) >= 0.8) return { ok: false, reason: 'common', tokens: toks };
    }
    if (opts && opts.other) {
      const others = Array.isArray(opts.other[0]) ? opts.other : [opts.other];
      for (const o of others) {
        if (phraseSimilarity(toks, o) >= DIFFERENT) return { ok: false, reason: 'similar', tokens: toks };
      }
    }
    return { ok: true, tokens: toks };
  }

  /** Do the repetitions agree with each other? */
  function repetitionsAgree(reps) {
    const toks = reps.map((r) => (Array.isArray(r) ? r : tokens(r)));
    for (let i = 0; i < toks.length; i++) {
      for (let j = i + 1; j < toks.length; j++) {
        if (phraseSimilarity(toks[i], toks[j]) < AGREE) return false;
      }
    }
    return true;
  }

  // ---------------------------------------------------------------- numbers

  const NUMBER_WORDS = {
    0: ['zero', 'oh', 'o', 'shunya', 'shoonya', 'sunya', 'sifar', 'shunyo', 'shunno', 'pujyam', 'poojiyam', 'pujjiyam', 'शून्य', 'सिफ़र', 'सिफर', 'शून्यं', 'শূন্য', 'பூஜ்ஜியம்', 'பூஜ்யம்', 'சைபர்', 'जीरो', 'ज़ीरो', 'झीरो', 'জিরো', 'ஜீரோ', 'சீரோ'],
    1: ['one', 'ek', 'won', 'onnu', 'ondru', 'onru', 'एक', 'এক', 'ஒன்று', 'ஒன்னு', 'ஒண்ணு', 'वन', 'ওয়ান', 'ওয়ান', 'ஒன்'],
    2: ['two', 'to', 'too', 'do', 'don', 'dui', 'rendu', 'irandu', 'दो', 'दोन', 'দুই', 'இரண்டு', 'ரெண்டு', 'टू', 'टु', 'টু', 'டூ', 'டு'],
    3: ['three', 'tree', 'teen', 'tin', 'theen', 'moonu', 'munu', 'moondru', 'तीन', 'তিন', 'மூன்று', 'மூணு', 'थ्री', 'त्री', 'থ্রি', 'த்ரீ', 'திரீ'],
    4: ['four', 'for', 'char', 'chaar', 'chár', 'naalu', 'nalu', 'naangu', 'चार', 'চার', 'நான்கு', 'நாலு', 'फोर', 'फ़ोर', 'ফোর', 'ஃபோர்', 'போர்'],
    5: ['five', 'paanch', 'panch', 'paach', 'pach', 'anju', 'ainthu', 'aindhu', 'पांच', 'पाँच', 'पाच', 'পাঁচ', 'ஐந்து', 'அஞ்சு', 'फाइव', 'फ़ाइव', 'फाईव', 'ফাইভ', 'ஃபைவ்', 'பைவ்'],
    6: ['six', 'chhe', 'che', 'chah', 'chhah', 'chhaha', 'chha', 'saha', 'chhoy', 'choy', 'aaru', 'aru', 'छह', 'छः', 'छे', 'सहा', 'ছয়', 'ছয়', 'ஆறு', 'सिक्स', 'সিক্স', 'சிக்ஸ்'],
    7: ['seven', 'saat', 'sat', 'ezhu', 'elu', 'सात', 'সাত', 'ஏழு', 'सेवन', 'সেভেন', 'செவன்'],
    8: ['eight', 'aath', 'ath', 'aat', 'at', 'ettu', 'आठ', 'আট', 'எட்டு', 'एट', 'एइट', 'এইট', 'এট', 'எயிட்', 'எய்ட்', 'எட்'],
    9: ['nine', 'nau', 'no', 'noy', 'nay', 'onbadhu', 'onbathu', 'nau', 'नौ', 'নয়', 'নয়', 'ஒன்பது', 'नाइन', 'नाईन', 'नऊ', 'nau', 'নাইন', 'நைன்'],
  };
  const WORD_TO_DIGIT = new Map();
  for (const [d, words] of Object.entries(NUMBER_WORDS)) {
    for (const w of words) WORD_TO_DIGIT.set(w.normalize('NFC').toLowerCase(), d);
  }
  const REPEAT_WORDS = {
    double: 2, dabal: 2, dubal: 2, 'डबल': 2, 'ডাবল': 2, 'டபுள்': 2, 'டபிள்': 2,
    triple: 3, tripal: 3, 'ट्रिपल': 3, 'ট্রিপল': 3, 'ட்ரிபிள்': 3,
  };

  /** "nine eight three double zero 12345" / "नौ आठ तीन" / "98300 12345" -> digit string */
  function parseDigits(text) {
    let s = String(text || '').normalize('NFC').toLowerCase();
    for (const t of TABLES) {
      for (let d = 0; d < 10; d++) s = s.split(t.digits[d]).join(String(d));
    }
    const parts = s.replace(/[,.\-+()।॥?!:;'"“”‘’]/g, ' ').split(/\s+/).filter(Boolean);
    let out = '';
    let repeat = 1;
    for (const p of parts) {
      if (REPEAT_WORDS[p]) { repeat = REPEAT_WORDS[p]; continue; }
      let chunk = '';
      if (/^\d+$/.test(p)) chunk = p;
      else if (WORD_TO_DIGIT.has(p)) chunk = WORD_TO_DIGIT.get(p);
      else {
        const digitsInside = p.replace(/\D/g, '');
        if (digitsInside) chunk = digitsInside;
      }
      if (!chunk) continue;
      out += chunk[0].repeat(repeat) + chunk.slice(1);
      repeat = 1;
    }
    return out;
  }

  /** Indian mobile number from speech, or null. */
  function parsePhone(text) {
    let d = parseDigits(text);
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    if (d.length !== 10 || !/^[6-9]/.test(d)) return null;
    return d;
  }

  /**
   * Is the number complete? 'more' while she is still saying it (fewer digits
   * than a full number), 'done' when parsePhone accepts it, 'bad' otherwise.
   */
  function phoneProgress(text) {
    if (parsePhone(text)) return 'done';
    const d = parseDigits(text);
    if (!d) return 'bad';
    const rest = d.startsWith('91') ? d.slice(2) : d.startsWith('0') ? d.slice(1) : d;
    return rest.length < 10 && (rest === '' || /^[6-9]/.test(rest)) ? 'more' : 'bad';
  }

  /** "9830012345" -> "983 001 2345" (read back 3-3-4) */
  function formatPhone(d) {
    return d && d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : String(d || '');
  }

  function parsePin(text) {
    const d = parseDigits(text);
    return /^\d{4}$/.test(d) ? d : null;
  }

  // ---------------------------------------------------------------- detector

  const RULES = {
    ALERT: 0.75,
    PARTIAL: 0.6,
    NEAR_MISS: 0.5,
    PAIR_WINDOW_MS: 6000,
    HEIGHTENED_MS: 30000,
    BUFFER_MS: 9000,
    JOIN_GAP_MS: 2000,
  };

  /**
   * Streaming detector for the two secret sentences.
   * feed({text, isFinal, resultId, t}) -> {scores, fired: [] of 'alert'|'escalate', heightened}
   */
  function createDetector(phrases) {
    const state = {
      finals: [], // {t, toks}
      kinds: {},
      firedIds: new Set(), // results that already fired: Chrome sends an interim, then the final of the same result
    };
    for (const k of Object.keys(phrases)) {
      state.kinds[k] = { variants: phrases[k], hits: [], heightenedUntil: 0 };
    }

    // Join earlier utterances only when they ran on with short pauses: that is how the
    // recogniser splits one sentence. Separate remarks are never stitched together.
    function windowTokens(t, interim) {
      state.finals = state.finals.filter((f) => t - f.t <= RULES.BUFFER_MS);
      const chain = [];
      let edge = t;
      for (let i = state.finals.length - 1; i >= 0; i--) {
        if (edge - state.finals[i].t > RULES.JOIN_GAP_MS) break;
        chain.unshift(state.finals[i]);
        edge = state.finals[i].t;
      }
      const toks = [];
      for (const f of chain) toks.push(...f.toks);
      if (interim) toks.push(...interim);
      return toks;
    }

    function feed(ev) {
      const t = ev.t != null ? ev.t : Date.now();
      const heard = tokens(ev.text);
      if (ev.resultId != null && state.firedIds.has(ev.resultId)) {
        const none = {};
        for (const k of Object.keys(state.kinds)) none[k] = 0;
        return { scores: none, fired: [], heightened: {}, heardTokens: heard };
      }
      const toks = windowTokens(t, ev.isFinal ? null : heard);
      if (ev.isFinal) toks.push(...heard);
      // Also score this utterance on its own so old words can't dilute a clean match.
      const scores = {};
      const fired = [];
      for (const [k, st] of Object.entries(state.kinds)) {
        const s = Math.max(scorePhrase(st.variants, toks), scorePhrase(st.variants, heard));
        scores[k] = Math.round(s * 100) / 100;
        const heightened = t < st.heightenedUntil;
        const threshold = heightened ? RULES.PARTIAL : RULES.ALERT;
        let fire = s >= threshold;
        if (!fire && s >= RULES.PARTIAL && ev.isFinal) {
          st.hits = st.hits.filter((h) => t - h.t <= RULES.PAIR_WINDOW_MS);
          if (st.hits.some((h) => h.id !== ev.resultId)) fire = true;
          st.hits.push({ t, id: ev.resultId });
        }
        if (!fire && s >= RULES.NEAR_MISS && s < RULES.ALERT) st.heightenedUntil = t + RULES.HEIGHTENED_MS;
        if (fire) {
          fired.push(k);
          st.hits = [];
          st.heightenedUntil = 0;
        }
      }
      if (ev.isFinal) state.finals.push({ t, toks: heard });
      if (fired.length) {
        state.finals = []; // a fired sentence must not fire again from the same words
        if (ev.resultId != null) state.firedIds.add(ev.resultId);
      }
      const heightened = {};
      for (const [k, st] of Object.entries(state.kinds)) heightened[k] = t < st.heightenedUntil;
      return { scores, fired, heightened, heardTokens: heard };
    }

    function reset() {
      state.finals = [];
      state.firedIds.clear();
      for (const st of Object.values(state.kinds)) { st.hits = []; st.heightenedUntil = 0; }
    }

    return { feed, reset, state };
  }

  const api = {
    transliterate, foldWord, tokens, wordSim, containScore, phraseSimilarity, scorePhrase,
    validatePhrase, repetitionsAgree, parseDigits, parsePhone, phoneProgress, formatPhone, parsePin,
    createDetector, RULES, MIN_WORDS, MAX_WORDS,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KavachMatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
