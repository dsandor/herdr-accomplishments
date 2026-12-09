import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea, TextView, Scrollbar } from "gpui-base";
import {
  theme, spaces, agents, focused, panes, run, props, shared, setShared,
  appHome, checking, notify, nextCommand, openOverlay, closeOverlay, layout,
  writeTextFile, readTextFile, pickFolder, exec, watchFolder, hc,
  window as herdrWindow,
} from "herdr";
import {
  accomplishmentsDir, itemPath, newId, serializeItem, parseItem, filterItems,
  groupBySpace, exportMarkdown, reportMarkdown, periodLabel, distillCapture,
  ASK_AGENT_PROMPT, pastelBorder, normalizeHex, DEFAULT_SPACE_COLOR,
} from "./storage.js";

const MOD = "accomplishments";
const SHOW_ALL_KEY = "accomplishments.showAll";
const PERIOD_KEY = "accomplishments.period";
const SHOW_HIDDEN_KEY = "accomplishments.showHidden";
const OPEN_KEY = "accomplishments.open";
const OVERLAY_KEY = "accomplishments.overlayId";
const SELECTED_KEY = "accomplishments.selected";
const PANEL_ID = "accomplishments-panel";

function findNode(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  for (const child of node.floating ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

function activeSpace() {
  return spaces().find((s) => s.active) ?? null;
}

function currentPeriod() {
  const p = shared(PERIOD_KEY);
  return p === "day" || p === "month" ? p : "week";
}

function showAllDefault() {
  const v = shared(SHOW_ALL_KEY);
  return v == null ? true : Boolean(v);
}

function spaceColorToken(spaceId) {
  const colors = shared("space.colors") ?? {};
  return colors[spaceId] || DEFAULT_SPACE_COLOR;
}

function spaceFill(t, spaceId) {
  const token = spaceColorToken(spaceId);
  if (typeof token === "string" && token.startsWith("#")) return token;
  return t[token] ?? t[DEFAULT_SPACE_COLOR] ?? t.accent ?? "#6b9bd1";
}

function mutedBorder(t, spaceId) {
  return pastelBorder(spaceFill(t, spaceId), 0.48);
}

function spacePillFill(t, spaceId) {
  return pastelBorder(spaceFill(t, spaceId), 0.28);
}

function contrastOn(hex) {
  const h = normalizeHex(hex);
  if (!h) return "#ffffff";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? "#1c1917" : "#ffffff";
}

function relativeAge(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const mins = Math.max(0, Math.floor((Date.now() - d.getTime()) / 60000));
  if (mins < 60) return `${Math.max(1, mins)}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function hasLayoutPanel() {
  return Boolean(findNode(layout(), PANEL_ID));
}

function isPanelOpen() {
  if (hasLayoutPanel()) {
    const node = findNode(layout(), PANEL_ID);
    return Boolean(node && !node.hidden);
  }
  return Boolean(shared(OPEN_KEY) || shared(OVERLAY_KEY) || props()?.overlay);
}

function setPanelOpen(open) {
  setShared(OPEN_KEY, open);
  if (hasLayoutPanel()) {
    run(open ? "layout.show" : "layout.hide", { id: PANEL_ID });
    return;
  }
  if (open) {
    if (shared(OVERLAY_KEY) || props()?.overlay) return;
    const id = openOverlay({
      mod: MOD,
      kind: "window",
      key: "herdr-accomplishments-panel",
      keep: true,
      width: 400,
      height: 0.92,
      frame: "none",
    });
    setShared(OVERLAY_KEY, id);
  } else {
    const id = shared(OVERLAY_KEY) || props()?.overlay;
    if (id) closeOverlay(id);
    setShared(OVERLAY_KEY, null);
  }
}

function togglePanel() {
  setPanelOpen(!isPanelOpen());
}

function selectedSet() {
  const v = shared(SELECTED_KEY);
  return new Set(Array.isArray(v) ? v.map(String) : []);
}

function setSelected(ids) {
  setShared(SELECTED_KEY, [...ids]);
}

function agentForSpace(spaceId) {
  const list = agents().filter((a) => a.space === spaceId);
  if (!list.length) return null;
  const focusedAgent = list.find((a) => a.focused);
  if (focusedAgent) return focusedAgent;
  const order = ["blocked", "working", "idle", "done"];
  list.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || b.seq - a.seq);
  return list[0];
}

function terminalForSpace(spaceId) {
  const agent = agentForSpace(spaceId);
  if (agent) return { terminal: agent.address, pane: agent.pane, kind: "agent", app: agent.app, program: agent.program?.name };
  const space = spaces().find((s) => s.id === spaceId);
  if (!space) return null;
  const f = focused();
  if (f?.terminal && f.space === spaceId) return { terminal: f.terminal, pane: f.pane, kind: "focused" };
  const tab = space.tabs?.find((t) => t.active) ?? space.tabs?.[0];
  if (!tab) return null;
  const pane = panes().find((p) => p.tab === tab.id && p.terminal);
  if (pane) return { terminal: pane.terminal, pane: pane.pane, kind: "pane", app: pane.app };
  return null;
}

async function listItemFiles(dir) {
  const win = herdrWindow()?.platform === "windows";
  if (win) {
    const r = await exec("powershell", [
      "-NoProfile", "-Command",
      `[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); if (Test-Path -LiteralPath '${dir.replace(/'/g, "''")}') { Get-ChildItem -LiteralPath '${dir.replace(/'/g, "''")}' -File -Filter *.md | ForEach-Object { $_.Name } }`,
    ]);
    if (r.code !== 0) return [];
    return (r.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  }
  const r = await exec("sh", ["-c", 'if [ -d "$1" ]; then for f in "$1"/*.md; do [ -f "$f" ] || continue; printf "%s\\n" "${f##*/}"; done; fi', "wins-ls", dir]);
  if (r.code !== 0) return [];
  return (r.stdout || "").split(/\n/).map((s) => s.trim()).filter(Boolean);
}

async function ensureDir(dir) {
  if (herdrWindow()?.platform === "windows") {
    await exec("powershell", ["-NoProfile", "-Command", `New-Item -ItemType Directory -Force -Path '${dir.replace(/'/g, "''")}' | Out-Null`]);
    return;
  }
  await exec("mkdir", ["-p", dir]);
}

