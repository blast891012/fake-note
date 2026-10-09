# fake-note

A web replica of the iPhone Notes app (iOS 26 style), built with React + TypeScript + Vite.

## 開發

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # 型別檢查 + 打包到 dist/
```

## 部署到 Vercel

直接匯入此 repo，Vercel 會自動偵測 Vite（Build Command `npm run build`、Output Directory `dist`），不需要額外設定。

在 iPhone Safari 開啟後選「分享 → 加入主畫面」，即可全螢幕（無網址列）開啟，看起來就像原生 App；此模式下也支援從左邊緣滑動返回。

## 功能

- **資料夾**：Notes、自訂資料夾（新增 / 滑動改名、刪除）、Recently Deleted（30 天後清除、可復原）
- **備忘錄列表**：依日期分組、置頂、搜尋（含語音輸入）、左滑刪除 / 移動、右滑置頂、多選、列表 / 圖庫檢視、排序
- **編輯器**：第一行為標題、核取清單、插入照片、手寫繪圖、分享、置頂、移動、刪除；空白備忘錄離開時自動丟棄
- **手寫（Markup）**：鋼筆、細字筆、螢光筆、橡皮擦、鉛筆、鋼筆尖；顏色 / 粗細、復原 / 重做；可再次點擊編輯
- **鎖定備忘錄**：設定密碼後鎖定，列表顯示 "Locked"
- **秘密數字**：長按編輯畫面上方正中間空白處，選兩次 1–9（a、b）→ 出現手寫數字。回到列表後的第一次滑動決定運算，點開強迫備忘錄時才替換：
  - 不滑：ab（兩位數）　往上：a + b　往左：|a − b|　往下：a × b　往右：大 ÷ 小（取商）
  - 結果為 0 或超過清單長度時清單不動；滑動只被記錄，不影響捲動與左右滑的功能
- **Motion Input（單次）**：長按「…」→ Motion Input 打開，或點底部畫筆工具列與新增按鈕之間的空白處快速開關（開啟時出現一個很淡的小圓點，1 秒後消失；同時允許動作權限）→ 點備忘錄中間開始偵測 → 兩個動作讀兩位數（推往 1–4、6–9，原地上下 = 5；螢幕朝上或背面朝上都可以，翻面與拿起的動作會被忽略）→ 跟秘密數字一樣寫出手寫數字並等待強迫備忘錄，用完自動關閉
- **Motion Mode**（長按「…」）：Number = 上面的兩位數；Impossible = 點中間開始偵測時先手寫「不可能」，兩個動作完成後在同一位置瞬間換成手寫兩位數（強迫備忘錄與列表運算跟 Number 一樣）；Grid = 同 Impossible，但先手寫成 3×3 的 1–9 九宮格（排法跟動作方向一致）；Card = 第一個動作只接受正方向推（2 ♠、4 ♥、6 ♣、8 ♦，偏差 ±35° 內），第二個動作 1–9（1 = A），寫出手寫的牌（例如「♠7」），不處理強迫備忘錄與列表運算；Country = 第一碼選地區、第二碼選國家（代碼表見 `src/lib/countryCodes.ts`，地區與國家都照地圖排：北在上、西在左），寫出手寫國名（筆畫資料來自 Make Me a Hanzi，Arphic Public License，見 `src/lib/hanzi/ARPHICPL.TXT`）；選 Country 時長按隱藏區的 1–9 鍵盤也改成輸入國家代碼；沒有國家的代碼什麼都不寫；不處理強迫備忘錄與列表運算
- **翻書揭曉（Reveal）**：長按「…」→ Reveal 選 Flipbook 後，Motion 或鍵盤輸入的結果（數字、牌、國家）不會寫出來，只會偷偷存起來（Impossible / Grid 也不先寫佔位字）；Reveal → New Flipbook Note 會建立一篇看起來像讀書筆記的長備忘錄（日期往前推 3–6 天），中間有一塊文字翻書：捲到那裡時畫面固定，隨捲動一頁一頁翻（往回捲就倒著翻），亂碼的字逐漸歸位，最後用文字拼出存起來的答案；New Flicker Note / New Parallax Note 會建立「世界各國」備忘錄，裡面是一大段真的會捲動的國名清單：靜止時看不出任何東西，捲動時答案形狀內的字會一直換字（Flicker）或用比外面慢的速度滑動（Parallax），讓答案（直排、一個字一個字）在動態中浮現；選 Handwriting 則照原本立刻寫出手寫結果
- **自訂模板**：長按編輯畫面右上角「…」→ 選擇要用的模板、New Template…（貼上 `1 項目` 格式的清單並輸入強迫詞語）、預設模板（國家、水果、歌曲，會先載入文字）、刪除自訂模板
- 深色模式；資料存在瀏覽器 IndexedDB

## 移動偵測測試頁

`/motion.html`：手機頂端朝外平放在 5 的位置（螢幕朝上或背面朝上，自動判斷），推一格到 1–4、6–9，或原地上下移動 = 5；可連續輸入兩位數，用加速度計判斷（不影響備忘錄 App）。
內建兩種擺法各自的校正值，也可重新校正（往 2、往 6 各推一次），並有靈敏度設定。偵測邏輯在 `src/motion/detector.ts`，`npm run test:motion` 用模擬資料自我檢查。

## 方向練習頁

`/practice.html`：隨機出目標（1–9、不含 5，或花色），做動作後判斷對錯並自動出下一題，無限練習。可唸出目標並用高低音提示對錯（背面朝上不用看螢幕），統計正確率、連續正確，以及每個目標最常被讀成哪個數字。偵測設定與備忘錄的 Motion Input 共用。

## 程式結構

```
src/
  types.ts              資料型別（Note / Block / Folder / Settings）
  store.tsx             全域狀態 + IndexedDB 永久保存
  nav.tsx, App.tsx      畫面堆疊導覽（push / pop 動畫、邊緣滑動返回）
  lib/                  日期格式、標題 / 預覽、繪圖渲染、種子資料…
  components/
    FoldersScreen.tsx   資料夾頁
    NotesListScreen.tsx 備忘錄列表
    EditorScreen.tsx    編輯器與鎖定畫面
    DrawingEditor.tsx   手寫畫布
    Overlay.tsx         選單 / 對話框 / Action Sheet / Toast
```
