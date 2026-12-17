# 專案功能設計

## 2026-10-29 FR-021 signed-canary keychain-profile runtime resolution boundary

signed-canary workflow 的 credential data flow 現在分成兩個 fail-closed 層次：readiness／formal gate 只判定固定非秘密 `APPLE_KEYCHAIN_PROFILE=osf-signed-canary` route 的 source contract；builder 前再由同一固定 profile 執行 read-only `xcrun notarytool history --keychain-profile "$APPLE_KEYCHAIN_PROFILE" --output-format json --no-progress`，只有 exit 0 才建立 run-scoped output directory 並進入 builder。probe 的 stdout／stderr 直接丟棄，不把 Apple response、submission history、credential material 或 raw diagnostics 寫入 checkout、artifact 或 log；非 0 exit 直接停止，沒有 unsigned／ad-hoc fallback。

此 probe 只驗證受控 runner 能以 profile 解析並完成 notary service history request，不代表 Developer ID identity、archive signing、submit／ticket validity、stapler、Gatekeeper、workflow 全程或 FR-021 acceptance；本機不執行該 probe、不建立或修改 keychain／secret。workflow 的兩個實際 submit 仍必須各自使用 `--keychain-profile`，並保留原有 run-scoped artifact／cleanup／privacy boundary。

## 2026-10-29 FR-021 external prerequisite readiness boundary

最新 authoritative read-only readiness recheck `docs/project-management/evidence/2026-10-29-fr-021-prerequisite-readiness-recheck-next2.json`（next1 immutable baseline 保留）確認 macOS arm64 required code-sign／notarytool toolchain 與 signed-canary source config 可用，但目前沒有 Developer ID identity（`validIdentityCount=0`）或完整 notarization credential；故只能維持 `blocked-external-signing-identity`，不得建立 signed／hardened candidate。audit validator 現以 derived-field consistency fail-closed，focused test 直接鎖定 next2 fixture；此 audit 只保存 boolean／分類／digest，未讀取或保存 identity name／hash、credential value、keychain 內容、raw command output 或絕對路徑，也不授權 keychain／OS network／sandbox policy 變更。

這項 recheck 另確認既有 `/usr/bin/sandbox-exec`、Ollama executable 與預裝 3B／1B model 仍存在；它們只支持既有 bounded local diagnostics。Seatbelt packaged renderer 的 `CHROMIUM_CHILD_SANDBOX_INIT_FAILED`、真正 full-egress control、signed／notarized UI 與 FR-021 overall 仍是未完成的外部／平台條件，不把 tool availability 誤寫成 acceptance pass。

## 2026-10-29 FR-021 live replay provenance v1 boundary

normal-loopback live verifier 的 acceptance evidence schema v5 在既有 runner-level `runnerProvenance` 之外新增 `replayProvenance`：以去敏 `git HEAD`、worktree status digest、verifier／shared provenance module／package manifest SHA-256、package version、normalized invocation template／scenario／model／DevTools port／timeout、platform／arch／Node／OS release，以及 renderer-ready 後重新讀取並 hash 的 candidate／review.js／Electron Framework bytes 建立可重算關聯。`loadedBytesObservation=renderer-ready-file-read` 只表示 renderer-ready 階段重新讀取檔案 bytes，要求與 pre-launch hashes 相等；它不等同 Electron memory-mapped bytes、runtime loader 或記憶體映射 introspection。source path、完整 raw command、環境 secret、token 與 child raw output 不保存；任何 source revision、hash、invocation 或 loaded artifact 欄位缺失時，live runner 以 `REPLAY_PROVENANCE_UNAVAILABLE` fail-closed。這只補 F-02 evidence provenance，不改產品 runtime、AI contract、Seatbelt policy、network boundary 或既有 immutable evidence。

## 2026-10-29 FR-021 signed canary post-build verification boundary

正式 signed canary 使用獨立 `electron-builder.signed-canary.mjs`，由 `lib/macos-signed-canary-build-config.mjs` 複製既有 build config 後只對 signed canary 注入 auto-discovery、`hardenedRuntime=true` 與 `gatekeeperAssess=true`；base `package.json` 的 `build.mac` 仍是明確 unsigned／development boundary。`audit:mac:signed-canary` 的 ready 必須同時滿足六個固定 code object 的 Developer ID authority、Team ID 一致、runtime 且非 ad-hoc、完整 entitlements plist、有效 stapler ticket 與正向 Gatekeeper notarized acceptance。任何 malformed／partial／generic status-0 output、dirty source provenance、異常 candidate metadata 或 inventory mismatch 都 fail-closed。這只建立 future candidate 的 post-build contract，不代表目前已有 identity、signed package、notarization、renderer／UI 或 FR-021 完成。

## 2026-10-29 FR-021 signed canary build gate boundary

正式 signed canary 建置現在有獨立的 `scripts/assert-macos-signed-canary-ready.mjs` gate 與 `electron:build:mac:signed-canary` 命令。gate 只在 macOS arm64 上核對 source config（含有效 `dmg／zip／dir` arm64 target）、required code-sign／notarytool availability、Developer ID Application identity 與單一路徑 notarization credential；其純 evaluation 以 `ready`、去敏 `reasons` 與 safe summary 回報，任何 absent／partial／ambiguous／malformed／非 Developer ID 狀態都在 builder 前 fail-closed。既有 unsigned／development build 命令不經此 gate，避免把目前本地 ad-hoc／未公證開發流程誤稱為正式 canary。

此 gate 的 `ready` 只表示可以開始另立隔離 signed／hardened packaging canary，不表示實際 signing、effective entitlements、notarization、Gatekeeper、renderer／UI／AI／Ollama／model／network acceptance 已通過；目前 `validIdentityCount=0`，所以 gate 預期阻擋。

## 2026-10-29 FR-021 signed canary／notarization prerequisite boundary

signed canary 前置預檢現在明確區分三種 notarization credential path：Apple ID／app-specific password／team ID、API key／key ID／issuer、或 keychain profile（keychain path optional）。只有單一 complete set 才標示 `notarizationCredentialReady=true`；absent、partial、multiple complete sets 或 complete+partial 組合均不代表可 notarize。預檢只保存 boolean presence／分類，不執行 `notarytool`。

audit11 `docs/project-management/evidence/2026-10-29-fr-021-signing-readiness-audit11.json` 顯示目前 credential status `absent`、source config ready，但 external Developer ID identity 仍為 0，故 `formalSigningReady=false` 且不建立 signed candidate；audit10／audit9／audit8 保留為前輪 immutable 原件。所有 nested leaf schema 與 generic path leakage 均由 validator fail-closed；effective entitlements、實際簽章／公證與 renderer acceptance 仍須在 identity 取得後另立隔離 canary；本預檢不等同 FR-021 完成。

## 2026-10-29 FR-021 formal packaging source configuration boundary

正式 packaging source path 不再以 `identity: null` 強制跳過簽章；package config 省略 identity，讓 electron-builder 使用 keychain auto-discovery 或外部 `CSC_NAME`，並明確要求 `hardenedRuntime=true`／`gatekeeperAssess=true`。這只是把未來正式 identity 的 source seam 準備好，不是目前已有 identity 或已完成 signed package。

audit7 `docs/project-management/evidence/2026-10-29-fr-021-signing-readiness-audit7.json` 以去敏、source-revision-bound、exclusive evidence 核對 `identityConfiguration=auto-discovery`、`sourceConfigReady=true`、required toolchain／existing evidence／audit script／focused test provenance／privacy gate 均通過；本機 `validIdentityCount=0`，故仍以 `blocked-external-signing-identity` fail-closed 停止，不建立 candidate 或 renderer replay。explicit `identity: null` 與 ad-hoc `identity: "-"` 均由 focused classifier 判為不可用的 formal source path。audit6 保留為 round1 finding 前原件。

## 2026-10-29 FR-021 formal signing／hardened-runtime readiness boundary