async function loadAllItems() {
  const home = appHome();
  const dir = accomplishmentsDir(home);
  await ensureDir(dir);
  const names = await listItemFiles(dir);
  const items = [];
  for (const name of names) {
    const id = name.replace(/\.md$/i, "");
    const text = await readTextFile(`${dir}/${name}`);
    if (text == null) continue;
    items.push(parseItem(text, id));
  }
  return items;
}

async function saveItem(item) {
  const home = appHome();
  await ensureDir(accomplishmentsDir(home));
  await writeTextFile(itemPath(home, item.id), serializeItem(item), null);
}

async function deleteItemFile(id) {
  const path = itemPath(appHome(), id);
  if (herdrWindow()?.platform === "windows") {
    await exec("powershell", ["-NoProfile", "-Command", `Remove-Item -LiteralPath '${path.replace(/'/g, "''")}' -Force -ErrorAction SilentlyContinue`]);
    return;
  }
  await exec("rm", ["-f", path]);
}

function iconBtn(id, label, child, onClick, opts = {}) {
  const t = theme();
  const danger = Boolean(opts.danger);
  const active = Boolean(opts.active);
  const chip = Boolean(opts.chip);
  const color = opts.color ?? (danger ? (t.blocked ?? "#ef4444") : (active ? t.foreground : t.muted));
  const hoverColor = opts.color ?? (danger ? (t.blocked ?? "#ef4444") : t.foreground);
  return h_flex().id(id).h(opts.h ?? 28).px(opts.px ?? 8).gap(6).items_center().justify_center()
    .rounded(chip ? 8 : 7).flex_none().cursor_pointer()
    .text_size(11.5).text_color(color)
    .bg(active ? t.hover : (chip ? (t.raised ?? t.surface ?? "#00000000") : "#00000000"))
    .when(chip, (el) => el.border_1().border_color(t.border))
    .hover((s) => s.bg(t.hover).text_color(hoverColor))
    .tooltip(label)
    .accessibility_label(label)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => onClick(cx))
    .child(child);
}

function segment(id, label, active, onClick) {
  const t = theme();
  return h_flex().id(id).h(24).px(10).items_center().rounded(6).flex_none().cursor_pointer()
    .text_size(11.5).font_medium()
    .bg(active ? t.accent : "#00000000")
    .text_color(active ? (t.accent_foreground ?? t.solid_foreground ?? "#ffffff") : t.muted)
    .hover((s) => s.bg(active ? t.accent : t.hover).text_color(active ? (t.accent_foreground ?? "#ffffff") : t.foreground))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click(onClick)
    .child(label);
}

