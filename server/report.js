/*
 * Complaint draft from her spoken account plus what Kavach recorded.
 * Default: a fixed template (no keys needed). With ANTHROPIC_API_KEY set, Claude writes a
 * cleaner English draft that quotes her own words; any failure falls back to the template.
 */
'use strict';

function mode() {
  return process.env.ANTHROPIC_API_KEY ? 'claude' : 'template';
}

function fmtTime(iso) {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

function facts(alert, account) {
  const first = alert.locations[0];
  const last = alert.locations[alert.locations.length - 1];
  return {
    name: alert.name,
    language: alert.lang,
    alertStarted: fmtTime(alert.createdAt),
    markedSafe: alert.resolvedAt ? fmtTime(alert.resolvedAt) : null,
    markedSafeBy: alert.resolvedBy || null,
    firstLocation: first ? `${first.lat.toFixed(5)}, ${first.lng.toFixed(5)} (${first.source})` : 'not available',
    lastLocation: last ? `${last.lat.toFixed(5)}, ${last.lng.toFixed(5)} (${last.source})` : 'not available',
    mapLink: first ? `https://maps.google.com/?q=${first.lat},${first.lng}` : null,
    locationPoints: alert.locations.length,
    audioClips: alert.audio.length,
    escalated: alert.escalated ? `Yes, at ${fmtTime(alert.escalatedAt)} (112 / 181 link simulated in this prototype)` : 'No',
    contactsAlerted: alert.contacts.map((c) => c.name).join(', '),
    speechDuringAlert: alert.transcript.map((x) => `[${fmtTime(x.at)}] ${x.text}`),
    herAccount: account,
  };
}

function template(f) {
  const lines = [
    'DRAFT COMPLAINT (prepared by the Kavach prototype; not filed with anyone)',
    '',
    'To,',
    'The Station House Officer,',
    '______________ Police Station',
    '',
    `Subject: Complaint regarding an incident on ${f.alertStarted}`,
    '',
    'Sir / Madam,',
    '',
    `I, ${f.name}, wish to report the following incident.`,
    '',
    'In my own words:',
    `"${f.herAccount || '(no account given)'}"`,
    '',
    'Details recorded by my Kavach safety device:',
    `- Alert raised: ${f.alertStarted}`,
    `- Location when the alert was raised: ${f.firstLocation}${f.mapLink ? ` (${f.mapLink})` : ''}`,
    `- Last recorded location: ${f.lastLocation}`,
    `- Location points recorded: ${f.locationPoints}`,
    `- Audio clips recorded as evidence: ${f.audioClips} (about 10 seconds each)`,
    `- Escalated to police and women helpline: ${f.escalated}`,
    `- People alerted: ${f.contactsAlerted}`,
    `- Marked safe: ${f.markedSafe || 'not yet'}${f.markedSafeBy ? ` by ${f.markedSafeBy}` : ''}`,
  ];
  if (f.speechDuringAlert.length) {
    lines.push('', 'Speech captured during the alert:');
    for (const s of f.speechDuringAlert) lines.push(`  ${s}`);
  }
  lines.push(
    '',
    'I request that a First Information Report be registered and the matter be investigated.',
    'The recordings and location history above can be provided as evidence.',
    '',
    'Signature: ____________________',
    `Name: ${f.name}`,
    'Phone: ____________________',
    'Address: ____________________',
    '',
    '---',
    'Please read and correct this draft before filing. Kavach is a prototype, not an emergency service.',
    'In an emergency in India, dial 112. Women Helpline: 181.'
  );
  return lines.join('\n');
}

async function withClaude(f) {
  const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
  const prompt = [
    'Write a clear, formal police complaint draft in English for an Indian police station, based only on the facts below.',
    'Quote her account in her original words, then give a faithful English translation if it is not in English.',
    'Do not invent any fact, name, place or detail that is not in the data. Leave blanks (______) for anything missing.',
    'Plain text only, no markdown. End with a line saying the draft must be checked before filing, and that in an emergency in India one should dial 112.',
    '',
    JSON.stringify(f, null, 2),
  ].join('\n');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ model, max_tokens: 1500, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Claude API ${res.status}`);
  const data = await res.json();
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
  if (!text) throw new Error('empty response');
  return `DRAFT COMPLAINT (written with Claude from the Kavach record; not filed with anyone)\n\n${text}`;
}

async function buildReport(alert, account) {
  const f = facts(alert, account);
  if (mode() === 'claude') {
    try {
      return { text: await withClaude(f), source: 'claude' };
    } catch (err) {
      return { text: template(f), source: 'template', note: `Claude draft failed (${err.message}); used the template.` };
    }
  }
  return { text: template(f), source: 'template' };
}

module.exports = { buildReport, mode, template, facts };
