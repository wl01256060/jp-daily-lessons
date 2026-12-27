# 每日日文・東京河口湖

為 2027 年 11 月的東京、河口湖旅行準備的每日日文課。程度 N3～N2，每天一個主題，用真實的店家、飯店、車站和景點當例子。

- **今日**：最新一課，分成「介紹」（店家、實用資訊、菜單、地名）、「對話」（模擬對話、常用說法）、「單字」（分組）、「測驗」四個分頁
- **回顧**：以前的每一課，可以依主題篩選
- **單字表**：所有課的單字、菜單、句子和地名合在一起，可搜尋、篩選、遮中文，匯出 CSV 或複製給 Quizlet
- **練習**：翻卡、選中文、選日文、聽音選字；答錯的字之後會比較常出現

點任何日文句子或單字就會念出來，沒有另外的播放鍵。振假名、慢速語音、遮中文在右上角的設定按鈕裡。圖示用 Google 的 Material Symbols Rounded。吉祥物圖檔在 `img/mascots/`（蛋蛋＝問候和空白頁、花生＝練習、愛心＝答對、雲朵＝回顧、設定、載入中和「明天見」），只在有情緒的時刻出現；動畫會跟著手機的「減少動態效果」設定關掉。語音用瀏覽器內建的 Web Speech API（日文合成語音，不是真人錄音），一律念假名讀音，地名才不會被念錯。單字（單字表、菜單、地名）日文在左、中文在右並排，句子和對話是日文在上、中文在下；店家和每個地名旁邊有「📍 Google 地圖」連結。練習記錄存在瀏覽器的 localStorage，不會上傳。

純靜態網站，不需要建置。本機測試：

```
python3 -m http.server
```

## 新增一課（每天的自動任務照這個做）

一次 commit 改兩個地方：

1. 新增 `data/lessons/YYYY-MM-DD.json`（格式見下面）
2. 在 `data/lessons/index.json` 的 `lessons` 陣列加一筆：

```json
{ "id": "2026-12-28", "date": "2026-12-28", "topic": "hotel", "title": "…", "place": "店名或地點（純文字）", "file": "data/lessons/2026-12-28.json" }
```

單字表會自動從所有課組出來，不用另外改。改了 `css/style.css` 或 `js/app.js` 的話，要把 `index.html` 裡的 `?v=` 版本號改掉，不然瀏覽器可能還在用舊檔（只新增課程不用改）。commit 前跑 `python3 tools/validate.py` 檢查格式。

主題（`topic`）輪流排：`restaurant` 餐廳、`hotel` 飯店、`transit` 交通、`konbini` 便利商店、`sight` 景點、`shopping` 購物、`onsen` 溫泉、`other` 其他。

## 一課的格式

`{漢字|かな}` 會顯示成振假名，語音也會照假名念。

```jsonc
{
  "id": "2026-12-27",            // 跟檔名、index.json 一樣
  "date": "2026-12-27",
  "topic": "restaurant",
  "title": "中文標題",
  "subtitle": "一句話說這課練什麼（可省略）",
  "place": {                      // 這課的真實店家／飯店／景點（可省略）
    "name": "{名物|めいぶつ}ほうとう{不動|ふどう}",
    "zh": "中文名",
    "area": "河口湖",
    "map": "https://www.google.com/maps/search/?api=1&query=…",  // Google 地圖連結（必填，見下面）
    "facts": [                    // 每一筆真實資訊都要有查證日期
      { "zh": "營業時間…", "checked": "2026-12-27", "sourceNote": "來源名稱" }
    ],
    "caution": "來源互相矛盾或可能變動時的提醒（可省略）"
  },
  "intro": [ { "ja": "日文介紹（可加振假名）", "zh": "中文" } ],
  "menu": {                       // 餐廳才有；只放品名，不放價格
    "title": "菜單", "note": "資料來源說明",
    "items": [ { "ja": "もつ{煮|に}", "zh": "燉內臟" } ]
  },
  "dialogues": [
    { "title": "對話 1：…", "scene": "情境", "staff": "店員",
      "lines": [ { "who": "staff", "ja": "…", "zh": "…", "note": "語感說明（可省略）" },
                 { "who": "me", "ja": "…", "zh": "…" } ] }
  ],
  "phrases": [ { "ja": "…", "zh": "…", "note": "…" } ],
  "places": [                     // 今日地名 2～3 個
    { "ja": "船津", "kana": "ふなつ", "zh": "…", "tip": "容易念錯的地方",
      "map": "https://www.google.com/maps/search/?api=1&query=…" }  // 必填
  ],
  "vocab": [                      // 這課所有單字，菜單品項和地名也要放
    { "id": "basashi", "ja": "馬刺し", "kana": "ばさし", "zh": "生馬肉片",
      "tag": "menu",              // word | menu | phrase | place
      "ex": "例句（可省略，可加振假名）", "exZh": "例句中文（可省略）" }
  ],
  "practice": [ { "q": "題目", "choices": ["A", "B", "C", "D"], "answer": 0, "explain": "解說" } ],
  "sources": [ { "title": "網頁名稱", "url": "https://…", "checked": "2026-12-27" } ]
}
```

Google 地圖連結（`place.map`、`places[].map`）：用 `https://www.google.com/maps/search/?api=1&query=` 加上 URL 編碼的「店名＋地址」或「地名＋縣市」，例如 `名物ほうとう不動 東恋路店 富士河口湖町船津2458`。只寫店名容易找到別家分店，所以要加地址。沒寫的話網頁會自動用名稱＋地區搜尋，但每天的課請一定填。

注意：`vocab[].ja` 不加振假名，讀音放 `kana`；同一個字（寫法＋讀音相同）在單字表只會出現一次，並記下出現在哪幾課。
