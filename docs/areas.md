# Areas and how complete they are

Written by `tools/map/areas.py` on 30 December 2026 from the world of stamp `119bdca2c0` and the check of heights of 2026-12-30 18:37. Do not edit it: outlines, residents, open issues and what has been looked at are in `tools/map/areas.json`.

First comes what is worth most: residents times what is still missing.

## Levels

| Level | Is | Given when |
| --- | --- | --- |
| 0 | nothing | less than half of the land is in the world |
| 1 | draft | roads, ground and crude houses are there |
| 2 | heights and roads checked | `tools/map/heights.py` finds nothing over its limits |
| 3 | finished sheet | and 90 % of the land comes from a sheet of `build.py` |
| 4 | corrected by hand | and somebody has worked on landmarks, entrances and yards (`claim` in areas.json) |
| 5 | inspected | and somebody has gone through it and knows nothing wrong |

An area whose heights fail stays at 1 however pretty it is. A level counts for the whole district: one that is finished in part only is judged as a draft, and the column `finished` says how much of it is done.

## Percentage

The sum of: 10 × share of the land that is in the world, 30 × that share × share of the limits of `heights.py` it keeps, 40 × share of the land on finished sheets, 15 × that share if corrected by hand, 5 × that share if inspected; less 1 for every open issue and every open report from the game, 10 at most.

## Espoo and Kauniainen

