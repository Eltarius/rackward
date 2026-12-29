import { describe, expect, it } from "vitest";

import type { MapZone, TopoLink } from "./api";
import { buildEdges, wifiEdges } from "./edges";
import { back, undoStep, type Snapshot } from "./mapUndo";
import { ancestors, around, avoidZones, editZone, MIN_ZONE, moveZone, removeZone, zoneConnections, zoneEdges, zoneFrames, zoneNodeID, zoneTree } from "./mapZones";

const zone = (id: string, patch: Partial<MapZone> = {}): MapZone => ({
  id, name: id, color: "blue", x: 0, y: 0, w: 400, h: 300, locked: false, collapsed: false, members: [], ...patch,
});
const cable = (a: string, b: string, port: string): TopoLink => ({
  id: [a, b, port].join("-"), a: { device_id: a, interface: port, label: port }, b: { device_id: b, interface: "eth0", label: "LAN 1" },
  source: "lldp", confidence: 1, status: "up", first_seen: "", last_seen: "",
});

describe("nested zones", () => {
  const room = zone("room", { collapsed: true, members: ["sw"] });
  const rack = zone("rack", { parent: room.id, collapsed: true, members: ["nas"] });
  const other = zone("other", { parent: room.id, collapsed: true, members: ["backup"] });
  const zones = [rack, other, room]; // children can arrive before parents

  it("draws the outermost collapsed frame and reveals only the traced path without changing the saved layout", () => {
    const tree = zoneTree(zones);
    expect(tree.contents.get("room")).toEqual(["sw", "nas", "backup"]);
    expect(tree.hidden.get("nas")).toBe(zoneNodeID("room"));
    expect([...zoneFrames(tree, new Map()).keys()]).toEqual(["room"]);
    const open = tree.reveal(["router", "nas"]);
    expect(open).toEqual(new Set(["rack", "room"]));
    const traced = zoneTree(zones.map((z) => open.has(z.id) ? { ...z, collapsed: false } : z));
    expect(traced.hidden).toEqual(new Map([["backup", zoneNodeID("other")]]));
    expect(zones.every((z) => z.collapsed)).toBe(true);
    expect(tree.reveal(["nas", "backup"])).toEqual(new Set(["room", "rack", "other"]));
  });

  it("transfers direct membership on create and edit without duplicating a device", () => {
    const added = editZone(zones, zone("new", { parent: rack.id, members: ["nas"] }));
    expect(ancestors(added, "new")).toEqual([expect.objectContaining({ id: "rack", members: [] }), room]);
    expect(zoneTree(added).contents.get("rack")).toEqual(["nas"]);
    const next = editZone(added, { ...other, name: "Storage", members: ["backup", "nas"] });
    expect(next).toHaveLength(4);
    expect(next.filter((z) => z.members.includes("nas")).map((z) => z.name)).toEqual(["Storage"]);
    expect(rack.members).toEqual(["nas"]);
  });

  it("promotes a removed zone's children and members, and releases direct members of a removed root", () => {
    const cabinet = zone("cabinet", { parent: rack.id, members: ["host"] });
    const next = removeZone([...zones, cabinet], rack);
    expect(zoneTree(next).owner.get("nas")?.id).toBe("room");
    expect(ancestors(next, "cabinet").map((z) => z.id)).toEqual(["room"]);
    const ungrouped = zoneTree(removeZone(next, next.find((z) => z.id === "room")!));
    expect(ungrouped.owner.has("nas")).toBe(false);
    expect(ungrouped.roots.map((z) => z.id)).toEqual(["other", "cabinet"]);
    expect(ungrouped.owner.get("host")?.id).toBe("cabinet");
  });
});

