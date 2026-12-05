# Graph Report - devsweep  (2026-12-05)

## Corpus Check
- 39 files · ~61,182 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: .xml 4, (none) 2, .ini 1)

## Summary
- 867 nodes · 1718 edges · 51 communities (44 shown, 7 thin omitted)
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 140 edges (avg confidence: 0.81)
- Token cost: 239,762 input · 0 output

## Graph Freshness
- Built from commit: `83503959`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- rules.rs
- Tauri Commands and Elevation
- Project folder ownership rule (project file next to it, marker inside)
- Release Build Steps
- deploy
- Frontend UI Logic
- clean.rs
- Fixture Test Suite
- Tauri App Config
- procs.rs
- App Screenshot UI
- schedule.rs
- npm Package Manifest
- Delete Dialogs and Privileges
- Linux Bundle Config
- App Icon Design
- Tauri Capabilities
- Logo Mark
- Graphify Agent Rules
- steps
- logic.js
- DevSweep
- Step 02 Review (unused 30 days, locked in use, Check first)
- Step 03 Delete (still owned and unused, no links, real space freed)
- Global package caches cleaning
- docker.rs
- with
- output
- env
- publish
- authenticode
- build
- scan.rs
- devsweep
- models.rs
- wsl.rs
- FUNDING.yml
- cli.rs
- output
- Action
- publish
- env
- snapshot
- build
- LastUse
- ModelDirs
- updater-manifest.mjs
- Scan, Review, Delete workflow
- bundle
- elevate.rs

## God Nodes (most connected - your core abstractions)
1. `Item` - 38 edges
2. `Shared` - 25 edges
3. `with` - 25 edges
4. `file()` - 22 edges
5. `fixture()` - 21 edges
6. `Action` - 19 edges
7. `run_scan()` - 17 edges
8. `scan_projects()` - 16 edges
9. `check_and_remove()` - 15 edges
10. `Safety` - 14 edges

## Surprising Connections (you probably didn't know these)
- `Hero app logo (scaled three-bar mark)` --semantically_similar_to--> `DevSweep logo (three shrinking bars)`  [INFERRED] [semantically similar]
  assets/readme/hero.svg → ui/index.html
- `Mock scan result panel (target, .venv, node_modules, Program Files)` --semantically_similar_to--> `Results table (Size, Folder, Type, Last changed, How it comes back)`  [INFERRED] [semantically similar]
  assets/readme/hero.svg → ui/index.html
- `Step 03 Delete (still owned and unused, no links, real space freed)` --references--> `Reports real free-space change`  [INFERRED]
  assets/readme/workflow.svg → README.md
- `Safety badges (Rebuilds on its own, Check first, Needs reinstall, Never offered)` --references--> `Fixed scanner exclusion list`  [INFERRED]
  assets/readme/hero.svg → README.md
- `Step 01 Scan (project file, build marker, skips installed apps)` --references--> `Fixed scanner exclusion list`  [INFERRED]
  assets/readme/workflow.svg → README.md

## Import Cycles
- 1-file cycle: `src-tauri/src/wsl.rs -> src-tauri/src/wsl.rs`

## Hyperedges (group relationships)
- **DevSweep safety guarantees** — readme_project_folder_ownership_rule, readme_fixed_exclusion_list, readme_never_follows_links, readme_in_use_locking, readme_recheck_before_delete, readme_check_first_marking, readme_runs_as_normal_user, readme_real_savings_reporting [EXTRACTED 1.00]
- **Deletion safety signals** — assets_screenshot_running_process_lock_banner, assets_screenshot_how_it_comes_back_badges, assets_screenshot_last_changed_age_highlight, assets_screenshot_filter_and_bulk_select [INFERRED 0.75]
- **Scan-review-delete workflow** — assets_screenshot_where_to_look_panel, assets_screenshot_scan_button, assets_screenshot_scan_results_table, assets_screenshot_delete_selected_footer [INFERRED 0.85]
- **Deletion dialog sequence** — ui_index_selection_footer, ui_index_confirm_dialog, ui_index_working_dialog, ui_index_report_dialog [INFERRED 0.85]
- **Scan, Review, Delete user flow** — readme_scan_review_delete_workflow, assets_readme_workflow_scan_step, assets_readme_workflow_review_step, assets_readme_workflow_delete_step, ui_index_where_to_look, ui_index_results_table, ui_index_confirm_dialog [INFERRED 0.85]

