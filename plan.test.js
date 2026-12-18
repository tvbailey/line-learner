import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseScript } from './script.js';
import { planScene, trimCues, recordSteps, linesOnly, lastSentence, shortDirection, includeLines, pickLines, joinMyRuns, splitAtAction, addSkipNotes } from './plan.js';

const plan = (text) => planScene(parseScript(text).scenes[0].items, 'THE COOK')
  .map((s) => `${s.action}:${s.item.text || s.item.title || s.item.kind}`);

test('others speak, I listen, directions are only shown', () => {
  assert.deepEqual(plan('# S\nMOTHER: Hi.\n(He sits.)\nTHE COOK: Quiet!\n'),
    ['speak:Hi.', 'show:He sits.', 'listen:Quiet!']);
});

test('in a song I practice only the first two sung lines, then the rest is skipped', () => {
  assert.deepEqual(plan('# S\n[SONG: Genius]\nTHE COOK: ~ ONE\nTHE COOK: ~ TWO\nTHE COOK: ~ THREE\n'),
    ['speak:Genius', 'listen:ONE', 'listen:TWO', 'skip:THREE']);
});

test('after skipped singing, the last skipped line is spoken as my cue', () => {
  assert.deepEqual(plan('# S\n[SONG: G]\nTHE COOK: ~ ONE\nTHE COOK: ~ TWO\nTHE COOK: ~ THREE\nMOTHER: ~ FOUR\nTHE COOK: Oh, my goodness.\n'),
    ['speak:G', 'listen:ONE', 'listen:TWO', 'skip:THREE', 'skip:FOUR', 'cue:FOUR', 'listen:Oh, my goodness.']);
});

test('a spoken line of mine opens a new handoff: the next two sung lines are practiced again', () => {
  assert.deepEqual(plan('# S\n[SONG: G]\nTHE COOK: ~ A\nTHE COOK: ~ B\nTHE COOK: ~ C\nTHE COOK: Hey!\nTHE COOK: ~ D\n'),
    ['speak:G', 'listen:A', 'listen:B', 'skip:C', 'cue:C', 'listen:Hey!', 'listen:D']);
});

test("other people's sung lines are skipped, not read", () => {
  assert.deepEqual(plan('# S\n[SONG: M]\nMOTHER: ~ CRUMBS ON THE FLOOR\nTHE COOK: More peas, dear.\n'),
    ['speak:M', 'skip:CRUMBS ON THE FLOOR', 'cue:CRUMBS ON THE FLOOR', 'listen:More peas, dear.']);
});

test('a line shared with others ("THE COOK & MOTHER") is mine to say', () => {
  assert.deepEqual(plan('# S\nRANDY: Wow!\nTHE COOK & MOTHER: Happy birthday!\nMEN, WOMEN, THE COOK & MOTHER: ~ HELP IS ON THE WAY.\n'),
    ['speak:Wow!', 'listen:Happy birthday!', 'listen:HELP IS ON THE WAY.']);
});

test('a name that only contains mine is not mine ("THE COOKBOOK")', () => {
  assert.deepEqual(plan('# S\nTHE COOKBOOK: Hi.\n'), ['speak:Hi.']);
});

const planSkipping = (text) => planScene(parseScript(text).scenes[0].items, 'THE COOK', { skipSongs: true })
  .map((s) => `${s.action}:${s.item.text || s.item.title || s.item.kind}`);

test('with songs skipped, only the singing is skipped; spoken lines inside a song stay', () => {
  // Thomas, 10 Oct 2026: a dinner scene inside a song was being left out.
  assert.deepEqual(planSkipping('# S\nMOTHER: Nice.\n[SONG: G]\nTHE COOK: ~ ONE\nTHE COOK: Oh, my goodness.\nMOTHER: ~ TWO\nMOTHER: Sit down.\nTHE COOK: Potatoes.\n[END SONG]\nMOTHER: Boys, breakfast!\nTHE COOK: Quiet!\n'),
    ['speak:Nice.', 'speak:G', 'skip:ONE', 'cue:ONE', 'listen:Oh, my goodness.', 'skip:TWO', 'speak:Sit down.', 'listen:Potatoes.', 'show:songEnd', 'speak:Boys, breakfast!', 'listen:Quiet!']);
});

