// Measures horizontal overflow in a running headless browser over CDP.
// Usage: node scripts/measure-overflow.mjs <url> [width]
const url = process.argv[2] || "http://localhost:4173/preview?diag=1";
const width = Number(process.argv[3] || 390);
const port = Number(process.env.CDP_PORT || 9333);

const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = targets.find((t) => t.type === "page");
if (!page) {
  console.error("no page target");
  process.exit(1);
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const pending = new Map();

const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const messageId = ++id;
    pending.set(messageId, { resolve, reject });
    ws.send(JSON.stringify({ id: messageId, method, params }));
  });

ws.addEventListener("message", (event) => {
  const data = JSON.parse(event.data);
  const entry = pending.get(data.id);
  if (!entry) return;
  pending.delete(data.id);
  if (data.error) entry.reject(new Error(data.error.message));
  else entry.resolve(data.result);
});

await new Promise((resolve) => ws.addEventListener("open", resolve, { once: true }));

await send("Emulation.setDeviceMetricsOverride", {
  width,
  height: 900,
  deviceScaleFactor: 1,
  mobile: true
});
await send("Page.enable");
await send("Page.navigate", { url });
await new Promise((resolve) => setTimeout(resolve, 2500));

const expression = `(() => {
  const viewport = document.documentElement.clientWidth;
  const offenders = [];
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect();
    if (r.width > viewport + 1 || r.right > viewport + 1) {
      offenders.push({
        tag: el.tagName.toLowerCase(),
        id: el.id || "",
        cls: String(el.className || "").slice(0, 60),
        width: Math.round(r.width),
        right: Math.round(r.right)
      });
    }
  }
  return JSON.stringify({
    viewport,
    scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    count: offenders.length,
    offenders: offenders.slice(0, 15)
  });
})()`;

const result = await send("Runtime.evaluate", { expression, returnByValue: true });
console.log(result.result.value);
ws.close();
