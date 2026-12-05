const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const dialog = window.__TAURI__.dialog;
const opener = window.__TAURI__.opener;

const $ = (id) => document.getElementById(id);
const { fmtBytes, fmtAge, ageDays, ageText, ageTitle, isUntracked, selectable, picksUnused, rangeIds, maxOf, isDocker, isDisk, leaf, rowName, driveGains, noun, fellShort, downloadLabel, showsUpdate, dueForCheck, runSummary, scheduleLabel, cleanFill, cleanStatus } = window.DevSweepLogic;

const state = {
  roots: [],
  items: [],
  selected: new Set(),
  tab: "project",
  sort: { key: "frees", dir: "desc" },
  query: "",
  scanning: false,
  /** Whether there is a list to show, from a scan or the last saved one. */
  scanned: false,
  /** Id of the row the details are about. */
  current: null,
  drives: [],
  elevated: false,
  canElevate: true,
  platform: "windows",
  keep: [],
  version: "",
  /** "install" when this copy can update itself, "download" when it links to the download page. */
  updateMode: "download",
  settings: { checkUpdates: true },
  /** The newer release found by the last check, or null. */
  update: null,
  /** When the last successful check ran, in Unix seconds. */
  lastCheck: 0,
  /** A version whose bar was closed this session. */
  hiddenVersion: null,
  updating: false,
  /** Position in the visible list of the last checkbox clicked, for shift-click ranges. */
  anchor: null,
};

/* Platform wording. The backend reports the OS in app_info. */

const isWindows = () => state.platform === "windows";
const fileManager = () => (isWindows() ? "Explorer" : state.platform === "macos" ? "Finder" : "the file manager");

function applyPlatformText() {
  if (isWindows()) return;
  $("include-caches-text").textContent = "Include global caches, AI models and Docker";
  $("rule-skip").innerHTML =
    state.platform === "macos"
      ? "System folders such as <code>/System</code> and <code>/Library</code>, <code>/Applications</code>, " +
        "<code>~/Library</code>, <code>~/.cache</code>, editor extensions, Node version managers and <code>.git</code> " +
        "are never scanned, so installed programs are not touched."
      : "System folders such as <code>/usr</code> and <code>/opt</code>, <code>~/.config</code>, <code>~/.local</code>, " +
        "<code>~/.cache</code>, Flatpak and Snap apps, editor extensions, Node version managers and <code>.git</code> " +
        "are never scanned, so installed programs are not touched.";
  $("confirm-fine").textContent = "Files are deleted permanently. They do not go to the Trash.";
}

/* Formatting lives in logic.js. */

const SAFETY = {
  safe: { label: "Rebuilds on its own", cls: "safe" },
  reinstall: { label: "Needs reinstall", cls: "reinstall" },
  caution: { label: "Check first", cls: "caution" },
};

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/* Storage of chosen roots. Per-viewer convenience only. */

function loadRoots() {
  try {
    const saved = JSON.parse(localStorage.getItem("devsweep.roots") || "null");
    if (Array.isArray(saved) && saved.length) return saved;
  } catch {}
  return null;
}
function saveRoots() {
  try { localStorage.setItem("devsweep.roots", JSON.stringify(state.roots)); } catch {}
}

/* Drives */

/** How often the free space is read again while the window is visible. */
const DRIVE_REFRESH = 2000;
let readingDrives = false;

async function renderDrives() {
  // A drive that is slow to answer must not pile up requests.
  if (readingDrives) return;
  readingDrives = true;
  try {
    const drives = await invoke("list_drives");
    // An empty list means the read failed, so the last figures stay.
    if (drives.length) {
      state.drives = drives;
      drawDrives();
    }
  } catch {
    // The next tick tries again.
  } finally {
    readingDrives = false;
  }
}

/** Draws the bars, with what the selection would give back to each drive. The elements stay
 *  in place between draws so the bars can move to their new width. */
function drawDrives() {
  const list = $("drives");
  const mounts = state.drives.map((d) => d.mount);
  if (list.dataset.mounts !== mounts.join("|")) {
    list.dataset.mounts = mounts.join("|");
    list.innerHTML = state.drives
      .map(
        (d) => `<div class="drive" title="${esc(d.label || d.mount)}">
        <div class="drive-top"><span class="drive-name">${esc(d.mount.length > 1 ? d.mount.replace(/[\\/]$/, "") : d.mount)}</span><span class="drive-free"></span></div>
        <div class="drive-track"><div class="drive-used"></div><div class="drive-gain"></div></div>
      </div>`
      )
      .join("");
  }
  const gains = driveGains(selectedItems(), mounts, isWindows());
  state.drives.forEach((d, i) => {
    const el = list.children[i];
    const used = Math.max(0, d.total - d.free);
    const gain = Math.min(gains[d.mount], used);
    const width = (n) => `${d.total ? ((n / d.total) * 100).toFixed(2) : 0}%`;
    el.classList.toggle("low", d.free / d.total < 0.1);
    el.querySelector(".drive-used").style.width = width(used - gain);
    el.querySelector(".drive-gain").style.width = width(gain);
    // A gain too small to change the rounded figure would read "160 GB free, 160 GB after".
    const [free, after] = [fmtBytes(d.free), fmtBytes(d.free + gain)];
    const text = after !== free ? `${free} free, ${after} after` : `${free} free of ${fmtBytes(d.total)}`;
    const label = el.querySelector(".drive-free");
    if (label.textContent !== text) label.textContent = text;
  });
}

// Free space changes during a delete and whenever another program writes, so keep reading it.
// A minimized window does not need it, and catches up as soon as it is shown again.
setInterval(() => { if (!document.hidden) renderDrives(); }, DRIVE_REFRESH);
document.addEventListener("visibilitychange", () => { if (!document.hidden) renderDrives(); });

