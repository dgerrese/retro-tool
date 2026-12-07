// Small Markdown subset for card text. Returns a plain tree (strings and {tag, children, href?, src?, alt?});
// the view turns it into DOM nodes, never innerHTML, because card text comes from other people.
// ponytail: quotes hold inline text only; no nested lists or tables; switch to a vendored CommonMark parser if people need them.

const INLINE = /\*\*(.+?)\*\*|~~(.+?)~~|\*([^*\s](?:[^*]*[^*\s])?)\*|!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

export function inline(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const [, bold, strike, em, alt, src, label, href] = m;
    if ((src ?? href) != null && !URL.canParse(src ?? href)) out.push(m[0]);
    else if (bold != null) out.push({ tag: 'strong', children: inline(bold) });
    else if (strike != null) out.push({ tag: 's', children: inline(strike) });
    else if (em != null) out.push({ tag: 'em', children: inline(em) });
    else if (src != null) out.push({ tag: 'img', src, alt });
    else out.push({ tag: 'a', href, children: inline(label) });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const ITEM = { ul: /^\s*[-*+]\s+(.*)$/, ol: /^\s*\d+[.)]\s+(.*)$/ };

export function markdown(text) {
  const out = [];
  let list = null;
  let para = null;
  let quote = null;
  for (const line of text.split(/\r?\n/)) {
    const q = line.match(/^\s*>\s?(.*)$/);
    if (q) {
      if (quote) quote.children.push('\n', ...inline(q[1]));
      else out.push((quote = { tag: 'blockquote', children: inline(q[1]) }));
      list = para = null;
      continue;
    }
    quote = null;
    const h = line.match(/^\s*(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      out.push({ tag: `h${h[1].length}`, children: inline(h[2]) });
      list = para = null;
      continue;
    }
    const kind = ITEM.ul.test(line) ? 'ul' : ITEM.ol.test(line) ? 'ol' : null;
    if (kind) {
      if (list?.tag !== kind) out.push((list = { tag: kind, children: [] }));
      list.children.push({ tag: 'li', children: inline(line.match(ITEM[kind])[1]) });
      para = null;
    } else {
      list = null;
      // plain lines stay in one block; the card keeps line breaks with white-space: pre-wrap
      if (para) para.children.push('\n', ...inline(line));
      else out.push((para = { tag: 'p', children: inline(line) }));
    }
  }
  return out;
}
