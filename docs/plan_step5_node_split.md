# Step 5 — Editor / Renderer / Postprocess / Preview node split

**Status: 5a and 5b committed (`377cfd6`, `0c6a3ff`); 5c node files written, not committed.**
Rule: no implementation and no commit without explicit approval. Verification is manual in ComfyUI
(full restart, hard browser refresh, recreate the nodes, run a workflow).

Baseline commits: `1798c14` (disk-cache removal), `06db035` (English-only), `72c188b` (example workflow).

---

## 0. Approved decisions (source of truth)

| # | Decision |
|---|---|
| D1 | Seed is **fixed per segment**, owned by the UI, not by ComfyUI. There is no base seed and no node `seed` widget. `control_after_generate` is removed. Toolbar button "Change seeds" randomizes every segment seed; each segment card gets a per-segment "Change seed" button. |
| D2 | `bd_grp_experimental` + `pin_renorm_enabled` are dropped (see §6 for what the feature actually does before removing it). |
| D3 | `BB_MiniMaxH3MotionDirectorPostprocess` approved. Models stay **name-string combos** (minimal change, no `refine_sampling` rewrite). |
| D4 | `BB_MiniMaxH3MotionDirectorPreview` approved. Preview is displayed **inside the Preview node** (node DOM widget). Plain widgets, no fancy panel. Preview is **optional**. |
| D5 | Storyline JSON: keep the current v4 shape working first; the format is reviewed later. The JSON string is displayed as the link between the Editor and the Renderer. |
| D6 | Resolution and export mode are **not** in the JSON. They move from the Editor to the Renderer as widgets. Refined by the first manual run: the Renderer shows a **Rendering** group (`width`, `height`, `fps`, `cfg`) and an **Output** group (`dirname_prefix`, `export_mode`, `pix_fmt`, `crf`). There is no long-edge mode any more, so `ref_max_size` is derived from the snapped canvas and is never a widget. FPS is a Renderer widget only: the Editor reads the linked Renderer for its stage timecode. |
| D7 | The Renderer prints the report to the console during rendering. The Preview node is optional, so no UI panel may be required for the report to exist. |
| D8 | Postprocess node keeps a DOM panel (it is too rich for plain widgets), rendered **inline inside the node** — no modal, no button. The Renderer has no settings button and no Results part. Only the Editor shows a launcher button, because it is the only kind with a modal page. |
| D9 | `save` block of `DEFAULT_POSTPROCESS_CONFIG` is deleted. |
| D10 | English-only throughout. Every changed module's `?boot=` token is bumped in the same change. |

---

## 1. Node contracts

### 1.1 `BB_MiniMaxH3MotionDirectorEditor` (UI only)

- `required`: `storyline` (STRING, UI-populated, becomes the output source). No `seed` input: seeds are
  storyline content written by the UI, one fixed value per segment.
- `required` also carries the two hidden widgets the Generation page writes into the JSON: `task_type` and
  `total_frames` (`global.taskType` / `totalFrames`). They are kept as widgets so a saved workflow restores
  them, and the node body hides both. They are not part of the Renderer's contract.
- `RETURN_TYPES = ("STRING",)`, `RETURN_NAMES = ("storyline",)`, `OUTPUT_NODE = False`.
- `FUNCTION` returns the storyline JSON. It does not execute anything.
- Keeps the launcher button, labelled **Open Director Editor**; the modal shows only the **Generation** page
  content, and with a single page there is no tab bar (`createDirectorModal` hides navigation when
  `pages.length < 2`).
- The whole **Output section** is removed from the Editor page (aspect, megapixels, long edge, W/H, mode,
  FPS, export mode, max frames): those are the linked Renderer's widgets. Only the audio mode and the
  segment-continuity controls remain, and they write through the link to the Renderer.
- Owns: timeline, segments, per-segment seeds, run selection, media references (filename only),
  `task_type` / `total_frames`.
- No longer owns: Resolution, FPS, export mode, postprocess settings, preview settings, performance flags,
  writer settings.