/* Roots */

function renderRoots() {
  $("roots").innerHTML = state.roots
    .map(
      (r, i) => `<div class="root"><span title="${esc(r)}">${esc(r)}</span><button class="icon-btn" type="button" data-remove="${i}" title="Remove" aria-label="Remove ${esc(r)}">
        <svg viewBox="0 0 16 16"><path d="m4 4 8 8M12 4l-8 8"/></svg></button></div>`
    )
    .join("");
  $("scan").disabled = state.roots.length === 0 || state.scanning;
}

$("roots").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-remove]");
  if (!btn || state.scanning) return;
  state.roots.splice(Number(btn.dataset.remove), 1);
  saveRoots();
  renderRoots();
});

$("add-root").addEventListener("click", async () => {
  const picked = await dialog.open({ directory: true, multiple: true, title: "Choose folders to scan" });
  if (!picked) return;
  for (const p of Array.isArray(picked) ? picked : [picked]) {
    const same = (r) => (isWindows() ? r.toLowerCase() === p.toLowerCase() : r === p);
    if (!state.roots.some(same)) state.roots.push(p);
  }
  saveRoots();
  renderRoots();
});

/* Scanning */

function showProgress(on) {
  state.scanning = on;
  $("add-root").disabled = on;
  $("include-caches").disabled = on;
  showView();
  renderRoots();
}

/** The main column shows one thing: the scan, the list, or what DevSweep does. */
function showView() {
  const list = state.scanned && !state.scanning;
  $("progress").hidden = !state.scanning;
  $("results").hidden = !list;
  $("empty").hidden = state.scanned || state.scanning;
  $("window").classList.toggle("no-detail", !list);
  $("scan").textContent = state.scanning ? "Scanning" : state.scanned ? "Scan again" : "Scan";
  $("export").disabled = !list;
  document.querySelectorAll(".tab").forEach((t) => (t.disabled = !list));
}

listen("scan-progress", ({ payload: p }) => {
  if (!state.scanning) return;
  const fill = $("progress-fill");
  if (p.phase === "folders" && p.toSize === 0) {
    fill.classList.add("indeterminate");
    $("progress-label").textContent = `${p.dirs.toLocaleString()} folders checked, ${p.found} found`;
  } else if (p.phase === "caches") {
    fill.classList.add("indeterminate");
    $("progress-label").textContent = "Measuring package caches";
  } else if (p.phase === "models") {
    fill.classList.add("indeterminate");
    $("progress-label").textContent = "Looking at AI models";
  } else if (p.phase === "docker") {
    fill.classList.add("indeterminate");
    $("progress-label").textContent = "Asking Docker what it can free";
  } else if (p.phase === "wsl") {
    fill.classList.add("indeterminate");
    $("progress-label").textContent = "Measuring WSL disks";
  } else if (p.phase === "processes") {
    fill.classList.add("indeterminate");
    $("progress-label").textContent = "Checking running programs";
  } else {
    fill.classList.remove("indeterminate");
    fill.style.setProperty("--p", p.toSize ? p.sized / p.toSize : 0);
    $("progress-label").textContent = `Measuring ${p.sized} of ${p.toSize}`;
  }
  $("progress-path").textContent = p.current || "";
});

$("scan").addEventListener("click", runScan);
$("cancel").addEventListener("click", () => invoke("cancel"));

async function runScan() {
  if (state.scanning || !state.roots.length) return;
  showProgress(true);
  showNotice("");
  closeDetail();
  $("progress-fill").style.setProperty("--p", 0);
  $("progress-label").textContent = "Starting";
  $("progress-path").textContent = "";
  try {
    const res = await invoke("scan", { roots: state.roots, includeCaches: $("include-caches").checked });
    state.items = res.items;
    state.selected.clear();
    state.anchor = null;
    selectUnused(30, "project", true);
    const notes = [];
    if (res.cancelled) notes.push("Scan was cancelled, so the list is incomplete.");
    if (res.missingRoots.length) notes.push(`Not found: ${res.missingRoots.join(", ")}.`);
    const busy = res.runningTools.filter((t) => t !== "rust-analyzer");
    if (busy.length) notes.push(`Running now: ${res.runningTools.join(", ")}. Folders they use are locked.`);
    notes.push(...res.notes);
    showNotice(notes.join(" "));
    showResults();
  } catch (err) {
    showNotice(String(err));
  } finally {
    showProgress(false);
  }
}

function showResults() {
  state.scanned = true;
  state.current = null;
  showView();
  render();
  $("table-wrap").scrollTop = 0;
}

function showNotice(text) {
  $("notice-text").textContent = text;
  $("notice").hidden = !text;
}

$("notice-hide").addEventListener("click", () => showNotice(""));

/* Selection */

function selectUnused(days, tab = state.tab, quiet = false) {
  for (const it of state.items) {
    if (picksUnused(it, days, tab)) state.selected.add(it.id);
  }
  if (!quiet) render();
}

$("select-unused").addEventListener("click", () => selectUnused(Number($("unused-days").value)));
$("select-none").addEventListener("click", () => {
  for (const it of visibleItems()) state.selected.delete(it.id);
  render();
});

$("check-all").addEventListener("change", (e) => {
  for (const it of visibleItems()) {
    if (!selectable(it)) continue;
    if (e.target.checked) state.selected.add(it.id);
    else state.selected.delete(it.id);
  }
  render();
});

