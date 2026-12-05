// Pure functions behind the interface: formatting and which rows get selected. They touch no
// DOM, so `node --test "tests/ui/*.test.js"` can check them. In the window they are `window.DevSweepLogic`.
(function (root) {
  const DAY = 86400;

  function fmtBytes(n) {
    if (n < 1024) return `${n} B`;
    const units = ["KB", "MB", "GB", "TB"];
    let v = n / 1024;
    let i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    // 99.96 rounds to "100.0"; switch to whole numbers once the rounded value reaches 100.
    return `${v >= 99.95 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`;
  }

  function fmtAge(unixSecs, now = Date.now() / 1000) {
    if (!unixSecs) return "empty";
    const days = Math.floor((now - unixSecs) / DAY);
    if (days < 1) return "today";
    if (days === 1) return "yesterday";
    if (days < 30) return `${days} days ago`;
    if (days < 365) {
      const m = Math.floor(days / 30);
      return `${m} month${m === 1 ? "" : "s"} ago`;
    }
    const y = (days / 365).toFixed(1).replace(/\.0$/, "");
    return `${y} year${y === "1" ? "" : "s"} ago`;
  }

  /** An AI model on a system that does not record when files are read. */
  function isUntracked(item) {
    return item.lastUse === "untracked";
  }

  /** The "Last used" cell. */
  function ageText(item, now = Date.now() / 1000) {
    if (isDocker(item) || isUntracked(item)) return "Not tracked";
    if (item.lastUse === "never_read") return "Not since download";
    return fmtAge(item.lastUsed, now);
  }

  /** Its tooltip: the dates behind "last used". */
  function ageTitle(item, now = Date.now() / 1000) {
    if (isDocker(item)) return "Docker does not record when an image or cache entry was last used";
    const age = (t) => fmtAge(t, now);
    if (isUntracked(item)) return `Downloaded ${age(item.lastWrite)}. This system does not record when files are read, so there is no last use to show.`;
    if (item.lastUse === "never_read") return `Downloaded ${age(item.lastWrite)}, and its files were not read since`;
    if (item.lastUse === "read") return `Files last read ${age(item.lastUsed)}. Downloaded ${age(item.lastWrite)}. A backup or virus scan that reads the files counts as a use too.`;
    const parts = [];
    if (item.projectActive) parts.push(`Project last changed ${age(item.projectActive)}`);
    parts.push(`Folder last written ${age(item.lastWrite)}`);
    return parts.join(". ");
  }

  /** Days since the folder or its project was last used. Empty folders are unused forever, and
   *  a model whose use is not recorded never counts as unused. */
  function ageDays(item, now = Date.now() / 1000) {
    if (isUntracked(item)) return 0;
    return item.lastUsed ? (now - item.lastUsed) / DAY : Infinity;
  }

  /** Whether a row can be ticked at all: not used by a running program, not kept. */
  function selectable(item) {
    return item.inUseBy.length === 0 && !item.kept;
  }

  /** What "Select unused for N days" ticks. "Check first" rows are never ticked for you. */
  function picksUnused(item, days, tab, now = Date.now() / 1000) {
    return (
      item.group === tab &&
      selectable(item) &&
      item.safety !== "caution" &&
      (days === 0 || ageDays(item, now) >= days)
    );
  }

  /** Ids of the selectable rows between two positions in the visible list, both included. */
  function rangeIds(rows, from, to) {
    const [a, b] = from <= to ? [from, to] : [to, from];
    return rows.slice(a, b + 1).filter(selectable).map((r) => r.id);
  }

  /** Cleaned by a docker command. Its `path` is that command, not a folder. */
  function isDocker(item) {
    return String(item.action || "").startsWith("docker_");
  }

  /** A WSL virtual disk that gets compacted, not deleted. */
  function isDisk(item) {
    return item.action === "compact_disk";
  }

  /** The last part of a path, whichever separator it uses. */
  function leaf(path) {
    return String(path || "").split(/[\\/]/).filter(Boolean).pop() || "";
  }

  /** What a row leads with, and what the name column sorts by: "storefront node_modules" for a
   *  project folder, the label alone for anything else. */
  function rowName(item) {
    const project = item.group === "project" ? leaf(item.project) : "";
    return project ? `${project} ${item.label}` : item.label;
  }

  /**
   * How much each drive gets back when `items` are cleaned, keyed by mount. A path belongs to
   * the longest mount it sits under. Docker rows are left out: their path is a command, and
   * what they free often stays inside Docker's virtual disk.
   */
  function driveGains(items, mounts, ignoreCase = true) {
    const key = (p) => (ignoreCase ? p.toLowerCase() : p);
    const under = mounts
      .map((mount) => ({ mount, base: key(mount).replace(/[\\/]+$/, "") }))
      .sort((a, b) => b.base.length - a.base.length);
    const gains = Object.fromEntries(mounts.map((m) => [m, 0]));
    for (const item of items) {
      if (isDocker(item)) continue;
      const path = key(item.path);
      const home = under.find(({ base }) => path.startsWith(base) && /^([\\/]|$)/.test(path.slice(base.length)));
      if (home) gains[home.mount] += item.frees;
    }
    return gains;
  }

  /** "3 folders" when every item is a folder on disk, "3 models" when every one is an AI model,
   *  and "3 items" for Docker, disks or a mix. */
  function noun(items, n = items.length) {
    const models = items.filter((i) => i.group === "model").length;
    const word = models && models === items.length ? "model" : !models && items.every((i) => !isDocker(i) && !isDisk(i)) ? "folder" : "item";
    return `${n} ${word}${n === 1 ? "" : "s"}`;
  }

  /**
   * Whether the free space a clean measured is well short of what it should have freed on
   * the drive. Space Docker freed inside its virtual disk never reaches the drive, so it is
   * left out of the expectation.
   */
  function fellShort(report) {
    const expected = report.countedBytes - (report.vmBytes || 0);
    const measured = Math.max(0, report.measuredBytes);
    return expected > measured * 1.15 && expected - measured > 50 * 1024 * 1024;
  }

  /** The update button's text while the new version downloads. */
  function downloadLabel(downloaded, total) {
    if (!total) return `Downloading ${fmtBytes(downloaded)}`;
    return `Downloading ${Math.min(100, Math.floor((downloaded / total) * 100))}%`;
  }

  /**
   * Whether the update bar shows a release. "Check now" always shows it. Otherwise a version
   * the user skipped, or closed this session, stays out of sight until a newer one comes out.
   */
  function showsUpdate(info, { manual = false, skipped = null, hidden = null } = {}) {
    if (!info) return false;
    return manual || (info.version !== skipped && info.version !== hidden);
  }

  /** Whether a day has passed since the last successful update check. */
  function dueForCheck(lastCheck, now) {
    return !lastCheck || now - lastCheck >= DAY;
  }

  /** The largest value without spreading the array, which fails on very long lists. */
  function maxOf(values) {
    let m = 0;
    for (const v of values) if (v > m) m = v;
    return m;
  }

  /** One line for a scheduled cleanup, such as "2 days ago: deleted 4 folders, 3.2 GB". */
  function runSummary(run, now = Date.now() / 1000) {
    const folders = (n) => `${n} folder${n === 1 ? "" : "s"}`;
    const when = fmtAge(run.when, now).replace(/^today$/, "Today").replace(/^yesterday$/, "Yesterday");
    let text = run.deleted
      ? `${when}: deleted ${folders(run.deleted)}, free space went up by ${fmtBytes(Math.max(0, run.measuredBytes))}`
      : `${when}: nothing was unused long enough to delete`;
    if (run.failed.length) text += `. ${folders(run.failed.length)} could not be deleted`;
    return text + ".";
  }

  /** The Schedule button's text. */
  function scheduleLabel(s) {
    if (!s || !s.enabled) return "Schedule";
    return { day: "Cleans daily", week: "Cleans weekly", month: "Cleans monthly" }[s.every] || "Schedule";
  }

  /** How far the delete bar is filled, 0 to 1. Inside one item it moves with the space freed
   *  so far, so a large folder does not look stalled, but stops short of the next item. */
  function cleanFill(p) {
    if (!p.total) return 0;
    const part = p.freed != null && p.expected > 0 ? Math.min(p.freed / p.expected, 0.95) : 0;
    return Math.min((p.done + part) / p.total, 1);
  }

  /** "1 min 05 s" */
  function fmtSeconds(s) {
    return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
  }

  /** The line under the path while deleting: what is happening, space freed so far and time
   *  spent, such as "Deleting files · 2.1 GB of 15.4 GB freed · 42 s". Empty when done. */
  function cleanStatus(p, item = {}) {
    if (!p.current) return "";
    const slow = isDocker(item) || isDisk(item) || item.action === "pnpm_prune";
    const step = isDocker(item)
      ? "Docker is cleaning up"
      : isDisk(item)
        ? "Compacting the disk"
        : item.action === "pnpm_prune"
          ? "pnpm is pruning its store"
          : "Deleting files";
    const parts = [step];
    if (p.freed > 0) parts.push(p.expected > 0 ? `${fmtBytes(p.freed)} of ${fmtBytes(p.expected)} freed` : `${fmtBytes(p.freed)} freed`);
    if (p.seconds >= 2) parts.push(fmtSeconds(p.seconds));
    let text = parts.join(" · ");
    if (slow && p.seconds >= 15) text += ". This step can take several minutes.";
    return text;
  }

  const api = { DAY, fmtBytes, fmtAge, ageDays, ageText, ageTitle, isUntracked, selectable, picksUnused, rangeIds, maxOf, isDocker, isDisk, leaf, rowName, driveGains, noun, fellShort, downloadLabel, showsUpdate, dueForCheck, runSummary, scheduleLabel, cleanFill, cleanStatus };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DevSweepLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
