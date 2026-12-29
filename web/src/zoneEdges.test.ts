import { describe, expect, it } from "vitest";

import type { TopoLink } from "./api";
import { routeCables } from "./cableRoutes";
import { buildEdges } from "./edges";
import { zoneEdges, zoneNodeID } from "./mapZones";

const member = (port: number, peer = "nas"): TopoLink => ({
  id: String(port), source: "lacp", status: port === 2 ? "down" : "up", speed_mbps: 1000, confidence: 1, first_seen: "", last_seen: "",
  a: { device_id: "sw", interface: `p${port}`, label: `Port ${port}`, bond: "lag1" },
  b: { device_id: peer, interface: `eth${port}`, label: "" },
});
const rack = zoneNodeID("rack");
const names = new Map([["sw", "Switch"], ["nas", "Storage"]]);

describe("bonds at a zone boundary", () => {
  const links = [member(1), member(2)];

  it("keeps the normal bond on the open map and when neither end crosses a boundary", () => {
    const usual = buildEdges(links);
    expect(usual).toHaveLength(1);
    expect(usual[0]!.data).toMatchObject({ partial: true, downs: 1 });
    expect(buildEdges(links, new Map([["other", rack]]))).toEqual(usual);
    const together = new Map([["nas", rack], ["sw", rack]]);
    expect(buildEdges(links, together)).toEqual(usual);
    expect(zoneEdges(usual, together, names)).toHaveLength(0);
  });

  it("preserves each cable's ports, health and identity when one or both zones collapse", () => {
    const hidden = new Map([["nas", rack]]);
    const edges = buildEdges(links, hidden);
    expect(new Set(edges.map((e) => e.id)).size).toBe(2);
    const shown = zoneEdges(edges, hidden, names);
    expect(shown[0]).toMatchObject({ source: rack, target: "sw", data: {
      zoneEnds: ["Storage", "Switch"], aLabel: "eth1", bLabel: "Port 1", down: false, speedMbps: 1000, links: [{ id: "1" }],
    } });
    expect(shown[1]!.data).toMatchObject({ aLabel: "eth2", bLabel: "Port 2", down: true, speedMbps: 0, links: [{ id: "2" }] });
    hidden.set("sw", zoneNodeID("network"));
    expect(buildEdges(links, hidden)).toEqual(edges);
  });

  it.each([true, false])("gives opposite directions separate paths with square routing %s", (square) => {
    // Device IDs on either side of "sw" make buildEdges orient the cables both ways.
    const hidden = new Map([["nas", rack], ["vm", rack]]);
    const links = Array.from({ length: 6 }, (_, i) => member(i + 1, i % 2 ? "nas" : "vm"));
    const shown = zoneEdges(buildEdges(links, hidden), hidden, names, square);
    const cables = shown.map(({ id, source, target, data }) => ({
      id, source, target, offset: Number(data!.offset), aLabel: "", bLabel: "", midLabel: "", backbone: true,
    }));
    const boxes = new Map([["sw", { x: 0, y: 0, w: 230, h: 100 }], [rack, { x: 600, y: 0, w: 246, h: 98 }]]);
    const routes = [...routeCables(boxes, cables, square).values()];
    expect(routes).toHaveLength(links.length);
    expect(new Set(routes.map((r) => r.mid.y)).size).toBe(links.length);
    expect(routes.every((r) => !r.bundle)).toBe(true);
  });
});
