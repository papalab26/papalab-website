# 鬥塔大戰 V3（2.TowerBattleV3）

鬥塔大戰的新美術版本。玩法和 `../2.TowerBattle/`（V2，線上版）完全一樣，只換畫面。V2 一個檔案都沒改。

## 玩法（與 V2 相同，有測試把關）
| 項目 | 數值 |
|---|---|
| 答對一題 | +1 點（四關都一樣） |
| 士兵／坦克／飛機／機器人 | 1／3／5／10 點 |
| 第 1–4 關起始點數 | 3／6／9／12 |
| 城堡血量、解鎖順序、電腦 AI、備戰時間、射程、傷害、速度 | 與 V2 相同 |

戰鬥模擬照舊在 V2 的 980×310 座標裡跑，碰撞和射程數字一個都沒動。V3 只在畫圖時把模擬座標換算成新的 1920×1080 場景（`render_v3.js` 那一段裡的 `wx()` / `wy()`）。

## 檔案
- `index.html`：整個遊戲，含 V2 的遊戲邏輯，加上 V3 的介面和繪圖程式
- `assets/`：WebP 圖檔（單位、城堡四種損壞狀態、特效、介面九宮格、圖示、背景）
  - `assets/manifest.js` 是美術小霸 `manifest_b4_v3.json` 的精簡版（`window.TB_MANIFEST`），直接用 file:// 開也能跑
- `tools/build_assets.py`：用美術原檔（PNG，約 35.6 MB）重新產生 `assets/`（約 2.7 MB）
  - 單位縮成 0.5 倍，城堡 2/3 倍，特效 0.5 倍，WebP 壓縮
  - 需要原始美術資料夾，用環境變數 `TB_ART_SRC` 指定（預設 `/workspace/tower_war_v3/p1/`）
- `tests/`：Playwright 測試

## 載入
一開始會出現讀取畫面，等全部圖片下載並解碼完才進選單。
- 讀完後 `window.TB_READY = true`
- 讀不到的檔案會記在 `window.TB_ASSET_ERRORS`
- 30 秒後不管讀完沒有都會進遊戲

## 版面
- 電腦與一般橫向（不比 16:9 更寬）：1920×1080 舞台等比例縮放
- 比 16:9 更寬的手機橫向（含全螢幕）：戰場與背景拉滿寬度，城堡留在左右邊緣；題目在左、出兵卡在右；血條左右釘邊。瀏海只把 HUD 往內推，背景仍滿版
- 手機直向（寬度 ≤ 980 且是直的）：最上面是血條和點數，中間是戰場，下面是題目和出兵卡

## 測試
需要 Python 3、`pip install playwright`，以及 Chrome（預設 `/usr/bin/google-chrome`，也會找 chromium；可用環境變數 `CHROME_PATH` 指定路徑）。在本資料夾執行：

```
python3 tests/assets_load.py       # 每張圖都要 HTTP 200、能解碼、尺寸和 manifest 一致
python3 tests/gameplay_parity.py   # 和 ../2.TowerBattle/index.html 比對數值和遊戲函式
python3 tests/points_options.py    # 以下五個是從 V2 移植過來的測試
python3 tests/cpu_strategy.py
python3 tests/levels.py
python3 tests/improvements.py
python3 tests/music_overlap.py
python3 tests/play_through.py      # 四關都測：輸 → 重新挑戰 → 贏 → 下一關／再玩
python3 tests/screenshots.py       # 桌面／寬螢幕橫向／直向截圖，並比對版面座標是否符合 layout_v3
python3 tests/muzzle.py            # 子彈、砲彈、飛彈、炸彈、雷射出點對齊槍口
```
