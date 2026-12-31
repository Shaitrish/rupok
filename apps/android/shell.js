// Runs in the board page (main frame only) inside the Android app.
//
// Android's WebView cannot download `blob:` links, which is how the board
// saves lessons and PDFs. This sends those files to MainActivity over a
// private message port, which asks where to save them.
//
// A port, not addJavascriptInterface: that would hand the bridge to every
// frame, including sandboxed Smart Objects and partner pages.
//
// The value of this script is true the first time it runs in a page.
(() => {
  if (window.__rupokShell) return false;
  Object.defineProperty(window, "__rupokShell", { value: true });

  const CHUNK = 384 * 1024; // a multiple of 3, so the base64 pieces join up
  let port = null;
  let saved = null;
  let queue = Promise.resolve();

  window.addEventListener("message", (e) => {
    // Only the app itself has no source window: frames cannot fake this.
    if (port || e.source || e.data !== "rupok-shell" || !e.ports[0]) return;
    e.stopImmediatePropagation();
    port = e.ports[0];
    port.onmessage = () => saved?.(); // the app finished with one file
  }, true);

  const base64 = (bytes) => {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };

  async function save(blob, name) {
    const done = new Promise((r) => (saved = r));
    port.postMessage(`N${blob.type.split(";")[0] || "application/octet-stream"}\n${name}`);
    for (let i = 0; i < blob.size; i += CHUNK) {
      port.postMessage("D" + base64(new Uint8Array(await blob.slice(i, i + CHUNK).arrayBuffer())));
    }
    port.postMessage("E");
    await done;
  }

  // WebView 132+ has these, but its save screen cannot make a new file.
  // Without them the board downloads instead, which the code below handles.
  for (const picker of ["showSaveFilePicker", "showOpenFilePicker", "showDirectoryPicker"]) window[picker] = undefined;

  // WebView 113 stops showing the ink canvas once the wet-ink canvas exists,
  // until the ink canvas has been resized. So resize it once, by a pixel.
  const start = setInterval(() => {
    const board = window.rupokPerf && document.querySelector("canvas.ink")?.parentElement;
    if (!board) return;
    clearInterval(start);
    board.style.right = "1px";
    requestAnimationFrame(() => requestAnimationFrame(() => (board.style.right = "")));
  }, 50);

  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!port || !this.download || !this.href.startsWith("blob:")) return click.call(this);
    const name = this.download;
    // Fetch now: the board revokes the URL a moment later.
    const blob = fetch(this.href).then((r) => r.blob());
    queue = queue.then(() => blob).then((b) => save(b, name)).catch((e) => console.error("save failed", e));
  };
  return true;
})();
