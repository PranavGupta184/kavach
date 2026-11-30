const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../public/js/match.js');

const ALERT = 'Did the tailor finish my green kurta';
const ESC = "Feed the neighbour's cat before nine";
const alertToks = [M.tokens(ALERT)];
const escToks = [M.tokens(ESC)];

test('Devanagari from the recogniser matches a Latin sentence', () => {
  const hi = 'Maa ko bol dena dal bana le';
  assert.deepEqual(M.tokens('माँ को बोल देना दाल बना ले'), M.tokens(hi));
  assert.ok(M.containScore(M.tokens(hi), M.tokens('माँ को बोल देना दाल बना ले')) >= 0.99);
});

test('possessives and spelling: neighbour\'s, neighbours, neighbor\'s', () => {
  const esc = M.tokens(ESC);
  assert.ok(M.containScore(esc, M.tokens('feed the neighbours cat before nine')) >= 0.99);
  assert.ok(M.containScore(esc, M.tokens("feed the neighbor's cat before 9")) >= 0.75);
});

test('spelling variants fold together', () => {
  assert.equal(M.foldWord('baarish'), M.foldWord('barish'));
  assert.equal(M.foldWord('tez'), M.foldWord('tej'));
  assert.equal(M.foldWord('Maa'), M.foldWord('ma'));
  assert.equal(M.foldWord('bhaiya'), M.foldWord('baiya'));
});

test('her sentence inside longer speech fires', () => {
  const s = M.containScore(alertToks[0], M.tokens('okay okay so did the tailor finish my green kurta or not'));
  assert.ok(s >= 0.99, `score ${s}`);
});

test('one dropped or misheard word still reaches the alert line', () => {
  assert.ok(M.containScore(alertToks[0], M.tokens('did the tailor finish my kurta')) >= 0.75);
  assert.ok(M.containScore(alertToks[0], M.tokens('did the taylor finish my green kurta')) >= 0.75);
});

test('shuffled words and half the sentence stay below the alert line', () => {
  const shuffled = M.containScore(alertToks[0], M.tokens('my green kurta did the tailor finish'));
  const half = M.containScore(alertToks[0], M.tokens('my green kurta'));
  const scrambled = M.containScore(alertToks[0], M.tokens('kurta green my finish tailor the did'));
  assert.ok(shuffled < 0.6, `shuffled ${shuffled}`);
  assert.ok(half < 0.5, `half ${half}`);
  assert.ok(scrambled < 0.3, `scrambled ${scrambled}`);
});

test('detector: full sentence fires alert, second sentence fires escalate', () => {
  const d = M.createDetector({ alert: alertToks, escalate: escToks });
  let r = d.feed({ text: 'what happened today', isFinal: true, resultId: 1, t: 0 });
  assert.deepEqual(r.fired, []);
  r = d.feed({ text: 'did the tailor finish my green kurta', isFinal: true, resultId: 2, t: 1000 });
  assert.deepEqual(r.fired, ['alert']);
  r = d.feed({ text: 'feed the neighbours cat before nine', isFinal: true, resultId: 3, t: 5000 });
  assert.deepEqual(r.fired, ['escalate']);
});

test('detector: two partial matches within 6 s fire', () => {
  const d = M.createDetector({ alert: alertToks });
  // 5 of 7 words, in order: partial (>= 0.6, < 0.75)
  let r = d.feed({ text: 'did the tailor finish my', isFinal: true, resultId: 1, t: 0 });
  assert.ok(r.scores.alert >= 0.6 && r.scores.alert < 0.75, `score ${r.scores.alert}`);
  // heightened listening is now on, so a second partial fires anyway; also tests pair rule
  r = d.feed({ text: 'the tailor finish my green', isFinal: true, resultId: 2, t: 4000 });
  assert.deepEqual(r.fired, ['alert']);
});

test('detector: near miss opens 30 s of heightened listening', () => {
  const d = M.createDetector({ alert: alertToks });
  let r = d.feed({ text: 'did the tailor finish', isFinal: true, resultId: 1, t: 0 }); // 4/7 = 0.57
  assert.ok(r.heightened.alert);
  r = d.feed({ text: 'okay', isFinal: true, resultId: 2, t: 31000 });
  assert.equal(r.heightened.alert, false);
});

test('detector: shuffled words never fire, even said twice', () => {
  const d = M.createDetector({ alert: alertToks });
  const a = d.feed({ text: 'my green kurta did the tailor finish', isFinal: true, resultId: 1, t: 0 });
  const b = d.feed({ text: 'my green kurta did the tailor finish', isFinal: true, resultId: 2, t: 3000 });
  assert.deepEqual([...a.fired, ...b.fired], []);
});