test('recordSteps lists the lines a run actually plays, plus his own, once each', () => {
  const items = parseScript('# S\nA: One.\nB: Two.\nA: Three.\nTHE COOK: Mine.\nB: After.\n').scenes[0].items;
  const r = recordSteps(items, 'THE COOK', { skipSongs: true, keep: 2 });
  assert.deepEqual(r.map((s) => `${s.mine ? 'mine' : 'cue'}:${s.item.text}`), ['cue:Two.', 'cue:Three.', 'mine:Mine.']);
});

test('recordSteps includes a skipped sung line read as a cue, but not song titles', () => {
  const items = parseScript('# S\n[SONG: G]\nMOTHER: ~ TWO\n[END SONG]\nTHE COOK: Quiet!\n').scenes[0].items;
  const r = recordSteps(items, 'THE COOK', { skipSongs: true, keep: 3 });
  assert.deepEqual(r.map((s) => `${s.mine ? 'mine' : 'cue'}:${s.item.text}`), ['cue:TWO', 'mine:Quiet!']);
});

test('with songs skipped, spoken lines after the music starts but before the singing are kept', () => {
  // Thomas, 4 Oct 2026: a spoken line comes after the song marker but before anyone sings.
  assert.deepEqual(planSkipping('# S\nMOTHER: Careful.\n[SONG: A]\nTHE COOK: Wrench.\n(He tips the crate.)\nTHE COOK: ~ HERE\nTHE COOK: Ha!\n[END SONG]\n'),
    ['speak:Careful.', 'speak:A', 'listen:Wrench.', 'show:He tips the crate.', 'skip:HERE', 'cue:HERE', 'listen:Ha!', 'show:songEnd']);
});

test('with songs skipped, a line right after the song gets the song\'s last line as its cue', () => {
  assert.deepEqual(planSkipping('# S\n[SONG: G]\nMOTHER: ~ TWO\n[END SONG]\nTHE COOK: Quiet!\n'),
    ['speak:G', 'skip:TWO', 'show:songEnd', 'cue:TWO', 'listen:Quiet!']);
});

test('trimCues: keep only the last N lines read before each of mine', () => {
  const items = parseScript('# S\nA: one\nB: two\nA: three\nB: four\nTHE COOK: Mine.\nA: five\nTHE COOK: Mine again.\n').scenes[0].items;
  const out = trimCues(planScene(items, 'THE COOK'), 2).map((s) => `${s.action}:${s.item.text}`);
  assert.deepEqual(out, ['skip:one', 'skip:two', 'speak:three', 'speak:four', 'listen:Mine.', 'speak:five', 'listen:Mine again.']);
});

test('trimCues: 0 means read everything', () => {
  const items = parseScript('# S\nA: one\nB: two\nTHE COOK: Mine.\n').scenes[0].items;
  assert.deepEqual(trimCues(planScene(items, 'THE COOK'), 0).map((s) => s.action), ['speak', 'speak', 'listen']);
});

test('trimCues: lines after my last line are skipped too', () => {
  const items = parseScript('# S\nTHE COOK: Mine.\nA: after\nB: more\n').scenes[0].items;
  assert.deepEqual(trimCues(planScene(items, 'THE COOK'), 3).map((s) => s.action), ['listen', 'skip', 'skip']);
});

// ---------- Lines only ----------
const lines = (text) => linesOnly(parseScript(text).scenes[0].items, 'THE COOK')
  .map((r) => `${r.kind}:${r.kind === 'cue' ? r.who + ':' : ''}${r.text}`);

test('lines only: each of my lines comes after the last sentence of the line before it', () => {
  assert.deepEqual(lines('# S\nMOTHER: Morning, love. Did you sleep well?\n(She sets a plate.)\nTHE COOK: (sitting) I worked until noon.\n'),
    ['cue:MOTHER:Did you sleep well?', 'mine:I worked until noon.']);
});

test('lines only: my lines split only by stage directions stack, with a short note between', () => {
  assert.deepEqual(lines('# S\nMOTHER: Hi.\nTHE COOK: Go on!\n(He enters, dragging a long scarf behind him across the whole stage.)\nTHE COOK: You will pay!\nTHE COOK: And another thing.\n'),
    ['cue:MOTHER:Hi.', 'mine:Go on!', 'break:He enters, dragging a long scarf behind him across...', 'mine:You will pay!', 'mine:And another thing.']);
});

