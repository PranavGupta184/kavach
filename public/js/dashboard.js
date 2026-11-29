/*
 * Kavach family / police dashboard: live alerts over Server-Sent Events.
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const state = {
    alerts: new Map(),
    outbox: [],
    selected: new URLSearchParams(location.search).get('alert'),
    config: null,
    map: null,
    marker: null,
    trail: null,
    circle: null,
    mapAlertId: null,
    renderedClips: new Map(),
  };
  const baseTitle = document.title;

  // Everything in India time, matching the SMS and the complaint draft.
  const IST = { timeZone: 'Asia/Kolkata', hour12: false };
  const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { ...IST, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const shortTime = (iso) => `${new Date(iso).toLocaleTimeString('en-IN', { ...IST, hour: '2-digit', minute: '2-digit' })} IST`;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function sorted() {
    return [...state.alerts.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  function statusOf(a) {
    if (a.status === 'resolved') return { label: 'Safe', cls: 'pill-safe' };
    if (a.escalated) return { label: 'Escalated', cls: 'pill-esc' };
    return { label: 'Active alert', cls: 'pill-alert' };
  }

  function elapsed(a) {
    const end = a.resolvedAt ? new Date(a.resolvedAt) : new Date();
    const s = Math.max(0, Math.round((end - new Date(a.createdAt)) / 1000));
    const m = Math.floor(s / 60);
    return m ? `${m} min ${s % 60} s` : `${s} s`;
  }

  // ---------------------------------------------------------------- render

  function renderModes() {
    const c = state.config;
    if (!c) return;
    const box = $('modes');
    box.innerHTML = '';
    box.append(
      el('span', c.smsMode === 'mock' ? 'mode mode-off' : 'mode mode-on',
        c.smsMode === 'mock' ? 'SMS: mock outbox (Twilio key not set, nothing is really sent)' : 'SMS: sending through Twilio'),
      el('span', c.reportMode === 'template' ? 'mode mode-off' : 'mode mode-on',
        c.reportMode === 'template' ? 'Complaint draft: template (Claude key not set)' : 'Complaint draft: written with Claude')
    );
  }

  function renderList() {
    const list = $('alertList');
    list.innerHTML = '';
    const all = sorted();
    $('emptyList').hidden = all.length > 0;
    for (const a of all) {
      const st = statusOf(a);
      const li = el('li');
      const b = el('button', `alert-item${a.id === state.selected ? ' selected' : ''}`);
      b.type = 'button';
      b.append(el('span', 'ai-name', a.name), el('span', `pill ${st.cls}`, st.label), el('span', 'ai-time muted small', `${shortTime(a.createdAt)}, alerted ${a.contacts.map((c) => c.name).join(', ')}`));
      b.onclick = () => select(a.id);
      if (a.id === state.selected) b.setAttribute('aria-current', 'true');
      li.append(b);
      list.append(li);
    }
    const active = all.filter((a) => a.status !== 'resolved').length;
    document.title = active ? `(${active}) Active alert: ${baseTitle}` : baseTitle;
  }

  function select(id) {
    state.selected = id;
    history.replaceState(null, '', id ? `?alert=${encodeURIComponent(id)}` : location.pathname);
    $('safeError').textContent = '';
    renderList();
    renderSelected();
  }

  function renderSelected() {
    const a = state.alerts.get(state.selected);
    $('alertMain').hidden = !a;
    $('alertSide').hidden = !a;
    if (!a) return;
    const st = statusOf(a);
    document.body.classList.toggle('is-alert', a.status !== 'resolved');

    $('aName').textContent = a.status === 'resolved' ? `${a.name} is marked safe` : `${a.name} needs help`;
    $('aMeta').textContent = `Started ${shortTime(a.createdAt)}, ${a.status === 'resolved' ? 'lasted' : 'running for'} ${elapsed(a)}. Alerted ${a.contacts.map((c) => c.name).join(', ')}.`;
    $('aStatus').textContent = st.label;
    $('aStatus').className = `pill pill-lg ${st.cls}`;

    const banner = $('channelBanner');
    banner.hidden = a.channel !== 'pendant';
    banner.textContent = 'Her phone is disconnected. The alert continues via the pendant SIM (simulated).';

    renderMap(a);
    renderTimeline(a);
    renderClips(a);
    renderSafe(a);
    renderHelplines(a);
    renderOutbox(a);
    renderReport(a);
  }

  function renderMap(a) {
    const last = a.locations[a.locations.length - 1];
    const caption = $('mapCaption');
    if (!last) { caption.textContent = 'Waiting for her location…'; return; }
    const gmaps = `https://maps.google.com/?q=${last.lat},${last.lng}`;
    caption.innerHTML = '';
    caption.append(
      `${last.lat.toFixed(5)}, ${last.lng.toFixed(5)} from ${last.source}${last.accuracy ? ` (±${last.accuracy} m)` : ''}. Updated ${time(last.at)}, ${a.locations.length} point${a.locations.length === 1 ? '' : 's'} so far. `
    );
    const link = el('a', null, 'Open in Google Maps');
    link.href = gmaps; link.target = '_blank'; link.rel = 'noopener';
    caption.append(link);

    if (!window.L) {
      $('map').hidden = true;
      const fb = $('mapFallback');
      fb.hidden = false;
      fb.textContent = `Map tiles need internet. Last location: ${last.lat.toFixed(5)}, ${last.lng.toFixed(5)}`;
      return;
    }
    const pts = a.locations.map((p) => [p.lat, p.lng]);
    if (!state.map) {
      state.map = L.map('map', { zoomControl: true, attributionControl: true });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution: '&copy; OpenStreetMap contributors',
      }).addTo(state.map);
    }
    const icon = L.divIcon({ className: 'pulse-marker', iconSize: [22, 22], html: '<span></span>' });
    if (!state.marker) {
      state.marker = L.marker(pts[pts.length - 1], { icon }).addTo(state.map);
      state.trail = L.polyline(pts, { color: '#3d2f8f', weight: 3, opacity: 0.6 }).addTo(state.map);
      state.circle = L.circle(pts[pts.length - 1], { radius: last.accuracy || 30, color: '#3d2f8f', weight: 1, fillOpacity: 0.08 }).addTo(state.map);
    } else {
      state.marker.setLatLng(pts[pts.length - 1]);
      state.trail.setLatLngs(pts);
      state.circle.setLatLng(pts[pts.length - 1]).setRadius(last.accuracy || 30);
    }
    if (state.mapAlertId !== a.id) {
      state.map.setView(pts[pts.length - 1], 16);
      state.mapAlertId = a.id;
    } else if (!state.map.getBounds().contains(pts[pts.length - 1])) {
      state.map.panTo(pts[pts.length - 1]);
    }
    setTimeout(() => state.map.invalidateSize(), 50);
  }

  function renderTimeline(a) {
    const ol = $('timeline');
    ol.innerHTML = '';
    const items = [
      ...a.transcript.map((x) => ({ at: x.at, kind: 'speech', text: x.text, via: x.via })),
      ...a.events.map((e) => ({ at: e.at, kind: e.type, text: e.text })),
    ].sort((x, y) => x.at.localeCompare(y.at));
    for (const it of items) {
      const li = el('li', `tl tl-${it.kind}`);
      li.append(el('time', null, time(it.at)));
      if (it.kind === 'speech') {
        const q = el('q', null, it.text);
        li.append(q);
        if (it.via === 'pendant') li.append(el('span', 'via', 'via pendant SIM (simulated)'));
      } else {
        li.append(el('span', null, it.text));
      }
      ol.append(li);
    }
    if (!items.length) ol.append(el('li', 'muted', 'Nothing yet.'));
  }

  function renderClips(a) {
    const ol = $('clips');
    if (!a.audio.length) { ol.innerHTML = ''; ol.append(el('li', 'muted small', 'The first clip arrives about 10 seconds after the alert.')); return; }
    if (ol.dataset.alert !== a.id) { ol.innerHTML = ''; ol.dataset.alert = a.id; }
    const placeholder = ol.querySelector('.muted');
    if (placeholder) placeholder.remove();
    // Append only new clips so a playing clip isn't interrupted.
    const have = ol.children.length;
    for (const c of a.audio.slice(have)) {
      const li = el('li', 'clip');
      li.append(el('span', 'small', `${time(c.at)}, ${Math.max(1, Math.round(c.size / 1024))} KB${c.via === 'pendant' ? ', via pendant SIM (simulated)' : ''}`));
      const au = document.createElement('audio');
      au.controls = true;
      au.preload = 'none';
      au.src = c.url;
      li.append(au);
      ol.append(li);
    }
  }

  function renderSafe(a) {
    const resolved = a.status === 'resolved';
    $('safeForm').hidden = resolved;
    $('safeDone').hidden = !resolved;
    if (resolved) $('safeDone').textContent = `Marked safe by ${a.resolvedBy} at ${shortTime(a.resolvedAt)}. She can now describe what happened on the pendant.`;
    $('safePanel').classList.toggle('done', resolved);
  }

  function renderHelplines(a) {
    for (const [id, name] of [['p112', 'Police control room'], ['p181', 'Women Helpline']]) {
      const panel = $(id);
      panel.classList.toggle('lit', a.escalated);
      const body = $(`${id}Body`);
      if (a.escalated) {
        const loc = a.locations[a.locations.length - 1];
        body.textContent = `Flagged at ${shortTime(a.escalatedAt)}. ${name} would receive ${a.name}'s live location${loc ? ` (${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)})` : ''} and audio. Simulated: no real call is placed.`;
      } else {
        body.textContent = 'Lights up if she says her second sentence.';
      }
    }
  }

  function renderOutbox(a) {
    const ul = $('outbox');
    ul.innerHTML = '';
    const items = state.outbox.filter((m) => m.alertId === a.id);
    if (!items.length) { ul.append(el('li', 'muted small', 'No messages yet.')); return; }
    for (const m of items) {
      const li = el('li', 'sms');
      const head = el('div', 'sms-head');
      head.append(el('strong', null, `${m.toName}, ${m.to.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3')}`),
        el('span', `sms-status sms-${m.status}`, m.status === 'mock' ? 'mock' : m.status));
      li.append(head, el('p', 'sms-body', m.body));
      if (m.error) li.append(el('p', 'form-error small', m.error));
      ul.append(li);
    }
  }

  function renderReport(a) {
    const r = a.report;
    $('reportPanel').hidden = !r;
    if (!r) return;
    if (r.status === 'writing') {
      $('reportSource').textContent = 'Writing the draft…';
      $('reportText').textContent = r.account ? `Her account: “${r.account}”` : '';
      $('reportDl').hidden = true;
      return;
    }
    $('reportSource').textContent = (r.source === 'claude' ? 'Written with Claude from her account and the alert record.' : 'Built from her account and the alert record (template).') + (r.note ? ` ${r.note}` : '') + ' Read and correct it before filing.';
    $('reportText').textContent = r.text;
    $('reportDl').hidden = false;
    $('reportDl').href = `/api/alerts/${a.id}/report.txt`;
  }

  // ---------------------------------------------------------------- actions

  $('safeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const a = state.alerts.get(state.selected);
    if (!a) return;
    $('safeError').textContent = '';
    const pin = $('safePin').value.trim();
    if (!/^\d{4}$/.test(pin)) { $('safeError').textContent = 'Enter her 4-digit PIN.'; return; }
    try {
      const res = await fetch(`/api/alerts/${a.id}/resolve`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin, by: $('safeBy').value.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { $('safeError').textContent = data.error || 'Could not mark safe.'; return; }
      $('safePin').value = '';
      upsert(data);
    } catch (err) {
      $('safeError').textContent = 'Could not reach the Kavach server.';
    }
  });

  $('btnReset').addEventListener('click', async () => {
    if (!confirm('Clear all alerts, SMS and registered profiles from this demo server?')) return;
    await fetch('/api/reset', { method: 'POST' }).catch(() => {});
  });

  // ---------------------------------------------------------------- live data

  function chime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.65);
    } catch (e) { /* audio blocked until the page is clicked */ }
  }

  function upsert(a) {
    const isNew = !state.alerts.has(a.id);
    state.alerts.set(a.id, a);
    if (isNew && a.status !== 'resolved') {
      chime();
      if (!state.selected || !state.alerts.has(state.selected) || state.alerts.get(state.selected).status === 'resolved') state.selected = a.id;
    }
    if (!state.selected) state.selected = a.id;
    renderList();
    if (a.id === state.selected) renderSelected();
  }

  function connect() {
    const es = new EventSource('/api/stream');
    es.onopen = () => { $('conn').textContent = 'Live'; $('conn').className = 'conn conn-on'; };
    es.onerror = () => { $('conn').textContent = 'Reconnecting…'; $('conn').className = 'conn conn-off'; };
    es.addEventListener('snapshot', (e) => {
      const d = JSON.parse(e.data);
      state.config = d.config;
      state.outbox = d.outbox;
      state.alerts = new Map(d.alerts.map((a) => [a.id, a]));
      if (!state.selected || !state.alerts.has(state.selected)) {
        const first = sorted()[0];
        state.selected = first ? first.id : null;
      }
      renderModes();
      renderList();
      renderSelected();
    });
    es.addEventListener('alert', (e) => upsert(JSON.parse(e.data)));
    es.addEventListener('sms', (e) => {
      const m = JSON.parse(e.data);
      const i = state.outbox.findIndex((x) => x.id === m.id);
      if (i >= 0) state.outbox[i] = m; else state.outbox.push(m);
      if (m.alertId === state.selected) { const a = state.alerts.get(state.selected); if (a) renderOutbox(a); }
    });
    es.addEventListener('reset', () => {
      state.alerts.clear();
      state.outbox = [];
      state.selected = null;
      state.mapAlertId = null;
      if (state.marker) { state.marker.remove(); state.trail.remove(); state.circle.remove(); state.marker = null; }
      $('clips').dataset.alert = '';
      document.body.classList.remove('is-alert');
      history.replaceState(null, '', location.pathname);
      renderList();
      renderSelected();
    });
  }

  // Keep "running for" ticking.
  setInterval(() => {
    const a = state.alerts.get(state.selected);
    if (a && a.status !== 'resolved') {
      $('aMeta').textContent = `Started ${shortTime(a.createdAt)}, running for ${elapsed(a)}. Alerted ${a.contacts.map((c) => c.name).join(', ')}.`;
    }
  }, 1000);

  connect();
})();
