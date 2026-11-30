/*
 * Kavach server: profiles, the alert lifecycle, a live event stream for the dashboard,
 * evidence (location + audio), PIN-protected "Mark safe", and the complaint draft.
 * State is in memory on purpose: no database, nothing to set up.
 */
'use strict';

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const sms = require('./sms');
const report = require('./report');

const PORT = Number(process.env.PORT) || 3000;
const MAX_AUDIO_CHUNKS = 90;           // ~15 minutes of 10 s clips per alert
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const PIN_TRIES = 5;
const PIN_LOCK_MS = 60 * 1000;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '200kb' }));

// ------------------------------------------------------------------ state

const profiles = new Map(); // id -> profile
const alerts = new Map();   // id -> alert
let outbox = [];            // SMS entries, newest last
const clients = new Set();  // SSE responses

function now() { return new Date().toISOString(); }
function hashPin(profileId, pin) {
  return crypto.createHash('sha256').update(`${profileId}:${pin}`).digest('hex');
}

function publicBase(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  return `${req.protocol}://${req.get('host')}`;
}

function istTime(iso) {
  return new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
}

function view(alert) {
  const { audio, audioSeq, pinTries, lockedUntil, pinHash, ...rest } = alert;
  const lockMs = Math.max(0, lockedUntil - Date.now());
  return {
    ...rest,
    // Each clip keeps its own number, so URLs stay right after the oldest clips are dropped.
    audio: audio.map((a) => ({ n: a.seq, at: a.at, size: a.data.length, type: a.type, via: a.via, url: `/api/alerts/${alert.id}/audio/${a.seq}` })),
    locked: lockMs > 0,
    lockMs,
  };
}

function config() {
  return { smsMode: sms.mode() };
}

// ------------------------------------------------------------------ live stream

function send(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
function broadcast(event, data) {
  for (const res of clients) send(res, event, data);
}
function pushAlert(alert) { broadcast('alert', view(alert)); }

app.get('/api/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('retry: 2000\n\n');
  send(res, 'snapshot', { alerts: [...alerts.values()].map(view), outbox, config: config() });
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => { clearInterval(ping); clients.delete(res); });
});

// ------------------------------------------------------------------ helpers

function getAlert(req, res) {
  const alert = alerts.get(req.params.id);
  if (!alert) { res.status(404).json({ error: 'Alert not found' }); return null; }
  return alert;
}
function requireActive(alert, res) {
  if (alert.status === 'resolved') { res.status(409).json({ error: 'This alert has been marked safe' }); return false; }
  return true;
}
function addEvent(alert, type, text, extra) {
  alert.events.push({ at: now(), type, text, ...(extra || {}) });
}
function validLocation(loc) {
  return loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng) && Math.abs(loc.lat) <= 90 && Math.abs(loc.lng) <= 180;
}
function addLocation(alert, loc) {
  if (!validLocation(loc)) return;
  alert.locations.push({
    lat: loc.lat, lng: loc.lng,
    accuracy: Number.isFinite(loc.accuracy) ? Math.round(loc.accuracy) : null,
    source: String(loc.source || 'phone GPS').slice(0, 60),
    via: alert.channel,
    at: now(),
  });
  if (alert.locations.length > 500) alert.locations.shift();
}
function cleanText(s, max) { return String(s || '').replace(/\s+/g, ' ').trim().slice(0, max || 2000); }

// ------------------------------------------------------------------ API

app.get('/api/health', (req, res) => res.json({ ok: true, ...config() }));
app.get('/api/config', (req, res) => res.json(config()));

// Register or update her profile. Phrases never leave the pendant; the server only needs
// who to alert and a hash of her PIN.
app.post('/api/profiles', (req, res) => {
  const b = req.body || {};
  const name = cleanText(b.name, 60);
  const contacts = Array.isArray(b.contacts) ? b.contacts : [];
  const pin = String(b.pin || '');
  if (!name) return res.status(400).json({ error: 'Name is required' });
  if (contacts.length < 1 || contacts.length > 5) return res.status(400).json({ error: 'Choose 1 to 5 contacts' });
  const clean = [];
  for (const c of contacts) {
    const phone = String(c.phone || '').replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(phone)) return res.status(400).json({ error: `Invalid mobile number for ${cleanText(c.name, 40) || 'a contact'}` });
    clean.push({ name: cleanText(c.name, 40) || 'Contact', phone });
  }
  if (!/^\d{4}$/.test(pin)) return res.status(400).json({ error: 'PIN must be 4 digits' });
  const id = /^[a-zA-Z0-9-]{8,64}$/.test(String(b.id || '')) ? String(b.id) : crypto.randomUUID();
  const profile = { id, name, lang: cleanText(b.lang, 5) || 'hi', contacts: clean, pinHash: hashPin(id, pin), updatedAt: now() };
  profiles.set(id, profile);
  res.json({ id, name, lang: profile.lang, contacts: clean });
});

app.get('/api/profiles/:id', (req, res) => {
  const p = profiles.get(req.params.id);
  if (!p) return res.status(404).json({ error: 'Profile not found' });
  const { pinHash, ...pub } = p;
  res.json(pub);
});

