# 軟體開發與部署

## v0.60.3 發布後核對（2026-12-30）

[GitHub Release](https://github.com/twyderek/offline-subtitle-factory-app/releases/tag/v0.60.3) 於台北時間 12:28 公開為 Latest。Windows x64 採 Actions 52676857522 成功的 Windows 工作，macOS 等候執行機後取消流程，改以同一標籤在本機建置。兩平台合計 11 個公開連結可用，重新下載與草稿及組裝檔逐一比對大小及 SHA-256 通過。詳見 `evidence/2026-12-30-github-release-v0.60.3.json`。

本機 v0.60.2 備份位於 `~/Library/Application Support/OSF-Backups/FR-028-v0.60.2/`。公開 ZIP 解壓後逐檔核對，替換主程式並驗證 v0.60.3 arm64 深層簽章，隔離設定啟動成功。Windows 未簽章，macOS 未公證。乾淨實機與目標 ECMX 匯入未驗收。


## v0.60.2 BUG-053 發布（2026-12-18）

PR #27 已合併，merge commit 與 annotated tag `v0.60.2` 均指向 `7ac21b34a048a19055177f9e5944c34830c80b36`。Release Build run `50197753547` 成功建置並驗證 Windows x64 Setup／Portable 及 macOS arm64 DMG／ZIP。草稿與發布後核對涵蓋 11 項資產、更新 metadata、checksum、GitHub digest 及下載網址。安裝包可從 [GitHub Release v0.60.2](https://github.com/twyderek/offline-subtitle-factory-app/releases/tag/v0.60.2) 下載。

Windows 未簽署，macOS 僅 ad-hoc 未公證。雙平台乾淨實機及目標 ECMX 軟體匯入未驗收；npm audit 的 12 moderate、1 high 均屬開發／建置依賴，生產依賴為零，本版未升級依賴。證據見 `docs/project-management/evidence/2026-12-18-github-release-v0.60.2.json`。

## v0.60.1 ECMX 索引修正（2026-12-17 已發布）

PR #25 合併後標籤 v0.60.1 指向 e9a7d8896ed3ce5e16214d932005cc0ac0a21f02。GitHub Actions 50003575401 來源、雙平台完整回歸與封裝、草稿建立及 11 檔驗證全部通過。


[v0.60.1](https://github.com/twyderek/offline-subtitle-factory-app/releases/tag/v0.60.1) 已公開。v0.60.1 支援字串毫秒與縮排。透過已驗證身分的分頁 Release 清單檢查同名草稿，再用 Release ID 核對資產。Windows 未簽章，macOS 僅 ad-hoc 未公證，雙平台乾淨安裝、原片與第三方匯入尚未驗收。

## 雙機協作

**首次對齊。** Windows x64 與 Apple Silicon Mac 各保留獨立 clone。兩台先執行 `git status --short --branch`，核對 origin 指向同一儲存庫。已有修改時，各自以不同任務分支保存，逐檔確認後提交，再以 PR 整合到 main。不要用同步磁碟或複製資料夾覆蓋另一台的工作樹。兩台各自安裝相同且符合 package.json engines 的 Node 與 npm，以 `npm ci` 還原 lockfile。下載的 runtime、模型、node_modules、個人設定及建置輸出留在各機。維持既有換行，Shell 腳本使用 LF，跨平台換行政策若須調整，另開專門 PR。

**分支開發。** 工作樹乾淨後，從最新整合分支開始。以下以字幕匯出任務為例。

```sh
git fetch origin
git switch -c codex/subtitle-export origin/main
npm run project:preflight -- --type=development
```

依任務選擇 preflight 類型，先建立工作條目再改檔。兩台並行時各用不同任務分支。若都要改相同模組、套件依賴或 lockfile，先分配負責人與合併順序。

**換機交接。** 原機選取本任務變更提交，執行 `git push -u origin HEAD` 及 `git rev-parse HEAD`，留下「分支｜完整 SHA｜已驗證項目｜下一步｜接手端」。推送成功才移交寫入權。stash 僅存於原機。接手端確認工作樹乾淨，執行 `git fetch origin`。首次接手使用 `git switch --track origin/codex/subtitle-export`，已有本地分支則使用 `git switch codex/subtitle-export` 和 `git pull --ff-only`。核對 HEAD 等於交接 SHA 再修改。若無法快轉或 SHA 不符，先保留本地提交並核對雙方歷史，協調整合後重新交接，禁止以強推或硬重設取代整合。

**雙平台驗證。** 僅協助測試的電腦在乾淨工作樹 fetch 後執行 `git switch --detach <候選完整SHA>`（以實值代入）。共用功能在兩台各執行 `npm ci`、`npm run check`。涉及轉錄、路徑或封裝時，在對應系統準備 runtime，Windows 用 `npm run runtime:verify`，Mac 用 `npm run runtime:verify:mac`。封裝變更須用各平台候選實測 Windows Setup／Portable、macOS DMG／ZIP 的開啟與主要流程，例如以含空格路徑的短音檔轉出可讀 SRT。純文件變更核對連結、指令與治理檢查即可。每台在同一 PR 留下以下紀錄，略過或失敗的項目附原因。

| 平台與架構 | 完整 SHA | Node／npm | 指令或操作 | 結果與略過項目 |
|---|---|---|---|---|
| Windows x64 | | | | |
| macOS arm64 | | | | |

**PR 合併。** 任務負責人以 main 為基底開 PR，附需求、變更範圍、測試紀錄與剩餘風險。若 main 已前進，在任務分支執行 `git fetch origin`、`git merge origin/main`。治理紀錄衝突需保留雙方工作條目與原始審查報告。解決衝突後推送新 SHA，依變更範圍重跑驗證，兩台的結果須對應最終候選。依 AGENTS.md 完成獨立審查、修正與 `npm run docs:check:final`，必要驗證失敗或證據缺漏時保留 PR 等待處理。合併後兩台切回 main，以 `git pull --ff-only` 更新再開下一項任務。建議管理者將 main 設為須經 PR 與必要檢查且禁止強推。日常 PR 以 SHA 追蹤，版本號、tag 及 Release 依發布流程辦理。

## 支援環境

- Node.js 22.12.0 以上；CI 目前使用 Node.js 22。Electron 43 的安裝工具鏈不再支援 Node 20。
- 0.51.0 公開版使用 Electron 43.3.0／electron-builder 26.15.7。0.52.0 source `b2b942eb6d941e61f1a5a27e065e51dd8c31e26f` 使用 Electron 43.8.0／electron-builder 26.17.0；round15 確認該 SHA 的完整 source check／production audit、macOS arm64 candidate package／runtime／checksum／signature／UI smoke、exact-source Windows CI run `39380574427`／artifact `12244799752` 與 73/73 shared app hashes 通過各自聲明範圍。Windows artifact 僅讀取 500,000-byte ZIP tail range，未下載完整 archive，無 whole-archive integrity claim；smoke 合成影片沒有有效播放／完整轉錄證明。round14 發現的額外 Windows user-profile 路徑已以中性佔位符去識別；round12 報告中的單一路徑為需求方明確核准且在 README／Release notes 揭露的唯一例外。round15 整體判 BLOCK，原因是 `00`／`05`／`06`／`08` 未同步 b2b942e 的實際證據；新工作項目已立項同步文件，文件新 SHA 須重新通過完整 check、macOS arm64 candidate、exact-source Windows CI／73-file hash gate 與 round16 無阻擋複審。依 `workflows/06-BUILD-RELEASE.md`／`workflows/07-DOCUMENT-CLOSEOUT.md`，`docs:check:final` 在發布及資產核對後執行。此版不含 Windows assets；`GHSA-hp3w-g68c-fv3c`、ad-hoc／未公證與 Google 流程未驗收仍須揭露。GitHub Latest 仍 0.51.0；不得覆寫既有 tag／Release。
- 0.50.0 開發分支目前只變更 Breeze 效能參考 payload、選取後提醒與版本識別；尚未建立 tag／Release。若進入發布流程，需以 `v0.50.0` 重新建置並重新核對雙平台資產。
- Windows 10/11 x64；封裝由 `windows-2022` runner 執行。
- Apple Silicon macOS 12 以上。

## 每次開發前

```bash
npm run project:preflight -- --type=development
git status --short
```

完成必讀並在 `08-CHANGE-LOG.md` 建立工作項目後，才可修改。安裝依賴使用 `npm ci`；不得將 token、API Key、PFX 或密碼寫入檔案。

## 本機驗證

```bash
npm run docs:check
npm run check
```

`npm run check` 應包含文件完整性、語法、媒體編輯、AI optimizer、provider、校閱 UI 與核心 API 回歸。需要本機 port 的測試若受 sandbox 限制，須明確取得授權後重跑。

## Windows runtime 與打包

```powershell
npm ci
Set-ExecutionPolicy -Scope Process Bypass
./scripts/prepare-windows-runtime.ps1
npm run check
npm run electron:build       # 需要有效簽章設定
npm run electron:build:unsigned  # 僅供已明確接受風險的未簽章版本
```

- runtime 固定版本並比對 SHA；不得依賴開發機 venv 或系統 PATH。
- 正式可信發布應配置 `WINDOWS_CODESIGN_PFX_BASE64` 與 `WINDOWS_CODESIGN_PASSWORD`。
- 未簽章發布必須在 Release notes、狀態檔與交付說明標示 Unknown Publisher／SmartScreen，並附 SHA。
- Setup、Portable、blockmap、`latest.yml` 的檔名必須彼此一致；上傳後需重新核對 GitHub 實際資產名稱。
- Breeze checkpoint、Python／PyTorch／patched Whisper runtime 不納入 Windows runtime 或安裝包；封裝必須包含 `docs/BREEZE-ASR-25.md` 與 0.49.1 Release notes，並維持 Whisper.cpp Tiny 為預設可用路徑。

## macOS 打包

```bash
npm ci
npm run check
npm run electron:build:mac:dir
npm run electron:build:mac
```

- 目前為 ad-hoc 簽章、未公證；不得描述為 Apple Developer ID 正式公證版本。
- 發布前驗證 `.app`、DMG、ZIP、bundled runtime 與 SHA。
- Electron 43 是目前維持 macOS 12 最低版本的升級線；後續若升至 Electron 44 以上，須先把最低支援版本重新評估為 macOS 13 以上。
- Breeze checkpoint、Python／PyTorch／patched Whisper runtime 不納入 App bundle；封裝內容檢查須確認沒有意外帶入開發機 venv、模型快取或約 3 GB checkpoint。

## GitHub 發布清單

v0.60.0 的 `.github/workflows/release.yml` 以 stable tag 為輸入，先綁定 tag、package 版本與來源 commit，再在 macOS arm64／Windows x64 runner 建置並驗證平台套件及 updater metadata。GitHub `workflow_dispatch` 只能在 workflow 檔已合併至預設分支後啟用，因此先以 PR 合併此流程，再建立正式 tag 並以同一 tag ref 派送。只有雙平台 artifacts、checksum 與 provenance 齊備時才建立 draft Release；發布負責人需下載草稿資產，再核對名稱、大小、digest、checksum、下載 URL 與 Release notes，完成後才將 Release 公開。此 workflow 不會自動把 draft 轉為公開版本。

該流程只允許 macOS ad-hoc／未公證與 Windows 未 Authenticode 簽章套件，並在 verifier 與 Release notes 明確標示；其他未通過的測試、審查、來源 SHA、資產或 checksum 門檻不得以簽章常設授權替代。

1. 執行 `npm run project:preflight -- --type=release`；確認工作樹、版本號、分支、commit 與 Release tag 關係已記錄。
2. CI build 與必要測試成功；來源 SHA 與 artifact 可追溯。
3. 下載 artifact，核對 runner checksum；展開或列出封裝內容。
4. 更新 Release notes：功能、修正、手冊、簽章狀態、已知風險。
5. 上傳穩定 ASCII 檔名的資產，避免平台改名造成 checksum／updater 不一致。
6. 發布後核對名稱、大小、GitHub digest、直接下載 URL、checksum 內容與 `latest.yml`。
7. 更新 `00-CURRENT-STATUS.md`、`04-DEVELOPMENT-HISTORY.md`、`06-TEST-AND-PROCESS-AUDIT.md` 與 `08-CHANGE-LOG.md`。

## 常設簽章風險授權

- `AUTH-2026-07-23-01` 已同意 Windows Authenticode 未簽章及 macOS 未經 Apple Developer ID 簽章／公證狀態下公開發布。
- 每次適用發布須在工作紀錄引用該 ID，並持續揭露 Windows Unknown Publisher／SmartScreen 與 macOS Gatekeeper 風險。
- 此授權不涵蓋未實機測試、checksum／資產不一致、未驗證 updater metadata、機密洩漏或測試／審查失敗；完整範圍見 `09-STANDING-AUTHORIZATIONS.md`。

## 0.45.2 候選發布

- 版本：`0.45.2`；候選 tag：`v0.45.2`。
- Windows workflow：`Build Windows 0.45.2`，輸出 `offline-subtitle-factory-0.45.2-windows-x64`。
- macOS 與 Windows 均內建 `resources/docs/0.45.2/USER-GUIDE.html` 及圖文／動畫資產。
- 本次授權接受 Windows 未簽章、macOS 未公證及未完成跨平台乾淨實機測試；仍須在 Release notes 與最終狀態持續揭露。

## 回復策略

- 程式缺陷：停止新增下載導流，保留 Release 證據，發布修正版而非靜默覆蓋不可追溯內容。
- 資產命名／說明錯誤：先上傳正確資產並驗證，再刪除明確的錯誤重複項。
- checksum 不一致：視為阻擋；不得要求使用者忽略。
