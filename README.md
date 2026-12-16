# 极简图片下载器

在网页上点击图片即可下载原图。下载成功后，成功图标会出现在鼠标点击的位置。

- **触发方式**：鼠标中键点击图片；或按住 `Alt` 再点击鼠标左键。
- **下载反馈**：获取到图片地址、开始下载时就立即在点击位置显示 22px 绿色对勾；只有下载失败才变成红色叉号，不再显示转圈加载。
- **不做内容去重**：每次点击都会重新下载；同一张图片再次点击仍会保存。
- **抖音适配**：点击抖音页面上的透明遮罩、按钮或图片外层的非图片元素时，会向上查找图片容器并选择面积最大的可见图片。
- **文件名**：优先使用 `Content-Disposition`、图片 `alt` / `title`、下载属性、URL 文件名；自动清洗 Windows 非法字符。
- **大图支持**：通过隐藏 offscreen 文档或用户脚本内的 Blob 下载，避免 data URL 长度限制。
- **最近记录**：弹窗显示最近下载，只保存在本机。
- **站点适配**：X / Twitter 图片请求原图；微博图片升级为 large 尺寸。
- **Manifest V3 与用户脚本**：同一套核心逻辑同时提供 Chrome/Edge 扩展和 Tampermonkey 用户脚本，两者都不需要商店上架。

## 安装

### Edge + 篡改猴（推荐：不需要开发者模式）

篡改猴（Tampermonkey）用户脚本版本不需要开启开发者模式，也不需要把扩展留在浏览器里。

1. 在 Edge 中确认已安装篡改猴（Tampermonkey）扩展，并在 `edge://extensions` 的篡改猴「详细信息」中打开「允许用户脚本」开关（旧版 Edge 显示为「开发人员模式」开关，打开一次即可）。
2. 打开安装链接：<https://liusm640.github.io/ImageDownloader/image-downloader.user.js>
3. 篡改猴会打开安装页，确认脚本名称与版本 `4.2.0`，点击「安装」。
4. 首次跨域读取图片时，篡改猴可能提示允许访问所有网站（脚本声明了 `@connect *`），选择「始终允许」。
5. 打开任意有图片的网页，鼠标中键点击图片，或按住 `Alt` 再点左键，即可下载。

也可以在篡改猴控制台 → 实用工具 → 导入文件中，选择仓库里的 `docs/image-downloader.user.js`。

- 更新：脚本声明了 `@updateURL`，篡改猴会从 GitHub Pages 检查更新；不想自动检查可在篡改猴设置里关闭。
- 脚本菜单：点击篡改猴图标 →「极简图片下载器」→「查看最近下载」或「清除最近下载记录」。
- 本地文件加载：仓库中的 `docs/image-downloader.user.js` 即最终脚本，`release/image-downloader.user.js` 为同一份文件的发布副本。

### Chrome 网上应用店

> 发布完成后在此补充商店链接。

### 本地加载（开发）

1. 执行 `npm install`、`npm run build`。
2. 打开 `chrome://extensions`，开启右上角「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择本项目的 `dist/` 目录。

## 使用

| 操作 | 结果 |
| --- | --- |
| 鼠标中键点击图片 | 下载当前图片 |
| `Alt` + 鼠标左键点击图片 | 下载当前图片 |
| 点击工具栏图标（扩展版） | 查看触发方式与最近下载 |
| 篡改猴菜单 →「查看最近下载」 | 弹窗查看最近下载（脚本版） |
| 滚动页面 | 隐藏鼠标处的状态图标 |

获取到图片地址开始下载时，鼠标位置会立即出现绿色对勾；只有下载失败时才变为红色叉号，不再显示转圈加载。

## 权限说明

| 权限 | 用途 |
| --- | --- |
| `downloads` | 创建下载、监听完成状态、查询下载记录 |
| `storage` | 在本地保存最近下载记录 |
| `offscreen` | 在隐藏文档中创建临时 Blob URL，保存大图时不受 data URL 长度限制 |
| `<all_urls>` | 在任意网页识别图片点击，并从图片所在站点读取用户点击的图片 |

所有数据都在本机处理。图片直接从来源站点读取后保存到本机，不经过本项目服务器。详见 [隐私政策](PRIVACY.md)。

## 开发

