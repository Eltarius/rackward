# Device zones · Review of Rackward PR #104

[Pull request](https://github.com/Bestbow35/rackward/pull/104) · [Tested revision d53deac](https://github.com/Bestbow35/rackward/tree/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8) · [Baseline v1.34.0](https://github.com/Bestbow35/rackward/tree/70aba926fafa6c1ae1da8a57f06618b7c72bc644) · [Decision 0191](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/docs/decisions/0191-map-zones.md) · [Discussion #62](https://github.com/Bestbow35/rackward/discussions/62#discussioncomment-20919945)

The full path, direct assignment and single Undo work well together. I'd keep the current interaction, including leaving a manual drag alone. **The main thing I'd fix before merging is placement.** An assignment can put one card exactly on top of another and save that result. The inventory and cables are still present, but a device can become very hard to find on the map.

[Run the focused tests](#focused-tests) · [Placement](#placement) · [Saving and undo](#saving-and-undo) · [Interaction](#interaction) · [Separate follow-up](#separate-follow-up) · [Checks that passed](#checks-that-passed) · [Scope](#scope)

## Focused tests

Copy [mapZones.placement.test.ts](mapZones.placement.test.ts) into `web/src/` on the tested revision. From `web/` with the project dependencies installed, run

```sh
npm run typecheck
npm test -- src/mapZones.placement.test.ts --reporter=verbose
```

TypeScript passes. **One control passes and two cases fail** on d53deac. These three cases are a portable subset of nine additional geometry checks. They use the actual `spotInZone`, `assignZone` and `zoneFrames` functions and allow any valid placement that fits the resulting frame and avoids the other devices.

| Case | Expected | Observed |
| --- | --- | --- |
| Right side occupied, space below | Clear of other cards | Pass |
| Right and bottom occupied | Clear of both outside devices | Overlaps the AP |
| Full rack with two adjacent sibling racks | Clear of their members | Overlaps the AP in the rack below |

The remaining cases below were checked in Chromium. They also exercise rendering, persistence and view preferences which the focused file does not simulate.

## Placement

### 1. Full rack with neighbors on two sides

Start a fresh `rackward serve --demo`. The coordinates here are map units before zoom. I set up positions and zone membership through the demo layout API and then selected the destination in the real device panel.

| Item | Top left | Size | Initial membership |
| --- | --- | --- | --- |
| Rack 01 | (0, 0) | 266 × 186 | Root zone |
| pdu-01 | (18, 68) | 230 × 100 | Rack 01 |
| plug-desk | (280, 68) | 230 × 100 | None |
| ap-lounge-01 | (18, 208) | 230 × 100 | None |
| ups-01 | (640, 68) | 230 × 100 | None |

1. Open `ups-01` and choose **Zone → Rack 01**.
2. Check the two cards below the PDU, then reload and inspect `GET /api/topology`.
3. Both the UPS and the AP are at **(18, 208)**. All 230 × 100 units overlap. [The overlap survives reload](screenshots/crowded-reloaded.png). Removing the lower obstacle gives a working control.

| Before | After assigning the UPS |
| --- | --- |
| ![The AP is just below the PDU](screenshots/crowded-before.png) | ![The UPS completely covers the AP](screenshots/crowded-after.png) |

[mapZones.ts L213–232](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/mapZones.ts#L213-L232) rejects collisions against `here`. Obstacles in `outside` only add a cost when the frame grows. If both immediate directions are occupied, the lowest-cost candidate may still overlap a card.

**Suggested change.** Check the proposed card or moving group against all relevant obstacles. Keep the area and frame-growth score for ranking safe candidates. Include fallback positions past the neighbors when the first row and column are blocked. Simply tightening the rejection check can leave `best` undefined at line 231. A placement that has to extend the frame should still leave each device reachable.

### 2. A tall card in a rack collapsed at page load

Use a rack at (0, 0), 266 × 740, with `nas-01` at (18, 68). Its rendered height in this demo is 521. Assign the UPS from outside the rack. Reset to the same starting layout for each run.

| Initial condition | UPS y | Observed |
| --- | --- | --- |
| Rack open | 629 | Clear of the NAS |
| Collapse after rendering, no reload | 629 | Clear of the NAS |
| Collapse, reload, then assign | 208 | UPS fully overlaps the NAS |

| Already measured | Collapsed when the page loaded |
| --- | --- |
| ![UPS below the NAS](screenshots/tall-after.png) | ![UPS covers the middle of the NAS](screenshots/folded-after.png) |

[boxOf](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/useMapZones.tsx#L38-L41) falls back to 100 for an unmeasured height. The two results correspond to 68 + 521 + 40 and 68 + 100 + 40. [The assignment path](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/useMapZones.tsx#L148-L154) uses this box before the hidden member has rendered.

**Suggested change.** Resolve the dimensions from the card content, sizing preferences and faceplate when no measurement is available. [sizeOf](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/Topology.tsx#L451-L459) is a useful starting point. Check a custom-sized card as well. Loading the same rack collapsed should leave enough room for the full NAS card when it opens.

### 3. Hidden and grouped clients

#### Pinned Wi-Fi client moves with its AP

This one uses the demo topology directly. Turn off faceplates, put `ap-office-01` at (100, 1170) and pin `laptop-01` at (400, 1320) with that AP as its anchor. Put `sw-access-01` at (1376, 1198) in **Office**, a zone at (950, 980) sized 1150 × 660.

1. Hide **All Wi-Fi devices**, then assign the AP to Office from the AP panel.
2. Show Wi-Fi again and reload. The AP is at (1076, 1048). The client and switch now share **(1376, 1198)**.
3. Repeat from the original layout with Wi-Fi shown throughout. The AP ends up at (1630, 1048) and the laptop at (1930, 1198), clear of the switch.

| Wi-Fi shown during assignment | Wi-Fi hidden during assignment, then shown |
| --- | --- |
| ![Client beside the AP, clear of the switch](screenshots/pin-collision-on-zoom.png) | ![Laptop overlaps the switch name](screenshots/pin-collision-off-zoom.png) |

[Topology.tsx L650–653](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/Topology.tsx#L650-L653) requests clients according to the current view. [The moving group](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/mapZones.ts#L209-L212) only includes available cards, while [the store](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/internal/store/layout.go#L79-L89) also moves saved pins that are hidden. Include these offsets in the group footprint without making Wi-Fi clients direct zone members.

#### Hidden wired client

With client folding off, use a 266 × 370 rack at (0, 0) with the PDU at (18, 68). Place `desktop-01` at (18, 208) inside the rectangle but leave it unassigned. Hide **Clients**, assign the UPS, then show clients again. Both end up at (18, 208). The 189 × 36 client is covered. With clients visible, the UPS goes to y = 284.

| Clients visible during assignment | Clients hidden, then restored |
| --- | --- |
| ![Desktop and UPS have separate positions](screenshots/visible-reloaded.png) | ![The UPS overlaps the hidden desktop](screenshots/hidden-reloaded.png) |

[useMapZones.tsx L149](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/useMapZones.tsx#L149) filters out hidden cards with no zone owner. A saved position can still be occupied regardless of the current user's view preferences.

#### Client coming out of a folded group

For this case I simulated nine wired clients on one switch in the topology **read** response. The demo IDs, layout writes and Undo were real. With faceplates off, put the switch at (860, 300) in a 720 × 450 room at (730, 180). The group is at (72, 210). Give `speaker-living` an old individual position of (860, 300), now occupied by the switch.

Open the nine-client group and assign the speaker to the room from its panel. The group correctly drops to eight, but the speaker reappears on the switch. With no saved individual position, or one outside the room, it gets a clear place at (1114, 248).

| Free placement | Old position occupied |
| --- | --- |
| ![The speaker is beside the switch](screenshots/fold-saved-in.png) | ![The speaker hides the switch title](screenshots/fold-overlap-in.png) |

[useMapZones.tsx L150](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/useMapZones.tsx#L150) restores the old position. [mapZones.ts L205–207](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/mapZones.ts#L205-L207) keeps it once it is in the frame and outside child zones. For a newly exposed individual card, also check whether that historical position is still free.

## Saving and Undo

### 4. A rejected write leaves a success message and an extra Undo step

1. Successfully assign `ups-01` to Room A.
2. Select Room B and simulate an HTTP 500 response to this `PUT /api/layout` in Playwright. Allow the subsequent topology refresh.
3. The server and field both show Room A. An error is visible alongside **Moved ups-01 to Room B** and **Undo**.
4. The first Undo sends no write and reports that the zones changed. The second undoes the last successful assignment to A.

| Error and success shown together | First Undo after the failed save |
| --- | --- |
| ![Panel says Room A while the notice reports Room B](screenshots/pr-write-error.png) | ![Undo says the zones changed](screenshots/pr-write-error-undo.png) |

[Topology.tsx L2106–2113](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/Topology.tsx#L2106-L2113) calls `say` on the returned label while [the shared commit path](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/Topology.tsx#L1016-L1041) is still saving. It also records history before the response. Confirm success after persistence and remove only the failed step on rejection. Preserve the previous successful Undo. Rapid saves and immediate Undo worked when every response succeeded.

### 5. The mobile device panel covers Undo

Assign a zone or choose **No zone** while the full-screen panel stays open. Hit-testing the center of the Undo button gave these results.

| Emulated viewport | Locale | Hit target |
| --- | --- | --- |
| 390 × 844 | French | Device panel |
| 320 × 568 | German | Device panel |
| 844 × 390 | German | Device panel |
| 1540 × 975 | English | Undo button |

| Panel open | Panel closed within 10 seconds | After a tap on Undo |
| --- | --- | --- |
| ![Panel covers the action](screenshots/pr-fr-undo-hidden.png) | ![Undo is now visible](screenshots/pr-fr-undo-visible.png) | ![Original membership restored](screenshots/pr-fr-undo-done.png) |

On the 390 × 844 run the panel intercepted the tap. Closing it before the [ten-second timeout](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/Topology.tsx#L1352-L1357) made Undo reachable. A tap then restored the original membership, verified via the API. Consider rendering the [notice](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/Topology.tsx#L2804-L2816) inside or above the full-screen panel. Easy Undo matters here because assignment intentionally moves the card immediately.

## Interaction

### 6. A switch can widen an empty rack unnecessarily

Assign `sw-agg-01` to an empty 720 × 300 zone at (0, 0). Start with the switch at (360, 500). Compare a clear source area with a PDU at (100, 500) and a plug at (620, 500) constraining the original faceplate.

| Full 520-unit faceplate at source | Faceplate constrained to 230 at source |
| --- | --- |
| ![Zone remains 720 units wide](screenshots/switch-after.png) | ![The displayed left edge moves 145 units](screenshots/small-switch-after.png) |

In the constrained case the faceplate returns to 520 at the destination. The rendered frame starts at x = −145 and spans 865, including after reload. The stored width is still 720. [The placement uses the old horizontal offset](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/useMapZones.tsx#L151-L154) before [frontRooms recalculates it](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/front.ts#L198-L218). It would help to account for the destination width and offset when choosing the anchor.

### 7. Keyboard focus

With reduced motion enabled, open Zone and press Escape without using an arrow key. Both the menu and the panel close. After one arrow key, only the menu closes. With normal motion, Escape closes just the menu. Selecting a zone with Enter can also leave focus on `BODY`, so Tab goes to the Rackward logo. Cancelling the new-zone dialog can lose focus in the same way.

| Before Escape | After Escape with reduced motion |
| --- | --- |
| ![Zone menu open inside the device panel](screenshots/pr-escape-before.png) | ![The entire panel closes](screenshots/pr-escape-after.png) |

The initial focus issue also occurs in the existing View and Export menus on v1.34.0 with reduced motion. At [the initial focus call](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/Menu.tsx#L30-L32) the first option was still hidden. The new [SidePanel guard](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/SidePanel.tsx#L174-L178) checks the event target. Consider also checking for an open menu as [the map already does](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/Topology.tsx#L1738-L1745), and return focus to the trigger when appropriate. Skipping disabled choices with both arrow keys worked well.

## Separate follow-up

### 8. A failed queued edit can be partially persisted by the next one

This also affects existing zone moves on the baseline. I'd track the shared queue separately.

1. Delay the request assigning `ups-01` to Room A. While it is pending, assign `pdu-01` to Room B.
2. Return an HTTP 500 for the first write and let the second succeed. Reload. Compare with two successful responses.
3. The second request contains both memberships and **only the PDU position**. The first failed assignment survives, but its move does not.

| After reload | Both requests succeed | First request fails |
| --- | --- | --- |
| UPS owner and position | Room A at (−972, 68) | Room A at its original (−935, 1160) |
| PDU owner and position | Room B at (−512, 68) | Room B at (−512, 68) |
| Room A stored height | 650 | 650 |
| Room A displayed height | 650 | 1278 |

| Both writes succeed | First write rejected |
| --- | --- |
| ![Both cards in their original destination frames](screenshots/pr-two-writes.png) | ![Room A stretches down to the unmoved UPS](screenshots/pr-two-writes-refused.png) |

**Baseline control.** On both builds, moving Room A 40 units right and Room B 40 down with the same failure sequence saved the first frame's new x without carrying its device. The [queue](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/Topology.tsx#L600-L627) serializes requests, but each request contains the full proposed zone tree with just its own position changes. Rebasing dependent edits on the last confirmed state after a failure, or temporarily holding them until reconciliation, would prevent a partial replay. The API still receives complete individual transactions.

## Checks that passed

| Area | Observed |
| --- | --- |
| Creation and editing | First zone with the current device selected, empty name blocked, cancel without a write, nested creation, reparent, rename, delete with promotion, and repeated Undo through reload. |
| Membership | Child → parent → sibling → No zone. One direct owner at a time. Choosing the current option sends no write. Removing membership leaves the card where it was. |
| Dragging | Dragging across a border keeps the previous membership without prompting. Assigning an already visible card inside the target keeps its position. |
| Locks and view-only access | A locked source has no picker. A locked destination is disabled and skipped with both arrow keys. The simulated viewer gets the path without editing controls and sees no field when there are no zones. No layout writes from that view. |
| External changes | After another edit renamed and locked the zone, a refresh updated the panel. Undo declined to overwrite the changed tree and made no layout write. |
| Undo and navigation | Five consecutive Undos, three rapid assignments with a delayed first success, immediate Undo while saving, distant zones with identically named racks, automatic panning and temporary reveal of collapsed branches all worked. The abbreviated notice only shows the last part of the path. |
| Bonds and tracing | All 21 demo cables unchanged. Two bonds kept their IDs and represented four cables after a panel move and collapse. In the earlier nested-room fixture, three logical links still represented five cables. Trace, return, touch, search, collapsed ends and known versus unverified LLDP pairings worked. |
| Tidy up | The upstream switch stayed above the locked zone. Members stayed in place through collapse, expansion, Undo, repeat and reload on both versions. |
| Wi-Fi | Four-client group grid, visible and hidden pins with clear destinations, two assignment changes followed by two Undos, removal and reload. All 13 radio associations preserved. Simulated roaming updated the inherited path and cleared the old pin without changing the zone tree. |
| Server controller | A demo host and its management controller separated when put in different zones and regrouped in the same zone. Their association and cabling survived two Undos and reload. |
| Languages and shared menus | English, French and German flows checked. All eight added strings covered in both translation catalogs, existing values and placeholders preserved. The baseline's 437 missing French strings are unchanged. German has no missing entries. View and Export behaved as on the baseline. |

| Zone selector | After assignment |
| --- | --- |
| ![Nested choices and a disabled destination](screenshots/pr-choices.png) | ![UPS in the selected rack with its full path](screenshots/pr-moved.png) |

| Collapsed bond with an unknown physical pairing | Tidy up with a locked zone |
| --- | --- |
| ![The NAS bond is a single link with both candidate switch ports](screenshots/hover.png) | ![Upstream switch above the zone](screenshots/after.png) |

## Scope

I used Codex to help review the 15 changed files and run the checks. The two builds were tested on isolated local instances of `rackward serve --demo`. The screens show synthetic demo devices. I checked the rendered card bounds, saved positions and memberships, and repeated the relevant checks after reloading. The UI runs used Playwright with Chromium, including emulated touch and reduced motion. I didn't test Safari, Firefox, physical phones or production networks. The viewer role was simulated in the session response, so the browser checks only cover viewer UI behavior. Some LLDP pairings, the grouped wired clients, roaming and the failed writes were simulated, as described above.

| Local check | Result |
| --- | --- |
| Production builds and TypeScript | Both builds passed. The same Vite chunk-size warning appears on both. |
| Project web tests | PR 617/617 across 70 files. Baseline 608/608 across 69 files. |
| Extra placement checks | 7/9 passed. The two failures are reproduced in the focused file at the top. |
| Server tests | `make -j3 test-race` passed across 87 Go packages with tests, including API and store. A local macOS Bash wrapper added `/sbin` to PATH for the deployment test to find `sha256sum`. No project assertions were changed. |
| Other checks | `make lint vet check-notices check-fixtures` and `git diff --check` passed. The browser comparison suite passed on both versions. A screenshot timeout in the test harness was increased from 4 to 30 seconds before rerunning the full PR suite. |

### Large layouts

An exploratory Node 22 measurement of `spotInZone` gave the following local medians after a warm-up. These are isolated function timings under variable load, with different frame sizes for the two layouts. They are a way to choose test data. Browser latency will vary.

| Cards in one zone | Regular grid | Staggered coordinates |
| --- | ---: | ---: |
| 24 | 0.15 ms | 0.84 ms |
| 128 | 0.85 ms | 21.50 ms |
| 256 | 2.08 ms | 70.90 ms |
| 512 | 3.11 ms | 662.82 ms |

The grid had 12 columns, 410 units between columns, 350 between rows and cards of 230 × 100. The staggered run added each card's index to both coordinates. [The candidate loops](https://github.com/Bestbow35/rackward/blob/d53deacd5e5abcb5eb526a80af60e7e985e3ecf8/web/src/mapZones.ts#L221-L228) combine distinct x and y values and scan obstacles. A larger irregular layout is worth including when extending the search. I'd check for a safe in-frame candidate first and keep a bounded fallback when the near sides are occupied.

### What I'd retest after a fix

- The assigned card and all cards moving with it remain reachable with no new overlaps, both immediately and after reload.
- The same saved plan is safe with the destination open, collapsed, or collapsed on page load, and with client visibility toggled.
- A failed save leaves the field, notice and next Undo consistent with the server.
- One Undo is reachable from the open panel, including on a phone, and restores both membership and position after a successful move.
- No change to cable identities, Wi-Fi ownership, lock behavior or the existing prompt-free drag interaction.