| Area | Residents | Level | Done | Ways | In the world | Finished | Houses (with a mapped door) | Ways off the measured height: half / 9 in 10 / over 0.5 m | Missing |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Leppävaara | 31 000 | 2 heights and roads checked | 40 % | 200 km | 100 % | 0 % | 1 495 (0) | 0.08 / 0.21 m / 0.6 % | finished sheet |
| Matinkylä | 23 200 | 1 draft | 38 % | 116 km | 100 % | 0 % | 1 927 (0) | 0.07 / 0.18 m / 0.4 % | too little room below bridges; finished sheet |
| Espoon keskus | 21 400 | 2 heights and roads checked | 40 % | 124 km | 100 % | 0 % | 1 676 (0) | 0.09 / 0.23 m / 0.6 % | finished sheet |
| Espoonlahti | 17 900 | 2 heights and roads checked | 40 % | 102 km | 100 % | 0 % | 1 156 (0) | 0.09 / 0.22 m / 1.0 % | finished sheet |
| Olari | 17 900 | 2 heights and roads checked | 40 % | 136 km | 100 % | 0 % | 2 073 (0) | 0.07 / 0.20 m / 1.0 % | finished sheet |
| Kilo | 13 200 | 2 heights and roads checked | 40 % | 150 km | 100 % | 0 % | 1 739 (0) | 0.09 / 0.21 m / 0.7 % | finished sheet |
| Tapiola | 13 000 | 1 draft | 43 % | 90 km | 100 % | 15 % | 743 (10) | 0.06 / 0.17 m / 0.4 % | ways in the water; finished sheet for 85 % |
| Saunalahti | 11 700 | 2 heights and roads checked | 40 % | 140 km | 100 % | 0 % | 2 314 (0) | 0.08 / 0.22 m / 0.5 % | finished sheet |
| Laaksolahti | 10 900 | 2 heights and roads checked | 40 % | 126 km | 100 % | 0 % | 3 415 (0) | 0.09 / 0.24 m / 0.6 % | finished sheet |
| Kauniainen | 10 400 | 1 draft | 38 % | 123 km | 100 % | 0 % | 1 851 (0) | 0.07 / 0.20 m / 3.6 % | too many ways off by over 0.5 m; finished sheet |
| Lintuvaara | 9 800 | 2 heights and roads checked | 40 % | 136 km | 100 % | 0 % | 2 464 (0) | 0.09 / 0.23 m / 0.8 % | finished sheet |
| Niittykumpu | 9 400 | 2 heights and roads checked | 40 % | 66 km | 100 % | 0 % | 569 (0) | 0.09 / 0.25 m / 1.2 % | finished sheet |
| Kaitaa | 9 000 | 2 heights and roads checked | 40 % | 107 km | 100 % | 0 % | 1 457 (0) | 0.07 / 0.20 m / 0.7 % | finished sheet |
| Henttaa | 8 400 | 1 draft | 38 % | 80 km | 100 % | 0 % | 510 (0) | 0.09 / 0.25 m / 2.4 % | too many ways off by over 0.5 m; finished sheet |
| Mankkaa | 8 500 | 2 heights and roads checked | 40 % | 106 km | 100 % | 0 % | 2 193 (0) | 0.08 / 0.21 m / 1.6 % | finished sheet |
| Nöykkiö | 8 400 | 2 heights and roads checked | 40 % | 113 km | 100 % | 0 % | 2 448 (0) | 0.09 / 0.23 m / 0.6 % | finished sheet |
| Soukka | 7 700 | 2 heights and roads checked | 40 % | 80 km | 100 % | 0 % | 964 (0) | 0.09 / 0.23 m / 0.9 % | finished sheet |
| Latokaski | 7 500 | 2 heights and roads checked | 40 % | 107 km | 100 % | 0 % | 1 600 (0) | 0.08 / 0.22 m / 0.4 % | finished sheet |
| Pohjois-Tapiola | 7 100 | 2 heights and roads checked | 40 % | 54 km | 100 % | 0 % | 1 067 (0) | 0.07 / 0.18 m / 0.6 % | finished sheet |
| Haukilahti | 6 900 | 2 heights and roads checked | 40 % | 55 km | 100 % | 0 % | 635 (0) | 0.07 / 0.19 m / 0.4 % | finished sheet |
| Karakallio | 5 900 | 2 heights and roads checked | 40 % | 79 km | 100 % | 0 % | 413 (0) | 0.08 / 0.23 m / 1.1 % | finished sheet |
| Kauklahti | 5 900 | 2 heights and roads checked | 40 % | 66 km | 100 % | 0 % | 915 (0) | 0.09 / 0.23 m / 1.3 % | finished sheet |
| Viherlaakso | 5 100 | 2 heights and roads checked | 40 % | 43 km | 100 % | 0 % | 786 (0) | 0.08 / 0.21 m / 0.4 % | finished sheet |
| Lippajärvi | 4 500 | 2 heights and roads checked | 40 % | 44 km | 100 % | 0 % | 828 (0) | 0.08 / 0.22 m / 0.6 % | finished sheet |
| Järvenperä | 4 500 | 2 heights and roads checked | 40 % | 60 km | 100 % | 0 % | 1 220 (0) | 0.08 / 0.20 m / 0.3 % | finished sheet |
| Kurttila | 4 300 | 2 heights and roads checked | 40 % | 62 km | 100 % | 0 % | 1 435 (0) | 0.09 / 0.23 m / 0.1 % | finished sheet |
| Laajalahti | 4 000 | 1 draft | 38 % | 83 km | 100 % | 0 % | 762 (0) | 0.08 / 0.22 m / 1.8 % | too little room below bridges; finished sheet |
| Sepänkylä | 3 700 | 2 heights and roads checked | 40 % | 29 km | 100 % | 0 % | 513 (0) | 0.09 / 0.25 m / 0.9 % | finished sheet |
| Westend | 3 600 | 2 heights and roads checked | 43 % | 40 km | 100 % | 9 % | 845 (0) | 0.06 / 0.18 m / 0.2 % | finished sheet for 91 % |
| Niipperi | 3 200 | 2 heights and roads checked | 40 % | 70 km | 100 % | 0 % | 1 043 (0) | 0.08 / 0.21 m / 0.4 % | finished sheet |
| Muurala | 2 900 | 2 heights and roads checked | 40 % | 57 km | 100 % | 0 % | 806 (0) | 0.09 / 0.23 m / 0.5 % | finished sheet |
| Karhusuo | 2 600 | 1 draft | 38 % | 92 km | 100 % | 0 % | 761 (0) | 0.08 / 0.26 m / 4.0 % | too many ways off by over 0.5 m; finished sheet |
| Perusmäki | 2 700 | 2 heights and roads checked | 40 % | 74 km | 100 % | 0 % | 1 184 (0) | 0.08 / 0.21 m / 0.4 % | finished sheet |
| Kalajärvi | 2 500 | 2 heights and roads checked | 40 % | 86 km | 100 % | 0 % | 1 052 (0) | 0.08 / 0.21 m / 0.2 % | finished sheet |
| Vanttila | 2 400 | 2 heights and roads checked | 40 % | 71 km | 100 % | 0 % | 644 (0) | 0.09 / 0.23 m / 0.3 % | finished sheet |
| Kuurinniitty | 1 900 | 1 draft | 38 % | 42 km | 100 % | 0 % | 557 (0) | 0.10 / 0.28 m / 1.1 % | steep where the ground is not; finished sheet |
| Otaniemi | 5 400 | 1 draft | 79 % | 73 km | 100 % | 76 % | 381 (147) | 0.05 / 0.15 m / 0.4 % | bridge ends off the ground; finished sheet for 24 % |
| Kaupunginkallio | 1 700 | 1 draft | 38 % | 53 km | 100 % | 0 % | 616 (0) | 0.09 / 0.25 m / 2.2 % | too many ways off by over 0.5 m; finished sheet |
| Vanhakartano | 1 300 | 2 heights and roads checked | 40 % | 25 km | 100 % | 0 % | 395 (0) | 0.08 / 0.21 m / 0.5 % | finished sheet |
| Gumböle | 1 200 | 2 heights and roads checked | 40 % | 42 km | 100 % | 0 % | 378 (0) | 0.10 / 0.23 m / 0.5 % | finished sheet |
| Nupuri | 940 | 1 draft | 35 % | 39 km | 100 % | 0 % | 480 (0) | 0.08 / 0.25 m / 1.7 % | steep where the ground is not; too little room below bridges; finished sheet |
| Lahnus | 880 | 2 heights and roads checked | 40 % | 105 km | 100 % | 0 % | 673 (0) | 0.09 / 0.25 m / 1.2 % | finished sheet |
| Karvasmäki | 670 | 2 heights and roads checked | 40 % | 30 km | 100 % | 0 % | 217 (0) | 0.10 / 0.25 m / 1.9 % | finished sheet |
| Espoonkartano | 640 | 2 heights and roads checked | 40 % | 121 km | 100 % | 0 % | 634 (0) | 0.11 / 0.26 m / 1.1 % | finished sheet |
| Högnäs | 560 | 1 draft | 38 % | 56 km | 100 % | 0 % | 245 (0) | 0.08 / 0.25 m / 3.0 % | too many ways off by over 0.5 m; finished sheet |
| Siikajärvi | 580 | 2 heights and roads checked | 40 % | 83 km | 100 % | 0 % | 1 019 (0) | 0.08 / 0.24 m / 0.8 % | finished sheet |
| Suvisaaristo | 490 | 2 heights and roads checked | 40 % | 41 km | 100 % | 0 % | 986 (0) | 0.11 / 0.27 m / 0.6 % | finished sheet |
| Röylä | 280 | 2 heights and roads checked | 40 % | 65 km | 100 % | 0 % | 389 (0) | 0.10 / 0.28 m / 0.8 % | finished sheet |
| Bodom | 270 | 2 heights and roads checked | 40 % | 40 km | 100 % | 0 % | 304 (0) | 0.08 / 0.22 m / 0.3 % | finished sheet |
| Kolmperä | 190 | 1 draft | 30 % | 90 km | 100 % | 0 % | 249 (0) | 0.09 / 0.29 m / 2.8 % | too many ways off by over 0.5 m; ground uneven against measured heights; too much ground off by over 0.5 m; steep where the ground is not; finished sheet |
| Kunnarla | 210 | 2 heights and roads checked | 40 % | 33 km | 100 % | 0 % | 223 (0) | 0.08 / 0.22 m / 1.6 % | finished sheet |
| Vanha-Nuuksio | 160 | 2 heights and roads checked | 40 % | 40 km | 100 % | 0 % | 189 (0) | 0.09 / 0.23 m / 0.5 % | finished sheet |
| Lakisto | 80 | 1 draft | 38 % | 82 km | 100 % | 0 % | 148 (0) | 0.09 / 0.26 m / 1.8 % | steep where the ground is not; finished sheet |
| Luukki | 70 | 2 heights and roads checked | 40 % | 51 km | 100 % | 0 % | 146 (0) | 0.08 / 0.25 m / 0.5 % | finished sheet |
| Velskola | 40 | 1 draft | 38 % | 28 km | 100 % | 0 % | 86 (0) | 0.09 / 0.27 m / 2.7 % | too many ways off by over 0.5 m; finished sheet |
| Nuuksio | 40 | 2 heights and roads checked | 40 % | 112 km | 100 % | 0 % | 426 (0) | 0.08 / 0.22 m / 0.9 % | finished sheet |
| Ämmässuo | 0 | 2 heights and roads checked | 40 % | 23 km | 100 % | 0 % | 49 (0) | 0.09 / 0.21 m / 0.2 % | finished sheet |

