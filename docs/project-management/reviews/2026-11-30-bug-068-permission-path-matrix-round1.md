# 獨立審查報告：BUG-068 permission path matrix

- 審查對象 commit／版本：Matrix evidence 記錄 Electron 43.8.13 build 與既有 Electron 43.8.0 reference；單一 macOS arm64 host。審查只涵蓋最新 BUG-068 工作紀錄、`07-DEBUG-AND-FIX-HISTORY.md` BUG-068、`06-TEST-AND-PROCESS-AUDIT.md` BUG-068，以及兩份指定 evidence。未檢查 app-default userData。
- 對應 08-CHANGE-LOG 條目：2026-11-30 — BUG-068 packaged Electron OS_PERMISSION_DENIED 診斷
- 審查輪次：round1
- 審查代理啟動時間、上下文來源：2026-11-30 04:10 UTC；獨立唯讀上下文。讀取指定紀錄與 JSON evidence，核對 evidence mode、SHA-256、四格矩陣及更正附錄。未查看或讀取 app-default userData。

## 1. 需求完整性
- 判定：部分通過
- 證據：工作紀錄目標是最小、安全地確認診斷觸發操作與近因，證據不足時記錄未知，不臆測修正（`docs/project-management/08-CHANGE-LOG.md:11-16`）。四格矩陣比較 Electron 43.8.13／43.8.0 與 `/tmp`／既有 `dist` 相鄰位置；結果可支持一項範圍有限的路徑／執行環境關聯結論。工作紀錄狀態仍是「進行中」、獨立審查結論仍為「待審查」（同檔第 5、19–20 行）。本報告不要求超出現有證據的 Apple policy 根因，也不把未解的 userData 寫入問題當成已排除。

## 2. 邏輯正確性
- 判定：通過（限受控矩陣的路徑／執行環境關聯）
- 證據：`docs/project-management/evidence/2026-11-30-bug-068-permission-path-matrix.json` 的四個 case 顯示兩種 Electron 版本在 `/tmp` 各有 permission/sandbox-extension category count 1，在 `dist` 或相鄰位置各為 0。四案的 DevTools 均 ready、exit code 0。這個交叉結果支持 warning 與 app 所在路徑／執行環境相關，且不支持只因 Electron 43.8.13 才發生的版本回歸。`07-DEBUG-AND-FIX-HISTORY.md:6-7,11` 也正確區分寬泛文字分類、成功啟動與未確認的 Apple policy 根因。它不是 policy 因果證明，亦不能證明所有其他路徑或 host 都相同。

## 3. 邊界情況
- 判定：部分通過
- 證據：矩陣限定單一 macOS arm64 host、一次每格、兩個 Electron 版本與兩類 bundle location；沒有重複次數、其他 macOS 版本或其他路徑類型。Matrix procedure 記錄使用 unique temporary profile，四個受控 case 均移除 profile、process group 關閉且未 forced cleanup。Correction evidence 更正早期 incidental probe 數量為兩次；兩次直接 `--version` 均未指定 `--user-data-dir`，使用 app-default userData，process group 均 SIGTERM graceful cleanup 且無 forced cleanup，但是否寫入資料未知（correction JSON `correction`；`07-DEBUG-AND-FIX-HISTORY.md:9`）。未讀取或修改 userData，符合本次明確範圍限制。

## 4. 程式碼品質
- 判定：部分通過
- 證據：`safeStartupDiagnosticCategories()` 把 `EACCES`、`EPERM` 或 `operation not permitted` 任一文字合併為 `OS_PERMISSION_DENIED`；該分類只證明 child output 含匹配文字，不證明 app 啟動失敗或使用者資料損壞（`07-DEBUG-AND-FIX-HISTORY.md:5-6`）。兩份 evidence 使用可辨識 schema：`offline-subtitle-factory.electron-os-permission-path-matrix.v1` 與 `offline-subtitle-factory.electron-os-permission-diagnostic-correction.v1`。獨立 `stat`／`shasum -a 256` 顯示兩檔 mode `0600`，hash 分別為 `e3677d929c0e863783771b0ee6eb52992262cdb4d36ec969c922a2f2dc9d10b5` 與 `67b2cbdbf013866742070ab380dc3ac0ae4a6add535e213abf01ad3cea6dddf7`，與工作紀錄及 06／07 文件一致。Correction 明確修正原 matrix 對早期 probe 計數的低估，沒有改寫四格測試結果。Raw child output 未保存，因此無法從 evidence 獨立重判 Apple 原始訊息以外的細節。