### 1.2 `BB_MiniMaxH3MotionDirectorRenderer` (execution)

- `OUTPUT_NODE = True`, `RETURN_TYPES = ()`, no public outputs.
- Input order:
  1. `storyline` (STRING, from the Editor)
  2. `model`, `video_vae`, `audio_vae`, `clip`, `sampler`, `sigmas`
  3. **Rendering group**: `width`, `height`, `fps`, `cfg`
  4. **Output group**: `dirname_prefix`, `export_mode` (`all` / `segments`), `pix_fmt`, `crf`
  5. **Performance group**: `clear_vram_between_segments`, `low_ram`
  6. **Cross-Segment Continuity group**: `motion_context_enabled`, `context_length`, `source_overlap_frames`, `audio_context_enabled`, `color_reanchor_enabled`
  7. Optional `postprocess` (`BB_MM_H3_POSTPROCESS`) — unconnected ⇒ postprocess/global refine OFF
  8. Optional `preview` (`BB_MM_H3_PREVIEW`) — unconnected ⇒ preview OFF
- No settings button, no Results part, no `bd_grp_sample`, no `bd_grp_experimental`, no `task_type` /
  `total_frames` widgets (the Renderer reads them from the JSON), no `ref_max_size` and no
  `resolution_mode` widget: execution always uses the fixed canvas and derives `ref_max_size` from the
  snapped width and height.
- Persisted group layout (model connections are slots, so they are not counted):
  `[1, "Rendering"]`, `[6, "Output"]`, `[11, "Performance"]`, `[14, "Motion Context"]`.
- Prints the full MP4 paths and the report to the console (already the case).

### 1.3 `BB_MiniMaxH3MotionDirectorPostprocess`

- Settings widget (UI-populated STRING) + model name combos.
- `RETURN_TYPES = ("BB_MM_H3_POSTPROCESS",)`.
- Payload: `{ config, models: { refine_model, refine_sampler, refine_sigmas, upscale_model, latent_upscale_model } }`.
- Refine trio as real ComfyUI inputs (`MODEL` / `SAMPLER` / `SIGMAS`), with the existing "must be a complete trio" rule moved here as `VALIDATE_INPUTS`.
- Upscale models remain name strings resolved through `folder_paths` + `POST /minimax/bb/motion-director/postprocess_capabilities` — no `refine_sampling` change.
- DOM panel (reuse `minimax_postprocess_ui.mjs`).

### 1.4 `BB_MiniMaxH3MotionDirectorPreview`

- Plain widgets: `enabled`, `preview_frames`, `preview_fps`, `max_resolution`, `jpeg_quality`, `preview_every`.
- `RETURN_TYPES = ("BB_MM_H3_PREVIEW",)`.
- Payload must carry **its own `node_id`** (hidden `UNIQUE_ID`), because `DirectorPreviewManager(node_id, config)` and `refine_sampling._preview_target_context()` currently use the *executing* node's id. Without this the preview frames are sent to the Renderer's id and nothing displays them.
- Displays the live preview inside the node through a DOM widget (`<img>` / `<video>`); the backend already pushes base64 JPEG per step and fragmented MP4 when NVENC is available.
- Optional: unconnected ⇒ no live display, execution unaffected.

---

## 2. Seed model (per-segment fixed seeds)

- `SegmentPlan.seed` comes only from `segments[].seed`. There is no `global.seed` and no node `seed`
  widget: the Editor has no seed input at all.
- Fallback rule: a segment without an explicit seed uses the **Editor default seed** (`this.defaultSeed`,
  UI state, never storyline content). `_syncSeedState()` materializes an explicit seed for every
  segment at serialize time, so the JSON always carries one value per segment.
- `executor_core_legacy` uses `_seg_seed(seg)` per segment (sampling, refine, the segment line, the
  Source Bridge line, the "Run" report). The progress payload carries the effective seed and the run
  detail line shows it; the report prints `Seeds: S1=... S2=...` with no base seed.