// Ticking one box only touches that row and the totals, so long lists stay quick.
// Shift-click ticks or clears every row between the last box clicked and this one.
$("rows").addEventListener("click", (e) => {
  const cb = e.target.closest("input[data-id]");
  if (!cb) return;
  const rows = visibleItems();
  const at = rows.findIndex((r) => r.id === cb.dataset.id);
  if (e.shiftKey && state.anchor !== null && state.anchor < rows.length) {
    for (const id of rangeIds(rows, state.anchor, at)) {
      if (cb.checked) state.selected.add(id);
      else state.selected.delete(id);
    }
    state.anchor = at;
    render();
    return;
  }
  state.anchor = at;
  if (cb.checked) state.selected.add(cb.dataset.id);
  else state.selected.delete(cb.dataset.id);
  cb.closest("tr").classList.toggle("selected", cb.checked);
  renderSelection(rows);
});

$("rows").addEventListener("click", (e) => {
  if (e.target.closest("input")) return;
  const row = e.target.closest("tr");
  if (!row) return;
  const users = e.target.closest("[data-users]");
  if (users) askToStop(users.dataset.users);
  else showDetail(row.dataset.row);
});

// Arrow keys walk the list and Space ticks the current row.
$("rows").addEventListener("keydown", (e) => {
  const row = e.target.closest("tr");
  if (!row) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const next = e.key === "ArrowDown" ? row.nextElementSibling : row.previousElementSibling;
    if (!next) return;
    setCurrent(next.dataset.row);
    next.querySelector(".name").focus({ preventScroll: true });
    next.scrollIntoView({ block: "nearest" });
  } else if (e.key === " " && e.target.matches(".name")) {
    e.preventDefault();
    row.querySelector("input").click();
  }
});

/* Details of the current row */

/** Marks a row as the one the details are about. Only touches the old row, the new one and the
 *  details, so long lists stay quick. */
function setCurrent(id) {
  state.current = id;
  const mark = (tr, on) => {
    if (!tr) return;
    tr.classList.toggle("current", on);
    // One stop for the Tab key in the whole list; the arrow keys do the rest.
    tr.querySelector(".name").tabIndex = on ? 0 : -1;
  };
  mark($("rows").querySelector("tr.current"), false);
  mark($("rows").querySelector(`tr[data-row="${CSS.escape(id)}"]`), true);
  renderDetail();
}

/** In a narrow window the details lie over the list, so they only open when asked for. */
function showDetail(id) {
  setCurrent(id);
  $("detail").classList.add("open");
  $("detail").scrollTop = 0;
}

function closeDetail() {
  $("detail").classList.remove("open");
}

$("detail-close").addEventListener("click", () => {
  closeDetail();
  $("rows").querySelector("tr.current .name")?.focus();
});

$("detail-body").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-do]");
  const it = state.items.find((i) => i.id === state.current);
  if (!btn || !it) return;
  if (btn.dataset.do === "reveal") {
    try { await opener.revealItemInDir(it.path); } catch (err) { showNotice(String(err)); }
  } else if (btn.dataset.do === "keep") {
    const path = keepPath(it);
    await saveKeep(state.keep.includes(path) ? state.keep.filter((k) => k !== path) : [...state.keep, path]);
    $("detail-body").querySelector('[data-do="keep"]')?.focus();
  } else if (btn.dataset.do === "kept") {
    openKeep();
  } else if (btn.dataset.do === "stop") {
    await askToStop(it.id);
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
  if ($("menu").open) {
    $("menu").open = false;
    $("menu").querySelector("summary").focus();
  } else if ($("detail").classList.contains("open")) {
    $("detail-close").click();
  }
});

/* The menu closes on any click outside it, and once something in it is picked. */
document.addEventListener("click", (e) => {
  if ($("menu").open && !e.target.closest("#menu summary")) $("menu").open = false;
});

/* Stopping the programs that hold a folder */

/** The item and programs the stop dialog is about. */
let stopping = null;

async function askToStop(id) {
  const it = state.items.find((i) => i.id === id);
  if (!it) return;
  let procs;
  try {
    procs = await invoke("item_users", { id });
  } catch (err) {
    showNotice(String(err));
    return;
  }
  if (!procs.length) {
    // The programs ended on their own since the scan.
    await stopUsers(it, []);
    return;
  }
  stopping = { it, pids: procs.map((p) => p.pid) };
  const one = procs.length === 1;
  $("stop-title").textContent = `Stop ${one ? "the program" : `${procs.length} programs`} using ${rowName(it)}?`;
  $("stop-lead").textContent =
    `${it.path} is in use. DevSweep can stop ${one ? "this program" : "these programs"}, and anything ${one ? "it" : "they"} started, so the folder can be deleted:`;
  $("stop-list").innerHTML = procs
    .map((p) => `<li><div class="r-top"><span><strong>${esc(p.name)}</strong> (PID ${p.pid})</span></div><div class="r-cmd">${esc(p.cmd || "Command line not available")}</div></li>`)
    .join("");
  $("stop-ok").textContent = one ? "Stop program" : `Stop ${procs.length} programs`;
  $("stop").showModal();
}

$("stop").addEventListener("close", async () => {
  if ($("stop").returnValue !== "ok" || !stopping) return;
  const { it, pids } = stopping;
  stopping = null;
  await stopUsers(it, pids);
});

async function stopUsers(it, pids) {
  if (pids.length) showNotice(`Stopping ${pids.length === 1 ? "1 program" : `${pids.length} programs`}`);
  let report;
  try {
    report = await invoke("stop_users", { id: it.id, pids });
  } catch (err) {
    showNotice(String(err));
    return;
  }
  for (const item of state.items) {
    if (report.inUse[item.id]) item.inUseBy = report.inUse[item.id];
  }
  const free = selectable(it);
  if (free) state.selected.add(it.id);
  render();
  const parts = [];
  if (report.stopped) parts.push(`Stopped ${report.stopped === 1 ? "1 program" : `${report.stopped} programs`}.`);
  parts.push(...report.failed);
  parts.push(
    free
      ? `${rowName(it)} is selected. Click Delete to remove it.`
      : `${rowName(it)} is still in use by ${it.inUseBy.join(", ")}.`,
  );
  showNotice(parts.join(" "));
}

