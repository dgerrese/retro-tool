import { addCard, editCard, deleteCard, toggleVote, moveCard, reveal, hide, shown, isRevealed, setOrganiser, setHelper, setDone, isDone, manages, isHelper, canOrganise, voteCount, actingOrganiser } from './board.js';
import { markdown } from './markdown.js';

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

// images load only after a click: loading one shows the viewer's IP address to the image host
const shownImages = new Set();
const tip = (node, text) => { node.dataset.tip = text; return node; };
const mdNode = (node, rerender) => {
  if (typeof node === 'string') return document.createTextNode(node);
  if (node.tag === 'img') {
    if (shownImages.has(node.src)) return Object.assign(el('img'), { src: node.src, alt: node.alt, referrerPolicy: 'no-referrer' });
    const b = el('button', 'imgload', `Show image from ${new URL(node.src).host}`);
    b.type = 'button';
    b.dataset.tip = 'Load this image. Its host sees your IP address.';
    b.addEventListener('click', () => { shownImages.add(node.src); rerender(); });
    return b;
  }
  const e = el(node.tag);
  if (node.href) Object.assign(e, { href: node.href, target: '_blank', rel: 'noopener noreferrer' });
  e.append(...node.children.map((c) => mdNode(c, rerender)));
  return e;
};

// Typing state survives re-renders: drafts per column, the card being edited, and focus by data-key.
const drafts = Object.create(null);
let editing = null; // {id, text}
let focusNext = null;
export function resetBoardView() {
  for (const k of Object.keys(drafts)) delete drafts[k];
  editing = focusNext = null;
}

const live = (board) => Object.values(board.cards).filter((c) => !c.deleted);