- UI:
  - toolbar button **Change seeds** → give every segment a different seed; the Editor default seed is
    left alone because it only seeds new segments. It lives in its own toolbar group
    (`bd-actions bd-seed-actions`) so Mixed mode still shows it while the other toolbar actions are
    hidden;
  - per-segment button **Change seed** on each segment card, placed in each mode's own head
    (batch card head for t2v/i2v/r2v, fl2v shot row, Mixed card head, Segment panel head);
    there is no single shared seed row;
  - the Global panel head is the **Default seed** control: it edits the Editor default and applies it
    to every segment;
  - Mixed Source-Video segments have no seed control (they are not generated);
  - the seed value is written into the storyline JSON, not into a ComfyUI widget. Random seeds stay
    below 2^53 so the JSON round-trips exactly (`SEED_MAX` / `normalizeSeedValue` / `randomSeedValue`
    in `minimax_gen_timeline.js`, mirrored in `minimax_mixed_state.mjs` and `nodes/director_common.py`).
- `control_after_generate` is removed, so `SEED_CONTROL_MODES` / `normalizeSeedControlMode` /
  `seedControlModeFromWidgets` are deleted from `minimax_sampling_ui.js`.
- Removing the seed widget shifts every widget index in `DIRECTOR_GROUP_WIDGET_LAYOUT`
  (`[1, 10, 16, 17, 20]`); `tests/test_low_ram_widget_contract.py` asserts the new indices.

---

## 3. Storyline JSON contract (provisional, format to be reviewed later)

Make it work first with the current v4 shape, then revise the format.

**Stays in the JSON:** `version`, `editMode` / `timelineMode`, `totalFrames`,
`runSelectEnabled`, `runSelection`, `videoClips`, `video` (source), `global` (taskType, prompt, refs,
referenceVideo, continuousReference), `segments` (id, start, length, prompt, taskType, refs, refAudios,
referenceVideo, `contextLink`, continuity, **seed**).

**Leaves the JSON:** postprocess settings, preview settings, performance flags, writer settings,
**Resolution**, **export mode**, **frame rate** (`frameRate`), `maxExportFrames`, and the whole `output`
block. The two serialization choke points (`buildTimelinePayload` and `_mixedPayload`) strip them with
`stripStorylineOutputFields()`.

Consequences to handle:
- `build_director_plan` currently reads resolution and export mode from the JSON `output` block
  (`_resolve_export_mode`, `resolve_output_dimensions` with JSON-first fallback). With D6 the plan builder
  must take explicit overrides from the Renderer widgets instead.
- The Editor's stage/thumbnails compute their aspect from the JSON `output` block. Once Resolution lives on
  the Renderer, the Editor shows the effective canvas through `syncOutputFromLinkedRenderer()`: an internal
  view (`this.timeline.output`) derived from the linked Renderer's widgets, always fixed mode, snapped to the
  32-px grid. The stage timecode reads the linked Renderer's `fps` widget (default 24); the Editor never
  writes a widget it does not own.
- `mixed_plan.py` writes `raw["nodeId"]`; that key is a UI key, not an execution key — drop or rename it.
- Media stays filename/subfolder/type only, resolved from `folder_paths.get_input_directory()` in
  `director/plan.py`. No tensors, no node links.

---

## 4. UI ownership keyed by `node_id`

- Add a resolver: `editorForNode(id)` — if the node is an Editor, use it; if it is a Renderer, walk its
  `storyline` input link back to the Editor. Same for `previewUiForNode(id)`.
- Event routing (`minimax_motion_director_progress`, `_preview`, `_report`, `_audio`, `executing`,
  `execution_error`) must resolve Editor ↔ Renderer ↔ Preview.
- The Editor also executes (it produces the JSON), so `executing` fires for two nodes; the handler must
  distinguish them.
- `clearAllDirectorRunStatus()` iterates `node._minimaxEditor` over the whole graph — it must target the
  Preview node (run status) instead of the Editor.
- `mountOutputUI` currently **throws** if either the live or results container is missing. With no Results
  part it must accept a single container, or the run status + report move to the Preview node.
