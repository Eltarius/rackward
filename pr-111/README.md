# Rackward · Zone assignments from the device panel

[PR #111](https://github.com/Bestbow35/rackward/pull/111) · [Previous review](https://github.com/Bestbow35/rackward/pull/104) · [v1.35.0](https://github.com/Bestbow35/rackward/releases/tag/v1.35.0)

I reran the original scenarios and a few extra cases on [6612c83](https://github.com/Bestbow35/rackward/commit/6612c83080fd2dbf598434fa92e17c2c9cdd625d) and v1.35.0 using isolated local builds of both revisions.

In the placement tests, 12/12 moves avoided overlaps, up from 6/12 on v1.35.0. With the device panel open, **Undo** worked in all six touch tests, up from 0/6. A rejected save on its own no longer leaves a success message or an extra Undo step. All 21 cables stayed intact, and the bonded links, tracing and **Tidy up** checks passed.

**I’d fix two remaining cases before merging.** Both involve a simulated HTTP error, and both leave a layout problem that persists after reload.

### 1. The second panel action can still save part of a rejected move

1. Show all Wi-Fi devices. Create two empty 440 × 650 zones, Room A at (−990, 0) and Room B at (−530, 0). Place `ups-01` at (−935, 1160) and `pdu-01` at (−485, 860).
2. Assign the UPS to A and hold the first `PUT /api/layout` pending. From the PDU panel, choose B.
3. Return HTTP 500 for the first PUT and let the next one succeed. Reload.

I expected only the PDU to join B. The second PUT contains both memberships but only the PDU’s position. The UPS stays at (−935, 1160) and becomes a member of A. A’s displayed height grows from 650 to 1,278.

I reproduced this 3/3 times with Wi-Fi shown, and 3/3 with Wi-Fi hidden when the second action was **No zone** for a PDU initially in B. With Wi-Fi hidden, assigning both devices to zones worked correctly 2/2 times. With Wi-Fi shown, waiting for the failed move to roll back before assigning the PDU also worked.

| Wi-Fi hidden, two assignments | Wi-Fi shown, two assignments |
| --- | --- |
| ![A stays empty and the PDU moves to B](screenshots/pr-repeat-hidden.png) | ![A stretches to the UPS after the rejected move](screenshots/pr-repeat-shown.png) |

Could the [next assignment](https://github.com/Bestbow35/rackward/blob/6612c83080fd2dbf598434fa92e17c2c9cdd625d/web/src/useMapZones.tsx#L169-L181) still see the optimistic zone list while React is applying the rollback? I’d check the second payload against the last confirmed layout, including the path with no additional Wi-Fi read.

### 2. A failed Wi-Fi lookup can bring back the original overlap

1. With front panels off, create Office at (950, 980), size 1150 × 660, with `sw-access-01` at (1376, 1198). Put `ap-office-01` at (100, 1170) and pin `laptop-01` to it at (400, 1320).
2. Hide Wi-Fi, assign the AP to Office and fail just the next `GET /api/topology?wifi=1` with HTTP 500. Allow the layout write to succeed.
3. Show Wi-Fi again and reload.

The UI confirms the move. The laptop and switch now share (1376, 1198). With a successful lookup the laptop lands at (1268, 1488). All 21 cables and 13 wireless associations remain intact.

| Successful lookup | One failed lookup |
| --- | --- |
| ![The switch and laptop are clear](screenshots/pin-collision-off-zoom.png) | ![The laptop and switch share a position](screenshots/pin-collision-fail-zoom.png) |

The [fallback to an empty map](https://github.com/Bestbow35/rackward/blob/6612c83080fd2dbf598434fa92e17c2c9cdd625d/web/src/useMapZones.tsx#L174-L180) loses the hidden obstacles. I’d retry the read and, if the positions are still unavailable, show an error and leave the layout untouched.

### Other observations for follow-up

- While the hidden Wi-Fi read is pending, Ctrl+Z can undo the previous successful assignment and then the pending one still applies. Once its PUT has started, Ctrl+Z works as expected.
- Hidden clients can still change the chosen row. With a visible client, a 500 × 200 zone fits the UPS on the first row. With that client hidden the UPS moves to a second row and the displayed height becomes 264. No overlap in either case on this PR.
- The switch width, keyboard focus and two manual zone drags you called out are still reproducible. A long unbroken zone name can also push Undo off a 320 px screen on both builds.

### Test coverage

The standard web suite passed on both versions, 623 tests on the PR and 617 on v1.35.0. All 90 Go packages with tests passed locally under the race detector, including API and storage. The nine independent placement checks and all 26 historical map checks passed on the PR. I used Playwright with Chromium, emulated touch screens and controlled HTTP failures on local demo data.