test('numbers match whether the recogniser writes "nine" or "9"', () => {
  // Sentences are now saved once, so the matcher must not depend on how a number was written.
  assert.deepEqual(M.tokens('before 9'), M.tokens('before nine'));
  assert.ok(M.scorePhrase(escToks, M.tokens('feed neighbors cat before 9')) >= M.RULES.ALERT);
  assert.ok(M.scorePhrase([M.tokens('Feed the cat before 9')], M.tokens('feed the cat before nine')) >= 0.99);
  const t = M.tokens('to the shop for one');
  assert.equal(t[0], 'to'); // "to" and "for" stay words, not 2 and 4
  assert.equal(t[3], 'for');
  assert.equal(t[4], '1');
});

test('detector: one recogniser result fires once (interim, then its final)', () => {
  const d = M.createDetector({ alert: alertToks });
  const a = d.feed({ text: 'did the tailor finish my green kurta', isFinal: false, resultId: 7, t: 0 });
  const b = d.feed({ text: 'did the tailor finish my green kurta', isFinal: true, resultId: 7, t: 400 });
  assert.deepEqual(a.fired, ['alert']);
  assert.deepEqual(b.fired, []);
  const c = d.feed({ text: 'did the tailor finish my green kurta', isFinal: true, resultId: 8, t: 9000 });
  assert.deepEqual(c.fired, ['alert'], 'saying it again later is a new result and still fires');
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
  assert.equal(M.validatePhrase('did the tailor finish my kurta', { other: alertToks }).reason, 'similar');
  assert.ok(M.validatePhrase(ESC, { other: alertToks }).ok);
});

test('three repetitions must agree', () => {
  assert.ok(M.repetitionsAgree([ALERT, 'did the tailor finish my green kurta', 'Did the tailor finish my green kurtha?']));
  assert.equal(M.repetitionsAgree([ALERT, ALERT, ESC]), false);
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

test('phone numbers as Indian recognisers actually write them', () => {
  // Sentence-ending punctuation must not eat the last digit
  assert.equal(M.parsePhone('नौ आठ तीन शून्य शून्य एक दो तीन चार पांच।'), '9830012345');
  assert.equal(M.parsePhone('nine eight three zero zero one two three four five.'), '9830012345');
  // Marathi digits
  assert.equal(M.parsePhone('नऊ आठ तीन शून्य शून्य एक दोन तीन चार पाच'), '9830012345');
  // English digit words written in Devanagari, Bengali and Tamil script
  assert.equal(M.parsePhone('नाइन एट थ्री जीरो जीरो वन टू थ्री फोर फाइव'), '9830012345');
  assert.equal(M.parsePhone('नाइन एट थ्री डबल ज़ीरो वन टू थ्री फ़ोर फ़ाइव'), '9830012345');
  assert.equal(M.parsePhone('নাইন এইট থ্রি জিরো জিরো ওয়ান টু থ্রি ফোর ফাইভ'), '9830012345');
  assert.equal(M.parsePhone('நைன் எயிட் த்ரீ ஜீரோ ஜீரோ ஒன் டூ த்ரீ ஃபோர் ஃபைவ்'), '9830012345');
  // Mixed digits and words
  assert.equal(M.parsePhone('98300 वन टू थ्री फोर फाइव'), '9830012345');
});

test('phoneProgress says whether to keep listening for the rest of the number', () => {
  assert.equal(M.phoneProgress('98300'), 'more');
  assert.equal(M.phoneProgress('+91'), 'more');
  assert.equal(M.phoneProgress('98300 12345'), 'done');
  assert.equal(M.phoneProgress('hello'), 'bad');
  assert.equal(M.phoneProgress('98300 12345 678'), 'bad');
  assert.equal(M.phoneProgress('12345 67890'), 'bad');
});

test('PIN parsing', () => {
  assert.equal(M.parsePin('ek do teen char'), '1234');
  assert.equal(M.parsePin('1 2 3 4'), '1234');
  assert.equal(M.parsePin('एक दो तीन'), null);
});

test('everyday talk stays below the alert line for both sentences', () => {
  const al = M.tokens(ALERT), es = M.tokens(ESC);
  for (const t of ['did the tailor call', 'my green kurta is ready', 'is the kurta finished']) assert.ok(M.containScore(al, M.tokens(t)) < 0.6, t);
  for (const t of ['feed the cat', 'before nine', 'did you feed the dog']) assert.ok(M.containScore(es, M.tokens(t)) < 0.6, t);
});