- `minimax_director_outputs.js` maps (`refineResults`, `reportEnhancements`, `resultEnhancements`) and
  `minimax_prompt_enhancer.js` (`editor.node.id`, DOM id `minimax-pe-models-<id>`) must be keyed by the
  owning node.
- `staleDirectorOutputIndices` in `minimax_director_outputs_core.mjs` whitelists `["images","audio","fps"]`
  and would **strip the Editor's `storyline` output**. `DIRECTOR_PUBLIC_OUTPUTS` must be updated.
- `stripDeprecatedDirectorOutputs` / `migrateDirectorOutputLinks` in `minimax_timeline.js` are legacy
  cleanups for the old output slots — decide whether to keep them.
- `DIRECTOR_PAGES` (`generation`, `postprocess`, `live`, `results`) splits: Editor keeps `generation` only;
  Postprocess gets its own panel; Preview shows the live view; Results disappears.
- `DIRECTOR_SECTION_IDS` splits: Renderer keeps Rendering + Output + Performance + Continuity; Postprocess
  gets its own list; Editor has none (it has no group headers, so there is nothing to draw around).
- Inline panels (Postprocess, Preview) make the node grow to fit them: `bindDirectorDomWidgetSizing()`
  measures the panel's natural height (`height:auto` → `offsetHeight`) because `.mmx-postprocess` is
  `height:100%`, and re-measures with a `MutationObserver` on `hidden` / `class` so conditional fields resize
  the node. In single-host mode the output cards keep a readable minimum height instead of collapsing to the
  single line they show when empty.
- `getSamplingConnectionState` reads `sampler`/`sigmas` links, which now live on the Renderer. The
  External/Incomplete status must read the linked Renderer, or move to the Renderer.
- HTTP routes are global (not node-keyed); only the prompt-enhance payload echoes `node`. Unchanged.

---

## 5. Preview — display and current breakage

Answer to the question: the preview **can** be displayed inside the Preview node. The backend already sends
base64 JPEG (and fragmented MP4 via NVENC) over the `minimax_motion_director_preview` WebSocket event keyed
by node id; a node DOM widget only needs a container. Putting it on the Renderer would contradict "no Results
part" and mix display with execution.

Current breakage — diagnosis checklist (not yet investigated):
1. `models/vae_approx/taeh3.safetensors` missing → falls back to Latent2RGB (still displays, low quality).
2. `preview.enabled` gate: `live_tae_preview = bool(preview_config["enabled"])` in `executor_core_legacy.py`.
3. `_install_preview_outer_wrapper` + the `on_step_preview` callback path with an external sampler.
4. `report_director_segment_preview` requires a `PromptServer` client; the frontend listener is
   `api.addEventListener("minimax_motion_director_preview")`.
5. The live container only exists inside the modal, so nothing shows when the modal is closed — this is the
   most likely cause and is fixed by moving the display to the Preview node itself.

---

## 6. Removals

### 6.1 `bd_grp_experimental` + `pin_renorm_enabled` ("Latent Scale Lock")

What it actually does (`director/motion_context.py: renorm_context_video_latent`): rescales only the cached
**video** latent tail to a chain-local baseline std, keeping the mean, so statistical scale is matched without
changing pose/content. Audio and every other stream are returned unchanged. It is fully implemented
(`executor_core_legacy.py` lines 763-765, 839-841, 924-925, 1016-1026, 1085-1148, 1406-1421), reported in the
report, and has a frontend proxy widget `mmx_pin_renorm_proxy`. It has **no dedicated test**.

It is not dead code, but it is a niche drift-control knob; `Color Re-anchor` already covers color drift.
Approved to drop. Removal scope:
- `nodes/director.py` (→ Renderer): widget + `execute` argument.
- `director/executor_core.py` + `director/executor_core_legacy.py`: arguments, report lines, the renorm call.
- `director/motion_context.py`: `PIN_RENORM_PIPELINE`, the `pin_renorm_*` dataclass fields,
  `renorm_context_video_latent`.