## Helsinki, as far as finished sheets reach into it

| Area | Residents | Level | Done | Ways | In the world | Finished | Houses (with a mapped door) | Ways off the measured height: half / 9 in 10 / over 0.5 m | Missing |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Jätkäsaari | 16 400 | 0 nothing | 11 % | 0 km | 21 % | 21 % | 19 (16) | – | most of it not in the world |
| Meilahti | 5 100 | 0 nothing | 26 % | 12 km | 33 % | 33 % | 65 (5) | 0.04 / 0.12 m / 1.5 % (national model only) | most of it not in the world |
| Munkkivuori | 5 500 | 2 heights and roads checked | 41 % | 16 km | 53 % | 53 % | 121 (55) | 0.10 / 0.16 m / 1.9 % (national model only) | 47 % of the land; finished sheet for 47 %; 1 open issue |
| Pikku Huopalahti | 6 700 | 2 heights and roads checked | 60 % | 18 km | 76 % | 76 % | 231 (32) | 0.06 / 0.22 m / 0.2 % (national model only) | 24 % of the land; finished sheet for 24 % |
| Ruoholahti | 2 700 | 2 heights and roads checked | 41 % | 11 km | 52 % | 52 % | 101 (19) | 0.04 / 0.84 m / 11.1 % (national model only) | 48 % of the land; finished sheet for 48 % |
| Myllykallio | 7 600 | 4 corrected by hand | 90 % | 49 km | 98 % | 92 % | 418 (131) | 0.06 / 0.15 m / 1.3 % (national model only) | inspection |
| Vanha Munkkiniemi | 9 200 | 4 corrected by hand | 92 % | 44 km | 100 % | 95 % | 410 (63) | 0.06 / 0.13 m / 0.6 % (national model only) | inspection |
| Kotkavuori | 8 700 | 4 corrected by hand | 93 % | 36 km | 100 % | 100 % | 263 (118) | 0.05 / 0.13 m / 0.5 % (national model only) | inspection; 2 open issues |
| Vattuniemi | 9 100 | 4 corrected by hand | 94 % | 34 km | 100 % | 100 % | 311 (73) | 0.10 / 0.20 m / 1.3 % (national model only) | inspection; 1 open issue |
| Talinranta | 1 200 | 1 draft | 62 % | 7 km | 88 % | 77 % | 55 (4) | 0.10 / 0.18 m / 0.3 % (national model only) | 12 % of the land; steep where the ground is not; finished sheet for 23 % |
| Niemenmäki | 1 900 | 3 finished sheet | 77 % | 8 km | 97 % | 97 % | 47 (7) | 0.05 / 0.19 m / 3.1 % (national model only) | 3 % of the land; correcting by hand |
| Lehtisaari | 1 400 | 4 corrected by hand | 94 % | 12 km | 100 % | 100 % | 123 (11) | 0.06 / 0.14 m / 1.0 % (national model only) | inspection; 1 open issue |
| Kuusisaari | 610 | 4 corrected by hand | 95 % | 10 km | 100 % | 100 % | 167 (6) | 0.07 / 0.14 m / 0.9 % (national model only) | inspection |
| Koivusaari | 10 | 2 heights and roads checked | 55 % | 1 km | 100 % | 28 % | 14 (0) | 0.01 / 0.04 m / 0.0 % (national model only) | finished sheet for 72 % |

