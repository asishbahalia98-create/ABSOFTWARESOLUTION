import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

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
    await page.locator(".oracle-reference-form").waitFor();
    const layout = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, submitHeight: document.querySelector(".oracle-login-submit")?.getBoundingClientRect().height ?? 0, overflow: [...document.querySelectorAll("body *")].map(el=>({tag:el.tagName,cls:typeof el.className==="string"?el.className:"",left:Math.round(el.getBoundingClientRect().left),right:Math.round(el.getBoundingClientRect().right),width:Math.round(el.getBoundingClientRect().width)})).filter(el=>el.right>document.documentElement.clientWidth+2||el.left< -2).sort((a,b)=>b.right-a.right).slice(0,12) }));
    if (layout.scrollWidth > layout.width + 2) throw new Error(viewport.name + " horizontal overflow: " + JSON.stringify(layout));
    if (layout.submitHeight < 40) throw new Error(viewport.name + " login button is too small for touch: " + layout.submitHeight);
    if (errors.length) throw new Error(viewport.name + " browser errors: " + errors.join("; "));
    const manifest = await page.evaluate(async () => { const link = document.querySelector('link[rel="manifest"]'); const response = await fetch(link.href); return response.json(); });
    if (manifest.display !== "standalone") throw new Error("PWA manifest is not installable");
    if (!manifest.icons.some(icon => icon.type === "image/png" && icon.sizes === "180x180")) throw new Error("iOS PNG home-screen icon missing");
    const appleIcon = await page.request.get("http://127.0.0.1:4173/apple-touch-icon.png");
    if (!appleIcon.ok()) throw new Error("Apple touch icon asset is not served");
    await page.close();
    process.stdout.write("PASS " + viewport.name + " " + JSON.stringify(layout) + "\n");
  }
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.goto("http://127.0.0.1:4173/");
  await page.waitForTimeout(500);
  const sw = await page.evaluate(() => "serviceWorker" in navigator);
  if (!sw) throw new Error("Service worker API unavailable in mobile browser context");
  const registrations = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
  if (registrations < 1) throw new Error("ERP service worker did not register in mobile browser");
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.locator(".oracle-login-top .language-toggle").click()]);
  await page.waitForFunction(() => document.documentElement.lang === "hi-Latn", null, { timeout: 5000 });
  process.stdout.write("PASS English / Roman Hindi language switch\n");
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.locator(".oracle-login-top .language-toggle").click()]);
  await page.waitForFunction(() => document.documentElement.lang === "en", null, { timeout: 5000 });
  process.stdout.write("PASS PWA manifest and service-worker browser support\n");
  await page.close();
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}