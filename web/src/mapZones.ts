// Zones describe a layout, never inventory. An edge always keeps its real
// links, even when either end is drawn at the nearest visible frame.
import type { MapZone, Point } from "./api";
import type { JoinEdge, LinkEdge, MapEdge } from "./edges";
import type { Box } from "./snap";

export const zoneNodeID = (id: string) => `zone:${id}`;
export const MIN_ZONE = { w: 200, h: 96 };
// Leave space for the port label just above a card, below the zone controls.
const PAD = 18, HEADER = 68;

export function ancestors(zones: MapZone[], id: string): MapZone[] {
  const by = new Map(zones.map((z) => [z.id, z]));
  const parents: MapZone[] = [];
  let at = by.get(id);
  while (at?.parent) {
    at = by.get(at.parent);
    if (!at || at.id === id || parents.includes(at)) break;
    parents.push(at);
  }
  return parents;
}

/** One direct owner per device. A nested zone carries all of its descendants. */
export function editZone(zones: MapZone[], next: MapZone): MapZone[] {
  const take = new Set(next.members);
  const updated = zones.map((z) => z.id === next.id ? next : { ...z, members: z.members.filter((id) => !take.has(id)) });
  return zones.some((z) => z.id === next.id) ? updated : [...updated, next];
}

/** Removing a frame promotes its contents one level. No card moves or disappears. */
export function removeZone(zones: MapZone[], gone: MapZone): MapZone[] {
  return zones.filter((z) => z.id !== gone.id).map((z) => {
    if (z.parent === gone.id) return { ...z, parent: gone.parent };
    if (z.id === gone.parent) return { ...z, members: [...z.members, ...gone.members] };
    return z;
  });
}

export function zoneTree(zones: MapZone[]) {
  const by = new Map(zones.map((z) => [z.id, z]));
  const owner = new Map<string, MapZone>();
  const children = new Map<string, MapZone[]>();
  for (const z of zones) {
    for (const id of z.members) owner.set(id, z);
    if (z.parent) children.set(z.parent, [...(children.get(z.parent) ?? []), z]);
  }
  const roots = zones.filter((z) => !z.parent);
  const contents = new Map<string, string[]>();
  const hidden = new Map<string, string>(); // device → outermost collapsed zone
  const visit = (z: MapZone, cover?: string): string[] => {
    const current = cover ?? (z.collapsed ? z.id : undefined);
    if (current) for (const id of z.members) hidden.set(id, zoneNodeID(current));
    const ids = [...z.members, ...(children.get(z.id) ?? []).flatMap((child) => visit(child, current))];
    contents.set(z.id, ids);
    return ids;
  };
  for (const z of roots) visit(z);
  // Only for the current inspection. Never write these expanded states to the layout.
  const reveal = (ids: string[]) => {
    const open = new Set<string>();
    for (const id of ids) {
      let at = owner.get(id);
      while (at) {
        if (at.collapsed) open.add(at.id);
        at = at.parent ? by.get(at.parent) : undefined;
      }
    }
    return open;
  };
  return { roots, owner, children, contents, hidden, reveal };
}

export type ZoneTree = ReturnType<typeof zoneTree>;

/** Leave space for the expanded layout even when tidying a collapsed map.
 * Only newly assigned automatic positions can shift. Keep their column order. */
export function avoidZones(positions: Map<string, Point>, zones: MapZone[] | undefined,
  at: Map<string, Point>, size: (id: string) => { w: number; h: number }) {
  if (!zones?.length || !positions.size) return;
  const tree = zoneTree(zones.map((z) => ({ ...z, collapsed: false })));
  const cards = new Map<string, Box>();
  for (const id of tree.owner.keys()) {
    const p = at.get(id) ?? positions.get(id);
    if (p) cards.set(id, { ...p, ...size(id) });
  }
  const frames = zoneFrames(tree, cards);
  const fixed = tree.roots.map((z) => frames.get(z.id)!);
  const shifted: Box[] = [];
  for (const [id, p] of [...positions].sort((a, b) => a[1].y - b[1].y)) {
    if (tree.owner.has(id)) continue;
    const b = { ...p, ...size(id) };
    const crosses = (o: Box) => b.x < o.x + o.w + 16 && o.x < b.x + b.w + 16;
    const hits = (o: Box) => crosses(o) && b.y < o.y + o.h + 16 && o.y < b.y + b.h + 16;
    if (!fixed.some(hits) && !shifted.some(hits)) continue;
    for (const o of [...fixed, ...shifted].filter(crosses).sort((a, b) => a.y - b.y)) {
      if (hits(o)) b.y = o.y + o.h + 24;
    }
    positions.set(id, { x: b.x, y: b.y });
    shifted.push(b);
  }
}

/** Fit around contents on creation. Later a hand-sized frame can grow to
 * accommodate new card sizes without overriding the saved dimensions. */
