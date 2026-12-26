// 使い方: node capture/record.mjs [clipId ...]   出力: $MQ0_CAP_DIR/<clipId>/0000.jpg (960x720, 60fps)
import fs from "node:fs";
import path from "node:path";
import { ensureServer, open, Rec, REPO } from "./lib.mjs";
const OUT = process.env.MQ0_CAP_DIR ?? path.join(REPO, "promo/trailer_60s_en/capture/frames");
const HELPERS = fs.readFileSync(path.join(REPO, "promo/trailer_30s_first_half/capture/lib/pageHelpers.js"), "utf8");
const ONLY_WORLD = `(s)=>{for(const c of s.children.list) if(c.depth>=0) c.setVisible(false)}`; // 3D: UIを全部隠す
/** 素材の読み込み（実時間）を待ちながら仮想時計を進める */
const settle = async (p, r, sec) => { for (let i = 0; i < sec / 0.05; i++) { await r.skip(0.05); await p.waitForTimeout(40); } };
/** 戦闘だけ内部解像度を2倍にする（敵の原画は高解像度なので、寄りでもぼけない） */
const HIRES = `(s)=>{ if(s.scene.key!=="BattleScene")return; const c=s.cameras.main; const g=window.__game; if(g.scale.width!==1920)g.scale.setGameSize(1920,1440);
  const e=s.effectManager; if(e) for(const v of Object.values(e)) if(v&&typeof v==="object"&&"baseZoom" in v) v.baseZoom=2;
  c.setSize(1920,1440); if(c.zoom<1.9) c.setZoom(2); c.setScroll(-480,-360);
  for(const o of s.children.list) if(o.depth>=10&&o.depth<=12&&(o.type==="Text"||o.type==="Rectangle")) o.setVisible(false); }`;
const setFn = (page, src) => page.evaluate((x) => { window.__hide.fn = (0, eval)(x); }, src);
const U = "ArrowUp", D = "ArrowDown", L = "ArrowLeft", R = "ArrowRight";

/** 2Dマップを歩く。steps: [キー(配列可), 秒][] */
const walk = (map, steps, { skip = 0.6, pre = [], party = true, extra = "" } = {}) => ({
  url: `/?mapTest=${map}${extra}`, opt: { party },
  async run(p, r) { await r.skip(skip); for (const [k, s] of pre) { const ks = [].concat(k); for (const x of ks) await r.down(x); await r.skip(s); for (const x of ks) await r.up(x); } for (const [k, s] of steps) k ? await r.hold(k, s) : await r.run(s); },
});
const placed = (map, key, w, pt, steps) => ({ url: `/?mapTest=${map}`, opt: { party: map !== "bie-village" }, async run(p, r) {
  await p.evaluate(HELPERS); await p.evaluate(([k, w, pt]) => window.__mq0cap.placePlayer(k, w, pt), [key, w, pt]); await r.skip(1.2); for (const [k, s] of steps) await r.hold(k, s); } });
const storm = () => ({ url: "/?mapTest=rainland-forest", opt: { party: true }, async run(p, r) {
  await p.evaluate(HELPERS); await p.evaluate(() => { const s = window.__game.scene.getScenes(true)[0]; window.__mq0cap.placePlayer(s.scene.key, 1448, { x: 760, y: 300 }); s.weatherController.advanceExploration = () => ({ phase: "thunderstorm", phaseDistance: 0 }); s.weatherLayer.setWeather({ phase: "thunderstorm", phaseDistance: 0 }); s.weatherController.toBattleWeather = () => undefined; });
  await r.skip(1.5); await r.hold(L, 2); await r.hold(R, 1); } });
/** 本編と同じBattleSceneを、天候・背景つきイベントとして開始する */
const battle = (ev, script, party = true) => ({
  url: "/?mapTest=rainland-forest", opt: { party },
  async run(p, r) {
    await p.evaluate((e) => { const s = window.__game.scene.getScenes(true)[0]; s.scene.start("BattleScene", { mode: "event", type: "battle", eventId: "promo", returnSceneKey: s.scene.key, returnSpawnId: "default", ...e }); }, ev);
    await settle(p, r, 2);
    await p.evaluate(() => { window.__hide.text = null; });
    await setFn(p, HIRES);
    await r.skip(0.6); await script(p, r);
  },
});
const attacks = (n, gap = 0.9) => async (p, r) => { await r.run(0.3); for (let i = 0; i < n; i++) { await r.tap("Enter"); await r.run(gap); } };

