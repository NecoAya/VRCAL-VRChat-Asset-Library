# VRCAL · VRChat 本地素材管理器

<img src="assets/library.png" alt="VRC 素材库" width="76" />

下载了一件衣服，只记得是上周买的、适配 Airi，忘了文件名？把素材文件夹拖进 VRCAL，就能按封面、角色、标签和入库时间找回来。找到后可以直接打开文件夹、预览模型，或导入 Unity 工程。

**Windows x64**　·　[正式版 1.4.3](https://github.com/NecoAya/VRCAL-VRChat-Asset-Library/releases/tag/v1.4.3)　·　[体验新版 1.5.0-preview.5](https://github.com/NecoAya/VRCAL-VRChat-Asset-Library/releases/tag/v1.5.0-preview.5)　·　[更新记录](CHANGELOG.md)

[简体中文指南](docs/USER_GUIDE.md)　·　[English](docs/QUICK_START.en.md)　·　[日本語](docs/QUICK_START.ja.md)

## 下载后怎么用

1. 打开上面的发布页。在 **Assets** 里下载文件名以 **-x64-Folder.zip** 结尾的压缩包，完整解压到新文件夹，双击 **VRC素材库.exe**。也可以下载以 **-x64.exe** 结尾的单文件版。Source.zip 是给开发者的源码。
2. 第一次打开，选一个 C 盘以外的文件夹存放整理记录。把素材、整理记录、备份分开放。
3. 把平时存衣服和模型的文件夹拖进 **全部素材**。现在就能离线搜索。要查 BOOTH 商品和封面，打开 **联网**，点 **在线补全**。多个商品都像时，在 **匹配确认** 里自己挑。
4. 点卡片看详情，右键可 **打开所在文件夹** 或 **3D 预览**。在预览版按 **F1**，输入“封面”“解压”等关键词就能查步骤。

日常使用推荐正式版。单文件正式版可在应用内检查更新，目录版请下载新版到新文件夹。试用预览版前，请先到 **设置与备份** 导出备份，关闭旧版再启动新版。预览版单独下载。

## 一张卡关联多件商品

在「匹配确认」选择「加入关联商品」，套装、特典和单品都能保留。也可以在素材详情粘贴链接。 用商品说明、子文件夹编号和适配角色核对候选。封面在本机比较，闲鱼包单独处理。 在 AI 增强匹配中可单独开启「AI 核对商品详情」。AI 只推荐候选，最终由你选择。

## 找不到原商品时，再试一次 AI 补搜

**匹配确认 → AI 增强匹配**。选择服务商，填 API 密钥，勾选开关并保存。应用会在常规搜索没有可靠结果时尝试两组补充检索词，把真实 BOOTH 商品留给你确认。此项默认关闭，常规匹配无需 API 密钥。

## 打开时找不到 library.sqlite？

先检查磁盘和回收站。移动过资料库就点 **重新定位已有资料库**。从 1.5.0-preview.5 开始，可以直接在启动窗口 **从备份恢复**。没有可用备份时，可以 **新建空库**，再添加原素材文件夹。[查看恢复步骤](docs/RELEASE_1.5.0-preview.5.zh-CN.md)

## 文件名改过，还能找回商品吗？

刷新素材后打开联网补全。VRCAL 会看 Unity 包内的店铺和商品名，去 BOOTH 核对。遇到多款或同名商品，打开 **匹配确认** 看候选。工程备份会放进 **已隐藏素材**，原文件留在原处。

## 试试新版的找衣服方式

- **只看最近入库的压缩包**。搜“礼裙”，点 **筛选 → 近 7 天入库**，文件类型选 **压缩包**，在排除关键词里填“旧版 试用”。常用条件可以保存成智能视图。
- **挑一件适合角色的衣服**。勾选 2 到 4 件，点 **对比素材**。对照本地文件适配的角色和商品页列出的角色，想快速看区别就勾选 **只看不同项**。

[看图跟做](docs/FIND_AND_COMPARE.zh-CN.md)　·　[本次更新详情](docs/RELEASE_1.5.0-preview.5.zh-CN.md)

![在更多筛选中选择近 7 天入库、压缩包并排除旧版和试用](docs/images/library-filters.png)

## 还能做什么

| 我想做的事 | 从这里开始 |
| --- | --- |
| 整理旧文件夹、给压缩包配封面 | [扫描与封面](docs/SCANNING_AND_COVERS.zh-CN.md) |
| 管理收藏、批量加标签、隐藏素材、恢复备份 | [使用指南](docs/USER_GUIDE.md) |
| 从 BOOTH 或百度网盘下载，把模型包和材质包一起解压入库 | [下载与解压](docs/DOWNLOADS.zh-CN.md) |
| 离线看衣服款式，和自己的角色摆在一起看 | [3D 预览](docs/MODEL_PREVIEW.zh-CN.md) |
| 读取工程内商品、导入衣服、用 Modular Avatar 装配 | [改模工作台](docs/AVATAR_WORKBENCH.zh-CN.md) · [公开插件](docs/PUBLIC_PLUGINS.zh-CN.md) |

扫描和标注会保留原文件的名称和位置。**隐藏** 只影响图库显示，**删除** 会把选中的文件或整个文件夹移入系统回收站。解压会新建目录，原 ZIP 默认保留。导入会写入选中的 Unity 工程。资料库备份只保存整理信息和封面，原素材与工程要另外备份。

[隐私说明](docs/PRIVACY.zh-CN.md)　·　[用户协议](docs/USER_AGREEMENT.zh-CN.md)　·　[第三方组件与参考来源](THIRD_PARTY_NOTICES.md)　·　[依赖许可](licenses/README.md)

## 交流与反馈

打开 **贡献者与社区 → 加群聊天** 扫码，或在 QQ 搜索 **274544033**。项目由 [NecoAya／八云绫](https://github.com/NecoAya) 发起。

- [提问题或建议](https://github.com/NecoAya/VRCAL-VRChat-Asset-Library/issues/new/choose) · [讨论用法](https://github.com/NecoAya/VRCAL-VRChat-Asset-Library/discussions)。请附版本号、操作步骤和预期结果。截图请遮住账号、聊天和私人路径，保留出错位置即可。
- [安全问题请私下报告](SECURITY.md)。请保管好登录信息、付费素材和个人资料库。
- [贡献指南](CONTRIBUTING.md) · [路线图](docs/ROADMAP.md) · [社区治理](GOVERNANCE.md) · [行为准则](CODE_OF_CONDUCT.md)。欢迎通过 PR 改进程序、翻译和文档。

## 从源码运行

在 Windows x64 上准备 Node.js 24 和 npm，在仓库根目录运行以下命令。

```powershell
npm ci
npx install-electron
npm run check
npm test
npm run dev
```

运行 `npm run package` 生成免安装程序，输出到仓库旁的 `build-stage` 文件夹。[本地搜索和测试](docs/LOCAL_SEARCH.md) · [发布说明](docs/RELEASING.md) · [Windows CI](https://github.com/NecoAya/VRCAL-VRChat-Asset-Library/actions/workflows/ci.yml)

## 许可

当前项目采用自定义的 [VRCAL 社区协作许可 1.0](LICENSE)，源码可见。欢迎通过 Fork 和 PR 向本仓库提交修改，官方版本由本仓库统一发布。受这份许可覆盖的代码及衍生版本不得擅自独立发行、闭源再发布或售卖。适用范围与例外见许可全文。

v1.3.0 及更早版本已按 GPL 发布的内容保留原授权。旧版官方下载附件已撤下，历史提交和标签仍可查阅。[许可变更说明](docs/LICENSING.md)
