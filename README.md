# Collapse map zones and trace external links

A room can have five cables to one switch and still have just three connections to follow. In this demo, two 20 Gb/s bonds each use two cables and a workstation uses the fifth. Collapse the room and you can still pick each connection, see which device needs attention and follow a link without opening every rack.

This is the second part of [discussion #62](https://github.com/Bestbow35/rackward/discussions/62#discussioncomment-20887721), following [#84](https://github.com/Bestbow35/rackward/pull/84). It follows [Alex’s guidance on bond members](https://github.com/Bestbow35/rackward/discussions/62#discussioncomment-20893973).

| Two racks inside the room | The same room collapsed |
| --- | --- |
| ![The server and NAS in Rack 01 and workstation in Rack 02](illustrations/map-zones/nested.png) | ![Three devices, one to check, three external links and five cables](illustrations/map-zones/collapsed.png) |

### Try it

1. Select the zone name to collapse it. The summary includes devices in nested zones. Cables inside the zone disappear. Each external connection has its own line, including links to a folded client card.
2. Hover over a line to inspect both ends. A bond stays on one line. The server reports both port pairs. For the NAS, Rackward knows switch ports 11 and 12 and the far bond name. It lists those ports without guessing where they land.
3. Click, tap or press Enter on the line. The map shows both ends, opens just the zones on the path and highlights the endpoint cards. **Previous view** or Escape restores the folds, pan and zoom.

| Server with confirmed LLDP port pairs | NAS with an unknown port pairing |
| --- | --- |
| ![Switch port 13 connects to eno6 and port 14 to eno5](illustrations/map-zones/known.png) | ![The two switch ports are shown under bond-nas, with only bond0 known at the NAS](illustrations/map-zones/hover.png) |

<details>
<summary>Tracing the NAS connection on desktop and mobile</summary>

Rack 01 opens to show the NAS. Rack 02 stays closed and locked.

<img src="illustrations/map-zones/trace.png" alt="The NAS and switch highlighted with the Previous view button above them" width="760">

<img src="illustrations/map-zones/mobile-trace.png" alt="A tap shows the same devices, member ports and return control on a phone" width="320">

</details>

The zone controls, counts and cable details are available in English, French and German. Screenshots from `rackward serve --demo`. [Review the changes on the fork](https://github.com/Eltarius/rackward/compare/9a178a5a2a4dc4df935f3096451e7eef7d376daf...3a3152422f04ad9c3370908324ef457307a067ef).
