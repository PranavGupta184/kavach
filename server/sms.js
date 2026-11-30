/*
 * SMS to her chosen contacts.
 * With TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM set, messages go out through
 * Twilio. Without them (the default, and what judges run) every message lands in a mock
 * outbox that the dashboard shows, so the flow is fully visible with no keys.
 */
'use strict';

const crypto = require('crypto');

function mode() {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM } = process.env;
  // Placeholder values copied from .env.example ("your_...") count as unset.
  const real = (v) => v && !/^your_/i.test(v);
  return real(TWILIO_ACCOUNT_SID) && real(TWILIO_AUTH_TOKEN) && real(TWILIO_FROM) ? 'twilio' : 'mock';
}

function toE164(num) {
  const d = String(num).replace(/\D/g, '');
  if (d.length === 10) return `+91${d}`;
  if (d.length === 12 && d.startsWith('91')) return `+${d}`;
  return `+${d}`;
}

/**
 * Send one SMS. Returns the outbox entry immediately; `onUpdate` fires when its status changes.
 */
function sendSms({ to, toName, body, alertId }, onUpdate) {
  const entry = {
    id: crypto.randomUUID(),
    alertId: alertId || null,
    to: String(to),
    toName: toName || '',
    body,
    at: new Date().toISOString(),
    mode: mode(),
    status: mode() === 'mock' ? 'mock' : 'sending',
    error: null,
  };
  if (entry.mode === 'twilio') {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
    const form = new URLSearchParams({ To: toE164(to), From: process.env.TWILIO_FROM, Body: body });
    fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
      signal: AbortSignal.timeout(10000),
    })
      .then(async (res) => {
        if (res.ok) entry.status = 'sent';
        else {
          const data = await res.json().catch(() => ({}));
          entry.status = 'failed';
          entry.error = data.message || `HTTP ${res.status}`;
        }
      })
      .catch((err) => { entry.status = 'failed'; entry.error = err.message; })
      .finally(() => onUpdate && onUpdate(entry));
  }
  return entry;
}

module.exports = { sendSms, mode };
