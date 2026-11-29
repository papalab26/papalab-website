# 鬥塔大戰 V2：低面數 3D 畫面

玩法與 `games/math/2.TowerBattle` 相同：四關、城堡生命、起始點數、答題獎勵、出題與選項、答對／答錯、兵種數值與解鎖、購買限制、30 秒備戰不能出兵、電腦答題與購買、投射物與傷害、暫停／靜音／全螢幕／回主選單、音訊排程，都沿用同一套規則。這一版只換戰場的畫法。

戰場是明亮的低面數卡通 3D，側視再稍微俯看，色調走陽光繪本。數學題、出兵按鈕、主選單、暫停與結算仍是原來的 DOM，按鈕文案與 id 沒有改。

瀏覽器沒有 WebGL 時，會自動改回原本的 Canvas 2D，遊戲還是可以玩。

## 本機開啟

用瀏覽器直接打開 `index.html` 即可，包含 `file://`。Three.js **r160.1**（MIT）放在 `vendor/three-0.160.1.min.js`，用一般 `<script src>` 載入。沒有執行期 CDN、帳號或追蹤。

線上路徑：`/games/math/2.TowerBattleV2/`

網站首頁的連結仍指向原版，這一版不會改首頁。

## 和原版差在哪

只差畫面。

- 低面數城堡、草地、天空，以及士兵、坦克、飛機、機器人。
- 子彈、砲彈、炸彈、飛彈、雷射、爆炸、煙霧與勝利煙火。
- 履帶、車輪、螺旋槳、步伐、砲管後座仍看 `artTick` 與 `fireAnim`。這兩個值只影響畫面。暫停時遊戲迴圈不再推進它們，3D 動畫會停住。
- 畫布大約 980×420，多一點高度來看景深。模擬座標仍是 `W=980`、`GY=260`，城堡位置、速度與射程沒有改。
- 像素比上限約為手機 1.5、桌面 1.75。手機寬度，以及軟體繪圖（例如 SwiftShader），預設關閉即時陰影，避免畫面更新把主執行緒卡住。

## 測試

需要 Python Playwright，以及 `/usr/bin/chromium`。測試改開本機檔案網址，同資料夾的 Three.js 才載入得了。

```sh
python3 games/math/2.TowerBattleV2/tests/levels.py
python3 games/math/2.TowerBattleV2/tests/improvements.py
python3 games/math/2.TowerBattleV2/tests/points_options.py
python3 games/math/2.TowerBattleV2/tests/music_overlap.py
python3 games/math/2.TowerBattleV2/tests/cpu_strategy.py
```

`improvements.py` 會對實際畫出來的 `#cv` 做像素比較（WebGL 開啟 `preserveDrawingBuffer`，並在擷取前呼叫 `render`）。坦克、飛機、機器人在 `artTick` 或 `fireAnim` 改變後畫面必須不同；暫停後再畫，像素不得再變。
