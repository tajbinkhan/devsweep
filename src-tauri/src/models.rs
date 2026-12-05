//! Lists the AI models that Hugging Face, Ollama, LM Studio and PyTorch hub downloaded, one
//! row per model, and deletes single models.
//!
//! None of these tools is known to write down when a model was last used, so the age comes
//! from the file system's last access time of the model's files. See [`last_use`].

use crate::rules::{ModelDirs, Safety, TRASH_SUFFIX, is_trash_name};
use crate::scan::{self, Action, Group, Item, LastUse};
use crate::{clean, rules};
use rayon::prelude::*;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::{SystemTime, UNIX_EPOCH};

/// The Ollama server keeps loaded models open, and the Windows tray app restarts it.
const OLLAMA: &[&str] = &["ollama", "ollama app"];
/// The desktop app (`LM Studio.exe`, `lm-studio` on Linux), its CLI and its headless daemon.
const LM_STUDIO: &[&str] = &["lm studio", "lm-studio", "lms", "llmster"];

/// The model folders on this machine.
pub fn dirs() -> ModelDirs {
    rules::model_dirs(&dirs::home_dir().unwrap_or_default(), |var| std::env::var_os(var).map(PathBuf::from))
}

/// Every model in `dirs`, measured.
pub fn scan(dirs: &ModelDirs, cancel: &AtomicBool) -> Vec<Item> {
    let mut items: Vec<Item> = folders(dirs).into_par_iter().map(|f| f.measure(cancel)).collect();
    items.extend(ollama_items(&dirs.ollama));
    items.retain(|i| i.bytes > 0);
    items
}

/// Deletes one model after checking that it is still a model in one of `dirs`.
pub fn remove(item: &Item, dirs: &ModelDirs) -> Result<(), clean::Failure> {
    let path = Path::new(&item.path);
    if item.action == Action::OllamaModel {
        return remove_ollama(path, &dirs.ollama);
    }
    if !folders(dirs).iter().any(|f| f.path == path && f.action == item.action) {
        return Err("No longer in a model folder. Scan again first.".into());
    }
    match item.action {
        Action::RemoveDir => clean::remove_dir(path),
        Action::RemoveFile => clean::remove_file(path),
        _ => Err("Not a model".into()),
    }
}

/* Last use */

/// How long after the download a read still counts as part of it: the tools read a file back
/// to check it, which takes minutes for a large one.
const DOWNLOAD_SLACK: i64 = 3600;

/// When a model was last used, from the (last read, last written) times of its files.
///
/// Loading a model reads its files, and the file system notes when. Anything else that reads
/// them counts too, such as a backup, so a model can look more recently used than it is.
/// Where reads are not recorded, the date is only the download's.
pub fn last_use(files: &[(i64, i64)], tracked: bool) -> (i64, LastUse) {
    let written = files.iter().map(|f| f.1).max().unwrap_or(0);
    if !tracked {
        return (written, LastUse::Untracked);
    }
    match files.iter().filter(|(read, written)| *read > written + DOWNLOAD_SLACK).map(|f| f.0).max() {
        Some(read) => (read.max(written), LastUse::Read),
        None => (written, LastUse::NeverRead),
    }
}

fn secs(t: std::io::Result<SystemTime>) -> i64 {
    t.ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs() as i64)
}

/// Last read and last written. Asks the file itself: on Windows a folder listing can hold an
/// old access time. Follows links, as Hugging Face links each file to where its data is.
/// Looking at these times does not change them.
fn times(path: &Path) -> Option<(i64, i64)> {
    let md = fs::metadata(path).ok().filter(|md| md.is_file())?;
    Some((secs(md.accessed()), secs(md.modified())))
}

fn times_below(path: &Path, out: &mut Vec<(i64, i64)>) {
    let Ok(rd) = fs::read_dir(path) else { return };
    for entry in rd.flatten() {
        if real_dir(&entry) {
            times_below(&entry.path(), out);
        } else {
            out.extend(times(&entry.path()));
        }
    }
}

/// Whether Windows records when a file was last read. The lowest bit of the setting turns it
/// off, whether the user or the system chose so.
#[cfg(windows)]
fn reads_tracked(_dir: &Path) -> bool {
    use windows_sys::Win32::System::Registry::{HKEY_LOCAL_MACHINE, RRF_RT_REG_DWORD, RegGetValueW};
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let key = wide(r"SYSTEM\CurrentControlSet\Control\FileSystem");
    let name = wide("NtfsDisableLastAccessUpdate");
    let mut value = 0u32;
    let mut size = size_of::<u32>() as u32;
    // SAFETY: both strings end in NUL, and `size` is the size of `value`.
    let status = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            key.as_ptr(),
            name.as_ptr(),
            RRF_RT_REG_DWORD,
            std::ptr::null_mut(),
            (&raw mut value).cast(),
            &mut size,
        )
    };
    status == 0 && value & 1 == 0
}

