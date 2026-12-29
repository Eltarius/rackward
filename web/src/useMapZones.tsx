import { useMemo, useState } from "react";
import { useReactFlow, type Viewport } from "@xyflow/react";
import type { MapZone, Point, Topology } from "./api";
import type { DeviceNode } from "./DeviceNodeView";
import type { MapEdge } from "./edges";
import { t } from "./i18n";
import { Icon } from "./Icons";
import { NODE_H, NODE_W } from "./layout";
import { around, editZone, moveZone, removeZone, zoneFrames, zoneNodeID, zoneTree, type ZoneMotion } from "./mapZones";
import { useCanEdit } from "./role";
import type { Box } from "./snap";
import { ZoneEditor } from "./ZoneEditor";
import type { ZoneActions, ZoneNode } from "./ZoneNodeView";

const EMPTY: MapZone[] = [];

interface Inspection {
  link: string;
  ends: string[];
  label: string;
  viewport: Viewport;
}

interface Options {
  topo: Topology | null;
  cards: DeviceNode[];
  problems: Set<string>;
  selected: string | null;
  problem?: string[];
  clearSelection: () => void;
  commit: (zones: MapZone[], moved: Map<string, Point>, label: string) => void;
}

/** All temporary changes (following a cable, looking around as a viewer,
 * previewing a drag) are projections. Only explicit edits reach the store. */
