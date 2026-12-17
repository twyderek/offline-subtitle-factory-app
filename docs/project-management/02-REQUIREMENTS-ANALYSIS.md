# 需求分析

## 產品目標

提供 Windows 與 Apple Silicon macOS 使用者一套 local-first 字幕工具，在不依賴外部轉錄服務的情況下完成影片匯入、修剪、離線語音轉錄、字幕規則處理、人工校閱與輸出；使用者主動啟用時，才將字幕文字送往其設定的 AI 服務產生可審核建議。

## 主要使用者

- 教師、助教、數位教材製作者與行政影音工作者。
- 需要繁體中文字幕、專有名詞一致性與可人工把關流程的人員。
- 希望影片與音訊留在本機，但可選擇雲端 AI 輔助文字校對的人員。

## 功能需求

| ID | 需求 | 驗收重點 |
|---|---|---|
| FR-001 | 匯入常見影音與既有 SRT | 中文檔名正常；媒體資訊可讀；錯誤可理解 |
| FR-002 | 單一區間非破壞修剪 | 原檔不覆蓋；精準／快速模式；字幕時間重算 |
| FR-003 | Whisper.cpp 本機離線轉錄 | 不需 Python；封裝 runtime 可驗證；輸出可校閱 |
| FR-004 | 套用繁中、填充詞、術語與自訂規則 | 規則可重複套用；結果可保存；不破壞時間碼 |
| FR-005 | 字幕校閱、搜尋、播放跟隨與時間調整 | 自動保存；可確認狀態；大量字幕仍可操作 |
| FR-006 | SRT、VTT、硬字幕與軟字幕輸出 | 格式有效；時間同步；取消與失敗不留下假成功 |
| FR-007 | 任務／專案管理 | 可建立、載入、刪除、繼續；資料位置可預期 |
| FR-008 | 可選 AI 字幕優化 | 只傳文字；建議須確認；cue ID／數量／時間碼鎖定 |
| FR-009 | OpenAI、相容服務、Azure OpenAI、Groq 與 Google Gemini 設定 | 供應商設定／profile／金鑰隔離；非法供應商明確拒絕；金鑰不回傳；請求協定與錯誤分類正確；GPT-5 參數相容 |
| FR-010 | AI 任務批次、重試、取消、續傳與撤銷 | checkpoint 可恢復；重試有上限；操作可稽核 |
| FR-011 | 可收合 AI 面板 | 預設精簡；記住偏好；任務啟動時可見進度 |
| FR-012 | 完整操作說明 | 線上與 Windows 離線手冊；高錯誤流程有動畫 |
| FR-013 | 多語言 LLM 字幕優化 | 提供常用目標語言與自訂 BCP 47 標籤；設定、API 與 Prompt 使用同一標準化值；翻譯及各優化模式均遵守目標語言；舊設定預設繁中 |
| FR-014 | AI 供應商設定一致性遷移 | 載入舊設定時不得讓 OpenAI-compatible 顯示或使用 Gemini URL／模型；可辨識的不一致資料須安全回復預設值，不刪除 API Key 或 Gemini profile |
| FR-015 | 語系選項範圍 | 設定介面與 AI 輸出語言選單不提供簡體中文；既有 `zh-CN` 介面設定載入時安全回退繁體中文；自訂 BCP 47 API 相容性另依 FR-013 驗證 |
| FR-016 | 雙語字幕資料模型 | 每個 cue 保存 `sourceText` 與 `translatedText`；舊單語 cue 載入時兩欄皆填入原 `text`，且 cue ID、數量、順序與時間碼不變 |
| FR-017 | 雙語校閱與預覽 | 原文與譯文可分別編輯；支援原文在上／譯文在下及譯文在上／原文在下；播放跟隨、搜尋、規則警示與 AI 建議維持可操作 |
| FR-018 | 雙語字幕輸出 | 可輸出雙語 SRT、VTT 與 ASS；輸出排列與預覽一致；ASS 換行與特殊字元須安全轉義 |
| FR-019 | 雙語相容與時間碼保護 | 單語舊專案、既有校閱包與 AI session 可載入；任何 cue 數量或時間碼不一致不得寫入，原始字幕須保留 |
| FR-020 | 低可信片段工作流 | 保存可取得的 confidence／no-speech 指標；缺失時使用可重現規則風險分數並標示來源；可依低可信、過長、速度過快、重複文字與疑似專有名詞篩選及批次選取 |
| FR-021 | 本機 LLM 基礎支援 | 支援 Ollama 與 LM Studio 的 loopback OpenAI-compatible 端點；可探測常見本機端點並列出模型；本機服務不強制 API Key 或雲端資料傳送同意，非 loopback 仍維持金鑰與同意門檻；清楚標示本機／雲端隱私差異；本機採較小批次與嚴格 cue 契約；不自動下載模型；Ollama／LM Studio 各至少一個模型完成端到端驗證，且斷網可完成本機字幕優化 |
| FR-022 | Whisper 多模型模式 | 離線轉錄可選 `tiny`（快速）、`base`（平衡）與 `small`（精準）三個多語 Whisper.cpp 模型；選擇保存於任務設定；模型缺失、大小或 SHA-256 不符時不得假成功；三模式共用 SRT、JSON 品質 metadata、取消與平台 fallback 契約；Small 過長 cue 需保留文字並以正常情況最多兩行、每行最多 20 字元的正規化／必要時連續時間碼拆分處理；若原始 cue 時間不足以安全拆分，允許第二行超過 20 字元以避免拆斷英文單字；高階模型可由 FR-023 的官方固定來源下載或手動匯入 |
| FR-023 | Whisper 高階模型取得 | Base／Small 缺失時，首次選擇或提交任務前提供明確下載確認；只允許官方 pinned revision、固定檔名、預期大小與 SHA-256；下載至可寫入的使用者模型快取，顯示進度並以暫存檔／原子置換保護；取消須中止背景請求並清除未完成檔案；失敗不得建立或啟動缺模型任務，並保留手動下載 URL 與說明 |
| FR-024 | Breeze ASR 25 實驗性本機轉錄 | 可選用 MediaTek Research Breeze ASR 25 處理台灣華語與中英混用字幕；只從固定官方 revision 下載 3,087,008,569 bytes checkpoint 並驗證 SHA-256；執行前必須確認外部 Python runtime 的 `whisper.available_models()` 真正包含 `breeze-asr-25`，缺少 runtime 或有效模型時不得啟動或假成功；沿用既有音訊前處理、SRT 時間碼清理、取消與人工校閱流程；Whisper.cpp 維持預設且本輪不宣稱已隨安裝包提供 Breeze runtime |
| FR-025 | Breeze 效能透明化與首次選擇提醒 | `/api/breeze-asr` 提供固定、可追溯且標示單機觀察範圍的效能參考；選擇 Breeze 後在產品名稱外顯示低資源裝置可能較慢、MacBook Air 參考值與 Whisper.cpp 回退建議；不把參考值宣稱為跨機型保證或真實模型驗收 |
| FR-026 | Anthropic Claude provider | 設定介面可選 Anthropic；後端使用 Messages API `/v1/messages` 與 `/v1/models`，`x-api-key`、`anthropic-version` 與 `max_tokens` 契約正確；Models API 必須依 `has_more`／`last_id`／`after_id` 讀完分頁，後頁指定模型不可誤判為不可用，異常或無法前進的游標須明確失敗；system／user／assistant 訊息與回應正規化為既有 optimizer contract；profile／runtime key 隔離，內部 cue metadata 不外送；不得將共用 optimizer 的 `temperature`／`top_p`／`top_k` 傳給 Anthropic，以相容會拒絕非預設取樣參數的新模型；非法 provider 仍明確拒絕 |

