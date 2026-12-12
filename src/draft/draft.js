/**
 * 草稿录入组件 (Widget)
 * 
 * 功能：
 * 在右侧面板提供一个文本区域，用于快速记录当前笔记的草稿/备注。
 * 内容存储在当前笔记的 'scratchpadContent' 标签中。
 * 
 * 使用方法：
 * 1. 将此脚本导入 Trillium。
 * 2. 设置此笔记的类型为 "JS Frontend"。
 * 3. 给此笔记添加标签 #widget。
 */

const TPL = `
<style>
.scratchpad-widget {
    border: 1px solid var(--main-border-color);
    min-height: 10em;
    resize: vertical;
    width: 100%;
    font-family: var(--font-code); 
    background-color: var(--main-background-color);
    color: var(--main-text-color);
    padding: 8px;
    border-radius: 4px;
}
.scratchpad-widget:focus {
    border-color: var(--focus-indicator-color);
    outline: none;
}
.scratchpad-widget-close {
    position: absolute;
    top: 5px;
    right: 5px;
    cursor: pointer;
    opacity: 0.6;
}
.scratchpad-widget-close:hover {
    opacity: 1;
}
</style>
<button class="scratchpad-widget-close button-widget bx component icon-action bx-x" title="隐藏草稿栏"></button>
<textarea class="scratchpad scratchpad-widget" placeholder="在此输入草稿..."></textarea>
`;

class ScratchpadWidget extends api.RightPanelWidget {
    get contentLabelName() {
        return "scratchpadContent";
    }

    get contentLabel() {
        return this.note.getLabel(this.contentLabelName);
    }

    get hasContentLabel() {
        return this.note.hasLabel(this.contentLabelName);
    }

    isEnabled() {
        // 如果笔记有 #scratchpadWidgetDisabled 标签，则禁用此组件
        return super.isEnabled() && !this.note.hasLabel("scratchpadWidgetDisabled");
    }

    get widgetTitle() {
        return "草稿";
    }

    get parentWidget() {
        return "right-pane";
    }

    /**
     * 保存内容到后端
     * 使用 api.runOnBackend 在服务器端执行标签更新操作
     */
    async setContent(content = "") {
        await api.runOnBackend((noteId, value, labelName) => {
            const note = api.getNote(noteId);
            // 如果内容为空，移除标签以保持整洁
            if (!value || !value.trim()) {
                note.removeLabel(labelName);
            } else {
                // 设置或更新标签值
                note.setLabel(labelName, value);
            }
        }, [this.note.noteId, content, this.contentLabelName]);
    }

    async doRenderBody() {
        this.$body.html(TPL);
        this.$scratchpad = this.$body.find(".scratchpad");

        // 简单的防抖处理
        let debounceTimer;
        this.$scratchpad.on("input", event => {
            const value = this.$scratchpad.prop("value");
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
                this.setContent(value);
            }, 500); // 500ms 防抖
        });

        // 关闭/隐藏按钮逻辑
        this.$scratchpad_close_btn = this.$body.find(".scratchpad-widget-close");
        this.$scratchpad_close_btn.on("click", event => {
            this.toggleInt(false); // 隐藏当前 Widget
            this.triggerCommand('reEvaluateRightPaneVisibility'); // 如果右侧面板没东西了，自动收起

            // 在中间顶部工具栏添加一个按钮，用于重新打开草稿栏
            if (!document.querySelector(".floating-buttons-children .button-show-scratchpad")) {
                const htmlBtnStr = '<button class="button-widget button-show-scratchpad bx component bx-notepad" data-bs-toggle="tooltip" title="显示草稿" data-placement="bottom"></button>';
                const container = document.querySelector(".floating-buttons-children");
                if (container) {
                    container.insertAdjacentHTML('afterbegin', htmlBtnStr);
                    
                    // 绑定重新打开的事件
                    const btn = document.querySelector('.button-show-scratchpad');
                    const this_widget = this;
                    btn.addEventListener('click', function() {
                        this_widget.toggleInt(true); // 显示 Widget
                        this_widget.triggerCommand('reEvaluateRightPaneVisibility'); // 重新打开面板
                        this.remove(); // 移除临时按钮
                    });
                }
            }
        });
    }

    async refreshWithNote(note) {
        // 当切换笔记时刷新内容
        if (this.hasContentLabel) {
            const val = this.contentLabel.value;
            this.$scratchpad.text(val);
            this.$scratchpad.prop("value", val);
        } else {
            this.$scratchpad.text("");
            this.$scratchpad.prop("value", "");
        }
    }

    entitiesReloadedEvent({ loadResults }) {
        // 如果当前笔记内容或属性在其他地方被修改，刷新 Widget
        if (loadResults.isNoteReloaded(this.noteId) || loadResults.isNoteContentReloaded(this.noteId)) {
            this.refresh();
        }
    }
}

module.exports = new ScratchpadWidget();