正式 signed／hardened packaging 是 packaged renderer 診斷的前置條件，但 readiness audit 不等於 renderer acceptance。audit5 只讀核對 required code-sign toolchain、Developer ID identity availability、source macOS config 與既有 immutable evidence；目前工具鏈可用，但 valid identity 為 0、source `identity` 未設定且 hardened runtime／Gatekeeper assess 未開啟，因此 decision 為 `blocked-external-signing-identity`。

readiness evidence 必須保存 source script／package／git revision digest、去敏工具／identity 摘要與明確 false scope；existing evidence 只接受固定檔案與完整 scope key allowlist，unknown／敏感欄位、錯誤型別或 digest mismatch 均 fail-closed。不得保存 raw command output、絕對路徑、identity name／hash、憑證、token 或 secret。identity probe failure、malformed output、既有 evidence 污染與 required tool 缺失均須 fail-closed，不能被歸類為「無 identity」。此 audit 不修改 keychain、candidate、sandbox、network policy 或 formal acceptance argv，也不代表 FR-021 完成。

## 2026-10-29 FR-021 ad-hoc runtime code-sign diagnostic boundary

隔離副本以 ad-hoc `codesign --options runtime` 形成 `0x10002(adhoc,runtime)` CodeDirectory flag，並由 audit2 的 required-runtime gate 逐一 fail-closed 核對；這證明本機即使沒有 Team ID／entitlement 仍可建立可觀察的 runtime-flag 對照。但新候選的 `--single-process`／`--no-zygote` bounded startup probe 都沒有 local page／CDP，不能把 ad-hoc runtime flag 視為正式 signed／hardened package 或 UI workaround。

此 diagnostic 仍要求 outer loopback-only boundary、renderer sandbox、child／temporary cleanup 與 immutable evidence；`systemNetworkDisabled=false`、未執行完整 UI／AI flow。任何後續 signed package 仍需正規 identity／entitlement，不能由本輪結果推導 root cause 或 FR-021 acceptance。

## 2026-10-29 FR-021 hardened-runtime packaging canary boundary

隔離 canary 以 CLI 要求 `mac.hardenedRuntime=true` 建置新 macOS arm64 directory candidate，但因 source `identity: null`，electron-builder 跳過 code signing；read-only audit 仍看到全 ad-hoc、無 Team ID／entitlement。此結果只證明目前環境沒有產生有效 signed／hardened identity 對照，不能把 CLI request 當成 effective runtime setting，也不觸發 renderer replay。

若後續要取得有效對照，必須提供正規 signing identity／entitlement 的隔離 packaging 路徑；目前只讀 `security find-identity -v -p codesigning` 為 0 valid identities。新 candidate／evidence 仍須保留 renderer sandbox、network deny、cleanup 與 provenance gate；不修改 current candidate、不把 dependency download 誤稱為 app network、也不使用 sandbox-disabling flags。

## 2026-10-28 FR-021 packaged security identity boundary

packaged Electron 的 nested renderer acceptance 必須保留 Chromium renderer sandbox，並以可追溯的正式 packaging identity／entitlement／runtime 設定取得候選證據。對目前 macOS arm64 candidate 的 read-only audit3 顯示主 app、Framework 與 4 個 helper 均為可驗證的 ad-hoc code object，沒有 Team ID 或 entitlement，且 helper inventory 完整；source config 亦未開啟 hardened runtime。這是需要另立 packaging canary 的邊界訊號，不是已證實的 runtime root cause。

任何後續 packaging 實驗都必須輸出新的、不可覆寫的 candidate 與 evidence，保留 renderer sandbox、外部 network deny、process／temporary cleanup 與 provenance gate；不得修改現有 candidate 來取得結果，不得使用 `--no-sandbox`、`ELECTRON_DISABLE_SANDBOX` 或等價放寬。audit 本身不代表 local page、CDP、UI／AI flow 或 FR-021 acceptance 已通過。

## 2026-10-28 FR-021 Chromium nested sandbox process-composition boundary

FR-021 的 packaged UI offline acceptance 必須同時滿足 renderer 可操作、loopback-only isolation、模型不下載、cleanup 與 evidence provenance；local page 出現不等於 renderer sandbox／DevTools 可用。本階段只做 startup-only boundary diagnosis：`--single-process` 與 `--no-zygote` 均不得成為正式 acceptance workaround，因為前者仍在 `SIGTRAP` 前沒有 CDP response，後者雖發布 local page 仍無 `Runtime.evaluate` response 並以 `SIGTRAP` 結束。

目前 synthetic Seatbelt canary 證明 restrictive parent 與 Chromium-like network-service child profile shape 的組合可在 child policy compilation／permission boundary 失敗；explicit TCP／UDP allowances 不足以證明 exact generated Chromium profile 或唯一 root cause。若要解除 blocker，仍需保留 renderer sandbox security、外部 network deny 與 process cleanup，並取得可操作 packaged UI 的新 evidence；不得以 `--no-sandbox`、`ELECTRON_DISABLE_SANDBOX`、放寬 outer profile 或單純 local page 取代該條件。

## 2026-10-19 BUG-049 校閱短／窄視窗

保留側欄＋左影片／右字幕的布局。workspace採扣除gap後的可收縮fr欄，1280以下改46／54比例並讓播放／字幕工具列換行，避免子欄min-content撐出viewport。主grid固定viewport高度、row minmax(0,1fr)；側欄、viewer與右stage各自允許垂直捲動。viewer以max-content rows保留影片／按鈕的真實高度，不壓縮track造成影片覆蓋播放鍵；右stage保留至少180px字幕區並容許展開AI內容向下捲動。焦點及scrollIntoView不得捲走頁面header。所有變更局限review selectors，不改資料、轉錄或發布流程。

## 2026-10-19 FR-027 renderer 可用性修正

發布 dialog 以 header／可捲動 body／footer 三列呈現，沿用 review-button 與既有色彩；設定說明可收合。錯誤獨立於進度，直到下一次使用者操作才清除；generation／revision 忽略關閉或操作前的舊輪詢。頻道或影片／字幕清單變更取消外送同意；上傳中鎖定欄位，部分成功只提供字幕重試。入口在 module 完成綁定後啟用，關閉恢復焦點。頂列 min-width 與 grid minmax 修正支援 1100 寬度；1024 僅壓力案，不擴大支援承諾。不修改 OAuth／上傳後端。

## 系統邊界

### FR-027 YouTube 私人上傳

官方 `@googleapis/youtube` 與 `google-auth-library` 在 Electron 主行程執行；窄 IPC 僅接受固定操作及 job ID／輸出 basename／影片描述。Desktop OAuth client JSON 由原生 picker 匯入，client 與 tokens 存在獨立 `youtube-oauth.safe`（safeStorage、0600、原子置換）。系統瀏覽器使用 127.0.0.1 ephemeral callback、state／PKCE、有界等待；scope 使用可涵蓋影片與字幕的 youtube.force-ssl。Renderer 只取得頻道、檔案清單與去敏工作狀態。

