# 獨立審查報告：FR-028 ECMX 分頁字幕匯出開發規劃

- 審查對象 commit／版本：未提供本輪文件變更的 commit SHA；工作樹中的 FR-028 規劃文件，未修改產品程式。
- 對應 08-CHANGE-LOG 條目：2026-12-15 — FR-028 ECMX 分頁字幕匯出開發規劃（`docs/project-management/08-CHANGE-LOG.md:3-28`）
- 審查輪次：round3
- 審查代理啟動時間、上下文來源：2026-12-15 04:11 UTC；本輪重新讀取更新後的 FR-028 需求／設計段落、最新工作紀錄及不可覆寫的 round1／round2 報告，依六面向進行獨立複核。

## 1. 需求完整性

- 判定：通過
- 證據：需求仍完整涵蓋安全讀取 ECMX `config.js` 頁索引、以已保存校閱 cue 產生逐頁 UTF-8 SRT、保留雙語 cue 與主字幕、跨頁提示、時間基準選擇、舊 `.osfp` 相容及第三方手動匯入（`docs/project-management/02-REQUIREMENTS-ANALYSIS.md:43,49-57`）。需求明定原始影片 SHA-256 綁定；第三方實際匯入仍待指定軟體，且工作紀錄明確保留此風險（`02-REQUIREMENTS-ANALYSIS.md:51,57`; `docs/project-management/08-CHANGE-LOG.md:28`）。

## 2. 邏輯正確性

- 判定：通過
- 證據：影片時間軸的未修剪／修剪語義現在一致：需求以原始影片時間軸驗證 ECMX 索引，與修剪區間相交後扣除 `in` 一次；「影片時間軸」在未修剪時等於來源時間，修剪時為目前校閱影片的映射時間（`docs/project-management/02-REQUIREMENTS-ANALYSIS.md:53,55`; `docs/project-management/03-FUNCTIONAL-DESIGN.md:164-167,173`）。trim 改變時從原始頁界重新推導，不累加偏移（`03-FUNCTIONAL-DESIGN.md:165`）。
- 證據：暫存與完成匯出分置於 `.staging/<export-id>.partial/` 及 `exports/<export-id>/`；完成檔案驗證後才於同一檔案系統原子 rename。寫入、驗證或 rename 失敗會清理本輪 staging 並保留既有完成版（`03-FUNCTIONAL-DESIGN.md:168,173`）。服務重啟會清理舊 staging；清理失敗時 API／UI 仍只列出具有效 completed manifest 的完成匯出，Electron 只開啟 `exports/`（`03-FUNCTIONAL-DESIGN.md:167-168,173`）。

## 3. 邊界情況

- 判定：通過
- 證據：頁名測試包含路徑逸出字串、兩種分隔符、控制字元、空標題、`.`／`..`、平台保留名稱、重複標題與 Unicode NFC 後重名（`docs/project-management/02-REQUIREMENTS-ANALYSIS.md:55`; `docs/project-management/03-FUNCTIONAL-DESIGN.md:179`）。來源影片變更由原始 SHA-256 不符拒絕，另覆蓋 job／舊 `.osfp` 無來源綁定及改選暫存預覽影片（`02-REQUIREMENTS-ANALYSIS.md:51,57`; `03-FUNCTIONAL-DESIGN.md:164,169,179`）。
- 證據：中斷流程已明確納入：模擬 staging 寫入中終止服務再啟動，檢查殘留暫存已清理或隱藏、API／UI 僅顯示成功完成的匯出，且既有完成版仍可用（`03-FUNCTIONAL-DESIGN.md:179`）。

## 4. 程式碼品質

- 判定：N/A（本輪複審文件規劃，未修改產品程式碼）
- 證據：FR-028 仍明確標示為規劃中、非現行功能（`docs/project-management/03-FUNCTIONAL-DESIGN.md:157,181`）；工作紀錄說明本輪未修改產品程式（`docs/project-management/08-CHANGE-LOG.md:9,16`）。

## 5. 測試覆蓋

- 判定：通過
- 證據：計畫涵蓋原始／修剪／還原時間映射、來源 SHA mismatch、危險頁名、UTF-8 與合法 SRT、cue 序號／頁界／雙語輸出、寫入／manifest／rename 故障、程序中斷重啟回復及已完成匯出保留（`docs/project-management/03-FUNCTIONAL-DESIGN.md:177-179`）。這些案例足以驗證本次文件定義的核心功能與 round2 修正。第三方實際匯入需先確認目標軟體與時間基準，已作為後續驗收條件（`03-FUNCTIONAL-DESIGN.md:179`; `08-CHANGE-LOG.md:28`）。
- 證據：本輪未執行產品測試，因為尚無 FR-028 產品實作。`npm run project:preflight -- --type=requirements` 在本輪結束碼 0，僅屬上下文檢查，不是產品測試。工作紀錄目前仍寫明 `docs:check`／`git diff --check` 為最新文字修訂前的結果，並列出修訂後重跑計畫（`08-CHANGE-LOG.md:17`）；結案時應更新為最後一輪的實際結果。

## 6. 實際運行結果

- 判定：N/A（FR-028 尚未實作，沒有可執行的產品功能）
- 證據：設計標示本功能仍是規劃中，工作紀錄記錄本輪未修改產品程式或 runtime（`docs/project-management/03-FUNCTIONAL-DESIGN.md:157,181`; `docs/project-management/08-CHANGE-LOG.md:9,16-17`）。因此沒有產品 UI、API 或第三方匯入實測結果。

## 綜合判定

- 結論：通過
- 阻擋問題（若有）：無。round2 所列 UI 時間軸用語、staging／完成匯出隔離、重啟清理／隱藏、API／UI 完成清單，以及程序中斷測試均已補入文件。
- 剩餘風險：本輪只完成規劃，實際實作、restart cleanup 行為、真實 ECMX／原始媒體時長核對及第三方目標軟體匯入仍待開發驗收。`08-CHANGE-LOG.md:17` 的最終文件檢查結果須在最新文字修訂後更新。
- 給主要開發代理的具體修正要求（若有）：結案前更新 `08-CHANGE-LOG.md:17`，記錄最後一次 `docs:check`、`docs:check:final` 與 `git diff --check` 結果；實作階段依 `03-FUNCTIONAL-DESIGN.md:179` 驗證中斷重啟及第三方匯入前置條件。

## 審查代理聲明

- 本審查代理除建立本報告外，僅執行讀取、指令執行與驗證，未修改任何其他專案檔案。
- 若上述聲明不實，本報告無效。
