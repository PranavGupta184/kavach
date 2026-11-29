const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../public/js/match.js');

const ALERT = 'Maa ko bol dena dal bana le';
const ESC = 'Nani ki tulsi mein paani daal dena';
const alertToks = [M.tokens(ALERT)];
const escToks = [M.tokens(ESC)];

test('Devanagari from the recogniser matches the Latin demo sentence', () => {
  assert.deepEqual(M.tokens('माँ को बोल देना दाल बना ले'), M.tokens(ALERT));
  assert.ok(M.containScore(M.tokens(ESC), M.tokens('नानी की तुलसी में पानी डाल देना')) >= 0.9);
  assert.ok(M.containScore(alertToks[0], M.tokens('माँ को बोल देना दाल बना ले')) >= 0.99);
});

test('spelling variants fold together', () => {
  assert.equal(M.foldWord('baarish'), M.foldWord('barish'));
  assert.equal(M.foldWord('tez'), M.foldWord('tej'));
  assert.equal(M.foldWord('Maa'), M.foldWord('ma'));
  assert.equal(M.foldWord('bhaiya'), M.foldWord('baiya'));
});

test('her sentence inside longer speech fires', () => {
  const s = M.containScore(alertToks[0], M.tokens('haan haan theek hai maa ko bol dena dal bana le chalo'));
  assert.ok(s >= 0.99, `score ${s}`);
});

test('one dropped or misheard word still reaches the alert line', () => {
  assert.ok(M.containScore(alertToks[0], M.tokens('maa ko bol dena dal le')) >= 0.75);
  assert.ok(M.containScore(alertToks[0], M.tokens('maa ko bol dene dal bana le')) >= 0.75);
});

test('shuffled words and half the sentence stay below the alert line', () => {
  const shuffled = M.containScore(alertToks[0], M.tokens('dal bana le maa ko bol dena'));
  const half = M.containScore(alertToks[0], M.tokens('dal bana le'));
  const scrambled = M.containScore(alertToks[0], M.tokens('le bana dal dena bol ko maa'));
  assert.ok(shuffled < 0.6, `shuffled ${shuffled}`);
  assert.ok(half < 0.5, `half ${half}`);
  assert.ok(scrambled < 0.3, `scrambled ${scrambled}`);
});

test('detector: full sentence fires alert, second sentence fires escalate', () => {
  const d = M.createDetector({ alert: alertToks, escalate: escToks });
  let r = d.feed({ text: 'kya hua aaj', isFinal: true, resultId: 1, t: 0 });
  assert.deepEqual(r.fired, []);
  r = d.feed({ text: 'maa ko bol dena dal bana le', isFinal: true, resultId: 2, t: 1000 });
  assert.deepEqual(r.fired, ['alert']);
  r = d.feed({ text: 'nani ki tulsi mein paani daal dena', isFinal: true, resultId: 3, t: 5000 });
  assert.deepEqual(r.fired, ['escalate']);
});

test('detector: two partial matches within 6 s fire', () => {
  const d = M.createDetector({ alert: alertToks });
  // 5 of 7 words, in order: partial (>= 0.6, < 0.75)
  let r = d.feed({ text: 'maa ko bol dena dal', isFinal: true, resultId: 1, t: 0 });
  assert.ok(r.scores.alert >= 0.6 && r.scores.alert < 0.75, `score ${r.scores.alert}`);
  // heightened listening is now on, so a second partial fires anyway; also tests pair rule
  r = d.feed({ text: 'ko bol dena dal bana', isFinal: true, resultId: 2, t: 4000 });
  assert.deepEqual(r.fired, ['alert']);
});

test('detector: near miss opens 30 s of heightened listening', () => {
  const d = M.createDetector({ alert: alertToks });
  let r = d.feed({ text: 'maa ko bol dena', isFinal: true, resultId: 1, t: 0 }); // 4/7 = 0.57
  assert.ok(r.heightened.alert);
  r = d.feed({ text: 'acha', isFinal: true, resultId: 2, t: 31000 });
  assert.equal(r.heightened.alert, false);
});

test('detector: shuffled words never fire, even said twice', () => {
  const d = M.createDetector({ alert: alertToks });
  const a = d.feed({ text: 'dal bana le maa ko bol dena', isFinal: true, resultId: 1, t: 0 });
  const b = d.feed({ text: 'dal bana le maa ko bol dena', isFinal: true, resultId: 2, t: 3000 });
  assert.deepEqual([...a.fired, ...b.fired], []);
});

test('setup rejects alarm words, common phrases, wrong length', () => {
  assert.equal(M.validatePhrase('bachao mujhe koi').reason, 'alarm');
  assert.equal(M.validatePhrase('please call the police now').reason, 'alarm');
  assert.equal(M.validatePhrase('बचाओ बचाओ कोई है').reason, 'alarm');
  assert.equal(M.validatePhrase('kya haal hai').reason, 'common');
  assert.equal(M.validatePhrase('chai bana').reason, 'length');
  assert.equal(M.validatePhrase('one two three four five six seven eight nine').reason, 'length');
  assert.ok(M.validatePhrase(ALERT).ok);
});

test('escalation sentence must differ from the alert sentence', () => {
  assert.equal(M.validatePhrase('maa ko bol dena dal bana', { other: alertToks }).reason, 'similar');
  assert.ok(M.validatePhrase(ESC, { other: alertToks }).ok);
});

test('three repetitions must agree', () => {
  assert.ok(M.repetitionsAgree([ALERT, 'माँ को बोल देना दाल बना ले', 'maa ko bol dena daal bana le']));
  assert.equal(M.repetitionsAgree([ALERT, ALERT, 'aaj baarish bahut tez hai']), false);
});

test('spoken phone numbers parse in several languages and read back 3-3-4', () => {
  assert.equal(M.parsePhone('98300 12345'), '9830012345');
  assert.equal(M.parsePhone('nine eight three double zero one two three four five'), '9830012345');
  assert.equal(M.parsePhone('नौ आठ तीन शून्य शून्य एक दो तीन चार पांच'), '9830012345');
  assert.equal(M.parsePhone('৯৮৭৬৫৪৩২১০'), '9876543210');
  assert.equal(M.parsePhone('+91 98765 43210'), '9876543210');
  assert.equal(M.parsePhone('12345'), null);
  assert.equal(M.formatPhone('9830012345'), '983 001 2345');
});

test('PIN parsing', () => {
  assert.equal(M.parsePin('ek do teen char'), '1234');
  assert.equal(M.parsePin('1 2 3 4'), '1234');
  assert.equal(M.parsePin('एक दो तीन'), null);
});

test('escalation sentence does not fire on everyday talk about watering plants', () => {
  const esc = [M.tokens(ESC)];
  assert.ok(M.containScore(esc[0], M.tokens('paani daal dena')) < 0.5);
  assert.ok(M.containScore(esc[0], M.tokens('aaj baarish bahut tez hai')) < 0.5);
  assert.ok(M.containScore(esc[0], M.tokens('nani ki tabiyat theek hai')) < 0.5);
});
