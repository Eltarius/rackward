import { useEffect, useMemo, useRef, useState } from "react";
import type { MapZone, TopoNode } from "./api";
import { t, tn } from "./i18n";
import { Icon } from "./Icons";
import { KindIcon } from "./KindIcon";
import { ancestors, zoneTree } from "./mapZones";
import "./zoneEditor.css";

const colors = {
  blue: t("Blue"), teal: t("Teal"), amber: t("Amber"),
  purple: t("Purple"), rose: t("Rose"), slate: t("Slate"),
};

interface Props {
  draft: MapZone;
  zones: MapZone[];
  devices: TopoNode[];
  onSave: (zone: MapZone) => void;
  onRemove: () => void;
  onClose: () => void;
}

/** Only direct members are edited here. Keep assignments that the current map filters hide. */
export function ZoneEditor({ draft, zones, devices, onSave, onRemove, onClose }: Props) {
  const [zone, setZone] = useState(draft);
  const [query, setQuery] = useState("");
  const [removing, setRemoving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  const original = zones.find((z) => z.id === draft.id);
  const title = removing ? t("Remove {zone}?", { zone: draft.name }) : original ? t("Edit zone") : t("Create zone");
  const parents = useMemo(() => zones.flatMap((z) => {
    const path = [z, ...ancestors(zones, z.id)];
    return path.some((p) => p.id === draft.id) ? [] : [{ ...z, path: path.reverse().map((p) => p.name).join(" › ") }];
  }), [zones, draft.id]);
  const owner = useMemo(() => zoneTree(zones).owner, [zones]);
  const selected = new Set(zone.members.filter((id) => !owner.get(id)?.locked));
  const rows = useMemo(() => {
    // Keep the list still while checking boxes, even under a search.
    const first = new Set(draft.members);
    return [...devices].sort((a, b) => Number(first.has(b.id)) - Number(first.has(a.id))
      || a.name.localeCompare(b.name, undefined, { numeric: true }));
  }, [devices, draft.members]);
  const q = query.trim().toLowerCase();
  const matches = q ? rows.filter((d) => [d.name, d.mgmt_ip, d.model, d.kind, owner.get(d.id)?.name].some((s) => s?.toLowerCase().includes(q))) : rows;
  const toggle = (id: string) => {
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    setZone({ ...zone, members: [...selected] });
  };

  return (
    <dialog className="card modal zone-editor" ref={dialog} aria-label={title} onCancel={onClose}
      onKeyDown={(e) => e.stopPropagation()} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <h3>{title}</h3>
        {removing ? (
          <>
            <p>{t("The devices, cables and nested zones will stay on the map.")}</p>
            <div className="form-actions">
              <button type="button" autoFocus onClick={() => setRemoving(false)}>{t("Cancel")}</button>
              <button type="button" className="danger" onClick={onRemove}>{t("Remove zone")}</button>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => {
            e.preventDefault();
            if (zone.name.trim() && !original?.locked) onSave({ ...zone, name: zone.name.trim(), members: [...selected] });
          }}>
            <div className="form-grid">
              <label className={parents.length ? "" : "wide"}>
                {t("Zone name")}
                <input autoFocus required maxLength={64} value={zone.name} placeholder={t("e.g. Rack 01")}
                  onChange={(e) => setZone({ ...zone, name: e.target.value })} />
              </label>
              {parents.length > 0 && (
                <label>
                  {t("Parent zone")}
                  <select value={zone.parent ?? ""} onChange={(e) => setZone({ ...zone, parent: e.target.value || undefined })}>
                    <option value="">{t("No parent")}</option>
                    {parents.map((p) => (
                      <option key={p.id} value={p.id} disabled={p.locked}>
                        {p.locked ? t("{name} (locked)", { name: p.path }) : p.path}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <fieldset className="zone-palette">
              <legend>{t("Color")}</legend>
              {Object.entries(colors).map(([color, label]) => (
                <label key={color} title={label}>
                  <input type="radio" name="color" aria-label={label} checked={zone.color === color}
                    onChange={() => setZone({ ...zone, color })} />
                  <span style={{ background: `var(--zone-${color})` }} />
                </label>
              ))}
            </fieldset>

            <div className="zone-search">
              <label htmlFor="zone-search">{t("Devices")}</label>
              <span className="small muted" aria-live="polite">{tn(selected.size, "{n} device selected", "{n} devices selected")}</span>
            </div>
            <input id="zone-search" type="search" value={query} placeholder={t("Search devices or zones")}
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} onChange={(e) => setQuery(e.target.value)} />
            <div className="zone-members">
              {matches.length === 0 && <p className="small muted">{q ? t("No matches.") : t("No devices on the map.")}</p>}
              {matches.map((d) => {
                const from = owner.get(d.id);
                const name = d.name || d.mgmt_ip || d.id;
                return (
                  <label key={d.id}>
                    <input type="checkbox" checked={selected.has(d.id)} disabled={from?.locked} onChange={() => toggle(d.id)} />
                    <KindIcon kind={d.kind} />
                    <span>{name}{d.mgmt_ip && d.mgmt_ip !== name && <small className="muted">{d.mgmt_ip}</small>}</span>
                    {from && from.id !== draft.id && (
                      <small className="muted">
                        {from.locked ? t("{name} (locked)", { name: from.name }) :
                          selected.has(d.id) ? t("Move from {name}", { name: from.name }) : from.name}
                      </small>
                    )}
                  </label>
                );
              })}
            </div>
            <div className="form-actions">
              {original && <button type="button" className="danger" disabled={original.locked} onClick={() => setRemoving(true)}>
                <Icon name="trash" size={15} />{t("Remove zone")}
              </button>}
              <span className="spacer" />
              <button type="button" onClick={onClose}>{t("Cancel")}</button>
              <button className="primary" type="submit" disabled={!zone.name.trim() || original?.locked}>
                {original ? t("Save changes") : t("Create zone")}
              </button>
            </div>
          </form>
        )}
        <button type="button" className="close" aria-label={t("Close")} onClick={onClose}><Icon name="close" size={18} /></button>
      </div>
    </dialog>
  );
}