- Frontend: `minimax_director_sections.js` (`FIXED_LABEL_WIDGETS`, group list),
  `minimax_director_sections_core.mjs` (labels), `zz_minimax_director_runtime_fix.js` (`LABEL_SOURCE_BY_WIDGET`),
  `DIRECTOR_GROUP_WIDGET_LAYOUT` (the `Experimental` entry and every index after it).
- `tests/test_low_ram_widget_contract.py` (the `[22, "Experimental"]` assertion and the index test).
- Example workflow JSON.

### 6.2 `save` block of `DEFAULT_POSTPROCESS_CONFIG`

`auto_save`, `output_path`, `filename_prefix`, `format`, `codec`, `encoding`, `crf` — dead since Step 3
(the writer owns output). Delete from `postprocess_config_legacy.py`, `normalize_postprocess_config`,
`postprocess_config_identity`, and `minimax_postprocess_ui.mjs` (`for (const key of ["global_refine", "preview", "save"])`).

### 6.3 `bd_grp_sample` ("Sampling settings") group

No longer needed on the Renderer. The group header and the `DIRECTOR_GROUP_WIDGET_LAYOUT` entry disappear;
`cfg` stays as a Renderer input and now sits in the **Rendering** group.

---

## 7. Frontend constants to update

Hardcoded class strings today (7 files + test + workflow + `__init__.py`):

| File | Constant |
|---|---|
| `web/js/minimax_timeline.js` | `isMiniMaxH3MotionDirectorNode`, `isDirectorNodeDef`, extension name `ComfyUI.BB_MiniMaxH3MotionDirectorPlugin` |
| `web/js/minimax_director_sections.js` | `DIRECTOR_CLASS`, extension name `BB_MiniMaxH3.MotionDirector.MainSections` |
| `web/js/minimax_director_outputs.js` | `DIRECTOR_CLASS`, extension name `BB_MiniMaxH3.MotionDirector.PublicOutputs` |
| `web/js/minimax_material_library.js` | class check, extension name `BB_MiniMaxH3MotionDirector.MaterialLibrary` |
| `web/js/minimax_sampling_ui.js` | `isDirectorWorkflowNode`, `DIRECTOR_GROUP_INPUT_NAMES`, `DIRECTOR_GROUP_WIDGET_LAYOUT` |
| `web/js/zz_minimax_director_runtime_fix.js` | `DIRECTOR_CLASS`, extension name `BB_MiniMaxH3.MotionDirector.RuntimeContinuityFix` |
| `web/js/zz_minimax_audio_drive_ui.js` | `DIRECTOR_CLASS`, extension name `BB_MiniMaxH3.MotionDirector.AudioRoles` |
| `web/js/tests/minimax_director_module_load.test.mjs` | asserts the extension name and the `isMixedMode()` shape |

Recommendation: keep one shared `DIRECTOR_CLASSES` set per concern (Editor / Renderer / Postprocess / Preview)
instead of a single `DIRECTOR_CLASS`, and keep the plugin name `ComfyUI.BB_MiniMaxH3MotionDirectorPlugin`.

---

## 8. Tests to update in the same change

- `tests/test_low_ram_widget_contract.py` — reads `nodes/director.py` (`low_ram=low_ram,`), `PERF_WIDGET_ORDER`,
  `FIXED_LABEL_WIDGETS`, the `const groups = [` block, `low_ram: "low_ram"` in the runtime fix, and the exact
  `DIRECTOR_GROUP_WIDGET_LAYOUT` indices. Path and indices both change.
- `tests/test_executor_facade_contract.py` — reads `nodes/director.py` and asserts `dirname_prefix=dirname_prefix,`
  inside the executor call. Path change.
- `tests/test_postprocess_boot_token_v12.py` + `web/js/tests/minimax_postprocess_bootstrap_v12.test.mjs` — assert
  `?boot=postprocess_output_v12` in `minimax_timeline.js` (bumped with the inline-panel change).