function pasteIntoAgent(text, spaceId, cx, toast) {
  if (!spaceId) {
    notify({ title: "Accomplishments", body: "Select a space first.", level: "warning" });
    return;
  }
  const target = terminalForSpace(spaceId);
  if (!target?.terminal && !target?.pane) {
    notify({ title: "Accomplishments", body: "No agent or terminal in this space.", level: "warning" });
    return;
  }
  const body = (text || "").trim();
  if (!body) return;
  if (target.pane) run("pane.focus", { pane: target.pane });
  else if (target.terminal) run("pane.focus", { terminal: target.terminal });
  cx.write_to_clipboard(body);
  cx.timer.after(40, () => {
    run("terminal.paste");
    notify({
      title: toast?.title ?? "Sent to prompt",
      body: toast?.body ?? "Pasted into the agent. Press Enter to submit.",
      level: "success",
      timeout: 2500,
    });
  });
}

export default class Accomplishments extends View {
  init(_props, cx) {
    this.items = [];
    this.loading = true;
    this.error = null;
    this.draftItem = null;
    this.selectMode = false;
    this.exportMode = "all";
    this.exportMenuOpen = false;
    this.editor = TextareaState.new({
      placeholder: "What shipped?",
      value: "",
      rows: 5,
    });
    this.editor.set_auto_grow(4, 18);
    this.editor.on("change", (_e, cx2) => cx2.notify());

    if (!checking()) {
      this.reload(cx);
      cx.spawn(async (cx2) => {
        for (;;) {
          const cmd = await nextCommand();
          if (cmd === "toggle" || cmd === "accomplishments.toggle") {
            togglePanel();
            cx2.notify();
          } else if (cmd === "refresh" || cmd === "accomplishments.refresh") {
            await this.reload(cx2);
          } else if (cmd === "capture" || cmd === "accomplishments.capture") {
            await this.captureFromAgent(cx2);
          } else if (cmd === "report" || cmd === "accomplishments.report") {
            this.sendReport(cx2);
          } else if (cmd === "ask" || cmd === "accomplishments.ask") {
            this.askAgent(cx2);
          }
        }
      });
      cx.spawn(async (cx2) => {
        const dir = accomplishmentsDir(appHome());
        await ensureDir(dir);
        for (;;) {
          try {
            await watchFolder(dir);
          } catch {
            await cx2.sleep(2000);
          }
          if (props()?.role === "toggle") continue;
          await this.reload(cx2);
        }
      });
    } else {
      this.loading = false;
      this.items = [];
    }
  }

  async reload(cx) {
    this.loading = true;
    this.error = null;
    cx?.notify?.();
    try {
      this.items = await loadAllItems();
    } catch (e) {
      this.error = String(e?.message || e);
      this.items = [];
    }
    this.loading = false;
    cx?.notify?.();
  }

  visibleItems() {
    const space = activeSpace();
    return filterItems(this.items, {
      spaceId: space?.id ?? null,
      showAll: showAllDefault(),
      period: currentPeriod(),
      showHidden: Boolean(shared(SHOW_HIDDEN_KEY)),
    });
  }

  grouped() {
    return groupBySpace(this.visibleItems(), { activeSpaceId: activeSpace()?.id ?? null });
  }

  startCompose(cx) {
    if (this.draftItem) {
      this.editor.focus();
      cx.notify();
      return;
    }
    const space = activeSpace();
    if (!space) {
      notify({ title: "Accomplishments", body: "Select a space first.", level: "warning" });
      return;
    }
    const now = new Date().toISOString();
    this.draftItem = {
      id: newId(),
      spaceId: space.id,
      spaceName: space.name,
      createdAt: now,
      updatedAt: now,
      occurredAt: now,
      source: "manual",
      agentApp: "",
      hidden: false,
      body: "",
    };
    this.editor.set_value("");
    cx.notify();
    cx.timer.after(30, () => this.editor.focus());
  }

  discardCompose(cx) {
    this.draftItem = null;
    this.editor.set_value("");
    cx.notify();
  }