test('lines only: a scene I open starts with the stage direction before my first line', () => {
  assert.deepEqual(lines('# S\n(The kitchen.)\n(THE COOK reads the paper.)\nTHE COOK: Ha!\n'),
    ['context:The Cook reads the paper.', 'mine:Ha!']);
});

test("lines only: no singing, mine or anyone else's; spoken lines inside a song stay", () => {
  assert.deepEqual(lines('# S\n[SONG: M]\nMOTHER: ~ CRUMBS ON THE FLOOR\nTHE COOK: More peas, dear.\nJEAN: She had not eaten.\nMOTHER: ~ SIT DOWN\nTHE COOK: Jeez.\nTHE COOK: ~ A HAPPY TUNE\nTHE COOK: Ha!\n[END SONG]\n'),
    ['break:after Mother sings', 'mine:More peas, dear.', 'break:after Mother sings', 'mine:Jeez.', 'break:after you sing', 'mine:Ha!']);
});

test('lines only: shared lines are mine; made-up word braces and in-line directions are dropped', () => {
  assert.deepEqual(lines('# S\nRANDY: Wow!\nTHE COOK & MOTHER: (together) Happy {Zib-bee-ko}!\n'),
    ['cue:RANDY:Wow!', 'mine:Happy Zib-bee-ko!']);
});

test('lastSentence: keeps the last sentence, marks when it cut, and is not fooled by Mr. or ...', () => {
  assert.deepEqual(lastSentence('Time for lunch. I just saw the dog run off.'), { text: 'I just saw the dog run off.', partial: true });
  assert.deepEqual(lastSentence('Ask Mr. Smith.'), { text: 'Ask Mr. Smith.', partial: false });
  assert.deepEqual(lastSentence('Dishes ... dishes ... dishes.'), { text: 'Dishes ... dishes ... dishes.', partial: false });
  assert.deepEqual(lastSentence('Starving people! What?'), { text: 'What?', partial: true });
});

test('lines only: a line that is only a direction is a direction, not an empty cue', () => {
  assert.deepEqual(lines('# S\nTEDDY: Dad, look!\nMOTHER: (gasps)\nTHE COOK: Well!\n'),
    ['cue:TEDDY:Dad, look!', 'mine:Well!']);
});

test('lines only: a song starting between two of my lines is a break', () => {
  assert.deepEqual(lines('# S\nTHE COOK: Careful.\n[SONG: #8 A Happy Tune]\nTHE COOK: Wrench.\n'),
    ['mine:Careful.', 'break:song starts: A Happy Tune', 'mine:Wrench.']);
});

test('lines only: the opening context is the END of a long direction, where he comes on', () => {
  const long = 'One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty. THE COOK storms in from the basement.';
  assert.deepEqual(lines(`# S\n(${long})\nTHE COOK: Ha!\n`),
    ['context:The Cook storms in from the basement.', 'mine:Ha!']);
});

test('lastSentence: an initial is not the end of a sentence', () => {
  assert.deepEqual(lastSentence('I want a Mega Zip B.B. kit!'), { text: 'I want a Mega Zip B.B. kit!', partial: false });
});

test('shortDirection: two-letter capitals like TV stay as they are', () => {
  assert.equal(shortDirection('THE COOK turns on the TV.'), 'The Cook turns on the TV.');
});

test('shortDirection: first sentence, names in normal case, long ones cut', () => {
  assert.equal(shortDirection('The blue cabin. A week later.'), 'The blue cabin.');
  assert.equal(shortDirection('AUNT MAY and GRANDPA enter from the garage.'), 'Aunt May and Grandpa enter from the garage.');
  assert.equal(shortDirection('One two three four five six seven eight nine ten eleven.', 8), 'One two three four five six seven eight...');
});

