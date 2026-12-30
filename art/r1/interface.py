"""Wordless pixel UI, nine-slice borders, office beats and event overlays."""

import paint as a
from atlas import EMPTY, Atlas
from paint import box, dark, ink, l, mint, navy, orange, p, paper, r, tea


def badge(kind):
    a.new(24, 24, EMPTY)
    if kind in ["hire", "team", "folder", "send", "height"]:
        a.icon(0, 0, kind)
    elif kind == "chat":
        box(2, 3, 20, 15, paper, navy, 4)
        p(navy, 7, 17, 7, 22, 13, 17)
        p(paper, 8, 16, 8, 20, 12, 16)
        for x in [6, 11, 16]:
            r(x, 9, 3, 3, tea)
    elif kind == "profile":
        box(3, 1, 18, 22, paper, navy, 2)
        r(6, 4, 12, 9, "BDE5E2")
        box(8, 9, 8, 4, tea, ink)
        box(9, 5, 6, 6, "FFCC88", navy, 2)
        r(10, 6, 4, 1, ink)
        r(6, 15, 12, 2, navy)
        r(6, 19, 8, 1, a.muted)
    elif kind == "history":
        a.clock(11, 11)
        p(navy, 0, 6, 8, 6, 4, 11)
        l(orange, 10, 11, 11, 13, 16, 15)
    elif kind == "sound" or kind == "mute":
        p(orange, 2, 9, 6, 9, 12, 4, 12, 20, 6, 15, 2, 15, o=ink)
        r(4, 10, 2, 4, paper)
        if kind == "sound":
            for i in (0, 4):
                l(
                    navy,
                    15 + i,
                    9 - i // 2,
                    17 + i,
                    11 - i // 2,
                    17 + i,
                    13 + i // 2,
                    15 + i,
                    15 + i // 2,
                    w=2,
                )
        else:
            l("B64A39", 15, 9, 21, 15, w=2)
            l("B64A39", 15, 15, 21, 9, w=2)
    elif kind == "close":
        l(navy, 6, 6, 18, 18, w=3)
        l(navy, 18, 6, 6, 18, w=3)
    elif kind == "more":
        for x in (4, 10, 16):
            box(x, 10, 4, 4, navy, None, 1)
    elif kind == "flag":
        l(ink, 5, 2, 5, 21, w=2)
        p(orange, 6, 3, 21, 3, 17, 8, 21, 14, 6, 14, o=ink)
        r(8, 4, 9, 1, "FFD885")
        r(2, 21, 9, 1, ink)
    elif kind == "notes":
        a.book(3, 19)
    return a.im


def ui(out):
    bank = Atlas("ui", 384)
    for name in [
        "hire",
        "team",
        "folder",
        "send",
        "height",
        "chat",
        "profile",
        "history",
        "sound",
        "mute",
        "close",
        "more",
        "flag",
        "notes",
    ]:
        bank.add("icon." + name, badge(name), (12, 12))
    for light in (True, False):
        a.new(18, 9, EMPTY)
        a.mark(0, 0, light=light)
        bank.add("mountain." + ("light" if light else "dark"), a.im)
    for mode, bg, low, glint, edge in [
        ("paper", paper, "BBCDC8", "FFFFFF", navy),
        ("primary", orange, "CF6332", "FFD494", navy),
        ("hover", "FFC375", "DE7F3C", "FFE5A2", navy),
        ("pressed", "EF823D", "FFAD5C", "C75F27", navy),
        ("selected", navy, dark, "69859A", dark),
        ("disabled", "E5E9E5", "D1DAD7", "F1F6F2", "ABBDBD"),
        ("danger", "FFE3D8", "D99983", "FFFCF1", "A64033"),
    ]:
        a.new(32, 24, EMPTY)
        dy = 2 if mode == "pressed" else 0
        box(0, 2, 32, 22, edge, None, 3)
        box(0, dy, 32, 22, bg, edge, 3)
        r(3, dy + 1, 26, 1, glint)
        r(3, dy + 19, 26, 2, low)
        bank.add("button." + mode, a.im, slice=[5, 6, 5, 6])
    for mode, bg, edge in [
        ("dock", navy, dark),
        ("dialog", paper, navy),
        ("card", "FFFFFF", "A3B8B6"),
        ("active", paper, tea),
        ("speech", paper, ink),
        ("field", "F2F5EE", "97AEB4"),
        ("focus", EMPTY, "087C7C"),
    ]:
        a.new(32, 32, EMPTY)
        if mode != "focus":
            box(1, 2, 31, 30, (33, 45, 59, 82), None, 5)
        box(0, 0, 31, 30, bg, edge, 5)
        if mode == "dock":
            box(2, 2, 27, 26, "486581", None, 4)
        if mode == "active":
            box(1, 1, 29, 28, bg, edge, 4)
        bank.add("panel." + mode, a.im, slice=[7, 7, 8, 9])
    for tag, shade in [
        ("idle", a.muted),
        ("queued", "7356A6"),
        ("stream", "246BCA"),
        ("replied", tea),
        ("error", "B64A39"),
    ]:
        a.new(12, 12, EMPTY)
        box(0, 0, 12, 12, shade, None, 4)
        if tag == "idle":
            box(3, 3, 6, 6, paper, None, 2)
        if tag == "queued":
            l(paper, 3, 2, 8, 2, 4, 9, 8, 9, 3, 9, 7, 2)
        if tag == "stream":
            for x in (2, 5, 8):
                r(x, 5, 2, 2, paper)
        if tag == "replied":
            l(paper, 2, 6, 4, 8, 9, 3, w=2)
        if tag == "error":
            r(5, 2, 2, 5, paper)
            r(5, 8, 2, 2, paper)
        bank.add("status." + tag, a.im, (6, 6))
    a.new(11, 6, EMPTY)
    p(ink, 0, 0, 10, 0, 5, 5)
    p(paper, 1, 0, 9, 0, 5, 4)
    bank.add("speech.tail", a.im, (5, 0))
    return bank.save(out)