  async saveCompose(cx) {
    if (!this.draftItem) return;
    const body = (this.editor.value() || "").trim();
    if (!body) {
      this.discardCompose(cx);
      return;
    }
    const item = {
      ...this.draftItem,
      body,
      updatedAt: new Date().toISOString(),
    };
    try {
      await saveItem(item);
      this.items = [item, ...this.items.filter((n) => n.id !== item.id)];
      this.draftItem = null;
      this.editor.set_value("");
      notify({ title: "Accomplishments", body: "Logged.", level: "success", timeout: 1800 });
    } catch (e) {
      notify({ title: "Accomplishments", body: String(e?.message || e), level: "error" });
    }
    cx.notify();
  }

  async toggleHidden(item, cx) {
    const next = {
      ...item,
      hidden: !item.hidden,
      updatedAt: new Date().toISOString(),
    };
    try {
      await saveItem(next);
      this.items = this.items.map((n) => (n.id === item.id ? next : n));
    } catch (e) {
      notify({ title: "Accomplishments", body: String(e?.message || e), level: "error" });
    }
    cx.notify();
  }

  async removeItem(item, cx) {
    try {
      await deleteItemFile(item.id);
      this.items = this.items.filter((n) => n.id !== item.id);
      const sel = selectedSet();
      if (sel.delete(item.id)) setSelected(sel);
      notify({ title: "Accomplishments", body: "Removed.", timeout: 1500 });
    } catch (e) {
      notify({ title: "Accomplishments", body: String(e?.message || e), level: "error" });
    }
    cx.notify();
  }

  sendToPrompt(item, cx) {
    const space = activeSpace();
    pasteIntoAgent(item.body, item.spaceId || space?.id, cx);
  }

  askAgent(cx) {
    const space = activeSpace();
    pasteIntoAgent(ASK_AGENT_PROMPT, space?.id, cx, {
      title: "Ask the agent",
      body: "Summary prompt pasted. Press Enter, then Capture the reply.",
    });
  }

  async captureFromAgent(cx) {
    const space = activeSpace();
    if (!space) {
      notify({ title: "Accomplishments", body: "Select a space first.", level: "warning" });
      return;
    }
    const target = terminalForSpace(space.id);
    if (!target?.terminal) {
      notify({ title: "Accomplishments", body: "No agent in this space to capture.", level: "warning" });
      return;
    }
    try {
      const r = await hc(["read", target.terminal, "--lines", "80"]);
      const raw = r.stdout || r.stderr || "";
      const app = target.app || target.program || "";
      const body = distillCapture(raw, { app, spaceName: space.name });
      const now = new Date().toISOString();
      this.draftItem = {
        id: newId(),
        spaceId: space.id,
        spaceName: space.name,
        createdAt: now,
        updatedAt: now,
        occurredAt: now,
        source: "agent",
        agentApp: app,
        hidden: false,
        body,
      };
      this.editor.set_value(body);
      setPanelOpen(true);
      notify({ title: "Captured", body: "Trim the draft, then Done.", timeout: 2200 });
      cx.notify();
      cx.timer.after(30, () => this.editor.focus());
    } catch (e) {
      notify({ title: "Capture failed", body: String(e?.message || e), level: "error" });
    }
  }

  sendReport(cx) {
    const list = this.visibleItems().filter((n) => !n.hidden);
    if (!list.length) {
      notify({ title: "Accomplishments", body: "Nothing in this period to report.", level: "warning" });
      return;
    }
    const md = reportMarkdown(list, { period: currentPeriod() });
    const space = activeSpace();
    pasteIntoAgent(md, space?.id, cx, {
      title: "Status report",
      body: "Period report pasted. Press Enter to send.",
    });
  }

  toggleSelect(id, cx) {
    const sel = selectedSet();
    if (sel.has(id)) sel.delete(id);
    else sel.add(id);
    setSelected(sel);
    cx.notify();
  }

  selectedVisibleCount(list = this.visibleItems()) {
    const sel = selectedSet();
    return list.filter((n) => sel.has(n.id)).length;
  }

  chooseExportMode(mode, cx) {
    this.exportMode = mode;
    this.exportMenuOpen = false;
    if (mode === "selection") {
      this.selectMode = true;
    } else {
      this.selectMode = false;
      setSelected(new Set());
    }
    cx.notify();
  }

