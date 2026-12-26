// 60秒英語版予告。すべて「時刻 t → 1枚の絵」の純関数で描くので、どのコマからでも並列に書き出せる。
const W = 1920, H = 1080, FPS = 60;
// ---- 音楽の時間（BGM 006 = 156.015 BPM）。フック12秒のあと、曲の頭で一気に開く ----
export const DROP = 12, BEAT = 60 / 156.015, BAR = BEAT * 4, END = DROP + BAR * 26;
const B = (bar, beat = 0) => DROP + bar * BAR + beat * BEAT;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const prog = (t, a, b) => clamp((t - a) / (b - a));
const mix = (a, b, k) => a + (b - a) * k;
const outExpo = (x) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x));
const outCubic = (x) => 1 - (1 - x) ** 3;
const inCubic = (x) => x ** 3;
const inOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

const out = document.getElementById("out");
const comp = new OffscreenCanvas(W, H), c = comp.getContext("2d");
const tmp = new OffscreenCanvas(W, H), tc = tmp.getContext("2d");

// ---- 素材 ----
const A = "/repo/assets/";
const IMG = {
  hero: A + "promo/reference/mq0_promo_006_01cc44bc77.jpeg", world: A + "maps/world_map/background.png",
  tarosa: A + "characters/portraits/tarosa_archery_report.png", mirei: A + "characters/reference/reference/ミレイ/霧深き山里の紫髪魔導士.png",
  posaro: A + "maps/posaro_castle/entry_splash.png", demas: A + "maps/demas_tower_1/entry_splash.png", stone: A + "maps/stone_town/entry_splash.png",
  bie: A + "maps/bie_village/entry_splash.png", dakoha: A + "maps/dakoha_port/entry_splash.png", majin: A + "monsters/majin_cave/monster_majin_dungeon.png",
  logo: "/repo/public/assets/ui/title/mq0_title_logo.png",
  d_hero: "/art/hero_depth.png", d_tarosa: "/art/tarosa_depth.png", d_mirei: "/art/mirei_depth.png", d_vista: "/art/vista_depth.png", d_flat: "/art/flat_depth.png",
};
const cache = new Map();
const load = (u) => { if (!cache.has(u)) { if (cache.size > 160) { for (const [k, p] of cache) if (k.startsWith("/cap/")) { p.then((b) => b.close?.()); cache.delete(k); if (cache.size < 80) break; } }
  cache.set(u, fetch(encodeURI(u)).then((r) => { if (!r.ok) throw new Error(u); return r.blob(); }).then(createImageBitmap)); } return cache.get(u); };
const img = (k) => load(IMG[k]);
const clip = (id, f) => load(`/cap/${id}/${String(Math.max(0, Math.round(f))).padStart(4, "0")}.jpg`);

// ---- WebGL: 2.5Dパララックスと最終グレード ----
function glsl(canvas, frag) {
  const g = canvas.getContext("webgl", { preserveDrawingBuffer: true, premultipliedAlpha: false });
  const sh = (ty, s) => { const o = g.createShader(ty); g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o)); return o; };
  const p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}")); g.attachShader(p, sh(g.FRAGMENT_SHADER, "precision highp float;varying vec2 v;" + frag)); g.linkProgram(p); g.useProgram(p);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.bindAttribLocation(p, 0, "p"); g.vertexAttribPointer(g.getAttribLocation(p, "p"), 2, g.FLOAT, false, 0, 0);
  const tex = (unit, src, old) => { const x = old ?? g.createTexture(); g.activeTexture(g.TEXTURE0 + unit); g.bindTexture(g.TEXTURE_2D, x); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src); for (const [a, b] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, a, b); return x; };
  const u = (n, ...v) => { const l = g.getUniformLocation(p, n); v.length === 1 ? g.uniform1f(l, v[0]) : g[`uniform${v.length}f`](l, ...v); };
  const samp = (n, i) => g.uniform1i(g.getUniformLocation(p, n), i);
  return { g, tex, u, samp, draw: () => g.drawArrays(g.TRIANGLES, 0, 3) };
}
const pcv = new OffscreenCanvas(W, H);
const P = glsl(pcv, `uniform sampler2D a,d;uniform vec2 ctr,ext,mv;uniform float dz,t,sway;
  void main(){vec2 q=ctr+(v-.5)*ext;vec2 o=q;
   for(int i=0;i<5;i++){float z=texture2D(d,o).r-.35;o=q+z*(mv-(v-.5)*ext*dz);}
   float s=sway*texture2D(d,o).r;o.x+=s*sin(t*2.1+o.y*9.);gl_FragColor=vec4(texture2D(a,o).rgb,1.);}`);
