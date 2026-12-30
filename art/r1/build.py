"""Run offline with Python and Pillow. Outputs PNG/JSON only, no in-app drawing."""

import json
from pathlib import Path

import actors
import interface
import paint
import studio

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "web/public/art/r1"


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {
        "version": 3,
        "pixelScale": 1,
        "smoothing": False,
        "palette": {
            key: "#" + getattr(paint, key)
            for key in ("navy", "dark", "ink", "tea", "mint", "orange", "paper", "muted", "sep", "wood")
        },
        "cast": actors.compile_cast(OUT),
        "tiles": studio.tiles(OUT),
        "interior": studio.props(OUT),
        "ui": interface.ui(OUT),
        "effects": interface.fx(OUT),
        "layout": studio.arrangement(),
    }
    (OUT / "catalog.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print({key: len(manifest[key]["items"]) for key in ["tiles", "interior", "ui", "effects"]})


if __name__ == "__main__":
    build()