def fx(out):
    bank = Atlas("effects", 384)
    for kind, ms, loop in [
        ("selection", [300] * 4, True),
        ("target", [90] * 4, False),
        ("pointer", [200] * 4, True),
        ("speaking", [230] * 4, True),
        ("request", [140] * 4, True),
        ("arrival", [130] * 4, False),
        ("reply", [160] * 4, False),
        ("steam", [240] * 4, True),
        ("error", [180] * 4, False),
        ("cursor", [260] * 4, True),
        ("flash", [60, 80, 90, 130], False),
    ]:
        frames = []
        for j in range(4):
            a.new(48, 32, EMPTY)
            x, y = 24, 16
            pulse = [0, 1, 2, 1][j]
            if kind in ["selection", "target"]:
                for side in (-1, 1):
                    for up in (-1, 1):
                        u = x + side * (17 + pulse if kind == "selection" else 7 + 4 * j)
                        v = y + up * (5 if kind == "selection" else 2 + j)
                        l(tea, u - side * 6, v, u, v, u, v - up * 3, w=2)
                        l("94FFD2", u - side * 6, v - 1, u, v - 1, u, v - up * 3 - 1)
            elif kind == "pointer":
                p(navy, x - 7, y - 4 + pulse, x + 7, y - 4 + pulse, x, y + 3 + pulse)
                p(orange, x - 5, y - 3 + pulse, x + 5, y - 3 + pulse, x, y + 1 + pulse)
            elif kind in ["speaking", "request", "reply", "error"]:
                v = 8 - (j % 2 if kind == "error" else j if kind == "reply" else 0)
                box(14, v, 21, 14, paper, ink, 3)
                p(ink, 19, v + 13, 24, v + 13, 19, v + 17)
                p(paper, 20, v + 12, 24, v + 12, 20, v + 15)
                if kind == "reply":
                    l(tea, 19, v + 7, 22, v + 10, 28, v + 4, w=2)
                elif kind == "error":
                    r(23, v + 2, 2, 6, "B64A39")
                    r(23, v + 9, 2, 2, "B64A39")
                else:
                    for n in range(3):
                        r(
                            18 + n * 5,
                            v + 6 - (2 if j == n else 0),
                            3,
                            3,
                            tea if kind == "speaking" else "246BCA",
                        )
            elif kind == "cursor":
                for n in range(3):
                    r(14, 10 + n * 4, 9 + (n + j) % 4 * 3, 1, ["79D6BC", "FCA75B", "74BEE4"][n])
                if j < 2:
                    r(31, 18, 2, 2, paper)
            elif kind == "steam":
                for t in (-1, 1):
                    for q in range(11):
                        r(
                            x + 3 * t + [0, 1, 1, 0, -1, -1, 0][(q + 2 * j) % 7],
                            y + 4 - q - j,
                            2,
                            1,
                            (255, 255, 233, 198 - 12 * q),
                        )
            else:
                for n, (dx, dy) in enumerate([(-2, -1), (1, 2), (2, -1), (-2, 1), (0, -2), (3, 0)]):
                    u = x + dx * (3 + j)
                    v = y + dy * (3 + j)
                    sz = 1 + pulse if j < 3 else 1
                    f = [orange, mint, "FDE382", paper][n % 4]
                    r(u - sz, v, 2 * sz + 1, 1, f)
                    r(u, v - sz, 1, 2 * sz + 1, f)
                if kind == "flash":
                    rad = 11 - j * 3
                    p(
                        "FFD75B",
                        x - rad,
                        y,
                        x - 3,
                        y - 2,
                        x,
                        y - rad,
                        x + 3,
                        y - 2,
                        x + rad,
                        y,
                        x + 3,
                        y + 2,
                        x,
                        y + rad,
                        x - 3,
                        y + 2,
                    )
                    box(x - rad // 2, y - rad // 2, rad + 1, rad + 1, paper, None, rad // 3)
            key = f"{kind}.{j}"
            frames.append(key)
            bank.add(key, a.im, (24, 16))
        bank.sequence(kind, frames, ms, loop)
    return bank.save(out)
