import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, compareLine, detectCommand, promptText, assembleTranscript, isLineFinished, lineEndHeard, stripStale, stripDirections, isSoundOnly, cleanText, voiceFor, thinkMs } from './core.js';

test('normalize lowercases, strips punctuation, splits words', () => {
  assert.deepEqual(normalize("Zib-BEE-ko! It must be Spanish."), ['zib', 'bee', 'ko', 'it', 'must', 'be', 'spanish']);
});

test('normalize expands a contraction to its long form', () => {
  assert.deepEqual(normalize("Don't touch it"), ['do', 'not', 'touch', 'it']);
});

test('compareLine: exact words match even with different punctuation', () => {
  const r = compareLine('Well, I never!', 'well i never');
  assert.equal(r.match, true);
});

test('compareLine: a changed word is flagged and reported', () => {
  const r = compareLine('It is a tiny spoon', 'it is a big spoon');
  assert.equal(r.match, false);
  assert.deepEqual(r.missing, ['tiny']);
  assert.deepEqual(r.extra, ['big']);
});

test('compareLine: filler words he adds (uh, um) are ignored', () => {
  assert.equal(compareLine('I owned a tiny spoon', 'uh I owned a um tiny spoon').match, true);
});

test('compareLine: a dropped word is flagged', () => {
  const r = compareLine('Not a chance in the world', 'not a chance in world');
  assert.equal(r.match, false);
  assert.deepEqual(r.missing, ['the']);
});

test('detectCommand recognizes a command said on its own', () => {
  assert.equal(detectCommand('Line'), 'line');
  assert.equal(detectCommand(' line. '), 'line');
  assert.equal(detectCommand('pause'), 'pause');
  assert.equal(detectCommand('Repeat'), 'repeat');
});

test('detectCommand ignores a command word inside a sentence', () => {
  assert.equal(detectCommand('let me pause for a moment'), null);
  assert.equal(detectCommand('draw a line in the sand'), null);
});

test('promptText: first prompt gives the first four words, second gives the whole line', () => {
  const line = 'Only my cat would get a tiny spoon like this';
  assert.equal(promptText(line, 1), 'Only my cat would');
  assert.equal(promptText(line, 2), line);
});

test('assembleTranscript joins earlier sessions with the current results', () => {
  const current = [{ final: true, text: 'a tiny' }, { final: false, text: 'spoon' }];
  assert.equal(assembleTranscript(['it is'], current), 'it is a tiny spoon');
});

test('assembleTranscript keeps a phrase really said twice across a restart', () => {
  assert.equal(assembleTranscript(['hello there friend'], [{ final: true, text: 'there friend good to see you' }]), 'hello there friend there friend good to see you');
});

test('a phrase the phone heard twice across a restart still matches the line', () => {
  // A restart re-heard the start of the line; the line must still pass.
  const heard = assembleTranscript(['where did you putt that'], [{ final: true, text: 'where did you put that' }]);
  assert.equal(compareLine('Where did you put that?', heard).match, true);
});

test('a real word the phone ran into a neighboring made-up word still counts', () => {
  // A real word at the edge of a made-up word, heard run together with it, was marked missing.
  const r = compareLine("{Plonked}, {zibbly-dabbing}, {wunklin'} ash!", 'plunked zibbledy dabbing wonkleash');
  assert.deepEqual(r.missing, []);
  assert.equal(r.match, true);
});

test('a real word skipped after a made-up word is still caught as missing', () => {
  const r = compareLine("{Plonked}, {zibbly-dabbing}, {wunklin'} ash!", 'plunked zibbledy dabbing wunklin');
  assert.deepEqual(r.missing, ['ash']);
});

test('a real word skipped between two made-up words is still caught as missing', () => {
  const r = compareLine("{Quibbled} britches {tommy-wobblin'}", 'quibbled tommy wobblin');
  assert.deepEqual(r.missing, ['britches']);
});

test('a word the phone splits in two matches even when the first half is a word in the line', () => {
  // "apiece" heard as "a piece" in a line that also has "a".
  assert.equal(compareLine('I had to grab a pail. Those buckets are two dollars apiece.', 'I had to grab a pail those buckets are two dollars a piece').match, true);
});

