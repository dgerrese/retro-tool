import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markdown, inline } from '../src/markdown.js';

test('inline formatting', () => {
  assert.deepEqual(inline('a **b *c* g** `d` ~~f~~'), [
    'a ', { tag: 'strong', children: ['b ', { tag: 'em', children: ['c'] }, ' g'] },
    ' `d` ', { tag: 's', children: ['f'] },
  ]);
  assert.deepEqual(inline('2 * 3 * 4'), ['2 * 3 * 4']);
});

test('links and images only with http(s); bad URLs stay text', () => {
  assert.deepEqual(inline('[x](https://a.nl)'), [{ tag: 'a', href: 'https://a.nl', children: ['x'] }]);
  assert.deepEqual(inline('[x](javascript:alert(1))'), ['[x](javascript:alert(1))']);
  assert.deepEqual(inline('![cat](https://a.nl/c.png)'), [{ tag: 'img', src: 'https://a.nl/c.png', alt: 'cat' }]);
  assert.deepEqual(inline('![cat](http://a.nl/c.png)'), ['!', { tag: 'a', href: 'http://a.nl/c.png', children: ['cat'] }]);
  assert.deepEqual(inline('[x](https://[)'), ['[x](https://[)']);
});

test('blocks: lines, bullet and numbered lists', () => {
  assert.deepEqual(markdown('hi\nthere\n- a\n* b\n1. c\nbye'), [
    { tag: 'p', children: ['hi', '\n', 'there'] },
    { tag: 'ul', children: [{ tag: 'li', children: ['a'] }, { tag: 'li', children: ['b'] }] },
    { tag: 'ol', children: [{ tag: 'li', children: ['c'] }] },
    { tag: 'p', children: ['bye'] },
  ]);
});

test('headings', () => {
  assert.deepEqual(markdown('# Big **one** #\n### small\n#nope'), [
    { tag: 'h1', children: ['Big ', { tag: 'strong', children: ['one'] }] },
    { tag: 'h3', children: ['small'] },
    { tag: 'p', children: ['#nope'] },
  ]);
});


test('quotes join consecutive lines', () => {
  assert.deepEqual(markdown('> a *b*\n>c\nd'), [
    { tag: 'blockquote', children: ['a ', { tag: 'em', children: ['b'] }, '\n', 'c'] },
    { tag: 'p', children: ['d'] },
  ]);
});
