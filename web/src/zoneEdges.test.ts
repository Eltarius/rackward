import { describe, expect, it } from "vitest";

import type { TopoLink } from "./api";
import { routeCables } from "./cableRoutes";
import { buildEdges, midText } from "./edges";
import { zoneEdges, zoneNodeID } from "./mapZones";

const cable = (port: number, peer = "nas", bond?: string): TopoLink => ({
  id: String(port), source: bond ? "lacp" : "lldp", status: "up", speed_mbps: 1000, confidence: 1, first_seen: "", last_seen: "",
  a: { device_id: "sw", interface: `p${port}`, label: `Port ${port}`, bond },
  b: { device_id: peer, interface: `eth${port}`, label: "" },
});
const rack = zoneNodeID("rack");
const network = zoneNodeID("network");
const names = new Map([["sw", "Switch"], ["nas", "Storage"]]);

describe("cables at a zone boundary", () => {
  it.each(["up", "down"] as const)("keeps a bond together through collapse and expansion with its second member %s", (status) => {
    const edges = buildEdges([cable(1, "nas", "lag1"), { ...cable(2, "nas", "lag1"), status }]);
    const partial = status === "down";
    const states = [
      new Map<string, string>(),
      new Map([["nas", rack]]),
      new Map([["nas", rack], ["sw", network]]),
      new Map([["sw", network]]),
      new Map<string, string>(),
    ];
    for (const hidden of states) {
      const shown = zoneEdges(edges, hidden, names);
      expect(shown).toHaveLength(1);
      const edge = shown[0]!;
      expect(edge).toMatchObject({
        type: "link", id: edges[0]!.id, source: hidden.get("nas") ?? "nas", target: hidden.get("sw") ?? "sw",
        data: {
          aLabel: "2 ports", bLabel: "lag1 (2×)", down: false, partial, downs: partial ? 1 : 0, speedMbps: partial ? 1000 : 2000,
          links: [
            { id: "1", status: "up", a: { device_id: "nas", interface: "eth1" }, b: { device_id: "sw", interface: "p1", label: "Port 1" } },
            { id: "2", status, a: { device_id: "nas", interface: "eth2" }, b: { device_id: "sw", interface: "p2", label: "Port 2" } },
          ],
        },
      });
      expect(edge.data!.zoneEnds).toEqual(hidden.size ? ["Storage", "Switch"] : undefined);
      if (edge.type === "link") expect(midText(edge.data!, true)).toBe(partial ? "1 of 2 down" : "×2 · 2G");
    }
    expect(zoneEdges(edges, new Map([["nas", rack], ["sw", rack]]), names)).toHaveLength(0);
  });

  it("keeps ordinary parallel cables separate alongside a bond between the same devices", () => {
    const edges = buildEdges([cable(1, "nas", "lag1"), cable(2, "nas", "lag1"), cable(3), cable(4)]);
    const shown = zoneEdges(edges, new Map([["nas", rack], ["sw", network]]), names);
    expect(shown).toMatchObject([
      { data: { links: [{ id: "1" }, { id: "2" }] } },
      { data: { links: [{ id: "3" }], bLabel: "Port 3" } },
      { data: { links: [{ id: "4" }], bLabel: "Port 4" } },
    ]);
    expect(new Set(shown.map((e) => e.data!.offset)).size).toBe(3);
  });

  it.each([true, false])("gives opposite directions separate paths with square routing %s", (square) => {
    // Device IDs on either side of "sw" make buildEdges orient the cables both ways.
    const hidden = new Map([["nas", rack], ["vm", rack]]);
    const links = Array.from({ length: 6 }, (_, i) => cable(i + 1, i % 2 ? "nas" : "vm"));
    const shown = zoneEdges(buildEdges(links), hidden, names, square);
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