test('lineEndHeard waits for every repeat of a tag line', () => {
  // Fable's review, 4 Oct 2026: a repeated tag ended the line early at a comic beat.
  assert.equal(lineEndHeard("It's a tiny spoon! A tiny spoon!", "it's a tiny spoon"), false);
  assert.equal(lineEndHeard('Go home! Go home, go home, go home!', 'go home go home go home'), false);
  assert.equal(lineEndHeard("It's a tiny spoon! A tiny spoon!", "it's a tiny spoon a tiny spoon"), true);
});

test('a real word swapped for another beside a made-up word is not counted as said', () => {
  // Fable's review, 4 Oct 2026: "trash" for "ash" and "tool" for "fool" passed as Matched (same swaps with other made-up words).
  assert.equal(compareLine("{wunklin'} ash!", 'wunklin trash').match, false);
  assert.equal(compareLine('{Plonked} fool!', 'plunked tool').match, false);
  assert.equal(compareLine('Holy {moly}, Teddy', 'holy moly ted').match, false);
});

test('stripStale drops his previous line\'s words from the start of the next one', () => {
  // Fable's review, 7 Oct 2026: muting doesn't close the engine's open stretch, so it can carry over.
  assert.equal(stripStale('Check it. Who left the garage door open', 'check it.'), 'Who left the garage door open');
  assert.equal(stripStale('Who left the garage door open', 'check it'), 'Who left the garage door open');
  assert.equal(stripStale('Check it', ''), 'Check it');
});

test('a dropped g ("frackin\'" for "fracking") still matches', () => {
  // Phone heard a dropped g on a word beside a made-up one.
  assert.equal(compareLine("{Zonkin'} cracking soggy socks!", "zonkin' crackin' soggy socks").match, true);
  assert.equal(compareLine("There's nothing here.", "there's nothin' here").match, true);
  assert.equal(compareLine("There's nothin' here.", "there's nothing here").match, true);
});

test('a real word next to a made-up word, heard as a sound-alike, is a probable mishearing', () => {
  // Phone report 7 Oct 2026: "Hold 'em off!" heard "hold him out of" beside a made-up name was marked Needs work.
  const r = compareLine("{Zorp}! Hold 'em off! {Zorp}!", 'Zorp. Hold him out of zorp.');
  assert.equal(r.match, false);
  assert.equal(r.likelyMishearing, true);
});

test('filler words written in the script ("Hmm.", "Uh ...") are not required', () => {
  // The phone often drops them, and they're ignored in what it hears, so the script's copy must be too.
  assert.equal(compareLine("Hmm. Here's a note with no name on it.", "here's a note with no name on it").match, true);
  assert.equal(compareLine('Uh ... yeah.', 'uh yeah').match, true);
});

test('numbers match whether written as digits or said as words', () => {
  // Phone report 9 Oct 2026: "$40,000" in the script, "forty thousand dollars" heard, marked wrong.
  assert.deepEqual(normalize('$6'), ['six', 'dollars']);
  assert.equal(compareLine('You could pay $40,000 or less.', 'you could pay forty thousand dollars or less').match, true);
  assert.equal(compareLine('Only $6 each these days.', 'only six dollars each these days').match, true);
  assert.equal(compareLine('With only 23 days left.', 'with only twenty three days left').match, true);
  assert.equal(compareLine('Bring two cups.', 'bring 2 cups').match, true);
});

test('isLineFinished restarts the quiet clock when the phone resumes listening', () => {
  // Phone report 1 Oct 2026: the line was ended during the phone's own listening restart, cutting him off.
  assert.equal(isLineFinished({ heardSomething: true, lastSpeechAt: 1000, listeningSince: 2500, now: 3200, gapMs: 2000 }), false);
  assert.equal(isLineFinished({ heardSomething: true, lastSpeechAt: 1000, listeningSince: 2500, now: 4600, gapMs: 2000 }), true);
});

test('isLineFinished does not let back-to-back restarts hold the line open forever', () => {
  assert.equal(isLineFinished({ heardSomething: true, lastSpeechAt: 1000, listeningSince: 30000, now: 5100, gapMs: 2000 }), true);
});