  primaryExport(cx) {
    if (this.exportMode === "selection") {
      if (this.selectedVisibleCount() === 0) {
        notify({ title: "Accomplishments", body: "Select items to export.", level: "warning", timeout: 2200 });
        return;
      }
      this.exportItems("selected", cx);
      return;
    }
    if (this.exportMode === "report") {
      this.exportItems("report", cx);
      return;
    }
    this.exportItems("all", cx);
  }

  async exportItems(which, cx) {
    const space = activeSpace();
    let list;
    let text;
    if (which === "selected") {
      const sel = selectedSet();
      list = this.visibleItems().filter((n) => sel.has(n.id));
      text = exportMarkdown(list);
    } else if (which === "report") {
      list = this.visibleItems().filter((n) => !n.hidden);
      text = reportMarkdown(list, { period: currentPeriod() });
    } else {
      list = filterItems(this.items, { spaceId: space?.id ?? null, showAll: true, period: "all", showHidden: true });
      text = exportMarkdown(list);
    }
    if (!list.length) {
      notify({ title: "Accomplishments", body: "Nothing to export.", level: "warning" });
      return;
    }
    const dir = await pickFolder({ prompt: "Export accomplishments to folder" });
    if (!dir) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const prefix = which === "report" ? "herdr-status" : "herdr-accomplishments";
    const file = `${dir.replace(/[\\/]+$/, "")}/${prefix}-${stamp}.md`;
    try {
      await writeTextFile(file, text, null);
      notify({ title: "Exported", body: file, level: "success", timeout: 4000 });
    } catch (e) {
      notify({ title: "Export failed", body: String(e?.message || e), level: "error" });
    }
    cx.notify();
  }

  renderExportControl(list) {
    const t = theme();
    const selectedCount = this.selectedVisibleCount(list);
    const selectionMode = this.exportMode === "selection";
    const reportMode = this.exportMode === "report";
    const label = selectionMode
      ? (selectedCount > 0 ? `Export (${selectedCount})` : "Export selection")
      : (reportMode ? "Export report" : "Export all");
    const muted = selectionMode && selectedCount === 0;
    const fg = muted ? t.muted : t.foreground;

    return v_flex().id("wins-export-control").flex_none().gap(4)
      .child(
        h_flex().id("wins-export-split").h(30).items_center().rounded(8).flex_none()
          .bg(t.raised).border_1().border_color(this.exportMenuOpen ? t.accent : t.border)
          .text_color(fg)
          .child(
            h_flex().id("wins-export-primary").h(30).px(10).items_center().justify_center().flex_none().cursor_pointer()
              .text_size(12).font_medium()
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .tooltip(reportMode ? "Export this period as a status report" : (selectionMode ? "Export selected visible items" : "Export all items"))
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click((_e, cx) => this.primaryExport(cx))
              .child(label),
          )
          .child(div().h(18).w(1).bg(t.border).flex_none())
          .child(
            h_flex().id("wins-export-menu-toggle").h(30).w(30).items_center().justify_center().flex_none().cursor_pointer()
              .text_size(12).text_color(t.muted)
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .tooltip("Export options")
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click((_e, cx) => { this.exportMenuOpen = !this.exportMenuOpen; cx.notify(); })
              .child("▾"),
          ),
      )
      .when(this.exportMenuOpen, (el) => el.child(
        v_flex().id("wins-export-menu").w(176).p(4).gap(2).rounded(9).flex_none()
          .bg(t.surface ?? t.raised).border_1().border_color(t.border)
          .child(this.renderExportMenuItem("export-all-mode", "Export all", this.exportMode === "all", (cx) => this.chooseExportMode("all", cx)))
          .child(this.renderExportMenuItem("export-report-mode", "Export report", reportMode, (cx) => this.chooseExportMode("report", cx)))
          .child(this.renderExportMenuItem("export-selection-mode", "Export selection", selectionMode, (cx) => this.chooseExportMode("selection", cx))),
      ));
  }

