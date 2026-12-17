# 離線字幕工廠 0.60.0

發布日期：2026-12-17

## 新功能：依影片分頁匯出字幕

- 在字幕校閱頁匯入 ECMX 匯出的 `config.js`，預覽頁名、頁界與影片時長後確認保存。
- 將目前已保存的校閱字幕依頁界切成多個 UTF-8 SRT；雙語原文、譯文與排列順序都會保留。
- 可選擇沿用目前影片時間軸，或讓每頁的字幕時間從 0 開始。
- 修剪影片後，頁界與字幕時間會映射至修剪後時間軸；跨頁字幕會裁切時間並標示數量，供人工檢查。
- 修剪期間保存校閱字幕後還原原片，系統會將字幕時間碼加回修剪起點。
- 每次匯出保存獨立版本與頁面清單。沒有字幕的頁面不建立空白 SRT，先前完成的匯出也不會被新匯出覆寫。
- `config.js` 只接受受限的 JSON 設定格式，不會執行外部 JavaScript；索引會綁定任務原始影片的 SHA-256。

## 相依套件與稽核

- Lockfile 固定 Electron 43.10.0 與 electron-builder 26.18.1；套件宣告維持在原有相容範圍內。
- Production dependency audit 為 0 vulnerabilities。完整開發／建置相依樹仍有 12 moderate、1 high advisory findings（包含 glob／minimatch／tar）。本次僅在現有 SemVer 範圍內更新 lockfile，未執行 `npm audit fix --force`。

## 限制與已知狀態

- 請從 ECMX 匯出資料中選取 `config.js`；本功能不解壓或執行 ECMX 播放器，也不呼叫第三方軟體匯入 API。
- 匯出後請在目標軟體手動匯入各頁 SRT。目標軟體與時間碼需求尚未指定，因此本版不宣稱已驗證特定軟體的匯入相容性。
- 若字幕 cue 跨越頁界，系統會在相鄰頁保留該 cue 的文字並分別裁切時間，匯入前請檢查提示的跨頁字幕。
- Windows 套件未使用 Authenticode 簽章；macOS 套件採 ad-hoc 簽章，未使用 Developer ID 簽署或公證。請依官方發布頁的狀態與校驗碼核對下載檔。
- 尚未使用真實 ECMX 樣本驗證匯入，也未在乾淨的 Windows 與 macOS 實機完成安裝驗收。
