// ゲーム本体を無変更のまま、仮想時計で1コマずつ確実に録画する共通部品。
// 実時間に依存しないので、GPUの無い環境でも60fpsのコマ落ちなし連番が得られる。
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const BASE = "http://127.0.0.1:5173";
export const FPS = 60;

export async function ensureServer() {
  const up = async () => { try { return (await fetch(BASE + "/")).ok; } catch { return false; } };
  if (await up()) return () => {};
  const child = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "5173", "--strictPort"], { cwd: REPO, stdio: "ignore" });
  for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 300));
  return () => child.kill();
}

// 仮想時計: __vt.go() 以後、rAF・performance.now・Date.now は __vt.step(ms) でしか進まない
function clockShim() {
  const rn = performance.now.bind(performance), rd = Date.now.bind(Date), rr = window.requestAnimationFrame.bind(window);
  let virt = false, vt = 0, d0 = 0, id = 1e6, q = new Map();
  performance.now = () => (virt ? vt : rn());
  Date.now = () => (virt ? d0 + vt : rd());
  window.requestAnimationFrame = (cb) => { const i = ++id; q.set(i, cb); if (!virt) rr(() => { if (!virt && q.delete(i)) cb(rn()); }); return i; };
  window.cancelAnimationFrame = (i) => q.delete(i);
  window.__vt = {
    go() { virt = true; vt = rn(); d0 = rd() - vt; },
    step(ms) { vt += ms; const cur = [...q]; for (const [i] of cur) q.delete(i); for (const [, cb] of cur) cb(vt); },
    shot(ms) { this.step(ms); return document.querySelector("canvas").toDataURL("image/jpeg", 0.96); },
  };
}
// 開発用の注記・操作説明・タッチボタンを映さない（予告用。ブラウザ内の表示だけ）
function hideShim() {
  window.__hide = { text: true, scroll: false, fn: null };
  window.__applyHide = () => {
    const g = window.__game; if (!g) return;
    const walk = (list) => { for (const c of list) {
      if (c.type === "Text" && (window.__hide.text === true || /Collision表示|\[DEV\]/.test(c.text))) c.setVisible(false);
      if (c.type === "Container" && c.list) walk(c.list);
    } };
    for (const s of g.scene.getScenes(true)) { if (window.__hide.text !== null) walk(s.children.list); if (window.__hide.fn) window.__hide.fn(s); }
  };
}

export async function open(url, { warm = 2500, party = false, reseed = 1 } = {}) {
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage({ viewport: { width: 960, height: 720 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(clockShim);
  await page.addInitScript(hideShim);
  await page.addInitScript((seed) => { let s = seed; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }, reseed);
  await page.goto(BASE + url);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).length, undefined, { timeout: 60000 });
  await page.waitForTimeout(warm);
  if (party) {
    await page.evaluate(async () => {
      const m = await import("/src/systems/PartySystem.ts");
      m.partySystem.addMember("tarosa"); m.partySystem.addMember("mirei");
      window.__game.scene.getScenes(true)[0].scene.restart();
    });
    await page.waitForTimeout(warm);
  }
  return { browser, page, errors };
}

export class Rec {
  constructor(page, dir) { this.page = page; this.dir = dir; this.n = 0; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); }
  async begin() { await this.page.evaluate(() => window.__vt.go()); }
  /** 記録せずに進める */
  async skip(sec) { await this.page.evaluate(([n, ms]) => { for (let i = 0; i < n; i++) { window.__applyHide(); window.__vt.step(ms); } }, [Math.round(sec * FPS), 1000 / FPS]); }
  async run(sec, onFrame) {
    for (let i = 0; i < Math.round(sec * FPS); i++) {
      if (onFrame) await onFrame(i);
      const u = await this.page.evaluate((ms) => { window.__applyHide(); return window.__vt.shot(ms); }, 1000 / FPS);
      fs.writeFileSync(path.join(this.dir, String(this.n++).padStart(4, "0") + ".jpg"), Buffer.from(u.slice(23), "base64"));
    }
  }
  down(k) { return this.page.keyboard.down(k); }
  up(k) { return this.page.keyboard.up(k); }
  async hold(k, sec) { const ks = [].concat(k); for (const x of ks) await this.down(x); await this.run(sec); for (const x of ks) await this.up(x); }
  async tap(k) { await this.down(k); await this.run(1 / FPS); await this.up(k); }
}
