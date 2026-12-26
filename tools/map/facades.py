"""What the city museum's building survey of Lauttasaari (2001-2002) says about each facade, roof and balcony."""
import html
import re

from area import CACHE

URL = "https://www.hel.fi/hel2/kaumuseo/rakennusinventoinnit/laru/jakelu/rakennukset/"
DIR = CACHE / "survey"

# Longer words first, so that "kellertäv" is not read as "kelta".
WORDS = [
    ("tumman harma", "#5f6163"), ("tummanharma", "#5f6163"), ("vaalean harma", "#bdbdb8"), ("vaaleanharma", "#bdbdb8"), ("harma", "#96979a"),
    ("tummanruske", "#54402f"), ("tumman ruske", "#54402f"), ("vaalean ruske", "#c0a586"), ("rusehtav", "#c2aa8c"), ("ruske", "#93775c"),
    ("kellertäv", "#e2cf9e"), ("keltai", "#dfc07c"), ("kelta", "#dfc07c"), ("punertav", "#c29480"), ("punai", "#8e3a2b"), ("puna", "#8e3a2b"),
    ("tummanvihre", "#5e6f55"), ("tumman vihre", "#5e6f55"), ("vihertäv", "#c0c7a9"), ("vihre", "#a5b48c"), ("sinertäv", "#b0bfc8"), ("sini", "#7f97ac"),
    ("oranss", "#c98955"), ("beige", "#d8c7a4"), ("musta", "#2d2d2e"), ("tumma", "#4a3a2e"), ("valko", "#e4e2da"), ("valke", "#e4e2da"), ("vaale", "#ddd3bd"),
]
WALLS = [
    ("kalkkihiekkatiil", "brick", "#cfcabb"), ("kahitiil", "brick", "#cfcabb"), ("tiil", "brick", "#966250"), ("pesubeton", "pebble", "#b9b2a6"),
    ("roiskerapp", "render", "#d3c6ab"), ("terastirapp", "render", "#a8957d"), ("kivimurskerapp", "pebble", "#b9b2a6"), ("kvartsi", "pebble", "#d9d6cc"), ("rapat", "plaster", "#ddd3bd"), ("rappau", "plaster", "#ddd3bd"),
    ("beton", "concrete", "#c4c0b6"), ("elementti", "concrete", "#c4c0b6"), ("siporex", "plaster", "#ddd9ce"), ("minerit", "concrete", "#d3d2cb"), ("mineriit", "concrete", "#d3d2cb"),
    ("laud", "wood", "#c9b27c"), ("panee", "wood", "#c9b27c"), ("panel", "wood", "#c9b27c"), ("hir", "wood", "#7d4a33"), ("puu", "wood", "#a08260"),
    ("kupar", "copper", "#83998b"), ("pelt", "metal", "#a9adae"), ("pelli", "metal", "#a9adae"), ("alumiini", "metal", "#b9bcbc"), ("lasi", "glass", "#6f8a94"), ("sement", "concrete", "#cbc6b8"), ("klinkker", "brick", "#b98a66"), ("slammat", "brick", "#ddd3bd"),
]
ROOFS = [("kupar", "copper", "#83998b"), ("savitiil", "tile", "#84503f"), ("sementtitiil", "tile", "#6b6059"), ("tiil", "tile", "#74493c"), ("huova", "felt", "#4a4a4b"), ("huopa", "felt", "#4a4a4b"), ("minerit", "sheet", "#8c8d89"), ("mineriit", "sheet", "#8c8d89"), ("pell", "sheet", "#55585a"), ("pelt", "sheet", "#55585a"), ("levy", "sheet", "#6b6e70")]


def first(text, table):
    """The table entry that the text mentions first; on a tie the longer word, which comes first."""
    hits = [(text.find(w), i, row) for i, (w, *row) in enumerate(table) if w in text]
    return min(hits)[0], min(hits)[2] if hits else None


def material(text, table):
    if not any(w in text for w, *_ in table):
        return None
    at, (kind, plain) = first(text, table)
    # A colour belongs to the material if it is named before it.
    said = [(text.rfind(w, 0, at + 3), -i, c) for i, (w, c) in enumerate(WORDS) if w in text[:at + 3]]
    colour = max(said)[2] if said else plain
    if kind == "brick" and colour == "#8e3a2b":
        colour = "#966250"  # red brick, not red paint
    return kind, colour


def parse(page):
    text = page.decode("latin1")
    rows = {k: re.sub(r"\s+", " ", re.sub("<[^>]+>", " ", html.unescape(v))).strip() for k, v in re.findall(r"<td[^>]*>([^<:]{3,40}):</td><td[^>]*>(.*?)</td>", text, re.S)}
    said = rows.get("Julkisivut", "")
    title = re.search(r'class="paksumusta">(?!HELSINGIN)([^<]*)<', text)
    out = {"title": html.unescape(title[1]).strip() if title else "", "address": rows.get("Katuosoite", ""), "year": rows.get("Käyttöönottovuosi", "")}
    for line in re.split(r"(?<=[a-zäö])\.\s*", said):
        low = line.lower()
        if "katettu" in low and "roof" not in out:
            shape = re.search("tasakat|aumakat|taitekat|satulakat|harjakat|pulpettikat", low)
            if shape:
                out["shape"] = {"tasa": "flat", "auma": "hipped", "pulp": "flat"}.get(shape[0][:4], "gabled")
            out["roof"] = material(low.split("katettu", 1)[1], ROOFS)
        elif low.startswith(("rakennuksen julkisivu", "julkisivu", "ulkosein")) and "wall" not in out:
            out["wall"] = material(re.sub(r"^.*?(julkisivu\w*|ulkosein\w*)", "", low), WALLS)
        elif "aside" not in out and (part := re.match(r"(?:[\w-]+ ){0,3}?(?:[\w-]*julkisivu\w*|ulkosein\w*|päädyt|päädyissä)\b", low)):
            out["aside"] = material(low[part.end():], WALLS)  # of the ends or the long sides only, or worded otherwise: used if nothing is said of the whole
        elif low.startswith("parvekkei") and "balcony" not in out:
            out["balcony"] = material(low, WALLS)
    # The long sides are most of a house: they come before its ends.
    long_ = re.search(r"pitk\w+ julkisivu\w*([^.]*)", said.lower())
    aside = long_ and material(long_[1], WALLS) or out.get("aside")
    out.pop("aside", None)
    out["wall"] = out.get("wall") or aside
    return {k: v for k, v in out.items() if v}


def survey():
    """Pages by property number, in the form the city's register uses."""
    out = {}
    for p in sorted(DIR.glob("*.htm")):
        n = p.stem
        out.setdefault(f"{n[:3]}-{n[3:6]}-{n[6:10]}-{n[10:14]}", []).append(parse(p.read_bytes()))
    return out


def match(pages, street, number, year, name=None):
    """The page about this building, or the most alike one on the same property."""
    if not pages:
        return {}
    where = f"{street or ''} {number or ''}".strip()
    return max(pages, key=lambda p: (bool(name) and p.get("title") == name, p["address"] == where, p.get("year") == str(year)))