/* Tabs, search, sorting */

document.querySelectorAll(".tab").forEach((t) =>
  t.addEventListener("click", () => {
    state.tab = t.dataset.tab;
    state.anchor = null;
    closeDetail();
    document.querySelectorAll(".tab").forEach((x) => x.setAttribute("aria-selected", String(x === t)));
    render();
    $("table-wrap").scrollTop = 0;
  })
);

$("query").addEventListener("input", (e) => {
  state.query = e.target.value.trim().toLowerCase();
  render();
});

document.querySelectorAll("th[data-sort]").forEach((th) =>
  th.querySelector("button").addEventListener("click", () => {
    const key = th.dataset.sort;
    if (state.sort.key === key) state.sort.dir = state.sort.dir === "desc" ? "asc" : "desc";
    else state.sort = { key, dir: key === "name" || key === "ecosystem" ? "asc" : "desc" };
    render();
  })
);

function visibleItems() {
  const q = state.query;
  const list = state.items.filter(
    (it) =>
      it.group === state.tab &&
      (!q || it.path.toLowerCase().includes(q) || it.label.toLowerCase().includes(q) || it.ecosystem.toLowerCase().includes(q))
  );
  const { dir } = state.sort;
  const { key } = state.sort;
  const value = key === "name" ? rowName : (it) => it[key];
  const m = dir === "asc" ? 1 : -1;
  list.sort((a, b) => {
    const x = value(a), y = value(b);
    return (typeof x === "string" ? x.localeCompare(y) : x - y) * m;
  });
  return list;
}

/* Keep list */

/** The folder a row's keep button keeps: the whole project for build folders. */
const keepPath = (it) => it.project || it.path;

async function saveKeep(paths) {
  try {
    const keptIds = new Set(await invoke("set_keep", { paths }));
    state.keep = [...new Set(paths)].sort();
    for (const it of state.items) {
      it.kept = keptIds.has(it.id);
      if (it.kept) state.selected.delete(it.id);
    }
  } catch (err) {
    showNotice(String(err));
  }
  renderKeep();
  render();
}

function renderKeep() {
  $("keep-count").textContent = state.keep.length;
  $("keep-empty").hidden = state.keep.length > 0;
  $("keep-list").innerHTML = state.keep
    .map((k) => `<li><span class="f-path">${esc(k)}</span>
      <button class="btn ghost small" type="button" data-unkeep="${esc(k)}">Stop keeping</button></li>`)
    .join("");
}

function openKeep() {
  renderKeep();
  $("keep").showModal();
}
$("show-keep").addEventListener("click", openKeep);
$("keep-list").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-unkeep]");
  if (btn) saveKeep(state.keep.filter((k) => k !== btn.dataset.unkeep));
});

/* Export */

$("export").addEventListener("click", async () => {
  const path = await dialog.save({
    title: "Export the list",
    defaultPath: "devsweep-scan.csv",
    filters: [
      { name: "CSV", extensions: ["csv"] },
      { name: "JSON", extensions: ["json"] },
    ],
  });
  if (!path) return;
  try {
    const n = await invoke("export", { path });
    showNotice(`Saved ${n} row${n === 1 ? "" : "s"} to ${path}.`);
  } catch (err) {
    showNotice(String(err));
  }
});

/* Rendering */

