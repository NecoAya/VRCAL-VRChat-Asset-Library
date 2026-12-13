# 本地搜索与开发测试

## 参考并应用的做法

- [TagSpaces 保存检索](https://docs.tagspaces.org/quick-access/)：智能视图与虚拟组织，不在原素材旁写标签文件。
- [TagSpaces 网格选择](https://docs.tagspaces.org/perspectives/grid/#selecting-files-and-folders)：按已筛选顺序连续多选。
- [Zotero 链接文件](https://www.zotero.org/support/attaching_files)：原位置引用与应用缓存分别管理。
- [KonoAsset](https://github.com/siloneco/KonoAsset) 与 [VRC Avatar Explorer](https://github.com/puk06/VRC-Avatar-Explorer)：商品编号、作者、本地路径和支持模型分别记录，推断信息保留来源。
- [SQLite FTS5](https://sqlite.org/fts5.html)：中文短词与混合文件名实测后采用组合索引。

## 可复验测试

`npm test` 使用临时测试目录，不写入用户素材。实际素材审计脚本为 `scripts/audit.cjs`：先运行建立源目录清单，再用 `--compare` 比较文件尺寸、修改时间及抽样哈希。测试运行数据保存在工作目录中，不属于可发布源码。

仅测试工具可使用以下环境变量建立独立资料库：`VRC_LIBRARY_DATA_DIR`、`VRC_LIBRARY_ROOT`、`VRC_LIBRARY_NO_NETWORK`、`VRC_LIBRARY_NO_AUTOSCAN`、`VRC_LIBRARY_TEST_HIDDEN`。显式测试数据目录覆盖允许使用隔离的 C 盘工作目录；正常界面选择禁止 C 盘。迁移 GUI 测试可使用 `VRC_LIBRARY_NO_RELAUNCH` 和 `VRC_LIBRARY_LOCATION_FILE`。正常运行不需要这些设置。