- Tokens bumped in the 5c change: `director_classes_v3`, `director_sections_v7`, `postprocess_output_v12`,
  `live_results_v5`, `director_modal_v3`, `i18n_en_v6` (new `toolbar.openDirectorEditor` key),
  `director_ui_recovery_v16`. `web/js/tests/minimax_director_classes.test.mjs` asserts the per-kind hidden
  widgets (Editor three, Renderer none, Postprocess the config plus the two model-name combos) and the
  Renderer group layout.
- `tests/test_h3_latent_model_scan_ui_contract.py` — reads `minimax_postprocess_ui.mjs`.
- `tests/test_h3_latent_report_contract.py` — reads `executor_core_legacy.py` report lines.
- `web/js/tests/minimax_director_module_load.test.mjs`, `minimax_mixed_mode_inputs.test.mjs`,
  `minimax_mixed_browser.test.mjs` need `jsdom` (currently 3 fail — baseline, not regressions). The other 12
  standalone JS tests pass.
- Python tests cannot fully run here (`torch` missing): `4 failed, 55 passed, 11 errors`, and all 4 failures +
  11 errors are the torch-only baseline.

---

## 9. Implementation checklist

5a and 5b are committed. 5c is written and verified here, not committed.

### 5a — Storyline JSON contract (done, committed as `377cfd6`)
- [x] Bump the storyline to version 5; keep the current shape working.
- [x] Remove postprocess, preview, performance, writer, Resolution and export mode from the JSON
      (the frontend still writes the `output` block until the Renderer owns those widgets).
- [x] Add `segments[].seed`; remove `global.seed` and the node `seed` widget (no base seed).
- [x] `prepare_director_plan` takes explicit Resolution/export-mode/continuity overrides.
- [x] `SegmentPlan.seed` + per-segment seed in the executor and the report.
- [x] Mixed-mode plan accepts the same contract; drop `raw["nodeId"]`.
- [x] `control_after_generate` removed (widget tooltip, `minimax_sampling_ui.js`, i18n, layout indices).
- [x] Seed UI: toolbar "Change seeds" (its own group, visible in every mode including Mixed), one
      seed control per editing mode through
      the shared `buildSeedControl` builder in `minimax_gen_timeline.js` (`SEED_MAX` / `normalizeSeedValue` / `randomSeedValue`). Each control is registered on the Editor (`makeSeedControl` + `_refreshSeedControls`), so "Change seeds" updates every mode. The shared Base seed row and the node `seed` widget are removed: the Global panel head is the Editor **Default seed** control (applied to every segment), the Segment panel head the selected segment.
- [x] Tests: `tests/test_storyline_seed_contract.py`, `web/js/tests/minimax_storyline_seeds.test.mjs`.

### 5b — UI ownership keyed by `node_id` (done, committed as `0c6a3ff`)
- [x] `web/js/minimax_director_classes.mjs` (new): kind table, per-kind pages/parts/sections/outputs/
      group layout, graph resolvers, node_id-keyed UI registry. Single source of truth; every consumer
      asks a node which kind it is instead of comparing a hardcoded class string.
- [x] Editor/Renderer/Preview resolvers (`editorNodeForNode`, `previewNodeForNode`,
      `postprocessNodeForNode`, `directorUiEntryForNode`, `previewUiEntryForNode`).
- [x] Event routing for progress / preview / report / audio / executing / execution_error resolves
      `editorNodeForNode(node, graph)` then the owning UI entry.
