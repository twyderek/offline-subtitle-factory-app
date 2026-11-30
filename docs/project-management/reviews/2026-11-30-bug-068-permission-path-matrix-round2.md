# 獨立審查報告：BUG-068 permission path matrix 與 userData 證據

- 審查對象 commit／版本：單一 macOS arm64 host 的 Electron 43.8.13／43.8.0 path matrix；round1 報告及本輪 metadata-only／redacted settings evidence。未檢查 userData 原始設定、AI key file 或其他 userData 內容。
- 對應 08-CHANGE-LOG 條目：2026-11-30 — BUG-068 packaged Electron OS_PERMISSION_DENIED 診斷
- 審查輪次：round2
- 審查代理啟動時間、上下文來源：2026-11-30 05:53 UTC；獨立唯讀複審上下文。檢視本輪 06／07／08 文件、兩份新增 evidence 及 round1 報告；未讀取 userData 原始資料。

## 1. 需求完整性
- 判定：部分通過
- 證據：更新後工作紀錄記載需求方授權 metadata-only inventory 與只在記憶體解析一次 `config/settings.json`，未保存內容或秘密，並明確承認無 pre-probe baseline（`docs/project-management/08-CHANGE-LOG.md:13,18,23`）。`06-TEST-AND-PROCESS-AUDIT.md:8-10` 與 `07-DEBUG-AND-FIX-HISTORY.md:9-12` 也說明 mtime／目前狀態不能證明 probe 導致值變更。此處理符合有限診斷範圍；但 06／07／08 摘要均漏列 comparison evidence 中 `model` 為 non-default，且「探測時窗」的措辭比 evidence 明確提供的觀察時間窗更具歸因意味，需修正文書摘要。

## 2. 邏輯正確性
- 判定：部分通過
- 證據：Metadata evidence 的 schema 為 `offline-subtitle-factory.bug-068-userdata-metadata.v1`，`metadataOnly=true`、`fileContentsRead=false`、`anyWritesByScanner=false`、`anyFilesDeleted=false`；877 個檔案、280 個目錄中，28 個檔案／1,968,186 bytes 與 14 個目錄的 mtime 落在 scan window。`config/settings.json` 為 2,014 bytes，mtime `2026-11-30T03:48:10.725Z`（`2026-11-30-bug-068-userdata-metadata-only.json:3-21,29-32`）。這證明的是觀察到的 metadata 時間和值，不證明由兩次 probes 寫入。
- 證據：Redacted comparison 明確標示 `kind=current file vs project source defaults`、`preProbeBaselineAvailable=false`、`doesNotClaimProbeCausedAnyNonDefaultValue=true`（`2026-11-30-bug-068-settings-redacted-comparison.json:13-16`）。四項一般設定符合 source defaults；AI 欄位 `enabled`、`provider`、`baseUrl`、`model`、`timeoutSeconds`、`maxRetries`、`consentGrantedAt`、`profiles` 為 non-default，其餘列出的欄位符合 defaults（同檔第 18-40 行）。因此 `model` 漏列是文件摘要與 evidence 的具體不一致；不能由目前 non-default 狀態推斷 probe 前後改變。

## 3. 邊界情況
- 判定：部分通過
- 證據：Metadata evidence 的觀察起點為 `2026-11-30T03:45:00.000Z`，掃描時間為 `05:47:58.643Z`；沒有列出兩次 probe 各自的精確起訖時間（metadata evidence 第 3-4 行）。所以 mtime 可以描述為「在 metadata scan window 內更新／與所知 probe 時段重疊」，但不能說每項都是某次 probe 造成，也不宜把整個 scan window 無條件等同 probe 執行期間。設定比較於 `05:51:13.975Z` 只讀一次並只保存遮蔽狀態，不包含 pre-probe 值（comparison evidence 第 3、9-16 行）。
- 證據：兩次早期 `--version` probe 未指定隔離 userData，process group 以 graceful SIGTERM 清理且沒有 forced kill；其是否寫入 userData 仍未知。metadata scan 與目前設定比較不能回溯或重建舊值。round1 報告在撰寫時正確記錄尚待 metadata-only 檢查；本輪授權後 evidence 提供了受限的新觀察，但不消除歷史狀態未知。

