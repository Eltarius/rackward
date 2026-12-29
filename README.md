# Nested map zones and cable tracing

Preview of [the implementation](https://github.com/Eltarius/rackward/tree/feat/map-zones-v1) for [Rackward discussion #62](https://github.com/Bestbow35/rackward/discussions/62). All screenshots use the built-in demo. The devices and links are the same in both images.

| Before adding zones | Two racks inside one data center |
| --- | --- |
| ![Switch, server, NAS and workstation on the existing map](illustrations/map-zones/before.png) | ![Rack 01 contains the server and NAS, Rack 02 the workstation](illustrations/map-zones/nested.png) |

## Find a port without opening the whole room

With **Data center** collapsed, each of the five external cables is still selectable. Hover over one to read both ends. In this example, port `sfp-sfpplus12` on `sw-agg-01` connects to `bond0` on `nas-01`.

![Five separate cables enter the collapsed data center. The highlighted cable shows its endpoints.](illustrations/map-zones/hover.png)

Click or tap that cable. **Data center** and **Rack 01** open. **Rack 02** stays closed. **Previous view** restores the original zoom, position and folds.

![The switch and NAS are outlined, with Rack 02 still collapsed](illustrations/map-zones/trace.png)

## Try it in a demo

Build the [feature branch](https://github.com/Eltarius/rackward/tree/feat/map-zones-v1) with `make build`, then run `./rackward serve --demo`. A fresh demo starts with the normal automatic map.

1. Open **Map → Add → Create zone**. Name it **Data center** and choose `pve-01`, `nas-01` and `ws-01`.
2. Create **Rack 01** with **Data center** as its parent. Move `pve-01` and `nas-01` into it. Add a sibling **Rack 02** for `ws-01`.
3. Lock the second rack. Collapse both racks, then the data center. Reload and follow one of the NAS cables.
4. Choose **Previous view**. Move the data center, resize it, then use **Undo**. Removing a zone leaves its devices and cables in place.

| Zone editor | Touch tracing in dark mode |
| --- | --- |
| <img src="illustrations/map-zones/editor.png" alt="Zone editor with a parent, color palette and two selected devices" width="510"> | <img src="illustrations/map-zones/mobile-trace.png" alt="A tap reveals the switch and NAS on a narrow screen" width="260"> |