test('Dialogue only skips everything inside "The Genius on Cleveland Street", spoken lines too (Thomas, 24 Oct 2026)', () => {
  assert.deepEqual(planSkipping('# S\nTHE COOK: Silly?\n[SONG: #4 The Genius on Cleveland Street]\nTHE COOK: ~ WHEELS\nTHE COOK: Wow!\nMOTHER: Frank?\n[END SONG]\nMOTHER: Supper.\nTHE COOK: Quiet!\n'),
    ['listen:Silly?', 'speak:#4 The Genius on Cleveland Street', 'skip:WHEELS', 'skip:Wow!', 'skip:Frank?', 'show:songEnd', 'speak:Supper.', 'listen:Quiet!']);
  // Other songs keep their spoken lines.
  assert.deepEqual(planSkipping('# S\n[SONG: A Happy Tune]\nTHE COOK: ~ HA\nTHE COOK: Wow!\n[END SONG]\n'),
    ['speak:A Happy Tune', 'skip:HA', 'cue:HA', 'listen:Wow!', 'show:songEnd']);
});

test('lines only leaves out "The Genius on Cleveland Street" and notes it', () => {
  assert.deepEqual(lines('# S\nTHE COOK: Silly?\n[SONG: #4 The Genius on Cleveland Street]\nTHE COOK: Wow!\n[END SONG]\nMOTHER: Supper.\nTHE COOK: Quiet!\n(He sits.)\nTHE COOK: More.\n'),
    ['mine:Silly?', 'cue:MOTHER:Supper.', 'mine:Quiet!', 'break:He sits.', 'mine:More.']);
  assert.deepEqual(lines('# S\nTHE COOK: Silly?\n[SONG: #4 The Genius on Cleveland Street]\nTHE COOK: Wow!\n[END SONG]\nTHE COOK: Quiet!\n'),
    ['mine:Silly?', 'break:after the song: The Genius on Cleveland Street', 'mine:Quiet!']);
});

test('includeLines: a skipped line he tapped is read after all, once (Thomas, 24 Oct 2026)', () => {
  const items = parseScript('# S\nA: one\nB: two\nA: three\nB: four\nTHE COOK: Mine.\n').scenes[0].items;
  const steps = trimCues(planScene(items, 'THE COOK'), 2);
  const one = items[0].id;
  assert.deepEqual(includeLines(steps, new Set([one]), 'THE COOK').map((s) => `${s.action}:${s.item.text}`),
    ['speak:one', 'skip:two', 'speak:three', 'speak:four', 'listen:Mine.']);
  assert.equal(includeLines(steps, new Set([one]), 'THE COOK')[0].included, true);
});

test('includeLines: an included sung line is not read twice as the cue', () => {
  const items = parseScript('# S\n[SONG: G]\nMOTHER: ~ LA\n[END SONG]\nTHE COOK: Hi.\n').scenes[0].items;
  const sung = items[1].id;
  assert.deepEqual(includeLines(planScene(items, 'THE COOK', { skipSongs: true }), new Set([sung]), 'THE COOK').map((s) => `${s.action}:${s.item.text || s.item.kind}`),
    ['speak:song', 'speak:LA', 'show:songEnd', 'listen:Hi.']);
});

test('pickLines: one of his lines tapped out is skipped, and so are the cues that only led to it (Thomas, 24 Oct 2026)', () => {
  const items = parseScript('# S\nA: one\nTHE COOK: Keep.\nB: two\nTHE COOK: Drop me.\nC: three\nTHE COOK: Last.\n').scenes[0].items;
  const drop = items[3].id;
  const out = pickLines(planScene(items, 'THE COOK'), new Map([[drop, 'out']]), 'THE COOK', 1);
  assert.deepEqual(out.map((s) => `${s.action}:${s.item.text}`), ['speak:one', 'listen:Keep.', 'skip:two', 'skip:Drop me.', 'speak:three', 'listen:Last.']);
  assert.equal(out[3].excluded, true);
});

test('pickLines: a line tapped in is read; tapped out, a cue line is not', () => {
  const items = parseScript('# S\nA: one\nB: two\nTHE COOK: Mine.\n').scenes[0].items;
  const picks = new Map([[items[0].id, 'in'], [items[1].id, 'out']]);
  assert.deepEqual(pickLines(planScene(items, 'THE COOK'), picks, 'THE COOK', 1).map((s) => `${s.action}:${s.item.text}`),
    ['speak:one', 'skip:two', 'listen:Mine.']);
});

