# 发布状态

- 版本：v4.2.0
- 单元测试：29/29 通过（含抖音点击目标、模糊背景过滤、离屏幻灯片、点击坐标优先）
- 扩展端到端测试：18/18 检查通过（无头 Chrome for Testing）
- 用户脚本端到端测试：16/16 检查通过（无头 Edge + GM API 兼容层）
- 前端验收：CONDITIONAL（G0/G1/G2/G4 通过；G3/G5 为人工签核项）
- GitHub：https://github.com/liusm640/ImageDownloader
- GitHub Pages：https://liusm640.github.io/ImageDownloader/
- 隐私政策：https://liusm640.github.io/ImageDownloader/privacy.html
- 篡改猴脚本安装链接：https://liusm640.github.io/ImageDownloader/image-downloader.user.js
- Chrome 扩展包：`release/image-downloader-v4.2.0.zip`
- 扩展包 SHA-256：`c8f061139552beaf135703d9fe3d6f1742f4f84ec1410539730262ff976f1909`
- 用户脚本：`docs/image-downloader.user.js`、`release/image-downloader.user.js`（同一份内容）
- 用户脚本 SHA-256：`8d0264ee7226ff97393c90b98d2e23f3ff5f32ce20fff6444ff2e0bf8d9d3381`
- 行为：去除 SHA-256 去重，每次点击都会下载；状态图标 22px；获取到图片地址开始下载即显示绿色对勾，仅下载失败时切换为红色叉号，不再显示转圈；支持抖音非图片元素点击，排除模糊背景与离屏幻灯片，按点击坐标选择当前可见主图。
- 抖音实页调试：在 ego lite 的抖音图文弹窗 DOM 上注入用户脚本（GM API 兼容层），点击遮罩与图片中心均选中当前可见主图；主图 URL 请求返回 200 image/webp；生成 `oMA9DEwv...webp` 形式的文件名。
- Chrome 网上应用店：暂缓。用户改用 Edge + 篡改猴方案，不需要开发者模式，也不需要上架商店。
- 已知未验证：未在用户真实的 Edge profile / 已装篡改猴中做人工安装验收；抖音实页验证使用注入脚本和 GM 兼容层，未通过真实篡改猴网络栈。