### FR-027 YouTube 私人上傳 MVP（2026-10-16）

來源為需求方核准 YouTube 整合開發。Electron 校閱頁可匯入 Google Desktop OAuth client JSON，經系統瀏覽器與 loopback／PKCE 授權，顯示實際授權頻道；使用者明確同意後將既有輸出 MP4 與已保存 UTF-8 SRT 上傳。影片明確設為 private；顯示影片 ID、字幕狀態、進度、取消、部分成功及只重試字幕。憑證以 safeStorage 加密，不回傳 renderer，不自動上傳或重複建立影片；重啟後未知上傳結果須揭露。此階段不含公開／排程、跨重啟 byte-level 續傳、多頻道與縮圖，真實 Google／封裝驗收另追蹤。NFR-001 的預設 local-first 不變，此功能為使用者明確選用的影音外送例外。

### FR-028 ECMX 分頁索引與分頁字幕匯出（2026-12-15）

使用者可在校閱頁選取 ECMX 匯出包中的 `config.js`，匯入帶有 `title`、`duration` 與 `index[]` 的分頁中繼資料。第一版只接受可辨識的 `var config = <JSON object>` 格式；解析器不得執行或 `eval` 外部 JavaScript。`index[].time` 以毫秒正規化、`duration` 以秒正規化，保留原始索引順序、標題與階層；`time < 0` 的非時間索引不形成字幕分頁。非法 JSON、索引時間未遞增／重複、有效索引為空或頁界超出媒體時長時，清楚拒絕匯入並指出原因。使用者須確認 `config.title`、來源影片名稱與時長相符；匯入後的分頁索引綁定當前 job 的原始影片 SHA-256，原始影片變更時須拒絕使用並要求重新匯入索引。

