// Captures a full-page screenshot at an exact viewport width over CDP.
// Usage: node scripts/capture.mjs <url> <width> <outfile.png>
import { writeFile } from "node:fs/promises";

const url = process.argv[2];
const width = Number(process.argv[3] || 390);
const out = process.argv[4] || "shot.png";
const script = process.argv[5] || "";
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
  mobile: width < 700
});
await send("Page.enable");
await send("Page.navigate", { url });
await new Promise((resolve) => setTimeout(resolve, 2500));

if (script) {
  await send("Runtime.evaluate", { expression: script, awaitPromise: true });
  await new Promise((resolve) => setTimeout(resolve, 400));
}

const metrics = await send("Page.getLayoutMetrics");
const height = Math.ceil(metrics.cssContentSize.height);

await send("Emulation.setDeviceMetricsOverride", {
  width,
  height,
  deviceScaleFactor: 1,
  mobile: width < 700
});
await new Promise((resolve) => setTimeout(resolve, 400));

const shot = await send("Page.captureScreenshot", {
  format: "png",
  captureBeyondViewport: true,
  clip: { x: 0, y: 0, width, height, scale: 1 }
});

await writeFile(out, Buffer.from(shot.data, "base64"));
console.log(`${out} ${width}x${height}`);
ws.close();
