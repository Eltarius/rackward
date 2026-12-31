# Rackward PR #124 · Zone saves and Undo

[Pull request](https://github.com/Bestbow35/rackward/pull/124) · [Original report](https://github.com/Bestbow35/rackward/pull/111#pullrequestreview-6570924231) · [Change under test](https://github.com/Bestbow35/rackward/commit/759993194415b29b8584f133ee72dd6d6a7f4ad5)

Both original failure cases passed on the new revision. I found one regression in the layout lock and several related cases worth keeping in the test suite.

I used three isolated builds of `rackward serve --demo` with the same sample data. Playwright drove Chromium and delayed or failed specific HTTP requests. I checked the outgoing layout writes, read back the server state and reloaded the page. All screenshots use demo data.

| Build | Revision | Web suite | Rejected assignment incorrectly persisted | Unlock → Lock after first save failed |
| --- | --- | ---: | ---: | --- |
| [v1.36.0](https://github.com/Bestbow35/rackward/releases/tag/v1.36.0) | `ab7afe4` | 684/684 | 6/8 | Locked |
| [#116](https://github.com/Bestbow35/rackward/pull/116), parent of the fix | `67c5e99` | 686/686 | 6/8 | Locked |
| [#124](https://github.com/Bestbow35/rackward/pull/124) | `7599931` | 693/693 | 0/8 | **Unlocked** |

## 1. Regression in the layout lock

1. Start with **Room A** locked and `ups-01` inside. Click **Unlock Room A** and hold the first `PUT /api/layout` pending.
2. As soon as **Lock Room A** appears, click it.
3. Return HTTP 500 for the first PUT. Let the next one succeed. Reload and inspect `GET /api/topology`.

| Click order | HTTP responses | v1.36.0 and #116 send | #124 sends | Final state on #124 |
| --- | --- | --- | --- | --- |
| Unlock → Lock | 500 → 200 | `false → true` | `false → false` | **Unlocked**, editing available |
| Lock → Unlock | 500 → 200 | `true → false` | `true → true` | **Locked**, editing unavailable |

With two successful writes, both sequences end in the requested state on all three builds. This concerns the map’s layout lock. I did not test account permissions.

| #116 after reloading | #124 after reloading |
| --- | --- |
| ![Lock active, no edit pencil](screenshots/lock-116.png) | ![Zone remains editable after the final Lock click](screenshots/lock-124.png) |

[The queued action](https://github.com/Bestbow35/rackward/blob/759993194415b29b8584f133ee72dd6d6a7f4ad5/web/src/useMapZones.tsx#L221-L224) captures only the zone ID. [The handler](https://github.com/Bestbow35/rackward/blob/759993194415b29b8584f133ee72dd6d6a7f4ad5/web/src/useMapZones.tsx#L142-L145) inverts the current value after rollback. I’d capture the requested value at click time, apply it to the latest zone, and skip the write and Undo entry if the restored state already matches.

## 2. A rejected assignment followed by a second action

Create two empty 440 × 650 zones, A at (−990, 0) and B at (−530, 0). Place `ups-01` at (−935, 1160) and `pdu-01` at (−485, 860). Assign the UPS to A, hold the first PUT and start the second action while waiting. Refuse the first PUT with HTTP 500 and accept the second.

| Second action | v1.36.0 and #116 | #124 |
| --- | --- | --- |
| Assign the PDU to B, Wi-Fi shown | Wrong UPS membership in 3/3 | Correct in 3/3 |
| Assign the PDU to B, Wi-Fi hidden | Correct in 2/2 | Correct in 2/2 |
| Choose **No zone** for a PDU initially in B, Wi-Fi hidden | Wrong UPS membership in 3/3 | Correct in 3/3 |

On #124, the UPS stays outside A at its original position. A stays 650 units high. I also failed the first map read after the rejected save. The second write still contained only the PDU’s membership. With two successful writes, both devices reached their selected zones.

| v1.36.0 with Wi-Fi shown | #124 with Wi-Fi shown |
| --- | --- |
| ![A stretches down to the rejected UPS position](screenshots/assignment-136.png) | ![A stays empty and the PDU joins B](screenshots/assignment-124.png) |

Creating C from the PDU, locking A or B, renaming B and deleting B also passed. **Renaming A itself** still restores the refused membership. Open the editor for A while the first PUT is pending. Change just the name, leave the preselected UPS checkbox alone and save. Refuse the initial move and allow the rename. After reload, the UPS belongs to the renamed zone. On #124 the frame moves to (−953, 1092) and shrinks to 266 × 186 around the stationary UPS. The incorrect membership was also present on both older builds.

| Rename dialog during the first save | After reload |
| --- | --- |
| ![UPS already checked before the name change](screenshots/rename-dialog.png) | ![Renamed zone surrounding the UPS](screenshots/rename-result.png) |

The [queued editor submission](https://github.com/Bestbow35/rackward/blob/759993194415b29b8584f133ee72dd6d6a7f4ad5/web/src/useMapZones.tsx#L181-L189) retains the form’s membership list. If the user only changed the name, it may be safer to use the latest confirmed membership when applying that edit.

## 3. Hidden Wi-Fi lookup and recovery

With front panels off, create Office at (950, 980), size 1150 × 660, with `sw-access-01` at (1376, 1198). Place `ap-office-01` at (100, 1170) and pin `laptop-01` to it at (400, 1320). Hide Wi-Fi and assign the AP to Office from its panel.

- **One failed lookup.** Return HTTP 500 for the next `GET /api/topology?wifi=1`. The two older builds saved the laptop at the switch’s position. #124 retried, saved once and moved the laptop to (1268, 1488). No overlap after showing Wi-Fi, reloading or zooming.
- **Two failed lookups on #124.** No layout PUT, no new Undo entry, no changed membership or positions. The error message identified the AP and offered a way to retry in English, French and German. A manual retry after recovery succeeded.

| v1.36.0 after one failed read | #124 after one failed read |
| --- | --- |
| ![Laptop covers the switch](screenshots/wifi-136.png) | ![Laptop clear of the switch](screenshots/wifi-124.png) |
| **Two failed reads on #124, French message** | **Manual retry after recovery, English UI** |
| ![French notification explaining the AP stayed in place](screenshots/wifi-retry-message-fr.png) | ![One successful move after retrying](screenshots/wifi-retry-success.png) |

### A separate timing issue while enabling Wi-Fi

Start with the same layout and Wi-Fi hidden. Select **View → All Wi-Fi devices**. Delay the first Wi-Fi GET from that toggle. Before it completes, assign the AP to Office. Let every request succeed. On all three builds, the laptop and switch share (1376, 1198) after reload. Waiting for the clients to load before assigning the AP avoids it. No HTTP error is necessary.

| Activation read finished before the move | Activation read still pending at the time of the move |
| --- | --- |
| ![Separate cards after waiting for the clients](screenshots/wifi-ready.png) | ![Overlap after moving before the clients loaded](screenshots/wifi-pending.png) |

[The toggle](https://github.com/Bestbow35/rackward/blob/759993194415b29b8584f133ee72dd6d6a7f4ad5/web/src/Topology.tsx#L2241-L2248) changes the preference before the map has loaded the clients. The [placement check](https://github.com/Bestbow35/rackward/blob/759993194415b29b8584f133ee72dd6d6a7f4ad5/web/src/Topology.tsx#L1086-L1091) could wait for the [loaded topology](https://github.com/Bestbow35/rackward/blob/759993194415b29b8584f133ee72dd6d6a7f4ad5/web/src/Topology.tsx#L742-L750) to include them.

## 4. Undo while a move is pending

The original Ctrl+Z scenario passed on #124. Move the UPS to A, pick B and press Ctrl+Z while the Wi-Fi lookup is pending. The UPS returns to A. With no previous move it returns to **No zone**. Both cases also pass if Ctrl+Z is pressed while the PUT is pending.

**Two moves queued, first one refused.** Use the two rooms from section 2 with Wi-Fi shown. Hold the UPS move to A, request the PDU move to B, then press Ctrl+Z before releasing the first write. Refuse the first and accept the second. In 3/3 runs the PDU stayed in B after reload. No third PUT was sent.

| Timing | Outcome on #124 |
| --- | --- |
| Both writes succeed | B is undone, A is preserved |
| Only the second write fails | A is preserved |
| First write fails, Ctrl+Z issued before its response | B remains applied |
| First write fails, Ctrl+Z issued after B succeeds | B is undone |

| Ctrl+Z while the first write is pending | Ctrl+Z after B succeeds |
| --- | --- |
| ![PDU still belongs to B](screenshots/undo-queued.png) | ![PDU back at its original position](screenshots/undo-after.png) |

The [Undo guard](https://github.com/Bestbow35/rackward/blob/759993194415b29b8584f133ee72dd6d6a7f4ad5/web/src/Topology.tsx#L1488-L1494) captures the last history entry while B is waiting. It’s worth checking whether the refused A entry can suppress the Undo intended for B.

## Other checks

- The existing two manual zone moves case is still reproducible, as noted in the PR. I kept it separate from the panel tests.
- If the save for Undo itself fails, a second Ctrl+Z cannot retry the same step. I reproduced this on all three builds.
- The display width discrepancy with filtered clients is still present in the tight layout, 520 units versus 460. No overlap in that test.
- All 21 demo cables and 13 wireless associations remained intact in the AP scenarios. Both 20 Gbit/s bonded links retained their IDs when collapsing and expanding the rack.
- Production builds, TypeScript, Go lint, `go vet`, notices, fixtures and the translation comparison passed. Four web tests initially timed out under concurrent load. The complete suites passed with two workers and the standard timeout. I also reran the default `make web-test` on #124 and all 693 passed. I did not rerun the full Go suite or race detector for this frontend change.
