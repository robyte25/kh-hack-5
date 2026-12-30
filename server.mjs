import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import puppeteer from "puppeteer-core";
const PORT = Number.parseInt(process.env.PORT || "3000", 10);
const API_KEY = process.env.API_KEY || "";
const INPUT_SELECTOR = 'input[data-functional-selector="username-input"], input[name="nickname"]';
const SUBMIT_SELECTOR = 'button[data-functional-selector="join-button-username"]';
const CANDIDATE_PATHS = [process.env.CHROME_PATH, process.env.PUPPETEER_EXECUTABLE_PATH, "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"].filter(Boolean);
let activeBrowserJobs = 0;
const findBrowserExecutable = () => CANDIDATE_PATHS.find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || null;
const generateCode = (len = 5) => Array.from({ length: len }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[crypto.randomInt(36)]).join("");
const normalizeJoinUrl = (rawUrl, pin) => { if (rawUrl && rawUrl.trim()) { new URL(rawUrl.trim()); return rawUrl.trim(); } const cleanPin = String(pin || "").replace(/\D/g, ""); if (!cleanPin) throw new Error("Weder URL noch PIN"); return `https://kahoot.it/?pin=${encodeURIComponent(cleanPin)}&refer_method=link`; };
const sendJson = (res, code, payload) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, x-api-key" }); res.end(JSON.stringify(payload)); };
async function runKahootJoin({ url, pin, nickname, delayMs = 40 }) {
  const executablePath = findBrowserExecutable();
  if (!executablePath) throw new Error("Kein Chromium gefunden");
  const targetUrl = normalizeJoinUrl(url, pin);
  const finalNickname = (nickname && String(nickname).trim()) || generateCode(5);
  let browser;
  try {
    browser = await puppeteer.launch({ executablePath, headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--no-zygote", "--single-process"] });
    const page = await browser.newPage();
    page.setDefaultTimeout(25000);
    await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 35000 });
    await page.waitForSelector(INPUT_SELECTOR, { visible: true, timeout: 20000 });
    const inputEl = await page.$(INPUT_SELECTOR);
    await inputEl.scrollIntoViewIfNeeded(); await inputEl.click(); await inputEl.type(finalNickname, { delay: delayMs });
    await page.waitForSelector(SUBMIT_SELECTOR, { visible: true, timeout: 15000 });
    const submitEl = await page.$(SUBMIT_SELECTOR);
    await submitEl.scrollIntoViewIfNeeded(); await submitEl.click();
    await new Promise((r) => setTimeout(r, 3000));
    return { ok: true, nickname: finalNickname, finalUrl: page.url() };
  } finally { if (browser) await browser.close().catch(() => {}); }
}
http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return sendJson(res, 204, {});
  if (req.method === "GET" && req.url === "/health") return sendJson(res, 200, { ok: true, activeBrowserJobs });
  if (req.method !== "POST" || req.url !== "/join") return sendJson(res, 404, { ok: false, error: "Not found" });
  if (API_KEY && req.headers["x-api-key"] !== API_KEY) return sendJson(res, 401, { ok: false, error: "Unauthorized" });
  if (activeBrowserJobs >= 1) return sendJson(res, 429, { ok: false, error: "Busy" });
  let body = ""; for await (const c of req) body += c;
  activeBrowserJobs++;
  try { const data = JSON.parse(body || "{}"); const r = await runKahootJoin(data); return sendJson(res, 200, r); }
  catch (e) { return sendJson(res, 500, { ok: false, error: e.message || String(e) }); }
  finally { activeBrowserJobs--; }
}).listen(PORT, "0.0.0.0");
