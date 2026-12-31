"""tapiola, in Espoo: what is known of it by hand. In metres of its own map."""
from shapely.geometry import Polygon

NAMES = []        # name for the building at a point, chosen in landmarks.ts: (name, x, z)
OUTLINES = {}     # its outline and other facts instead of the map's, by that name: {"p": [...], "h": 6, ...}
WHOLE = set()     # names of buildings that their model draws whole: the parts of different heights the data gives them in become one again
OWN_STACKS = []   # towers and chimneys modelled by hand: a point in each
PITS = []         # buildings in the data that are not: a point in each
DUG = [           # ground that was a building site when the survey was flown: (outline, [(x, z, height), ...])
    # The cycleway beside Merituulentie, where the national model still has the bank that was dug away; the city measured the street at 2.9 in 2026, and the photo shows both level.
    ([(746, 88), (757, 86), (767, 83), (777, 80.5), (790, 77), (802, 73.5), (800, 65.5), (788, 69), (775, 72.5), (765, 75), (755, 78), (745, 81)],
     [(745, 84, 3.2), (756, 81, 3.0), (766, 78, 2.9), (775, 76, 2.9), (789, 72, 2.9), (801, 69, 2.95), (757, 85, 3.1), (790, 76, 3.0), (788, 70, 2.9)]),
]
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
SHUT = {4632363, 586082950}  # Länsituulensilta leads into a shopping centre on its upper floor, and the way through that is indoors
BORES = None      # underpasses: None finds them by rule (underpass.find); a list ([ids], clear width) replaces what it finds
TOWER, TOWER_NAME, FEET = Polygon(), None, Polygon()

# These may be left out altogether; what they hold is described where they are read (search the tools for the name).
# ACROSS ADDED BARRIERS BASE BAYS CANOPIES CLOSED DECKS DOORS ENDED FACTS FLIGHTS GONE KEPT KERBLESS LAMPS MADE NO_CUTS NO_LAMPS OPEN OWN_PLOTS OWN_STEPS PASSAGES PLAYED RACKS ROCKS RUBBLE RUNWAYS SHORTEST SHUT STRAITS TERRACES TRACK_LINES VENUES VERGES WALLS WIDTHS WOODS
