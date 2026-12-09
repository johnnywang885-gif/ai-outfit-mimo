# VESTIS AI v2（模組化重練版）

在原有設計理念與功能架構下重寫的版本。舊的 `index.html` 完整保留，可繼續使用；v2 放在 `v2/` 目錄，兩者可並存。

## 主要功能與改善

- **引擎自動降級**：本機即時預覽 → Cloudflare Workers AI → fal.ai → Gemini 免費合成。
- **大幅縮短等待**：
  - 衣物去背在瀏覽器用 Transformers.js + MODNet / WebGPU 完成，不必先傳到付費 API。
  - 壓縮、合成搬到 Web Worker（`image.worker.js`），用 `blob:` URL 取代巨型 base64 在 main thread 來回。
  - IndexedDB 快取壓縮結果；模特兒與場景提前預載相鄰圖片。
  - Supabase Realtime 取代原本 2 秒輪詢；本機 relay 改多執行緒，不再被代理抓圖阻塞。
  - HUD 有真實階段、進度、計時與**可取消**按鈕（AbortController）。
- **保留舊版所有正確性結晶**：52%/6% 腰部分割線、上下身分開渲染、乾淨底圖不覆蓋、分身即時轉 base64、中文路径 encodeURIComponent、訪客額度、雙模態分身、天氣場景、收藏與穿搭紀錄。
- **新增**：結果「試穿前／後」對比滑桿、Web Share 分享、真正的 `sideSwappedJpgUrl` 對比概念（以 compare slider 實作）。
- **市場吸引力**：更快的首屏、手機底部導覽、Lighthouse 四項 100 分。

## 目錄

```
v2/
  index.html                  # app shell
  css/                        # base / layout / components / responsive
  js/
    main.js                   # bootstrap + 按鈕串接
    core/                     # bus, config, cache, http, image, store, supabase, background
    workers/image.worker.js   # 離主執行緒壓縮與合成
    engines/                  # router, local-preview, cloudflare, fal, gemini
    ui/                       # toast, hud, wardrobe, stage, twin, account, log, style
    data/                     # 由舊 index.html 自動抽取的資料常數
  tools/extract_data.py       # 重新抽取資料（py v2/tools/extract_data.py）
  workers/cf-ai-proxy/        # Cloudflare Worker（給 Vercel / 公開部署用）
```

## 本機執行

```bash
py vestis_server.py
# 開啟 http://localhost:8000/v2/index.html
```

Cloudflare 在本機模式把金鑰放在環境變數（不會進前端）：

```powershell
$env:CF_ACCOUNT_ID="你的帳號ID"
$env:CF_API_TOKEN="你的API Token"
py vestis_server.py
```

前端會打 `/api/cf-ai`，由 relay 轉成 `input_image_0..3` multipart 請求給 FLUX.2 klein 4b。

## 公開部署（Vercel + Cloudflare）

1. 部署 Worker：

   ```bash
   cd v2/workers/cf-ai-proxy
   npx wrangler deploy
   ```

2. 把部署後的 URL（例：`https://vestis-ai-proxy.xxx.workers.dev`）填到 app 的「會員 → 引擎設定 → Cloudflare AI Proxy URL」。
3. `vercel.json` 已加入 `v2/**`，push 到 `main` 會自動部署；網址為 `https://ai-outfit-mimo.vercel.app/v2/index.html`。
4. fal.ai API Key 可選；沒填時自動引擎不會走付費 fal，只會走 Cloudflare → Gemini。
5. Gemini 免費合成仍需使用者安裝 `gemini_auto_synth.user.js`（v2.5）並允許彈出視窗與多檔下載。

## 資料可靠性

- `js/data/*.js` 由 `tools/extract_data.py` 從舊單檔抽取：51 模特兒、26 內建單品、270 Web 推薦、8 場景、22 縣市。
- 若要更新資料，改舊 `index.html` 後重跑抽取器，不要直接手改 `js/data/`。
- 本版不提交 `package.json` / `node_modules`，避免 Vercel 誤判為 Node.js 專案。