const icon = (path) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`;
const ICON = {
  safe: icon("M13 8a5 5 0 1 1-1.6-3.7M13 2v3h-3"),
  reinstall: icon("M8 2.5v7M5 7l3 3 3-3M3 13h10"),
  caution: icon("M8 2.5 14 13H2zM8 6.5v3M8 11.3v.1"),
  locked: icon("M4 7.5h8v6H4zM5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5"),
  kept: icon("M4.5 2.5h7v11L8 10.8l-3.5 2.7z"),
  reveal: icon("M2 4.5v8h12v-7H8L6.5 3.5H2z"),
};

/** Hard links can make a folder look bigger than what deleting it gives back. */
const isShared = (it) => it.bytes > it.frees * 1.1 && it.bytes - it.frees > 1024 * 1024;

/** Why the size is not simply the size of the files. Empty when it is. */
function sizeNote(it) {
  if (isDisk(it)) return `The disk file takes ${fmtBytes(it.bytes)}. Compacting it should give back about ${fmtBytes(it.frees)}, the part the Linux files inside do not use.`;
  if (isDocker(it)) return "The size is what docker system df says a prune can free.";
  if (!isShared(it)) return "";
  return it.action === "ollama_model"
    ? `The model takes ${fmtBytes(it.bytes)}, but deleting it alone frees ${fmtBytes(it.frees)}. Other Ollama models use the rest of its files, which are deleted with the last of them.`
    : `The files add up to ${fmtBytes(it.bytes)}, but deleting the folder frees ${fmtBytes(it.frees)}. Some files are hard links: counted once per link, or shared with files outside this folder that stay on disk.`;
}

/** How a row comes back, or why it is locked. In the list, "In use" is a button. */
function badge(it, button) {
  if (it.kept) return `<span class="badge kept" title="On the keep list">${ICON.kept}Kept</span>`;
  if (it.inUseBy.length) {
    const more = it.inUseBy.length - 1;
    const text = `${ICON.locked}In use by ${esc(it.inUseBy[0].split(" ")[0])}${more ? ` +${more}` : ""}`;
    return button
      ? `<button class="badge locked" type="button" data-users="${esc(it.id)}" title="In use by ${esc(it.inUseBy.join(", "))}. Click to stop ${more ? "them" : "it"}.">${text}</button>`
      : `<span class="badge locked">${text}</span>`;
  }
  const s = SAFETY[it.safety];
  return `<span class="badge ${s.cls}" title="${esc(it.note || "")}">${ICON[it.safety]}${s.label}</span>`;
}

/** The project in bold, then the folder. The path tells apart projects with the same name. */
function nameHtml(it) {
  const project = it.group === "project" ? leaf(it.project) : "";
  return project ? `<b>${esc(project)}</b> <span>${esc(it.label)}</span>` : `<b>${esc(it.label)}</b>`;
}

function render() {
  const rows = visibleItems();
  const max = Math.max(1, maxOf(rows.map((r) => r.frees)));
  if (!rows.some((r) => r.id === state.current)) state.current = rows[0]?.id ?? null;
  // The rows are replaced, so a focused one has to be found again.
  const focused = $("rows").contains(document.activeElement) ? document.activeElement : null;
  const focusRow = focused?.closest("tr").dataset.row;
  const focusOn = focused?.matches("input") ? "input" : ".name";

  $("rows").innerHTML = rows
    .map((it) => {
      const locked = !selectable(it);
      const sel = state.selected.has(it.id) && !locked;
      const current = it.id === state.current;
      const recent = ageDays(it) < 7 && !isDocker(it) && !isUntracked(it) && it.lastUse !== "never_read";
      return `<tr class="${sel ? "selected" : ""} ${locked ? "locked" : ""} ${current ? "current" : ""}" data-row="${esc(it.id)}">
        <td class="col-check"><input type="checkbox" data-id="${esc(it.id)}" ${sel ? "checked" : ""} ${locked ? "disabled" : ""} aria-label="Select ${esc(it.path)}"></td>
        <td title="${esc(sizeNote(it) || `${it.files.toLocaleString()} files`)}"><div class="size"><b>${fmtBytes(it.frees)}</b><i style="width:${((it.frees / max) * 100).toFixed(1)}%"></i></div></td>
        <td title="${esc(it.path)}"><button class="name" type="button" tabindex="${current ? 0 : -1}">${nameHtml(it)}</button></td>
        <td class="eco">${esc(it.ecosystem)}</td>
        <td class="age ${recent ? "recent" : ""}" title="${esc(ageTitle(it))}">${ageText(it)}</td>
        <td>${badge(it, true)}</td>
      </tr>`;
    })
    .join("");
  if (focusRow) [...$("rows").children].find((tr) => tr.dataset.row === focusRow)?.querySelector(focusOn).focus({ preventScroll: true });

  const models = state.tab === "model";
  $("table-empty").hidden = rows.length > 0;
  $("table-empty").textContent = state.query
    ? `Nothing here matches "${$("query").value.trim()}".`
    : models ? "No AI models found." : state.tab === "cache" ? "No global caches found." : "No project folders found.";
  $("col-name").textContent = models ? "Model" : "Folder";
  $("col-used").title = models
    ? "When the model's files were last read, where the system records that"
    : "The later of when the folder was last written and when its project was last changed";

  for (const g of ["project", "cache", "model"]) {
    const list = state.items.filter((i) => i.group === g);
    $(`count-${g}`).textContent = list.length ? fmtBytes(list.reduce((a, b) => a + b.frees, 0)) : "None";
    $(`count-${g}`).title = noun(list);
  }

  document.querySelectorAll("th[data-sort]").forEach((th) => {
    if (th.dataset.sort === state.sort.key) th.setAttribute("aria-sort", state.sort.dir === "desc" ? "descending" : "ascending");
    else th.removeAttribute("aria-sort");
  });
  renderDetail();
  renderSelection(rows);
}

/** Everything known about the current row, including what the list only has room to hint at. */
function renderDetail() {
  const it = state.items.find((i) => i.id === state.current);
  if (!it) {
    $("detail-body").innerHTML = "";
    closeDetail();
    return;
  }
  const keeps = state.keep.includes(keepPath(it));
  const size = sizeNote(it);
  const files = !isDocker(it) && !isDisk(it) ? `<dt>Files</dt><dd>${it.files.toLocaleString()}</dd>` : "";
  const keep = it.kept && !keeps
    ? `<button class="btn ghost" type="button" data-do="kept" title="A folder above this one is kept">${ICON.kept}Kept folders</button>`
    : `<button class="btn ghost" type="button" data-do="keep" title="${keeps ? "Offer it again" : "Never offer"}: ${esc(keepPath(it))}">${ICON.kept}${keeps ? "Stop keeping" : it.project ? "Keep project" : "Keep"}</button>`;
  const stop = it.inUseBy.length && !it.kept
    ? `<p class="more">In use by ${esc(it.inUseBy.join(", "))}.</p>`
    : "";
  $("detail-body").innerHTML = `<h2>${esc(rowName(it))}</h2>
    <p class="path">${esc(it.path)}</p>
    <dl><dt>Frees</dt><dd><strong>${fmtBytes(it.frees)}</strong></dd>
      <dt>Last used</dt><dd>${ageText(it)}</dd>
      <dt>Type</dt><dd>${esc(it.ecosystem)}</dd>${files}</dl>
    <p class="more">${esc(ageTitle(it))}.</p>
    ${size ? `<p class="more">${esc(size)}</p>` : ""}
    <h3>${badge(it, false)}</h3>
    ${stop}
    <p class="restore">${esc(it.restore)}</p>
    ${it.note ? `<p class="${it.safety === "caution" ? "caution-note" : "more"}">${esc(it.note)}</p>` : ""}
    <div class="detail-actions">
      ${stop ? `<button class="btn ghost" type="button" data-do="stop">Stop ${it.inUseBy.length === 1 ? "it" : "them"}</button>` : ""}
      ${keep}
      ${isDocker(it) ? "" : `<button class="btn ghost" type="button" data-do="reveal">${ICON.reveal}Show in ${fileManager()}</button>`}
    </div>`;
}

/** The select-all box and the footer totals. */
function renderSelection(rows) {
  const pickable = rows.filter(selectable);
  const all = $("check-all");
  const n = pickable.filter((r) => state.selected.has(r.id)).length;
  all.checked = pickable.length > 0 && n === pickable.length;
  all.indeterminate = n > 0 && n < pickable.length;

  const chosen = selectedItems();
  // The button deletes what is ticked in every list, so say when some of it is out of sight.
  const unseen = chosen.length - n;
  $("sel-count").textContent = chosen.length;
  $("sel-hidden").textContent = unseen ? `, ${unseen} not shown in this list` : "";
  $("clean").disabled = chosen.length === 0;
  $("clean").textContent = chosen.length ? `${cleanVerb(chosen)} ${fmtBytes(chosen.reduce((a, b) => a + b.frees, 0))}` : "Delete selected";
  drawDrives();
}

/** Docker and WSL disks are cleaned, not deleted. */
const cleanVerb = (items) => (items.every((i) => !isDocker(i) && !isDisk(i)) ? "Delete" : "Clean");

function selectedItems() {
  return state.items.filter((i) => state.selected.has(i.id) && selectable(i));
}

/* Cleaning */

$("clean").addEventListener("click", () => {
  const chosen = selectedItems();
  if (!chosen.length) return;
  const total = chosen.reduce((a, b) => a + b.frees, 0);
  const verb = cleanVerb(chosen);
  $("confirm-title").textContent = `${verb} ${noun(chosen)}?`;
  $("confirm-lead").textContent = `This frees up to ${fmtBytes(total)}. Here is how each kind comes back:`;

  const groups = new Map();
  for (const it of chosen) {
    const k = `${it.ecosystem}|${it.label}`;
    const g = groups.get(k) || { it, n: 0, bytes: 0 };
    g.n++;
    g.bytes += it.frees;
    groups.set(k, g);
  }
  $("confirm-list").innerHTML = [...groups.values()]
    .sort((a, b) => b.bytes - a.bytes)
    .map(
      (g) => `<li><div class="r-top"><span><strong>${esc(g.it.label)}</strong> (${esc(g.it.ecosystem)}) × ${g.n}</span><span>${fmtBytes(g.bytes)}</span></div>
        <div class="r-cmd">${esc(g.it.restore)}</div></li>`
    )
    .join("");

  // Every distinct warning, so a WSL shutdown is never hidden behind a venv note.
  const cautious = chosen.filter((i) => i.safety === "caution");
  const warnings = [...new Set(cautious.map((i) => i.note).filter(Boolean))];
  $("confirm-caution").hidden = cautious.length === 0;
  $("confirm-caution").innerHTML = cautious.length
    ? `${esc(noun(cautious))} ${cautious.length === 1 ? "is" : "are"} marked "Check first".` +
      warnings.map((w) => `<span class="warn-line">${esc(w)}</span>`).join("")
    : "";
  // Nothing is deleted from the drive's folders when only Docker and disks are picked.
  $("confirm-fine").hidden = chosen.every((i) => isDocker(i) || isDisk(i));
  $("confirm-ok").textContent = `${verb} ${fmtBytes(total)}`;
  $("confirm").showModal();
});

$("confirm").addEventListener("close", async () => {
  if ($("confirm").returnValue !== "ok") return;
  const ids = selectedItems().map((i) => i.id);
  $("clean-fill").style.setProperty("--p", 0);
  $("clean-path").textContent = "";
  $("clean-status").textContent = "";
  $("working").showModal();
  try {
    const report = await invoke("clean", { ids });
    showReport(report);
  } catch (err) {
    showReport(null, String(err));
  } finally {
    $("working").close();
  }
});

// Esc must not hide the progress dialog while deleting.
$("working").addEventListener("cancel", (e) => e.preventDefault());
$("clean-cancel").addEventListener("click", () => {
  invoke("cancel");
  $("clean-cancel").disabled = true;
  $("clean-cancel").textContent = "Stopping";
});

listen("clean-progress", ({ payload: p }) => {
  $("clean-fill").style.setProperty("--p", cleanFill(p));
  $("clean-path").textContent = p.current ? `${p.done + 1} of ${p.total}: ${p.current}` : "Finishing";
  $("clean-status").textContent = cleanStatus(p, state.items.find((i) => i.id === p.id));
});

function showReport(report, error) {
  $("clean-cancel").disabled = false;
  $("clean-cancel").textContent = "Stop after current folder";
  if (!report) {
    $("report-title").textContent = "Could not delete";
    $("report-lead").textContent = error;
    $("report-fails").innerHTML = "";
    $("report").showModal();
    return;
  }
  const byId = new Map(state.items.map((i) => [i.id, i]));
  const ok = report.outcomes.filter((o) => o.ok);
  const failed = report.outcomes.filter((o) => !o.ok);
  const removed = new Set(ok.map((o) => o.id));
  state.items = state.items.filter((i) => !removed.has(i.id));
  for (const id of removed) state.selected.delete(id);
  // Ollama models that shared files with a deleted one now free more.
  const changed = new Map(report.changed.map((i) => [i.id, i]));
  for (const it of state.items) if (changed.has(it.id)) it.frees = changed.get(it.id).frees;

  $("report-title").textContent = failed.length ? "Finished with some problems" : "Done";
  const measured = Math.max(0, report.measuredBytes);
  const okItems = ok.map((o) => byId.get(o.id) || {});
  const verb = okItems.every((i) => !isDocker(i) && !isDisk(i)) ? "Deleted" : "Cleaned";
  let lead = `${verb} ${noun(okItems)}. Free space went up by ${fmtBytes(measured)}.`;
  if (fellShort(report)) {
    lead += ` That is less than the ${fmtBytes(report.countedBytes - report.vmBytes)} expected, because some files were shared with other folders through hard links, or other programs wrote to the drive meanwhile.`;
  }
  if (report.vmBytes > 0) {
    lead += ` Docker freed ${fmtBytes(report.vmBytes)} inside its virtual disk. The drive gets that back once the disk is compacted: stop Docker, scan again, and pick its disk under Global caches.`;
  }
  if (report.cancelled) lead += " Stopped early on request.";
  if (failed.length) lead += ` ${failed.length} could not be deleted:`;
  $("report-lead").textContent = lead;
  $("report-fails").innerHTML = failed
    .map((f) => `<li><div class="f-path">${esc(f.path)}</div><div class="f-err">${esc(f.error)}</div></li>`)
    .join("");
  const deniedItems = failed.filter((f) => f.needsAdmin);
  const denied = deniedItems.length;
  const one = denied === 1;
  const offerAdmin = denied > 0 && !state.elevated && state.canElevate;
  const explainOwner = denied > 0 && !state.elevated && !state.canElevate;
  $("admin-note").hidden = !(offerAdmin || explainOwner);
  $("restart-admin").hidden = !offerAdmin;
  const disksOnly = deniedItems.every((f) => isDisk(byId.get(f.id) || {}));
  if (offerAdmin && disksOnly) {
    $("admin-note").textContent =
      `Compacting a WSL disk needs administrator rights. Restart DevSweep as administrator and it will scan again, ` +
      `so you can compact ${one ? "it" : "them"} there.`;
  } else if (offerAdmin) {
    $("admin-note").textContent =
      `Windows refused access to ${one ? "this folder" : `${denied} of these folders`}. ` +
      `${one ? "It was" : "They were"} probably created by a program running as administrator. ` +
      `Restart DevSweep as administrator and it will scan again, so you can delete ${one ? "it" : "them"} there.`;
  } else if (explainOwner) {
    const quoted = deniedItems.map((f) => `'${f.path.replace(/'/g, "'\\''")}'`).join(" ");
    $("admin-note").textContent =
      `Permission was denied for ${one ? "this folder" : `${denied} of these folders`}. ` +
      `${one ? "It" : "They"} probably contain${one ? "s" : ""} files owned by root, for example from sudo or a Docker build. ` +
      `To take ownership back, run: sudo chown -R "$USER": ${quoted}  then scan again.`;
  }
  $("report").showModal();
  render();
  renderDrives();
}

