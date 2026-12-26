// 使い方: node src/render.mjs still <出力dir> <秒,秒,...>  /  node src/render.mjs video <無音mp4>
import { createRequire } from "node:module"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { spawn, execFileSync } from "node:child_process"; import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const PROMO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), REPO = path.resolve(PROMO, "../..");
const ROOT = { "/promo/": PROMO, "/repo/": REPO, "/cap/": process.env.MQ0_CAP_DIR ?? PROMO + "/capture/frames", "/art/": process.env.MQ0_ART_DIR ?? PROMO + "/src/depth" };
const TYPE = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".ttf": "font/ttf" };
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split("?")[0]); const k = Object.keys(ROOT).find((p) => u.startsWith(p)); const f = k && path.join(ROOT[k], u.slice(k.length)); if (!f || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": TYPE[path.extname(f)] ?? "application/octet-stream" }); fs.createReadStream(f).pipe(r); }).listen(0, "127.0.0.1");
await new Promise((r) => srv.once("listening", r)); const url = `http://127.0.0.1:${srv.address().port}/promo/src/index.html`;
async function worker() { const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }); const p = await b.newPage(); p.on("pageerror", (e) => { console.error(e.message); process.exit(1); }); await p.goto(url); await p.waitForFunction(() => window.ready); return { b, get: async (f) => Buffer.from(await p.evaluate((x) => window.renderFrame(x), f), "base64") }; }
const N = 4, [mode, out, list] = process.argv.slice(2);
if (mode === "still") { fs.mkdirSync(out, { recursive: true }); const q = list.split(",").map(Number); await Promise.all(Array.from({ length: N }, async () => { const w = await worker(); while (q.length) { const t = q.shift(); fs.writeFileSync(`${out}/${t.toFixed(2).padStart(5, "0")}.jpg`, await w.get(Math.round(t * 60))); } await w.b.close(); })); }
else { // 小分けにして並列に書き出し、最後に無劣化で連結する
  const TOTAL = 3600, SEG = 120, dir = out + ".parts"; fs.mkdirSync(dir, { recursive: true }); const q = Array.from({ length: TOTAL / SEG }, (_, i) => i).filter((i) => !fs.existsSync(`${dir}/${String(i).padStart(3, "0")}.mp4`));
  await Promise.all(Array.from({ length: N }, async () => { const w = await worker(); while (q.length) { const i = q.shift(), name = `${dir}/${String(i).padStart(3, "0")}`;
    const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-r", "60", "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-g", "60", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-threads", "2", name + ".tmp.mp4"], { stdio: ["pipe", "inherit", "inherit"] });
    for (let f = i * SEG; f < (i + 1) * SEG; f++) if (!ff.stdin.write(await w.get(f))) await new Promise((r) => ff.stdin.once("drain", r)); ff.stdin.end(); await new Promise((r) => ff.once("close", r)); fs.renameSync(name + ".tmp.mp4", name + ".mp4"); } await w.b.close(); }));
  fs.writeFileSync(dir + "/list.txt", Array.from({ length: TOTAL / SEG }, (_, i) => `file '${String(i).padStart(3, "0")}.mp4'`).join("\n")); execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-i", dir + "/list.txt", "-c", "copy", out]); }
srv.close(); process.exit();
