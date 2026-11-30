/*
 * Complaint draft from her spoken account plus what Kavach recorded.
 * Built from a fixed template, so it needs no keys and never invents a detail.
 */
'use strict';

function fmtTime(iso) {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }) + ' IST';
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
    firstLocation: first ? `${first.lat.toFixed(5)}, ${first.lng.toFixed(5)}, from ${first.source}` : 'not available',
    lastLocation: last ? `${last.lat.toFixed(5)}, ${last.lng.toFixed(5)}, from ${last.source}` : 'not available',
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
    `- Location when the alert was raised: ${f.firstLocation}${f.mapLink ? `. Map: ${f.mapLink}` : ''}`,
    `- Last recorded location: ${f.lastLocation}`,
    `- Location points recorded: ${f.locationPoints}`,
    `- Audio clips recorded as evidence: ${f.audioClips ? `${f.audioClips} (about 10 seconds each)` : 'none'}`,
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

function buildReport(alert, account) {
  return { text: template(facts(alert, account)), source: 'template' };
}

module.exports = { buildReport, template, facts };