test('lines only leaves out his lines he tapped out', () => {
  const items = parseScript('# S\nMOTHER: Hi.\nTHE COOK: Keep.\nTHE COOK: Drop me.\nMOTHER: So?\nTHE COOK: Last.\n').scenes[0].items;
  assert.deepEqual(linesOnly(items, 'THE COOK', new Set([items[2].id])).map((r) => `${r.kind}:${r.text}`),
    ['cue:Hi.', 'mine:Keep.', 'cue:So?', 'mine:Last.']);
});

test('joinMyRuns: his lines split only by stage directions become one line to say (Thomas, 24 Oct 2026)', () => {
  const items = parseScript('# S\nMOTHER: The kettle.\nTHE COOK: Plonked!\n(He storms off.)\nTHE COOK: Wumpish!\n(Crash.)\nTHE COOK: Who left the gate open?\nMOTHER: Me.\nTHE COOK: Hmph.\n').scenes[0].items;
  const out = joinMyRuns(planScene(items, 'THE COOK'), 'THE COOK');
  assert.deepEqual(out.map((s) => `${s.action}:${s.item.text}`),
    ['speak:The kettle.', 'listen:Plonked! (He storms off.) Wumpish! (Crash.) Who left the gate open?', 'speak:Me.', 'listen:Hmph.']);
  assert.equal(out[1].item.id, items[1].id);
  assert.deepEqual(out[1].item.joined, [items[1].id, items[3].id, items[5].id]);
});

test('joinMyRuns: a cue, a song marker, or a sung line between keeps them apart', () => {
  const items = parseScript('# S\nTHE COOK: One.\n[SONG: G]\nTHE COOK: Two.\nTHE COOK: ~ LA\nTHE COOK: Three.\n').scenes[0].items;
  assert.deepEqual(joinMyRuns(planScene(items, 'THE COOK'), 'THE COOK').filter((s) => s.action === 'listen').map((s) => s.item.text),
    ['One.', 'Two.', 'LA', 'Three.']);
});

test('addSkipNotes: when a run skips two or more lines after a summary, the summary is said first (Thomas, 24 Oct 2026)', () => {
  const items = parseScript('# S\nTHE COOK: Hi.\n[SKIPPED: Mother sings and the boys argue.]\nA: one\nB: two\nA: three\nB: four\nTHE COOK: Bye.\n').scenes[0].items;
  const out = addSkipNotes(trimCues(planScene(items, 'THE COOK'), 2));
  assert.deepEqual(out.map((s) => `${s.action}:${s.item.text}`),
    ['listen:Hi.', 'show:Mother sings and the boys argue.', 'skip:one', 'skip:two', 'note:Mother sings and the boys argue.', 'speak:three', 'speak:four', 'listen:Bye.']);
});

test('addSkipNotes: nothing is said when the stretch is read, or only one line is skipped, or the scene just ends', () => {
  const items = parseScript('# S\nTHE COOK: Hi.\n[SKIPPED: A note.]\nA: one\nB: two\nTHE COOK: Bye.\n[SKIPPED: End note.]\nA: x\nB: y\nA: z\n').scenes[0].items;
  assert.equal(addSkipNotes(trimCues(planScene(items, 'THE COOK'), 1)).filter((s) => s.action === 'note').length, 0);
  assert.equal(addSkipNotes(trimCues(planScene(items, 'THE COOK'), 0)).filter((s) => s.action === 'note').length, 0);
});

test('addSkipNotes: a line he kept in the middle of a stretch does not cancel its summary', () => {
  const items = parseScript('# S\nTHE COOK: Hi.\n[SKIPPED: The family eats.]\nA: kept\nB: two\nA: three\nB: four\nA: five\nTHE COOK: Bye.\n').scenes[0].items;
  const picks = new Map([[items[2].id, 'in']]);
  const out = addSkipNotes(pickLines(planScene(items, 'THE COOK'), picks, 'THE COOK', 1));
  assert.deepEqual(out.filter((s) => s.action !== 'show').map((s) => `${s.action}:${s.item.text}`),
    ['listen:Hi.', 'speak:kept', 'skip:two', 'skip:three', 'skip:four', 'note:The family eats.', 'speak:five', 'listen:Bye.']);
});

