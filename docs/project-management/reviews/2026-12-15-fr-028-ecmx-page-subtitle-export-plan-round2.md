# 獨立審查報告：FR-028 ECMX 分頁字幕匯出開發規劃

- 審查對象 commit／版本：未提供本輪文件變更的 commit SHA；工作樹中的 FR-028 規劃文件，未修改產品程式。
- 對應 08-CHANGE-LOG 條目：2026-12-15 — FR-028 ECMX 分頁字幕匯出開發規劃（`docs/project-management/08-CHANGE-LOG.md:3-25`）
- 審查輪次：round2
- 審查代理啟動時間、上下文來源：2026-12-15 04:02 UTC 左右；本輪重新讀取最新 FR-028 需求、設計、工作紀錄、round1 報告及審查流程，並依更新後的行號獨立複核。

## 1. 需求完整性

- 判定：通過
- 證據：需求仍涵蓋從 ECMX `config.js` 安全讀取分頁索引、由已保存的校閱字幕輸出逐頁 UTF-8 SRT、保留雙語 cue／主字幕、選擇影片或頁內時間碼、人工檢查跨頁 cue、舊 `.osfp` 相容及手動匯入（`docs/project-management/02-REQUIREMENTS-ANALYSIS.md:43,49-57`）。新增的來源影片名稱／時長人工確認與原始影片 SHA-256 綁定補足了來源關聯條件（`02-REQUIREMENTS-ANALYSIS.md:51,57`）。目標第三方軟體未指定時不宣稱匯入已驗收，並在工作紀錄列為後續風險（`08-CHANGE-LOG.md:25`）。

## 2. 邏輯正確性

- 判定：部分通過
- 證據：round1 的主要時間軸問題已實質解決。需求明定 ECMX 索引及 `config.duration` 使用原始未修剪時間軸，僅與原始媒體 probe 時長比較；修剪時取交集並只扣除 `in` 一次（`docs/project-management/02-REQUIREMENTS-ANALYSIS.md:53`）。設計再規定 cue 已轉到校閱時間軸，不可重扣偏移，修剪改動須由原始頁界重新推導（`03-FUNCTIONAL-DESIGN.md:164-165,173`）。但設計的 UI 預設說明仍寫「影片時間軸」對應「同一支完整影片上的索引」（`03-FUNCTIONAL-DESIGN.md:167`），與同文件已定義的修剪後目前校閱影片時間碼（`03-FUNCTIONAL-DESIGN.md:165,173`）用語不完全一致。建議將此處改成明確沿用「未修剪時等於來源時間；修剪時使用映射後校閱時間」。
- 證據：round1 的多檔原子性問題已解決：每輪寫入獨立 `.partial` 目錄，同一檔案系統完成後原子 rename；失敗清除本輪暫存並保留既有完成版（`03-FUNCTIONAL-DESIGN.md:168,173`）。

## 3. 邊界情況

- 判定：通過
- 證據：頁名規則已明定 Unicode NFC、移除路徑分隔符／控制字元／`.`／`..`／平台保留名稱，並以索引序號保證唯一（`docs/project-management/02-REQUIREMENTS-ANALYSIS.md:55`）。測試案例包含 `../`、兩種路徑分隔符、控制字元、空標題、保留名稱、重複標題與 NFC 正規化後同名（`03-FUNCTIONAL-DESIGN.md:179`）。
- 證據：索引綁定 job 原始影片 SHA-256，匯入後與預覽／匯出前都驗證；媒體變更即拒絕舊索引，找不到對應 job 的舊 `.osfp` 不會將頁界套用至新 job（`02-REQUIREMENTS-ANALYSIS.md:51,57`; `03-FUNCTIONAL-DESIGN.md:164,169,173`）。驗證計畫含 hash mismatch 與改選暫存預覽影片案例（`03-FUNCTIONAL-DESIGN.md:179`）。

## 4. 程式碼品質

