// Runs in every Smart Object's frame, before the SDK and the object's own code
// (ObjectHost.wrap). In Prepare the teacher taps the words of a slide and types
// over them: the frame finds the words and shows the caret, the board
// (objectText.ts) decides and saves. Until the board asks, this does nothing.
(() => {
  "use strict";
  const board = window.parent;
  const send = (m) => board.postMessage({ rupok: 1, type: "words", ...m }, "*");
  /** As in the page's HTML: what crates/rupok-live/src/object_text.rs counts. */
  const HIDDEN = "script,style,textarea,title,noscript,template,iframe,xmp";
  const words = (s) => s.split(/\s+/).filter(Boolean).join(" ");
  /** The words under the last tap: { node, x, y }. */
  let hit = null;
  /** Parts to use rather than to read: a second tap on one uses the object. */
  const LIVE = "button,a,input,select,textarea,summary,label,canvas,video,audio,[onclick],[role=button],[tabindex],[draggable=true]";
  const live = (el) => !!el && (!!el.closest(LIVE) || /pointer|grab|resize/.test(getComputedStyle(el).cursor));
  /** What is being typed over. */
  let now = null;
  /** The press that ended the typing is not a press on the object. */
  let quiet = false;

  const seen = (el) =>
    !el.checkVisibility || el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true });

  function find(x, y) {
    const all = [];
    const walk = document.createTreeWalker(document, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode;
      if (n.data.trim() && n.parentElement && !n.parentElement.closest(HIDDEN)) all.push(n);
    }
    const range = document.createRange();
    const under = (n) => {
      range.selectNodeContents(n);
      return [...range.getClientRects()].some((r) => x > r.left - 4 && x < r.right + 4 && y > r.top - 2 && y < r.bottom + 2);
    };
    // The last one is on top. Drawn text (SVG, formulas) has no caret.
    const node = [...all].reverse().find((n) => under(n) && !n.parentElement.closest("svg,.katex,select,[contenteditable]") && seen(n.parentElement));
    hit = node ? { node, x, y } : null;
    if (!node) return send({ found: null, live: live(document.elementFromPoint(x, y)) });
    const same = all.filter((n) => words(n.data) === words(node.data));
    send({ found: { text: node.data.trim(), shown: shown(node), nth: same.indexOf(node) + 1, of: same.length } });
  }

  const pre = (node) => getComputedStyle(node.parentElement).whiteSpace.startsWith("pre");
  const shown = (node) => (pre(node) ? node.data.trim() : words(node.data));

  function start(accent) {
    if (!hit || !hit.node.isConnected) return send({ done: "cancel" });
    const { node, x, y } = hit;
    const old = node.data;
    const box = document.createElement("rupok-words");
    now = { node, old, box, tail: new Text(old.slice(old.trimEnd().length)), shown: shown(node), lines: pre(node) };
    box.textContent = now.shown;
    try { box.contentEditable = "plaintext-only"; } catch { box.contentEditable = "true"; }
    box.spellcheck = false;
    // On a button, whose own colour may be the accent, its text colour.
    const ink = node.parentElement.closest("button,a,[role=button]") ? "currentColor" : accent;
    box.style.cssText =
      `outline:3px solid ${ink};outline-offset:3px;border-radius:4px;caret-color:${ink};` +
      "cursor:text;pointer-events:auto;-webkit-user-select:text;user-select:text;min-width:.6em";
    node.data = old.slice(0, old.length - old.trimStart().length);
    node.after(box, now.tail);
    box.focus({ preventScroll: true });
    // The caret goes where the tap was.
    const sel = getSelection();
    const at = document.caretPositionFromPoint?.(x, y);
    const r = at ? null : document.caretRangeFromPoint?.(x, y);
    const [n, i] = at ? [at.offsetNode, at.offset] : r ? [r.startContainer, r.startOffset] : [null, 0];
    if (n && box.contains(n)) sel.collapse(n, i);
    else { sel.selectAllChildren(box); sel.collapseToEnd(); }
  }

  const typed = () => [...now.box.childNodes].map((n) => (n.nodeName === "BR" ? "\n" : n.textContent)).join("").replace(/\u00a0/g, " ").replace(/\n$/, "");

  /** Back to one plain text node, the one the object's own code may hold. */
  function stop(keep) {
    if (!now) return;
    const { node, old, box, tail, shown } = now;
    const text = keep ? typed() : shown;
    now = null;
    node.data = text === shown ? old : node.data + text + tail.data;
    box.remove();
    tail.remove();
  }

  function finish(done, next) {
    stop(done === "keep");
    send({ done, next });
  }

  function key(e) {
    if (e.isComposing) return; // Enter picks a word in a Bangla keyboard
    const mod = e.ctrlKey || e.metaKey;
    const put = (s) => { e.preventDefault(); document.execCommand("insertText", false, s); };
    if (e.key === "Enter" && now.lines && !mod) put("\n");
    else if (e.key === "Enter" || e.key === "Tab" || (mod && e.key.toLowerCase() === "s")) { e.preventDefault(); finish("keep"); }
    else if (e.key === "Escape") { e.preventDefault(); finish("cancel"); }
    else if (e.key === "F5") e.preventDefault();
    else if (e.key === " " && !mod && now.box.closest("button,summary")) put(" "); // it would press the button
  }

  // While typing, neither the object nor the SDK hears the keys and taps.
  for (const type of [
    "keydown", "keypress", "keyup", "beforeinput", "input", "compositionstart", "compositionupdate", "compositionend",
    "paste", "cut", "copy", "pointerdown", "pointermove", "pointerup", "mousedown", "mousemove", "mouseup",
    "touchstart", "touchmove", "touchend", "click", "dblclick",
  ]) {
    window.addEventListener(type, (e) => {
      if (!now && !quiet) return;
      e.stopImmediatePropagation();
      if (type === "click") e.preventDefault(); // a link or a button
      if (!now) return;
      if (type === "keydown") key(e);
      else if (type === "keyup" && e.key === " ") e.preventDefault();
      else if (type === "input") {
        now.box.style.display = now.box.textContent ? "" : "inline-block"; // room for the caret
        send({ draft: typed() });
      } else if (type === "pointerdown" && !now.box.contains(e.target)) {
        quiet = true;
        setTimeout(() => { quiet = false; }, 800);
        finish("keep", [e.clientX, e.clientY]);
      }
    }, true);
  }

  window.addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== board || !m || m.rupok !== 1 || m.type !== "words") return;
    e.stopImmediatePropagation();
    if (m.at) { stop(true); find(m.at[0], m.at[1]); }
    else if (m.edit) start(m.edit);
    else if (m.end) stop(m.end === "keep");
  }, true);
})();
