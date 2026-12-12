/**
 * 草稿汇总 — render 笔记 html 的子脚本
 * 优化：entitiesReloaded 自动刷新、防抖、DOM 增量更新、相对时间
 */

const LABEL_NAME = "scratchpadContent";
const REFRESH_DEBOUNCE_MS = 350;

const state = {
    drafts: [],
    draftMap: new Map(),
    loading: false,
};

let refreshTimer = null;
let entitiesHandlerBound = false;

const els = {
    loading: document.getElementById("loading-state"),
    empty: document.getElementById("empty-state"),
    error: document.getElementById("error-state"),
    errorMsg: document.getElementById("error-message"),
    cardsWrapper: document.getElementById("cards-wrapper"),
    countBadge: document.getElementById("draft-count"),
    refreshBtn: document.getElementById("refresh-btn"),
};

function switchView(view) {
    els.loading.style.display = view === "loading" ? "flex" : "none";
    els.empty.style.display = view === "empty" ? "flex" : "none";
    els.error.style.display = view === "error" ? "flex" : "none";
    els.cardsWrapper.style.display = view === "content" ? "grid" : "none";
}

function escapeHtml(str) {
    if (!str) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function formatRelativeTime(iso) {
    if (!iso) return "";
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "刚刚";
    if (mins < 60) return `${mins} 分钟前`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} 小时前`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days} 天前`;
    return iso.slice(0, 10);
}

async function searchDrafts() {
    const backendTask = (labelName) => {
        const notes = api.getNotesWithLabel(labelName);
        return notes
            .map((n) => {
                const attr = n.getLabel(labelName);
                return {
                    noteId: n.noteId,
                    title: n.title,
                    type: n.type,
                    content: attr ? attr.value : null,
                    lastModified: n.utcDateModified,
                };
            })
            .filter((item) => item.content && item.content.trim().length > 0)
            .sort((a, b) => new Date(b.lastModified) - new Date(a.lastModified));
    };

    return api.runOnBackend(backendTask, [LABEL_NAME]);
}

function updateCount(count) {
    els.countBadge.textContent = count;
    els.countBadge.style.display = count > 0 ? "inline-block" : "none";
}

function buildCardElement(draft) {
    const card = document.createElement("div");
    card.className = "drafts-card";
    card.dataset.noteId = draft.noteId;

    card.innerHTML = `
        <div class="drafts-card-header">
            <div class="drafts-card-title" title="${escapeHtml(draft.title)}">${escapeHtml(draft.title)}</div>
            <span class="drafts-card-time">${escapeHtml(formatRelativeTime(draft.lastModified))}</span>
            <button class="drafts-card-go-btn" type="button">
                <i class='bx bx-right-arrow-alt'></i> 前往
            </button>
        </div>
        <div class="drafts-card-content">${escapeHtml(draft.content)}</div>
    `;

    card.querySelector(".drafts-card-go-btn").addEventListener("click", () => {
        api.activateNote(draft.noteId);
    });

    return card;
}

function patchCardElement(card, draft) {
    card.querySelector(".drafts-card-title").textContent = draft.title;
    card.querySelector(".drafts-card-title").title = draft.title;
    card.querySelector(".drafts-card-time").textContent = formatRelativeTime(draft.lastModified);
    card.querySelector(".drafts-card-content").textContent = draft.content;
}

/**
 * 增量更新 DOM，避免整页清空重建导致「改了数据但界面不动」
 */
function renderCards(drafts) {
    if (!drafts || drafts.length === 0) {
        els.cardsWrapper.replaceChildren();
        switchView("empty");
        updateCount(0);
        state.draftMap.clear();
        return;
    }

    const nextMap = new Map(drafts.map((d) => [d.noteId, d]));
    const existingIds = new Set();

    for (const draft of drafts) {
        existingIds.add(draft.noteId);
        let card = els.cardsWrapper.querySelector(`[data-note-id="${draft.noteId}"]`);

        if (!card) {
            card = buildCardElement(draft);
            els.cardsWrapper.appendChild(card);
        } else {
            const prev = state.draftMap.get(draft.noteId);
            if (!prev || prev.content !== draft.content || prev.title !== draft.title || prev.lastModified !== draft.lastModified) {
                patchCardElement(card, draft);
            }
        }
    }

    els.cardsWrapper.querySelectorAll("[data-note-id]").forEach((card) => {
        if (!existingIds.has(card.dataset.noteId)) {
            card.remove();
        }
    });

    const fragment = document.createDocumentFragment();
    drafts.forEach((draft) => {
        const card = els.cardsWrapper.querySelector(`[data-note-id="${draft.noteId}"]`);
        if (card) fragment.appendChild(card);
    });
    els.cardsWrapper.replaceChildren(fragment);

    state.draftMap = nextMap;
    switchView("content");
    updateCount(drafts.length);
}

async function loadData(options = {}) {
    const { silent = false } = options;

    if (state.loading) return;
    state.loading = true;

    try {
        if (!silent) switchView("loading");
        const drafts = await searchDrafts();
        state.drafts = drafts;
        renderCards(drafts);
    } catch (err) {
        console.error("Draft summary load failed:", err);
        els.errorMsg.textContent = err.message || "未知错误";
        switchView("error");
    } finally {
        state.loading = false;
    }
}

function scheduleRefresh(options = {}) {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => loadData(options), REFRESH_DEBOUNCE_MS);
}

function shouldRefreshOnEntityChange(loadResults) {
    if (!loadResults) return false;

    const attrRows = loadResults.getAttributeRows?.() ?? [];
    if (attrRows.some((r) => r.name === LABEL_NAME)) {
        return true;
    }

    const noteRows = loadResults.getNoteRows?.("notes") ?? [];
    return noteRows.some((row) => state.draftMap.has(row.noteId));
}

function bindEntitiesReloaded() {
    if (entitiesHandlerBound) return;

    try {
        const el = api.$container?.[0] || document.getElementById("drafts-container");
        if (!el) return;

        const component = api.getComponentByEl(el);
        if (!component?.registerHandler) return;

        component.registerHandler("entitiesReloaded", ({ loadResults }) => {
            if (shouldRefreshOnEntityChange(loadResults)) {
                scheduleRefresh({ silent: true });
            }
        });

        entitiesHandlerBound = true;
    } catch (err) {
        console.warn("Draft summary entitiesReloaded bind failed:", err);
    }
}

function init() {
    if (els.refreshBtn) {
        els.refreshBtn.addEventListener("click", () => loadData());
    }

    bindEntitiesReloaded();
    loadData();
}

init();
