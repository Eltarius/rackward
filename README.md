# Collapse map zones and trace external links

In this demo, five cables connect a room to one switch. Two 20 Gb/s bonds use two cables each, and a workstation uses the fifth. Collapse the room and you can still follow each of the three connections and see how many devices need attention.

This is the second part of [discussion #62](https://github.com/Bestbow35/rackward/discussions/62#discussioncomment-20887721), building on [the zones from #84](https://github.com/Bestbow35/rackward/pull/84) [integrated into main](https://github.com/Bestbow35/rackward/commit/f542755cd08796e7b3c8350e807b4d3de14117d8). It follows [Alex’s guidance on bond members](https://github.com/Bestbow35/rackward/discussions/62#discussioncomment-20893973).

| Two racks inside the room | The same room collapsed |
| --- | --- |
| ![The server and NAS in Rack 01 and workstation in Rack 02](illustrations/map-zones/nested.png) | ![Three devices, one to check, three external links and five cables](illustrations/map-zones/collapsed.png) |

### Try it

1. Select the zone name to collapse it. The summary includes devices in nested zones. Cables inside the zone disappear. Each external connection has its own line, including links to a folded client card.
2. Hover over a line to inspect both ends. A bond stays on one line. LLDP identifies both pairs of ports on the server link. For the NAS, Rackward knows switch ports 11 and 12 and the far bond name. It lists those ports without guessing where they land.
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

<details>
<summary>Before and after Tidy up with a locked zone</summary>

In the demo, select **Tidy up**, create a zone for `pve-01`, `nas-01` and `ws-01`, lock it and select **Tidy up** again. The zone header used to push `sw-agg-01` below the entire frame. The switch now stays above its devices with room for its cables. The zone and all three devices stay in place.

| Before the fix | After the fix |
| --- | --- |
| ![The aggregation switch below the locked zone with the uplink running around its edge](illustrations/map-zones/tidy-before.png) | ![The same switch between the core and the locked zone with short cable runs](illustrations/map-zones/tidy-after.png) |

</details>

The zone controls, counts and cable details are available in English, French and German. Screenshots from `rackward serve --demo`. [Review the changes on the fork](https://github.com/Eltarius/rackward/compare/c2245453ca76b9f2fbe27330fef60e13c7555194...a97c82520038a66428b329efa65d3650bc00017d).