- 判定：N/A（本輪是規劃文件複審，未修改產品程式碼）
- 證據：設計明確標為「規劃中，非現行功能」（`docs/project-management/03-FUNCTIONAL-DESIGN.md:157,181`）；工作紀錄限定本輪不修改執行程式（`docs/project-management/08-CHANGE-LOG.md:9,12,16`）。

## 5. 測試覆蓋

- 判定：通過
- 證據：round1 缺少的輸出契約已納入計畫：UTF-8 解碼、合法 SRT 區塊、逐頁 cue 序號、時間碼範圍、雙語排列及無 cue 頁的顯示方式；也包含安全檔名、SRT／manifest／最終 rename 各階段故障注入，以及確認舊完成版不變（`docs/project-management/03-FUNCTIONAL-DESIGN.md:179`）。另涵蓋原始／修剪／還原時間映射、舊 `.osfp`、來源 SHA mismatch、路徑隔離與真實 ECMX 時長核對（`03-FUNCTIONAL-DESIGN.md:177-179`）。
- 證據：round1 所列五項均已在文件中回應：時間軸／單次 offset（`02-REQUIREMENTS-ANALYSIS.md:53`; `03-FUNCTIONAL-DESIGN.md:164-165,173`）、獨立暫存及原子提交（`03-FUNCTIONAL-DESIGN.md:168,173,179`）、危險／空／重複／Unicode 頁名（`02-REQUIREMENTS-ANALYSIS.md:55`; `03-FUNCTIONAL-DESIGN.md:179`）、輸出 SRT assertions（`03-FUNCTIONAL-DESIGN.md:179`）、來源媒體綁定（`02-REQUIREMENTS-ANALYSIS.md:51,57`; `03-FUNCTIONAL-DESIGN.md:164,169,179`）。第三方實際匯入仍以確認目標軟體及時間基準為前置條件，限制已揭露（`03-FUNCTIONAL-DESIGN.md:179`; `08-CHANGE-LOG.md:25`）。
- 證據：本輪沒有執行產品測試；依工作紀錄，本次是文件規劃，`docs:check` 與 `git diff --check` 已由主要代理執行並記錄成功，產品回歸／UI 測試未執行（`08-CHANGE-LOG.md:15,17`）。本審查執行 `npm run project:preflight -- --type=requirements`，結束碼 0；此為審查上下文檢查，不是產品測試。

## 6. 實際運行結果

- 判定：N/A（尚無 FR-028 實作可執行）
- 證據：需求與設計仍將 FR-028 標示為規劃，且此輪沒有產品程式差異（`docs/project-management/03-FUNCTIONAL-DESIGN.md:157,181`; `docs/project-management/08-CHANGE-LOG.md:9,16-17`）。沒有可報告的產品 runtime、UI 或匯入結果。

## 綜合判定

- 結論：有條件通過
- 阻擋問題（若有）：實作前請將 `docs/project-management/03-FUNCTIONAL-DESIGN.md:167` 的影片時間軸預設描述對齊 `:165,173` 的修剪後校閱時間碼定義，避免 UI 選項的時間基準再次產生歧義。
- 剩餘風險：程序在寫入 `.partial` 期間被強制終止時，可能留下未完成的暫存目錄；此情況不會覆寫已完成版本，但計畫尚未說明重新啟動時如何清理或隱藏該目錄。第三方實際匯入仍待指定目標軟體；真實 ECMX 與原始媒體 probe 核對亦須在實作驗收時執行。
- 給主要開發代理的具體修正要求：
  1. 將 `03-FUNCTIONAL-DESIGN.md:167` 改為與 `:165,173` 一致的時間基準描述。
  2. 為 `.partial` 的程序中斷殘留補上啟動清理／忽略規則及 restart recovery 驗證，或明定 UI 永遠只列出成功原子提交的 export 目錄。
  3. 其餘 round1 修正已具體反映於需求、設計與驗證計畫；後續實作須按 `03-FUNCTIONAL-DESIGN.md:179` 執行並保存結果。

## 審查代理聲明

- 本審查代理除建立本報告外，僅執行讀取、指令執行與驗證，未修改任何其他專案檔案。
- 若上述聲明不實，本報告無效。