/* Updates */

async function checkForUpdate(manual) {
  if (state.updating) return;
  if (manual) $("about-status").textContent = "Checking";
  try {
    const info = await invoke("check_update");
    state.lastCheck = Date.now() / 1000;
    state.update = info;
    const opts = { manual, skipped: state.settings.skippedVersion, hidden: state.hiddenVersion };
    if (showsUpdate(info, opts)) showUpdate(info);
    if (manual) {
      $("about-status").textContent = !info
        ? "You have the newest version."
        : info.version === state.settings.skippedVersion
        ? `DevSweep ${info.version} is available. You chose to skip it.`
        : `DevSweep ${info.version} is available.`;
    }
  } catch (err) {
    // A failed check (offline, GitHub down) is not worth interrupting anyone for. It is
    // tried again within the hour, since `lastCheck` only moves on success.
    if (manual) $("about-status").textContent = String(err);
  }
}

// While DevSweep stays open, look again once a day. The timer ticks hourly and compares
// clock times, so a computer that slept through the night still checks when it wakes.
setInterval(() => {
  if (state.settings.checkUpdates && dueForCheck(state.lastCheck, Date.now() / 1000)) checkForUpdate(false);
}, 60 * 60 * 1000);

function showUpdate(info) {
  $("update-text").textContent = `DevSweep ${info.version} is available. You have ${state.version}.`;
  $("update-go").textContent = info.mode === "install" ? "Update and restart" : "Download";
  $("update-go").disabled = false;
  $("update-notes").hidden = !info.notes;
  $("update").hidden = false;
}

