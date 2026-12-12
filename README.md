# Trilium 插件集

三个自用的 [Trilium](https://triliumnotes.org/)（TriliumNext 0.108）前端插件：把笔记写得更顺手的输入件、草稿件和汇总面板。

| 插件 | 一句话 | 形态 | 状态 |
| --- | --- | --- | --- |
| **内联标签 Inline Tags** | 正文里 `#标签` 变成胶囊，点开看相关笔记，标签真存进 HTML | `#run=frontendStartup` 脚本 | 可用，已实测 |
| **草稿 Draft** | 右侧栏一个随手记草稿的输入框，内容存进当前笔记的标签 | `#widget` 组件 | 可用 |
| **草稿汇总 Draft Summary** | 把所有带草稿的笔记收成卡片墙 | `~renderNote` 渲染笔记 + 模板下的 `js` / `css` 子笔记 | 可用，已实测 |

导入包在 [`dist/`](dist/)，源码在 [`src/`](src/)。

## 安装

1. 下载 `dist/` 里对应的 zip。
2. 在 Trilium 里右键任意笔记 → **导入** → 选 zip。
3. **取消勾选「安全导入」**。
   Trilium 的安全导入会把可执行笔记的标签停用（`#run` → `#disabled:run`、`#widget` → `#disabled:widget`），
   插件就不会跑。
4. 重启客户端（或 `Ctrl+R` 重载界面）。

装完在「功能插件 / 导入的目录」下会多出对应笔记，**别改它们的标题和标签**。

## 内联标签 Inline Tags

正文里输入 `#想法` 再打一个空格（或回车），它会变成一行胶囊：

```html
<span class="tag" data-tag="想法">#想法</span>
```

- 这是笔记 HTML 里的真实节点，不是编辑器里的装饰：重开、导出、同步都还在。
- 点胶囊 → 弹出包含该标签的笔记列表。
- 退格删掉胶囊，就像删一个字符。

![点击胶囊后的检索弹层](assets/inline-tags-popup.png)

**为什么必须是个插件**：Trilium 默认关闭 `textNoteHtmlSupportEnabled`，编辑器拿到的通用 HTML 白名单是空的
（`allow: []`，只额外排除 `div`），`span.tag` 在解析阶段就会被丢掉。要么全局打开 HTML 支持，要么自己注册转换器 ——
这里选了后者，不动你的全局设置。

实现要点：CKEditor 5 里没有「标签对象」，只有 model 属性。给 `$text` 扩展 `inlineTag` 属性，
downcast 写 `span[data-tag]`、upcast 读回来，两段转换器都走公开 API（`schema.extend` / `conversion.for(...)`）。

## 草稿 Draft

右侧栏出现「草稿」输入框，内容存在**当前笔记**的 `#scratchpadContent` 标签里（500ms 防抖写入）。
点右上角 × 收起后，页面顶部会出现一个便签图标，点它重新打开。
不想要某个笔记的草稿框：给该笔记加 `#scratchpadWidgetDisabled`。

注意：内容塞进标签值里，适合短草稿；很长的内容建议用子笔记。

## 草稿汇总 Draft Summary

一个渲染笔记把所有带 `#scratchpadContent` 标签的笔记收成卡片墙：标题、草稿摘要、相对时间、
草稿总数都没问题，点卡片跳到对应笔记，右上角可以手动刷新（`entitiesReloaded` 也会自动刷新）。

它是 Trilium 的 **render note 模板**写法，一共四条笔记，层级不能拆：

```
Draft Summary/                 # 容器（导入时建的目录）
Draft Summary/drafts/          # 草稿汇总  ← type=render，relation: renderNote → html 笔记
Draft Summary/drafts/draft-summary.html   # 模板 HTML（type=code, text/html）
Draft Summary/drafts/template/            # 模板的目录
Draft Summary/drafts/template/draft-summary.js   # 标题就是 js
Draft Summary/drafts/template/draft-summary.css  # 标题就是 css
```

Trilium 渲染笔记的约定：`~renderNote` 关系指向模板笔记，模板笔记下**标题为 `js` / `css` 的子笔记**
会自动注入。所以这三个文件不能拍平成兄弟节点——拍平了 HTML 会渲染，但脚本不跑，界面会一直停在
「正在搜索草稿…」。

导入时 Trilium 会重新生成 noteId，同时把 `renderNote` 关系的值重映射到新的 html 笔记 id
（`zip.ts` 里的 `noteIdMap` / `mapArchiveNoteId`），所以不需要手动连关系。
万一界面空白，检查那条渲染笔记的 `~renderNote` 是否指向 `html` 笔记。

## 兼容性

- Trilium **0.108.0**（TriliumNext 系列）实测。
- 插件只用了公开接口：`api.*`、CKEditor 的 `schema`/`conversion`、widget 基类。
- 大版本升级后如果 CKEditor 内部结构变了，内联标签可能需要小改。

## 从源码构建

```bash
python build.py          # 生成 dist/*.zip
```

`build.py` 手工拼 Trilium 的导入格式（`!!!meta.json` + 目录条目 + 每个有内容的笔记一个文件）。
目录条目（`<Container>/`）不是装饰：导入器靠它建容器笔记，少了会报
`Parent note 'xxx' was not found.`。

## License

MIT，见 [LICENSE](LICENSE)。
