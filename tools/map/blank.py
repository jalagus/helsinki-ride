"""What a new area starts from: copy this to a module with the area's name. Everything set by hand there is in metres of its own map."""
from shapely.geometry import Polygon

NAMES = []        # name for the building at a point, chosen in landmarks.ts: (name, x, z)
OUTLINES = {}     # its outline and other facts instead of the map's, by that name: {"p": [...], "h": 6, ...}
WHOLE = set()     # names of buildings that their model draws whole: the parts of different heights the data gives them in become one again
OWN_STACKS = []   # towers and chimneys modelled by hand: a point in each
PITS = []         # buildings in the data that are not: a point in each
DUG = []          # ground that was a building site when the survey was flown: (outline, [(x, z, height), ...])
STALE = []        # outlines where the national model was flown over building works: there the ground is spanned between the city's own heights (sheets with Espoo's data)
BENEATH = set()   # ids of open ways that run beneath a deck close to a covered road, so that the deck is not laid on them as ground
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
BORES = None      # underpasses: None finds them by rule (underpass.find); a list ([ids], clear width) replaces what it finds
TOWER, TOWER_NAME, FEET = Polygon(), None, Polygon()

# These may be left out altogether; what they hold is described where they are read (search the tools for the name).
# ACROSS ADDED BARRIERS BASE BAYS CANOPIES CLOSED DECKS DOORS ENDED FACTS FLIGHTS GONE KEPT KERBLESS LAMPS MADE NO_CUTS NO_LAMPS OPEN OWN_PLOTS OWN_STEPS PASSAGES PLAYED RACKS ROCKS RUBBLE RUNWAYS SHORTEST SHUT STRAITS TERRACES TRACK_LINES VENUES VERGES WALLS WIDTHS WOODS
