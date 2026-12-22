import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, webkit } from "playwright";

const server = spawn("npm", ["run", "preview", "--", "--host", "127.0.0.1", "--port", "4173", "--strictPort"], { stdio: "ignore" });
let browser;
try {
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try { const response = await fetch("http://127.0.0.1:4173/"); if (response.ok) { ready = true; break; } } catch {}
    await delay(500);
  }
  if (!ready) throw new Error("Vite preview did not start");
  browser = await chromium.launch({ headless: true });
  for (const viewport of [{ name: "desktop", width: 1440, height: 900 }, { name: "Android-sized", width: 360, height: 800 }, { name: "iPhone-sized", width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
    await page.locator(".login-reference-form").waitFor();
    const layout = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, submitHeight: document.querySelector(".login-reference-submit")?.getBoundingClientRect().height ?? 0, overflow: [...document.querySelectorAll("body *")].map(el=>({tag:el.tagName,cls:typeof el.className==="string"?el.className:"",left:Math.round(el.getBoundingClientRect().left),right:Math.round(el.getBoundingClientRect().right),width:Math.round(el.getBoundingClientRect().width)})).filter(el=>el.right>document.documentElement.clientWidth+2||el.left< -2).sort((a,b)=>b.right-a.right).slice(0,12) }));
    if (layout.scrollWidth > layout.width + 2) throw new Error(viewport.name + " horizontal overflow: " + JSON.stringify(layout));
    if (layout.submitHeight < 40) throw new Error(viewport.name + " login button is too small for touch: " + layout.submitHeight);
    if (errors.length) throw new Error(viewport.name + " browser errors: " + errors.join("; "));
    const manifest = await page.evaluate(async () => { const link = document.querySelector('link[rel="manifest"]'); const response = await fetch(link.href); return response.json(); });
    if (manifest.display !== "standalone") throw new Error("PWA manifest is not installable");
    await page.close();
    process.stdout.write("PASS " + viewport.name + " " + JSON.stringify(layout) + "\n");
  }
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.goto("http://127.0.0.1:4173/");
  await page.waitForTimeout(500);
  const sw = await page.evaluate(() => "serviceWorker" in navigator);
  if (!sw) throw new Error("Service worker API unavailable in mobile browser context");
  process.stdout.write("PASS PWA manifest and service-worker browser support\n");
  await page.close();
  const safari = await webkit.launch({ headless: true });
  const safariPage = await safari.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const safariErrors = [];
  safariPage.on("pageerror", error => safariErrors.push(error.message));
  await safariPage.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
  await safariPage.locator(".login-reference-form").waitFor();
  const safariLayout = await safariPage.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, submitHeight: document.querySelector(".login-reference-submit")?.getBoundingClientRect().height ?? 0 }));
  if (safariLayout.scrollWidth > safariLayout.width + 2 || safariLayout.submitHeight < 40) throw new Error("iPhone Safari/WebKit layout failed: " + JSON.stringify(safariLayout));
  if (safariErrors.length) throw new Error("iPhone WebKit browser errors: " + safariErrors.join("; "));
  process.stdout.write("PASS iPhone Safari/WebKit emulation " + JSON.stringify(safariLayout) + "\n");
  await safari.close();
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}