- [x] `DIRECTOR_PAGES` split per kind (`createDirectorModal` takes a `pages` option); `mountOutputUI`
      accepts a single DOM container (the Preview node's widget) and `setPageVisibility` is a no-op there.
- [x] `DIRECTOR_SECTION_IDS` split per kind; `DIRECTOR_GROUP_WIDGET_LAYOUT` moved to the classes module
      as `DIRECTOR_GROUP_WIDGET_LAYOUT_BY_KIND` and read through `directorGroupWidgetLayoutForNode`.
- [x] `DIRECTOR_PUBLIC_OUTPUTS` updated so the Editor's `storyline` output is not stripped.
- [x] `clearAllDirectorRunStatus()` retargeted to `allDirectorUiEntries()`.
- [x] Run status / report ownership: the output UI is one indivisible unit owned by exactly one node
      (the combined node, or the linked Preview node). The Editor keeps the run *state* and reaches the
      elements through the registry, so there is never a second competing instance.
- [x] Seed buttons: "Change seeds" (all) + per-segment "Change seed" — done in 5a.
- [x] `control_after_generate` removed, and with it the whole `seed` widget (5a); the layout indices
      are now `[1, 10, 16, 17, 20]`.

### 5c — Node files (written, not committed)
- [x] `nodes/director_editor.py`, `nodes/director_renderer.py`, `nodes/director_postprocess.py`,
      `nodes/director_preview.py`.
- [x] Custom types `BB_MM_H3_POSTPROCESS` and `BB_MM_H3_PREVIEW`.
- [x] `VALIDATE_INPUTS` refine-trio rule moves to the Postprocess node.
- [x] `__init__.py` `NODE_CLASS_MAPPINGS` / `NODE_DISPLAY_NAME_MAPPINGS` for the four nodes.
- [x] `storyline_input()` is the storyline STRING only; the Editor's hidden `task_type` / `total_frames`
      moved to `editor_storyline_ui_inputs()`, and `director_cfg_input()` folded into
      `renderer_render_inputs()` (the Rendering group). `renderer_resolution_inputs()` and the dead
      `RESOLUTION_MODES` constant are gone.
- [x] Frontend: `directorNodeKind` added to the `minimax_timeline.js` import list (the missing import broke
      every Director node); `DIRECTOR_SECTION_IDS_BY_KIND.renderer` gained `bd_grp_render`,
      `DIRECTOR_SECTION_GROUP_MEMBERS.bd_grp_render` added and `bd_grp_output` trimmed to the writer settings;
      the Renderer layout is `[[1,"Rendering"],[6,"Output"],[11,"Performance"],[14,"Motion Context"]]`.
- [x] Inline panels: the Postprocess and Preview nodes mount their panel in their own DOM widget and the node
      grows to fit it; the output cards keep a minimum height in single-host mode.
- [x] Editor page: only the Generation content, no tab bar, whole Output section removed; the button is
      labelled "Open Director Editor" (`toolbar.openDirectorEditor`, `i18n_en_v6`). The other kinds have no
      launcher (`DIRECTOR_LAUNCHER_BY_KIND`), the Postprocess and Preview panels are inline
      (`DIRECTOR_INLINE_UI_BY_KIND`).
- [x] `DIRECTOR_HIDDEN_WIDGETS_BY_KIND.renderer` is empty: the split Renderer has no hidden widget, every
      input it takes is a visible widget or a connection. The legacy settings widgets stay hidden only for
      the combined kind.
- [x] The Editor never writes a widget it does not own: `syncFrameRateUI` and the mixed-mode FPS handler write
      `frameRateWidget` only when the kind is not `editor` (the Editor reads the linked Renderer).
- [x] `buildDOM()` used a bare `node` (only the constructor has it as a parameter), which threw
      `Generation DOM: node is not defined` on every Editor. It now reads `this.node`.
- [x] Hidden widgets are applied for every kind through one helper `applyHiddenWidgetsForNode(node)`, called
      from the editor constructor and from `initDirectorEditor` for the inline kinds. The Postprocess node's
      `upscale_model` / `latent_upscale_model` combos are hidden because the in-node panel shows the same
      selects, so the panel is the visible source; `build()` keeps the widget value only as a fallback when
      the panel has no name.
- [x] A kind with no modal page (the Renderer) never gets an editor instance: `initDirectorEditor` returns null
      when `directorPagesForNode(node)` is empty, and `onNodeCreated` skips the DOM widget host for those kinds.
      The Renderer's widgets are its whole UI.
- [x] The Editor's Output bar keeps only what the Editor owns (audio mode, segment continuity, the resolution
      read-out); the Renderer-owned selects and inputs are removed from it, so every `bindEvents` handler for a
      removed control is guarded (`outMode`, `outLong`, `outW`, `outH`, `fpsInput`, `outMaxFrames`,
      `outExportMode` can be null on an Editor).
