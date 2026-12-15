# Chrome 网上应用店提交手册

## 前置条件

- Google 账号已完成重新验证（ego lite task space 61）。
- 已登录 Chrome Web Store Developer Dashboard：https://chromewebstore.google.com/devconsole
- 扩展包：`release/image-downloader-v4.0.0.zip`
  - SHA-256：`617fba918cd47aebf4a3b1acc240e4a82e2d698dea6e5529c2c42d976ecff0b6`

## 提交步骤

1. 打开 Developer Dashboard，点击「新增项目」。
2. 上传 `release/image-downloader-v4.0.0.zip`。
3. 填写「商品详情」：
   - 名称：极简图片下载器
   - 简短说明：中键或 Alt+左键点击网页图片即可下载原图，SHA-256 去重，成功后鼠标处即时显示图标。
   - 详细说明：见 `docs/STORE_LISTING.md`。
   - 类别：工具
   - 语言：中文（简体）
   - 图标：`store-assets/icon-128.png`
   - 截图：`store-assets/screenshot-01.png`、`store-assets/screenshot-02.png`
   - 宣传图：`store-assets/promo-440x280.png`
4. 填写「隐私权规范」：
   - 单一用途：当用户主动点击网页图片时，将图片保存到本机。
   - 权限理由：见 `docs/STORE_LISTING.md` 的「权限理由」。
   - 远程代码：否。
   - 数据使用：不收集用户数据。
   - 隐私政策网址：https://liusm640.github.io/ImageDownloader/privacy.html
   - 主页：https://liusm640.github.io/ImageDownloader/
   - 支持网址：https://github.com/liusm640/ImageDownloader/issues
5. 填写「发布范围」：
   - 可见性：公开
   - 价格：免费
   - 地区：所有地区
6. 点击「提交审核」。
7. 记录提交状态、项目 ID、审核状态，并更新 `docs/RELEASE_STATUS.md`、`README.md`、`docs/index.html`。

## 验证

- Dashboard 项目状态显示「审核中」或「已发布」。
- 公开商店 URL 可访问，扩展名称、版本 4.0.0、图标和截图正确。
- 审核通过后，在非开发者模式 Chrome 中从商店安装，点击图片验证成功图标位于鼠标处。

## 可能的前置检查

- Developer Dashboard 首次使用需要完成发布者注册与开发者协议确认。
- 若要求交易者身份或地址验证，按 Dashboard 提示补充。
- 若审核要求补充权限说明，引用 `docs/STORE_LISTING.md` 中对应条目。
