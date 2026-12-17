# 獨立審查報告：FR-028 ECMX 分頁字幕匯出開發規劃

- 審查對象 commit／版本：未提供本輪文件變更的 commit SHA；工作樹中的規劃文件。本輪未修改產品程式。
- 對應 08-CHANGE-LOG 條目：2026-12-15 — FR-028 ECMX 分頁字幕匯出開發規劃（`docs/project-management/08-CHANGE-LOG.md:3-22`）
- 審查輪次：round1
- 審查代理啟動時間、上下文來源：2026-12-15 03:54 UTC；獨立審查上下文，依需求方提供的 FR-028 範圍及指定文件審查，未沿用開發代理對變更品質的評價。

## 1. 需求完整性

- 判定：通過
- 證據：需求明確限定選取 ECMX 匯出包的 `config.js`，安全解析 `title`、`duration`、`index[]`，正規化時間與頁界，並由已保存的校閱 cue 產生逐頁 SRT；涵蓋雙語資料、主字幕保留、兩種時間基準、跨頁 cue 提示、舊 `.osfp` 相容與手動匯入第三方軟體（`docs/project-management/02-REQUIREMENTS-ANALYSIS.md:51-57`）。設計流程亦寫明從最新保存的校閱 cue 匯出個別檔案及 manifest，保留主 SRT，供手動下載／匯入（`docs/project-management/03-FUNCTIONAL-DESIGN.md:159,166-168`）。這符合「讀取既有頁時間並切分已產生字幕供人工匯入」的目標。

## 2. 邏輯正確性

- 判定：部分通過
- 證據：半開區間、跨頁 cue 依時間交集裁切且保留文字、兩種輸出時間基準及修剪轉換均有定義（`docs/project-management/02-REQUIREMENTS-ANALYSIS.md:53-55`; `docs/project-management/03-FUNCTIONAL-DESIGN.md:164-165,172`）。但時間基準尚未完全一致：需求以實際媒體長度驗證索引，設計又以「目前任務的實際校閱影片時長」作最後端點（`02-REQUIREMENTS-ANALYSIS.md:53`; `03-FUNCTIONAL-DESIGN.md:164`），同時另述與修剪 `[in,out)` 相交並扣除 `in`（`03-FUNCTIONAL-DESIGN.md:172`）。文件尚未明確說明 ECMX 索引與宣告 `duration` 究竟相對原始完整影片或修剪後影片；若校閱影片已是修剪產物，可能把完整影片時間碼拿來比對修剪片長，或重複套用修剪偏移。
- 證據：設計要求失敗時保留先前有效輸出，並僅在所有頁面檔與 manifest 成功寫入後標記完成（`docs/project-management/03-FUNCTIONAL-DESIGN.md:167,172`），但未說明多檔寫入如何避免半途失敗覆寫舊輸出或留下混合版本。

## 3. 邊界情況

- 判定：部分通過
- 證據：驗證清單涵蓋額外 JavaScript、過大／錯誤設定、負時間、非遞增／重複／越界索引、零字幕頁、頁界相等 cue、跨頁 cue、雙語排列、修剪、舊專案、路徑隔離與重複匯出（`docs/project-management/03-FUNCTIONAL-DESIGN.md:176-178`）。尚未列出惡意或退化頁名的測試；雖需求／設計要求安全化檔名並含索引序號（`02-REQUIREMENTS-ANALYSIS.md:55`; `03-FUNCTIONAL-DESIGN.md:177`），仍應驗證 `../`、路徑分隔符、控制字元、空標題、重複標題及 Unicode 正規化後重名不會造成路徑逸出或檔案互相覆寫。
- 證據：專案可保存可選 `pageIndex`，載入時會依目前影片時長與修剪狀態重驗（`docs/project-management/03-FUNCTIONAL-DESIGN.md:168`），但中繼資料只列來源檔名，沒有明確的來源媒體身分綁定。換成同名或同片長的另一支影片可能仍通過重驗；應規定來源更換時失效索引，或採穩定媒體識別，並列入驗收。

## 4. 程式碼品質

