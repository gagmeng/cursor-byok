请从下方附件下载对应平台的安装包；Windows 同时提供便携版 ZIP。

## 模型图标

- 模型配置新增「图标」：可选择厂商标识、网站图标、Emoji 或自定义图片，显示在模型分组标题和模型下拉菜单的分组行前。
- 未手动设置时按 Base URL 自动识别厂商，并内置常用厂商标识、符号与 Emoji 可选。
- 「获取网站图标」由本地服务抓取站点图标并转成内嵌图片，只接受图片响应，单个图标上限 90 KB。

## 一次添加多个模型

- 添加模型时点「获取模型」，现在会在编辑器内展开多选面板：可以搜索、全选/全不选、逐项勾选，一次导入多个模型。
- 新模型的显示名称与备注默认就是模型名称，分组、图标、上下文等其余字段继承当前草稿。
- 已配置过的模型会被跳过而不是整批失败，导入完成后提示新增与跳过的数量。
- 编辑已有模型时点「获取模型」仍是原来的单选下拉行为，可继续微调后保存。

## 升级说明

- 新增数据库迁移 `0017_model_icon`，为模型表增加 `icon` 列；已有模型不受影响，图标留空时按地址自动识别。
- 更新提示与更新包格式保持不变。

## 验证

- 格式检查、Clippy、全量 Rust 测试、前端类型检查与构建已通过。
- 新增测试覆盖：批量导入只创建缺失项、重复导入不新增、无效模型整批不落库、图标往返不改变模型身份、网站图标抓取的 4 种响应形态。

---

## English summary

- **Model icons:** every model can carry a provider logo, site favicon, emoji or custom image, shown before the group title in the model page and in the grouped model dropdowns. Unset icons fall back to detecting the provider from the Base URL.
- **Add several models at once:** 「获取模型」 now opens a searchable multi-select panel inside the editor. Display name and note default to the model name, other fields inherit the current draft, and models that already exist are skipped instead of failing the whole batch.
- **Upgrade:** a new migration `0017_model_icon` adds the `icon` column; existing models keep working with automatic detection.