/// Whether the drive that holds `dir` records reads, which the `noatime` mount option turns
/// off. The usual `relatime` updates the time at most once a day, which is enough here.
#[cfg(target_os = "linux")]
fn reads_tracked(dir: &Path) -> bool {
    use std::os::unix::ffi::OsStrExt;
    let Ok(path) = std::ffi::CString::new(dir.as_os_str().as_bytes()) else { return false };
    // SAFETY: `path` ends in NUL and `st` is a plain struct the call fills in.
    unsafe {
        let mut st: libc::statvfs = std::mem::zeroed();
        libc::statvfs(path.as_ptr(), &mut st) == 0 && st.f_flag & libc::ST_NOATIME == 0
    }
}

/// APFS only notes the first read after a write, so a model used every day can look unused.
#[cfg(not(any(windows, target_os = "linux")))]
fn reads_tracked(_dir: &Path) -> bool {
    false
}

/* Hugging Face, LM Studio and PyTorch hub: one folder or file per model */

/// A model that is one folder or one file.
struct Folder {
    path: PathBuf,
    label: String,
    tool: &'static str,
    safety: Safety,
    restore: &'static str,
    note: Option<&'static str>,
    action: Action,
    programs: &'static [&'static str],
}

impl Folder {
    fn measure(self, cancel: &AtomicBool) -> Item {
        let mut seen = Vec::new();
        let (bytes, frees, files) = if self.action == Action::RemoveFile {
            seen.extend(times(&self.path));
            let len = fs::symlink_metadata(&self.path).map_or(0, |md| md.len());
            (len, len, 1)
        } else {
            times_below(&self.path, &mut seen);
            let s = scan::measure(&self.path, cancel);
            (s.bytes, s.frees(), s.files)
        };
        let used = last_use(&seen, reads_tracked(&self.path));
        Item {
            bytes,
            frees,
            files,
            note: self.note.map(str::to_string),
            ..item(&self.path, self.label, self.tool, self.safety, self.restore.to_string(), self.action, self.programs, used, &seen)
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn item(
    path: &Path,
    label: String,
    tool: &str,
    safety: Safety,
    restore: String,
    action: Action,
    programs: &[&str],
    (last_used, last_use): (i64, LastUse),
    seen: &[(i64, i64)],
) -> Item {
    Item {
        id: format!("model:{}", path.display()),
        group: Group::Model,
        rule_id: format!("{}_model", tool.to_lowercase().replace(' ', "_")),
        label,
        ecosystem: tool.to_string(),
        path: path.display().to_string(),
        project: None,
        bytes: 0,
        frees: 0,
        files: 0,
        last_write: seen.iter().map(|s| s.1).max().unwrap_or(0),
        project_active: 0,
        last_used,
        last_use,
        safety,
        restore,
        note: None,
        in_use_by: Vec::new(),
        kept: false,
        action,
        tools: programs.iter().map(|t| t.to_string()).collect(),
        space_on: None,
        in_vm: false,
    }
}

/// A folder that is not a link or junction.
fn real_dir(entry: &fs::DirEntry) -> bool {
    !scan::is_link(entry) && entry.file_type().is_ok_and(|t| t.is_dir())
}

fn real_dirs(dir: &Path) -> Vec<(String, PathBuf)> {
    let Ok(rd) = fs::read_dir(dir) else { return Vec::new() };
    rd.flatten().filter(real_dir).map(|e| (e.file_name().to_string_lossy().into_owned(), e.path())).collect()
}

/// A folder's name without what an unfinished delete added to it, and whether it did.
fn untrashed(name: &str) -> (&str, &str) {
    if !is_trash_name(name) {
        return (name, "");
    }
    let name = name.strip_suffix(TRASH_SUFFIX).unwrap_or(name);
    (name.rsplit_once('.').map_or(name, |(n, _)| n), " (partly deleted)")
}

fn folders(dirs: &ModelDirs) -> Vec<Folder> {
    let mut out = Vec::new();

    for (name, path) in real_dirs(&dirs.hugging_face) {
        let (name, left) = untrashed(&name);
        // `models--org--name`. Anything else in the folder is not a download.
        let Some((kind, repo)) = name.split_once("--") else { continue };
        let kind = match kind {
            "models" => "",
            "datasets" => " (dataset)",
            "spaces" => " (space)",
            _ => continue,
        };
        out.push(Folder {
            label: format!("{}{kind}{left}", repo.replace("--", "/")),
            path,
            tool: "Hugging Face",
            safety: Safety::Reinstall,
            restore: "Downloaded again on next use, needs network",
            note: Some("Gated models need your Hugging Face login to download again."),
            action: Action::RemoveDir,
            programs: &[],
        });
    }

    let mut roots = HashSet::new();
    for root in &dirs.lm_studio {
        // One of the two can be a link to the other.
        if !fs::canonicalize(root).is_ok_and(|r| roots.insert(r)) {
            continue;
        }
        for (publisher, dir) in real_dirs(root) {
            for (name, path) in real_dirs(&dir) {
                let (name, left) = untrashed(&name);
                out.push(Folder {
                    label: format!("{publisher}/{name}{left}"),
                    path,
                    tool: "LM Studio",
                    // LM Studio's import moves a model file here, so it may be the only copy.
                    safety: Safety::Caution,
                    restore: "Downloaded again from LM Studio's Discover tab, needs network",
                    note: Some("A model you imported into LM Studio from your own files cannot be downloaded again."),
                    action: Action::RemoveDir,
                    programs: LM_STUDIO,
                });
            }
        }
    }

    let torch = |path: PathBuf, label: String, action| Folder {
        path,
        label,
        tool: "PyTorch hub",
        safety: Safety::Reinstall,
        restore: "Downloaded again by torch.hub on next use, needs network",
        note: None,
        action,
        programs: &[],
    };
    let checkpoints = dirs.torch_hub.join("checkpoints");
    for (name, path) in real_dirs(&dirs.torch_hub).into_iter().filter(|(_, p)| *p != checkpoints).chain(real_dirs(&checkpoints)) {
        let (name, left) = untrashed(&name);
        out.push(torch(path, format!("{name}{left}"), Action::RemoveDir));
    }
    if let Ok(rd) = fs::read_dir(&checkpoints) {
        for e in rd.flatten().filter(|e| !scan::is_link(e) && e.file_type().is_ok_and(|t| t.is_file())) {
            out.push(torch(e.path(), e.file_name().to_string_lossy().into_owned(), Action::RemoveFile));
        }
    }
    out
}

/* Ollama: a manifest per model that names the blobs it needs. Models share blobs. */

struct Ollama {
    /// Each model's manifest files and the blobs they name, by model name.
    models: BTreeMap<String, (Vec<PathBuf>, HashSet<String>)>,
    /// Manifests that could not be read. What they need is unknown, so while there are any,
    /// no blob can be called unused.
    unreadable: Vec<String>,
}

impl Ollama {
    fn read(root: &Path) -> Ollama {
        let mut o = Ollama { models: BTreeMap::new(), unreadable: Vec::new() };
        let trees = match fs::read_dir(root) {
            Ok(rd) => rd,
            Err(e) => {
                if root.exists() {
                    o.unreadable.push(format!("{}: {e}", root.display()));
                }
                return o;
            }
        };
        // `manifests`, and `manifests-v2` in newer versions.
        for tree in trees.flatten().filter(|e| e.file_name().to_string_lossy().starts_with("manifests")) {
            o.walk(root, &tree.path(), &mut Vec::new());
        }
        o
    }

    /// Follows links, unlike the rest of DevSweep: a manifest missed here would make the
    /// blobs it needs look unused.
    fn walk(&mut self, root: &Path, dir: &Path, names: &mut Vec<String>) {
        let entries = fs::read_dir(dir).and_then(|rd| rd.collect::<Result<Vec<_>, _>>());
        let entries = match entries {
            Ok(entries) if names.len() < 8 => entries,
            Ok(_) => return self.unreadable.push(format!("{}: too many folders", dir.display())),
            Err(e) => return self.unreadable.push(format!("{}: {e}", dir.display())),
        };
        for entry in entries {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') {
                continue; // .DS_Store. No part of a model's name starts with a dot.
            }
            names.push(name);
            if path.is_dir() {
                self.walk(root, &path, names);
            } else {
                match digests(root, &path) {
                    Ok(found) => {
                        let model = self.models.entry(model_name(names)).or_default();
                        model.0.push(path);
                        model.1.extend(found);
                    }
                    Err(e) => self.unreadable.push(format!("{}: {e}", path.display())),
                }
            }
            names.pop();
        }
    }
}

/// `registry.ollama.ai/library/llama3.2/3b` is `llama3.2:3b`, as `ollama list` shows it.
fn model_name(parts: &[String]) -> String {
    let [host, namespace, model, tag] = parts else { return parts.join("/") };
    let default_host = matches!(host.as_str(), "registry.ollama.ai" | "ollama.com");
    match (default_host, namespace.as_str()) {
        (true, "library") => format!("{model}:{tag}"),
        (true, _) => format!("{namespace}/{model}:{tag}"),
        _ => format!("{}/{namespace}/{model}:{tag}", host.replace("%3A", ":")),
    }
}

/// The blobs a manifest needs, as lower-case hex. A manifest can also list other manifests,
/// which are small blobs themselves, so those are read too.
fn digests(root: &Path, manifest: &Path) -> Result<HashSet<String>, String> {
    let text = fs::read_to_string(manifest).map_err(|e| e.to_string())?;
    serde_json::from_str::<serde_json::Value>(&text).map_err(|e| e.to_string())?;
    let mut found = HashSet::new();
    let mut texts = vec![text];
    while let Some(text) = texts.pop() {
        for digest in digests_in(&text) {
            if !found.insert(digest.clone()) {
                continue;
            }
            let Some(blob) = blob(root, &digest) else { continue };
            if fs::metadata(&blob).map_err(|e| e.to_string())?.len() > 1024 * 1024 {
                continue; // the model's weights
            }
            let bytes = fs::read(&blob).map_err(|e| e.to_string())?;
            if let Ok(v) = serde_json::from_slice::<serde_json::Value>(&bytes)
                && (v.get("layers").is_some() || v.get("manifests").is_some()) {
                    texts.push(v.to_string());
                }
        }
    }
    Ok(found)
}

/// Every `sha256:<64 hex digits>` in a text.
fn digests_in(text: &str) -> Vec<String> {
    text.split("sha256")
        .skip(1)
        .filter_map(|rest| rest.strip_prefix([':', '-'])?.get(..64))
        .filter(|hex| hex.bytes().all(|b| b.is_ascii_hexdigit()))
        .map(str::to_lowercase)
        .collect()
}

/// A blob's file. Old versions put a colon in the name where the system allows it.
fn blob(root: &Path, digest: &str) -> Option<PathBuf> {
    ["sha256-", "sha256:"].iter().map(|p| root.join("blobs").join(format!("{p}{digest}"))).find(|p| p.is_file())
}

/// Ollama's models. `frees` leaves out the blobs another model needs too.
pub fn ollama_items(root: &Path) -> Vec<Item> {
    let ollama = Ollama::read(root);
    let mut users: HashMap<&str, u32> = HashMap::new();
    for digest in ollama.models.values().flat_map(|(_, d)| d) {
        *users.entry(digest).or_default() += 1;
    }
    let tracked = reads_tracked(root);
    ollama
        .models
        .iter()
        .map(|(name, (manifests, digests))| {
            let own: u64 = manifests.iter().filter_map(|m| fs::metadata(m).ok()).map(|md| md.len()).sum();
            let blobs: Vec<(u64, u32, PathBuf)> = digests
                .iter()
                .filter_map(|d| blob(root, d).map(|b| (d, b)))
                .filter_map(|(d, b)| Some((fs::metadata(&b).ok()?.len(), users[d.as_str()], b)))
                .collect();
            // Only loading the model reads the weights, the largest blob. The small ones are
            // read by `ollama show`, and by DevSweep.
            let seen: Vec<(i64, i64)> = blobs.iter().max_by_key(|b| b.0).and_then(|b| times(&b.2)).into_iter().collect();
            let bytes = own + blobs.iter().map(|b| b.0).sum::<u64>();
            let frees = own + blobs.iter().filter(|b| b.1 == 1).map(|b| b.0).sum::<u64>();
            Item {
                bytes,
                frees,
                files: (manifests.len() + blobs.len()) as u64,
                note: Some("A model you made with ollama create cannot be pulled again.".into()),
                ..item(
                    &manifests[0],
                    name.clone(),
                    "Ollama",
                    Safety::Reinstall,
                    format!("ollama pull {name}, unless you made it with ollama create"),
                    Action::OllamaModel,
                    OLLAMA,
                    last_use(&seen, tracked),
                    &seen,
                )
            }
        })
        .collect()
}

/// Deletes a model's manifests, then the blobs that no other model needs. In this order a
/// delete that stops part way leaves unused blobs, which Ollama clears when it starts, and
/// never a model with blobs missing.
fn remove_ollama(manifest: &Path, root: &Path) -> Result<(), clean::Failure> {
    let mut ollama = Ollama::read(root);
    if let Some(bad) = ollama.unreadable.first() {
        return Err(format!("Nothing was deleted, because DevSweep cannot tell which files other Ollama models need. Could not read {bad}").into());
    }
    let name = ollama.models.iter().find(|(_, (files, _))| files.iter().any(|f| f == manifest)).map(|(n, _)| n.clone());
    let Some((manifests, digests)) = name.and_then(|n| ollama.models.remove(&n)) else {
        return Err("No longer an Ollama model. Scan again first.".into());
    };
    let needed: HashSet<&String> = ollama.models.values().flat_map(|(_, d)| d).collect();
    for m in &manifests {
        clean::remove_file(m)?;
    }
    for blob in digests.iter().filter(|d| !needed.contains(d)).filter_map(|d| blob(root, d)) {
        clean::remove_file(&blob)?;
    }
    Ok(())
}
