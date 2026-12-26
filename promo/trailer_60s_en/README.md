# MQ0 英語版 60秒予告（ネタバレなし）

完成品: `mq0_trailer_en_60s_1080p60.mp4`（1920×1080 / 60fps / 60.0秒 / -14 LUFS）

ゲーム本体（src/ assets/ docs/ package.json）は読み取り専用。このフォルダだけで完結する。

## 構成（BGM 006 = 156 BPM の小節に全カットを合わせている）
| 秒 | 内容 | 文字 |
|---|---|---|
| 0–12 | 起動ノイズ0.3秒 → No.01 焚き火 → 世界地図へ突入 | There was once a traveler, walking a land he did not know. / He was no hero. / But he kept walking. |
| 12–27.4 | 旅: 丘の主人公 → 町4つ → モンスター → 仲間2人 | One long road. / Quiet little towns. / Strange little monsters. / Tarosa / Mirei |
| 27.4–36.6 | 遊び: まじんのどうくつ → 崩落シューティング → 3D城 | Dungeons that never repeat. / Collapsing-cave shootouts. / First-person castles. |
| 36.6–42.8 | 静けさ: ほこら → 石の町 | The farther they went, / the quieter the world became. |
| 42.8–52 | 果て: 終盤寄りの城と塔（名前は出さない）→ 拍ごとの連打 → 主人公 | Not chosen. / Not destined. / Just someone who kept walking. |
| 52–60 | 無音の間 → ロゴ | Now in development |

## 出していないもの（ネタバレ）
主人公の出自、「もういちど」、わたべ、オロチ系、バトラス、デーマス・バクラーの姿と名前、ミレイの身分、ジャンカードの秘密、No.13以降の地名、No.17以降のゲーム画面（No.18は入場の一枚絵だけ・無記名）。

## 作り直す手順
1. リポジトリ直下で `npm ci`、BGMを取得: `git lfs pull --include="assets/audio/source/wav/mq0_bgm_wav_006*"`
2. 録画: `node capture/record.mjs [clipId…]`（仮想時計で1コマずつ撮るので、マシンの速さに関係なく60fps）
3. 深度マップ: `mkdir -p src/depth && python3 src/make_depth.py src/depth`
4. 映像: `node src/render.mjs video /tmp/v.mp4`（確認用の静止画は `node src/render.mjs still <dir> 12.8,30.5`）
5. 音: `python3 audio/mix.py <006.wav> /tmp/mix.wav`
6. 結合: `ffmpeg -i /tmp/v.mp4 -i /tmp/mix.wav -c:v libx264 -crf 22 -maxrate 8M -bufsize 14M -c:a aac -b:a 256k -movflags +faststart out.mp4`

カット割りと文字は `src/trailer.js` の `SCENES`、音は `audio/mix.py`。

## 出典
- BGM: 006（本編曲）と、003のMIDI旋律をオルゴール風に合成したもの。効果音: `promo/trailer_30s_first_half/audio/se/`（自作CC0）と `mix.py` 内の合成音
- フォント: Almendra / Jersey 15（いずれもOFL、`fonts/` にライセンス同梱）

## ゲーム画面の扱い
内部の描画をそのまま録画し、16:9に切り抜いている。開発用注記・操作ボタン・日本語のUI文字は録画時だけ非表示。戦闘だけ内部解像度を2倍で描画。まじんの大写しはゲーム内スプライトを拡大した演出。