describe("cables at a collapsed boundary", () => {
  const hidden = zoneTree([zone("rack", { collapsed: true, members: ["a", "z"] })]).hidden;
  const names = new Map([["a", "Server"], ["sw", "Switch"], ["z", "NAS"]]);

  it("hides internal cables and keeps opposite directions in distinct lanes with both original endpoints", () => {
    const edges = buildEdges([cable("a", "sw", "eno1"), cable("sw", "z", "Port 7"), cable("a", "z", "eno2"), cable("router", "sw", "Port 1")]);
    expect(zoneEdges(edges, new Map(), names)).toBe(edges);
    const shown = zoneEdges(edges, hidden, names);
    expect(shown.map((e) => [e.source, e.target])).toEqual([[zoneNodeID("rack"), "sw"], ["sw", zoneNodeID("rack")], ["router", "sw"]]);
    expect(shown[2]).toBe(edges[3]);
    expect(shown[0]!.data).toMatchObject({ zoneEnds: ["Server", "Switch"], links: edges[0]!.data!.links });
    expect(shown[1]!.data).toMatchObject({ zoneEnds: ["Switch", "NAS"], links: edges[1]!.data!.links });
    // The normal to the second cable points the other way.
    const lanes = shown.slice(0, 2).map((e) => (e.source === "sw" ? 1 : -1) * Number(e.data!.offset));
    expect(lanes[0]).not.toBe(lanes[1]);
    expect(edges[0]!.data!.offset).toBe(0);
    expect(edges[0]!.source).toBe("a");
  });

  it("follows a new port after discovery while keeping the same device in its rack", () => {
    for (const port of ["Port 7", "Port 8"]) {
      const [edge] = zoneEdges(buildEdges([cable("sw", "z", port)]), hidden, names);
      expect(edge).toMatchObject({ source: "sw", target: zoneNodeID("rack"), data: { aLabel: port, bLabel: "LAN 1", zoneEnds: ["Switch", "NAS"] } });
    }
  });

  it("keeps all members of a bond between two collapsed zones and routes Wi-Fi independently", () => {
    const both = new Map(hidden).set("sw", zoneNodeID("room"));
    const links = ["Port 2", "Port 3"].map((port) => {
      const link = cable("sw", "z", port);
      return { ...link, a: { ...link.a, bond: "bond0" } };
    });
    const wireless = wifiEdges([{ ap_id: "sw", ap_name: "Switch", device_id: "a", device_name: "Server", source: "manual", read_at: "" }], new Set());
    const shown = zoneEdges([...buildEdges(links), ...wireless], both, names);
    expect(shown.map((e) => e.type)).toEqual(["link", "wifi"]);
    for (const edge of shown) expect([edge.source, edge.target]).toEqual([zoneNodeID("room"), zoneNodeID("rack")]);
    expect(shown[0]!.data!.links).toEqual(links);
    expect(shown[1]!.data).toEqual(wireless[0]!.data);
    const counts = zoneConnections(shown);
    expect(counts.get(zoneNodeID("room"))).toEqual({ links: 1, cables: 2 });
    expect(counts.get(zoneNodeID("rack"))).toEqual({ links: 1, cables: 2 });
  });

  it("counts two bonds and an independent connection as three links over five cables", () => {
    const links = ["a", "z"].flatMap((peer) => [1, 2].map((n) => {
      const link = cable("sw", peer, peer + n);
      return { ...link, a: { ...link.a, bond: "bond-" + peer } };
    }));
    const edges = buildEdges([...links, cable("sw", "ws", "Port 5")]);
    const closed = new Map(hidden).set("ws", zoneNodeID("rack"));
    const shown = zoneEdges(edges, closed, names);
    expect(shown.map((e) => e.id)).toEqual(edges.map((e) => e.id));
    expect(zoneConnections(shown)).toEqual(new Map([[zoneNodeID("rack"), { links: 3, cables: 5 }]]));
    expect(zoneConnections(edges).size).toBe(0);
  });
});