## Open issues

- **Lehtisaari**: Steps at -1737, -2627 cannot be walked up (`KNOWN` in `__tests__/tidy.test.ts`).
- **Munkkivuori**: Steps at 33, -5429 cannot be walked up (`KNOWN` in `__tests__/tidy.test.ts`).
- **Kotkavuori**: Steps at 204, -443 cannot be walked up (`KNOWN` in `__tests__/tidy.test.ts`).
- **Kotkavuori**: Steps at 204, -437 cannot be walked up (`KNOWN` in `__tests__/tidy.test.ts`).
- **Vattuniemi**: Steps at 545, 613 cannot be walked up (`KNOWN` in `__tests__/tidy.test.ts`).

Known everywhere (docs/modelling-an-area.md, "Known limits"): playgrounds are furnished by type and not as they are; ways through houses are open only where something shows how high they are.

## Next squares for `build.py`

Each is the square of 3.2 km that brings most people onto finished ground, among those that lie against ground finished by then, so that a rider always comes on. A proposal, worked out from where people live: look at the border of each in the aerial photo before building, move it by 50 m steps where it would cut houses, and give `place.py` the middle.

| | Around | Middle E, N (ETRS-GK25) | Latitude, longitude for `place.py` | Half | More residents on finished ground |
| ---: | --- | --- | --- | ---: | ---: |
| 1 | Leppävaara, Lintuvaara, Laajalahti | 25490900, 6678400 | 60.21825 24.83583 | 1600 | 39 400 |
| 2 | Tapiola, Niittykumpu, Pohjois-Tapiola, Haukilahti | 25488500, 6673600 | 60.17511 24.79281 | 1600 | 28 800 |
| 3 | Olari, Matinkylä, Niittykumpu, Haukilahti | 25485700, 6672400 | 60.16425 24.74245 | 1600 | 44 100 |
| 4 | Leppävaara, Kilo, Karakallio, Lintuvaara | 25488100, 6678800 | 60.22177 24.78530 | 1600 | 22 600 |
| 5 | Mankkaa, Henttaa, Sepänkylä, Kauniainen | 25485300, 6676400 | 60.20013 24.73496 | 1600 | 19 100 |
| 6 | Espoon keskus, Kauniainen, Sepänkylä, Kuurinniitty | 25482500, 6677200 | 60.20720 24.68440 | 1600 | 25 500 |
| 7 | Viherlaakso, Kauniainen, Lippajärvi, Laaksolahti | 25484900, 6679600 | 60.22884 24.72751 | 1600 | 19 200 |
| 8 | Kaitaa, Nöykkiö, Soukka | 25482900, 6670800 | 60.14978 24.69216 | 1600 | 18 100 |
| 9 | Espoonlahti, Saunalahti, Nöykkiö | 25480100, 6671600 | 60.15683 24.64167 | 1600 | 26 300 |
| 10 | Leppävaara, Lintuvaara | 25490500, 6680400 | 60.23619 24.82853 | 1600 | 15 000 |

## Sources

- Outlines: City of Espoo, kaupunginosat (CC BY 4.0); City of Helsinki, osa-alueet (CC BY 4.0). Kauniainen is what Espoo's districts leave free in their middle.
- Residents: HSY, Väestötietoruudukko 2025 (CC BY 4.0): squares of 250 m, each shared among the districts it lies in by its area. Squares with fewer than five people are not in it, so thinly settled districts have some more.
- Heights: see `tools/map/heights.py`.
