"""Extract reusable data constants from the legacy single-file app into ES modules.

Run:  py v2/tools/extract_data.py
Input: index.html (legacy, untouched)
Output: v2/js/data/*.js
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LEGACY = ROOT / "index.html"
OUT = ROOT / "v2" / "js" / "data"


def extract_literal(text: str, marker: str) -> str:
    """Return the first balanced [...] / {...} literal after marker."""
    start = text.find(marker)
    if start < 0:
        raise ValueError(f"marker not found: {marker}")
    open_at = start + len(marker)
    while open_at < len(text) and text[open_at] not in "[{":
        open_at += 1
    if open_at >= len(text):
        raise ValueError(f"no literal after marker: {marker}")

    opening = text[open_at]
    closing = "]" if opening == "[" else "}"
    depth = 0
    in_string = False
    quote = ""
    escaped = False
    for i in range(open_at, len(text)):
        ch = text[i]
        if in_string:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == quote:
                in_string = False
            continue
        if ch in ('"', "'", "`"):
            in_string = True
            quote = ch
        elif ch == opening:
            depth += 1
        elif ch == closing:
            depth -= 1
            if depth == 0:
                return text[open_at : i + 1]
    raise ValueError(f"unbalanced literal after marker: {marker}")


def parse_jsonish(literal: str):
    """JSON.parse with JS-ish tolerance: strip trailing commas, quote bare keys."""
    cleaned = re.sub(r",\s*([}\]])", r"\1", literal)
    cleaned = re.sub(r"([{,]\s*)([A-Za-z_$][\w$]*)\s*:", r'\1"\2":', cleaned)
    cleaned = cleaned.replace("'", '"')
    return json.loads(cleaned)


def module(name: str, export: str, value) -> str:
    body = json.dumps(value, ensure_ascii=False, indent=2)
    return (
        f"// Auto-extracted from the legacy index.html by v2/tools/extract_data.py.\n"
        f"// Do not edit by hand; re-run the extractor instead.\n"
        f"export const {export} = {body};\n"
    )


def main() -> None:
    text = LEGACY.read_text(encoding="utf-8")
    OUT.mkdir(parents=True, exist_ok=True)

    models = parse_jsonish(extract_literal(text, "let modelFiles ="))
    wardrobe = parse_jsonish(extract_literal(text, "const defaultWardrobe ="))
    web_batches = parse_jsonish(extract_literal(text, "const webBatches ="))
    scenes = parse_jsonish(extract_literal(text, "const sceneFiles ="))
    cities = parse_jsonish(extract_literal(text, "const cityCoords ="))

    files = {
        "models.js": module("models", "modelFiles", models),
        "default-wardrobe.js": module("default wardrobe", "defaultWardrobe", wardrobe),
        "web-items.js": module("web recommendations", "webBatches", web_batches),
        "scenes.js": module("scenes", "sceneFiles", scenes),
        "cities.js": module("city coordinates", "cityCoords", cities),
    }
    for filename, content in files.items():
        (OUT / filename).write_text(content, encoding="utf-8")
        print(f"wrote {OUT / filename}")

    print(
        f"models={len(models)} wardrobe={len(wardrobe)} "
        f"webBatches={sum(len(b) for c in web_batches.values() for b in c['batches'])} "
        f"scenes={len(scenes)} cities={len(cities)}"
    )


if __name__ == "__main__":
    main()
