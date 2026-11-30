/*
 * Thin wrapper over the browser's Web Speech API (Chrome / Edge).
 * - speak(text, locale): spoken prompt, resolves when done (or at once when silenced)
 * - listenOnce(locale, opts): one utterance -> text ('' if nothing heard).
 *   opts.onAlternatives(list) gets the recogniser's other guesses; opts.onReady() fires
 *   when the microphone is really on, after a short tone, so her first word isn't lost.
 * - startContinuous(locale, onResult): always-on listening, restarts itself
 * - inject(text): feeds typed text in as if it were heard (Debug "Simulate speech")
 */
(function (root) {
  'use strict';

  const SR = root.SpeechRecognition || root.webkitSpeechRecognition;
  const hasTTS = 'speechSynthesis' in root;

  let silenced = false;          // armed = silent: nothing is ever spoken
  let onceHandler = null;        // current listenOnce consumer
  let contHandler = null;        // current continuous consumer
  let resultSeq = 0;
  let micBlocked = false;        // permission denied: switch to typed / tap answers
  let voices = [];

  if (hasTTS) {
    const load = () => { voices = speechSynthesis.getVoices(); };
    load();
    speechSynthesis.onvoiceschanged = load;
  }

  function pickVoice(locale) {
    const lang = locale.toLowerCase();
    const base = lang.split('-')[0];
    return voices.find((v) => v.lang.toLowerCase() === lang)
      || voices.find((v) => v.lang.toLowerCase().replace('_', '-').startsWith(base))
      || null;
  }

  function speak(text, locale) {
    return new Promise((resolve) => {
      if (silenced || !hasTTS || !text) return resolve(false);
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = locale;
        const v = pickVoice(locale);
        if (v) u.voice = v;
        u.rate = 0.98;
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(true); } };
        u.onend = finish;
        u.onerror = finish;
        // Some browsers never fire onend for missing voices: cap the wait by text length.
        setTimeout(finish, 1500 + text.length * 90);
        speechSynthesis.speak(u);
      } catch (e) {
        resolve(false);
      }
    });
  }

  function stopSpeaking() { if (hasTTS) speechSynthesis.cancel(); }

  // A soft tone when the microphone opens: "speak now". Never while armed (silenced).
  let audioCtx = null;
  function cue() {
    if (silenced) return;
    try {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      audioCtx = audioCtx || new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.08, audioCtx.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.15);
      o.connect(g).connect(audioCtx.destination);
      o.start();
      o.stop(audioCtx.currentTime + 0.16);
    } catch (e) { /* no tone is fine */ }
  }

  /** Every guess for one result, best first, without duplicates. */
  function guesses(result) {
    const out = [];
    for (let k = 0; k < result.length; k++) {
      const g = String(result[k].transcript || '').trim();
      if (g && !out.includes(g)) out.push(g);
    }
    return out;
  }

  function makeRecognizer(locale, continuous) {
    const r = new SR();
    r.lang = locale;
    r.continuous = continuous;
    r.interimResults = true;
    r.maxAlternatives = 5; // other guesses: setup tries each one, the detector keeps the best
    return r;
  }

  /** Listen for one utterance. Resolves with the final text, or '' after a timeout / silence. */
  function listenOnce(locale, opts) {
    const timeoutMs = (opts && opts.timeout) || 9000;
    return new Promise((resolve) => {
      let settled = false;
      let rec = null;
      let timer = null;
      const finish = (text) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        onceHandler = null;
        try { if (rec) rec.abort(); } catch (e) { /* already stopped */ }
        resolve(String(text || '').trim());
      };
      onceHandler = { finish, onInterim: opts && opts.onInterim };
      if (!SR || micBlocked) return; // typed / tapped / simulated input only: wait for it
      // The wait starts when the microphone is on, not when we asked for it.
      timer = setTimeout(() => finish(''), timeoutMs + 3000);
      try {
        rec = makeRecognizer(locale, false);
        let interim = '';
        rec.onaudiostart = () => {
          clearTimeout(timer);
          timer = setTimeout(() => finish(interim), timeoutMs);
          cue();
          if (opts && opts.onReady) opts.onReady();
        };
        rec.onresult = (e) => {
          let fin = '';
          let finAlts = [];
          interim = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            if (e.results[i].isFinal) {
              fin += e.results[i][0].transcript;
              finAlts = guesses(e.results[i]);
            } else interim += e.results[i][0].transcript;
          }
          if (opts && opts.onInterim) opts.onInterim(fin || interim);
          if (fin) {
            if (opts && opts.onAlternatives && finAlts.length > 1) opts.onAlternatives(finAlts.slice(1));
            finish(fin);
          }
        };
        rec.onerror = (e) => {
          if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
            micBlocked = true;
            clearTimeout(timer); // keep waiting for a typed or tapped answer
            if (opts && opts.onError) opts.onError(e.error);
            return;
          }
          if (e.error !== 'no-speech' && e.error !== 'aborted') finish(interim);
        };
        rec.onend = () => { if (!micBlocked) finish(interim); };
        rec.start();
      } catch (e) {
        /* fall back to typed input */
      }
    });
  }

  /** Cancel a pending listenOnce (e.g. she tapped an answer instead). */
  function cancelListen() { if (onceHandler) onceHandler.finish(''); }

  /**
   * Always-on listening while armed. onResult(text, isFinal, resultId).
   * Chrome ends sessions after silence or ~60 s; we restart until stop() is called.
   */
  function startContinuous(locale, onResult, onState) {
    let stopped = false;
    let rec = null;
    let backoff = 250;
    contHandler = { onResult };

    function start() {
      if (stopped || !SR) return;
      try {
        rec = makeRecognizer(locale, true);
        rec.onstart = () => { backoff = 250; onState && onState('listening'); };
        rec.onresult = (e) => {
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const res = e.results[i];
            const id = `${resultSeq}:${i}`;
            onResult(res[0].transcript, res.isFinal, id, res.isFinal ? guesses(res).slice(1) : []);
          }
        };
        rec.onerror = (e) => {
          onState && onState(`error:${e.error}`);
          if (e.error === 'not-allowed' || e.error === 'service-not-allowed') stopped = true;
        };
        rec.onend = () => {
          resultSeq++;
          if (!stopped) { setTimeout(start, backoff); backoff = Math.min(backoff * 2, 4000); }
          else onState && onState('stopped');
        };
        rec.start();
      } catch (e) {
        setTimeout(start, 1000);
      }
    }
    start();
    return {
      stop() {
        stopped = true;
        contHandler = null;
        try { if (rec) rec.abort(); } catch (e) { /* noop */ }
      },
    };
  }

  /** Simulated speech: goes to whoever is listening right now. */
  function inject(text) {
    if (onceHandler) { onceHandler.finish(text); return 'once'; }
    if (contHandler) { contHandler.onResult(text, true, `sim:${++resultSeq}`); return 'continuous'; }
    return null;
  }

  root.KavachVoice = {
    supported: !!SR,
    /** Can she answer by voice right now? (false: no recogniser, or mic permission denied) */
    get usable() { return !!SR && !micBlocked; },
    ttsSupported: hasTTS,
    speak, stopSpeaking, listenOnce, cancelListen, startContinuous, inject,
    setSilenced(v) { silenced = !!v; if (v) stopSpeaking(); },
    get silenced() { return silenced; },
  };
})(window);
