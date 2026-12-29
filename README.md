# Nested map zones and cable tracing

Preview of [the implementation](https://github.com/Eltarius/rackward/tree/feat/map-zones-v1) for [Rackward discussion #62](https://github.com/Bestbow35/rackward/discussions/62). All screenshots use the built-in demo. The devices and links are the same in both images.

| Before adding zones | Two racks inside one data center |
| --- | --- |
| ![Switch, server, NAS and workstation on the existing map](illustrations/map-zones/before.png) | ![Rack 01 contains the server and NAS, Rack 02 the workstation](illustrations/map-zones/nested.png) |

## Find a port without opening the whole room

**Data center** has three external links over five physical cables. The two 20 Gbps bonds and the single 10 Gbps link keep their identity when the room closes. Independent connections stay separate.

![The two purple bonds each carry 20 Gbps over two cables. The orange link carries 10 Gbps.](illustrations/map-zones/collapsed.png)

Hover over the NAS bond to see both member ports on `sw-agg-01` and their destination on `nas-01`.

![Switch ports sfp-sfpplus11 and sfp-sfpplus12 both connect to bond0 on the NAS.](illustrations/map-zones/hover.png)

Click or tap that link. **Data center** and **Rack 01** open. **Rack 02** stays closed. **Previous view** restores the original zoom, position and folds. On a phone, zoom in or tap the section of the link away from the switch to make it easier to select.

![The switch and NAS are outlined, with Rack 02 still collapsed](illustrations/map-zones/trace.png)

## Try it in a demo

Build the [feature branch](https://github.com/Eltarius/rackward/tree/feat/map-zones-v1) with `make build`, then run `./rackward serve --demo`. A fresh demo starts with the normal automatic map.

1. Open **Map → Add → Create zone**. Name it **Data center** and choose `pve-01`, `nas-01` and `ws-01`.
2. Create **Rack 01** with **Data center** as its parent. Move `pve-01` and `nas-01` into it. Add a sibling **Rack 02** for `ws-01`.
3. Lock the second rack. Collapse both racks, then the data center. Reload and follow the NAS bond.
4. Choose **Previous view**. Move the data center, resize it, then use **Undo**. Removing a zone leaves its devices and cables in place.

| Zone editor | Touch tracing in dark mode |
| --- | --- |
| <img src="illustrations/map-zones/editor.png" alt="Zone editor with a parent, color palette and two selected devices" width="510"> | <img src="illustrations/map-zones/mobile-trace.png" alt="A tap reveals the switch and NAS on a narrow screen" width="260"> |