P.samp("a", 0); P.samp("d", 1);
const ptex = new Map();
/** 一枚絵を深度つきで描く。cx,cy=中心(0..1) w=切り取り幅(0..1) mv=視点移動 dz=手前ほど大きく */
async function art(name, { cx = 0.5, cy = 0.5, w = 1, mx = 0, my = 0, dz = 0, t = 0, sway = 0, depth = "d_" + name } = {}) {
  if (!ptex.has(name)) { const im = await img(name); ptex.set(name, { a: P.tex(0, im), ar: im.width / im.height }); }
  if (!ptex.has(depth)) ptex.set(depth, { a: P.tex(1, await img(depth)) });
  const n = ptex.get(name), g = P.g, h = w * n.ar * H / W;
  g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, n.a); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, ptex.get(depth).a);
  cx = clamp(cx, w / 2, 1 - w / 2); cy = clamp(cy, h / 2, 1 - h / 2);
  P.u("ctr", cx, cy); P.u("ext", w, h); P.u("mv", mx, my); P.u("dz", dz); P.u("t", t); P.u("sway", sway); P.draw();
  c.drawImage(pcv, 0, 0);
}
const F = glsl(out, `uniform sampler2D a,b;uniform float t,ca,flash,expo,sat,vig,roll;uniform vec3 tint;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+t*3.1)*43758.5453);}
  void main(){vec2 r=v-.5;vec2 q=v;float k=ca*dot(r,r)*4.;
   vec3 x=vec3(texture2D(a,q+r*k*.012).r,texture2D(a,q).g,texture2D(a,q-r*k*.012).b);
   vec3 bl=texture2D(b,q).rgb;x=1.-(1.-clamp(x,0.,1.))*(1.-bl*.26); float l=dot(x,vec3(.3,.59,.11));x=mix(vec3(l),x,sat)*tint*expo;
   x=mix(x,x*x*(3.-2.*x),.14);x*=1.-vig*smoothstep(.12,.62,dot(r*vec2(1.,.86),r*vec2(1.,.86))*1.5);
   x+=flash;x+=(h(floor(v*vec2(960.,540.)))-.5)*.028;gl_FragColor=vec4(x,1.);}`);
F.samp("a", 0); F.samp("b", 1);
const bl = new OffscreenCanvas(240, 135), bc = bl.getContext("2d");
let fa, fb;

