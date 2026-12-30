"""Native-size RGBA actor sheets; no live application data or API calls."""

from PIL import Image

import paint as a

# Synthetic seeds for exercising legacy appearance migrations.
SEEDS = range(10001, 10009)
DIRECTIONS = ("south", "west", "east", "north")
BEATS = {
    "idle": [1150, 510, 100, 670],
    "walk": [105, 105, 105, 105],
    "sit": [90, 80, 90, 115],
    "seated": [1400, 420, 95, 610],
    "work": [170, 140, 170, 180],
    "coffee": [420, 290, 590, 220],
    "think": [330, 450, 140, 400],
    "talk": [150, 180, 210, 150],
    "phone": [480, 280, 430, 460],
    "blocked": [300, 290, 290, 580],
    "happy": [150, 190, 180, 300],
    "tired": [500, 450, 720, 320],
    "celebrate": [120, 140, 180, 170],
}
CLIPS = [(pose, di) for pose in BEATS for di in (DIRECTIONS if pose in ("idle", "walk") else ("south",))]


def hand_layer(outfit, pose, phase):
    """Paint only the portion in front of the desktop, aligned to the sitting body."""
    a.new(40, 44, (0, 0, 0, 0))
    S, T, U = a.skins[0]
    A, B, _ = a.cloth[outfit]
    up = pose in ("tired", "coffee", "phone", "blocked", "think")
    for side in range(1 if up else 2):
        x = 15 + side * 10
        if pose == "work":
            dy = [-2, 1, 0, 2][(phase + side * 2) % 4]
            x += phase % 2
        else:
            dy = -1 if pose == "sit" else 0
        y = 33 + dy
        a.p(B, x - 3, 29, x + 1, 29, x + 5, y + 1, x, y + 2, o=a.ink)
        a.l(A, x - 1, 30, x + 1, y)
        a.box(x, y, 6, 5, T, a.wood, 2)
        a.r(x + 1, y + 1, 4, 2, S)
        a.dot(x + 4, y + 3, U)
    return a.im


def layout(index, phase):
    return (index % 4 * 4 + phase) * 44 + 2, index // 4 * 48 + 2


def compile_cast(out):
    a.new(1, 1)
    rows = (len(CLIPS) + 3) // 4
    variant_height = rows * 48
    cast = {
        "size": [40, 44],
        "anchor": [20, 41],
        "portraitSize": [36, 30],
        "seatOffset": [-11, -21],
        # Palette ramps share exact indices across portraits, bodies and hand overlays.
        "ramps": {
            "hair": a.hairs
            + [
                ("34264B", "66468A", "936AC3", "CDA4E7"),
                ("374664", "607395", "94ACBF", "C7D6D6"),
                ("183D49", "235D66", "388486", "7DC3AC"),
            ],
            "skin": a.skins,
            "skinByHead": a.skin_index,
            "fabric": a.cloth
            + [
                ("FFAEB0", "D85571", "922D58"),
                ("98B9EA", "4D62A3", "31426B"),
                ("C2EAA4", "78AC59", "437760"),
            ],
        },
        "clips": {},
        "presetBySeed": {str(seed): f"{i}{i}" for i, seed in enumerate(SEEDS, 1)},
        "wardrobe": {
            "details": ["自然", "方框眼镜", "眼镜与短须", "金色耳饰", "雀斑", "长睫", "浓眉"],
            "legacyDetails": a.legacy_details,
            "skinOrder": [4, 0, 1, 3, 5, 2, 6, 7],
            "hairId": [2, 3, 4, 5, 6, 7, 8],
            "topId": [2, 3, 4, 5, 6, 7, 8],
            "pantsId": [1, 2, 3, 4, 5, 6],
            "ownerHair": [1, 2, 3, 4, 5, 6, 7, 8],
        },
        "layers": {},
        "order": ["hairBack", "pants", "top", "face", "hair", "detail", "gesture"],
        "portraitCrop": [1, 0, 36, 30],
    }
    for idx, (pose, di) in enumerate(CLIPS):
        cast["clips"][pose + ("." + di if pose in ("walk", "idle") else "")] = {
            "frames": [layout(idx, j) for j in range(4)],
            "ms": BEATS[pose],
            "loop": pose not in ("happy", "sit", "celebrate", "blocked"),
            "hands": pose in ("sit", "seated", "work", "tired", "phone", "coffee", "blocked"),
        }
    # One 704 × 240 block per part. No Cartesian product of pre-baked characters.
    bindings = {
        "hairBack": "hairId",
        "hair": "hairId",
        "face": "hairId",
        "detail": "detailId",
        "top": "topId",
        "gesture": "topId",
        "hands": "topId",
        "pants": "pantsId",
    }
    sheets = {}
    for layer, part in bindings.items():
        count = 7 if part in ("pantsId", "detailId") else 9
        cast["layers"][layer] = {
            "image": layer + ".png",
            "part": part,
            "offsets": [[704 * (j % 2), variant_height * (j // 2)] for j in range(count)],
        }
        sheets[layer] = Image.new("RGBA", (1408, variant_height * ((count + 1) // 2)))
    for j in range(9):
        for idx, (pose, di) in enumerate(CLIPS):
            for phase in range(4):
                x, y = layout(idx, phase)
                parts = a.character_layers(j, pose, outfit=j, trousers=j % 7, phase=phase, direction=di)
                if pose in ("sit", "seated", "work", "tired", "phone", "coffee", "blocked") and (
                    pose != "sit" or phase >= 2
                ):
                    parts["hands"] = hand_layer(j, pose, phase)
                for layer, pic in parts.items():
                    offsets = cast["layers"][layer]["offsets"]
                    if j < len(offsets):
                        dx, dy = offsets[j]
                        sheets[layer].paste(pic, (x + dx, y + dy))
    for layer, sheet in sheets.items():
        sheet.save(out / (layer + ".png"), optimize=True)
    return cast