ECMX 頁界與 `config.duration` 一律以任務的**原始未修剪影片時間軸**解讀；只和原始影片的實際 probe 時長比較，不和修剪後的校閱影片長度直接比較。有效頁面採半開區間 `[start, end)`：頁面起點是索引時間，結尾是下一個有效時間索引；最後一頁以原始影片實際時長為結尾。封裝宣告的 `duration` 與原始影片實際長度不一致時顯示差異並要求確認，匯出不得靜默產生超出原始媒體的時間碼。若任務已有單區間修剪，匯出時計算原始頁界與修剪 `[in, out)` 的交集，再扣除 `in` 一次，轉到目前校閱影片時間軸；修剪期間保存的校閱字幕須記錄時間基準，還原原片時將其 cue 時間加回該次 `in`，使已保存字幕仍與原片及原始頁界對齊。原始頁界保持不變，改動或還原修剪時重新推導有效頁界，不可重複扣除偏移。

匯出以最新已保存的校閱 cue 為來源，不覆寫主字幕。每個 cue 按與頁面區間的時間相交情況輸出，頁界裁切 cue 的起訖時間但不改寫 cue 文字；跨頁 cue 可以出現在相鄰兩份檔案，且必須在匯出預覽／清單標示供人工檢查，不得默默丟棄或自動拆句。雙語 cue 的 `sourceText`、`translatedText`、目前排列設定均須保留。使用者可選「影片時間軸」或「分頁從零開始」；「影片時間軸」指目前校閱影片的時間軸，經修剪時即為扣除修剪 In 點後的有效時間軸；一般單一未修剪影片預設保留影片時間軸。輸出檔名包含索引序號與安全化頁名（Unicode NFC 正規化，移除路徑分隔符、控制字元、`.`／`..` 與平台保留名稱，並保證索引序號唯一），無字幕頁列入匯出清單並標示 0 cue，不產生易被誤認為有字幕的空白 SRT。

分頁索引與匯出結果保存在目前 job 的 app-owned 路徑，並綁定該 job 原始影片 SHA-256；索引不跨 job 自動套用。現有 `.osfp` 仍以 `jobId` 參照既有本機任務，舊 `.osfp` 不需遷移；若載入的專案找不到對應 job 或媒體 SHA-256 不符，要求重新選取影片及匯入 `config.js`，不套用失去來源綁定的頁界。第一版只產生可供使用者手動匯入第三方軟體的字幕檔，不直接呼叫第三方匯入 API、不解壓任意封裝、不從影片畫面使用 OCR 推測頁界。相關需求：FR-005、FR-006、FR-007、FR-016、FR-018、FR-019、NFR-001、NFR-005、NFR-006。

### FR-021 驗收範圍例外（2026-09-15）

需求方已明確告知 LM Studio 已刪除，本輪不執行 LM Studio 實機模型、UI、取消／續跑或真正斷網驗收。這是針對目前驗收環境的範圍例外，不移除 `lm-studio` provider 的產品支援、deterministic tests 或原始 FR-021 要求；若日後恢復驗收，仍須重新依 FR-021 建立實機證據。本輪已完成可執行的 Ollama loopback 產品流程，但未取得真正網路隔離證據前不得宣稱 FR-021 整體完成。