export function renderBoard(state, commit) {
  const { board, me } = state;
  const rerender = () => renderBoard(state, commit);
  // next: data-key to focus when the clicked button disappears in the re-render
  const act = (f, next) => () => { f(); if (next) focusNext = next; commit(); };

  const keyed = (node, key) => { node.dataset.key = key; return node; };
  const button = (label, cls, key, onClick) => {
    const b = keyed(el('button', cls, label), key);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  };

  // remember focus + caret
  const a = document.activeElement;
  const focus = { key: focusNext ?? a?.dataset?.key, start: a?.selectionStart, end: a?.selectionEnd };
  focusNext = null;

  const cards = live(board);
  const mayManage = (c) => manages(board, c, me.name, state.present);
  if (editing && !cards.some((c) => c.id === editing.id && mayManage(c))) editing = null;
  const up = (c) => isRevealed(board, c);
  const facedown = (name) => cards.filter((c) => c.author === name && !up(c)).length;
  const acting = actingOrganiser(board, state.present);
  const iOrganise = acting === me.name;
  const iHelp = canOrganise(board, me.name, state.present); // organiser or helper

  // ---- participants ----
  const people = new Map([[me.name, state.present.find((p) => p.name === me.name) ?? me]]);
  for (const p of [...state.present].sort((x, y) => x.joinedAt - y.joinedAt)) if (!people.has(p.name)) people.set(p.name, p);
  // imported cards (card.revealed) come from an old retro: their authors were never here
  const left = [...new Set(cards.filter((c) => !c.revealed).map((c) => c.author))].filter((n) => !people.has(n));

  const chip = (name, isLeft) => {
    const n = facedown(name), isMe = name === me.name;
    const c = el('span', `chip${name === acting ? ' org' : ''}${isLeft ? ' left' : ''}`, isMe ? `${name} (you)` : name);
    if (name === acting) c.append(el('span', 'tag', 'organiser'));
    else if (isHelper(board, name)) c.append(el('span', 'tag', 'helper'));
    if (isLeft) c.append(el('span', 'tag', 'left'));
    const done = isDone(board, name);
    if (isMe) {
      const d = button(done ? '✓ Done' : "I'm done", `btn sm${done ? ' primary' : ''}`, 'done', act(() => setDone(board, name, !done)));
      d.setAttribute('aria-pressed', done);
      d.dataset.tip = done ? 'Still writing? Click to take back "done"' : 'Tell the others you have finished writing cards';
      c.append(d);
    } else if (done) c.append(el('span', 'tag done', '✓ done'));
    if (n) {
      const pile = el('span', 'pile');
      pile.setAttribute('role', 'img');
      pile.setAttribute('aria-label', `${n} face-down card${n === 1 ? '' : 's'}`);
      const stack = el('span', 'stack');
      for (let i = 0; i < Math.min(n, 3); i++) stack.append(el('i'));
      pile.append(stack, el('span', 'n', String(n)));
      c.append(pile);
    }
    const isShown = shown(board, name);
    if (isShown && !n && !isMe) c.append(el('span', 'tag', 'revealed'));
    if (iHelp && n) {
      const b = button('Reveal', 'btn sm primary', `reveal:${name}`, act(() => reveal(board, name), `hide:${name}`));
      b.setAttribute('aria-label', `Reveal ${name}'s cards`);
      b.dataset.tip = `Turn ${name}'s cards face-up for everyone`;
      c.append(b);
    }
    // undo an accidental reveal: only when they have cards that the reveal turned face-up
    if (iHelp && isShown && cards.some((x) => x.author === name && !x.revealed)) {
      const b = button('Hide', 'btn sm', `hide:${name}`, act(() => hide(board, name), `reveal:${name}`));
      b.setAttribute('aria-label', `Hide ${name}'s cards again`);
      b.dataset.tip = `Turn ${name}'s cards face-down again`;
      c.append(b);
    }
    if (iOrganise && !isMe && !isLeft) {
      const b = button('Make organiser', 'btn sm', `org:${name}`, act(() => setOrganiser(board, name), `add:${board.columns[0]?.id}`));
      b.setAttribute('aria-label', `Make ${name} organiser`);
      b.dataset.tip = `Give the organiser role to ${name}. You lose it.`;
      const helps = isHelper(board, name);
      const h = button(helps ? 'Remove helper' : 'Make helper', 'btn sm', `help:${name}`, act(() => setHelper(board, name, !helps)));
      h.setAttribute('aria-label', helps ? `Remove ${name} as helper` : `Make ${name} a helper`);
      h.dataset.tip = helps ? `${name} can no longer reveal, hide and move cards` : `Let ${name} reveal, hide and move cards`;
      c.append(b, h);
    }
    return c;
  };
  document.getElementById('people').replaceChildren(...[...people.keys()].map((n) => chip(n, false)), ...left.map((n) => chip(n, true)));
  document.getElementById('alone').hidden = state.present.length !== 1;

  // ---- columns ----
  const textarea = (key, value, label) => {
    const t = keyed(el('textarea'), key);
    t.value = value;
    t.maxLength = 1000;
    t.rows = 2;
    t.setAttribute('aria-label', label);
    // "Copy image" on a web page puts the image's address in the clipboard HTML; paste it as Markdown.
    // ponytail: screenshots (image data, no address) are ignored; they need a P2P image channel, too big for 1000-char cards
    t.addEventListener('paste', (e) => {
      const html = e.clipboardData.getData('text/html');
      const plain = e.clipboardData.getData('text/plain').trim();
      const src = html && new DOMParser().parseFromString(html, 'text/html').querySelector('img')?.getAttribute('src');
      if (!src?.startsWith('https://') || (plain && plain !== src)) return; // normal text paste
      e.preventDefault();
      t.setRangeText(`![](${src.replace(/\)/g, "%29").replace(/\s/g, "%20")})`, t.selectionStart, t.selectionEnd, 'end');
      t.dispatchEvent(new Event('input'));
    });
    return t;
  };
  const enterKey = (t, onEnter, onEsc) => t.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); onEnter(); }
    else if (e.key === 'Escape') { e.preventDefault(); onEsc(); }
  });

  const note = (card) => {
    const mine = card.author === me.name;
    if (editing?.id === card.id) {
      const n = el('div', 'note editing');
      const t = textarea(`edit:${card.id}`, editing.text, 'Edit card');
      t.addEventListener('input', () => { editing.text = t.value; });
      const done = (save) => {
        const text = t.value.trim();
        if (save && text && text !== card.text) editCard(board, card.id, text, me.name, state.present);
        editing = null;
        focusNext = `editbtn:${card.id}`;
        save ? commit() : rerender();
      };
      enterKey(t, () => done(true), () => done(false));
      n.append(t, el('div', 'hint', 'Enter saves · Shift+Enter new line · Esc cancels'));
      return n;
    }
    const n = el('div', `note${mine ? ' mine' : ''}${up(card) ? '' : ' hidden'}`);
    const text = el('div', 'text');
    text.append(...markdown(card.text).map((b) => mdNode(b, rerender)));
    n.append(text);
    const meta = el('div', 'meta');
    meta.append(up(card) ? el('span', null, mine ? `${card.author} (you)` : card.author) : el('span', 'ntag', 'face-down for others'));
    // Edit/Delete sit in the footer with their space always reserved, so hovering never resizes the card
    const tools = el('span', 'tools');
    if (mayManage(card)) {
      tools.append(
        tip(button('Edit', null, `editbtn:${card.id}`, () => {
          editing = { id: card.id, text: card.text };
          focusNext = `edit:${card.id}`;
          rerender();
        }), 'Change the text of this card'),
        tip(button('Delete', null, `del:${card.id}`, act(() => deleteCard(board, card.id, me.name, state.present), `add:${card.column}`)), 'Delete this card for everyone'));
    }
    // keyboard/touch alternative to drag and drop
    if (iHelp && board.columns.length > 1) {
      const move = keyed(el('select'), `move:${card.id}`);
      move.setAttribute('aria-label', 'Move to column');
      move.dataset.tip = 'Move this card to another column';
      move.append(...board.columns.map((col) => Object.assign(el('option', null, col.name), { value: col.id, selected: col.id === card.column })));
      move.addEventListener('change', act(() => moveCard(board, card.id, move.value)));
      tools.append(move);
    }
    if (tools.childElementCount) meta.append(tools);
    if (up(card)) {
      for (const [kind, icon, word] of [['votes', '👍', 'Thumbs up'], ['downs', '👎', 'Thumbs down']]) {
        const votes = voteCount(card, kind);
        if (mine) {
          // you can't vote on your own card; just show the count
          const v = el('span', 'vote own', `${icon} ${votes}`);
          v.setAttribute('aria-label', `${word}: ${votes}`);
          meta.append(v);
        } else {
          const on = card[kind][me.name]?.on === true;
          const v = button(`${icon} ${votes}`, `vote${on ? ' on' : ''}`, `${kind}:${card.id}`, act(() => toggleVote(board, card.id, me.name, kind)));
          v.setAttribute('aria-pressed', on);
          v.dataset.tip = `${kind === 'votes' ? 'Vote for' : 'Vote against'} this card. Click again to take it back.`;
          v.setAttribute('aria-label', `${word} (${votes})`);
          meta.append(v);
        }
      }
    }
    n.append(meta);
    if (!iHelp) return n;
    n.draggable = true;
    n.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-card', card.id); e.dataTransfer.effectAllowed = 'move'; });
    return n;
  };

  // one divider across the whole board, only when it separates revealed cards from your own face-down ones
  const divide = cards.some(up) && cards.some((x) => !up(x) && x.author === me.name);
  document.getElementById('cols').classList.toggle('divided', divide);
  document.getElementById('cols').replaceChildren(...board.columns.map((col) => {
    const c = el('div', 'col');
    c.append(el('h2', 'colh', col.name));
    c.addEventListener('dragover', (e) => {
      if (!iHelp || !e.dataTransfer.types.includes('text/x-card')) return;
      e.preventDefault();
      c.classList.add('drop');
    });
    c.addEventListener('dragleave', (e) => { if (!c.contains(e.relatedTarget)) c.classList.remove('drop'); });
    c.addEventListener('drop', (e) => {
      e.preventDefault();
      c.classList.remove('drop');
      if (!iHelp) return;
      moveCard(board, e.dataTransfer.getData('text/x-card'), col.id);
      commit();
    });
    // others' face-down cards stay in their pile; revealed cards on top, your own face-down cards below.
    // Each column has the same grid rows (subgrid), so the divider lines up across columns.
    const here = cards.filter((x) => x.column === col.id);
    const open = el('div', 'open'), down = el('div', 'down');
    open.append(...here.filter(up).map(note));
    down.append(...here.filter((x) => !up(x) && x.author === me.name).map(note));
    c.append(open);
    if (divide) c.append(el('hr', 'sep'));
    c.append(down);
    const add = textarea(`add:${col.id}`, drafts[col.id] ?? '', `Add a card to ${col.name}`);
    add.className = 'add';
    add.placeholder = '+ Add a card';
    add.rows = 1;
    add.addEventListener('input', () => { drafts[col.id] = add.value; });
    enterKey(add, () => {
      const text = add.value.trim();
      if (!text) return;
      addCard(board, { id: crypto.randomUUID(), column: col.id, text, author: me.name });
      drafts[col.id] = '';
      commit();
    }, () => add.blur());
    down.append(add, el('div', 'hint add-hint', 'Enter adds · Shift+Enter new line'));
    return c;
  }));

  // restore focus + caret
  if (focus.key) {
    const t = [...document.querySelectorAll('#board [data-key]')].find((x) => x.dataset.key === focus.key);
    if (t) {
      t.focus({ preventScroll: true });
      if (t.tagName === 'TEXTAREA') {
        const end = t.value.length;
        t.setSelectionRange(focus.start ?? end, focus.end ?? end);
      }
    }
  }
}