// ---- 描画の道具 ----
/** ゲーム画面: 960x720の一部を拡大。cw=960空間での切り取り幅。960なら2倍ちょうどの整数拡大 */
function shot(im, { cx = 480, cy = 360, cw = 960, smooth = false, a = 1, dx = 0, dy = 0 } = {}) {
  const z = im.width / 960, ch = cw * 9 / 16; cx = clamp(cx, cw / 2, 960 - cw / 2); cy = clamp(cy, ch / 2, 720 - ch / 2);
  c.save(); c.globalAlpha = a; c.imageSmoothingEnabled = smooth || cw % 960 !== 0; c.imageSmoothingQuality = "high";
  c.drawImage(im, (cx - cw / 2) * z, (cy - ch / 2) * z, cw * z, ch * z, dx, dy, W, H); c.restore();
}
/** ドット絵を保ったまま寄る: まず整数倍で拡大し、その後だけ滑らかに縮小する */
const big = new OffscreenCanvas(2880, 1620), bgx = big.getContext("2d");
function pix(im, { cx = 480, cy = 360, cw = 960 } = {}) {
  const ch = cw * 9 / 16; cx = clamp(cx, cw / 2, 960 - cw / 2); cy = clamp(cy, ch / 2, 720 - ch / 2);
  bgx.imageSmoothingEnabled = false; bgx.drawImage(im, cx - cw / 2, cy - ch / 2, cw, ch, 0, 0, 2880, 1620);
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high"; c.drawImage(big, 0, 0, W, H);
}
const punch = (t, t0, amt = 0.06, d = 0.45) => 1 - amt * (1 - outExpo(prog(t, t0, t0 + d)));
const black = (a = 1) => { c.fillStyle = `rgba(0,0,0,${a})`; c.fillRect(0, 0, W, H); };
function shade(side = "bottom", a = 0.72) {
  const g = side === "bottom" ? c.createLinearGradient(0, H * 0.52, 0, H) : side === "top" ? c.createLinearGradient(0, H * 0.42, 0, 0) : side === "left" ? c.createLinearGradient(W * 0.62, 0, 0, 0) : c.createLinearGradient(W * 0.38, 0, W, 0);
  g.addColorStop(0, "rgba(6,8,20,0)"); g.addColorStop(1, `rgba(6,8,20,${a})`); c.fillStyle = g; c.fillRect(0, 0, W, H);
}
/** 大見出し: 語ごとにせり上がる */
function title(t, t0, t1, text, { x = 120, y = 940, size = 118, align = "left", step = 0.09, color = "#fff3d6" } = {}) {
  if (t < t0 || t > t1) return;
  c.save(); c.font = `700 ${size}px Almendra`; c.textBaseline = "alphabetic";
  text.split("\n").forEach((line, li) => {
    const words = line.split(" "), sp = c.measureText(" ").width, tw = c.measureText(line).width;
    let px = align === "left" ? x : align === "center" ? x - tw / 2 : x - tw; const py = y + li * size * 1.08;
    words.forEach((w, i) => {
      const k = outExpo(prog(t, t0 + (i + li * 2) * step, t0 + (i + li * 2) * step + 0.55)), e = inCubic(prog(t, t1 - 0.22, t1));
      const ww = c.measureText(w).width; c.save(); c.beginPath(); c.rect(px - 60, py - size * 1.05, ww + 120, size * 1.42); c.clip();
      c.globalAlpha = clamp(k * 1.6) * (1 - e); c.translate(px, py + (1 - k) * size * 0.95);
      c.shadowColor = "rgba(4,6,18,.85)"; c.shadowBlur = size * 0.2; c.shadowOffsetY = size * 0.04;
      c.fillStyle = color; c.fillText(w, 0, 0); c.restore(); px += ww + sp;
    });
  }); c.restore();
}
/** 小さなドット文字 */
function pixelText(t, t0, t1, text, { x = W / 2, y = 900, size = 60, align = "center", cps = 26, color = "#f4ecd8" } = {}) {
  if (t < t0 || t > t1) return; c.save(); c.font = `${size}px Jersey`; c.globalAlpha = 1 - prog(t, t1 - 0.4, t1); c.shadowColor = "rgba(0,0,0,.95)"; c.shadowBlur = 14; c.fillStyle = color;
  let n = Math.floor((t - t0) * cps); text.split("\n").forEach((l, i) => { const w = c.measureText(l).width; c.fillText(l.slice(0, clamp(n, 0, l.length)), align === "center" ? x - w / 2 : align === "right" ? x - w : x, y + i * size * 1.1); n -= l.length; }); c.restore();
}
function motes(t, n, { color = "255,214,150", up = 40, a = 0.7, size = 3.4, seed = 0 } = {}) {
  c.save(); c.globalCompositeOperation = "lighter"; for (let i = 0; i < n; i++) { const s = i + seed * 97, sp = 0.4 + hash(s) * 1.1, x = (hash(s + 3) * W + Math.sin(t * sp + i) * 40 + t * 18 * sp) % W, y = ((hash(s + 7) * H - t * up * sp) % H + H) % H, r = size * (0.4 + hash(s + 9));
    c.fillStyle = `rgba(${color},${a * (0.35 + 0.65 * Math.abs(Math.sin(t * 1.7 * sp + i)))})`; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } c.restore();
}
/** 今の絵を放射/水平方向に引き伸ばしてぶれさせる */
function smear(kind, amt, cx = W / 2, cy = H / 2) {
  if (amt < 0.002) return; tc.globalAlpha = 1; tc.drawImage(comp, 0, 0); const N = 12;
  for (let i = 1; i <= N; i++) { c.globalAlpha = 1 / (i + 1); if (kind === "zoom") { const s = 1 + amt * i / N; c.drawImage(tmp, cx - cx * s, cy - cy * s, W * s, H * s); } else { const o = amt * W * (i / N - 0.5); c.drawImage(tmp, o, 0); } } c.globalAlpha = 1;
}
const shake = (t, t0, amp = 16, d = 0.4) => { const k = t < t0 ? 0 : (1 - prog(t, t0, t0 + d)) ** 2 * amp; return [k * Math.sin(t * 97), k * Math.cos(t * 83)]; };
function shaken(t, t0, amp, d) { const [x, y] = shake(t, t0, amp, d); if (Math.abs(x) + Math.abs(y) < 0.3) return; tc.drawImage(comp, 0, 0); const m = 1.03; c.drawImage(tmp, x - W * (m - 1) / 2, y - H * (m - 1) / 2, W * m, H * m); }