app.get('/api/alerts', (req, res) => res.json([...alerts.values()].map(view)));
app.get('/api/alerts/:id', (req, res) => { const a = getAlert(req, res); if (a) res.json(view(a)); });
app.get('/api/outbox', (req, res) => res.json(outbox));

// The alert itself: create it and text every contact she chose.
app.post('/api/alerts', (req, res) => {
  const b = req.body || {};
  const profile = profiles.get(String(b.profileId || ''));
  if (!profile) return res.status(404).json({ error: 'Profile not registered. Open the pendant and resume or load a profile.' });

  const existing = [...alerts.values()].find((a) => a.profileId === profile.id && a.status !== 'resolved');
  if (existing) return res.json(view(existing));

  const id = crypto.randomUUID().slice(0, 8);
  const alert = {
    id,
    profileId: profile.id,
    name: profile.name,
    lang: profile.lang,
    contacts: profile.contacts,
    pinHash: profile.pinHash,
    status: 'active',
    escalated: false,
    escalatedAt: null,
    channel: b.channel === 'pendant' ? 'pendant' : 'phone',
    createdAt: now(),
    resolvedAt: null,
    resolvedBy: null,
    trigger: cleanText(b.trigger, 300),
    score: Number.isFinite(b.score) ? b.score : null,
    locations: [],
    transcript: [],
    audio: [],
    audioSeq: 0,
    events: [],
    sms: [],
    report: null,
    pinTries: 0,
    lockedUntil: 0,
  };
  addLocation(alert, b.location);
  // If she said the escalation sentence first, that sentence started the alert.
  addEvent(alert, 'alert', b.kind === 'escalate' ? 'Escalation sentence detected' : 'Alert sentence detected', { score: alert.score });
  if (alert.trigger) alert.transcript.push({ at: now(), text: alert.trigger, via: alert.channel });
  alerts.set(id, alert);

  const loc = alert.locations[0];
  const mapLink = loc ? `https://maps.google.com/?q=${loc.lat.toFixed(5)},${loc.lng.toFixed(5)}` : 'not available yet';
  const live = `${publicBase(req)}/alert/${id}`;
  for (const c of profile.contacts) {
    const body = `KAVACH ALERT: ${profile.name} has asked for help. Location: ${mapLink}. Time: ${istTime(alert.createdAt)} IST. Live: ${live}`;
    const entry = sms.sendSms({ to: c.phone, toName: c.name, body, alertId: id }, (e) => { broadcast('sms', e); pushAlert(alert); });
    outbox.push(entry);
    alert.sms.push(entry);
    broadcast('sms', entry);
  }
  if (outbox.length > 300) outbox = outbox.slice(-300);
  addEvent(alert, 'sms', `SMS sent to ${profile.contacts.map((c) => c.name).join(', ')}${sms.mode() === 'mock' ? ' (mock outbox)' : ''}`);
  pushAlert(alert);
  res.status(201).json(view(alert));
});

app.post('/api/alerts/:id/location', (req, res) => {
  const alert = getAlert(req, res); if (!alert || !requireActive(alert, res)) return;
  if (!validLocation(req.body)) return res.status(400).json({ error: 'lat and lng are required' });
  addLocation(alert, req.body);
  pushAlert(alert);
  res.json({ ok: true });
});

app.post('/api/alerts/:id/transcript', (req, res) => {
  const alert = getAlert(req, res); if (!alert || !requireActive(alert, res)) return;
  const text = cleanText(req.body && req.body.text, 500);
  if (!text) return res.status(400).json({ error: 'text is required' });
  alert.transcript.push({ at: now(), text, via: alert.channel });
  if (alert.transcript.length > 400) alert.transcript.shift();
  pushAlert(alert);
  res.json({ ok: true });
});

// Phone vs pendant: "phone snatched" moves the alert onto the pendant's own SIM.
app.post('/api/alerts/:id/channel', (req, res) => {
  const alert = getAlert(req, res); if (!alert || !requireActive(alert, res)) return;
  const channel = req.body && req.body.channel === 'pendant' ? 'pendant' : 'phone';
  if (channel !== alert.channel) {
    alert.channel = channel;
    addEvent(alert, 'channel', channel === 'pendant'
      ? 'Phone disconnected. Alert continues via pendant SIM (simulated)'
      : 'Phone reconnected. Alert continues via phone');
    pushAlert(alert);
  }
  res.json({ ok: true, channel });
});

app.post('/api/alerts/:id/audio', express.raw({ type: () => true, limit: MAX_AUDIO_BYTES }), (req, res) => {
  const alert = getAlert(req, res); if (!alert || !requireActive(alert, res)) return;
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Empty audio' });
  const type = String(req.get('content-type') || 'audio/webm').split(';')[0];
  if (!/^audio\/[\w.+-]+$/.test(type)) return res.status(415).json({ error: 'Audio only' });
  const seq = alert.audioSeq++;
  alert.audio.push({ seq, at: now(), type, data: req.body, via: alert.channel });
  if (alert.audio.length > MAX_AUDIO_CHUNKS) alert.audio.shift();
  pushAlert(alert);
  res.json({ ok: true, n: seq });
});