export function useMapZones({ topo, cards, problems, selected, problem, clearSelection, commit }: Options) {
  const flow = useReactFlow();
  const edits = useCanEdit();
  const zones = topo?.zones ?? EMPTY;
  const [draft, setDraft] = useState<MapZone | null>(null);
  const [motion, setMotion] = useState<ZoneMotion | null>(null);
  const [inspection, inspect] = useState<Inspection | null>(null);
  const [local, setLocal] = useState(new Map<string, boolean>());
  const base = useMemo(() => zoneTree(zones), [zones]);
  const positions = useMemo(() => new Map(cards.map((n) => [n.id, n.position])), [cards]);
  const preview = useMemo(() => motion && moveZone(zones, motion, positions), [motion, zones, positions]);
  const visible = useMemo(() => {
    const next = preview?.zones ?? zones;
    if (!next.length || (!selected && !problem && !inspection && !local.size)) return next;
    const folded = local.size ? next.map((z) => ({ ...z, collapsed: local.get(z.id) ?? z.collapsed })) : next;
    const reveal = (local.size ? zoneTree(folded) : base).reveal([...(inspection?.ends ?? []), ...(problem ?? []), ...(selected ? [selected] : [])]);
    return reveal.size ? folded.map((z) => reveal.has(z.id) ? { ...z, collapsed: false } : z) : folded;
  }, [zones, base, preview, selected, problem, inspection, local]);
  const tree = useMemo(() => visible === zones ? base : zoneTree(visible), [base, zones, visible]);
  const shown = useMemo(() => {
    if (!zones.length) return cards;
    return cards.map((n) => {
      const hidden = tree.hidden.has(n.id) || (!!n.hidden && !inspection?.ends.includes(n.id));
      const position = preview?.moved.get(n.id) ?? n.position;
      const draggable = tree.owner.get(n.id)?.locked ? false : n.draggable;
      return hidden === !!n.hidden && draggable === n.draggable && position === n.position ? n : { ...n, hidden, position, draggable };
    });
  }, [cards, zones, preview, tree, inspection]);
  const boxes = useMemo(() => {
    const out = new Map<string, Box>();
    if (zones.length || draft) for (const n of shown) {
      out.set(n.id, {
        x: n.position.x + (n.data.frontX ?? 0), y: n.position.y,
        w: n.data.front?.w ?? n.measured?.width ?? NODE_W, h: n.measured?.height ?? NODE_H,
      });
    }
    return out;
  }, [shown, zones, draft]);
  const frames = useMemo(() => zoneFrames(tree, boxes), [tree, boxes]);

  const save = (next: MapZone[], label: string, moved = new Map<string, Point>()) => {
    setDraft(null);
    inspect(null);
    clearSelection();
    if (edits) commit(next, moved, label);
  };
  const create = (ids: string[]) => {
    const map = document.querySelector(".map .react-flow")?.getBoundingClientRect();
    if (!map) return;
    const p = flow.screenToFlowPosition({ x: map.x + map.width / 2, y: map.y + map.height / 2 });
    const members = ids.filter((id) => !base.owner.get(id)?.locked && topo?.nodes.some((n) => n.id === id && !n.wifi_only));
    // getRandomValues is available even on a LAN without HTTPS.
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, "0")).join("");
    setDraft({ id, name: "", members, color: "blue", x: Math.round(p.x - 180), y: Math.round(p.y - 100),
      w: 360, h: 200, locked: false, collapsed: false });
  };
  const apply = (z: MapZone) => {
    const old = zones.find((p) => p.id === z.id);
    // Initial placement encloses the assigned cards wherever they already are.
    if (!old || !old.members.length) z = { ...z, ...around(z.members.flatMap((id) => boxes.get(id) ?? []), z) };
    save(editZone(zones, z), old ? t("Edited {name}", { name: z.name }) : t("Created {name}", { name: z.name }));
  };
  const actions: ZoneActions = {
    edit: (zone) => setDraft(zones.find((z) => z.id === zone.id) ?? null),
    toggle: (zone, what) => {
      if (!edits) {
        if (what === "collapsed") {
          setLocal(new Map(local).set(zone.id, !zone.collapsed));
          inspect(null);
          clearSelection();
        }
        return;
      }
      save(zones.map((z) => z.id === zone.id ? { ...z, [what]: !zone[what] } : z), t("Changed {name}", { name: zone.name }));
    },
    move: (m, done) => {
      setMotion(done ? null : m);
      if (!done || !m || (!m.dx && !m.dy)) return;
      const next = moveZone(zones, m, positions);
      save(next.zones, m.resize ? t("Resized zone") : t("Moved zone"), next.moved);
    },
  };
  const render = (edges: MapEdge[]): ZoneNode[] => {
    if (!zones.length) return [];
    const counts = new Map<string, number>();
    for (const e of edges) if (e.type === "link" && e.data?.zoneEnds) {
      for (const id of [e.source, e.target]) counts.set(id, (counts.get(id) ?? 0) + e.data.links.length);
    }
    return visible.flatMap((zone): ZoneNode[] => {
      const rect = frames.get(zone.id);
      if (!rect) return [];
      const id = zoneNodeID(zone.id);
      const members = tree.contents.get(zone.id)!;
      return [{
        type: "zone", id, position: { x: rect.x, y: rect.y }, width: rect.w, height: rect.h,
        // Keep React Flow's measured cable handles across ordinary rerenders.
        measured: { width: rect.w, height: rect.h },
        selectable: false, draggable: false, focusable: false,
        data: { zone, frame: rect, actions, count: members.length, issues: members.filter((id) => problems.has(id)).length, links: counts.get(id) ?? 0 },
      }];
    });
  };
  const follow = (e: MapEdge) => {
    if (e.type !== "link" || !e.data?.zoneEnds) return false;
    const { zoneEnds: names, links, aLabel, bLabel } = e.data;
    const ends = [links[0]!.a.device_id, links[0]!.b.device_id];
    const label = names.map((name, i) => {
      const port = i === 0 ? aLabel : bLabel;
      return port ? `${name} (${port})` : name;
    }).join(" ↔ ");
    clearSelection();
    inspect({ link: links[0]!.id, ends, label, viewport: inspection?.viewport ?? flow.getViewport() });
    return true;
  };
  const restore = () => {
    if (inspection) void flow.setViewport(inspection.viewport, { duration: 250 });
    inspect(null);
  };
  return {
    create, tree, shown, frames, render, follow, inspection, restore,
    editor: edits && draft && <ZoneEditor draft={draft} zones={zones} devices={topo?.nodes.filter((n) => !n.wifi_only) ?? []}
      onSave={apply} onClose={() => setDraft(null)} onRemove={() => save(removeZone(zones, draft), t("Removed {name}", { name: draft.name }))} />,
    banner: inspection && (
      <div className="zone-trace floating" role="status">
        <Icon name="cable" size={16} /><span>{inspection.label}</span>
        <button className="ghost" onClick={restore}><Icon name="undo" size={14} />{t("Previous view")}</button>
      </div>
    ),
  };
}
