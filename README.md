# 四季男装搭配图集

**[打开在线图集](https://cxy0714.github.io/menswear-gallery/)** · [我的收藏](https://cxy0714.github.io/menswear-gallery/?view=my-favorites) · [收藏快照](https://cxy0714.github.io/menswear-gallery/?view=favorites) · [维护者主页](https://cxy0714.github.io/)

把国内外男装秀场、Lookbook 和品牌广告放在同一张照片图墙里。从整套造型到局部细节，都可以按品牌、年份、季节和发布形式翻看。

## 浏览照片

首页按系列铺开照片。点单张照片可放大和前后翻看，点爱心可收藏照片或整个系列。线上图片来自发布方的嵌入图片或分享预览，系列和大图都附有来源链接。

## 我的收藏

点爱心即可把照片或系列保存在当前浏览器。点页头的「我的收藏」查看，刷新或重新打开图集后也能找到。

需要跨设备同步时，在「我的收藏」页点「跨设备同步」，填入带 `gist` 权限的 GitHub 令牌并登录。图集会在该 GitHub 账号下找到收藏 Gist，首次使用时会创建一个未公开列出的 Gist。

登录后，当前浏览器会记住令牌，并在打开图集和收藏有改动时自动同步。点「退出同步」会清除当前浏览器里的令牌。换设备时，用同一 GitHub 账号的令牌登录即可。

## 公开收藏快照

图集页头的「收藏快照」展示维护者的收藏。可直接翻看照片、按品牌筛选，或打开系列来源。

GitHub Actions 每月 1 日北京时间 09:15 更新快照并发布到 GitHub Pages。工作流从仓库的 `MENSWEAR_SNAPSHOT_GIST_ID` secret 读取未公开列出的 Gist 地址标识。[查看工作流](https://github.com/cxy0714/menswear-gallery/actions/workflows/pages.yml)

维护者可以用 `python scripts/publish_favorite_snapshot.py` 生成 `favorites-snapshot.js`。加上 `--publish` 会通过已登录的 GitHub CLI 更新仓库里的快照文件。

## 本地运行

双击 `index.html`，或通过静态服务器访问该目录。`catalog.js` 保存系列目录和旧收藏标识。`public-photos.js` 保存直接显示的预览地址及来源页。
