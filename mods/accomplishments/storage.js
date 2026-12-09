// Local markdown accomplishment storage under the Herdr app home.
// Format: one .md file per item with YAML-like frontmatter, body is markdown.

const FRONT_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

export function accomplishmentsDir(appHomePath) {
  return `${appHomePath.replace(/\/+$/, "")}/data/accomplishments`;
}

export function itemPath(appHomePath, id) {
  return `${accomplishmentsDir(appHomePath)}/${safeId(id)}.md`;
}

export function safeId(id) {
  return String(id || "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "win";
}

export function newId() {
  const t = Date.now().toString(36);
  const r = Math.random().toString(36).slice(2, 8);
  return `a_${t}_${r}`;
}

export function serializeItem(item) {
  const meta = {
    id: item.id,
    space_id: item.spaceId ?? "",
    space_name: item.spaceName ?? "",
    created_at: item.createdAt ?? new Date().toISOString(),
    updated_at: item.updatedAt ?? new Date().toISOString(),
    occurred_at: item.occurredAt ?? item.createdAt ?? new Date().toISOString(),
    source: item.source ?? "manual",
    agent_app: item.agentApp ?? "",
    hidden: Boolean(item.hidden),
  };
  const lines = Object.entries(meta).map(([k, v]) => `${k}: ${formatMeta(v)}`);
  const body = (item.body ?? "").replace(/^\uFEFF/, "");
  return `---\n${lines.join("\n")}\n---\n${body}${body.endsWith("\n") || body === "" ? "" : "\n"}`;
}

function formatMeta(v) {
  if (typeof v === "boolean") return v ? "true" : "false";
  const s = String(v ?? "");
  if (s === "" || /[:#\n\r]/.test(s) || s !== s.trim()) return JSON.stringify(s);
  return s;
}

export function parseItem(text, fallbackId = "") {
  const raw = String(text ?? "").replace(/^\uFEFF/, "");
  const m = FRONT_RE.exec(raw);
  if (!m) {
    return {
      id: fallbackId || newId(),
      spaceId: "",
      spaceName: "",
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
      occurredAt: new Date(0).toISOString(),
      source: "manual",
      agentApp: "",
      hidden: false,
      body: raw,
    };
  }
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i < 0) continue;
    const key = line.slice(0, i).trim();
    let val = line.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      try { val = JSON.parse(val.replace(/^'/, '"').replace(/'$/, '"')); } catch { val = val.slice(1, -1); }
    } else if (val === "true") val = true;
    else if (val === "false") val = false;
    meta[key] = val;
  }
  const created = String(meta.created_at ?? meta.createdAt ?? new Date(0).toISOString());
  return {
    id: String(meta.id || fallbackId || newId()),
    spaceId: String(meta.space_id ?? meta.spaceId ?? ""),
    spaceName: String(meta.space_name ?? meta.spaceName ?? ""),
    createdAt: created,
    updatedAt: String(meta.updated_at ?? meta.updatedAt ?? created),
    occurredAt: String(meta.occurred_at ?? meta.occurredAt ?? created),
    source: String(meta.source || "manual"),
    agentApp: String(meta.agent_app ?? meta.agentApp ?? ""),
    hidden: Boolean(meta.hidden),
    body: m[2] ?? "",
  };
}

/** Local calendar start of day / Monday week / month. */
export function periodStart(period, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === "day") return d;
  if (period === "week") {
    const day = d.getDay();
    const diff = day === 0 ? 6 : day - 1;
    d.setDate(d.getDate() - diff);
    return d;
  }
  if (period === "month") {
    d.setDate(1);
    return d;
  }
  return new Date(0);
}

export function periodLabel(period, now = new Date()) {
  const start = periodStart(period, now);
  if (period === "day") {
    return start.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
  }
  if (period === "week") {
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const a = start.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const b = end.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return `Week of ${a} – ${b}`;
  }
  if (period === "month") {
    return start.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }
  return "All time";
}

export function inPeriod(item, period, now = new Date()) {
  if (!period || period === "all") return true;
  const start = periodStart(period, now).getTime();
  const stamp = Date.parse(item.occurredAt || item.createdAt || 0);
  if (!Number.isFinite(stamp)) return true;
  return stamp >= start;
}

export function filterItems(items, {
  spaceId = null,
  showAll = true,
  period = "week",
  showHidden = false,
  now = new Date(),
} = {}) {
  return items
    .filter((n) => showHidden || !n.hidden)
    .filter((n) => showAll || !spaceId || n.spaceId === spaceId)
    .filter((n) => inPeriod(n, period, now))
    .sort((a, b) => Date.parse(b.occurredAt || b.updatedAt || b.createdAt)
      - Date.parse(a.occurredAt || a.updatedAt || a.createdAt));
}

export function groupBySpace(items, { activeSpaceId = null } = {}) {
  const map = new Map();
  for (const item of items) {
    const key = item.spaceId || "_none";
    if (!map.has(key)) {
      map.set(key, {
        spaceId: item.spaceId || "",
        spaceName: item.spaceName || item.spaceId || "space",
        items: [],
      });
    }
    map.get(key).items.push(item);
  }
  const groups = [...map.values()];
  groups.sort((a, b) => {
    if (activeSpaceId && a.spaceId === activeSpaceId) return -1;
    if (activeSpaceId && b.spaceId === activeSpaceId) return 1;
    const at = Date.parse(a.items[0]?.occurredAt || a.items[0]?.updatedAt || 0);
    const bt = Date.parse(b.items[0]?.occurredAt || b.items[0]?.updatedAt || 0);
    return bt - at;
  });
  return groups;
}

function firstLine(body) {
  const line = String(body || "").split(/\r?\n/).map((s) => s.trim()).find(Boolean) || "Untitled";
  return line.replace(/^#+\s*/, "").replace(/^[-*]\s+/, "");
}

export function exportMarkdown(items, { title = "Herdr accomplishments export" } = {}) {
  const parts = [`# ${title}`, "", `Exported: ${new Date().toISOString()}`, "", `Items: ${items.length}`, ""];
  for (const n of items) {
    parts.push("---", "");
    parts.push(`## ${n.spaceName || n.spaceId || "space"}`);
    parts.push("");
    parts.push(`- id: \`${n.id}\``);
    parts.push(`- space: ${n.spaceName || n.spaceId || "(unknown)"}`);
    parts.push(`- occurred: ${n.occurredAt || n.createdAt || ""}`);
    parts.push(`- source: ${n.source || "manual"}`);
    if (n.agentApp) parts.push(`- agent: ${n.agentApp}`);
    if (n.hidden) parts.push("- hidden: yes");
    parts.push("");
    parts.push((n.body || "").trimEnd());
    parts.push("");
  }
  return parts.join("\n");
}

export function reportMarkdown(items, { period = "week", now = new Date() } = {}) {
  const label = periodLabel(period, now);
  const groups = groupBySpace(items);
  const parts = [`# Accomplishments — ${label}`, "", `${items.length} item${items.length === 1 ? "" : "s"} across ${groups.length} space${groups.length === 1 ? "" : "s"}.`, ""];
  for (const g of groups) {
    parts.push(`## ${g.spaceName}`, "");
    for (const n of g.items) {
      parts.push(`- ${firstLine(n.body)}`);
      const rest = String(n.body || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(1);
      for (const line of rest) {
        const cleaned = line.replace(/^[-*]\s+/, "");
        if (cleaned && cleaned !== firstLine(n.body)) parts.push(`  - ${cleaned}`);
      }
    }
    parts.push("");
  }
  return parts.join("\n");
}

export function stripAnsi(text) {
  return String(text ?? "")
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "")
    .replace(/\u001b\][^\u0007]*\u0007/g, "")
    .replace(/\u001b[PX^_].*?\u001b\\/g, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
}

export function distillCapture(raw, { app = "", spaceName = "" } = {}) {
  const lines = stripAnsi(raw)
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+$/, ""))
    .filter((l) => l.trim() && !/^\s*[│╭╮╯╰─┌┐└┘]+$/.test(l));
  const tail = lines.slice(-48);
  const header = app
    ? `From ${app}${spaceName ? ` · ${spaceName}` : ""}`
    : (spaceName ? `From ${spaceName}` : "From agent");
  return `${header}\n\n${tail.join("\n")}${tail.length ? "\n" : ""}`;
}

export const ASK_AGENT_PROMPT = "Summarize what you accomplished in this session as a short markdown list of completed work. Only include things that are done. No plans or next steps.";

export function pastelBorder(hex, mix = 0.55) {
  const h = normalizeHex(hex);
  if (!h) return "#a8b4c4";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const blend = (c) => Math.round(c + (255 - c) * mix);
  return `#${[blend(r), blend(g), blend(b)].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

export function normalizeHex(color) {
  if (typeof color !== "string") return null;
  const s = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{8}$/.test(s)) return s.slice(0, 7).toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  }
  return null;
}

export const DEFAULT_SPACE_COLOR = "ansi6";
export const SPACE_PALETTE = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