test('pickLines: a song announcement tapped out is not said; tapped back in after trimming, it is (Thomas, 25 Oct 2026)', () => {
  const items = parseScript('# S\nA: one\n[SONG: Tune]\nB: two\nTHE COOK: Mine.\n[END SONG]\n').scenes[0].items;
  const song = items[1].id;
  const steps = planScene(items, 'THE COOK', { skipSongs: true });
  const show = (s) => s.map((x) => `${x.action}:${x.item.text || x.item.title || x.item.kind}`);
  assert.deepEqual(show(pickLines(steps, new Map([[song, 'out']]), 'THE COOK', 0)), ['speak:one', 'skip:Tune', 'speak:two', 'listen:Mine.', 'show:songEnd']);
  // "Read before 1" trims the announcement away; tapping it in brings it back.
  assert.deepEqual(show(pickLines(steps, new Map(), 'THE COOK', 1)), ['skip:one', 'skip:Tune', 'speak:two', 'listen:Mine.', 'show:songEnd']);
  assert.deepEqual(show(pickLines(steps, new Map([[song, 'in']]), 'THE COOK', 1)), ['skip:one', 'speak:Tune', 'speak:two', 'listen:Mine.', 'show:songEnd']);
});

test('recordSteps follows his picks: a sung line tapped in can be recorded (Fable\'s review, 25 Oct 2026)', () => {
  const items = parseScript('# S\n[SONG: Tune]\nMOTHER: ~LA LA\nB: two\nTHE COOK: Mine.\n[END SONG]\n').scenes[0].items;
  const ids = (picks) => recordSteps(items, 'THE COOK', { skipSongs: true, keep: 0, picks }).map((r) => r.item.text);
  assert.deepEqual(ids(new Map()), ['two', 'Mine.']);
  assert.deepEqual(ids(new Map([[items[1].id, 'in']])), ['LA LA', 'two', 'Mine.']);
  assert.deepEqual(ids(new Map([[items[2].id, 'out']])), ['Mine.']);
});

const showSplit = (steps) => steps.map((s) => `${s.action}:${s.item.text}${s.item.key ? ' @' + s.item.key.replace(/^[^~]+/, '') : ''}`);

test('splitAtAction: the stage action between two of his lines is said, and each line is its own turn (Thomas, 25 Oct 2026)', () => {
  const items = parseScript('# S\nMOTHER: Hi.\nTHE COOK: One.\n(He falls.)\nTHE COOK: Two.\n').scenes[0].items;
  assert.deepEqual(showSplit(splitAtAction(planScene(items, 'THE COOK'), 'THE COOK')),
    ['speak:Hi.', 'listen:One.', 'stage:He falls. @~before', 'listen:Two.']);
});

test('splitAtAction: a direction inside one of his lines stays written in place and never breaks it (Thomas, 4 Nov 2026)', () => {
  const items = parseScript('# S\nTHE COOK: (sighs) This smells nice. (Tasting it.) Mmm ... {zonkberry}.\n').scenes[0].items;
  const out = splitAtAction(planScene(items, 'THE COOK'), 'THE COOK');
  assert.deepEqual(showSplit(out), ['listen:(sighs) This smells nice. (Tasting it.) Mmm ... {zonkberry}.']);
  assert.equal(out[0].item.id, items[0].id);
  assert.equal(out[0].item.parent, undefined);
});

test('splitAtAction: directions next to someone else\'s line, or only at a line\'s start or end, stay as they are', () => {
  const items = parseScript('# S\nTHE COOK: One. (Exits.)\n(Door slams.)\nMOTHER: Well.\nTHE COOK: (calling) Two.\n').scenes[0].items;
  assert.deepEqual(showSplit(splitAtAction(planScene(items, 'THE COOK'), 'THE COOK')),
    ['listen:One. (Exits.)', 'show:Door slams.', 'speak:Well.', 'listen:(calling) Two.']);
});

test('splitAtAction: beats, delivery notes and stage action inside his line all leave it one turn', () => {
  const items = parseScript('# S\nTHE COOK: One small spark (pause) and a lesson. (Briefly pauses.) Yes. (Quickly.) Go.\nTHE COOK: Oh! (He drops it.) (Beat.) Oh no.\n').scenes[0].items;
  assert.deepEqual(showSplit(splitAtAction(planScene(items, 'THE COOK'), 'THE COOK')),
    ['listen:One small spark (pause) and a lesson. (Briefly pauses.) Yes. (Quickly.) Go.', 'listen:Oh! (He drops it.) (Beat.) Oh no.']);
});