- 判定：N/A（本輪僅修改規劃文件，沒有產品程式碼可供品質評估）
- 證據：本輪是需求與功能設計文件規劃，沒有產品程式碼變更；設計段落明確標示「規劃中，非現行功能」（`docs/project-management/03-FUNCTIONAL-DESIGN.md:157`），工作紀錄亦將本輪範圍限定為文件、不改執行程式（`docs/project-management/08-CHANGE-LOG.md:9,12`）。因此沒有程式品質可供評估。

## 5. 測試覆蓋

- 判定：部分通過
- 證據：計畫含核心 parser／區間／cue splitter 單元測試、固定樣本區間、API／UI 回歸、真實 ECMX 時長核對及多類錯誤情境（`docs/project-management/03-FUNCTIONAL-DESIGN.md:176-178`），對規劃階段具實質覆蓋。建議明列輸出層斷言：每份檔案為有效 UTF-8 SRT、序號逐頁重編、時間碼有效且落在頁界、雙語排列符合設定，以及空頁只列在 manifest／UI；目前需求有 UTF-8 條件，設計提到 serializer，但驗證清單沒有這些輸出契約的明確斷言（`02-REQUIREMENTS-ANALYSIS.md:43,55`; `03-FUNCTIONAL-DESIGN.md:165,178`）。另應加入安全檔名及部分檔案／manifest 寫入失敗時的回復測試，對應第 2、3 節問題。
- 證據：第三方匯入實測被列為須先確認目標軟體與其時間基準（`docs/project-management/03-FUNCTIONAL-DESIGN.md:178`），這是清楚揭露的未決驗收依賴；未確認前，只能宣稱產出 SRT 檔，不宜宣稱已驗證目標軟體可匯入。本次審查未執行產品測試；工作紀錄目前列的是待執行驗證計畫，實際修改、驗證結果與審查欄仍待補（`docs/project-management/08-CHANGE-LOG.md:15-19`）。`npm run project:preflight -- --type=requirements` 於 2026-12-15 03:55 UTC 結束碼 0；此為上下文檢查，不是產品測試。

## 6. 實際運行結果

- 判定：N/A（本輪未實作產品功能，沒有可執行的 runtime）
- 證據：本輪沒有實作可執行；設計明確標示尚非現行功能（`docs/project-management/03-FUNCTIONAL-DESIGN.md:157,180`），工作紀錄限定本輪不修改執行程式（`docs/project-management/08-CHANGE-LOG.md:9,12`）。因此沒有可報告的產品操作、UI 或 runtime 結果；不可將設計預期當成實測。

## 綜合判定

- 結論：有條件通過
- 阻擋問題（若有）：進入實作前，須統一 ECMX 索引／宣告時長相對原始影片或修剪後影片的時間基準，並定義多檔匯出的提交／回復策略，避免承諾保留舊輸出卻留下部分新檔。這兩點直接影響頁界計算與資料完整性。
- 剩餘風險：目標第三方軟體與匯入時間基準尚未選定或實測；真實 ECMX 樣本與媒體 probe 的核對仍屬後續驗證；標題安全化及保存分頁資訊與來源影片的綁定尚未具體驗收。
- 給主要開發代理的具體修正要求：
  1. 在 `02-REQUIREMENTS-ANALYSIS.md:53` 與 `03-FUNCTIONAL-DESIGN.md:164,172` 明定唯一的來源時間軸、時長比較基準、修剪前後轉換順序及不可重複扣除的規則；在 `03-FUNCTIONAL-DESIGN.md:176-178` 加入完整／修剪影片的對照測試。
  2. 在 `03-FUNCTIONAL-DESIGN.md:167,172` 指定暫存、原子置換或等效 rollback 策略，並測試頁檔與 manifest 寫入分別失敗時，舊輸出完整保留且不留下混合狀態。
  3. 擴充 `03-FUNCTIONAL-DESIGN.md:178` 的驗證案例，覆蓋惡意／空／重複頁名、有效 UTF-8 SRT 與 cue 序號／頁界／雙語輸出契約；規定來源影片更換時如何拒絕或使已保存索引失效。
  4. 保留第三方匯入實測為明示的待驗收項目，直到確認目標軟體及其時間基準。

## 審查代理聲明

- 本審查代理除建立本報告外，僅執行讀取、指令執行與驗證，未修改任何其他專案檔案。
- 若上述聲明不實，本報告無效。