```bash
npm install
npm run build            # 构建 dist/
npm run build:userscript # 生成 docs/image-downloader.user.js 与 release/image-downloader.user.js
npm test                 # 单元测试
npm run test:e2e         # 无头 Chrome for Testing 扩展端到端测试
npm run test:e2e:userscript # 无头 Edge 用户脚本端到端测试
npm run package          # 生成 release/*.zip
npm run build:release    # 一次生成扩展包和用户脚本
```

端到端测试需要 Chrome for Testing。默认读取 `.tmp/cft/chrome-win64/chrome.exe`，也可以用 `CHROME_PATH` 指定：

```bash
CHROME_PATH="C:/path/to/chrome.exe" npm run test:e2e
```

Chrome 正式版从 137 起不再支持 `--load-extension`，本地扩展自动化测试请使用 Chrome for Testing 或 Chromium。

用户脚本测试使用本机 Microsoft Edge（默认 `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`，可用 `EDGE_PATH` 覆盖），在无头 Edge 中注入 GM API 兼容层后运行打包产物，不依赖真实 Edge profile。

## 目录结构

```text
src/
  shared/       文件名、图片签名、平台 URL、消息协议
  background/   Service Worker：任务编排、最近下载记录
  content/      页面内：图片目标识别、鼠标处状态图标
  offscreen/    隐藏文档：跨域读取图片、计算哈希、创建 Blob URL、触发下载
  popup/        工具栏弹窗
  userscript/   Tampermonkey 用户脚本入口
tests/          单元测试
scripts/        构建、打包、E2E、图标生成、用户脚本构建
store-assets/   Chrome 网上应用店图标、截图、宣传图
docs/           GitHub Pages：主页、隐私政策、用户脚本、商店文案、发布记录
```

## 脚本版与扩展版差异

| 能力 | 扩展版 | 篡改猴脚本版 |
| --- | --- | --- |
| 中键 / Alt+左键下载 | 支持 | 支持 |
| 鼠标处状态图标 | 支持 | 支持 |
| 抖音非图片元素点击 | 支持 | 支持 |
| 同一图片重复点击 | 每次都会重新下载 | 每次都会重新下载 |
| 中文文件名、非法字符清洗 | 支持 | 支持 |
| 最近下载 | 弹窗查看 | 篡改猴菜单弹窗查看 |
| 数据存储 | `chrome.storage.local`（最近下载记录） | `GM_getValue` / `GM_setValue`（最近下载记录） |
| 跨域读取图片 | 后台 offscreen 文档 | `GM_xmlhttpRequest` |
| 需要开发者模式 | 本地加载时需要，商店安装不需要 | 不需要；篡改猴本身需打开「允许用户脚本」 |
| 安装包 | `release/image-downloader-v4.2.0.zip` | `docs/image-downloader.user.js` |

## 设计要点

- **内容脚本不直接下载**：页面脚本只识别图片并发送消息；跨域读取、校验、哈希和下载在后台完成。
- **下载完成才报成功**：监听 `chrome.downloads.onChanged`，状态变为 `complete` 后才显示成功图标。
- **下载文件名由下载属性决定**：offscreen 文档创建 `<a download="...">` 触发保存，保留中文和可读文件名。
- **状态图标不污染页面**：使用 Shadow DOM 和 `popover="manual"`，页面样式无法影响；`pointer-events: none` 不遮挡点击。
- **图标位置精确**：以点击坐标为圆心，距视口边缘时自动夹紧。
- **失败可回退**：下载中断、HTTP 错误、非图片响应、超时都有明确状态。
- **抖音点击兼容**：在 `douyin.com` 域名下，点击目标不在图片或其直接父元素时，向上查找最近包含图片的容器并选择面积最大的可见图片；同时兼容透明遮罩、按钮与 `sasaEzwA` 悬浮层。

## 已知限制

- 需要图片以 `<img>` 元素呈现；纯 CSS 背景图不会触发下载。
- 受站点登录态或防盗链保护的图片，下载结果取决于扩展读取图片时站点返回的内容。
- 图片大小上限 80 MB；超大图片会显示失败图标。
- 不做内容去重，同一张图片每次点击都会重新下载；同名文件是否自动追加序号由浏览器下载设置决定。

## License

[MIT](LICENSE)
