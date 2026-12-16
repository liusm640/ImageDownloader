# 更新记录

## 4.1.1 — 2026-12-16

### 抖音实页修复

- 修复抖音图文/多图弹窗中会选中模糊背景图、或切换到其他图片后仍下载第一张的问题：候选图片排除 CSS `filter: blur()` 与 `backgroundCover`，按与视口的交集面积判断是否可见，并结合点击坐标优先选择指针下方的图片。
- 保留点击透明遮罩、按钮、播放图标与深层父元素时的查找能力；在真实抖音图文弹窗 DOM 上验证点击遮罩与图片中心都能选中当前可见主图。
- 抖音图片文件名去掉 `~tplv-...` 处理参数，保留签名 URL 不变，生成如 `oMA9DEwv....webp` 的可读文件名。
- 单元测试增至 29/29，新增模糊背景过滤、离屏幻灯片、点击坐标优先与抖音文件名测试。

## 4.1.0 — 2026-12-16

### 抖音支持

- `src/content/image-target.js` 增加 `douyin.com` 兼容：点击透明遮罩、按钮、`sasaEzwA` 悬浮层或图片外层的非图片元素时，向上查找最近包含图片的容器，并选择面积最大的可见图片；同时检查点击元素自身是否包含图片。
- 图片可用性判断新增尺寸下限，忽略损坏、隐藏和小于 16px 的图标。
- 新增 6 项 `image-target` 单元测试，覆盖抖音遮罩、深层父元素、按钮、子容器、无效图片与非抖音页面行为。

### 去除哈希去重

- 扩展与篡改猴用户脚本都移除 SHA-256 计算、去重索引和重复跳过逻辑；同一张图片每次点击都会重新下载。
- 移除 `src/shared/sha256.js` 及对应测试，移除 `MAX_DEDUPE_ENTRIES` 与扩展的 `dedupeIndex` 存储写入（升级时清理旧键）。
- 用户脚本存储只保留最近下载记录，菜单命令改为「清除最近下载记录」。

### 状态图标

- 鼠标处状态图标由 30px 缩小为 22px，内部 SVG 由 17px 缩小为 13px。
- 入场动画 150ms → 90ms，下载中旋转 750ms → 600ms，成功提示停留 950ms → 600ms，失败提示 1900ms → 1500ms，默认停留 1000ms → 800ms。

### 验证

- 单元测试 25/25 通过。
- 扩展端到端测试 18/18 通过（无头 Chrome for Testing）。
- 用户脚本端到端测试 16/16 通过（无头 Edge + GM API 兼容层），包含重复点击仍触发下载、22px 图标与最近下载存储检查。

## 4.0.0 — 2026-12-16

### 篡改猴脚本（Edge / Tampermonkey）

- 新增 `src/userscript/` 入口与 `scripts/build-userscript.mjs`，生成 `docs/image-downloader.user.js`（GitHub Pages 安装链接）与 `release/image-downloader.user.js`。
- 复用 `shared`、`content` 核心模块：点击识别、鼠标处状态图标、文件名清洗、图片类型校验、SHA-256 去重。
- 图片读取走 `GM_xmlhttpRequest`（`@connect *`），下载走临时 Blob URL + `<a download>`，保留中文文件名。
- 存储走 `GM_getValue` / `GM_setValue`，篡改猴菜单提供「查看最近下载」「清除下载记录与去重索引」。
- 新增纯 JS SHA-256 回退实现，脚本在 HTTP 页面（无 `crypto.subtle`）也能去重；22 项单元测试全部通过。
- 新增无头 Edge 用户脚本端到端测试（`npm run test:e2e:userscript`），15 项检查全部通过。
- 脚本不需要开发者模式；篡改猴自身在 Edge 新版需要打开一次「允许用户脚本」开关。

## 4.0.0 — 2026-12-16（扩展版）

### 架构

- 拆分为 `shared`、`background`、`content`、`offscreen`、`popup` 五个模块，使用 esbuild 打包。
- 内容脚本只负责识别图片和展示状态；下载、校验、哈希、去重由后台与 offscreen 文档完成。
- 引入消息协议、请求 ID 与逐帧状态回传，支持 iframe 与并发点击。

### 下载可靠性

- 移除所有图片硬编码抖音 `Referer` / `Origin` 的行为。
- 下载前校验响应状态、大小、MIME 与图片魔数，拒绝 HTML 错误页。
- 使用 offscreen 文档创建 Blob URL，通过 `<a download>` 保存，保留中文文件名并规避 data URL 大小限制。
- 下载完成（`complete`）后才显示成功图标；中断、超时、404、非图片响应均显示失败图标。
- 按 SHA-256 去重，并通过 `chrome.downloads.search` 确认已保存文件仍然存在。

### 文件名

- 支持 `Content-Disposition` 的 RFC 5987 文件名、带引号文件名与普通文件名。
- 清洗 Windows 非法字符、保留设备名、首尾点与空格，限制文件名长度。
- 按 MIME / 图片魔数补全正确扩展名。

### 鼠标处反馈

- 状态图标以点击坐标为圆心，距视口边缘自动夹紧。
- 使用 Shadow DOM 与 `popover="manual"` 隔离页面样式。
- 支持下载中、成功、重复、失败四种状态；滚动页面立即清除。
- 支持 `prefers-reduced-motion`，带 `role="status"` 与中文 `aria-label`。

### 其他

- 新增工具栏弹窗：触发说明、最近下载、清除记录。
- 新增扩展图标、商店截图、宣传图与隐私政策页面。
- 新增 19 项单元测试与无头 Chrome 端到端测试。