## Communities (51 total, 7 thin omitted)

### Community 0 - "rules.rs"
Cohesion: 0.09
Nodes (30): untrashed(), android_dirs(), AndroidDirs, cache_entries(), CacheAction, PnpmPrune, RemoveContents, CacheEntry (+22 more)

### Community 1 - "Tauri Commands and Elevation"
Cohesion: 0.10
Nodes (48): app_info(), AppInfo, BusyGuard, cancel(), claim(), clean(), CLEAN_TICK, CleanProgress (+40 more)

### Community 2 - "Project folder ownership rule (project file next to it, marker inside)"
Cohesion: 0.19
Nodes (10): cache_entries, CI workflow (ci.yml, Windows and Linux), kondo, Limits (no macOS, Linux own-process lock only, no root restart), procs.rs (running programs using a folder), ProjectRule / PROJECT_RULES, rules.rs (folder rules, exclusions, cache entries), 29 supported project folder types (+2 more)

### Community 4 - "deploy"
Cohesion: 0.07
Nodes (31): if, permissions, runs-on, steps, concurrency, cancel-in-progress, group, environment (+23 more)

### Community 5 - "Frontend UI Logic"
Cohesion: 0.10
Nodes (41): applyPlatformText(), askToStop(), badge(), checkForUpdate(), cleanVerb(), closeDetail(), drawDrives(), esc() (+33 more)

### Community 6 - "clean.rs"
Cohesion: 0.17
Nodes (25): clear_readonly(), denied(), Failure, find_program(), guard(), is_dir_link(), is_reparse(), make_removable() (+17 more)

### Community 7 - "Fixture Test Suite"
Cohesion: 0.13
Nodes (35): a_kept_docker_row_is_refused_without_running_docker(), a_models_last_use_is_when_its_files_were_read(), access_denied_is_reported_as_needing_admin(), age_follows_the_project_not_only_the_build_folder(), blob_path(), clean_command_only_deletes_scanned_and_still_valid_folders(), command_line_options_and_picking(), delete_leaves_nothing_behind_and_a_leftover_is_offered_again() (+27 more)

### Community 8 - "Tauri App Config"
Cohesion: 0.09
Nodes (22): app, security, windows, withGlobalTauri, build, frontendDist, bundle, active (+14 more)

### Community 9 - "procs.rs"
Cohesion: 0.10
Nodes (17): CACHE_COMMANDS, DEV_TOOLS, GRACE, norm(), PACKAGE_MANAGERS, Proc, proc(), protected() (+9 more)

### Community 10 - "App Screenshot UI"
Cohesion: 0.22
Nodes (13): DevSweep App Screenshot, Detected Artifact Types (Rust target, Python .venv, CMake build, Node node_modules, Flutter build, Next.js .next), Selection Summary and Delete Selected Footer, Drive Free Space Meters (C:, D:, F:), Filter, Select Unused For N Days, Clear Selection, Include Global Package Caches Toggle, Last Changed Age Highlight, DevSweep Main Window (dark theme) (+5 more)

### Community 11 - "schedule.rs"
Cohesion: 0.07
Nodes (49): get_settings(), set_settings(), apply(), Every, Day, Month, Week, Failed (+41 more)

### Community 12 - "npm Package Manifest"
Cohesion: 0.18
Nodes (11): description, devDependencies, @tauri-apps/cli@^2.12.4, name, private, scripts, build, dev (+3 more)

### Community 13 - "Delete Dialogs and Privileges"
Cohesion: 0.20
Nodes (7): chown command hint for root-owned folders (Linux), Restart as administrator (Windows UAC), Administrator badge, Delete confirmation dialog, Report dialog (failures, admin note, Restart as administrator), Selection footer with Delete selected, Deleting progress dialog

