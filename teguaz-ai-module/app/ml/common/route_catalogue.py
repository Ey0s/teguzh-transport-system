"""Ethiopian intercity bus route catalogue.

Single source of truth for all 20 Addis Ababa routes.
Referenced by the data generator, feature engineers, and prediction service
so route properties are always consistent across training and inference.

Sources: Ethiopian Roads Authority distances, Selam/Sky/Abay bus operator
fares (ETB, 2024), CRBC/ERA road quality classifications.

All buses have 51 seats (the standard Ethiopian long-distance coach).
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Route:
    route_id:         int
    destination:      str
    distance_km:      float    # one-way road distance
    duration_minutes: float    # median journey time, normal conditions
    base_price_etb:   float    # typical one-way fare, ETB 2024
    road_quality:     str      # "expressway" | "asphalt_good" | "asphalt_fair" | "mixed"
    region:           str      # broad geographic label
    demand_tier:      int      # 1=busiest … 5=quietest

    CAPACITY: int = 51         # every bus on this network has 51 seats

    @property
    def avg_speed_kmph(self) -> float:
        return round(self.distance_km / (self.duration_minutes / 60.0), 1)

    @property
    def road_type(self) -> str:
        """Binary road-quality feature used in the ETA model."""
        return "paved" if self.road_quality in ("expressway", "asphalt_good") else "unpaved"

    @property
    def base_demand(self) -> float:
        """Expected daily passengers per trip at full baseline utilisation.
        Tier 1 ~43 pax/trip, Tier 5 ~18 pax/trip."""
        return {1: 43.0, 2: 36.0, 3: 29.0, 4: 23.0, 5: 18.0}[self.demand_tier]


# ── 20 routes (IDs are stable — never reorder) ────────────────────────────────
ROUTES: list[Route] = [
    #  id  destination               km     min    ETB    road             region            tier
    Route( 1, "Adama (Nazret)",      99,    80,    80,   "expressway",    "oromia_east",      1),
    Route( 2, "Debre Birhan",       130,   120,   110,   "asphalt_good",  "amhara_south",     2),
    Route( 3, "Debre Markos",       299,   270,   220,   "asphalt_good",  "amhara_west",      2),
    Route( 4, "Bahir Dar",          578,   480,   400,   "asphalt_good",  "amhara_north",     1),
    Route( 5, "Gondar",             750,   630,   520,   "asphalt_good",  "amhara_north",     1),
    Route( 6, "Dessie",             401,   360,   290,   "asphalt_good",  "amhara_south",     2),
    Route( 7, "Kombolcha",          380,   340,   275,   "asphalt_good",  "amhara_south",     2),
    Route( 8, "Mekelle",            783,   660,   560,   "asphalt_good",  "tigray",           2),
    Route( 9, "Hawassa",            275,   210,   190,   "expressway",    "sidama",           1),
    Route(10, "Shashamane",         250,   200,   175,   "expressway",    "oromia_south",     1),
    Route(11, "Arba Minch",         505,   420,   360,   "asphalt_fair",  "gamo",             3),
    Route(12, "Wolaita Sodo",       383,   330,   270,   "asphalt_fair",  "wolaita",          3),
    Route(13, "Jimma",              346,   300,   250,   "asphalt_good",  "oromia_west",      2),
    Route(14, "Nekemte",            331,   310,   240,   "asphalt_fair",  "oromia_west",      3),
    Route(15, "Dire Dawa",          515,   420,   370,   "asphalt_good",  "dire_dawa",        1),
    Route(16, "Harar",              526,   430,   380,   "asphalt_good",  "harari",           2),
    Route(17, "Jijiga",             625,   510,   440,   "asphalt_fair",  "somali",           3),
    Route(18, "Moyale",             775,   660,   560,   "mixed",         "oromia_south",     4),
    Route(19, "Assosa",             670,   600,   480,   "mixed",         "benishangul",      4),
    Route(20, "Gambella",           777,   700,   560,   "mixed",         "gambella",         5),
]

# ── Lookup helpers ────────────────────────────────────────────────────────────
BY_ID:    dict[int, Route] = {r.route_id: r for r in ROUTES}
BY_NAME:  dict[str, Route] = {r.destination: r for r in ROUTES}
ROUTE_IDS: list[int]       = [r.route_id for r in ROUTES]
N_ROUTES:  int             = len(ROUTES)   # 20
CAPACITY:  int             = 51            # all buses on this network have 51 seats

# Coarse numeric region code — same mapping used in feature engineers
# so train-time and inference-time encodings are identical.
REGION_CODES: dict[str, int] = {
    "oromia_east":  0, "oromia_south": 0, "oromia_west": 0,
    "amhara_south": 1, "amhara_west":  1,
    "amhara_north": 2, "tigray":       2,
    "sidama":       3,
    "dire_dawa":    3, "harari":       3,
    "gamo":         4, "wolaita":      4,
    "somali":       4, "benishangul":  4, "gambella": 4,
}


def get_route(route_id: int) -> Route:
    try:
        return BY_ID[route_id]
    except KeyError:
        raise KeyError(
            f"route_id {route_id!r} not in catalogue (valid: 1–{N_ROUTES})"
        )