## 4. 程式碼品質
- 判定：部分通過
- 證據：兩份新增 evidence 均為 mode `0600`，本輪獨立以 `stat`／`shasum -a 256` 核對：metadata evidence SHA-256 `41bbabe1d78676db3a03de5768b1d2f9337740799f033c394d2d0be2dff9507c`，redacted comparison SHA-256 `730bcc1c496d816f523db1aefec470f6eff717d94936787ab755a9130ed284c5`；與 07／06／08 文件紀錄一致。Comparison JSON 表示 `readCount=1`、`contentPersisted=false`、`secretValuesLoggedOrPersisted=false`、`knownSecretKeyCount=0`，僅輸出欄位狀態與 profile count，未輸出設定值。
- 證據：工作紀錄及 07／06 文件一致說明沒有 baseline、mtime 與 current-vs-default 狀態不是因果證據；但它們的 non-default 欄位清單都少列 `model`。另 `06-TEST-AND-PROCESS-AUDIT.md:8` 稱檔案在「探測時窗內」更新，而 metadata JSON 記錄的是 03:45 至 05:47 的廣義掃描窗口，未提供 probe-specific timestamps；宜精確改成觀察時間及重疊關係。round1 報告的 reviewer declaration 有說明只讀與未讀 userData，但未使用治理 validator 要求的固定完整句；這是報告格式問題，不影響 evidence 本身，本輪聲明會使用固定句。

## 5. 測試覆蓋
- 判定：部分通過
- 證據：原四格矩陣仍支持路徑／執行環境關聯：兩個 Electron 版本在 `/tmp` 有診斷分類，在 `dist`／相鄰位置沒有；四案 DevTools ready、exit 0 且清理完成（`docs/project-management/evidence/2026-11-30-bug-068-permission-path-matrix.json`；`06-TEST-AND-PROCESS-AUDIT.md:5-7`）。本輪新增 metadata inventory 與一份 in-memory redacted settings comparison，但沒有 pre-probe baseline，也未讀取加密 AI-key file 或其他 userData。Apple policy internals 仍未確認；這不妨礙有限的 path-context correlation，但不能據此宣稱已識別 macOS deny 的根因。

## 6. 實際運行結果
- 判定：部分通過
- 證據：本輪只讀取文件與去敏 evidence，核對兩份 evidence 的 schema、時間、欄位、mode 與 hash；未重新啟動 app，未讀取 userData 原始設定。Metadata evidence 記錄 scanner 本身沒有寫入或刪除檔案；settings comparison 記錄只解析一次且內容／秘密值未保存。觀察到 settings mtime 更新及目前多個 AI 欄位為 non-default，但沒有 baseline 供比較，故現有紀錄未證明也未排除兩次 probes 造成 side effect。

## 綜合判定
- 結論：有條件通過
- 可逐字引用的完整結論句：**結論：有條件通過；本輪 evidence 已正確區分 userData 檔案 mtime、目前欄位相對 source defaults 的狀態、缺少 pre-probe baseline 與未知 side effects，不能據此歸因 probe 改值；但 evidence 顯示 `model` 為 non-default 而 06／07／08 摘要未列出，且 06 的「探測時窗」應改寫為有明確起訖的 metadata scan window／時間重疊，因此修正摘要後此有限診斷可通過，早期 userData 副作用仍不得宣稱已排除。**
- 阻擋問題（若有）：在完成兩項紀錄校正前，06／07／08 對 comparison evidence 的摘要不完整：補列 `model` 為 non-default，並將「探測時窗更新」改為證據可支持的 metadata scan window／時間重疊描述。此為本輪文件結論的條件，不表示 path matrix 結果失效。round1 的固定 reviewer declaration 格式問題亦由主要代理處理；本輪不修改 round1。
- 剩餘風險：Apple sandbox extension 的 policy-level 根因未知。兩次早期 probe 使用預設 userData，mtime 更新可見但無 pre-probe baseline，故 settings 是否改變及其他 side effects 仍未知；不得回復／覆寫目前設定，也不得宣稱沒有副作用。metadata evidence 列出相對路徑與時間，comparison evidence 只保留去敏欄位狀態；未讀取加密 AI-key file 或其他 userData。
- 給主要開發代理的具體修正要求：同步修正 08、07、06 的 AI non-default 清單，補列 `model`；將時間描述精確限定為 metadata observation window（起點 03:45、掃描時間 05:47:58.643Z）及與 probe 時段的時間重疊，不作因果歸屬。保留「無 pre-probe baseline／side effects unknown」聲明；勿讀取或改寫 userData，勿修改 round1 報告。

## 審查代理聲明
- 本審查代理除建立本報告外，僅執行讀取、指令執行與驗證，未修改任何其他專案檔案。
- 本輪未讀取 app-default userData 原始設定、AI key file 或其他 userData 內容。
- 若上述聲明不實，本報告無效。
