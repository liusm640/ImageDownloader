# 发布状态

- 版本：v4.1.0
- 单元测试：25/25 通过（含 6 项抖音点击目标识别测试）
- 扩展端到端测试：18/18 检查通过（无头 Chrome for Testing）
- 用户脚本端到端测试：16/16 检查通过（无头 Edge + GM API 兼容层）
- 前端验收：CONDITIONAL（G0/G1/G2/G4 通过；G3/G5 为人工签核项）
- GitHub：https://github.com/liusm640/ImageDownloader
- GitHub Pages：https://liusm640.github.io/ImageDownloader/
- 隐私政策：https://liusm640.github.io/ImageDownloader/privacy.html
- 篡改猴脚本安装链接：https://liusm640.github.io/ImageDownloader/image-downloader.user.js
- Chrome 扩展包：`release/image-downloader-v4.1.0.zip`
- 扩展包 SHA-256：`0221923b223c812e96d9c8914cac5188821e79a081454fba53c70a54090e80bd`
- 用户脚本：`docs/image-downloader.user.js`、`release/image-downloader.user.js`（同一份内容）
- 用户脚本 SHA-256：`6e012975268f374899560ae40ec42917d0e1a11feb5d93e0f41fa7c72e0cd0f3`
- 行为变更：去除 SHA-256 去重，每次点击都会下载；状态图标 22px 并加快动画；增加抖音非图片元素点击兼容。
- Chrome 网上应用店：暂缓。用户改用 Edge + 篡改猴方案，不需要开发者模式，也不需要上架商店。
- 已知未验证：未在用户真实的 Edge profile / 已装篡改猴中做人工安装验收；自动化测试使用无头 Edge + GM API 兼容层验证脚本逻辑与下载行为。抖音兼容目前通过单元测试验证目标识别逻辑，未在真实抖音页面做端到端点击测试。
