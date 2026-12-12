"""Pack the plugin sources in src/ into Trilium-importable zip archives.

Each archive mirrors what Trilium's own export produces, which its importer
walks path-segment by path-segment (function `P()` in `zipImportService`):

    !!!meta.json
    <Container>/                    <- directory entry: creates the container note
    <Container>/<file>              <- one file per note that has content

Directory entries are not cosmetic: `ct()` (the directory branch of the
importer) is the only thing that creates the container note. Without them the
children's parent id points at a note that was never created, and Trilium fails
with "Parent note 'xxx' was not found."

Usage:
    python build.py            # writes dist/*.zip
"""

from __future__ import annotations

import json
import os
import zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "src")
DIST = os.path.join(ROOT, "dist")
APP_VERSION = "0.108.0"


def note_id(seed: int) -> str:
    """Deterministic 12-char ID shaped like Trilium's own."""
    alphabet = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
    x = seed
    out = []
    for _ in range(12):
        x = (x * 1103515245 + 12345) & 0x7FFFFFFF
        out.append(alphabet[x % len(alphabet)])
    return "".join(out)


def label(name: str, value: str, position: int) -> dict:
    return {"type": "label", "name": name, "value": value, "isInheritable": False, "position": position}


def relation(name: str, value: str, position: int) -> dict:
    return {"type": "relation", "name": name, "value": value, "isInheritable": False, "position": position}


def note(note_id_value, title, note_type, mime, attributes, children,
         note_position=10, data_file_name=None, dir_file_name=None, fmt=None, is_expanded=False) -> dict:
    return {
        "isClone": False,
        "noteId": note_id_value,
        "notePath": ["root", note_id_value],
        "title": title,
        "notePosition": note_position,
        "prefix": None,
        "isExpanded": is_expanded,
        "type": note_type,
        "mime": mime,
        "attributes": attributes,
        "format": fmt,
        "dirFileName": dir_file_name,
        "dataFileName": data_file_name,
        "attachments": [],
        "children": children,
    }


def archive(name: str, container: dict, files: dict[str, str], dirs: list[str] | None = None) -> None:
    """Assemble one zip: meta + directory entries + one entry per file note.

    `dirs` defaults to the single top-level container directory; pass the full
    list when notes are nested (a note that owns children needs its own entry).
    """
    os.makedirs(DIST, exist_ok=True)
    out = os.path.join(DIST, name)
    meta = {"formatVersion": 2, "appVersion": APP_VERSION, "files": [container]}
    if dirs is None:
        dirs = [container["dirFileName"] + "/"]
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("!!!meta.json", json.dumps(meta, ensure_ascii=False, indent=2))
        for d in dirs:
            zf.writestr(d, "")
        for path, content in files.items():
            zf.writestr(path, content)
    print(f"{out}  ({os.path.getsize(out) // 1024} KB)")


def read(*parts: str) -> str:
    return open(os.path.join(SRC, *parts), encoding="utf-8").read()


def build_inline_tags() -> None:
    container = note(
        "root", "Inline Tags", "book", None, [], [
            note(note_id(41), "inline-tags.js", "code", "application/javascript",
                 [label("run", "frontendStartup", 10)], [], data_file_name="inline-tags.js"),
        ],
        dir_file_name="Inline Tags", is_expanded=True,
    )
    archive("inline-tags-plugin.zip", container,
            {"Inline Tags/inline-tags.js": read("inline-tags", "inline-tags.js")})


def build_draft() -> None:
    container = note(
        "root", "Draft Scratchpad", "book", None, [], [
            note(note_id(51), "draft.js", "code", "application/javascript;env=frontend",
                 [label("widget", "", 10)], [], data_file_name="draft.js"),
        ],
        dir_file_name="Draft Scratchpad", is_expanded=True,
    )
    archive("draft-plugin.zip", container,
            {"Draft Scratchpad/draft.js": read("draft", "draft.js")})


def build_draft_summary() -> None:
    """render 笔记 → html 模板笔记 → js/css 子笔记。

    Trilium 的渲染笔记约定：`~renderNote` 指向模板笔记，模板笔记下名为
    `js` / `css` 的子笔记会被自动注入到 HTML 里。所以这条链必须保持三层，
    拍平成兄弟节点脚本不会执行。
    """
    html_id = note_id(62)
    js_id = note_id(63)
    css_id = note_id(64)
    container = note(
        "root", "Draft Summary", "book", None, [], [
            note(note_id(61), "草稿汇总", "render", None,
                 [relation("renderNote", html_id, 10)], [
                     note(html_id, "html", "code", "text/html", [], [
                         note(js_id, "js", "code", "application/javascript;env=frontend",
                              [], [], data_file_name="draft-summary.js"),
                         note(css_id, "css", "code", "text/css",
                              [], [], data_file_name="draft-summary.css"),
                     ], data_file_name="draft-summary.html", dir_file_name="template"),
                 ], dir_file_name="drafts"),
        ],
        dir_file_name="Draft Summary", is_expanded=True,
    )
    archive(
        "draft-summary-plugin.zip",
        container,
        dirs=[
            "Draft Summary/",
            "Draft Summary/drafts/",
            "Draft Summary/drafts/template/",
        ],
        files={
            "Draft Summary/drafts/draft-summary.html": read("draft-summary", "draft-summary.html"),
            "Draft Summary/drafts/template/draft-summary.js": read("draft-summary", "draft-summary.js"),
            "Draft Summary/drafts/template/draft-summary.css": read("draft-summary", "draft-summary.css"),
        },
    )


if __name__ == "__main__":
    build_inline_tags()
    build_draft()
    build_draft_summary()
