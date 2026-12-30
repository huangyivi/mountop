"""Object catalogue and R1 still-life arrangement. No employees baked into desks."""

import paint as a
from atlas import EMPTY, Atlas


def foot(left, width, depth):
    h = depth // 2
    return [[left, 0], [left + h, -depth], [left + width + h, -depth], [left + width, 0]]


def wall(x, y):
    a.r(x, y, 16, 76, "FFF0CF")
    for j, h, color in [
        (0, 7, "BFA386"),
        (7, 3, "E7D0A4"),
        (64, 9, "8E644F"),
        (65, 3, "CD9366"),
        (72, 1, "735340"),
        (73, 3, "D1A277"),
    ]:
        a.r(x, y + j, 16, h, color)
    a.r(x, y + 11, 1, 53, "F8DDB6")


def timbers(x, y):
    for q in range(0, 12, 4):
        a.r(x + q, y, 4, 65, "BA7851")
        a.r(x + q, y, 2, 64, "F5C089")


def cabinet(x, y):
    a.slab(x, y - 15, 47, 8, 15, 1)
    a.book(x + 5, y - 17)
    a.pot(x + 39, y - 16)
    a.r(x + 22, y - 12, 2, 11, a.muted)
    a.r(x + 18, y - 10, 2, 3, a.ink)
    a.r(x + 26, y - 10, 2, 3, a.ink)


def table(x, y):
    a.sh(x + 31, y, 34, 4)
    a.slab(x, y - 11, 61, 16, 6)
    a.r(x + 3, y - 5, 5, 5, a.wood)
    a.r(x + 51, y - 5, 5, 5, a.wood)
    a.book(x + 14, y - 15)
    a.mug(x + 46, y - 23, a.paper)
    a.pot(x + 37, y - 17)


def daylight(x, y):
    for dx, w in ((0, 40), (44, 5)):
        a.tint([x + dx, y, x + dx + w, y, x + dx + w + 54, y + 71, x + dx + 54, y + 71], "FFFADD", 70)


def tiles(out):
    bank = Atlas("tiles", 512)
    # The diamond masks cover each sample once, including shared edges.
    for index in range(12):
        a.new(24, 16, EMPTY)
        a.R.seed(101 + index)
        for j in range(16):
            x = (15 - j) // 2
            a.r(x, j, 16, 1, ["F9D797", "F6D397", "F9D19A", "FFDFAA"][index % 4])
            if j % 8 == 0:
                a.r(x, j, 16, 1, "DCA675")
            elif j % 8 == 1:
                a.r(x, j, 16, 1, "FFE1A4")
            elif j % 2 == 0:
                a.r(x + a.R.randrange(9), j, a.R.randrange(2, 7), 1, a.R.choice(["ECC08A", "FFE3A7"]))
            if j // 8 == index // 4 - 1:
                a.dot(x + index % 4 * 4, j, "DCA675")
        bank.add("oak." + str(index), a.im, (0, 16))
    bank.object("wall", wall)
    bank.object("timber", timbers)
    bank.object("daylight", daylight)
    for name, w, h, base, edge, dash in [
        ("office", 114, 76, "568E92", "3B727D", "ACD5B9"),
        ("meeting", 124, 78, "A9D6CB", "95BEBB", "EAF1CF"),
        ("lounge", 153, 80, "E78859", "CD654A", "FFD78E"),
        ("studio", 246, 79, "A3C4BC", "8BB7AC", "E1EEE0"),
        ("lab", 144, 79, "A5BCD3", "8DAAC6", "E1EEE0"),
    ]:
        bank.object("rug." + name, a.rug, w, h, base, edge, dash)
    return bank.save(out)