上傳只讀既有 job/output/*.mp4 及 job/review-output/reviewed.srt，realpath 拒絕越界／symlink，開始時建立固定 snapshot。videos.insert 明確 private／notifySubscribers=false，之後 captions.insert；保存 videoId 後才上傳字幕，任何重試只針對既有影片字幕，未知影片結果不得自動重傳。取消中止網路與 stream，但遠端可能已收到資料，UI 必須揭露；重啟把非終態標示 interrupted。工作狀態不含 token、OAuth code、session URI、原始 API error。以頻道 ID 綁定工作，切換帳號不得誤用舊 videoId。第一版不宣稱重啟續傳或 processing 完成，字幕 insert 回應與 serving 狀態分開。

字幕 snapshot 以 SHA-256 固定，重試前驗證，避免把修改後的字幕誤稱為原字幕；影片 snapshot 複製前後核對 size／mtime。尚未呼叫 videos.insert 的失敗工作可由使用者清除 app-owned snapshot 與紀錄；一旦 videoAttempted=true，即使無 videoId 也不得清除後自動重傳。專案根目錄跟隨保存的 projectFolder，工作開始後固定根目錄，避免設定切換造成紀錄錯置。

官方契約（2026-10-16 查證）：[videos.insert](https://developers.google.com/youtube/data/reference/rest/v3/videos/insert)、[captions.insert](https://developers.google.com/youtube/data/reference/rest/v3/captions/insert)、[Desktop OAuth](https://developers.google.com/youtube/data/guides/auth/installed-apps)、[官方 Node client](https://github.com/googleapis/google-api-nodejs-client)。第一版 SDK 串流 media upload 未實作 resumable protocol，不把串流誤稱為可續傳。

```text
Electron 主行程
  ├─ 啟動與預檢本機 Node server
  ├─ 視窗、選單、檔案與 OS 整合
  └─ 使用者資料目錄與 bundled resources

瀏覽器 UI（public/） ←HTTP→ server.mjs
  ├─ 專案／任務／校閱／修剪
  ├─ 媒體與字幕 API
  ├─ FFmpeg / FFprobe / Whisper.cpp
  └─ 選用 AI adapters（lib/ai/）→ loopback 本機 LLM 或使用者設定的雲端服務
```

### FR-027 round1 修正：生命週期與來源錯誤

main 在任何 Google 呼叫前經具本機 API token 的 POST `youtube-publish-lease` 取得 server lease；server 在同一事件迴圈以 canonical job root 仲裁 lease 與 DELETE，active publish 的刪除為 409。釋放使用不可預測 leaseId，且不依賴當下 projectFolder；工作 finally（含 stream 結束與 snapshot 清理）後才釋放。初次工作紀錄使用 exclusive-create 並在 lease 內重讀 durable state。若 lease 取得／釋放回應遺失，採 fail-closed，可能需重啟 app 解除殘留鎖定，不會自動重傳影片。

publisher persist 不建立缺失的 job root；只在 config/youtube-publish-history/ 以 root 的 SHA-256 作檔名保存去敏發布紀錄，供專案被外部移除後保留 videoId／未知結果。外部移除後本機 persist 失敗即停止後續字幕；不重建專案。此 history 不含路徑或 credentials，移除本機 OAuth 不會刪除發布紀錄。

`media-stream.mjs` 在交付官方 SDK 前接管 source error／AbortSignal，來源錯誤中止 transport、收斂為受控工作失敗並等待來源關閉；有界觀察 SDK Promise，避免 multipart pipe 來源錯誤逸出。UI 直接以 textContent 顯示 videoId／captionId／captionStatus，syncing 不等於 serving。source UI verifier 以自身新 profile 的 DevToolsActivePort 選取 debugger，避免固定 port 誤用其他 app。

## 主要模組

| 模組 | 主要檔案 | 責任 |
|---|---|---|
| Electron shell | `electron/main.mjs`、`preload.*` | 啟動、預檢、視窗、選單、資料路徑與本機服務生命週期 |
| 本機 API | `server.mjs` | HTTP API、任務狀態、檔案驗證、媒體／字幕工作協調 |
| 首頁／任務 | `public/index.html`、`public/app.js` | 建立、匯入、任務管理、健康狀態 |
| 修剪 | `public/trim.*`、`lib/media-edit.mjs` | In/Out、有效媒體、非破壞輸出與時間重算 |
| 校閱 | `public/review.*`、`public/bilingual-subtitles.mjs` | 播放同步、原文／譯文個別編輯、時間編輯、狀態、排列預覽、樣式與輸出 |
| 字幕時間軸 | `lib/subtitle-timeline.mjs` | cue 時間計算與邊界處理 |
| AI provider | `lib/ai/providers.mjs`、`openai-compatible.mjs`、`anthropic.mjs`、`local-ai.mjs` | 供應商差異、loopback 安全分類、本機服務探測、HTTP、逾時、取消與錯誤正規化 |
| AI optimizer | `lib/ai/subtitle-optimizer.mjs` | Prompt、批次、回應驗證、建議、重試、checkpoint |
| AI languages | `lib/ai/languages.mjs` | BCP 47 驗證、標準化、常用語言名稱與不可注入的 Prompt 指令 |
| AI settings migration | `server.mjs`、`scripts/test-core.mjs` | 載入設定時檢查 provider 與 Base URL／model 一致性；只遷移可辨識的 legacy Gemini／OpenAI-compatible 混用值 |
| 打包／runtime | `package.json`、`scripts/*runtime*`、`after-pack.cjs` | 固定 runtime、manifest、hash、平台封裝與驗證 |

### 2026-09-29 報告參考優化邊界

首頁任務狀態使用前端遞迴 `setTimeout` 輪詢；每次請求完成後才排程下一次，避免長時間請求重疊。狀態或進度有變化時回到 1 秒，無變化或網路／HTTP 失敗時以 1.5／1.75 倍退避，最高 10 秒；頁面轉為隱藏時立即停止既有 timer，恢復可見時重新啟動輪詢。任務進入 `completed`、`failed`、`cancelled` 或 `needs-action` 時停止。切換任務、載入專案或取消任務會增加 generation，忽略舊任務晚到的回應；取消若尚未進入終態則繼續追蹤至終態。

`server.mjs` 的 `saveStatus()` 是任務列表快取失效的單一入口；任務狀態寫入成功後立即清除 `jobsListCache`。API catch 仍可保留短的使用者可採取訊息，但所有 JSON error payload 會經過集中安全邊界：`development`／`test` 保留最多 200 字診斷，其他環境遮罩內部路徑、stack、ENOENT／權限與 ffprobe／spawn 細節，必要時回傳固定 fallback；詳細錯誤仍寫入 server log。暫存檔清理對預期的 `ENOENT` 保持靜默，其他失敗才記錄警告。

首頁與校閱頁的檔案大小格式共用 `formatFileSize()`；校閱 cue 的時間碼與數值 attribute 在形成 HTML 時先經 `escapeHtml()`，字幕原文／譯文仍以 textarea 的轉義內容呈現。此輪不改任務／字幕資料格式、不引入 SSE／WebSocket，也不拆分既有 `server.mjs`。

## 主要資料

- `jobs/<job-id>/`：輸入、草稿、校閱結果、輸出、manifest 與任務狀態。
- `config/`：一般設定、規則、Prompt、術語與 AI checkpoint。
- secrets：與一般設定分離，檔案權限限制；API 僅回傳是否存在，不回傳原文。
- `.osfp`：專案檔；不得假設來源影音永遠位於相同絕對路徑。

## 核心流程

### 離線字幕流程

匯入影音 → FFprobe →（選用）修剪 → Whisper.cpp → 規則處理 → 人工校閱 → SRT/VTT／硬字幕／軟字幕。

### FR-028 ECMX 分頁索引與分頁字幕匯出（v0.60.0 實作）

目標流程：使用者在校閱頁選取 ECMX 的 `config.js` → 後端安全解析並預覽頁索引 → 使用者確認媒體來源、頁界與時間基準 → 從最新保存的校閱 cue 產生逐頁 SRT → 將檔案及 manifest 寫入 `jobs/<job-id>/review-output/page-subtitles/exports/<export-id>/`。主 SRT 與既有轉錄資料保持不變。第一版輸出目錄中的個別檔案與可下載連結，不引入 ZIP 相依套件；支援手動匯入第三方軟體，不提供外部軟體 API 整合。

**模組責任與資料格式**

- 新增純函式 `lib/ecmx-page-index.mjs`：接受有界大小的 UTF-8 `config.js`，只允許單一 `var config = <JSON object>` 資料形式；拒絕額外 JavaScript、重複賦值、無法解析的尾隨內容及非預期結構，不呼叫 `eval`、`Function` 或載入原始頁面。解析 `index[]` 時保留順序、`title`、`indent`，將非負 `time` 從毫秒換算為秒；負時間的 attachment 類項目不形成頁界。時間點必須嚴格遞增、位於影片有效範圍且至少有一個可計時索引。
- ECMX 頁界一律先以原始未修剪影片時間軸正規化。以任務原始影片 probe 時長作最後區間端點，與 `config.duration` 比較時也使用原始影片時長；不可拿修剪後校閱影片時長驗證原始 `config.js`。差異時顯示兩者並要求確認。標準原始頁區間為 `[start, end)`，每頁起點為該筆時間索引，結尾為下一筆有效索引。匯入時以串流方式計算當前 job 原始影片的 SHA-256，和分頁中繼資料一同存入 `review-output/page-index.json`；預覽／匯出前重新驗證原始影片 SHA-256，若來源不同即拒絕並要求重匯索引。索引檔記錄正規化時間、頁名、媒體 SHA-256 與格式版本，不保存原始 JavaScript。
- 若 job 有單區間 trim plan `[in, out)`，只在產生輸出頁區間時將原始頁區間與 trim 範圍取交集並扣除 `in` 一次；字幕 cue 已按既有修剪流程移至目前校閱影片時間軸，不可再次扣除。原始頁界持續保存；trim 變更／還原時從原始頁界重新推導，不累加偏移。「影片時間軸」保留目前校閱影片時間碼（未修剪時等同來源影片時間）；「分頁從零開始」扣除映射後頁面起點。
- 新增純函式 `lib/page-subtitle-split.mjs`（或擴充 `lib/subtitle-timeline.mjs`）：輸入映射到目前校閱影片時間軸的頁區間與雙語 cue，依時間交集建立頁面 cue。跨界 cue 的時間裁切至頁界、文字原樣保留，輸出清單標示其頁碼及數量；不自動拆句，不修改主 cue。使用 `public/bilingual-subtitles.mjs` 的格式慣例序列化，逐頁重編 SRT cue 序號。修剪後保存的校閱 cue 需記錄其時間基準；還原原片時若資料來自目前修剪 plan，將 cue 時間加回 trim-in，並更新 SRT、雙語資料及 manifest，避免原頁界搭配修剪相對時間。
- `public/review.html`／`public/review.js` 新增分頁索引載入、頁界／cue 數預覽、時間基準選擇與匯出狀態；若有未保存字幕，先完成保存再匯出。預設選擇「影片時間軸」：未修剪時等於原始來源影片時間，修剪時使用映射後的目前校閱影片時間；另提供「分頁從零開始」。在一般瀏覽器提供逐檔下載；Electron 可開啟僅含已完成匯出的資料夾。
- `server.mjs` 負責以既有本機 API token 保護索引保存與匯出端點，並將輸出限制於當前 job 的 app-owned 路徑。共用 multipart parser 的檔案數、欄位數與大小上限須以數值傳給 Busboy，不可與解析後的 `files`／`fields` map 共用變數名。每輪匯出先寫入私有 staging 目錄 `.staging/<export-id>.partial/`，其中包含逐頁 SRT 與 manifest；全部寫入及驗證成功後，於同一檔案系統原子 rename 至 `exports/<export-id>/`，再回傳成功與檔案清單。任何寫入、驗證或 rename 失敗都清除該輪 partial 目錄，保留既有完成版匯出，不覆寫、不混合前一輪檔案。服務重新啟動時清理前一個服務實例留下的 staging partial；若清理失敗，API 與 UI 仍只列出 `exports/` 內具有效 completed manifest 的目錄，Electron 只開啟 `exports/`。每次 manifest 內容包含頁序、頁名、時間區間、時間模式、cue 數與跨界 cue 數，不包含絕對路徑或影片內容。無 cue 頁只在 manifest／UI 明示，不產生空白 SRT。
- 分頁索引只保存於 job 自己的 `review-output/page-index.json` 並綁定原始影片 SHA-256，不加入 `.osfp`。現有 `.osfp` 以 `jobId` 參照同機既有 job；能找到同一 job 時沿用其頁索引，找不到對應 job 時不得把不具來源綁定的頁界套用到新 job，須重新匯入 `config.js`。校閱頁另行載入的暫存影片只作預覽，不改變 job 原始媒體或匯出時間軸。

**時間軸與錯誤處理**

原始頁界與來源影片 SHA-256 一起持久化；匯出先核對來源未變，再把頁界映射至目前校閱影片時間軸。若有單區間修剪，映射為 `intersection(pageRange, [in,out)) - in`，只做一次；修剪範圍以外的頁面不產生 SRT，部分相交頁依相交區間輸出。「影片時間軸」未修剪時等於原始來源影片時間，修剪時保留映射後的目前校閱影片時間；「分頁從零開始」再扣除映射後頁起點。cue 只有在交集長度大於零時輸出；每個跨界 cue 可在相鄰頁各出現一次，時間碼分別裁切，文字不變。設定無效、媒體時長未知、SHA-256 不符、頁界超出原始或有效媒體、輸出路徑失敗或 cue 驗證不符時停止匯出並顯示可採取行動的錯誤。各次匯出使用獨立版本目錄：寫入前不碰既有匯出，寫入或驗證失敗只清理本輪 `.partial`，已完成匯出保持完整；服務重啟清理前一實例遺留 partial，清理失敗時仍不列出 staging 內容。全部 SRT 與 manifest 驗證且原子 rename 成功後才回報完成。

**實作階段與驗證計畫**

1. 核心資料層：實作安全 `config.js` parser、頁區間正規化及雙語 cue splitter；加入單元測試，固定樣本索引預期區間 `0–6.699`、`6.699–15.699`、`15.699–30.299`、`30.299–mediaDuration`。
2. 本機 API 與校閱 UI：新增索引保存、預覽、匯出與檔案讀取路由；輸出檔名安全化且帶索引序號；回歸舊專案、未保存狀態、重複匯出與失敗清理。
3. 驗收與 closeout：測試 malformed／含額外 JS／過大設定、負時間索引、非遞增／重複／越界時間、零字幕頁、邊界相等 cue、跨頁 cue、雙語排列、兩種時間模式、原始／修剪／還原影片時間映射、舊 `.osfp`、來源 SHA-256 mismatch、改選暫存預覽影片、路徑隔離及重播匯出。輸出契約須逐一驗證 UTF-8 解碼、合法 SRT 區塊、cue 序號逐頁重編、時間有效且落於輸出頁界、雙語排列符合設定、無 cue 頁只在 manifest／UI 顯示。檔名測試涵蓋 `../`、兩種路徑分隔符、控制字元、空標題、`.`／`..`、平台保留名稱、重複標題與 Unicode NFC 後同名；在 SRT 寫入、manifest 寫入及最終 rename 各自注入失敗，確認 `.partial` 清理且之前完成的匯出不變。模擬服務在 partial 寫入中被終止後重新啟動，確認殘留 staging 被清理或隱藏、API／UI 僅列出成功完成的匯出，舊完成版仍可用。以真實 ECMX 樣本核對原始影片 probe 與宣告時長。第三方匯入實測需先確認目標軟體及其接受的時間基準。

目前版本不解包任意 ECMX／ZIP、不執行其播放器程式、不用 OCR 推測頁界、不自動辨識或改寫跨頁句子，也不直接控制第三方軟體匯入流程。第三方軟體匯入需使用者手動操作；相容性須依指定軟體另行實測。

### Whisper 多模型模式（FR-022）

離線轉錄使用固定白名單模型設定：`tiny`（快速，既有預設）、`base`（平衡）與 `small`（精準）。任務設定保存 `modelName` 的正規化值；空值與舊任務維持 `tiny` 相容。後端只接受白名單值，依目前平台 runtime manifest 解析對應模型檔，不接受使用者提供的任意路徑。模型檔存在性、最小大小與 manifest SHA-256 必須先通過，否則任務以可採取行動的錯誤失敗，不產生假成功字幕。

三個模型共用既有 whisper.cpp CLI、SRT／JSON 輸出、quality metadata 容錯解析、取消與 Metal→CPU fallback。正式安裝包只內建 tiny；Base／Small 缺失時，UI 在首次選擇或提交任務前提供官方固定來源下載確認，也保留手動匯入／下載說明。下載來源使用 pinned revision、固定檔名、預期大小與 SHA-256，寫入 Electron `userData` 下的可寫入模型快取，不覆寫安裝包內建檔案；下載先寫暫存檔，校驗成功後原子置換，取消或失敗清理暫存檔。模型狀態由 server API 回報 `missing`／`downloading`／`cancelled`／`installed`／`failed`；缺失或驗證失敗不得建立或啟動 ASR 任務。測試使用 deterministic mock runner 模擬三模型輸出，並以本機 HTTP fixture 驗證下載成功／取消／失敗／校驗與狀態契約，不把 mock 結果宣稱為實際模型品質或跨平台實機驗收。

macOS arm64 的第一次 Whisper.cpp 執行預設使用 Metal；child process 若回報明確的非零整數 exit code，或由 `SIGSEGV` 等非空 termination signal 結束，server 會記錄 `Metal exit <code>` 或 `Metal signal <name>`、刪除該次 partial SRT／JSON，並只以 `--no-gpu` 進行一次 CPU retry。exit 0、缺少有效 exit／signal 資訊、已在 CPU retry、其他平台或架構不進入此 fallback；CPU retry 再失敗時不會遞迴第三次，會先刪除固定 `whisper-cpp-output.srt`／`.json` 與該次 quality metadata，再讓任務維持 failed 並保存 CPU exit／signal reason。acceptance probe 同時辨識非零 exit 與 termination signal marker，不把正常 Metal 完成或只有單一 marker 的執行誤判為 fallback。

CPU retry child 已啟動時收到取消，沿用 Whisper.cpp 的取消生命週期：先進入 `running/cancelling`，等待 child 關閉後清除暫存音訊、固定 partial SRT／JSON 與 quality metadata，最後進入 `cancelled`；非 ASR 工作檔保留，不啟動第三個 child。Metal 失敗 callback 內清理與 CPU 啟動是同一事件迴圈中的同步路徑，外部 API 無法插入該 callback 內的毫秒窗口；目前 deterministic 整合證據只覆蓋 CPU child 已就緒後的取消。

production-mode hybrid acceptance 使用只對首次 Metal 嘗試注入 exit 139／partial outputs 的隔離工具 wrapper，CPU retry 則以產品原有 `--no-gpu` flags 委派真實 bundled `whisper-cli`／Tiny；透過兩次 invocation、CPU child exit、輸出與清理確認非測試模式 server 控制流和實際 CPU runtime 可銜接。驗收 evidence 同時記錄可重播命令及 macOS arm64／本機子程序與 loopback 權限前提（`docs/project-management/evidence/2026-09-18-whisper-hybrid-fallback-replay.json`）。此工具只用於本機驗收，不放入產品 runtime，也不代表 bundled Metal 自身曾在同次 run 崩潰；真實 Metal failure→CPU 門檻維持未完成。

hybrid bundled CPU 取消探針沿用上述 production server 與隔離 wrapper，但輸入改為本機合成 60 秒 WAV；wrapper 在真實 bundled CPU child 的 spawn 事件寫 ready marker，探針確認任務仍 running／CPU 後才注入固定 partial SRT／JSON、quality metadata 與非 ASR edit plan 哨兵並呼叫取消 API。wrapper 轉送 SIGTERM，記錄真實 child 的 close signal，短暫延後自身 exit 以觀察 `running/cancelling`；server 在 wrapper close 後才轉 `cancelled` 並清理 ASR 哨兵，保留 edit plan。探針 server 另以獨立 process group 啟動：取消 API／等待失敗時先嘗試 API 取消，再以 SIGTERM、有界等待、必要時 SIGKILL 回收整組程序；確認 group 消失後才刪隔離暫存，若無法確認則保留暫存並將 cleanup failure 寫入 evidence。`--simulate-cancel-api-loss` 會在 CPU spawn 後故意跳過 API，驗證失敗收尾，預期 probe 本身 exit 1、但 `expectedFaultSafelyHandled=true`。此驗收只證明 wrapper 轉送訊號路徑中的 bundled CPU 取消；probe 注入的 partial 檔不是 CLI 自行產生，也不證明 server 直接向 bundled CLI 發訊號或 bundled Metal 自身 crash。正常與故障注入證據分別為 `docs/project-management/evidence/2026-09-18-whisper-bundled-cpu-cancel-final.json`、`docs/project-management/evidence/2026-09-18-whisper-bundled-cpu-cancel-api-loss-final.json`；round2 獨立複審通過。

Small 過長 cue 正規化（BUG-024）：Small 的 Whisper SRT 在寫入 `draft.srt` 前使用同一個 sanitizer 將超過 20 字元的行換成最多兩行；完整 cue 超過 40 字元時，優先依標點／空白拆成多個連續 cue，再依各片段字數比例分配原始時間區間。文字不截斷、不摘要，跨行／跨 cue 的英文分隔空白保留為格式分隔；每個新 cue 必須維持嚴格遞增時間碼。若原始時間不足以安全分配，保留單一 cue、最多兩行並留下可追蹤計數，不製造零長度字幕；此極端情況允許第二行超過 20 字元，以避免拆斷英文單字。Tiny／Base 與既有呼叫預設不啟用此政策。拆分來源 cue 不附原始 JSON segment 的不精確對應，但未拆分 cue 仍保留可取得的 engine metadata；拆分 cue 由校閱頁既有 rule-score 重新判讀。

### Whisper 高階模型下載資料流（FR-023）

首頁模型管理與任務表單共用 `/api/whisper-models` 狀態；選擇未安裝的 Base／Small 時，前端顯示模型大小、來源與「下載並安裝」確認。POST `/api/whisper-models/:model/download` 只啟動固定白名單下載，GET 同一路徑回傳進度，DELETE 同一路徑以 AbortController 中止背景下載；任務提交前再次查詢狀態，避免健康檢查快取過期造成缺檔任務。伺服器不接受任意 URL，下載 response 需通過 HTTP 成功、大小上限／預期大小與 SHA-256，並以暫存檔完成後 rename；取消、HTTP、超時、內容長度或 hash 錯誤均回報可採取行動訊息並刪除暫存檔。

### Breeze ASR 25 實驗性轉錄（FR-024）

Breeze ASR 25 是獨立的 ASR 引擎選項，不加入 Whisper.cpp `tiny`／`base`／`small` 模型白名單，也不把 Breeze ASR 26 台語模型混入一般繁中流程。首頁選擇 Breeze 後停用 Whisper.cpp 模型欄位，改查詢 `/api/breeze-asr`；未安裝時共用模型下載對話框，但下載端點固定為 `/api/breeze-asr/download`，不接受前端 URL、檔名、大小或 hash。

模型來源固定為 MediaTek Research 官方 Hugging Face revision `cffe7ccb404d025296a00758d0a33468bec3a9d0` 下的 patched Whisper checkpoint，檔名 `breeze-asr-25.pt`、大小 3,087,008,569 bytes、SHA-256 `9c94a3554ff4f0de83494e2ed7ba5826efa74bd87955c034b4d0fd681746b690`。下載沿用暫存檔、串流 hash、大小上限、取消、Windows 原子置換與失敗清理契約，存入 Electron `userData` 模型快取，不寫入 repo 或安裝目錄。

執行路徑使用外部 Python 與 MediaTek 官方 patched Whisper CLI；健康檢查不是只驗證 `import whisper`，而是執行能力探針確認 `whisper.available_models()` 包含 `breeze-asr-25`。模型與 runtime 任一缺失時，任務在音訊推論前進入可採取行動的失敗／等待狀態，不允許 patched CLI 自行從未固定的 `main` 下載。模型有效時以 `python -m whisper <audio> --model breeze-asr-25 --model_dir <cache>` 執行，沿用 16 kHz 音訊、CPU／CUDA、beam preset、取消、SRT 清理與後續規則／人工校閱。由於本輪不封裝 Python、PyTorch 或 patched Whisper，UI 必須明示這是需另裝官方 runtime 的實驗功能；Whisper.cpp 仍為預設與可回復路徑。

首次選取 Breeze 時，UI 立即查詢模型與 runtime；模型缺件會開啟固定官方模型下載對話框，下載完成且驗證成功後若 runtime 缺件則接續開啟安裝指引。使用者取消下載或切回 Whisper.cpp 都不會建立 Breeze 任務。runtime 缺件時，UI 提供可操作的官方安裝指引：使用 `git clone --recurse-submodules` 取得 patched Whisper submodule，將 venv 放在使用者家目錄，並分別提供本專案開發版與 macOS／Windows 預設安裝版的啟動命令。指引不會在 App 內執行 clone、pip 或任意 shell；使用者完成外部安裝並以同一 process environment 設定 `BREEZE_ASR_PYTHON` 後，可按「重新檢查 runtime」。選擇器使用一般產品名稱，experimental／效能與品質限制留在說明與發布文件中。

runtime 探測與首頁健康狀態（BUG-022）

未設定 `BREEZE_ASR_PYTHON` 時，Breeze runtime 探針會依平台尋找使用者家目錄的標準路徑：macOS／Linux 為 `$HOME/Breeze-ASR-25/.venv/bin/python`，Windows 優先 `%USERPROFILE%\\Breeze-ASR-25\\.venv\\Scripts\\python.exe`。外部 patched venv 優先於一般 bundled Python，避免把未安裝 patched Whisper 的通用 Python 誤判為 Breeze runtime；明確設定的 `BREEZE_ASR_PYTHON` 仍具有最高優先權。首頁健康檢查成功後同步更新 FFmpeg、ASR、Whisper 與 GPU 狀態卡片；Breeze 模型存在但 runtime 探針失敗時仍顯示可採取行動的缺件指引，不自動安裝或執行第三方命令。

### Breeze 效能透明化與首次選擇提醒（FR-025）

`/api/breeze-asr` 同步回傳 `performanceReference`，內容包含需求方提供的單一 MacBook Air M3／8 GB 觀察、1 小時 46 分影片約 6 小時（約 `3.4×`）的固定數值、日期與「未保存 profiler／原始音訊」範圍。前端只在選取器外的獨立提示欄位顯示此提醒，不把 experimental 或效能警語混入 `Breeze ASR 25` 產品名稱；提示同時提供切回內建 Whisper.cpp 的建議。此資料是風險揭露與決策輔助，不參與任務排程、不自動改變效能 preset，也不取代真實 runtime／品質／跨平台效能驗收。

### AI 優化流程

AI 狀態輪詢另以 generation 隔離：每次 `setAiRunning` 遞增 token；poll 在 timer 與 GET 完成後檢查是否仍屬目前 generation，舊 running／cancelled／failed／completed 回應不改寫新續跑的控制或 Session。此 UI token 不改 server checkpoint／Session 格式。

相同 ownership 檢查亦涵蓋 restore GET 的成功／失敗、啟動 POST 及舊 poll 的 rejected request；已被新任務取代的取消／還原不得顯示舊狀態或停止新任務。目前任務自身的 POST／poll 失敗仍顯示錯誤及可重試控制。回應上限按實際 byte 計數，不以 UTF-16 字元長度代替。

2026-10-01 取消控制修補：成功 cancel POST 後停止舊 polling 狀態，再以既有狀態還原流程讀取 server 終態／retryable 並更新恢復按鈕；不得依賴可能晚到的 pre-cancel running 回應。零 checkpoint 不顯示恢復、取消 API 拒絕維持原 running 控制；checkpoint 與來源字幕格式不變。macOS UI acceptance runner 新增 opt-in `OSF_OLLAMA_UI_SCENARIO=cancel-resume`，六段合成字幕／batchSize 1，以實際取消、page time-origin 變化的重載、UI 續跑及 checkpoint／Session／hash 證據驗證；預設兩段完成流程保留。DevTools target selector 跳過 file:// splash，只連既有 local HTTP 與 exact-port WebSocket whitelist。

2026-10-29 app-restart resume acceptance extension：`OSF_OLLAMA_UI_SCENARIO=cancel-resume-restart` 沿用六段／batchSize 1 fixture，先保存 cancel POST 的 status／`ok`／`cancelled`，再以同一 temporary userData／job root 結束第一個 Electron process group、確認 app server port 關閉，重新啟動同一 candidate／DevTools port，重新載入 review page 並核對同一 Session／checkpoint／page time-origin change，最後由 UI 續跑。runner 只保存去敏布林／數字與既有 hash／cleanup projection，不保存 token、raw output 或 absolute path；這是 normal loopback lifecycle evidence，不是 Seatbelt offline 或全機斷網證據。

驗收可另外設定 `OSF_OLLAMA_UI_ISOLATED_DAEMON=1`：建立自有 loopback Ollama process group／HOME／port，以預裝 store 與固定 context 4096、no-cloud／no-prune 執行；不接受同時覆寫 endpoint，tags 確認模型存在才進行 UI。自建 daemon 及其所有 child、port、temp root 均須確認清理，否則 evidence fail；不停止或修改桌面 Ollama。這是非斷網的 macOS UI 驗收模式，成功流程不套用 Seatbelt，既有 offline wrapper policy 不改。

Artifact identity 讀取屬 runner 主 try/finally 保護階段，讀取失敗仍清理及固定化記錄；daemon tags 使用 startup 剩餘期限的 absolute timer（不以 activity 重置）、成功後再確認總 deadline，body 上限 1 MiB。

2026-10-14 runner provenance capture contract：live acceptance evidence schema v4 保存去敏 outer command／argv summary、outer sandbox 套用旗標、candidate executable 與 Electron Framework 的 pre-launch SHA-256、最多 16,000 bytes child stdout／stderr 的 fingerprint／byte length 與固定 diagnostic categories；raw child output、使用者／暫存路徑及 secret-shaped env value 不保存。這些欄位只描述 runner-level pre-launch／bounded diagnostics，不等於 replay-time loaded bytes、exact Chromium generated profile、build provenance 或 UI acceptance；offline wrapper 只投影白名單欄位。

2026-10-29 replay provenance hardening：live acceptance evidence schema v5 另保存 `replayProvenance` 的 source revision／dirty-state digest、runner／package source bytes、normalized replay invocation、runtime environment 與 loaded candidate／review.js／Framework hashes；`provenanceComplete=false` 時以 stable code fail-closed。此仍不取得 exact Chromium generated profile、完整 build system provenance、Seatbelt offline 或 FR-021 overall acceptance。

offline wrapper argv redaction boundary：offline evidence schema v5 在 `runnerProvenance.argv` 保存前再次套用固定 allowlist，只接受去敏固定旗標、1024–65535 的 debug port、七個已知環境名稱的 `<redacted>` token 與 basename-only 的安全 Unicode candidate name；未知、超長、路徑、separator、控制字元、`.`／`..` 或 secret-shaped value 不保存，僅以 `argvDroppedCount`／`argvRedactionValidated` 表示投影結果。這是保存邊界的防回歸契約，不等於 live runner 的 replay-time argv、exact Chromium generated profile 或 packaged UI acceptance。

使用者啟用與設定 → 測試連線 → 選擇範圍／模式 → 分批傳送字幕文字 → 驗證 cue ID、數量、順序與內容 → 顯示建議 → 使用者接受／略過 → 自動保存。AI 不可修改時間碼或直接覆寫原字幕。

AI 回應解析共用同一套 JSON candidate extraction，支援根 JSON array、明確 `cues` array、text-part array、wrapper 物件與含 Markdown fence／周邊說明文字的巢狀字串；`data`、`response`、`content`、`message` 等 wrapper 下的非 `cues` 陣列不得直接視為字幕。缺失或空白 `message.content` 先分類為 `empty_content`，不可誤稱為 malformed JSON。Ollama 是 active 本機 provider，解析成功但缺少 `cues`、JSON 結構錯誤或未回傳內容時只進行一次格式修復，第二次仍失敗即拒絕；既有 LM Studio 路徑保留原有 deterministic compatibility regression，但不對 `empty_content` 擴大 active repair policy，也不屬 active implementation、驗收或 bug triage 目標；非本機 provider 維持 strict failure。若 provider 宣告 JSON Schema response format，請求必須保留 schema，不得覆寫為 `json_object`。

供應商 ID 由後端 provider registry 統一驗證，支援 `openai`、`openai-compatible`、`azure`、`groq`、`gemini`、`anthropic`、`ollama`、`lm-studio`；新 API 輸入非法 ID 會回覆 400，不得無聲回退。各供應商的 profile、runtime key 與磁碟 secret 以 ID 隔離；profile 只保存 `baseUrl`、`model`、`deployment`、`apiVersion`、`batchSize` 與 `timeoutSeconds` allowlist 欄位，巢狀 API Key、Authorization、token、secret 或未知欄位不得寫入一般設定。既有 `settings.json` 載入時，AI 根層的 legacy secret-shaped 欄位與 profile 非 allowlist／未知 provider 會以同目錄暫存檔原子置換清除；合法 profile、非敏感未知 AI 根層欄位與獨立 secrets 保留，歷史明文不會自動匯入 secrets。若一般設定檔無法寫入，runtime 仍只使用正規化後資料並輸出不含秘密值的權限警告。Groq 使用 OpenAI 相容的 models／chat completions 路徑；Gemini 原生 models API 使用 `x-goog-api-key`，優化則依官方 OpenAI 相容介面使用 Bearer 認證與 chat completions 路徑。Anthropic 使用 `/v1/models` 與 `/v1/messages`，以 `x-api-key` 及固定 `anthropic-version` 標頭認證；連線測試只讀 `/v1/models`，避免為驗證產生模型輸出，並依清單回報指定模型是否存在，空清單或缺少指定 ID 均回報不可用。Models API 每頁要求官方最大合法 `limit=1000`；`has_more=true` 時以 opaque `last_id` 作下一頁 `after_id` 並保留順序，缺失／重複游標或超過 100 頁時明確失敗，避免回傳不完整清單或無限請求。正式 optimizer 的 system message 移到 Anthropic `system` 欄位，連續 user／assistant 訊息合併，`max_completion_tokens` 映射為必要的 `max_tokens`，移除 OpenAI 專用 `response_format`、內部 cue metadata，以及共用 optimizer 可能附帶的 `temperature`／`top_p`／`top_k`；後三者依 Anthropic 最新相容性要求由 prompt 與 cue contract 取代，不依模型 ID 分支，避免新模型收到非預設值時回覆 HTTP 400。回應再正規化為 `choices[].message.content`。非 Azure 供應商的 Deployment 與 API Version 欄位必須清空並停用。

Azure OpenAI 使用 deployment URL、`api-version` query 與 `api-key` header；送出 chat completion 前移除 optimizer 內部的 `operation`、`output_language`、cue count／ID 與 model 欄位，避免將內部控制資料當成 Azure 請求 schema。模型能力探測使用 `max_completion_tokens`，不使用舊的 `max_tokens` 參數。

### 0.48 本機 LLM 設計

Provider registry 新增 `ollama` 與 `lm-studio`，兩者均使用 OpenAI-compatible `/models` 與 `/chat/completions` 契約。只有 URL 經標準解析後 hostname 精確為 `localhost`、`127.0.0.1` 或 `::1` 才分類為 loopback；不得以字串前綴判定，避免 `localhost.example.com` 等非本機位址繞過雲端同意與金鑰門檻。

本機服務探測只請求固定候選端點，採短逾時並只回傳可連線服務及模型 ID，不掃描任意連接埠。Ollama 預設 `http://127.0.0.1:11434/v1`，LM Studio 預設 `http://127.0.0.1:1234/v1`。使用者仍可保存其他 loopback port；非 loopback URL 一律視為雲端／遠端服務。

loopback 本機 provider 可在沒有 API Key 與雲端資料傳送同意時呼叫；HTTP client 會完全省略 Authorization header。非 loopback 端點維持既有 API Key 與資料傳送同意門檻。本機 provider 預設較小批次，仍沿用 optimizer 的嚴格 cue ID、數量、順序與時間碼保護，所有結果只形成待人工接受的建議。Ollama 若回傳合法但缺少 `cues` wrapper 的單一 cue object，或 `message.content` 缺失／空白，僅可觸發一次結構修復，修復後仍須通過完整 strict validation；原生 NDJSON 串流任一 record 若含明確 `error`，必須在 parser／repair 前轉為不可重試的 `ollama_stream_error`，即使先前已有部分 content 也不得當作可解析回應、不得進 repair 或寫 checkpoint；任一非空 record 若不是有效 JSON，則由 Ollama-only strict framing 轉為不可重試的 `ollama_stream_invalid_json`，不得靜默丟棄或交給 JSON repair；strict decoder 遇到無效 UTF-8 或 EOF 未完成 byte sequence 時，必須轉為不可重試的 `ollama_stream_invalid_encoding`，不得以替換字元或未 flush 的 decoder state 掩蓋 framing 損壞；strict path 若 response 沒有可取得 raw bytes 的 reader／`arrayBuffer()`，必須以不可重試的 `ollama_stream_encoding_unavailable` fail-closed，且 fallback 的 abort／timeout／transport rejection 必須保留既有分類；reader 正常 EOF 必須釋放 lock，decoder／reader failure 或外部取消則須先 best-effort abort underlying request signal，再 best-effort cancel 後釋放 lock，cancel 若永不 settle 只等待固定 250ms 後即繼續 release lock，cleanup failure 不得覆蓋原始錯誤；abort 是 teardown best-effort，不等同底層 socket／stream 已完成物理回收。其他 provider 不放寬此契約。不自動下載、啟動、停止或刪除模型。

2026-10-28 BUG-059 resource bound：Ollama native `/api/chat` request options 固定帶 `num_ctx=4096`，只限制該 request 的 context／KV cache，不修改使用者 daemon、模型檔或全域設定；其他 provider 不帶入此欄位，batch size、cue contract、strict stream／repair／retry policy 維持不變。此 bound 是目前小記憶體 macOS acceptance 的受控預設，不宣稱適用所有模型／硬體的效能或品質保證。

2026-10-28 BUG-060 native routing／schema：`ollama` provider 對 loopback base URL（包含自訂 port）一律使用 native `/api/chat`，translate 與 proofread 均送 request-local JSON Schema，固定 `cues`、原始 ID enum、exact cue count、`text` 與 `reason`；非 loopback Ollama 保留既有 OpenAI-compatible fallback。這只強化 Ollama response contract，不放寬 parser／validator，不改 batch、retry、stream lifecycle 或其他 provider。

2026-09-15 驗收範圍例外：需求方已刪除本機 LM Studio，因此本輪不做 LM Studio 實機、UI、取消／續跑或斷網驗收；`lm-studio` provider 的產品支援與 deterministic tests 保留，日後若恢復服務仍須依 FR-021 重新取得實機證據。

2026-10-21 current support policy：需求方已確認 LM Studio 終止開發；`lm-studio` 不再是 active implementation、support、驗收、bug triage、下載／同步或新測試目標。後續同步 repo、下載使用或開發者工作可忽略 LM Studio 相關內容，除非需求方另行明確重新啟用。既有 provider registry／runtime code、deterministic tests 與歷史文件保留作相容性／歷史追溯，不代表目前支援承諾；Ollama 仍是 active 本機 provider 目標，移除既有 LM Studio 殘留需另立 removal change。

2026-09-29 macOS offline acceptance 邊界：`npm run acceptance:ollama:offline` 為 acceptance-only wrapper，不改產品 runtime。它以 macOS Seatbelt deny-network profile 啟動獨立 `ollama serve` 與既有 product probe；只允許 localhost bind／inbound／outbound，並先以 sandbox socket probe 要求 loopback 成功且外部測試位址明確回 `EPERM`。執行前須確認指定模型已存在於本機 model store；不呼叫 pull、無外網能力，server 與 probe 使用隔離 HOME／暫存資料，保存 evidence 時 exclusive-create。managed-child lifecycle 會接收 `spawn`／`error`／`close` 事件，cleanup 等待 close、停止自有 daemon 並確認 port／暫存目錄清除；`NODE_ENV=test` 下的唯一測試注入點可由 wrapper integration regression 驗證 spawn error 的 failure evidence 與清理，不影響正常 acceptance 命令。此作法只隔離驗收子程序，不停用全機網路，也不代表 Electron UI、取消／續跑或物理拔網已驗收；不能將其作為產品 runtime 的網路安全邊界或一般跨平台方案。

2026-10-28 packaged Electron Seatbelt startup diagnosis 邊界：曾以 bounded startup-only matrix 比較 `NetworkServiceInProcess2`、`disable-gpu-sandbox` 與 `disable-gpu`，但這些旗標只讓 loopback page 出現，未讓 DevTools renderer `Runtime.evaluate` 回應；因此不納入正式 acceptance，且不得以 `--no-sandbox` 或等價 Electron sandbox 關閉換取假 pass。正式 runner 只保留 loopback URL／exact-port WebSocket trust、對 transient title 不敏感的 target selection、home dashboard bounded DOM wait 與穩定 timeout 分類；`CHROMIUM_CHILD_SANDBOX_INIT_FAILED`／`SIGTRAP` blocker 仍須以平台／Electron／bundle 層級的安全方案另行處理。

### 多語言 LLM 流程

設定介面提供繁中、英文、日文、韓文、西班牙文、法文、德文、巴西葡萄牙文、越南文、泰文與印尼文，也允許輸入自訂 BCP 47 標籤；簡體中文不列入介面或 AI 輸出語言選單。前端只負責選擇；伺服器會驗證並標準化語言標籤，設定檔及每次 AI 任務保存同一標準值。Prompt 只使用驗證後的標籤與內建名稱，避免把自由文字插入 system prompt。`translate` 模式明確要求完整翻譯，其他模式亦要求輸出為所選目標語言。既有設定缺少語言或含舊版無效值時回退 `zh-TW`，但新 API 輸入無效值會回覆 400；既有 `appLanguage: zh-CN` 亦視為不再支援值並回退繁中。自訂 BCP 47 API 的 `zh-CN` 相容性仍由 FR-013 的標準化規則處理。

### 0.46 雙語字幕設計

每個 cue 的正規模型包含 `id`、`start`、`end`、`sourceText`、`translatedText`，並保留相容性的 `text`（等於 `translatedText || sourceText`）。載入單語 SRT 時，`sourceText` 與 `translatedText` 都填入原字幕文字；保存雙語校閱包時另存 `bilingual-cues.json` 與排列設定，`reviewed.srt` 則保存目前排列後的可播放／可匯入表示。

校閱頁以兩個 textarea 分別編輯原文與譯文，排列設定只影響預覽與輸出，不改變 cue 數量、ID 或時間碼。SRT／VTT 使用雙行 cue 文字；ASS 使用 `\\N` 換行並清除可能破壞 ASS 結構的 `{}`，硬字幕沿用同一份 ASS。

### 0.47 品質風險設計

`lib/subtitle-quality.mjs` 與 `public/subtitle-quality.mjs` 對 cue 的 `confidence`、`noSpeechProbability`／`no_speech_prob`、時間長度與文字內容做純函式評估。可取得引擎指標時來源標示為 `engine-metrics`；指標缺失時來源為 `rule-score`，不得填入或推導假的 confidence。規則包含低 confidence、高 no-speech、過長、閱讀速度過快、重複文字與疑似專有名詞，輸出可重現的 score 與 reasons。

Whisper.cpp 轉錄會要求 `--output-json` 與 `--output-json-full`，由 `lib/whisper-quality.mjs` 解析可取得的 segment quality 欄位，並以 segment 數量、開始／結束時間及容許誤差對應 SRT cue。JSON 缺失、格式錯誤、數量或時間不一致時不阻斷 SRT 完成，也不寫入偽造品質欄位；只有成功對應且包含有效 engine 欄位時才保存 `working/quality-metadata.json`，供校閱資料載入。

校閱頁的品質篩選只改變顯示與批次選取範圍，不修改 cue；AI request 仍從文字欄位建立，不讀取或上傳影片／音訊。高可信 cue 不會因篩選流程自動改寫，所有 AI 變更仍須人工接受。

### 長音訊完整性 acceptance probe（FR-020／NFR-006）

`scripts/verify-whisper-long-media.mjs` 是開發驗收工具，不屬於產品 ASR runtime。evidence v5 以串流 SHA-256 保存輸入媒體與可選來源 SRT 的檔名標籤、大小及 probe 前／後摘要；來源 SRT 可由參數明確指定，否則只使用相鄰且已存在的 `.edited.srt`，實際 basename 不寫入 evidence。probe 前後任一摘要不一致、檔案消失或無法完成 hash 時，evidence 必須以明確完整性錯誤失敗。子程序 stdout／stderr 僅在允許的欄位保存不含原文的摘要；FFprobe、FFmpeg 與 Whisper 失敗都只保存 exit／signal 或固定化啟動失敗狀態，不把原始輸出／錯誤文字寫進 evidence。外層例外亦只存固定化錯誤，不輸出自訂來源路徑；temp root 必須經 lstat 確認不存在，若移除／確認未成功則 evidence fail 並設非零 exit。transcript-like canary 與 cleanup helper 測試涵蓋 helper 契約；probe-level harness 含媒體／SRT 四種完整性故障、自訂路徑與 basename 隱私案例、cleanup 無法確認案例，以及 `rmSync` 實際失敗且由原生 `lstat` 確認目錄仍存在的端到端案例。cleanup fault case 將 temp root 預先固定在隔離 case 目錄，preload 僅攔截 exact resolved path；父 harness 不依賴 marker，於 finally 清理固定路徑並確認 ENOENT。這只能證明被檢查的本機來源檔在 probe 前後摘要相符，不代表 Whisper 文字正確或來源 SRT 是 ground truth。

### 發布流程

來源與版本確認 → runtime 準備及 hash 驗證 → `npm run check` → 平台打包 → 封裝內容／簽章／SHA 驗證 → 獨立審查 → Release notes 與資產上傳 → 發布後 digest 與下載核對。

## 錯誤處理原則

- 使用者輸入錯誤回傳可採取行動的訊息，不洩漏 secrets 或內部 stack。
- 外部 AI 的 408、429、5xx、逾時與網路錯誤可按上限退避重試；永久錯誤立即停止。
- 媒體／字幕處理失敗不得標記成功；保留原檔與可診斷資訊。
- 取消、interrupted、failed、completed 狀態必須可區分。
- ASR 子程序取消時先進入 `cancelling`，等待 FFmpeg／Whisper 子程序關閉後才進入 `cancelled`；Unix 以 SIGTERM 後 grace period／SIGKILL 收尾，Windows 以 taskkill tree 收尾，並清理暫存音訊與部分 SRT／JSON，避免背景程序在任務取消後繼續寫檔。

## 設計變更要求

涉及 API、資料格式、磁碟位置、外部傳輸、金鑰、時間碼或安裝資源時，必須在工作紀錄中寫相容性與遷移方案，並在測試稽核中新增對應證據。