export function around(boxes: Box[], fallback: Box): Box {
  if (!boxes.length) return fallback;
  const x = Math.floor(Math.min(...boxes.map((b) => b.x)) - PAD);
  const y = Math.floor(Math.min(...boxes.map((b) => b.y)) - HEADER);
  const w = Math.ceil(Math.max(...boxes.map((b) => b.x + b.w)) + PAD - x);
  const h = Math.ceil(Math.max(...boxes.map((b) => b.y + b.h)) + PAD - y);
  return { x, y, w: Math.max(MIN_ZONE.w, w), h: Math.max(MIN_ZONE.h, h) };
}

export function zoneFrames(tree: ZoneTree, cards: Map<string, Box>) {
  const frames = new Map<string, Box>();
  function visit(z: MapZone): Box {
    let box: Box;
    if (z.collapsed) {
      box = { x: z.x, y: z.y, w: 246, h: 98 };
    } else {
      const area = around([
        ...z.members.flatMap((id) => cards.get(id) ?? []),
        ...(tree.children.get(z.id) ?? []).map(visit),
      ], z);
      const x = Math.min(z.x, area.x), y = Math.min(z.y, area.y);
      box = { x, y, w: Math.max(z.x + z.w, area.x + area.w) - x, h: Math.max(z.y + z.h, area.y + area.h) - y };
    }
    frames.set(z.id, box);
    return box;
  }
  tree.roots.forEach(visit);
  return frames;
}

export interface ZoneMotion {
  id: string;
  resize: boolean;
  start?: Box;
  dx: number;
  dy: number;
}

export function moveZone(zones: MapZone[], motion: ZoneMotion, positions: Map<string, Point>) {
  const { id, dx, dy, resize } = motion;
  const moved = new Map<string, Point>();
  const tree = zoneTree(zones);
  const moving = new Set<string>();
  const collect = (at: string) => {
    moving.add(at);
    for (const child of tree.children.get(at) ?? []) collect(child.id);
  };
  if (!zones.find((z) => z.id === id && !z.locked)) return { zones, moved };
  if (!resize) {
    collect(id);
    for (const key of tree.contents.get(id) ?? []) {
      const p = positions.get(key);
      if (p) moved.set(key, { x: p.x + dx, y: p.y + dy });
    }
  }
  const next = zones.map((z) => {
    if (resize && z.id === id) {
      // A child may have extended the frame past its saved rectangle.
      const { x, y, w, h } = motion.start ?? z;
      return { ...z, x, y, w: Math.max(MIN_ZONE.w, w + dx), h: Math.max(MIN_ZONE.h, h + dy) };
    }
    return moving.has(z.id) ? { ...z, x: z.x + dx, y: z.y + dy } : z;
  });
  return { zones: next, moved };
}

/** A bond is one selectable connection. Its physical members remain in the tooltip. */
export function zoneConnections(edges: MapEdge[]) {
  const counts = new Map<string, { links: number; cables: number }>();
  for (const e of edges) {
    if (e.type !== "link" || !e.data?.zoneEnds) continue;
    for (const id of [e.source, e.target]) {
      if (!id.startsWith("zone:")) continue;
      const count = counts.get(id) ?? { links: 0, cables: 0 };
      count.links++;
      count.cables += e.data.links.length;
      counts.set(id, count);
    }
  }
  return counts;
}

/** Project existing links onto visible endpoints. Keep bonds intact and
 * give independent connections distinct lanes even when their ends coincide. */
export function zoneEdges(edges: JoinEdge[], hidden: Map<string, string>, names: Map<string, string>, square = false) {
  if (!hidden.size) return edges;
  const lanes = new Map<string, LinkEdge[]>();
  const result: JoinEdge[] = [];
  for (const e of edges) {
    const source = hidden.get(e.source) ?? e.source;
    const target = hidden.get(e.target) ?? e.target;
    if (source === e.source && target === e.target) result.push(e);
    else if (source !== target) {
      if (e.type !== "link") {
        result.push({ ...e, source, target });
        continue;
      }
      const data = e.data!;
      const link = data.links[0]!;
      const ends: [string, string] = [names.get(link.a.device_id) ?? e.source, names.get(link.b.device_id) ?? e.target];
      const shown: LinkEdge = { ...e, source, target, data: { ...data, zoneEnds: ends } };
      result.push(shown);
      const key = JSON.stringify([source, target].sort());
      const group = lanes.get(key) ?? [];
      group.push(shown);
      lanes.set(key, group);
    }
  }
  for (const group of lanes.values()) {
    // Straight cables offset along their normal, square ones in map coordinates.
    // A square run beside a card aims 30px below its top, leaving 22px above.
    const span = Math.min(square ? 72 : 80, (group.length - 1) * 20);
    const gap = span / Math.max(1, group.length - 1);
    const first = square ? -Math.min(20, span / 2) : -span / 2;
    group.forEach((e, i) => {
      e.data!.offset = (square || e.source < e.target ? 1 : -1) * (first + i * gap);
    });
  }
  return result;
}