describe("zone layout", () => {
  const room = zone("room");
  const rack = zone("rack", { parent: room.id, x: 30, y: 60, w: 240, h: 180, locked: true, members: ["nas", "missing"] });
  const zones = [room, rack, zone("other")];
  const positions = new Map([["nas", { x: 50, y: 120 }], ["outside", { x: 800, y: 100 }]]);

  it("keeps new cards and Tidy up clear of the expanded room and its locked rack", () => {
    const next = new Map([...positions, ["a", { x: 10, y: 120 }] as const, ["b", { x: 10, y: 330 }] as const]);
    avoidZones(next, [{ ...room, collapsed: true }, rack], next, () => ({ w: 200, h: 100 }));
    expect(next.get("nas")).toEqual(positions.get("nas"));
    expect(next.get("outside")).toEqual(positions.get("outside"));
    expect(next.get("a")!.y).toBeGreaterThan(room.y + room.h);
    expect(next.get("b")!.y).toBeGreaterThan(next.get("a")!.y + 100);
  });

  it("fits hand-sized frames around larger cards and nested frames without overwriting their saved sizes", () => {
    const card = { x: 50, y: 120, w: 450, h: 220 };
    const frames = zoneFrames(zoneTree(zones), new Map([["nas", card]]));
    const inner = frames.get("rack")!, outer = frames.get("room")!;
    expect(inner.x + inner.w).toBeGreaterThan(card.x + card.w);
    expect(outer.y + outer.h).toBeGreaterThan(inner.y + inner.h);
    expect(rack.w).toBe(240);
    expect(zoneFrames(zoneTree(zones), new Map()).get("rack")).toMatchObject({ w: 240, h: 180 });
    expect(around([], room)).toEqual(room);
  });

  it("locks a frame relative to its parent, moving the entire subtree only with the parent", () => {
    const drag = { id: "rack", resize: false, dx: -25, dy: 80 };
    for (const resize of [true, false]) {
      expect(moveZone(zones, { ...drag, resize }, positions)).toEqual({ zones, moved: new Map() });
    }
    const next = moveZone(zones, { ...drag, id: "room" }, positions);
    expect(next.zones.map((z) => [z.x, z.y])).toEqual([[-25, 80], [5, 140], [0, 0]]);
    expect(next.moved).toEqual(new Map([["nas", { x: 25, y: 200 }]]));
    expect(positions.get("nas")).toEqual({ x: 50, y: 120 });
  });

  it("clamps resizing to the minimum frame without moving any cards or children", () => {
    const next = moveZone(zones, { id: "room", resize: true, dx: -500, dy: -500 }, positions);
    expect(next.zones).toEqual([{ ...room, ...MIN_ZONE }, rack, zones[2]]);
    expect(next.moved.size).toBe(0);
  });

  it("resizes from the visible corner after a nested frame grew to fit its cards", () => {
    const start = { x: -40, y: -50, w: 940, h: 850 };
    const next = moveZone(zones, { id: "room", resize: true, start, dx: 25, dy: 35 }, positions);
    expect(next.zones[0]).toMatchObject({ x: -40, y: -50, w: 965, h: 885 });
    expect(next.moved.size).toBe(0);
  });

  it("leaves other zone edits and unrelated positions alone on undo", () => {
    const before: Snapshot = { at: positions, groups: [], zones };
    const after = moveZone(zones, { id: "room", resize: false, dx: 20, dy: 50 }, positions);
    const now = { ...before, zones: after.zones, at: new Map([...after.moved, ["outside", { x: 900, y: 120 }] as const]) };
    const step = { before, label: "Move", zoneEdit: { after: after.zones, moved: ["nas"] } };
    expect(undoStep(step, now)?.save).toEqual(new Map([["nas", positions.get("nas")]]));
    expect(undoStep(step, { ...now, zones: [...now.zones, zone("new")] })).toBeNull();
    expect(undoStep({ before, label: "Line up" }, now)?.zones).toBeUndefined();
  });

  it("undoes frame and device motion together, sending an empty layout only when needed", () => {
    const before: Snapshot = { at: positions, groups: [], zones };
    const next = moveZone(zones, { id: "room", resize: false, dx: 12, dy: 13 }, positions);
    const changes = back(before, { ...before, zones: next.zones, at: new Map([...positions, ...next.moved]) });
    expect(changes.zones).toEqual(zones);
    expect([...changes.save]).toEqual([["nas", { x: 50, y: 120 }]]);
    expect(back({ ...before, zones: undefined }, before).zones).toEqual([]);
    expect(back(before, { ...before, zones: zones.map((z) => ({ ...z })) }).zones).toBeUndefined();
    expect(back(before, { ...before, zones: zones.map((z) => ({ ...z, members: [...z.members].reverse() })) }).zones).toBeUndefined();
  });
});