### Community 14 - "Linux Bundle Config"
Cohesion: 0.29
Nodes (6): bundle, category, longDescription, shortDescription, targets, $schema

### Community 15 - "App Icon Design"
Cohesion: 0.40
Nodes (5): DevSweep App Icon (master source), Rounded-square tile with dark teal-to-deep-green diagonal gradient, Three left-aligned pill bars of decreasing length (muted sage, off-white, bright mint), Generated Tauri icon set (src-tauri/icons/*), Palette: deep teal/green background, sage, off-white mint, bright mint accent

### Community 16 - "Tauri Capabilities"
Cohesion: 0.33
Nodes (5): description, identifier, permissions, $schema, windows

### Community 20 - "steps"
Cohesion: 0.07
Nodes (27): jobs, test, os, name, on, pull_request, push, workflow_dispatch (+19 more)

### Community 21 - "logic.js"
Cohesion: 0.10
Nodes (23): assert, daysAgo(), item(), test, ageDays(), ageText(), ageTitle(), cleanStatus() (+15 more)

### Community 22 - "DevSweep"
Cohesion: 0.20
Nodes (10): 63 GB of 100 GB drive was Rust target stat bar, DevSweep README hero image, DevSweep, main.rs (Tauri commands), Native clean commands (cargo clean, npm cache clean), npkill, Storage Sense, Disk Cleanup, Tauri 2 (Rust backend + plain HTML/CSS/JS UI) (+2 more)

### Community 23 - "Step 02 Review (unused 30 days, locked in use, Check first)"
Cohesion: 0.24
Nodes (9): Safety badges (Rebuilds on its own, Check first, Needs reinstall, Never offered), Mock scan result panel (target, .venv, node_modules, Program Files), Scan, Review, Delete workflow diagram, Step 02 Review (unused 30 days, locked in use, Check first), Step 01 Scan (project file, build marker, skips installed apps), Scan, Review, Delete workflow, Preselect folders unused for N days (default 30), Results table (Size, Folder, Type, Last changed, How it comes back) (+1 more)

### Community 24 - "Step 03 Delete (still owned and unused, no links, real space freed)"
Cohesion: 0.50
Nodes (3): Step 03 Delete (still owned and unused, no links, real space freed), clean.rs (deletion and last-chance checks), scan.rs (parallel walk and sizing)

### Community 25 - "Global package caches cleaning"
Cohesion: 0.40
Nodes (5): Global package caches cleaning, pnpm store prune, Project folders / Global caches tabs, Scan progress bar with Cancel, Where to look section (roots, Add folder, Scan, include caches)

### Community 26 - "docker.rs"
Cohesion: 0.16
Nodes (25): action(), docker(), ELEVATED, Engine, engine(), INFO_FORMAT, item(), Kind (+17 more)

### Community 27 - "with"
Cohesion: 0.09
Nodes (22): with, api-token, artifact-configuration-slug, cache, github-artifact-id, if-no-files-found, merge-multiple, name (+14 more)

### Community 28 - "output"
Cohesion: 0.15
Nodes (13): only_installed_copies_and_appimages_update_themselves(), check_update(), install_update(), Mode, Download, mode(), mode_for(), Install (+5 more)

### Community 29 - "env"
Cohesion: 0.33
Nodes (11): steps, steps, steps, steps, id, if, name, run (+3 more)

### Community 30 - "publish"
Cohesion: 0.13
Nodes (14): concurrency, cancel-in-progress, group, jobs, sign, name, on, release (+6 more)

### Community 31 - "authenticode"
Cohesion: 0.25
Nodes (8): env, if, name, needs, runs-on, timeout-minutes, TAG, authenticode

### Community 32 - "build"
Cohesion: 0.22
Nodes (9): strategy, build-args, experimental, name, os, rust-targets, include, fail-fast (+1 more)

### Community 33 - "scan.rs"
Cohesion: 0.14
Nodes (17): is_never_enter(), never_enter_paths(), activity_walk(), GIT_ACTIVITY, is_link(), is_reparse_point(), key(), link_info() (+9 more)

### Community 35 - "models.rs"
Cohesion: 0.14
Nodes (20): blob(), digests(), digests_in(), DOWNLOAD_SLACK, Folder, folders(), item(), last_use() (+12 more)

### Community 36 - "wsl.rs"
Cohesion: 0.17
Nodes (20): the_diskpart_script_cannot_be_changed_while_it_runs(), wsl_disks_are_found_in_the_registry_and_estimated(), BLOCKERS, compact(), decode(), Disk, diskpart(), disks() (+12 more)

### Community 38 - "cli.rs"
Cohesion: 0.16
Nodes (22): age_days(), attach_console(), days(), execute(), fmt_age(), fmt_bytes(), folders(), now() (+14 more)

### Community 39 - "output"
Cohesion: 0.28
Nodes (14): a_program_is_on_the_exit_list_only_while_it_runs(), a_timeout_stops_the_program_under_the_wrapper_too(), alive(), direct(), helper_runs_a_program_for_a_minute(), message(), new(), output() (+6 more)

### Community 40 - "Action"
Cohesion: 0.17
Nodes (11): Action, CompactDisk, DockerBuildCache, DockerContainers, DockerImages, DockerVolumes, OllamaModel, PnpmPrune (+3 more)

### Community 41 - "publish"
Cohesion: 0.20
Nodes (10): permissions, publish, permissions, actions, contents, if, name, needs (+2 more)

### Community 42 - "env"
Cohesion: 0.22
Nodes (9): BUILD_ARGS, EVENT, GH_TOKEN, PLATFORM, SIGNPATH_API_TOKEN, SIGNPATH_ORGANIZATION_ID, TAURI_SIGNING_PRIVATE_KEY, TAURI_SIGNING_PRIVATE_KEY_PASSWORD (+1 more)

### Community 43 - "snapshot"
Cohesion: 0.25
Nodes (9): end_all(), script_tools(), snapshot(), stem(), stop(), stop_ends_a_running_program(), subcommand(), docker_builds_lock_the_build_cache() (+1 more)

### Community 44 - "build"
Cohesion: 0.25
Nodes (8): defaults, continue-on-error, defaults, name, runs-on, run, build, shell

### Community 45 - "LastUse"
Cohesion: 0.40
Nodes (5): LastUse, NeverRead, Read, Untracked, Written

### Community 46 - "ModelDirs"
Cohesion: 0.67
Nodes (4): dirs(), model_dirs(), ModelDirs, model_folders_follow_each_tools_variables()

### Community 47 - "updater-manifest.mjs"
Cohesion: 0.13
Nodes (10): at, exe, [input, output], nsis, placeholder, [dist, version, tag, repo, out], files, linux (+2 more)

### Community 48 - "Scan, Review, Delete workflow"
Cohesion: 0.11
Nodes (6): adopt(), Job, job(), JOB, Running, RUNNING

### Community 50 - "bundle"
Cohesion: 0.25
Nodes (7): bundle, category, macOS, targets, minimumSystemVersion, signingIdentity, $schema

## Knowledge Gaps
- **52 isolated node(s):** `PnpmPrune`, `RemoveContents`, `Caution`, `Reinstall`, `Safe` (+47 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 294 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `main.rs (Tauri commands)` connect `DevSweep` to `Tauri Commands and Elevation`?**
  _High betweenness centrality (0.120) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `Item` (e.g. with `rel()` and `scan_all()`) actually correct?**
  _`Item` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `PnpmPrune`, `RemoveContents`, `Caution` to the rest of the system?**
  _52 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `rules.rs` be split into smaller, more focused modules?**
  _Cohesion score 0.08870967741935484 - nodes in this community are weakly interconnected._
- **Why does `DevSweep main window (ui/index.html)` connect `DevSweep` to `Frontend UI Logic`?**
  _High betweenness centrality (0.111) - this node is a cross-community bridge._
- **Should `Tauri Commands and Elevation` be split into smaller, more focused modules?**
  _Cohesion score 0.09562289562289562 - nodes in this community are weakly interconnected._
- **Should `deploy` be split into smaller, more focused modules?**
  _Cohesion score 0.06854838709677419 - nodes in this community are weakly interconnected._