test('isLineFinished ends quickly once the end of the line has been heard', () => {
  // Phone report 4 Oct 2026: he finished one line, the app kept waiting, and he ran on into his next line.
  assert.equal(isLineFinished({ heardSomething: true, lastSpeechAt: 1000, now: 2100, gapMs: 2000, endHeard: true }), true);
});

test('isLineFinished waits half as long again while the end of the line has not been heard', () => {
  // A pause partway through ("Look. ... Check it.") should not end the line; but a line whose
  // ending the phone misheard should not wait twice as long either (Fable's review, 4 Oct 2026).
  const base = { heardSomething: true, lastSpeechAt: 1000, gapMs: 2000, endHeard: false };
  assert.equal(isLineFinished({ ...base, now: 3500 }), false);
  assert.equal(isLineFinished({ ...base, now: 4100 }), true);
});

test('lineEndHeard is true when the line\'s last word and most of the line were heard', () => {
  assert.equal(lineEndHeard('Dishes ... dishes ... dishes ... These dishes are never ending.', 'dishes dishes dishes never ending'), true);
  assert.equal(lineEndHeard('Well ... they could bring a cake, for {gordlesnatch}.', 'well they could bring a cake for gordle snatch'), true);
});

test('lineEndHeard is false partway through a line', () => {
  assert.equal(lineEndHeard('Look. Check it.', 'look'), false);
  // The last words come round early in a repeated line, but most of it is still to come.
  assert.equal(lineEndHeard("I'm a cook! I'm a cook! I'm a cook!", "I'm a cook"), false);
});

test('isLineFinished waits for the gap after speech, never before any speech', () => {
  assert.equal(isLineFinished({ heardSomething: false, lastSpeechAt: 0, now: 99999, gapMs: 1500 }), false);
  assert.equal(isLineFinished({ heardSomething: true, lastSpeechAt: 1000, now: 2000, gapMs: 1500 }), false);
  assert.equal(isLineFinished({ heardSomething: true, lastSpeechAt: 1000, now: 2600, gapMs: 1500 }), true);
});

test('detectCommand recognizes "resume" on its own', () => {
  assert.equal(detectCommand('Resume.'), 'resume');
});

test('stripDirections removes stage directions in parentheses', () => {
  assert.equal(stripDirections('That was one small spark... (pause) ...and a lesson.'), 'That was one small spark... ...and a lesson.');
});

test('compareLine treats a contraction and its long form as the same words', () => {
  assert.equal(compareLine('I am a man of action. Do not touch it.', "I'm a man of action. Don't touch it.").match, true);
  assert.equal(compareLine("It's here! You'll see.", 'it is here you will see').match, true);
});

test('compareLine marks a one-word difference that sounds alike as a likely mishearing', () => {
  const r = compareLine('Edison did not rush the light bulb', 'medicine did not rush the light bulb');
  assert.equal(r.match, false);
  assert.equal(r.likelyMishearing, true);
});

test('compareLine does not call a real word swap a mishearing', () => {
  assert.equal(compareLine('It is a tiny spoon', 'it is a big spoon').likelyMishearing, false);
});

test('isSoundOnly: an exclamation that is just a sound', () => {
  for (const t of ['Grr!', '(lifting the lid, annoyed) Grr!', 'Ha!', 'Hmm.', 'Grrrrrr!', 'Ugh.']) assert.equal(isSoundOnly(t), true, t);
});

test('isSoundOnly: real words are not sounds', () => {
  for (const t of ['Quiet!', 'Oh, sure.', 'Jeez.', 'Yeah?', 'What is it?']) assert.equal(isSoundOnly(t), false, t);
});

test('compareLine: a made-up word heard as sound-alike real words passes, with the comparison kept', () => {
  const r = compareLine('{Plonked}, {zibbly-dabbing}, {wunklin} ash!', 'plonked zib glee the dabbing wunkling ash');
  assert.equal(r.match, true);
  assert.equal(r.madeUp.length, 1);
  assert.equal(r.madeUp[0].written, 'Plonked zibbly-dabbing wunklin');
  assert.equal(r.madeUp[0].heard, 'plonked zib glee the dabbing wunkling');
  assert.equal(r.madeUp[0].close, true);
});