## 5. 測試覆蓋
- 判定：部分通過
- 證據：Matrix evidence 的四個 case 均為 `devtoolsReady=true`、`processExitCode=0`、`processGroupClosed=true`、`forcedCleanup=false`、`temporaryProfileRemoved=true`；兩個臨時 copy 均另有 `temporaryAppCopyRemoved=true`（`permission-path-matrix.json`，`matrix[0..3]`）。比較涵蓋版本與路徑兩個維度，足以支持這次受控結果的相關性判讀；每格單次且只有一台主機，不能估計重現率。工作紀錄清楚表示 raw output 不保存，並未聲稱驗證 network isolation、Gatekeeper/notarization 或 Apple security extension 內部根因（`06-TEST-AND-PROCESS-AUDIT.md:7-8`）。

## 6. 實際運行結果
- 判定：部分通過
- 證據：本審查未重新啟動 app；獨立檢查兩份 evidence 的檔案 mode 與 SHA-256，並核對 JSON 的四格結果和更正內容。證據顯示四個受控啟動均完成 DevTools readiness、正常退出並清理 process group／temporary profile，沒有 forced kill。另有兩個較早的 default-userData probe，其寫入狀態 unknown。Apple 對 `sandbox_extension_issue_file_to_process` 的實際 policy decision 仍未知；這不阻止本次有限的路徑關聯結論，但阻止宣稱已解析 Apple internals。userData 寫入未知不否定四個受控 case，也不能被表述為早期 probe 零副作用；它是待需求方決定是否進行 metadata-only 檢視的獨立未結事項。`08-CHANGE-LOG.md:23` 明確記錄已詢問需求方，未收到回覆前不讀取或更動 userData。

## 綜合判定
- 結論：有條件通過
- 可逐字引用的完整結論句：**結論：有條件通過；四格受控矩陣支持 `OS_PERMISSION_DENIED` 診斷與本次 macOS arm64 測試中 app bundle 所在路徑／執行環境相關，且不支持 Electron 43.8.13 單獨造成版本回歸；Apple policy-level 根因仍未知，兩次早期 default-userData probe 的寫入狀態也未知，因此結論只限此矩陣，不代表已解析系統內部原因或證明早期探測沒有資料副作用。**
- 阻擋問題（若有）：沒有阻擋這項有限的路徑／執行環境關聯判讀的問題。Apple 內部 policy 根因未知不是此範圍的阻擋；兩次早期 probe 的 userData 寫入未知則阻擋「探測沒有 app-data 副作用」的主張，但不推翻四個使用隔離 temporary userData 的受控 case。是否進行 metadata-only 檢視待需求方回覆；在此之前不讀取或更動該資料。
- 剩餘風險：矩陣是單一 host、四個單次 case，且 raw child output 未保存；只能說支持路徑／執行環境相關，不能宣稱已確認 sandbox extension policy 根因或普遍因果。兩個早期 probe 可能建立或更新預設偏好／快取，實際寫入未知；兩個 process group 已 graceful cleanup 且無 forced cleanup，但不能由此推論資料未變。
- 給主要開發代理的具體修正要求：保留矩陣結論的有限範圍與 userData 不確定性，不需為取得 Apple policy internals 阻擋本次相關性審查；未獲需求方同意前不得讀取或更動 app-default userData。若後續需排除此資料風險，應先遵循需求方對 metadata-only 檢視的答覆。

## 審查代理聲明
- 本審查代理除建立本報告外，僅執行指定文件及 evidence 的讀取與唯讀檢查，未讀取 app-default userData，未修改任何其他專案檔案。
- 若上述聲明不實，本報告無效。
