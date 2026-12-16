import { chromium } from "playwright";
const b = await chromium.launch();
for (const width of [1440, 390]) {
  const p = await b.newPage({ viewport: { width, height: 900 } });
  p.on("pageerror", console.log);
  await p.goto("http://127.0.0.1:4317", { waitUntil: "networkidle" });
  await p.screenshot({ path: "/tmp/" + width + ".jpg" });
}
await b.close();