- [ ] Open item: the Editor's audio mode and segment-continuity controls write `timeline.output.*`, which
      `stripStorylineOutputFields()` removes from the storyline JSON, so they currently reach nothing. They must
      either write through the link to the linked Renderer's widgets or the Renderer must read them from the JSON.
- [x] Tests updated in the same change: `tests/test_split_node_contracts.py`,
      `tests/test_low_ram_widget_contract.py`, `tests/test_storyline_seed_contract.py` (boot key),
      `web/js/tests/minimax_director_classes.test.mjs`, `web/js/tests/minimax_postprocess_bootstrap_v12.test.mjs`.

### 5d — Removals
- [ ] `bd_grp_experimental` + `pin_renorm_enabled` (full scope in §6.1).
- [ ] `save` block of `DEFAULT_POSTPROCESS_CONFIG` (§6.2).
- [ ] `bd_grp_sample` group header (§6.3).
- [ ] `seedControlModeFromWidgets` / `SEED_CONTROL_MODES`.

### 5e — Frontend + docs + tests
- [x] Class constants: no hardcoded `DIRECTOR_CLASS` left in `web/js` — every consumer asks
      `directorNodeKind(node)` / `isDirectorNode(node)` from `minimax_director_classes.mjs`.
- [x] Boot tokens bumped for every changed module (see §8).
- [x] Tests updated in the same change.
- [ ] Example workflow regenerated (`workflows/MiniMax H3 BB Motion Editor - T2VA.json`) — still the old
      single-node shape.
- [ ] `README.md` + `docs/USER_GUIDE.md` wording (node split, no Results part, per-segment seeds).
- [ ] Preview display verified in ComfyUI.

---

## 10. Open questions

1. **Run status + report panel owner**: resolved — the output UI (live preview + results + report + run
   status + run select bar) is one indivisible unit owned by the node that mounts it: the combined node,
   or the linked Preview node. If no Preview node is connected the combined node / Editor keeps it, so the
   report still reaches the console.
2. **Editor stage aspect** once Resolution moves to the Renderer: read the linked Renderer's widgets, or show
   a fixed placeholder?
3. **`color_reanchor_enabled`** stays in the Continuity group on the Renderer — confirm.
4. **`ref_max_size`** on the Renderer (Resolution group) — confirm.
5. **`artifacts/live_ui_report.json`**: stale snapshot, nothing reads it. Delete or keep?
6. **Dead auto-enhance path** (`director/prompt_enhance_runtime.py`, no call sites, no `llm_*` widgets):
   deferred, "leave as is for now".
7. **Step 1 fork metadata** (`pyproject.toml` name / `PublisherId = "j955229"`): still pending as a separate
   `chore:` commit.

---

## Progress log

| Date | Step | State |
|---|---|---|
| 2026-11-27 | Step 5 analysis + decisions recorded in this file | Done (no code changed) |
| 2026-11-27 | 5a JSON contract (seeds, Resolution/export-mode overrides, `control_after_generate` removal, per-mode seed controls, tests) | Done, uncommitted — needs a manual ComfyUI run |
| 2026-11-27 | 5a seed model simplified: no Editor `seed` widget and no `global.seed`; only `segments[].seed`, plus the Editor default seed (UI state) and the Global panel head control | Done, uncommitted — needs a manual ComfyUI run |
| 2026-11-28 | 5b UI ownership: `minimax_director_classes.mjs` (kinds, per-kind tables, graph resolvers, node_id UI registry), per-node modal pages, single-container output UI, kind-aware sections/outputs/layout, event routing, editor run-status getters, boot keys bumped, new JS contract test | Done, uncommitted — needs a manual ComfyUI run |
| — | 5c Node files | Not started |
| — | 5d Removals | Not started |
| — | 5e Frontend/docs/tests | Not started |
