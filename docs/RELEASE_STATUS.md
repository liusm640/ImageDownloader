# 发布状态

- 版本：v4.0.0
- 单元测试：22/22 通过（新增 3 项 SHA-256 回退测试）
- 扩展端到端测试：18/18 检查通过（无头 Chrome for Testing）
- 用户脚本端到端测试：15/15 检查通过（无头 Edge + GM API 兼容层）
- 前端验收：CONDITIONAL（G0/G1/G2/G4 通过；G3/G5 为人工签核项）
- GitHub：https://github.com/liusm640/ImageDownloader
- GitHub Pages：https://liusm640.github.io/ImageDownloader/
- 隐私政策：https://liusm640.github.io/ImageDownloader/privacy.html
- 篡改猴脚本安装链接：https://liusm640.github.io/ImageDownloader/image-downloader.user.js
- Chrome 扩展包：`release/image-downloader-v4.0.0.zip`
- 扩展包 SHA-256：`617fba918cd47aebf4a3b1acc240e4a82e2d698dea6e5529c2c42d976ecff0b6`
- 用户脚本：`docs/image-downloader.user.js`、`release/image-downloader.user.js`（同一份内容）
- 用户脚本 SHA-256：`a4c07668842dd6983ce32bdcfaab8181f90015a3b01198a32e30bb1604b1dc5f`
- Chrome 网上应用店：暂缓。用户改用 Edge + 篡改猴方案，不需要开发者模式，也不需要上架商店。
- 已知未验证：未在用户真实的 Edge profile / 已装篡改猴中做人工安装验收；自动化测试使用无头 Edge + GM API 兼容层验证脚本逻辑与下载行为。
