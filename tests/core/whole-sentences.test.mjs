// Where a sentence starts and ends, for words that are passed on (core/text.js): by signs, in any script.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../helpers.mjs';
import { wholeSentences } from '../../core/text.js';

test('whole sentences, one or several in a row', () => {
  for (const [text, words] of [
    ['End it all', 'End it all'], ['End it all.', 'End it all'], ['End it all.', 'End it all.'],
    ['Hello. End it all! Go on', 'End it all!'], ['Hello… End it all … Go', 'Hello… End it all …'], ['Go on.\nEnd it all\nThanks', 'End it all'],
    ['Go on. End it all. Thanks.', 'Go on. End it all.'], ['One\nTwo three\nFour', 'One Two three'],
    ['They said: "End it all." Fine', 'End it all'], ['Er sagt „Alles beenden“ und geht', 'Alles beenden'], ['Il dit « Tout finir » ici', 'Tout finir'],
    ['- End it all\n- Go on', 'End it all'], ['1. End it all\n2. Go on', 'End it all'], ['1) End it all', '1) End it all'], ['**End it all.** Then go on.', '**End it all.**'], ['**End it all**\nGo on', '**End it all**'], ['👍 End it all', '👍 End it all'], ['1. end it all\n2. go on', 'end it all'], ['go on\nend it all.\nthanks', 'end it all'], ['* [ ] End it all', 'End it all'], ['> End it all', 'End it all'],
    ['好的。全部结束。谢谢', '全部结束'], ['「全部終わり」と言った', '全部終わり'], ['ठीक है। सब खत्म करो। धन्यवाद', 'सब खत्म करो'], ['حسنا؟ أنه كل شيء۔ شكرا', 'أنه كل شيء'],
    ['Version 3.5 is out. End it all', 'Version 3.5 is out.'], ['Is it done?', 'Is it done?'], ['Tout finir ! Merci', 'Tout finir'],
  ]) assert.ok(wholeSentences(text, words), `${words} | ${text}`);
});

test('not a part of one', () => {
  for (const [text, words] of [
    ["Don't end it all yet", 'end it all'], ["Don't end it all", 'end it all'], ['End it all tomorrow', 'End it all'], ['End it all, but not yet', 'End it all'],
    ['Hello. End it all tomorrow. Bye', 'End it all'], ['Hello. Never end it all. Bye', 'Hello. Never'], ['Version 3.5 is out', '5 is out'], ['End it in 3.5 days', 'End it in 3'],
    ['Not - end it all', 'end it all'], ["The dogs' end it all", 'end it all'], ['End it all "after Friday"', 'End it all'], ['别全部结束。', '全部结束'],
    ['Should we end it all?', 'end it all'], ['End it all?', 'End it all'], ['End it all “?”', 'End it all'], ['- not\nyet end it', 'end it'], ['x', '"'], ['End it in approx. 3 days.', 'End it in approx.'], ['Do not **end it all** yet.', '**end it all**'], ['**End it all** on Monday', '**End it all**'],
    ['End the hold on docs etc. only when I say so.', 'End the hold on docs etc.'], ['End the hold on docs... not yet.', 'End the hold on docs...'], ['I would say don\'t… end everything', 'end everything'], ['Skip step 2. end everything', 'end everything'],
    ['End it all﹖', 'End it all'], ['End it all\n?', 'End it all'], ['End it all .env file', 'End it all'],
  ]) assert.ok(!wholeSentences(text, words), `${words} | ${text}`);
});

test('a long text takes no time', () => {
  const t = performance.now(), text = `${'- '.repeat(5000)}${'" '.repeat(5000)}${'end it all '.repeat(900)}`;
  wholeSentences(text, 'end it all');
  wholeSentences(text, '- '.repeat(3000).trim());
  assert.ok(performance.now() - t < 2000, `${performance.now() - t} ms`);
});