  renderExportMenuItem(id, label, active, onClick) {
    const t = theme();
    return h_flex().id(id).h(28).px(8).gap(8).items_center().rounded(6).cursor_pointer()
      .bg(active ? t.hover : "#00000000")
      .text_color(active ? t.foreground : t.muted)
      .text_size(12)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => onClick(cx))
      .child(div().w(12).text_size(11).child(active ? "✓" : ""))
      .child(label);
  }

  renderToggle() {
    const t = theme();
    const open = isPanelOpen();
    return h_flex().id("wins-toggle").size_full().items_center().justify_end().pr(12).pl(8).bg("#00000000")
      .child(
        h_flex().id("wins-toggle-btn").h(30).px(11).gap(7).items_center().rounded(9)
          .border_1().border_color(open ? t.accent : t.border)
          .bg(open ? t.hover : t.raised)
          .text_color(open ? t.foreground : t.muted)
          .cursor_pointer()
          .tooltip(open ? "Hide accomplishments" : "Show accomplishments")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => togglePanel())
          .child(svg(`mods/${MOD}/trophy.svg`).size(14))
          .child(div().text_size(12).font_medium().child("Wins")),
      );
  }

  renderGroupHeader(group) {
    const t = theme();
    const fill = spaceFill(t, group.spaceId);
    const pastel = spacePillFill(t, group.spaceId);
    const fg = contrastOn(pastel);
    return h_flex().id(`group-${group.spaceId || "none"}`)
      .w_full().h(32).items_center().rounded(9).overflow_hidden().flex_none()
      .bg(pastel)
      .child(div().w(5).self_stretch().bg(fill).flex_none())
      .child(
        h_flex().flex_1().px(10).gap(8).items_center()
          .child(div().flex_1().text_size(12).font_semibold().text_color(fg).child(group.spaceName))
          .child(div().text_size(11).font_medium().text_color(fg).opacity(0.72).child(String(group.items.length))),
      );
  }

  renderCard(item) {
    const t = theme();
    const border = mutedBorder(t, item.spaceId);
    const sel = selectedSet();
    const selected = sel.has(item.id);
    const dim = item.hidden;
    const age = relativeAge(item.occurredAt || item.createdAt);
    const source = item.source === "agent"
      ? (item.agentApp || "agent")
      : "";

    return h_flex().id(`win-${item.id}`)
      .w_full().rounded(14).overflow_hidden().items_stretch()
      .bg(t.surface ?? t.raised)
      .border_1().border_color(selected ? t.accent : t.border)
      .when(dim, (el) => el.opacity(0.45))
      .child(div().w(4).self_stretch().rounded_l(14).bg(border).opacity(selected ? 1 : 0.7).flex_none())
      .child(
        v_flex().flex_1().min_w(0).gap(10).p(12)
          .child(
            h_flex().w_full().items_center().gap(8)
              .when(this.selectMode, (el) => el.child(
                h_flex().id(`sel-${item.id}`).size(18).rounded(5).border_1().border_color(selected ? t.accent : t.border)
                  .bg(selected ? t.accent : t.background).items_center().justify_center().flex_none().cursor_pointer()
                  .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                  .on_click((_e, cx) => this.toggleSelect(item.id, cx))
                  .child(selected ? div().text_size(11).text_color(t.accent_foreground ?? "#ffffff").child("✓") : div()),
              ))
              .when(Boolean(source), (el) => el.child(
                h_flex().h(20).px(7).items_center().rounded(6).flex_none()
                  .bg(t.raised).border_1().border_color(t.border)
                  .child(div().text_size(10.5).text_color(t.muted).child(source)),
              ))
              .when(Boolean(age), (el) => el.child(
                div().text_size(11).text_color(t.dim).flex_none().child(age),
              ))
              .child(div().flex_1().min_w(0))
              .child(
                h_flex().gap(5).items_center().flex_none()
                  .child(iconBtn(`send-${item.id}`, "Send to prompt",
                    div().text_size(11).font_medium().child("Prompt"),
                    (cx) => this.sendToPrompt(item, cx), { px: 10, h: 28, chip: true }))
                  .child(iconBtn(`hide-${item.id}`, item.hidden ? "Show in reports" : "Hide from reports",
                    div().text_size(11).font_medium().child(item.hidden ? "Show" : "Hide"),
                    (cx) => this.toggleHidden(item, cx), { px: 8, h: 28, chip: true, active: item.hidden }))
                  .child(iconBtn(`del-${item.id}`, "Delete",
                    svg(`mods/${MOD}/trash.svg`).size(14),
                    (cx) => this.removeItem(item, cx), {
                      px: 8, h: 28, chip: true, danger: true,
                      color: t.blocked ?? "#ef4444",
                    })),
              ),
          )
          .child(
            div().w_full().min_h(0)
              .child(TextView.markdown(`md-${item.id}`, item.body || "_Empty_").text_size(13).text_color(t.foreground)),
          ),
      );
  }

  renderComposeCard() {
    const t = theme();
    const item = this.draftItem;
    if (!item) return div();
    const border = mutedBorder(t, item.spaceId);
    return h_flex().id("win-compose")
      .w_full().rounded(14).overflow_hidden().items_stretch()
      .bg(t.surface ?? t.raised)
      .border_1().border_color(t.accent ?? t.border)
      .child(div().w(4).self_stretch().rounded_l(14).bg(border).flex_none())
      .child(
        v_flex().flex_1().min_w(0).gap(8).p(12)
          .child(
            h_flex().w_full().items_center().gap(8)
              .child(
                h_flex().h(22).px(9).items_center().rounded(7).flex_none()
                  .bg(spacePillFill(t, item.spaceId))
                  .child(div().text_size(11).font_medium().text_color(contrastOn(spacePillFill(t, item.spaceId)))
                    .child(item.spaceName || "space")),
              )
              .child(div().flex_1().min_w(0))
              .child(div().text_size(11).text_color(t.dim).child(item.source === "agent" ? "Captured" : "Writing")),
          )
          .child(
            Textarea.new(this.editor)
              .min_h(120).w_full().p(10).rounded(10)
              .border_1().border_color(t.input ?? t.border)
              .bg(t.background ?? t.chrome).text_size(13).text_color(t.foreground),
          )
          .child(
            h_flex().w_full().items_center().gap(6)
              .child(
                h_flex().id("wins-discard").h(28).px(10).items_center().rounded(7).flex_none().cursor_pointer()
                  .text_size(12).text_color(t.muted)
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                  .on_click((_e, cx) => this.discardCompose(cx))
                  .child("Discard"),
              )
              .child(div().flex_1())
              .child(
                h_flex().id("wins-done").h(28).px(12).items_center().rounded(7).flex_none().cursor_pointer()
                  .bg(t.solid ?? t.accent).text_color(t.solid_foreground ?? "#ffffff")
                  .text_size(12).font_medium()
                  .hover((s) => s.opacity(0.9))
                  .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                  .on_click((_e, cx) => this.saveCompose(cx))
                  .child("Done"),
              ),
          ),
      );
  }

  renderAddStrip(size = "large") {
    const t = theme();
    const large = size === "large";
    return h_flex().id(large ? "wins-add-empty" : "wins-add-another")
      .w_full().items_center().justify_center().gap(8).flex_none().cursor_pointer()
      .h(large ? 72 : 44)
      .rounded(large ? 12 : 8)
      .border_1().border_dashed().border_color(t.border)
      .text_color(t.muted).text_size(large ? 13 : 12).font_medium()
      .hover((s) => s.border_color(t.muted).text_color(t.foreground).bg(t.hover))
      .tooltip("Log an accomplishment")
      .accessibility_label("Log an accomplishment")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => this.startCompose(cx))
      .child(div().text_size(large ? 16 : 14).text_color(t.foreground).opacity(0.75).child("+"))
      .child("Log a win");
  }

  renderPanel() {
    const t = theme();
    const space = activeSpace();
    const showAll = showAllDefault();
    const period = currentPeriod();
    const showHidden = Boolean(shared(SHOW_HIDDEN_KEY));
    const list = this.visibleItems();
    const groups = this.grouped();
    const overlay = props()?.overlay;
    const composing = Boolean(this.draftItem);
    const empty = !this.loading && !this.error && !list.length && !composing;
    const hasItems = list.length > 0;
    const label = periodLabel(period);

    let listEl = v_flex().id("wins-list").flex_1().min_h(0).px(12).py(12).gap(11);
    if (this.loading) listEl = listEl.child(div().text_size(12).text_color(t.dim).child("Loading…"));
    if (this.error) listEl = listEl.child(div().text_size(12).text_color(t.blocked).child(this.error));

    if (empty) {
      listEl = listEl.child(
        v_flex().flex_1().min_h(0).gap(12).pt(4)
          .child(this.renderAddStrip("large"))
          .child(div().flex_1())
          .child(
            div().text_size(12).text_color(t.dim).text_center()
              .child("Ask the agent to summarize, Capture the reply, or write it yourself."),
          ),
      );
    } else if (!this.loading) {
      if (composing) listEl = listEl.child(this.renderComposeCard());
      for (const group of groups) {
        listEl = listEl.child(this.renderGroupHeader(group));
        for (const item of group.items) listEl = listEl.child(this.renderCard(item));
      }
      if (!composing) listEl = listEl.child(this.renderAddStrip("slim"));
      listEl = listEl.child(div().h(8));
    }

    return v_flex().id("wins-panel-root").size_full().min_h(0).bg(t.chrome ?? t.background).text_color(t.foreground)
      .border_l(overlay ? 0 : 1).border_color(t.border)
      .child(
        h_flex().h(46).px(12).gap(9).items_center().border_b(1).border_color(t.border).flex_none()
          .child(svg(`mods/${MOD}/trophy.svg`).size(15).text_color(t.muted))
          .child(div().flex_1().text_size(14).font_semibold().child("Wins"))
          .child(
            h_flex().h(30).p(2).gap(2).items_center().rounded(9).flex_none()
              .bg(t.raised).border_1().border_color(t.border)
              .child(segment("period-day", "Day", period === "day", () => { setShared(PERIOD_KEY, "day"); }))
              .child(segment("period-week", "Week", period === "week", () => { setShared(PERIOD_KEY, "week"); }))
              .child(segment("period-month", "Month", period === "month", () => { setShared(PERIOD_KEY, "month"); })),
          )
          .when(Boolean(overlay), (el) => el.child(
            iconBtn("wins-close", "Close", div().text_size(14).child("×"), () => setPanelOpen(false), { px: 6 }),
          )),
      )
      .child(
        v_flex().px(12).pt(11).pb(hasItems || this.selectMode ? 9 : 11).gap(8).flex_none()
          .border_b(1).border_color(t.border)
          .child(
            h_flex().w_full().items_center().gap(8)
              .child(div().size(10).rounded_full().bg(space ? spaceFill(t, space.id) : t.dim).flex_none())
              .child(div().flex_1().min_w(0).text_size(12).text_color(t.dim).truncate()
                .child(showAll ? "All spaces" : (space ? space.name : "No space selected")))
              .child(
                h_flex().id("wins-scope").h(30).p(2).gap(2).items_center().rounded(9).flex_none()
                  .bg(t.raised).border_1().border_color(t.border)
                  .child(segment("scope-space", "Space", !showAll, () => { setShared(SHOW_ALL_KEY, false); }))
                  .child(segment("scope-all", "All", showAll, () => { setShared(SHOW_ALL_KEY, true); })),
              ),
          )
          .child(
            div().w_full().min_w(0).text_size(11).text_color(t.dim).truncate().child(label),
          )
          .when(hasItems || this.selectMode || composing, (el) => el.child(
            h_flex().gap(6).items_center()
              .child(this.renderExportControl(list))
              .child(div().flex_1())
              .child(iconBtn("wins-hidden", showHidden ? "Hiding hidden items" : "Show hidden items",
                div().text_size(11).child(showHidden ? "Hidden on" : "Hidden"),
                () => { setShared(SHOW_HIDDEN_KEY, !showHidden); },
                { chip: true, active: showHidden, px: 8 }))
              .child(iconBtn("wins-ask", "Ask agent to summarize this session",
                div().text_size(11).font_medium().child("Ask"),
                (cx) => this.askAgent(cx), { chip: true, px: 8 }))
              .child(iconBtn("wins-capture", "Capture last agent output",
                div().text_size(11).font_medium().child("Capture"),
                (cx) => this.captureFromAgent(cx), { chip: true, px: 8 }))
              .child(iconBtn("wins-report", "Paste this period as a status report",
                div().text_size(11).font_medium().child("Report"),
                (cx) => this.sendReport(cx), { chip: true, px: 8 }))
              .child(iconBtn("wins-refresh", "Refresh", div().text_size(11).child("↻"),
                (cx) => this.reload(cx))),
          )),
      )
      .child(
        v_flex().flex_1().min_h(0).relative()
          .child(listEl)
          .child(Scrollbar.vertical("wins-list").absolute().inset_0()),
      )
      .child(
        h_flex().h(28).px(12).items_center().border_t(1).border_color(t.border).flex_none()
          .child(div().text_size(10.5).text_color(t.dim)
            .child(`${list.length} shown · local data/accomplishments · ${period}`)),
      );
  }

  render() {
    if (props()?.role === "toggle") return this.renderToggle();
    return this.renderPanel();
  }
}