test('compareLine: a made-up word replaced by something that sounds different is flagged to check', () => {
  const r = compareLine('The {snurfle} stove has gone out.', 'the stupid stove has gone out');
  assert.equal(r.match, false);
  assert.equal(r.checkMadeUp, true);
  assert.deepEqual(r.missing, []);
});

test('compareLine: a skipped made-up word is flagged to check', () => {
  const r = compareLine('Oh, {wobblesprocket}! Pickle jar lid.', 'oh pickle jar lid');
  assert.equal(r.match, false);
  assert.equal(r.madeUp[0].heard, '');
});

test('compareLine: real words around made-up words are still checked', () => {
  const r = compareLine('The {snurfle} stove has gone out.', 'the snuffle stove has out');
  assert.equal(r.match, false);
  assert.deepEqual(r.missing, ['gone']);
});

test('compareLine: a false start followed by the right line counts, marked as a restart', () => {
  const r = compareLine('Where did you put that?', 'where did you where did you put that');
  assert.equal(r.match, true);
  assert.equal(r.restarted, true);
});

test('compareLine: a clean line is not marked as a restart', () => {
  assert.equal(compareLine('Where did you put that?', 'where did you put that').restarted, false);
});

test('promptText and cleanText drop the braces', () => {
  assert.equal(cleanText('The {snurfle} stove'), 'The snurfle stove');
  assert.equal(promptText('{Plonked}, zibbly ash!', 2), 'Plonked, zibbly ash!');
});

test('voiceFor: the same character always gets the same voice', () => {
  assert.deepEqual(voiceFor('MOTHER', 5), voiceFor('MOTHER', 5));
});

test('voiceFor: women and kids sound higher, men lower', () => {
  assert.ok(voiceFor('MOTHER', 5).pitch > 1);
  assert.ok(voiceFor('RANDY', 5).pitch > voiceFor('MOTHER', 5).pitch);
  assert.ok(voiceFor('JEAN', 5).pitch < 1);
});

test('voiceFor: different characters spread across the available voices', () => {
  const picks = new Set(['MOTHER', 'RALPHIE', 'RANDY', 'JEAN', 'MISS SHIELDS'].map((n) => voiceFor(n, 5).voice));
  assert.ok(picks.size >= 3);
});

test('compareLine: sound-alike spellings count as the same word (shoo/shoe, em/him)', () => {
  assert.equal(compareLine('Shoo! Shoo!', 'shoe shoe').match, true);
  assert.equal(compareLine("Pick 'em up!", 'pick him up').match, true);
  assert.equal(compareLine("Pick 'em up!", 'pick them up').match, true);
  assert.equal(compareLine('I want to go too.', 'I want two go to').match, true);
});

test('compareLine: words run together or split apart still match (get away / getaway)', () => {
  assert.equal(compareLine('Stay away! Shoo!', 'stayaway shoo').match, true);
  assert.equal(compareLine('A crackerjack guy.', 'a cracker jack guy').match, true);
});

test('compareLine: a genuinely different word still fails', () => {
  assert.equal(compareLine("Pick 'em up!", 'pick it up').match, false);
});

test('compareLine: one word heard as two sound-alike words is a likely mishearing', () => {
  const r = compareLine('A puppy for all to hold.', 'a pup pee for all to hold');
  assert.equal(r.match, false);
  assert.equal(r.likelyMishearing, true);
});

test('"St." heard for Saint and "breeches" for britches still match (Thomas\'s report, 22 Oct 2026)', () => {
  assert.equal(compareLine('Saint Paul, Saint Paulsen, Paul Bunyan, hey!', 'St. Paul, St. Paulsen, Paul Bunyan, hey!').match, true);
  assert.equal(compareLine('Wumpish britches!', 'Wumpish breeches!').match, true);
});

test('thinkMs: Listen mode gives a short line a few seconds and a long one more, within limits', () => {
  assert.equal(thinkMs('Jeez.'), 2500);
  assert.equal(thinkMs('What is it? What is it?'), 1500 + 6 * 450);
  assert.ok(thinkMs('word '.repeat(30)) > thinkMs('word '.repeat(10)));
  assert.equal(thinkMs('word '.repeat(200)), 45000);
  assert.equal(thinkMs('Dishes ... (looking up) dishes!'), 2500); // directions and dots are not words
});
