# 更新记录

## 4.0.0 — 2026-12-16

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