def props(out):
    bank = Atlas("interior")
    for key, kind, green in [
        ("boss", 0, False),
        ("lead", 2, False),
        ("frontend", 1, True),
        ("backend", 0, False),
        ("backend-green", 0, True),
        ("qa", 3, False),
        ("qa-green", 3, True),
        ("devices", 4, False),
    ]:
        boss = key == "boss"
        bank.object(
            "desk." + key,
            a.desk,
            kind,
            boss,
            green,
            foot=foot(-41 if boss else -35, 82 if boss else 71, 16),
            chairOffset=[-11, -15],
            approach=[0, 12],
            screenOffset=[16, -26],
        )
    for key, color in [("desk", "397776"), ("boss", "24405B"), ("meeting", "386780")]:
        bank.object("chair." + key, a.chair, color, foot=foot(-13, 25, 11))
    for i in range(5):
        bank.object(f"display.{i}", a.monitor, i)
    for variant, w, h in [("tall", 46, 60), ("books", 33, 45), ("short", 30, 45), ("wide", 69, 43)]:
        bank.object("shelf." + variant, a.shelf, w, h, foot=foot(0, w, 10))
    for length in [36, 56, 33, 75, 86]:
        bank.object(f"planter.{length}", a.lilies, length, foot=foot(0, length, 9))
    for w in [42, 85, 258]:
        bank.object(f"window.{w}", a.window, w, 44)
    for height in [74, 96]:
        bank.object(
            "glass." + str(height), lambda x, y, h=height: a.partition(x, y, y - h), foot=foot(0, 4, height)
        )
    bank.object("door.open", a.door, foot=[[-14, 28], [0, 0], [3, 0], [-11, 28]])
    bank.object("meeting", a.meet, foot=foot(-56, 108, 44))
    bank.object("sofa", a.sofa, foot=foot(0, 98, 18))
    bank.object("table", table, foot=foot(0, 61, 16))
    bank.object("coffee", a.cafe, foot=foot(0, 86, 14))
    bank.object("water", a.aqua, foot=foot(0, 18, 7))
    bank.object("printer", a.copier, foot=foot(0, 28, 10))
    bank.object("storage", cabinet, foot=foot(0, 47, 8))
    bank.object("plant", a.plant, foot=foot(-7, 13, 7))
    bank.object("board", a.whiteboard)
    bank.object("clock", a.clock)
    bank.object("poster", a.panel, 43)
    bank.object("lamp", lamp_at)
    bank.object("pot", a.pot)
    bank.object("cup", a.mug)
    bank.object("book", a.book)
    bank.object("shadow", lambda x, y: (a.sh(x + 3, y, 15, 4), a.sh(x + 1, y, 10, 2)))
    return bank.save(out)


def lamp_at(x, y):
    # The hanging light is positioned at its ceiling hook.
    a.l(a.navy, x, y, x, y + 21)
    a.r(x - 2, y + 19, 5, 4, a.navy)
    a.p("25727B", x - 10, y + 29, x - 4, y + 22, x + 4, y + 22, x + 10, y + 29, o=a.ink)
    a.l("6EBBA7", x - 7, y + 27, x - 3, y + 23, x + 1, y + 23)
    a.r(x - 10, y + 29, 21, 2, a.navy)
    a.r(x - 8, y + 30, 17, 1, "FFBE62")
    a.r(x - 5, y + 31, 11, 1, "FFF7BF")


def arrangement():
    # Static composition guide, not a second game-state store.
    return {
        "world": [640, 400],
        "tileBasis": [[16, 0], [8, -16]],
        "walkable": [0, 107, 640, 400],
        "ground": [["wall", x, 30] for x in range(0, 640, 16)]
        + [["timber", x, 36] for x in [0, 185, 470, 628]]
        + [["daylight", x, 104] for x in (82, 238, 328, 417, 591)]
        + [
            ["rug.office", 14, 124],
            ["rug.meeting", 478, 121],
            ["rug.lounge", -21, 263],
            ["rug.studio", 170, 258],
            ["rug.lab", 459, 258],
        ],
        "wall": [
            ["window.42", 111, 42],
            ["window.258", 204, 42],
            ["window.85", 535, 42],
            ["clock", 170, 61],
            ["poster", 57, 48],
            ["pot", 131, 86],
            ["pot", 239, 86],
            ["pot", 367, 86],
            ["board", 503, 68],
            ["lamp", 271, 32],
            ["lamp", 407, 32],
            ["lamp", 568, 32],
        ],
        "objects": [
            ["shelf.tall", 3, 119],
            ["plant", 159, 123],
            ["plant", 452, 118],
            ["shelf.books", 464, 116],
            ["pot", 481, 65],
            ["plant", 16, 183],
            ["glass.96", 150, 200],
            ["planter.56", 2, 209],
            ["planter.33", 113, 209],
            ["door.open", 58, 206],
            ["plant", 611, 115],
            ["meeting", 554, 178],
            ["glass.74", 454, 180],
            ["plant", 467, 201],
            ["planter.86", 546, 210],
            ["planter.36", 193, 119],
            ["planter.36", 382, 119],
            ["storage", 286, 116],
            ["sofa", 16, 299],
            ["plant", 11, 277],
            ["plant", 133, 295],
            ["table", 30, 340],
            ["shelf.short", 0, 388],
            ["coffee", 41, 388],
            ["water", 143, 387],
            ["plant", 184, 391],
            ["plant", 164, 321],
            ["plant", 444, 321],
            ["printer", 584, 335],
            ["planter.75", 485, 330],
            ["plant", 626, 338],
            ["shelf.wide", 561, 399],
            ["plant", 541, 393],
            ["pot", 580, 350],
            ["book", 601, 351],
            ["planter.56", 461, 395],
        ],
        "stations": [
            ["desk.boss", 74, 168],
            ["desk.lead", 226, 175],
            ["desk.frontend", 316, 175],
            ["desk.backend", 406, 175],
            ["desk.backend", 215, 312],
            ["desk.backend-green", 305, 312],
            ["desk.qa", 395, 312],
            ["desk.devices", 490, 293],
            ["desk.qa-green", 579, 293],
        ],
    }