$("update-notes").addEventListener("click", () => {
  if (!state.update) return;
  $("notes-title").textContent = `What's new in DevSweep ${state.update.version}`;
  $("notes-body").textContent = state.update.notes || "";
  $("notes").showModal();
});

$("update-hide").addEventListener("click", () => {
  if (state.updating) return;
  // Stays hidden through the daily checks until the next start, unless a newer version comes out.
  state.hiddenVersion = state.update?.version || null;
  $("update").hidden = true;
});

$("update-skip").addEventListener("click", async () => {
  if (state.updating || !state.update) return;
  const next = { ...state.settings, skippedVersion: state.update.version };
  try {
    await invoke("set_settings", { settings: next });
    state.settings = next;
    $("update").hidden = true;
  } catch (err) {
    showNotice(String(err));
  }
});

$("update-go").addEventListener("click", async () => {
  const info = state.update;
  if (!info || state.updating) return;
  if (info.mode !== "install") {
    try { await invoke("open_releases_page"); } catch (err) { showNotice(String(err)); }
    return;
  }
  if (state.scanning) {
    showNotice("Wait for the scan to finish, then update.");
    return;
  }
  state.updating = true;
  $("update-go").disabled = true;
  $("update-go").textContent = "Downloading";
  try {
    // Ends with DevSweep starting again as the new version.
    await invoke("install_update");
  } catch (err) {
    showNotice(String(err));
    $("update-go").disabled = false;
    $("update-go").textContent = "Update and restart";
  } finally {
    state.updating = false;
  }
});

