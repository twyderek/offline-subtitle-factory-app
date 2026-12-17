# 獨立審查報告：FR-028 ECMX 分頁字幕匯出開發規劃

- 審查對象 commit／版本：未提供本輪文件變更的 commit SHA；工作樹中的 FR-028 規劃文件，未修改產品程式。
- 對應 08-CHANGE-LOG 條目：2026-12-15 — FR-028 ECMX 分頁字幕匯出開發規劃（`docs/project-management/08-CHANGE-LOG.md:3-29`）
- 審查輪次：round4
- 審查代理啟動時間、上下文來源：2026-12-15 04:15 UTC；本輪獨立重新檢視 FR-028 需求／設計、最新工作紀錄及 round1–round3 報告，並依六面向複核。

## 1. 需求完整性

- 判定：通過
- 證據：需求包含安全讀取 ECMX `config.js`、驗證頁索引、以最新已保存校閱 cue 輸出逐頁 UTF-8 SRT、雙語資料與主字幕保留、跨頁 cue 人工檢查、兩種時間基準、舊 `.osfp` 相容及第三方手動匯入（`docs/project-management/02-REQUIREMENTS-ANALYSIS.md:43,49-57`）。原始媒體 SHA-256 綁定、修剪映射及第三方匯入仍待指定軟體的限制也已明列（`02-REQUIREMENTS-ANALYSIS.md:51-57`; `docs/project-management/08-CHANGE-LOG.md:28-29`）。

## 2. 邏輯正確性

- 判定：通過
- 證據：ECMX 頁界與 `config.duration` 以原始未修剪影片時間軸解讀，並與原始影片 probe 長度比較；修剪時交集原始頁界和 `[in,out)`、扣除 `in` 一次，再映射到校閱影片時間軸（`docs/project-management/02-REQUIREMENTS-ANALYSIS.md:53`; `docs/project-management/03-FUNCTIONAL-DESIGN.md:164-165,173`）。「影片時間軸」對未修剪及修剪狀態的說明在需求、UI 設計與時間處理規則一致（`02-REQUIREMENTS-ANALYSIS.md:55`; `03-FUNCTIONAL-DESIGN.md:165,167,173`）。
- 證據：匯出先寫入獨立 `.staging/<export-id>.partial/`，全部驗證後原子 rename 至 `exports/<export-id>/`；失敗保留已完成匯出。服務重啟會清理舊 staging；清理失敗時 API／UI 只列出具有效 completed manifest 的完成目錄，Electron 僅開啟完成匯出資料夾（`docs/project-management/03-FUNCTIONAL-DESIGN.md:167-168,173`）。

## 3. 邊界情況

- 判定：通過
- 證據：頁名規則涵蓋 NFC 正規化、路徑分隔符、控制字元、`.`／`..`、平台保留名稱與索引序號唯一；對應測試涵蓋危險、空、重複及正規化後相同的標題（`docs/project-management/02-REQUIREMENTS-ANALYSIS.md:55`; `docs/project-management/03-FUNCTIONAL-DESIGN.md:179`）。
- 證據：索引綁定 job 原始影片 SHA-256，預覽／匯出時重驗；來源改變、找不到原 job 或 hash 不符時要求重新匯入，另測試改選暫存預覽影片（`02-REQUIREMENTS-ANALYSIS.md:51,57`; `03-FUNCTIONAL-DESIGN.md:164,169,179`）。
- 證據：服務於 staging 寫入中斷後重新啟動的情境會清理殘留目錄或使其不可見；API／UI 只列完成匯出，並確認原完成版仍可用（`03-FUNCTIONAL-DESIGN.md:168-169,179`）。

## 4. 程式碼品質

- 判定：部分通過
- 證據：N/A：本輪只審查需求與功能設計文件，沒有產品程式碼可供品質檢視。文件將 FR-028 標示為規劃中、非現行功能，工作紀錄也確認未修改產品程式（`docs/project-management/03-FUNCTIONAL-DESIGN.md:157,181`; `docs/project-management/08-CHANGE-LOG.md:9,16`）。此判定不代表程式品質已測試或通過。

## 5. 測試覆蓋

- 判定：通過
- 證據：規劃中的驗證包括 parser／索引邊界、原始／修剪／還原時間映射、來源 hash、頁名安全化、UTF-8 與合法 SRT、序號／頁界／雙語輸出、檔案與 manifest 寫入失敗、最終 rename 失敗及程序中斷後重啟復原；也確認舊匯出仍可用、API／UI 僅列完成版本（`docs/project-management/03-FUNCTIONAL-DESIGN.md:177-179`）。這足以覆蓋規劃中的核心行為。第三方實際匯入須待目標軟體與時間基準確定後驗收（`03-FUNCTIONAL-DESIGN.md:179`）。
- 證據：本輪沒有執行產品測試，因為 FR-028 尚未實作；`npm run project:preflight -- --type=requirements` 結束碼 0 僅表示前置檢查成功。工作紀錄記錄最後文字修訂後 `npm run docs:check`、`npm run docs:check:final` 與 `git diff --check` 均通過，且說明未執行產品回歸或 UI 測試（`docs/project-management/08-CHANGE-LOG.md:17`）。

## 6. 實際運行結果

- 判定：部分通過
- 證據：N/A：沒有 FR-028 實作、API 或 UI 可執行；本輪不產生產品運行或第三方匯入結果。設計仍明確標示功能尚未開發，工作紀錄也限定本輪為文件規劃（`docs/project-management/03-FUNCTIONAL-DESIGN.md:157,181`; `docs/project-management/08-CHANGE-LOG.md:9,12,16-17`）。此判定不代表 runtime 已測試或通過。

## 綜合判定

- 可逐字引用的完整結論句：**本輪 FR-028 文件已明確規劃時間軸映射、完成版匯出隔離與程序中斷復原，六面向審查通過。**
- 結論：通過
- 阻擋問題（若有）：無。
- 剩餘風險：產品功能尚未實作；restart cleanup 與 API／UI 完成清單須由後續實作測試驗證。真實 ECMX／來源影片時長核對及第三方目標軟體匯入也尚未執行，工作紀錄已將其列為後續事項（`docs/project-management/08-CHANGE-LOG.md:28-29`）。
- 給主要開發代理的具體修正要求（若有）：無；實作階段依 `docs/project-management/03-FUNCTIONAL-DESIGN.md:179` 執行列出的驗收並保存證據。

## 審查代理聲明

- 本審查代理除建立本報告外，僅執行讀取、指令執行與驗證，未修改任何其他專案檔案。
- 若上述聲明不實，本報告無效。