export const CLIPS = {
  glitch: { url: "/", opt: { warm: 3000 }, async run(p, r) { await p.evaluate(() => { window.__hide.text = null; const s = window.__game.scene.getScenes(true)[0]; s.scene.start("OpeningGlitchScene"); }); await r.run(5); } },
  opening: { url: "/", opt: { warm: 3000 }, async run(p, r) { await p.evaluate(() => { const s = window.__game.scene.getScenes(true)[0]; s.scene.start("StartingPlaceScene", { openingSequence: true }); }); await settle(p, r, 1.5); await setFn(p, `(s)=>{for(const c of s.children.list) if(c.type==="Rectangle"&&c.depth>1000&&c.width<900) c.setVisible(false)}`); await r.run(8.5); } },
  town: walk("no02", [[U, 3.2]], { pre: [[U, 1.2]] }),
  bie: placed("bie-village", "BieVillageTestScene", 1536, { x: 430, y: 385 }, [[L, 0.7], [D, 0.5], [R, 1.2]]),
  rtown: walk("rainland-castle-town", [[U, 3.2]], { pre: [[U, 0.6]] }),
  zabon: placed("zabon-village", "ZabonVillageScene", 1448, { x: 700, y: 640 }, [[U, 1.4], [L, 1.4]]),
  dakoha: walk("dakoha-port", [[D, 3]]),
  hidden: placed("hidden-village", "HiddenVillageScene", 1536, { x: 610, y: 400 }, [[R, 1.6], [D, 1]]),
  storm: storm(),
  kotan: walk("kotankaim-cave", [[U, 3]]),
  posaro: walk("posaro-castle", [[U, 3.4]]),
  shrine: walk("revival-shrine", [[U, 4]]),
  demas: walk("demas-tower", [[U, 3.4]]),
  battle1: battle({ monsterId: "003" }, attacks(5)),
  battle2: battle({ monsterId: "snow_bomb" }, attacks(5)),
  battle3: battle({ monsterId: "daija" }, attacks(5)),
  battle4: battle({ monsterId: "yaki_purin" }, attacks(4)),
  battle5: battle({ monsterId: "fancy_duck" }, attacks(4)),
  castle: { url: "/?mapTest=rainland-castle-3d", opt: { warm: 5000 }, async run(p, r) { await setFn(p, ONLY_WORLD); await r.down(U); await r.skip(0.5); await r.run(2.4); await r.up(U); } },
  lake: { url: "/?mapTest=lake-castle-3d&floor=1", opt: { warm: 5000 }, async run(p, r) { await setFn(p, ONLY_WORLD); await r.down(U); await r.skip(0.3); await r.run(2.4); await r.up(U); } },
  shoot: { url: "/?mapTest=iwayama-shooting&shootingSection=chain", opt: { warm: 1200 }, run: shooter(7, 8) },
  wall: { url: "/?mapTest=iwayama-shooting&shootingSection=wall", opt: { warm: 1200 }, run: shooter(7, 9) },
  majin: { url: "/?mapTest=majin-cave&seed=8008", opt: {}, async run(p, r) {
    await p.evaluate(HELPERS); const keys = await p.evaluate(() => window.__mq0cap.majinApproachStairs(40)); await r.skip(0.5);
    for (const k of keys.slice(0, 16)) { await r.tap(k); await r.run(0.16); } } },
  house: { url: "/?mapTest=majin-cave&seed=8008", opt: {}, async run(p, r) {
    await p.evaluate(HELPERS);
    const keys = await p.evaluate(() => { const c = window.__mq0cap; c.majinSkipTo(c.majinState().houseFloor - 1); return c.majinApproachStairs(3); });
    await r.skip(0.5); for (const k of keys) { await r.tap(k); for (let i = 0; i < 90 && (i < 12 || await p.evaluate(() => window.__mq0cap.majinBusy())); i++) await r.run(1 / 60); } await r.tap("Enter"); await r.run(5); } },
  boss: { url: "/?mapTest=majin-cave&seed=8008&majinCaveFloor=10", opt: {}, async run(p, r) {
    await p.evaluate(HELPERS); const keys = await p.evaluate(() => window.__mq0cap.majinPlaceNearBoss(4)); await r.skip(0.5);
    for (const k of keys) { await r.tap(k); await r.run(0.35); } await r.run(1.2);
    for (let i = 0; i < 8; i++) { await r.tap(await p.evaluate(() => { const s = window.__mq0cap.majinState(), x = s.boss.x - s.pos.x, y = s.boss.y - s.pos.y; return x > 0 ? "ArrowRight" : x < 0 ? "ArrowLeft" : y > 0 ? "ArrowDown" : "ArrowUp"; })); await r.run(0.45); } } },
};
function shooter(sec, lead) {
  return async (p, r) => { let held = null; const act = async (i) => {
    if (i % 3 === 0) {
      const aim = await p.evaluate(() => { const s = window.__game.scene.getScene("IwayamaShootingScene"); if (!s?.rocks) return null;
        const t = s.rocks.filter((k) => k.alive && k.y > 30 && k.y < s.playerY - 60 && k.kind !== "small"); t.sort((a, b) => (b.kind === "explosive") - (a.kind === "explosive") || b.y - a.y); return t.length ? t[0].x - s.playerX : null; });
      const want = aim === null || Math.abs(aim) < 12 ? null : aim > 0 ? R : L;
      if (want !== held) { if (held) await r.up(held); if (want) await r.down(want); held = want; }
    }
    if (i % 7 === 0) await r.down("KeyZ"); if (i % 7 === 3) await r.up("KeyZ");
  }; for (let i = 0; i < lead * 60; i++) { await act(i); await r.skip(1 / 60); } await r.run(sec, act); };
}

const stop = await ensureServer();
const q = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CLIPS);
await Promise.all(Array.from({ length: 4 }, async () => { while (q.length) { const id = q.shift(), c = CLIPS[id], t = Date.now();
  try { const { browser, page, errors } = await open(c.url, c.opt); const r = new Rec(page, path.join(OUT, id)); await r.begin(); await c.run(page, r);
    console.log(id, r.n, "frames", ((Date.now() - t) / 1000).toFixed(0) + "s", errors.slice(0, 2).join("|")); await browser.close(); } catch (e) { console.log(id, "ERR", e.message.slice(0, 300)); } } }));
stop(); process.exit();