app.get('/api/alerts/:id/audio/:n', (req, res) => {
  const alert = getAlert(req, res); if (!alert) return;
  const clip = alert.audio.find((c) => c.seq === Number(req.params.n));
  if (!clip) return res.status(404).end();
  res.set('Content-Type', clip.type).set('Cache-Control', 'private, max-age=3600').send(clip.data);
});

// Second sentence: light up 112 Police and 181 Women Helpline. Simulated, and labelled so.
app.post('/api/alerts/:id/escalate', (req, res) => {
  const alert = getAlert(req, res); if (!alert || !requireActive(alert, res)) return;
  if (!alert.escalated) {
    alert.escalated = true;
    alert.escalatedAt = now();
    const t = cleanText(req.body && req.body.trigger, 300);
    const lastSaid = alert.transcript[alert.transcript.length - 1];
    // Skip it if the same sentence just started this alert, so it is not listed twice.
    if (t && !(lastSaid && lastSaid.text === t)) alert.transcript.push({ at: now(), text: t, via: alert.channel });
    addEvent(alert, 'escalate', 'Escalation sentence detected. 112 Police and 181 Women Helpline flagged (SIMULATED)', { score: req.body && req.body.score });
  }
  pushAlert(alert);
  res.json(view(alert));
});

// Only a trusted contact with her PIN can end an alert. There is no voice cancel.
app.post('/api/alerts/:id/resolve', (req, res) => {
  const alert = getAlert(req, res); if (!alert) return;
  if (alert.status === 'resolved') return res.json(view(alert));
  if (alert.lockedUntil > Date.now()) {
    return res.status(429).json({ error: `Too many wrong PINs. Try again in ${Math.ceil((alert.lockedUntil - Date.now()) / 1000)} s.` });
  }
  const pin = String((req.body && req.body.pin) || '');
  if (hashPin(alert.profileId, pin) !== alert.pinHash) {
    alert.pinTries += 1;
    addEvent(alert, 'pin', 'Wrong PIN entered on the dashboard');
    if (alert.pinTries >= PIN_TRIES) {
      alert.lockedUntil = Date.now() + PIN_LOCK_MS;
      alert.pinTries = 0;
      pushAlert(alert);
      return res.status(429).json({ error: `Wrong PIN. Too many tries, so Mark safe is locked for ${PIN_LOCK_MS / 1000} s. The alert is still active.` });
    }
    pushAlert(alert);
    const left = PIN_TRIES - alert.pinTries;
    return res.status(403).json({ error: `Wrong PIN. The alert is still active. ${left} ${left === 1 ? 'try' : 'tries'} left before a 1-minute lock.` });
  }
  alert.status = 'resolved';
  alert.resolvedAt = now();
  alert.resolvedBy = cleanText(req.body && req.body.by, 40) || 'a trusted contact';
  addEvent(alert, 'resolve', `Marked safe by ${alert.resolvedBy}`);
  pushAlert(alert);
  res.json(view(alert));
});

// Her spoken account after she is safe -> complaint draft.
app.post('/api/alerts/:id/report', async (req, res) => {
  const alert = getAlert(req, res); if (!alert) return;
  if (alert.status !== 'resolved') return res.status(409).json({ error: 'The report opens after a contact marks her safe' });
  const account = cleanText(req.body && req.body.text, 5000);
  alert.report = { status: 'writing', at: now(), account };
  pushAlert(alert);
  const out = await report.buildReport(alert, account);
  alert.report = { status: 'ready', at: now(), account, text: out.text, source: out.source, note: out.note || null };
  addEvent(alert, 'report', 'Complaint draft ready');
  pushAlert(alert);
  res.json(alert.report);
});

app.get('/api/alerts/:id/report.txt', (req, res) => {
  const alert = getAlert(req, res); if (!alert) return;
  if (!alert.report || !alert.report.text) return res.status(404).send('No report yet');
  res.set('Content-Type', 'text/plain; charset=utf-8')
    .set('Content-Disposition', `attachment; filename="kavach-complaint-${alert.id}.txt"`)
    .send(alert.report.text);
});

app.post('/api/reset', (req, res) => {
  alerts.clear();
  profiles.clear();
  outbox = [];
  broadcast('reset', {});
  res.json({ ok: true });
});

// Live link in the SMS.
app.get('/alert/:id', (req, res) => res.redirect(`/dashboard.html?alert=${encodeURIComponent(req.params.id)}`));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));
app.use((req, res) => res.status(404).sendFile(path.join(__dirname, '..', 'public', 'index.html')));

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ error: status === 413 ? 'Upload too large' : 'Something went wrong on the server' });
});

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kavach is running on http://localhost:${PORT}`);
    console.log(`SMS: ${sms.mode() === 'mock' ? 'mock outbox (Twilio key not set)' : 'Twilio'}`);
  });
}

module.exports = app;
