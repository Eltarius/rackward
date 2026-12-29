import { useRef, type PointerEvent } from "react";
import { Handle, Position, useReactFlow, type Node, type NodeProps } from "@xyflow/react";
import type { MapZone } from "./api";
import type { ZoneMotion } from "./mapZones";
import type { Box } from "./snap";
import { Icon } from "./Icons";
import { t, tn } from "./i18n";
import { useCanEdit } from "./role";
import "./mapZones.css";

export interface ZoneActions {
  edit: (zone: MapZone) => void;
  toggle: (zone: MapZone, what: "locked" | "collapsed") => void;
  move: (motion: ZoneMotion | null, done: boolean) => void;
}

export type ZoneNode = Node<{
  zone: MapZone;
  frame: Box;
  actions: ZoneActions;
  count: number;
  issues: number;
  links: number;
  cables: number;
}, "zone"> & { type: "zone" };

/** A frame is a React Flow node so Fit, the minimap and collapsed cable
 * endpoints use the same bounds. Only its controls catch pointer events. */
export function ZoneNodeView({ data }: NodeProps<ZoneNode>) {
  const { zone: z, count, issues, links, cables, actions } = data;
  const edits = useCanEdit();
  const flow = useReactFlow();
  const drag = useRef<{ x: number; y: number; zoom: number; resize: boolean; frame: Box } | null>(null);
  const start = (e: PointerEvent, resize: boolean) => {
    if (e.button !== 0 || !edits || z.locked) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, zoom: flow.getZoom(), resize, frame: data.frame };
  };
  const change = (e: PointerEvent, done: boolean) => {
    const d = drag.current;
    if (!d) return;
    const dx = Math.round((e.clientX - d.x) / d.zoom);
    const dy = Math.round((e.clientY - d.y) / d.zoom);
    if (done) drag.current = null;
    actions.move({ id: z.id, resize: d.resize, start: d.frame, dx, dy }, done);
  };
  const grip = (resize: boolean) => {
    const label = resize ? t("Resize {name}", { name: z.name }) : t("Move {name}", { name: z.name });
    return (
      <button className={resize ? "zone-size" : "zone-grip"} aria-label={label} title={label}
        onPointerDown={(e) => start(e, resize)} onPointerMove={(e) => change(e, false)}
        onPointerUp={(e) => change(e, true)} onPointerCancel={() => { drag.current = null; actions.move(null, true); }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 40 : 10;
          const dx = e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0;
          const dy = e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0;
          if (!dx && !dy) return;
          e.preventDefault();
          e.stopPropagation();
          actions.move({ id: z.id, resize, start: data.frame, dx, dy }, true);
        }}>
        {!resize && <Icon name="grip" size={16} />}
      </button>
    );
  };
  const fold = z.collapsed ? t("Expand {name}", { name: z.name }) : t("Collapse {name}", { name: z.name });
  const lock = z.locked ? t("Unlock {name}", { name: z.name }) : t("Lock {name}", { name: z.name });
  const edit = t("Edit {name}", { name: z.name });
  return (
    <div className={`zone-frame nopan nodrag${z.collapsed ? " closed" : ""}`} style={{ ["--zc" as string]: `var(--zone-${z.color})` }}
      onClick={(e) => e.stopPropagation()}>
      <Handle type="target" position={Position.Top} className="hidden-handle" isConnectable={false} />
      <Handle type="source" position={Position.Bottom} className="hidden-handle" isConnectable={false} />
      <div className="zone-head">
        {edits && !z.locked && grip(false)}
        <button className="zone-name" aria-expanded={!z.collapsed} aria-label={fold} title={fold} onClick={() => actions.toggle(z, "collapsed")}>
          <Icon name={z.collapsed ? "chevronRight" : "chevronDown"} size={16} />
          <span>{z.name}</span>
        </button>
        {!z.collapsed && <span className={issues ? "zone-count stat-warn" : "zone-count"}>{count}</span>}
        {edits && <>
          <button aria-pressed={z.locked} aria-label={lock} title={lock} onClick={() => actions.toggle(z, "locked")}><Icon name="lock" size={14} /></button>
          {!z.locked && <button aria-label={edit} title={edit} onClick={() => actions.edit(z)}><Icon name="edit" size={14} /></button>}
        </>}
      </div>
      {z.collapsed && (
        <div className="zone-summary">
          <div><strong>{tn(count, "{n} device", "{n} devices")}</strong>
            {count > 0 && <span className={issues ? "stat-warn" : ""}>
              <Icon name={issues ? "alerts" : "check"} size={13} />
              {issues ? tn(issues, "{n} to check", "{n} to check") : t("No issues")}
            </span>}
          </div>
          <div>
            <Icon name="cable" size={14} />{tn(links, "{n} external link", "{n} external links")}
            {cables > links && <span>{tn(cables, "{n} cable", "{n} cables")}</span>}
          </div>
        </div>
      )}
      {!z.collapsed && edits && !z.locked && grip(true)}
    </div>
  );
}
