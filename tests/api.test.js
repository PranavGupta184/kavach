// End-to-end alert lifecycle through the HTTP API, with no keys set (mock SMS, template report).
const test = require('node:test');
const assert = require('node:assert/strict');

delete process.env.TWILIO_ACCOUNT_SID;
const app = require('../server/index.js');

let server;
let base;

test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

async function call(method, path, body, headers) {
  const res = await fetch(base + path, {
    method,
    headers: body && !(body instanceof Uint8Array) ? { 'Content-Type': 'application/json', ...headers } : headers,
    body: body instanceof Uint8Array ? body : body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

test('home page is the Kavach site, not a default page', async () => {
  const res = await fetch(base + '/');
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(html, /Kavach/);
  assert.match(html, /dial <strong>112<\/strong>/);
});

test('rejects bad profiles', async () => {
  assert.equal((await call('POST', '/api/profiles', { name: 'A', contacts: [], pin: '1234' })).status, 400);
  assert.equal((await call('POST', '/api/profiles', { name: 'A', contacts: [{ name: 'M', phone: '12345' }], pin: '1234' })).status, 400);
  assert.equal((await call('POST', '/api/profiles', { name: 'A', contacts: [{ name: 'M', phone: '9830012345' }], pin: '12' })).status, 400);
});

test('full alert lifecycle', async () => {
  const p = await call('POST', '/api/profiles', {
    id: 'test-priya', name: 'Priya', lang: 'hi', pin: '1234',
    contacts: [{ name: 'Mummy', phone: '9830012345' }, { name: 'Didi', phone: '9876543210' }],
  });
  assert.equal(p.status, 200);

  const a = await call('POST', '/api/alerts', {
    profileId: 'test-priya', trigger: 'Did the tailor finish my green kurta', score: 1,
    location: { lat: 22.5726, lng: 88.3639, accuracy: 20, source: 'phone GPS' }, channel: 'phone',
  });
  assert.equal(a.status, 201);
  const id = a.data.id;
  assert.equal(a.data.sms.length, 2);
  assert.match(a.data.sms[0].body, /^KAVACH ALERT: Priya has asked for help\. Location: https:\/\/maps\.google\.com\/\?q=22\.57260,88\.36390\. Time: \d\d:\d\d IST\. Live: http:\/\/127\.0\.0\.1:\d+\/alert\//);
  assert.equal(a.data.sms[0].status, 'mock');
  assert.equal('pinHash' in a.data, false, 'the PIN hash must never be sent to browsers');

  // A second trigger while active returns the same alert, no duplicate SMS
  const again = await call('POST', '/api/alerts', { profileId: 'test-priya' });
  assert.equal(again.data.id, id);
  assert.equal((await call('GET', '/api/outbox')).data.length, 2);

  assert.equal((await call('POST', `/api/alerts/${id}/transcript`, { text: 'who are you' })).status, 200);
  assert.equal((await call('POST', `/api/alerts/${id}/location`, { lat: 22.5729, lng: 88.364, source: 'phone GPS' })).status, 200);
  assert.equal((await call('POST', `/api/alerts/${id}/channel`, { channel: 'pendant' })).status, 200);

  const clip = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3]);
  const up = await call('POST', `/api/alerts/${id}/audio`, clip, { 'Content-Type': 'audio/webm;codecs=opus' });
  assert.equal(up.status, 200);
  const got = await fetch(`${base}/api/alerts/${id}/audio/0`);
  assert.equal(got.headers.get('content-type'), 'audio/webm');
  assert.equal((await got.arrayBuffer()).byteLength, clip.length);

  const esc = await call('POST', `/api/alerts/${id}/escalate`, { trigger: "Feed the neighbour's cat before nine" });
  assert.equal(esc.data.escalated, true);

  // Report is locked until she is marked safe
  assert.equal((await call('POST', `/api/alerts/${id}/report`, { text: 'x' })).status, 409);

  const wrong = await call('POST', `/api/alerts/${id}/resolve`, { pin: '0000' });
  assert.equal(wrong.status, 403);
  assert.equal((await call('GET', `/api/alerts/${id}`)).data.status, 'active');

  const ok = await call('POST', `/api/alerts/${id}/resolve`, { pin: '1234', by: 'Mummy' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.status, 'resolved');
  assert.equal(ok.data.resolvedBy, 'Mummy');

  // After resolve, evidence uploads stop
  assert.equal((await call('POST', `/api/alerts/${id}/location`, { lat: 1, lng: 1 })).status, 409);

  const rep = await call('POST', `/api/alerts/${id}/report`, { text: 'A man followed me from the bus stop' });
  assert.equal(rep.status, 200);
  assert.equal(rep.data.source, 'template');
  assert.match(rep.data.text, /A man followed me from the bus stop/);
  assert.match(rep.data.text, /dial 112/);

  const txt = await fetch(`${base}/api/alerts/${id}/report.txt`);
  assert.match(txt.headers.get('content-disposition'), /attachment/);

  const live = await fetch(`${base}/alert/${id}`, { redirect: 'manual' });
  assert.equal(live.status, 302);
  assert.equal(live.headers.get('location'), `/dashboard.html?alert=${id}`);
});

test('wrong PINs lock out after five tries', async () => {
  await call('POST', '/api/profiles', { id: 'test-lock', name: 'R', pin: '4321', contacts: [{ name: 'M', phone: '9830012345' }] });
  const a = await call('POST', '/api/alerts', { profileId: 'test-lock' });
  for (let i = 0; i < 4; i++) {
    const r = await call('POST', `/api/alerts/${a.data.id}/resolve`, { pin: '0000' });
    assert.equal(r.status, 403);
    assert.match(r.data.error, new RegExp(`${4 - i} tr(y|ies) left`));
  }
  const fifth = await call('POST', `/api/alerts/${a.data.id}/resolve`, { pin: '0000' });
  assert.equal(fifth.status, 429, 'the fifth wrong PIN locks Mark safe and says so');
  assert.match(fifth.data.error, /locked/);
  assert.equal((await call('POST', `/api/alerts/${a.data.id}/resolve`, { pin: '4321' })).status, 429, 'even the right PIN waits out the lock');
});

test('alert for an unknown profile explains what to do', async () => {
  const r = await call('POST', '/api/alerts', { profileId: 'nobody' });
  assert.equal(r.status, 404);
  assert.match(r.data.error, /resume or load a profile/);
});
