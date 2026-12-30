# 離線字幕工廠 0.60.3

## 分頁字幕預覽與匯出校驗

預覽並列原片保留範圍、頁長及實際字幕起訖。例如第 2 頁涵蓋 5 至 15 秒，頁長 10 秒，原片第 6 至 14 秒的字幕在頁內顯示為第 1 至 9 秒。可切換全片時間軸。

加快多頁字幕定位，檢查重疊與無效頁長，逐段核對 SRT 時間並回讀暫存檔。空頁略過，跨頁字幕依頁界裁切。

未在目標 ECMX 軟體實際匯入，也未完成雙平台乾淨實機驗收。

## 安裝與限制

- Windows x64 未使用 Authenticode 簽章，可能觸發 SmartScreen。macOS Apple Silicon 僅 ad-hoc 簽章，未經 Developer ID 簽章或公證，Gatekeeper 可能阻擋開啟。
- 更新前請儲存工作並結束舊版。Windows x64 由 GitHub Actions 建置，macOS arm64 因雲端排隊改用本機依相同標籤與固定工具版本建置，更新清單依成品產生並校驗，這不等於雙平台乾淨實機驗收。
- 本版沿用相同鎖定依賴。`npm audit` 檢出 7 項 moderate 與 1 項 high，均位於開發／建置依賴；`npm audit --omit=dev` 為零。本版未升級依賴。