// ---- カット ----
let fx; // 最終グレードへの指示
const SCENES = [
  // 起動ノイズ（0.3秒だけ）
  [0, 1, async (t) => { black(); if (t > 0.3 && t < 0.62) { shot(await clip("glitch", 172 + Math.floor((t - 0.3) * 30) * 7), { cw: 960, cy: 330 }); fx.ca = 4; fx.expo = 1.5; } }],
  [1, 6.1, async (t) => { // 焚き火
    const k = inOut(prog(t, 1, 6.6)); pix(await clip("opening", 40 + (t - 1) * 62), { cx: mix(480, 462, k), cy: mix(420, 492, k), cw: mix(900, 560, k) });
    motes(t, 26, { color: "255,150,60", up: 70, a: 0.5 * prog(t, 2, 4), size: 2.6 }); shade("bottom", 0.8); fx.vig = 0.95;
    pixelText(t, 2.0, 6.0, "There was once a traveler,\nwalking a land he did not know.", { y: 880, size: 66 }); black(prog(t, 5.8, 6.1)); }],
  [6.1, 9.1, async (t) => { // 寄り
    const k = outCubic(prog(t, 6.1, 9.4)); pix(await clip("opening", 330 + (t - 6.1) * 40), { cx: mix(438, 446, k), cy: 489, cw: mix(300, 240, k) }); shade("left", 0.92); black(1 - prog(t, 6.1, 6.5));
    motes(t, 30, { color: "255,150,60", up: 90, a: 0.55 }); fx.vig = 0.9; title(t, 6.7, 9.05, "He was\nno hero.", { x: 150, y: 520, size: 176, step: 0.16 }); black(prog(t, 8.9, 9.1)); }],
  [9.1, DROP, async (t) => { // 世界地図へ
    const d = inCubic(prog(t, 10.9, DROP)), w = mix(mix(1, 0.86, outCubic(prog(t, 9.1, 11.2))), 0.1, d); await art("world", { cx: mix(0.5, 0.44, d), cy: mix(0.5, 0.36, d), w, depth: "d_flat" });
    c.fillStyle = `rgba(8,12,34,${0.42 * (1 - d)})`; c.fillRect(0, 0, W, H); smear("zoom", d * 0.5); black(1 - prog(t, 9.1, 9.5));
    title(t, 9.45, 11.55, "But he kept walking.", { x: W / 2, y: 590, size: 150, align: "center", step: 0.13 }); fx.flash = inCubic(prog(t, 11.8, DROP)) * 0.9; }],
  // ---- 幕1: 旅 ----
  [B(0), B(2), async (t) => { const k = prog(t, B(0), B(2)), e = outExpo(prog(t, B(0), B(0) + 1.3));
    await art("hero", { cx: mix(0.44, 0.52, k), cy: mix(0.3, 0.42, e), w: mix(0.66, 0.97, e) - k * 0.02, mx: mix(0.035, -0.035, k), my: 0.01, dz: 0.05, t, sway: 0.0012 });
    motes(t, 36, { color: "255,255,240", up: -14, a: 0.55, size: 3 }); fx.flash = 0.9 * (1 - outExpo(prog(t, B(0), B(0) + 0.6))); fx.sat = 1.08; shade("bottom", 0.55);
    title(t, B(0, 3), B(2), "One long road.", { x: W - 120, y: 965, size: 150, align: "right" }); }],
  ...[["bie", 20, 520, 330], ["town", 110, 480, 330], ["rtown", 60, 480, 330], ["dakoha", 70, 480, 400]].map(([id, f0, cx, cy], i) => [B(2, i * 2), B(2, i * 2 + 2), async (t) => {
    const t0 = B(2, i * 2); pix(await clip(id, f0 + (t - t0) * 60), { cx, cy, cw: 960 * punch(t, t0, 0.14) }); if (i) smear("pan", 0.12 * (1 - outExpo(prog(t, t0, t0 + 0.28)))); shade("bottom", 0.62);
    title(t, B(2, 0.5), B(4), "Quiet little towns.", { y: 965, size: 140 }); }]),
  ...[["battle1", 80, 0], ["battle5", 80, 0], ["battle2", 25, 1], ["battle3", 80, 1]].map(([id, hit]) => id).map((id, i) => [B(4, i * 2), B(4, i * 2 + 2), async (t) => {
    const t0 = B(4, i * 2), hitF = [30, 30, 30, 250][i], k = prog(t, t0, B(4, i * 2 + 2)); // 1拍目に登場、2拍目で斬撃が当たる
    shot(await clip(id, hitF - BEAT * 60 + (t - t0) * 60), { cx: 480, cy: 335 - 8 * k, cw: mix(500, 440, k) * punch(t, t0, 0.2), smooth: true }); shaken(t, t0 + BEAT, 26, 0.3); shade("bottom", 0.6);
    fx.flash = 0.22 * (1 - prog(t, t0, t0 + 0.12)); title(t, B(4, 0.5), B(6), "Strange little monsters.", { y: 965, size: 140 }); }]),
  ...[["tarosa", "Tarosa", "The archer of Zabon", 6, "right"], ["mirei", "Mirei", "The mage of the hidden village", 8, "right"]].map(([a, name, sub, b], i) => [B(b), B(b + 2), async (t) => {
    const k = prog(t, B(b), B(b + 2)), e = outExpo(prog(t, B(b), B(b) + 0.9));
    if (!i) await art(a, { cx: mix(0.36, 0.52, e), cy: mix(0.26, 0.36, e), w: mix(0.5, 0.94, e) - k * 0.05, mx: mix(-0.03, 0.03, k), dz: 0.06 }); else await art(a, { cx: mix(0.4, 0.53, e), cy: mix(0.2, 0.36, e), w: mix(0.55, 0.92, e) - k * 0.05, mx: mix(0.03, -0.03, k), dz: 0.06, t, sway: 0.0008 });
    motes(t, 30, { color: i ? "190,170,255" : "230,255,210", up: i ? 30 : -10, a: 0.6, seed: i + 1 }); if (i) fx.expo = 1.12; fx.flash = 0.6 * (1 - outExpo(prog(t, B(b), B(b) + 0.4))); shade("right", 0.75);
    title(t, B(b, 1), B(b + 2), name, { x: W - 130, y: 830, size: 230, align: "right" }); pixelText(t, B(b, 2), B(b + 2), sub, { x: W - 136, y: 920, size: 62, align: "right", cps: 60 }); }]),
  // ---- 幕2: 遊び ----
  [B(10), B(11), async (t) => { pix(await clip("majin", (t - B(10)) * 90), { cx: 480, cy: 330, cw: mix(620, 560, prog(t, B(10), B(11))) * punch(t, B(10), 0.2) }); shade("bottom", 0.6); fx.expo = 1.35; title(t, B(10, 0.5), B(12), "Dungeons that never repeat.", { y: 965, size: 132 }); }],
  [B(11), B(12), async (t) => { const m = B(11, 2);
    if (t < m) pix(await clip("boss", 24 + (t - B(11)) * 70), { cx: 520, cy: 320, cw: 520 }); else { // まじんの原寸ドットを大きく
      black(); const g = c.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, 1000); g.addColorStop(0, "#8c1230"); g.addColorStop(1, "#0a0210"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      const im = await img("majin"), q = im.width / 4, fr = [4, 5, 6, 6][Math.min(3, Math.floor((t - m) * 9))], s = mix(1500, 1180, outExpo(prog(t, m, m + 0.4))); c.imageSmoothingEnabled = false; c.drawImage(im, (fr % 4) * q, Math.floor(fr / 4) * q, q, q, W / 2 - s / 2, H / 2 - s / 2 + 40, s, s); shaken(t, m, 34, 0.5); fx.flash = 0.5 * (1 - prog(t, m, m + 0.12)); }
    shade("bottom", 0.6); fx.expo = 1.25; title(t, B(10, 0.5), B(12), "Dungeons that never repeat.", { y: 965, size: 132 }); }],
  [B(12), B(13), async (t) => { pix(await clip("shoot", 238 + (t - B(12)) * 62), { cy: 405, cw: mix(960, 900, prog(t, B(12), B(13))) * punch(t, B(12), 0.15) }); shade("top", 0.7); fx.expo = 1.15; title(t, B(12, 0.5), B(13), "Collapsing-cave shootouts.", { y: 190, size: 132 }); }],
  [B(13), B(14), async (t) => { pix(await clip("wall", 158 + (t - B(13)) * 58), { cy: 285, cw: 940 * punch(t, B(13), 0.12) }); shaken(t, B(13), 30, 0.8); fx.expo = 1.15; }],
  ...["castle", "lake"].map((id, i) => [B(14 + i), B(15 + i), async (t) => { const t0 = B(14 + i); shot(await clip(id, (t - t0) * 85), { cy: 360, cw: 900 * punch(t, t0, 0.25), smooth: true }); smear("zoom", 0.1 * (1 - outExpo(prog(t, t0, t0 + 0.4)))); shade("bottom", 0.6); fx.expo = i ? 1.3 : 1.05; title(t, B(14, 0.5), B(16), "First-person castles.", { y: 965, size: 132 }); }]),
  // ---- 幕3: 静けさ ----
  [B(16), B(18), async (t) => { const k = prog(t, B(16), B(18)); pix(await clip("shrine", 40 + (t - B(16)) * 50), { cy: 380, cw: mix(960, 820, k) }); fx.sat = 0.85; shade("bottom", 0.6); black(0.7 * (1 - prog(t, B(16), B(16) + 0.4))); motes(t, 40, { color: "220,240,255", up: 24, a: 0.6 });
    title(t, B(16, 1), B(18), "The farther they went,", { x: W / 2, y: 950, size: 120, align: "center", step: 0.12 }); }],
  [B(18), B(20), async (t) => { const k = prog(t, B(18), B(20)); await art("stone", { cx: mix(0.47, 0.54, k), cy: 0.42, w: mix(0.95, 0.8, inOut(k)), mx: mix(-0.03, 0.03, k), dz: 0.12, depth: "d_vista" }); fx.sat = 0.55; fx.tint = [0.92, 0.97, 1.08]; motes(t, 50, { color: "230,235,245", up: -26, a: 0.5 }); shade("bottom", 0.75); black(1 - prog(t, B(18), B(18) + 0.35));
    title(t, B(18, 1), B(20) - 0.05, "the quieter the world became.", { x: W / 2, y: 950, size: 120, align: "center", step: 0.1 }); smear("zoom", 0.35 * inCubic(prog(t, B(19, 2), B(20))), W * 0.55, H * 0.4); }],
  // ---- 幕4: 果て ----
  ...[["posaro", 20, 0.55, 0.42, 30], ["demas", 21, 0.66, 0.3, 40]].flatMap(([id, b, cx, cy, f0], i) => [
    [B(b), B(b, 2), async (t) => { const k = prog(t, B(b), B(b, 2)); await art(id, { cx: mix(0.5, cx, k), cy: mix(0.45, cy, k), w: mix(0.98, 0.72, outCubic(k)), dz: 0.2, depth: "d_vista" }); smear("zoom", 0.4 * inCubic(prog(t, B(b, 1.3), B(b, 2)))); fx.flash = 0.8 * (1 - outExpo(prog(t, B(b), B(b) + 0.3))); fx.expo = 1.15; motes(t, 44, { color: "255,90,60", up: 120, a: 0.8, seed: i }); }],
    [B(b, 2), B(b + 1), async (t) => { pix(await clip(id, f0 + (t - B(b, 2)) * 62), { cy: i ? 380 : 420, cw: 900 * punch(t, B(b, 2), 0.2) }); fx.expo = 1.25; motes(t, 24, { color: "255,90,60", up: 120, a: 0.6 }); }]]),
  // 拍ごとの連打
  ...[
    (t, t0) => art("tarosa", { cx: 0.5, cy: 0.22, w: 0.42 - (t - t0) * 0.08, mx: (t - t0) * 0.06 }),
    async (t, t0) => { shot(await clip("battle3", 244 + (t - t0) * 60), { cy: 335, cw: 380, smooth: true }); shaken(t, t0 + 0.08, 30, 0.3); },
    async (t, t0) => pix(await clip("wall", 148 + (t - t0) * 60), { cy: 230, cw: 640 }),
    (t, t0) => art("mirei", { cx: 0.45, cy: 0.33, w: 0.44 - (t - t0) * 0.08, mx: -(t - t0) * 0.06 }),
    async (t, t0) => { pix(await clip("boss", 210 + (t - t0) * 60), { cx: 560, cy: 300, cw: 420 }); fx.expo = 1.4; },
    async (t, t0) => { shot(await clip("lake", 60 + (t - t0) * 110), { cw: 860, smooth: true }); fx.expo = 1.35; },
    async (t, t0) => { shot(await clip("battle2", 25 + (t - t0) * 60), { cy: 335, cw: 380, smooth: true }); shaken(t, t0 + 0.08, 30, 0.3); },
    async (t, t0) => pix(await clip("kotan", 100 + (t - t0) * 60), { cy: 420, cw: 760 }),
  ].map((fn, i) => [B(22, i), B(22, i + 1), async (t) => { const t0 = B(22, i); await fn(t, t0); smear("zoom", 0.16 * (1 - outExpo(prog(t, t0, t0 + 0.22)))); fx.flash = Math.max(fx.flash, 0.3 * (1 - prog(t, t0, t0 + 0.1))); shade("bottom", 0.85);
    title(t, B(22, 0), B(23), "Not chosen.", { x: W / 2, y: 950, size: 200, align: "center", step: 0.05 }); title(t, B(23, 0), B(24), "Not destined.", { x: W / 2, y: 950, size: 200, align: "center", step: 0.05 }); }]),
  [B(24), END, async (t) => { const k = prog(t, B(24), END); await art("hero", { cx: mix(0.44, 0.5, k), cy: mix(0.2, 0.24, k), w: mix(0.5, 0.62, outCubic(k)), mx: mix(0.03, -0.03, k), dz: 0.05, t, sway: 0.0014 }); motes(t, 50, { color: "255,240,200", up: 30, a: 0.7 }); fx.flash = 0.9 * (1 - outExpo(prog(t, B(24), B(24) + 0.5))); shade("right", 0.55); shade("bottom", 0.5);
    title(t, B(24, 1), END + 1, "Just someone\nwho kept walking.", { x: W - 120, y: 800, size: 150, align: "right", step: 0.1 }); }],
  // ---- 間とロゴ ----
  [END, 53.4, async (t) => { black(); motes(t, 9, { color: "255,140,60", up: 60, a: 0.8 * (1 - prog(t, 52.9, 53.4)), size: 2.4, seed: 5 }); fx.vig = 0; }],
  [53.4, 60.01, async (t) => { black(); const t0 = 53.4, k = outExpo(prog(t, t0, t0 + 0.7)), im = await img("logo");
    const g = c.createRadialGradient(W / 2, 480, 40, W / 2, 480, 1050); g.addColorStop(0, `rgba(44,74,150,${0.6 * k})`); g.addColorStop(1, "rgba(4,6,18,0)"); c.fillStyle = g; c.fillRect(0, 0, W, H);
    const r = prog(t, t0, t0 + 0.8); if (r < 1) { c.strokeStyle = `rgba(255,220,150,${0.7 * (1 - r)})`; c.lineWidth = 14 * (1 - r) + 1; c.beginPath(); c.ellipse(W / 2, 480, 1300 * outCubic(r), 620 * outCubic(r), 0, 0, 7); c.stroke(); }
    c.save(); c.globalCompositeOperation = "lighter"; for (let i = 0; i < 90; i++) { const a = hash(i) * 6.283, sp = 300 + hash(i + 50) * 1100, l = 0.8 + hash(i + 9) * 1.6, p = prog(t, t0, t0 + l); if (p <= 0 || p >= 1) continue; const d = sp * outCubic(p); c.fillStyle = `rgba(255,${180 + 60 * hash(i + 2)},110,${1 - p})`; c.beginPath(); c.arc(W / 2 + Math.cos(a) * d, 480 + Math.sin(a) * d * 0.55 + 160 * p * p, 1.5 + 3.5 * hash(i + 4), 0, 7); c.fill(); } c.restore();
    const lw = 1420 * (mix(1.5, 1, k) + 0.018 * prog(t, t0, 60)), lh = lw * im.height / im.width; c.globalAlpha = clamp((t - t0) * 12); c.imageSmoothingQuality = "high"; c.drawImage(im, W / 2 - lw / 2, 470 - lh / 2, lw, lh);
    const s = prog(t, t0 + 1.1, t0 + 1.9); if (s > 0 && s < 1) { // ロゴ形の光沢
      tc.save(); tc.clearRect(0, 0, W, H); tc.drawImage(im, W / 2 - lw / 2, 470 - lh / 2, lw, lh); tc.globalCompositeOperation = "source-in"; const x = mix(100, 1900, s), q = tc.createLinearGradient(x - 160, 0, x + 160, 120); q.addColorStop(0, "rgba(255,250,220,0)"); q.addColorStop(0.5, "rgba(255,250,220,.75)"); q.addColorStop(1, "rgba(255,250,220,0)"); tc.fillStyle = q; tc.fillRect(0, 0, W, H); tc.restore(); c.globalCompositeOperation = "lighter"; c.drawImage(tmp, 0, 0); c.globalCompositeOperation = "source-over"; tc.clearRect(0, 0, W, H); }
    c.globalAlpha = 1; motes(t, 30, { color: "255,200,120", up: 40, a: 0.6 * k }); pixelText(t, 55.2, 70, "Now in development", { y: 960, size: 68, cps: 24 });
    fx.flash = 0.8 * (1 - outExpo(prog(t, t0, t0 + 0.45))); fx.vig = 0.4; shaken(t, t0, 20, 0.5); const e = prog(t, 59, 59.9); if (e) black(e); }],
];