listen("update-progress", ({ payload: p }) => {
  $("update-go").textContent = p.total && p.downloaded >= p.total ? "Installing" : downloadLabel(p.downloaded, p.total);
});

$("about-open").addEventListener("click", () => {
  $("about-version").textContent = state.version;
  $("check-updates").checked = state.settings.checkUpdates;
  $("about-mode").textContent = state.updateMode === "install"
    ? "Updates download, are checked against DevSweep's signing key, and install with one click."
    : isWindows()
    ? "This is the portable copy, so it cannot replace itself. A new version is announced with a link to the download."
    : "Packages from .deb or .rpm update through your package manager, so a new version is announced with a link to the download. The AppImage updates itself.";
  $("about-status").textContent = state.update ? `DevSweep ${state.update.version} is available.` : "";
  $("about").showModal();
});

$("check-updates").addEventListener("change", async (e) => {
  const next = { ...state.settings, checkUpdates: e.target.checked };
  try {
    await invoke("set_settings", { settings: next });
    state.settings = next;
  } catch (err) {
    e.target.checked = state.settings.checkUpdates;
    $("about-status").textContent = String(err);
  }
});

$("check-now").addEventListener("click", () => checkForUpdate(true));

/* Scheduled cleanup */

/** The saved schedule, as `devsweep scheduled` will read it. */
let schedule = null;

function renderScheduleFields() {
  $("sched-fields").disabled = !$("sched-on").checked;
}

const SCHEDULER = {
  windows: "Windows Task Scheduler starts it as you, without administrator rights. If the computer is off or on battery at noon, it runs at the next chance.",
  linux: "A systemd user timer starts it. If the computer is off at noon, it runs once you log in again.",
  macos: "launchd starts it. If the Mac is asleep at noon, it runs when it wakes.",
};

function openSchedule(status) {
  schedule = status.schedule;
  $("sched-on").checked = schedule.enabled;
  $("sched-every").value = schedule.every;
  const days = String(schedule.olderThan);
  if (![...$("sched-days").options].some((o) => o.value === days)) $("sched-days").add(new Option(`${days} days`, days));
  $("sched-days").value = days;
  $("sched-caches").checked = schedule.caches;
  // Saving takes the folders under Where to look, so that is what the dialog shows.
  $("sched-roots").textContent = state.roots.join(", ") || "your home folder and every drive except the system one";
  $("sched-how").textContent = SCHEDULER[state.platform] || "";
  $("sched-runs").innerHTML = status.runs
    .map((r) => `<li>${esc(runSummary(r))}${r.failed.map((f) => `<div class="f-path">${esc(f.path)}</div><div class="f-err">${esc(f.error)}</div>`).join("")}${r.notes.map((n) => `<div class="fine">${esc(n)}</div>`).join("")}</li>`)
    .join("");
  $("sched-runs-title").hidden = !status.runs.length;
  $("sched-status").textContent = "";
  renderScheduleFields();
}

function renderScheduleButton() {
  $("schedule-label").textContent = scheduleLabel(schedule);
}

$("schedule-open").addEventListener("click", async () => {
  try {
    openSchedule(await invoke("get_schedule"));
  } catch (err) {
    return showNotice(String(err));
  }
  $("schedule").showModal();
});

$("sched-on").addEventListener("change", renderScheduleFields);

$("sched-save").addEventListener("click", async () => {
  const next = {
    ...schedule,
    enabled: $("sched-on").checked,
    every: $("sched-every").value,
    olderThan: Number($("sched-days").value),
    caches: $("sched-caches").checked,
    roots: state.roots,
  };
  $("sched-save").disabled = true;
  $("sched-status").textContent = next.enabled ? "Registering the schedule" : "Removing the schedule";
  try {
    const status = await invoke("set_schedule", { schedule: next });
    schedule = status.schedule;
    renderScheduleButton();
    $("schedule").close();
  } catch (err) {
    $("sched-status").textContent = String(err);
  } finally {
    $("sched-save").disabled = false;
  }
});

/* Start */

$("restart-admin").addEventListener("click", async () => {
  try {
    await invoke("restart_as_admin", { scan: true });
  } catch (e) {
    $("admin-note").textContent = String(e);
  }
});

(async function init() {
  state.roots = loadRoots() || (await invoke("default_roots"));
  renderRoots();
  renderDrives();
  const info = await invoke("app_info");
  state.elevated = info.elevated;
  state.canElevate = info.canElevate;
  state.platform = info.platform;
  state.version = info.version;
  state.updateMode = info.updateMode;
  $("version").textContent = info.version;
  try { state.settings = await invoke("get_settings"); } catch {}
  // In the background: the list must not wait for GitHub.
  if (state.settings.checkUpdates) checkForUpdate(false);
  try {
    schedule = (await invoke("get_schedule")).schedule;
    renderScheduleButton();
  } catch {}
  state.keep = await invoke("get_keep");
  renderKeep();
  applyPlatformText();
  $("admin-badge").hidden = !info.elevated;
  if (info.autoScan) return runScan();

  // Show the last finished scan right away. Nothing is selected until the user asks, since
  // sizes and ages may have changed; everything is checked again before deleting anyway.
  const saved = await invoke("last_scan");
  if (saved && saved.items.length && !state.scanning) {
    state.items = saved.items;
    showNotice(`Showing the scan from ${fmtAge(saved.when)}. Scan again for current sizes. Everything is checked again before it is deleted.`);
    showResults();
  }
})();
