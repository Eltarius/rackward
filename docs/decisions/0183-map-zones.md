# 0183 — Optional nested zones on the map

Status: proposed
Date: 2026-12-29

## Context

On a large map it can be hard to find an endpoint in a rack or a room. Several
cables may enter that room through the same switch. Someone tracing a fault
needs to see which port reaches which device, even with the room closed.
See [discussion #62](https://github.com/Bestbow35/rackward/discussions/62).

## Decision

Keep automatic placement as the default. An editor can use **Add → Create zone**
or start from a selection. A zone has a name, color, optional parent, rectangle,
lock and collapsed state. A device can belong directly to one zone per view.
Assignment is explicit and follows the device ID across cable and port changes.
Wi-Fi-only clients keep the existing access point layout.

Moving a zone carries its contents. A lock fixes a zone relative to its parent
and prevents moving its direct members separately. Removing a zone promotes
its contents one level. Tidy up leaves assigned devices in place.

A collapsed zone shows device, issue and external link counts. Keep each
bond as one link with its combined speed and show the physical cable count
when it differs. Independent links stay separate. Hover shows the real devices
and each member port. Clicking or tapping opens the required ancestors,
highlights both ends and offers **Previous view**. This inspection and a
viewer's folds are local. Neither writes to the shared layout.

## Consequences

The map uses the same discovered devices and links. The new tables key the
zone tree and membership by view. Only `main` is exposed today. Named views
would also need per-view device positions in place of the current single
layout. Automatic VLAN or subnet grouping is outside this change.

A layout request can save the tree and moved cards in one transaction. Leaving
out `zones` preserves it for older clients. Sending `[]` removes the tree.
Concurrent edits to the tree use the last saved version. The showcase leaves
out user-defined zone names and membership.