export const cutTimes = SCENES.map((s) => s[0]);
window.renderFrame = async (f) => {
  const t = f / FPS + 1e-6; fx = { ca: 0.06, flash: 0, expo: 1, sat: 1, vig: 0.55, tint: [1, 1, 1] };
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
  const s = SCENES.find(([a, b]) => t >= a && t < b); if (!s) black(); else await s[2](t);
  bc.filter = "blur(5px) brightness(.8) contrast(1.9)"; bc.drawImage(comp, 0, 0, 240, 135);
  const g = F.g; fa = F.tex(0, comp, fa); fb = F.tex(1, bl, fb);
  F.u("t", t % 7); F.u("ca", fx.ca); F.u("flash", fx.flash); F.u("expo", fx.expo); F.u("sat", fx.sat); F.u("vig", fx.vig); F.u("tint", ...fx.tint); g.viewport(0, 0, W, H); F.draw();
  const blob = await new Promise((r) => out.toBlob(r, "image/jpeg", 0.95)); const u8 = new Uint8Array(await blob.arrayBuffer()); let x = ""; for (let i = 0; i < u8.length; i += 32768) x += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(x);
};
await Promise.all([document.fonts.load("700 50px Almendra"), document.fonts.load("50px Jersey")]);
window.ready = true;