### FR-021 LM Studio 支援政策取代（2026-10-21）

需求方已明確告知 LM Studio 終止開發；自本日後，`lm-studio` 不再是 active support、驗收、bug triage、下載／同步或新功能開發目標。後續同步 repo、下載使用或開發者工作可忽略 LM Studio 相關 provider／端點／模型／UI／取消／續跑／斷網項目，除非需求方另行明確重新啟用。原始 FR-021 row、既有 provider code、deterministic tests 與歷史紀錄保留作相容性與追溯，不代表現行支援承諾；移除殘留需另立 removal change。本政策不影響 Ollama active scope，也不把 FR-021 整體標為完成。

### FR-021-032 Ollama 本機產品級流程結果（2026-09-15）

以暫存資料目錄及測試 server 透過 `127.0.0.1:11434/v1` 執行 `llama3.2:1b` 產品級流程：建立含 2 cue 的手動字幕任務、完成英文翻譯、建立 AI session、接受 2 筆建議、undo／redo 各 2 筆，並保存雙語校閱結果。最終 artifact `docs/project-management/evidence/2026-09-15-ollama-product-live-recheck-5.json` 顯示時間碼未變、原始 SRT 保存前後 SHA-256 相同、endpoint privacy 為 `local`；探針另已驗證遠端 URL 與既有 evidence 在建立暫存資料／啟動 server 前拒絕，並以 exclusive create 防止 evidence 競態覆寫。本證據只證明 loopback 產品流程，不證明系統真正斷網；`scope.systemNetworkDisabled=false`，因此 FR-021 整體仍待真正網路隔離及 LM Studio 例外之外的完整條件收斂。

2026-10-28 BUG-060 修正後，`llama3.2:1b` 在隨機 loopback port 的 macOS Seatbelt product replay4 完成同一 2-cue translation／session／接受／undo／redo／雙語保存流程；Ollama provider 對所有 loopback port 優先走 native `/api/chat`，custom native 404 才回到 OpenAI-compatible fallback，translate 與 proofread 均以 exact cue JSON Schema 約束回應。`docs/project-management/evidence/2026-10-28-ollama-llama3.2-1b-product-offline-replay4.json` 仍只證明受控子程序隔離（外連 `EPERM`、`systemNetworkDisabled=false`），不代表 FR-021 完整驗收或模型品質泛化。

## 非功能需求

| ID | 類別 | 要求 |
|---|---|---|
| NFR-001 | 隱私 | 預設 local-first；AI 僅傳字幕文字與必要前後文，不上傳影音 |
| NFR-002 | 安全 | API Key 與簽章憑證不得進入一般設定、回應、repo 或日誌 |
| NFR-003 | 相容性 | Windows 10/11 x64；Apple Silicon macOS 12+ |
| NFR-004 | 可攜性 | 安裝包內建 FFmpeg、Whisper.cpp 與預設模型，不修改系統 PATH |
| NFR-005 | 可靠性 | 任務取消、失敗、重啟與部分完成狀態可辨識；原始資料不覆蓋 |
| NFR-006 | 可維護性 | 每次變更可追溯；自動測試、文件檢查與獨立審查必須完成 |
| NFR-007 | 可存取性 | 主要控制可鍵盤操作；狀態與展開控制具語意屬性 |
| NFR-008 | 發布完整性 | 安裝包、簽章狀態、SHA、版本說明與下載資產一致 |

## 明確不在目前範圍

- 多段非線性剪輯、轉場、濾鏡、多軌與素材拼接。
- 未經人工確認就讓 AI 直接覆寫所有字幕。
- 把本機影片或音訊上傳至 OpenAI／Azure OpenAI。
- 將 0.50 roadmap 未完成項目描述為 0.45.1 已有功能。
- 在本需求內實作整套介面在地化；雙語 cue 資料模型與雙語字幕輸出已移入 0.46 範圍，完整介面本地化仍屬後續里程碑。

## 需求變更規則

新增或修改需求時，先建立新 ID 或修訂既有 ID，補上來源、理由、驗收準則、相容性與資料影響；在 `08-CHANGE-LOG.md` 連結需求 ID。刪除需求不得只刪文字，須在發展歷程記錄淘汰理由與替代方案。
