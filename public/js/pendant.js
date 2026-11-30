/*
 * Kavach pendant simulator.
 * Setup is voice-led in her language; after arming the pendant never makes a sound and its
 * screen never changes, even during an alert. Rules live in match.js (shared with tests).
 */
(function () {
  'use strict';

  const M = window.KavachMatch;
  const I = window.KavachI18n;
  const V = window.KavachVoice;

  const STORE = 'kavach.profile.v1';
  const DEMO = {
    id: 'demo-priya',
    lang: 'hi',
    name: 'Priya',
    contacts: [{ name: 'Mummy', phone: '9830012345' }, { name: 'Didi', phone: '9876543210' }],
    phrases: {
      alert: ['मेरे जूते टूट गए हैं', 'मेरे जूते टूट गये हैं', 'mere joote toot gaye hain'],
      escalate: ['नौ बजे से पहले बिल्ली को खाना देना', '9 बजे से पहले बिल्ली को खाना देना', 'nau baje se pehle billi ko khana dena'],
    },
    pin: '1234',
  };
  // Where the demo says she is if the browser can't give a location.
  const DEMO_LOCATION = { lat: 22.5726, lng: 88.3639 };

  const $ = (id) => document.getElementById(id);
  const screens = ['s-intro', 's-setup', 's-armed', 's-report'];

  const state = {
    profile: null,
    mode: 'intro',      // intro | setup | armed | report
    flow: 0,            // bumps to abort a running setup
    listener: null,     // continuous recognition handle
    detector: null,
    alert: null,        // { id, escalated }
    alertStarting: null,
    lastPos: null,
    watchId: null,
    locTimer: null,
    audio: { stream: null, rec: null, on: false },
    events: null,
    triggerText: '',
  };

  // ------------------------------------------------------------ small helpers

  function show(id) {
    for (const s of screens) $(s).hidden = s !== id;
    const dev = $('device');
    dev.className = `device mode-${id.slice(2)}`;
  }
  function lang() { return (state.profile && state.profile.lang) || 'hi'; }
  function locale() { return I.LANGS[lang()].locale; }
  function t(key, vars) { return I.t(lang(), key, vars); }

  function log(msg) {
    const li = document.createElement('li');
    const time = new Date().toLocaleTimeString('en-IN', { hour12: false });
    li.textContent = `${time}  ${msg}`;
    $('log').prepend(li);
    while ($('log').children.length > 60) $('log').lastChild.remove();
  }

  function setStatus(line, sub) {
    $('statusLine').textContent = line;
    $('statusSub').textContent = sub || '';
  }

  function profileSummary(p) {
    const names = p.contacts.map((c) => c.name);
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join('');
    return `${p.name}, ${I.LANGS[p.lang].english}. Alerts ${list}.`;
  }

  function digitsSpoken(d) {
    return `${d.slice(0, 3).split('').join(' ')}, ${d.slice(3, 6).split('').join(' ')}, ${d.slice(6).split('').join(' ')}`;
  }

  async function api(path, body, opts) {
    const res = await fetch(path, {
      method: body === undefined && !(opts && opts.method) ? 'GET' : (opts && opts.method) || 'POST',
      headers: body instanceof Blob ? { 'Content-Type': body.type || 'audio/webm' } : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || `HTTP ${res.status}`); e.status = res.status; throw e; }
    return data;
  }

  function saveProfile(p) { localStorage.setItem(STORE, JSON.stringify(p)); }
  function loadProfile() {
    try { return JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { return null; }
  }

  async function registerProfile(p) {
    await api('/api/profiles', { id: p.id, name: p.name, lang: p.lang, contacts: p.contacts, pin: p.pin });
  }

  class Aborted extends Error {}
  function guard(flow) { if (flow !== state.flow) throw new Aborted(); }

  // ------------------------------------------------------------ setup UI pieces

  function setStep(i) {
    [...$('steps').children].forEach((li, n) => {
      li.classList.toggle('done', n < i);
      li.classList.toggle('current', n === i);
      if (n === i) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
  }

  function setPrompt(text, langCode) {
    $('prompt').textContent = text;
    $('prompt').lang = langCode || lang();
  }

  function setListening(on, label) {
    $('listen').hidden = !on;
    $('device').classList.toggle('is-listening', !!on && V.usable);
    $('listenState').textContent = label || (V.usable ? 'Listening' : 'Tap or type your answer below');
    $('listen').classList.toggle('typed', !V.usable);
  }

  function renderSummary(draft) {
    const dl = $('summary');
    dl.innerHTML = '';
    const add = (k, v) => {
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      dl.append(dt, dd);
    };
    if (draft.lang) add('Language', I.LANGS[draft.lang].label);
    if (draft.name) add('Name', draft.name);
    if (draft.contacts && draft.contacts.length) add('Alerts', draft.contacts.map((c) => `${c.name} ${M.formatPhone(c.phone)}`).join('\n'));
    if (draft.phrases && draft.phrases.alert) add('Sentence 1', 'Saved (kept on the pendant)');
    if (draft.phrases && draft.phrases.escalate) add('Sentence 2', 'Saved (kept on the pendant)');
    if (draft.pin) add('PIN', '••••');
  }

  // Fallback inputs. Each calls `submit(text)` with text that the step's parser understands.
  let uiResolve = null;
  let queuedTap = null; // a tap that came while the prompt was still being spoken
  function submitUI(text) {
    if (uiResolve) { const r = uiResolve; uiResolve = null; V.cancelListen(); r({ source: 'ui', text }); return; }
    queuedTap = text;
    V.stopSpeaking(); // she already answered: cut the prompt short
  }

  function clearFallback() { $('fallback').innerHTML = ''; queuedTap = null; }

  let currentFallback = 'text';
  function showFallback(kind) {
    currentFallback = kind;
    const box = $('fallback');
    box.innerHTML = '';
    const L = I.LANGS[lang()];
    if (kind === 'lang') {
      for (const [code, l] of Object.entries(I.LANGS)) {
        const b = document.createElement('button');
        b.className = 'btn btn-choice';
        b.lang = code;
        b.textContent = l.label;
        b.onclick = () => submitUI(`lang:${code}`);
        box.append(b);
      }
    } else if (kind === 'yesno') {
      for (const [val, label] of [['yes', L.yesLabel], ['no', L.noLabel]]) {
        const b = document.createElement('button');
        b.className = 'btn btn-choice';
        b.textContent = label;
        b.onclick = () => submitUI(val);
        box.append(b);
      }
    } else if (kind === 'text') {
      const f = document.createElement('form');
      f.className = 'fb-text';
      f.innerHTML = '<input type="text" autocomplete="off" aria-label="Type your answer"><button class="btn btn-primary" type="submit">Save</button>';
      f.onsubmit = (e) => { e.preventDefault(); const v = f.querySelector('input').value.trim(); if (v) submitUI(v); };
      box.append(f);
      setTimeout(() => f.querySelector('input').focus(), 50);
    } else if (kind === 'number' || kind === 'pin') {
      const max = kind === 'pin' ? 4 : 10;
      let val = '';
      const wrap = document.createElement('div');
      wrap.className = 'keypad';
      const disp = document.createElement('output');
      disp.className = 'keypad-display';
      const render = () => { disp.textContent = kind === 'pin' ? '•'.repeat(val.length) || '····' : (M.formatPhone(val) || '__________'); };
      render();
      wrap.append(disp);
      const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', 'OK'];
      for (const k of keys) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `key${k === 'OK' ? ' key-ok' : ''}`;
        b.textContent = k;
        b.setAttribute('aria-label', k === '⌫' ? 'Delete' : k === 'OK' ? 'Done' : k);
        b.onclick = () => {
          if (k === '⌫') val = val.slice(0, -1);
          else if (k === 'OK') { if (val.length === max) submitUI(val); return; }
          else if (val.length < max) val += k;
          render();
        };
        wrap.append(b);
      }
      box.append(wrap);
    } else if (kind === 'skip') {
      const b = document.createElement('button');
      b.className = 'btn btn-ghost';
      b.textContent = 'Skip the test';
      b.onclick = () => submitUI('__skip__');
      box.append(b);
    }
  }

  /** Wait for her answer: voice, simulated speech, or a tap on the fallback. */
  function answer(flow, sofar) {
    const before = sofar ? `${sofar} ` : '';
    return new Promise((resolve) => {
      if (queuedTap !== null) { const text = queuedTap; queuedTap = null; resolve({ source: 'ui', text }); return; }
      uiResolve = resolve;
      $('heard').textContent = before;
      setListening(true, V.usable ? 'Wait for the tone…' : undefined);
      let alts = [];
      V.listenOnce(locale(), {
        timeout: 9000,
        onReady: () => setListening(true, 'Listening: speak now'),
        onAlternatives: (list) => { alts = list; },
        onInterim: (txt) => { $('heard').textContent = before + txt; },
        onError: () => {
          setStatus('Microphone blocked', 'Allow microphone access for this site (it only works on http://localhost or https). Until then, tap or type your answers.');
          setListening(true);
          if (!$('fallback').children.length) showFallback(currentFallback);
        },
      }).then((text) => {
        if (uiResolve === resolve) { uiResolve = null; resolve({ source: 'voice', text, alts }); }
      });
    }).then((ans) => {
      setListening(false);
      guard(flow);
      if (ans.text && !ans.text.startsWith('lang:') && ans.text !== '__skip__') {
        $('heard').textContent = currentFallback === 'pin' ? '••••' : ans.text; // never show her PIN
      }
      return ans;
    });
  }

  async function say(text, flow) {
    setListening(false);
    await V.speak(text, locale());
    guard(flow);
  }

  /**
   * Ask one question by voice. parse(text) -> {ok, value} | {ok:false, say:key} | {ok:false, more:true}.
   * `more` means "she has only said part of it" (a phone number with a pause in
   * it): keep listening and parse everything heard so far together.
   * Each of the recogniser's guesses is tried, best first: if it heard "नौ आठ"
   * as "नो आठ" but also offered "नौ आठ", the second guess is used.
   * After two failed spoken attempts the tap/keypad fallback appears and stays.
   * `onScreen` replaces the prompt on screen only (the PIN is spoken, never shown).
   */
  async function ask(flow, { prompt, parse, fallback, onScreen }) {
    let fails = 0;
    let line = prompt;
    for (;;) {
      const showFb = fails >= 2 || !V.usable;
      const text = fails === 2 && V.usable ? `${line} ${t('fallback')}` : line;
      setPrompt(onScreen && line === prompt ? onScreen : text);
      currentFallback = fallback;
      if (showFb) showFallback(fallback); else clearFallback();
      await say(text, flow);
      let heard = '';
      let r = null;
      for (;;) {
        const ans = await answer(flow, heard);
        if (!ans.text) break; // silence: judge what she said so far
        const prefix = heard && ans.source !== 'ui' ? `${heard} ` : '';
        let best = null;
        for (const g of [ans.text, ...(ans.alts || [])]) {
          const res = parse(prefix + g, ans.source);
          if (res.ok) { clearFallback(); return res.value; }
          if (!best || (res.more && !best.res.more)) best = { text: prefix + g, res };
        }
        heard = best.text;
        r = best.res;
        if (!r.more || ans.source === 'ui') break;
        $('heard').textContent = heard;
      }
      fails++;
      line = !heard ? t('didntHear') : r && r.say ? t(r.say) : t('didntHear');
    }
  }

  const parseYesNo = (text) => {
    const v = I.yesNo(lang(), text);
    return v ? { ok: true, value: v } : { ok: false, say: 'didntHear' };
  };

  function cleanName(text) {
    let s = String(text).trim()
      .replace(/^(my name is|i am|i'm|this is|mera naam|मेरा नाम|माझं नाव|माझे नाव|আমার নাম|என் பெயர்)\s*/i, '')
      // A trailing "hai" / "hoon" only as its own word, so names like "Bhai" stay whole.
      .replace(/\s+(hai|है|hoon|हूँ|आहे|aahe|என்)\s*[.।]?$/i, '')
      .replace(/[.।!?]+$/, '')
      .trim();
    if (/^[a-z]/.test(s)) s = s.replace(/\b\w/g, (c) => c.toUpperCase());
    return s.slice(0, 40);
  }

  // ------------------------------------------------------------ the setup flow

  async function runSetup() {
    const flow = ++state.flow;
    stopListening();
    V.setSilenced(false);
    state.mode = 'setup';
    show('s-setup');
    setStatus('Voice setup in progress', 'Speak your answers, or use Debug → Simulate speech.');
    const draft = { id: `p-${Math.random().toString(36).slice(2, 10)}`, contacts: [], phrases: {} };
    state.profile = { lang: 'hi' };
    renderSummary(draft);

    try {
      // 1. Language (tap buttons are always shown here: she may not know which word to say)
      setStep(0);
      const langPrompt = 'अपनी भाषा बोलिए या चुनिए। Say or tap your language.';
      setPrompt('भाषा चुनिए · ভাষা বেছে নিন · மொழியைத் தேர்ந்தெடுங்கள் · Choose your language', 'hi');
      showFallback('lang');
      let chosen = null;
      let tries = 0;
      while (!chosen) {
        await V.speak(tries ? 'फिर से बोलिए। Please say it again.' : langPrompt, 'hi-IN');
        guard(flow);
        const ans = await answer(flow);
        if (ans.text.startsWith('lang:')) chosen = ans.text.slice(5);
        else chosen = I.langFromSpeech(ans.text);
        tries++;
      }
      draft.lang = chosen;
      state.profile = { lang: chosen };
      clearFallback();
      renderSummary(draft);

      // After each answer Kavach says it back and asks "is that right?"
      const isRight = (key, vars, onScreen) => ask(flow, { prompt: t(key, vars), onScreen, fallback: 'yesno', parse: parseYesNo });

      const askHerName = async () => {
        setStep(1);
        for (;;) {
          draft.name = await ask(flow, {
            prompt: t('askName'),
            fallback: 'text',
            parse: (text) => { const n = cleanName(text); return n ? { ok: true, value: n } : { ok: false }; },
          });
          renderSummary(draft);
          if (await isRight('confirmName', { name: draft.name }) === 'yes') return;
          await say(t('sayAgain'), flow);
        }
      };

      // Contacts: 1 to 5, each said aloud, read back 3-3-4 and confirmed
      const askContacts = async () => {
        setStep(2);
        draft.contacts = [];
        renderSummary(draft);
        for (;;) {
          let cname = null;
          let phone = null;
          while (!phone) {
            cname = await ask(flow, {
              prompt: t(draft.contacts.length ? 'askNextContactName' : 'askContactName'),
              fallback: 'text',
              parse: (text) => { const n = cleanName(text); return n ? { ok: true, value: n } : { ok: false }; },
            });
            const p = await ask(flow, {
              prompt: t('askContactNumber', { name: cname }),
              fallback: 'number',
              parse: (text) => {
                const v = M.parsePhone(text);
                if (v) return { ok: true, value: v };
                return { ok: false, say: 'numberBad', more: M.phoneProgress(text) === 'more' };
              },
            });
            $('heard').textContent = `${cname}: ${M.formatPhone(p)}`;
            const ok = await ask(flow, {
              prompt: t('readBack', { name: cname, num: digitsSpoken(p) }),
              fallback: 'yesno',
              parse: parseYesNo,
            });
            if (ok === 'yes') phone = p;
            else await say(t('sayAgain'), flow);
          }
          draft.contacts.push({ name: cname, phone });
          renderSummary(draft);
          if (draft.contacts.length >= 5) { await say(t('maxContacts'), flow); break; }
          const more = await ask(flow, { prompt: t('askMore'), fallback: 'yesno', parse: parseYesNo });
          if (more === 'no') break;
        }
      };

      // The two secret sentences, said once each, and kept different from each other
      const askAlert = async () => {
        setStep(3);
        const other = draft.phrases.escalate ? draft.phrases.escalate.map(M.tokens) : null;
        draft.phrases.alert = await enrollPhrase(flow, 'alert', other);
        renderSummary(draft);
      };
      const askEscalate = async () => {
        setStep(4);
        draft.phrases.escalate = await enrollPhrase(flow, 'escalate', draft.phrases.alert.map(M.tokens));
        renderSummary(draft);
      };

      const askPin = async () => {
        setStep(5);
        for (;;) {
          draft.pin = await ask(flow, {
            prompt: t('askPin'),
            fallback: 'pin',
            parse: (text) => { const v = M.parsePin(text); return v ? { ok: true, value: v } : { ok: false, say: 'pinBad' }; },
          });
          $('heard').textContent = '';
          renderSummary(draft);
          // Spoken back so she can check it; the screen keeps it hidden.
          if (await isRight('confirmPin', { pin: draft.pin.split('').join(' ') }, t('confirmPin', { pin: '••••' })) === 'yes') return;
          await say(t('sayAgain'), flow);
        }
      };

      await askHerName();
      await askContacts();
      await askAlert();
      await askEscalate();
      await askPin();


      // Save and register (contacts + PIN hash on the server; sentences stay here)
      state.profile = draft;
      saveProfile(draft);
      await registerWithRetry(draft, flow);

      // 7. Test: no alert is sent
      setStep(6);
      const variants = draft.phrases.alert.map(M.tokens);
      const res = await ask(flow, {
        prompt: t('testIntro'),
        fallback: 'skip',
        parse: (text) => {
          if (text === '__skip__') return { ok: true, value: 'skip' };
          const s = M.scorePhrase(variants, M.tokens(text));
          log(`Test score ${s.toFixed(2)}`);
          return s >= M.RULES.ALERT ? { ok: true, value: 'ok' } : { ok: false, say: 'testFail' };
        },
      });
      if (res === 'ok') await say(t('testOk'), flow);
      setStep(7);
      setPrompt(t('armed'));
      await say(t('armed'), flow);
      arm();
    } catch (e) {
      if (!(e instanceof Aborted)) { console.error(e); setPrompt(`Setup stopped: ${e.message}`); }
    }
  }

  async function registerWithRetry(p, flow) {
    for (let i = 0; ; i++) {
      try { await registerProfile(p); return; } catch (e) {
        guard(flow);
        setStatus('Could not reach the Kavach server', `${e.message}. Retrying…`);
        await new Promise((r) => setTimeout(r, Math.min(1000 * (i + 1), 5000)));
      }
    }
  }

  const REASON_KEY = { length: 'tooShort', alarm: 'alarm', common: 'common', similar: 'escSimilar' };

  /**
   * One secret sentence, said once and confirmed. Returns the variants the matcher
   * will accept: what she said, plus any of the recogniser's other guesses that
   * are nearly the same sentence (so a later, slightly different hearing still matches).
   */
  async function enrollPhrase(flow, kind, otherTokens) {
    let fails = 0;
    let line = t(kind === 'alert' ? 'askAlert' : 'askEsc');
    for (;;) {
      const showFb = fails >= 2 || !V.usable;
      const text = fails === 2 && V.usable ? `${line} ${t('fallback')}` : line;
      setPrompt(text);
      currentFallback = 'text';
      if (showFb) showFallback('text'); else clearFallback();
      await say(text, flow);
      const ans = await answer(flow);
      if (!ans.text) { fails++; line = t('didntHear'); continue; }
      const v = M.validatePhrase(ans.text, otherTokens ? { other: otherTokens } : null);
      if (!v.ok) { fails++; line = t(REASON_KEY[v.reason]); log(`Sentence rejected: ${v.reason}`); continue; }
      clearFallback();
      const shown = ans.text.replace(/[.।!?]+$/, '');
      const right = await ask(flow, { prompt: t('confirmPhrase', { text: shown }), fallback: 'yesno', parse: parseYesNo });
      if (right !== 'yes') { fails = 0; line = t('sayAgain'); continue; }
      const variants = [ans.text];
      for (const g of ans.alts || []) {
        if (M.phraseSimilarity(ans.text, g) >= 0.8 && M.validatePhrase(g, otherTokens ? { other: otherTokens } : null).ok) variants.push(g);
      }
      if (variants.length > 1) log(`Sentence saved with ${variants.length - 1} other spelling(s) the recogniser offered`);
      return variants;
    }
  }

  /**
   * Contacts form: she types each person's name and 10-digit number, then taps Done.
   * 1 to 5 people. Nobody is added by default: she chooses who is alerted.
   */
  function contactsForm(flow) {
    const MAX = 5;
    const prompt = t('contactsForm');
    setPrompt(prompt);
    clearFallback();
    setListening(false);
    $('heard').textContent = '';
    const box = $('fallback');
    const f = document.createElement('form');
    f.className = 'contacts-form';
    f.noValidate = true;
    const rows = document.createElement('div');
    rows.className = 'cf-rows';
    const err = document.createElement('p');
    err.className = 'cf-error';
    err.setAttribute('role', 'alert');
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'btn btn-ghost btn-small';
    add.textContent = `+ ${t('contactsAdd')}`;
    const done = document.createElement('button');
    done.type = 'submit';
    done.className = 'btn btn-primary';
    done.textContent = t('contactsDone');
    const actions = document.createElement('div');
    actions.className = 'cf-actions';
    actions.append(add, done);

    const addRow = () => {
      const row = document.createElement('div');
      row.className = 'cf-row';
      const n = rows.children.length + 1;
      row.innerHTML = '<input class="cf-name" type="text" autocomplete="off" maxlength="40">'
        + '<input class="cf-phone" type="tel" inputmode="numeric" autocomplete="off" maxlength="16">';
      const [ni, pi] = row.querySelectorAll('input');
      ni.placeholder = t('contactsName'); ni.setAttribute('aria-label', `${t('contactsName')} ${n}`);
      pi.placeholder = t('contactsPhone'); pi.setAttribute('aria-label', `${t('contactsPhone')} ${n}`);
      rows.append(row);
      add.hidden = rows.children.length >= MAX;
      return ni;
    };
    addRow();
    add.onclick = () => { if (rows.children.length < MAX) addRow().focus(); };
    f.append(rows, err, actions);
    box.append(f);
    setTimeout(() => { const i = f.querySelector('input'); if (i) i.focus(); }, 50);
    V.speak(prompt, locale()).catch(() => {});

    return new Promise((resolve) => {
      f.onsubmit = (e) => {
        e.preventDefault();
        if (flow !== state.flow) return;
        const list = [];
        for (const row of rows.children) {
          const name = cleanName(row.querySelector('.cf-name').value);
          const raw = row.querySelector('.cf-phone').value.trim();
          if (!name && !raw) continue;
          const phone = M.parsePhone(raw);
          if (!phone) { err.textContent = t('numberBad'); row.querySelector('.cf-phone').focus(); return; }
          if (!name) { err.textContent = t('nameMissing'); row.querySelector('.cf-name').focus(); return; }
          list.push({ name, phone });
        }
        if (!list.length) { err.textContent = t('needOne'); rows.querySelector('input').focus(); return; }
        V.stopSpeaking();
        clearFallback();
        resolve(list);
      };
    });
  }

  // ------------------------------------------------------------ armed: silent listening

  function stopListening() {
    if (state.listener) { state.listener.stop(); state.listener = null; }
  }

  function primePermissions() {
    // Ask for location and microphone now, while she is setting up, so nothing pops up later.
    if ('geolocation' in navigator) {
      if (state.watchId != null) navigator.geolocation.clearWatch(state.watchId);
      state.watchId = navigator.geolocation.watchPosition(
        (pos) => { state.lastPos = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, source: 'phone GPS' }; },
        () => {},
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 }
      );
    }
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => s.getTracks().forEach((tr) => tr.stop())).catch(() => {});
    }
  }

  function arm() {
    const p = state.profile;
    state.flow++;
    state.mode = 'armed';
    V.setSilenced(true); // from here on: no sound at all
    clearFallback();
    show('s-armed');
    primePermissions();
    state.detector = M.createDetector({
      alert: p.phrases.alert.map(M.tokens),
      escalate: p.phrases.escalate.map(M.tokens),
    });
    stopListening();
    state.listener = V.startContinuous(locale(), onHeard, (st) => {
      if (st === 'error:not-allowed' || st === 'error:service-not-allowed') {
        setStatus('Microphone blocked', 'Allow the microphone for this site (http://localhost or https). Debug → Simulate speech still works.');
      } else if (st === 'error:network') {
        log('Speech service unreachable (the browser recogniser needs internet)');
      }
    });
    refreshStatus();
    log(`Armed: listening in ${I.LANGS[p.lang].english}${V.supported ? '' : ' (no speech recognition in this browser; use Simulate speech)'}`);
  }

  function refreshStatus() {
    const p = state.profile;
    if (!p || !p.name) { setStatus('No profile yet.', ''); return; }
    if (state.alert) {
      setStatus(state.alert.escalated ? 'Alert active, escalated' : 'Alert active',
        `Alert ${state.alert.id}. The pendant stays silent; only a contact with the PIN can mark her safe.`);
    } else if (state.mode === 'armed') {
      setStatus('Armed and listening', profileSummary(p));
    } else {
      setStatus(profileSummary(p), '');
    }
  }

  /** Of the recogniser's guesses for one result, the one closest to either of her sentences. */
  function bestGuess(text, alts) {
    if (!alts || !alts.length) return text;
    const p = state.profile.phrases;
    const score = (g) => {
      const tk = M.tokens(g);
      return Math.max(M.scorePhrase(p.alert.map(M.tokens), tk), M.scorePhrase(p.escalate.map(M.tokens), tk));
    };
    let best = text;
    let top = score(text);
    for (const g of alts) { const s = score(g); if (s > top) { top = s; best = g; } }
    return best;
  }

  function onHeard(heardText, isFinal, id, alts) {
    if (state.mode === 'report') return;
    if (!state.detector) return;
    const text = isFinal ? bestGuess(heardText, alts) : heardText;
    const r = state.detector.feed({ text, isFinal, resultId: id, t: Date.now() });
    $('mAlert').value = r.scores.alert; $('oAlert').textContent = r.scores.alert.toFixed(2);
    $('mEsc').value = r.scores.escalate; $('oEsc').textContent = r.scores.escalate.toFixed(2);
    $('heightened').textContent = r.heightened.alert || r.heightened.escalate
      ? 'Heightened listening on: 0.6 is enough for the next 30 s.'
      : 'Alert at 0.75, or two hits at 0.6 within 6 s. A near miss (0.5) lowers the bar to 0.6 for 30 s.';
    $('lastHeard').textContent = `Heard${isFinal ? '' : ' (still listening)'}: “${text}”`;

    // Speech that fired a sentence is already recorded with that event, so don't add it twice.
    if (isFinal && !r.fired.length && state.alert && state.alert.id && text.trim() && M.phraseSimilarity(text, state.triggerText) < 0.9) {
      api(`/api/alerts/${state.alert.id}/transcript`, { text }).catch(() => {});
    }
    if (!r.fired.length) return;
    if ($('otherSpeaker').checked) { log(`Matched "${text}", but the speaker check failed (simulated): ignored`); return; }

    if (r.fired.includes('escalate')) {
      log(`Second sentence detected (${r.scores.escalate.toFixed(2)})`);
      startAlert(text, r.scores.escalate).then(() => escalate(text, r.scores.escalate));
    } else if (r.fired.includes('alert')) {
      if (state.alert) log('Alert sentence heard again; alert already active');
      else { log(`Alert sentence detected (${r.scores.alert.toFixed(2)})`); startAlert(text, r.scores.alert); }
    }
  }

  function currentLocation() {
    if (state.lastPos) return Promise.resolve(state.lastPos);
    return new Promise((resolve) => {
      const fallback = () => resolve({ ...jitter(DEMO_LOCATION), accuracy: 1500, source: 'demo location (GPS unavailable)' });
      if (!('geolocation' in navigator)) return fallback();
      const timer = setTimeout(fallback, 2500);
      navigator.geolocation.getCurrentPosition(
        (pos) => { clearTimeout(timer); state.lastPos = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, source: 'phone GPS' }; resolve(state.lastPos); },
        () => { clearTimeout(timer); fallback(); },
        { enableHighAccuracy: true, timeout: 2500, maximumAge: 30000 }
      );
    });
  }

  function jitter(p) {
    return { lat: p.lat + (Math.random() - 0.5) * 0.0008, lng: p.lng + (Math.random() - 0.5) * 0.0008 };
  }

  function channel() { return $('phoneOff').checked ? 'pendant' : 'phone'; }

  function startAlert(text, score) {
    if (state.alert) return Promise.resolve(state.alert);
    if (state.alertStarting) return state.alertStarting;
    state.triggerText = text;
    state.alertStarting = (async () => {
      const location = await currentLocation();
      const body = { profileId: state.profile.id, location, trigger: text, score, channel: channel() };
      let a;
      try {
        a = await api('/api/alerts', body);
      } catch (e) {
        if (e.status === 404) { await registerProfile(state.profile); a = await api('/api/alerts', body); } else throw e;
      }
      state.alert = { id: a.id, escalated: a.escalated };
      log(`Alert ${a.id} sent: SMS to ${state.profile.contacts.map((c) => c.name).join(', ')}`);
      startEvidence();
      refreshStatus();
      return state.alert;
    })().catch((e) => { log(`Could not send the alert: ${e.message}`); state.alert = null; throw e; })
      .finally(() => { state.alertStarting = null; });
    return state.alertStarting.catch(() => null);
  }

  async function escalate(text, score) {
    if (!state.alert || state.alert.escalated) return;
    try {
      await api(`/api/alerts/${state.alert.id}/escalate`, { trigger: text, score });
      state.alert.escalated = true;
      log('Escalated: 112 Police and 181 Women Helpline flagged (simulated)');
      refreshStatus();
    } catch (e) { log(`Escalation failed: ${e.message}`); }
  }

  // Evidence: location every 15 s, audio in 10 s clips.
  function startEvidence() {
    clearInterval(state.locTimer);
    state.locTimer = setInterval(async () => {
      if (!state.alert) return;
      const loc = state.lastPos ? { ...state.lastPos } : { ...jitter(DEMO_LOCATION), accuracy: 1500, source: 'demo location (GPS unavailable)' };
      if (channel() === 'pendant') loc.source = `pendant GNSS (simulated)`;
      api(`/api/alerts/${state.alert.id}/location`, loc).catch(() => {});
    }, 15000);
    startAudio();
  }

  async function startAudio() {
    if (!window.MediaRecorder || !navigator.mediaDevices) { log('Audio recording is not supported in this browser'); return; }
    try {
      state.audio.stream = await Promise.race([
        navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('no answer from the microphone')), 8000)),
      ]);
    } catch (e) { log(`Evidence audio unavailable: ${e.message}`); return; }
    if (!state.alert) { state.audio.stream.getTracks().forEach((tr) => tr.stop()); state.audio.stream = null; return; }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    state.audio.on = true;
    const cycle = () => {
      if (!state.audio.on || !state.alert) return;
      // A fresh recorder per clip, so every 10 s clip plays on its own.
      const rec = new MediaRecorder(state.audio.stream, mime ? { mimeType: mime } : undefined);
      state.audio.rec = rec;
      const parts = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
      rec.onstop = () => {
        const blob = new Blob(parts, { type: (rec.mimeType || mime || 'audio/webm') });
        if (blob.size && state.alert) {
          api(`/api/alerts/${state.alert.id}/audio`, blob).catch((e) => log(`Audio upload failed: ${e.message}`));
        }
        cycle();
      };
      rec.start();
      setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 10000);
    };
    cycle();
  }

  function stopEvidence() {
    clearInterval(state.locTimer);
    state.audio.on = false;
    if (state.audio.rec && state.audio.rec.state !== 'inactive') {
      try { state.audio.rec.stop(); } catch (e) { /* noop */ }
    }
    if (state.audio.stream) state.audio.stream.getTracks().forEach((tr) => tr.stop());
    state.audio.stream = null;
  }

  // ------------------------------------------------------------ after "Mark safe"

  let reportParts = [];
  let reportAlertId = null;
  let reportFinished = false;

  async function startReport(alertId) {
    stopEvidence();
    stopListening();
    state.alert = null;
    state.detector = null;
    reportAlertId = alertId;
    reportParts = [];
    reportFinished = false;
    state.mode = 'report';
    V.setSilenced(false);
    show('s-report');
    $('account').innerHTML = '';
    $('reportInterim').textContent = '';
    $('reportDone').hidden = true;
    $('btnFinish').hidden = false;
    $('reportListen').hidden = false;
    $('device').classList.add('is-listening');
    $('reportPrompt').lang = lang();
    $('reportPrompt').textContent = t('reportIntro');
    setStatus('Marked safe by a contact', `She can now describe what happened. End with “${I.LANGS[lang()].done[0]}”, or tap Finish.`);
    log('Marked safe on the dashboard. Report mode.');
    await V.speak(t('reportIntro'), locale());
    if (state.mode !== 'report' || reportFinished) return;
    state.listener = V.startContinuous(locale(), (text, isFinal) => {
      if (!isFinal) { if (!reportFinished) $('reportInterim').textContent = text; return; }
      reportText(text);
    });
  }

  function reportText(text) {
    if (reportFinished) return;
    $('reportInterim').textContent = '';
    const stripped = I.stripDone(lang(), text);
    if (stripped !== null) {
      if (stripped) addAccount(stripped);
      finishReport();
    } else if (text.trim()) addAccount(text.trim());
  }

  /** Simulated speech: in report mode it is never dropped, even while the prompt is spoken. */
  function simulate(text) {
    if (V.inject(text)) return;
    if (state.mode === 'report' && !reportFinished) { V.stopSpeaking(); reportText(text); return; }
    log('Nothing is listening right now');
  }

  function addAccount(text) {
    reportParts.push(text);
    const p = document.createElement('p');
    p.textContent = text;
    $('account').append(p);
  }

  async function finishReport() {
    if (reportFinished) return;
    reportFinished = true;
    stopListening();
    $('btnFinish').hidden = true;
    $('reportListen').hidden = true;
    $('device').classList.remove('is-listening');
    $('reportPrompt').textContent = 'Writing your complaint draft…';
    try {
      await api(`/api/alerts/${reportAlertId}/report`, { text: reportParts.join('. ') });
      $('reportPrompt').textContent = t('reportDone');
      $('reportDoneText').textContent = 'The draft is on the dashboard. Read and correct it before filing.';
      $('reportDownload').href = `/api/alerts/${reportAlertId}/report.txt`;
      $('reportDone').hidden = false;
      await V.speak(t('reportDone'), locale());
    } catch (e) {
      $('reportPrompt').textContent = `Could not create the draft: ${e.message}`;
      $('reportDone').hidden = false;
    }
  }

  // ------------------------------------------------------------ live events from the server

  function connectEvents() {
    if (state.events) state.events.close();
    const es = new EventSource('/api/stream');
    state.events = es;
    es.addEventListener('alert', (e) => {
      const a = JSON.parse(e.data);
      if (state.alert && a.id === state.alert.id && a.status === 'resolved') startReport(a.id);
    });
    es.addEventListener('reset', () => {
      log('Dashboard reset the demo');
      if (state.alert) { stopEvidence(); state.alert = null; }
      if (state.profile && state.profile.name && state.profile.pin) {
        registerProfile(state.profile).catch(() => {});
        if (state.mode === 'armed' && state.detector) state.detector.reset();
      }
      refreshStatus();
    });
  }

  // ------------------------------------------------------------ controls

  async function useProfile(p, how) {
    state.flow++;
    V.cancelListen();
    V.stopSpeaking();
    stopEvidence();
    state.alert = null;
    state.profile = p;
    saveProfile(p);
    try {
      await registerProfile(p);
    } catch (e) {
      setStatus('Could not reach the Kavach server', e.message);
      return;
    }
    log(`${how}: ${profileSummary(p)}`);
    arm();
  }

  function init() {
    const saved = loadProfile();
    if (saved && saved.name) {
      $('btnResume').hidden = false;
      $('btnResume').textContent = `Resume saved profile (${saved.name})`;
      state.profile = saved;
      refreshStatus();
    }
    if (!window.isSecureContext) {
      $('introNote').textContent = 'The microphone only works on http://localhost or https. Open this page that way, or use Debug → Simulate speech.';
      $('introNote').classList.add('warn');
    } else if (!V.supported) {
      $('introNote').textContent = 'This browser has no speech recognition. Use Chrome or Edge for voice, or tap and type your answers here.';
      $('introNote').classList.add('warn');
    }

    $('btnStart').onclick = () => runSetup();
    $('btnResume').onclick = () => useProfile(loadProfile(), 'Resumed saved profile');
    $('btnDemo').onclick = () => useProfile(JSON.parse(JSON.stringify(DEMO)), 'Loaded demo profile');
    $('btnFinish').onclick = () => finishReport();
    $('btnRearm').onclick = () => { if (state.profile) arm(); };
    $('btnForget').onclick = () => {
      state.flow++;
      V.cancelListen();
      stopListening();
      stopEvidence();
      localStorage.removeItem(STORE);
      state.profile = null;
      state.alert = null;
      state.mode = 'intro';
      V.setSilenced(false);
      $('btnResume').hidden = true;
      show('s-intro');
      refreshStatus();
      log('Saved profile forgotten');
    };

    $('phoneOff').onchange = () => {
      const ch = channel();
      log(ch === 'pendant' ? 'Phone disconnected: pendant continues on its own SIM (simulated)' : 'Phone reconnected');
      if (state.alert) api(`/api/alerts/${state.alert.id}/channel`, { channel: ch }).catch(() => {});
    };

    $('simForm').onsubmit = (e) => {
      e.preventDefault();
      const text = $('simText').value.trim();
      if (!text) return;
      simulate(text);
      $('simText').value = '';
    };
    const chips = [
      ['Alert sentence', 'मेरे जूते टूट गए हैं'],
      ['Shuffled', 'टूट गए मेरे जूते'],
      ['Second sentence', 'नौ बजे से पहले बिल्ली को खाना देना'],
      ['Yes', 'yes'],
      ['Done', 'done'],
    ];
    for (const [label, text] of chips) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = label;
      b.title = text;
      b.onclick = () => simulate(text);
      $('simChips').append(b);
    }

    connectEvents();
  }

  init();
})();
