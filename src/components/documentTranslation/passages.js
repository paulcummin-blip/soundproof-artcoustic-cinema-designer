/**
 * passages.js
 * -----------
 * ADI-INT-02. Reads every printed passage of a composed document, and puts a translation
 * back in exactly the same place. The page's own elements, styles, drawings and figures are
 * never rebuilt: only text changes.
 *
 * A passage is a whole sentence or label. Inline formatting inside it travels as numbered
 * markers ([[1]]…[[/1]]), so a translation can move a phrase without losing its emphasis.
 * SVG captions are one passage each, because a drawing positions every one separately.
 */

const HIDDEN = 'script,style,noscript,template,title,desc,defs,metadata';
const VOID = 'br,img,svg,canvas,input,video,hr,wbr';
const collapse = (text) => text.replace(/[ \t\r\n]+/g, ' ');
const hasLetters = (text) => /\p{L}/u.test(text);

function styleOf(element) {
  return element.ownerDocument.defaultView.getComputedStyle(element);
}
const invisible = (element) => {
  if (element.matches(HIDDEN)) return true;
  const { display, visibility } = styleOf(element);
  return display === 'none' || visibility === 'hidden';
};

/** An element that flows inside a sentence, with nothing block-level inside it. */
function inline(element) {
  if (element.matches(VOID)) return true;
  if (invisible(element)) return true;
  if (!styleOf(element).display.startsWith('inline')) return false;
  return [...element.children].every(inline);
}
const atomic = (element) => element.matches(VOID) || invisible(element) || !hasLetters(element.textContent);

/** Preformatted copy breaks at its own line ends, so each line is its own passage. */
function splitLines(node) {
  if (!node.data.includes('\n') || !styleOf(node.parentElement).whiteSpace.startsWith('pre')) return [node];
  const nodes = [];
  for (let rest = node; rest;) {
    const at = rest.data.indexOf('\n');
    if (at < 0) { nodes.push(rest); break; }
    const line = rest;
    const after = rest.splitText(at);
    rest = after.splitText(1);
    nodes.push(line, null);
  }
  return nodes;
}

function serialise(nodes, elements) {
  return nodes.map((node) => {
    if (node.nodeType === 3) return node.data;
    elements.push(node);
    const number = elements.length;
    if (atomic(node)) return `[[${number}/]]`;
    return `[[${number}]]${serialise([...node.childNodes].filter((child) => child.nodeType === 1 || child.nodeType === 3), elements)}[[/${number}]]`;
  }).join('');
}

function collect(element, add) {
  if (invisible(element)) return;
  if (element.namespaceURI === 'http://www.w3.org/2000/svg') {
    for (const child of element.childNodes) {
      if (child.nodeType === 1) collect(child, add);
      else if (child.nodeType === 3 && hasLetters(child.data)) add([child], []);
    }
    return;
  }
  let run = [];
  const flush = () => {
    const nodes = run;
    run = [];
    if (nodes.some((node) => node.nodeType === 3 && hasLetters(node.data))) {
      const elements = [];
      add(nodes, elements, serialise(nodes, elements));
      nodes.filter((node) => node.nodeType === 1).forEach((node) => {
        const drawings = node.matches('svg') ? [node] : [...node.querySelectorAll('svg')];
        drawings.forEach((drawing) => collect(drawing, add));
      });
    } else nodes.filter((node) => node.nodeType === 1).forEach((node) => collect(node, add));
  };
  for (const child of [...element.childNodes]) {
    if (child.nodeType === 3) {
      for (const node of splitLines(child)) { if (node) run.push(node); else flush(); }
    } else if (child.nodeType === 1) {
      if (inline(child)) run.push(child);
      else { flush(); collect(child, add); }
    }
  }
  flush();
}

/** The outermost page frames, so nothing outside a printed page is ever read. */
export function pageFrames(root, pageSelector) {
  return [...root.ownerDocument.querySelectorAll(pageSelector)].filter((frame) => root.contains(frame) && !frame.parentElement?.closest(pageSelector));
}

/**
 * @returns {{ passages: Object, places: Map }} the English by passage number, in reading
 *   order, and where each one is printed. Wording printed twice is one passage.
 */
export function readPassages(root, pageSelector, extra = []) {
  const ids = new Map();
  const places = new Map();
  const identify = (text) => {
    if (!ids.has(text)) ids.set(text, `s${String(ids.size + 1).padStart(4, '0')}`);
    return ids.get(text);
  };
  for (const frame of pageFrames(root, pageSelector)) {
    collect(frame, (nodes, elements, text = nodes[0].data) => {
      const id = identify(collapse(text).trim());
      const parent = nodes[0].parentElement;
      parent.setAttribute('data-passages', `${parent.getAttribute('data-passages') || ''} ${id}`.trim());
      if (!places.has(id)) places.set(id, []);
      places.get(id).push({ nodes, elements });
    });
  }
  extra.forEach(identify);
  return { passages: Object.fromEntries([...ids].map(([text, id]) => [id, text])), places };
}

function place({ nodes, elements }, text) {
  const document = nodes[0].ownerDocument;
  const before = nodes[0].nodeType === 3 ? /^[ \t\r\n]*/.exec(nodes[0].data)[0] : '';
  const last = nodes[nodes.length - 1];
  const after = last.nodeType === 3 ? /[ \t\r\n]*$/.exec(last.data)[0] : '';
  const root = document.createDocumentFragment();
  const open = [root];
  for (const token of (before + text + after).split(/(\[\[\/?\d+\/?\]\])/)) {
    const marker = /^\[\[(\/?)(\d+)(\/?)\]\]$/.exec(token);
    if (!marker) { if (token) open[open.length - 1].append(document.createTextNode(token)); continue; }
    if (marker[1]) { open.pop(); continue; }
    const element = elements[Number(marker[2]) - 1].cloneNode(Boolean(marker[3]));
    open[open.length - 1].append(element);
    if (!marker[3]) open.push(element);
  }
  nodes[0].before(root);
  nodes.forEach((node) => node.remove());
}

/** Writes the translation into the page. Every passage must have one. */
export function writePassages({ passages, places }, translation) {
  if (Object.keys(passages).some((id) => !translation[id]?.trim())) throw new Error('The translation does not cover the whole document.');
  for (const [id, uses] of places) uses.forEach((use) => place(use, translation[id]));
}

/** The passages a composed document actually prints. */
export function printedPassages(root) {
  return new Set([...root.querySelectorAll('[data-passages]')].flatMap((element) => element.getAttribute('data-passages').split(' ')));
}