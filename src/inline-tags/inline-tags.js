/*
 * 内联标签（Inline Tags）· Trilium 前端小插件 v1
 * ------------------------------------------------------------
 * 安装：把这条代码笔记放在任意位置，保留标签：
 *    #run=frontendStartup     启动时自动执行
 * 重启客户端后生效。
 *
 * 用法：
 *   正文里输入 #想法 再打一个空格（或回车）→ 变成胶囊标签
 *   点击胶囊 → 弹出含该标签的笔记列表
 *
 * 原理：
 *   CKEditor 5 没有“span 标签”这种对象，只有 model 属性。
 *   这里给 $text 注册 inlineTag 属性，并写一对转换器：
 *     downcast: inlineTag="想法"  →  <span class="tag" data-tag="想法">#想法</span>
 *     upcast  : <span class="tag"> →  inlineTag 属性
 *   标签是真的存在笔记 HTML 里：重开笔记、导出、同步都还在。
 *
 *   键盘监听挂在 document 捕获阶段（不绑定具体编辑器实例），
 *   因为 Trilium 会重建 CKEditor 实例，绑定实例会随重载失效。
 */

(function () {
    const STYLE_ID = "trilium-inline-tags-style";
    const CHIP_SELECTOR = "span.tag[data-tag]";
    const TRIGGER_RE = /#([^\s#<>\[\](){},.!?;:'"`，。！？；：、（）【】《》]+)$/u;
    const MAX_TAG_LENGTH = 40;

    const STYLE = `
    span.tag[data-tag] {
        display: inline-block;
        padding: 0 .45em;
        margin: 0 .1em;
        border-radius: .6em;
        background: rgba(96, 140, 210, .16);
        box-shadow: 0 0 0 1px rgba(96, 140, 210, .28) inset;
        color: inherit;
        font-size: .92em;
        line-height: 1.5;
        cursor: pointer;
        white-space: nowrap;
        transition: background .15s ease, box-shadow .15s ease;
    }
    span.tag[data-tag]:hover {
        background: rgba(96, 140, 210, .26);
        box-shadow: 0 0 0 1px rgba(96, 140, 210, .45) inset;
    }
    .inline-tag-popup {
        position: fixed;
        z-index: 10000;
        min-width: 220px;
        max-width: 380px;
        max-height: 320px;
        overflow: auto;
        padding: 6px;
        border-radius: 8px;
        background: var(--menu-background-color, #fff);
        box-shadow: 0 8px 28px rgba(20, 40, 80, .22), 0 0 0 1px rgba(20, 40, 80, .10);
        font-size: 13px;
    }
    .inline-tag-popup .hint {
        padding: 6px 8px;
        opacity: .6;
    }
    .inline-tag-popup button {
        display: block;
        width: 100%;
        padding: 6px 8px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: inherit;
        text-align: left;
        cursor: pointer;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .inline-tag-popup button:hover {
        background: var(--accented-background-color, rgba(96, 140, 210, .16));
    }`;

    function injectStyle() {
        if (document.getElementById(STYLE_ID)) return;
        const el = document.createElement("style");
        el.id = STYLE_ID;
        el.textContent = STYLE;
        document.head.appendChild(el);
    }

    const enhanced = new WeakSet();

    function enhanceEditor(editor) {
        if (!editor || !editor.model || enhanced.has(editor)) return;
        enhanced.add(editor);

        const schema = editor.model.schema;
        if (!schema.checkAttribute("$text", "inlineTag")) {
            schema.extend("$text", { allowAttributes: "inlineTag" });
        }

        editor.conversion.for("downcast").attributeToElement({
            model: "inlineTag",
            view: (value, { writer }) =>
                writer.createAttributeElement("span", { class: "tag", "data-tag": String(value) }, { priority: 7 }),
        });

        editor.conversion.for("upcast").elementToAttribute({
            view: { name: "span", classes: "tag" },
            model: {
                key: "inlineTag",
                value: (viewElement) =>
                    viewElement.getAttribute("data-tag") || (viewElement.getChild?.(0)?.data || "").replace(/^#/, ""),
            },
        });
    }

    function enhanceAll() {
        document.querySelectorAll(".ck-editor__editable").forEach((el) => {
            if (el.ckeditorInstance) enhanceEditor(el.ckeditorInstance);
        });
    }

    /* ---------- 输入 #tag + 空格/回车 → 胶囊 ---------- */

    function textBeforeCaret() {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount) return null;
        const node = sel.anchorNode;
        if (!node) return null;
        if (node.nodeType === Node.TEXT_NODE) {
            return { text: (node.textContent || "").slice(0, sel.anchorOffset), offset: sel.anchorOffset };
        }
        return { text: "", offset: 0 };
    }

    function convertOnKey(ev) {
        if (ev.isComposing) return;
        if (ev.key !== " " && ev.key !== "Enter") return;
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const editable = ev.target && ev.target.closest && ev.target.closest(".ck-editor__editable");
        if (!editable) return;
        const editor = editable.ckeditorInstance;
        if (!editor || !editor.model) return;

        const model = editor.model;
        const doc = model.document;
        if (!doc.selection.isCollapsed) return;
        const pos = doc.selection.getFirstPosition();
        if (!pos || !pos.parent) return;

        const block = pos.parent.is("element") ? pos.parent : pos.parent.parent;
        if (!block || block.is("element", "codeBlock")) return;

        const info = textBeforeCaret();
        if (!info) return;
        const m = info.text.match(TRIGGER_RE);
        if (!m) return;

        const tag = m[1].trim();
        if (!tag || tag.length > MAX_TAG_LENGTH || /^\d+$/.test(tag)) return;

        // 已经在胶囊里，别套娃
        try {
            const prev = [...model.createRange(pos.getShiftedBy(-1), pos).getItems()][0];
            if (prev && prev.getAttribute && prev.getAttribute("inlineTag")) return;
        } catch (e) {
            /* ignore */
        }

        ev.preventDefault();
        ev.stopPropagation();

        const trail = ev.key === " " ? " " : "\n";
        model.change((writer) => {
            const range = model.createRange(pos.getShiftedBy(-m[0].length), pos);
            writer.remove(range);
            const at = range.start;
            writer.insertText("#" + tag, { inlineTag: tag }, at);
            const afterChip = at.getShiftedBy(tag.length + 1);
            writer.insertText(trail, afterChip);
            writer.setSelection(afterChip.getShiftedBy(trail.length));
        });
    }

    /* ---------- 点击胶囊 → 列出包含该标签的笔记 ---------- */

    function showPopup(anchor, tag) {
        document.querySelector(".inline-tag-popup")?.remove();
        const popup = document.createElement("div");
        popup.className = "inline-tag-popup";

        const hint = document.createElement("div");
        hint.className = "hint";
        hint.textContent = "正在查找 #" + tag + " …";
        popup.appendChild(hint);

        const rect = anchor.getBoundingClientRect();
        popup.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 400)) + "px";
        popup.style.top = rect.bottom + 6 + "px";
        document.body.appendChild(popup);

        setTimeout(() => {
            const close = (e) => {
                if (!popup.contains(e.target)) {
                    popup.remove();
                    document.removeEventListener("mousedown", close, true);
                }
            };
            document.addEventListener("mousedown", close, true);
        }, 0);

        Promise.resolve(api.searchForNotes(tag))
            .then((notes) => {
                popup.textContent = "";
                const list = (notes || []).slice(0, 30);
                if (!list.length) {
                    const empty = document.createElement("div");
                    empty.className = "hint";
                    empty.textContent = "没有包含该标签的笔记";
                    popup.appendChild(empty);
                    return;
                }
                for (const note of list) {
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.textContent = note.title || "(无标题)";
                    btn.title = note.noteId;
                    btn.addEventListener("click", () => {
                        popup.remove();
                        api.openTabWithNote(note.noteId, true);
                    });
                    popup.appendChild(btn);
                }
            })
            .catch((e) => {
                popup.textContent = "";
                const err = document.createElement("div");
                err.className = "hint";
                err.textContent = "查询失败：" + (e && e.message ? e.message : e);
                popup.appendChild(err);
            });
    }

    function onClick(ev) {
        const chip = ev.target && ev.target.closest && ev.target.closest(CHIP_SELECTOR);
        if (!chip) return;
        const tag = chip.getAttribute("data-tag");
        if (!tag) return;
        ev.preventDefault();
        ev.stopPropagation();
        showPopup(chip, tag);
    }

    /* ---------- 启动 ---------- */

    /*
     * 兜底：如果插件比笔记正文加载得晚（比如重启时自动恢复了标签页），
     * 编辑器在解析阶段已经把 <span class="tag"> 丢掉了。这时用笔记原文重灌一次，
     * 让刚注册的 upcast 重新生效；只在“只有一个编辑器且当前数据里没有胶囊”时做，
     * 避免误伤用户正在编辑的内容。
     */
    function rehydrateRestoredEditor() {
        const editors = [...document.querySelectorAll(".ck-editor__editable")]
            .map((el) => el.ckeditorInstance)
            .filter((ed) => ed && typeof ed.getData === "function" && !ed.getData().includes("data-tag="));
        if (editors.length !== 1) return;
        const note = api.getActiveContextNote && api.getActiveContextNote();
        if (!note || typeof note.getContent !== "function") return;
        Promise.resolve(note.getContent())
            .then((html) => {
                if (typeof html !== "string" || !html.includes("data-tag=")) return;
                try {
                    editors[0].setData(html);
                } catch (e) {
                    /* ignore */
                }
            })
            .catch(() => {});
    }

    injectStyle();
    enhanceAll();
    rehydrateRestoredEditor();
    document.addEventListener("keydown", convertOnKey, true);
    document.addEventListener("click", onClick, true);

    const observer = new MutationObserver(() => enhanceAll());
    observer.observe(document.body, { childList: true, subtree: true });
    setInterval(enhanceAll, 3000);

    console.log("[inline-tags] loaded");
})();
