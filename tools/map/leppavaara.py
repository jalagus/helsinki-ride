"""leppavaara, in Espoo: what is known of it by hand. In metres of its own map."""
from shapely.geometry import Polygon

NAMES = []        # name for the building at a point, chosen in landmarks.ts: (name, x, z)
OUTLINES = {}     # its outline and other facts instead of the map's, by that name: {"p": [...], "h": 6, ...}
WHOLE = set()     # names of buildings that their model draws whole: the parts of different heights the data gives them in become one again
OWN_STACKS = []   # towers and chimneys modelled by hand: a point in each
PITS = []         # buildings in the data that are not: a point in each
DUG = []          # ground that was a building site when the survey was flown: (outline, [(x, z, height), ...])
KETTLE = None
MAPPED_WALLS = Polygon()  # walls and fences within this are drawn by hand
OWN_FENCES = set()        # ids of ways in OpenStreetMap that are drawn by hand
OWN_YARDS = []            # outlines within which nothing is furnished by rule
CLEAR = []        # room to keep free of trees: (x, z, radius)
TREES = []        # (x, z, kind, height, crown radius)
GROUND = []       # (surface class, outline), later ones on top
FLOORS = []       # boarded terraces: {"o": outline, "y": height, "holes": [[x, z, r], ...]}
STAIRS = []       # (foot, top, width, steps), laid on the ground as surveyed
BLOCK = []        # lines that stop people
REDRAWN = {}      # ways mapped wrong: id -> (points, width)
MOVED = {}        # streets drawn beside themselves: id -> (x, z, share at the first point, at the last)
SHUT = {1488824595}  # the stub of a covered way through a house, which has nothing on its other side here
BORES = None      # underpasses: None finds them by rule (underpass.find); a list ([ids], clear width) replaces what it finds
TOWER, TOWER_NAME, FEET = Polygon(), None, Polygon()

# These may be left out altogether; what they hold is described where they are read (search the tools for the name).
# ACROSS ADDED BARRIERS BASE BAYS CANOPIES CLOSED DECKS DOORS ENDED FACTS FLIGHTS GONE KEPT KERBLESS LAMPS MADE NO_CUTS NO_LAMPS OPEN OWN_PLOTS OWN_STEPS PASSAGES PLAYED RACKS ROCKS RUBBLE RUNWAYS SHORTEST SHUT STRAITS TERRACES TRACK_LINES VENUES VERGES WALLS WIDTHS WOODS

# Outlines where the national model was flown over building works: there the city's own heights count (espoo._without_heaps).
STALE = [
    # Kehä I at Laajalahti: a bank of up to 6 m lay on the carriageway, with a drop of 8 m across it. The city's heights of 2011 and 2021 fall evenly from 22 to 18 and meet the model at both ends.
    [(-1127, 1286), (-1146, 1300), (-1150, 1322), (-1156, 1350), (-1156, 1395), (-1155, 1420), (-1156, 1462), (-1166, 1474), (-1178, 1500), (-1172, 1512), (-1156, 1508),
     (-1146, 1500), (-1136, 1490), (-1124, 1478), (-1116, 1466), (-1108, 1452), (-1096, 1446), (-1084, 1440), (-1084, 1426), (-1074, 1416), (-1072, 1398), (-1092, 1390), (-1097, 1372), (-1099, 1345), (-1100, 1325), (-1106, 1300)],
    # Kurkijoenpuisto: the street was being built, with a bank along its middle and a ditch where its western lane is now.
    [(-1536, 1366), (-1512, 1366), (-1511, 1410), (-1507, 1416), (-1507, 1464), (-1536, 1464)],
]

# Open ways beneath a deck, close to a tunnel whose lid they would be laid on: Ratsusola runs at street level through Sello, 3 m from the ramp of its car park, with a walkway above both.
BENEATH = {23305509}
