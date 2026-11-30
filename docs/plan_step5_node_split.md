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
  FPS, export mode, max frames, audio mode): those are the linked Renderer's widgets, so the page keeps only
  the duration read-out. The Editor never writes a widget it does not own and has no segment-continuity
  controls.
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
  4. **Output group**: `dirname_prefix`, `export_mode` (`all` / `segments`), `pix_fmt`, `crf`, `audio_mode`
     (`generate` / `source` / `mute`)
  5. **Performance group**: `clear_vram_between_segments`, `low_ram`
  6. **Cross-Segment Continuity group**: `motion_context_enabled`, `context_length`, `source_overlap_frames`, `audio_context_enabled`, `color_reanchor_enabled`
  7. Optional `postprocess` (`BB_MM_H3_POSTPROCESS`) — unconnected ⇒ postprocess/global refine OFF
  8. Optional `preview` (`BB_MM_H3_PREVIEW`) — unconnected ⇒ preview OFF
- No settings button, no Results part, no `bd_grp_sample`, no `bd_grp_experimental`, no `task_type` /
  `total_frames` widgets (the Renderer reads them from the JSON), no `ref_max_size` and no
  `resolution_mode` widget: execution always uses the fixed canvas and derives `ref_max_size` from the
  snapped width and height.
- Persisted group layout (model connections are slots, so they are not counted):
  `[1, "Rendering"]`, `[6, "Output"]`, `[12, "Performance"]`, `[15, "Motion Context"]`.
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
- `getSamplingConnectionState` read `sampler`/`sigmas` links, which now live on the Renderer. Resolved in 5d:
  the External/Incomplete status is gone with the `bd_grp_sample` header, so the helper and its consumers are
  deleted rather than moved.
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

Investigated after the event-routing fix: the run status, the report and the refine results reach the Preview
node, so the event path and the node id are correct; only the per-step live path stays empty. Changes made:
- `director/core_sampling.py`: `_StepPreviewHook` — the OUTER_SAMPLE wrapper and the plain sampler callback now
  share one entry point with a `wrapper_used` flag. A ComfyUI build that installs the wrapper but never calls it
  still delivers the step through the callback, and a step is never sent twice.
- First-failure logging: `preview_manager._warn_once` and the preview send in `director/progress.py` report at
  warning level, so a run that shows nothing says where it stopped (no decoded frames, encode/send error).
- `web/js/minimax_output_ui.mjs`: `.mmx-output [hidden] { display:none }`. The viewer hides the media element
  with the `hidden` attribute, which the earlier `display:block` rule overrode. Boot token `live_results_v6`.
  This only fixes the placeholder swap; it does not explain a live part that never receives anything.

Ruled out by inspection and by test:
- TAE present (`taeh3.safetensors`, 24-ch) and the decode path ran, so `submit` passed its gates.
- A pyav fragmented MP4 (`frag_keyframe+empty_moov+default_base_moof`) embedded as a `data:` URL plays in
  Chromium, so the live media is not a playback problem.
- `minimax_director_outputs.js` ignores `live` events (`if (detail.mmx_refine_replay || detail.live) return`),
  so the second listener does not swallow them.
- In single-host mode `partVisible` is always true, so the live card is mounted in the panel.

Diagnostic added for the next run (one line per run, both halves):
- Terminal: `Director live preview: started for node <id> | enabled=… | every=…` at manager creation, and
  `Director live preview: first payload sent to node <id> (media_type, bytes)` after the first send. If the
  first line appears without the second, the encoder produced nothing; if both appear, the send side is fine.
- Browser console: `[BB Director] live preview event { node_id, live, media_type, ui }` on the first event.
  `ui: "none"` means the event arrived but no display UI was registered for that node id.
- The live source line is also a signal: `Generation · LIVE` means an event was consumed, `—` means none arrived.

Checked separately (payload bytes vs display logic):
- The payload the user pasted is not corrupt: it decodes with pyav to 8 frames at 864x480, and its box layout
  (`ftyp` / empty `moov` + `moof` + `mdat` + `mfra`) is field-for-field identical to the playable repro
  `tmp/nvenc_test/nvenc.mp4` — same `tfhd`/`tfdt`/`trun` flags, same empty `stts`/`stsc`/`stsz`/`stco`, same
  `trex`. The only difference found is the avcC `level_idc` (22 vs 30), which is still within spec for 864x480
  at 24 fps, so it is not a proven fault.
- The display step is correct: `tmp/jsdom-probe/display_probe.mjs` mounts the real `mountOutputUI` with a live
  payload and reports single host, both roots visible, video not hidden, `src` set to the data URL, source line
  `Generation · LIVE`. So `consumePreview` → `renderLive` works; what cannot be checked here is whether the
  browser used for ComfyUI decodes that specific payload (`tmp/pasted/pasted.html` is the page for that test).
- Frontend hardening for the next run (`web/js/minimax_output_ui.mjs`, boot token `live_results_v7`): `play()`
  is no longer chained blindly (it can return undefined outside a browser), and the live video now reports what
  happened — an `error` listener, a `loadeddata` listener, and a 5 s `armLiveDecodeWatch()` timeout for a `src`
  that never produces data. Both write the placeholder text (`live_decode_failed`, `live_no_data`) instead of
  leaving the card blank, and log once to the browser console.

Run 2 evidence (node 54): the payload reaches the browser (`ui: "found"`, `media_type: video/mp4`), the
element receives the full 775 KB src, but `readyState` stays 0 — no `loadeddata`, no `error`. The same bytes
play as a `data:` URL in a standalone page in the same browser, so the refusal is the ComfyUI page itself,
not the payload. Two causes fit "src set, no data, no error": the page content policy refusing `data:`
media, or the element not being attached to the document. Changes for the next run:
- The live media is now put on the element as a **blob URL** (`mediaUrl()` → `URL.createObjectURL`, revoked
  when the payload is replaced and in `destroy()`), which a `media-src` content policy does not block and
  which keeps the payload out of the src string. The encoder sends plain base64, so `mediaUrl()` builds the blob
  from it directly; a value that is already a `data:` URL (the frozen snapshot) is unpacked first.
- The no-data report now includes `networkState` and `isConnected`, which separate the two causes:
  `networkState: 3` (no source) = refused by policy, `connected: false` = the element is not in the document.
- Quick check in the ComfyUI page console, without running a workflow:
  `const el = document.querySelector("[data-live-video]"); console.log(el?.isConnected, el?.readyState, el?.networkState, el?.src?.slice(0, 40), document.querySelector("meta[http-equiv='Content-Security-Policy']")?.content)`

Run 3 evidence (same node, page console): one live video element, attached, `readyState 0`, `networkState 2`
(`NETWORK_IDLE`: the load ran and finished), `error: null`, `src` empty because `clear()` removed it when the run
ended. Firefox's own media documentation shows that a fragmented MP4 file whose `moov` holds no samples is read
through `MoofParser`, so the format is not refused by Firefox either. A load that finishes with no data and no
`error` event is not a demuxer answer: the element that received the payload is not the element that was queried,
or the page refused the `data:` source without firing an event.

Changes made while diagnosing the blank live card (run 3):
- The encoder added `poster_b64` (the first frame as JPEG) to every video payload and the failure paths showed it
  through the `<img>` element, so a step stayed visible even when the stream did not. **Superseded** by the frame
  decision below: the whole payload is JPEG frames now, so there is no stream to fail and no poster to fall back to.
- `renderLive` reports a live element that is not in the document (a re-mounted DOM widget panel), and the last
  payload is kept on the node (`_minimaxLastPreview`) and replayed onto a freshly mounted panel. Still in place.
- `director/preview_manager.py` wrote a standard MP4 (`_encode_nvenc_mp4`, no `movflags`), i.e. a track a plain file
  demuxer can read rather than an MSE-only fragmented stream. **Superseded**: the encoder no longer writes any video
  container, so the box layout is no longer part of the live path.
- `mediaUrl()` builds a blob URL, which a media-src content policy does not block and which keeps the payload out of
  the element src string; a value that is already a `data:` URL (the frozen snapshot) is unpacked first. Still in
  place, and now the only way the live frames reach the `<img>`.

Run 4 evidence (same node): the live card **shows the poster image**, so the payload arrives and the image path
renders; only the media element still produces nothing (`readyState 0`, `networkState 2`, no `error`). The image
path is therefore the reliable one, and the media element is the only failing part of the live card.

Decision for the live path: **no video container at all**.
- `director/preview_manager.py` sends one JPEG per decoded frame (`payload["frames"]`, `media_type` `image/jpeg`);
  `_encode_nvenc_mp4` and `_encode_animated_webp` are gone, `image_b64` stays the first frame.
- `web/js/minimax_output_ui.mjs` animates the live card by moving the `<img>` src through the frame URLs on a
  timer at the payload fps (`armLiveAnimation`), the same mechanism the results part already uses for its frame
  list. The live card has no media element, so there is no demuxer step that can fail quietly; the frame URLs are
  blob URLs revoked when the payload is replaced and in `destroy()`.
- The info line reports the frame count (`864×480 · 24 fps · 8 frames · Step 1/20`).
- The panel CSS no longer styles a live media element (`.mmx-live-viewer video` is gone); the results part keeps its
  own video rule, and `.mmx-output [hidden]` still wins over the display rule.
- Probe (`tmp/jsdom-probe/animation_probe.mjs`): a 4-frame payload at 24 fps advances `liveImage.src` on each tick
  (frame 0 → 1 → 2 → 3), and `destroy()` stops the timer, clears the src and revokes the frame URLs.
- Boot token `live_results_v10` (`live_results_v9` before the panel layout change below).

### Panel layout (Preview node)

- One root, in order: the settings card at the top, one tab bar with the four options
  (`generation`, `global_refine`, `segment`, `multi`), the viewer area showing either the live
  section or the segment section, then Current Run / Pipeline Status / Report at the bottom.
- `state.tab` is the unified tab; `state.resultsTab` keeps the result source the user last chose,
  so an arriving stage only moves the tab while a live tab is the one being shown.
- The six settings widgets are hidden in the node body (`DIRECTOR_HIDDEN_WIDGETS_BY_KIND.preview`)
  because the panel card is the only visible source for them; the card still writes through to the
  widgets, which stay authoritative for execution.
- The panel is mounted in the Preview node's own DOM widget and the tab bar inside the panel selects the
  section; there is no separate Results page for any kind.
- `minimax_director_outputs.js` reads the active tab from the panel root (`[data-tab].active`), and
  the results section keeps the class `mmx-results-output` so its refine-result select still attaches.

---

## 6. Removals

### 6.1 `bd_grp_experimental` group — removed; `pin_renorm_enabled` ("Latent Scale Lock") re-added

What it actually does (`director/motion_context.py: renorm_context_video_latent`): rescales only the cached
**video** latent tail to a chain-local baseline std, keeping the mean, so statistical scale is matched without
changing pose/content. Audio and every other stream are returned unchanged. It is fully implemented
(`executor_core_legacy.py` report lines and the renorm call), reported in the report, and was only reachable
through a frontend proxy widget `mmx_pin_renorm_proxy`. It has **no dedicated test**.

It is not dead code, so the option is **kept**: the backend plumbing was never removed. Upstream exposed it in an
`Experimental` group; the fork exposes it as a plain widget at the end of the Renderer's Motion Context group,
labelled "Latent Scale Lock", and the `Experimental` group header itself is gone.

Scope:
- `nodes/director_common.py`: `renderer_continuity_inputs()` declares `pin_renorm_enabled` (BOOLEAN, default
  `False`, tooltip); `nodes/director_renderer.py` takes it in `execute()` and forwards it to
  `execute_director_plan_core`.
- Frontend: the proxy and its facade are deleted because the real widget exists — `ensurePinRenormProxy`,
  `togglePinRenormFromContinuityFacade`, the proxy draw/mouse/onClick block, the `DIRECTOR_TRANSIENT_WIDGETS`
  entry, the `FIXED_LABEL_WIDGETS` proxy entry, `LABEL_SOURCE_BY_WIDGET`, the `DIRECTOR_SECTION_GROUP_MEMBERS`
  proxy entry, `COPY.widgets`, and the i18n key `widget.tooltip.pinRenormUnavailable`. The real widget is shown
  for a multi-segment chain and greyed out when the visual handoff path is unavailable.
- `DIRECTOR_GROUP_WIDGET_LAYOUT_BY_KIND.renderer` keeps the Continuity entry at index 15: the layout table records
  header positions only, and the frame now runs from index 15 to the Latent Scale Lock widget at index 21.

### 6.2 `save` block of `DEFAULT_POSTPROCESS_CONFIG`

`auto_save`, `output_path`, `filename_prefix`, `format`, `codec`, `encoding`, `crf` — dead since Step 3
(the writer owns output). Delete from `postprocess_config_legacy.py`, `normalize_postprocess_config`,
`postprocess_config_identity`, and `minimax_postprocess_ui.mjs` (`for (const key of ["global_refine", "preview", "save"])`).

### 6.3 `bd_grp_sample` ("Sampling settings") group

No longer needed on the Renderer. The group header and the `DIRECTOR_GROUP_WIDGET_LAYOUT` entry disappear;
`cfg` stays as a Renderer input and now sits in the **Rendering** group. Everything that existed only to render
the header status is removed with it: the flat `DIRECTOR_SECTION_IDS` export (no importer), `COPY.samplingStates`,
`samplingHeaderText()`, `getSamplingConnectionState()` and its `hasLink()` helper, `refreshSamplingModeUi()` and its
call sites, `widget._mmxSamplingStatusText`, the dead `hideWidget` calls for `bd_grp_advanced` /
`bd_grp_experimental`, and the i18n keys `widget.grpSample`, `widget.grpAdvanced`, `widget.grpExperimental`,
`sampling.status.external`, `sampling.status.incomplete`. `DIRECTOR_GROUP_INPUT_NAMES` keeps only the group headers
the nodes actually declare, and `DIRECTOR_GROUP_LABEL_KEYS` gained `bd_grp_render` (i18n `widget.grpRender`).

`toggleBooleanWidgetValue()` in `minimax_continuity_ui.mjs` is deleted too: its only consumer was the Latent Scale
Lock facade toggle.

### 6.4 Legacy combined node (`nodes/director.py`) — done

The single node is gone: the four split nodes are the only node contracts. Removal scope:
- `nodes/director.py` deleted; `__init__.py` import and both mapping entries removed. The legacy alias
  `ComfyMiniMaxH3MotionDirector` is not registered.
- `nodes/director_common.py`: `timeline_required_inputs()` and `director_output_inputs()` were only used by the
  combined node, so they are removed (`storyline_input()` / `editor_storyline_ui_inputs()` and
  `renderer_output_inputs()` replace them).
- `web/js/minimax_director_classes.mjs`: the `combined` kind and every `combined` entry in
  `DIRECTOR_CLASSES`, `DIRECTOR_PAGES_BY_KIND`, `DIRECTOR_OUTPUT_PARTS_BY_KIND`, `DIRECTOR_LAUNCHER_BY_KIND`,
  `DIRECTOR_INLINE_UI_BY_KIND`, `DIRECTOR_STORYLINE_WIDGET_BY_KIND`, `DIRECTOR_HIDDEN_WIDGETS_BY_KIND`,
  `DIRECTOR_SECTION_IDS_BY_KIND`, `DIRECTOR_PUBLIC_OUTPUTS_BY_KIND` and
  `DIRECTOR_GROUP_WIDGET_LAYOUT_BY_KIND`. The resolvers that fell back to the combined entries now fall back to
  the editor entries, and `editorNodeForNode` no longer treats a combined node as its own owner.
- `zz_minimax_director_runtime_fix.js` reads the storyline widget through
  `storylineWidgetNameForNode(node)` instead of the hardcoded legacy name `timeline_data`, and
  `minimax_timeline.js` reports the widget change with the same resolver.
- `installDirectorContinuityUi` no longer required `pin_renorm_enabled` / `bd_grp_experimental`: the Renderer had
  neither, so the proxy was created only when the widget existed. Superseded by 5d — the Renderer now declares the
  widget, the guard requires it, and the proxy is gone.
- The continuity UI no longer depends on a segment count the node cannot know. `resolveContinuityUiState` takes
  `segmentCountKnown`: the Renderer has no segment list while editing, so `refreshDirectorContinuityUi` passes
  `false` when there is no live Editor instance and every continuity control stays visible and usable
  (`showSourceBridge` is the new flag, since the plain source widget is the only UI without a known task).
  The run still applies the values only when the storyline really has more than one segment
  (`director/segment_continuity.py`, `segment_count < 2` returns off).
- Tests: `tests/test_split_node_contracts.py` (CLASS_NAMES), `tests/test_live_preview_delivery.py` (Editor pages),
  `tests/test_low_ram_widget_contract.py`, `tests/test_executor_facade_contract.py`,
  `tests/test_storyline_seed_contract.py` (path list), `web/js/tests/minimax_director_classes.test.mjs`
  (no table may keep a combined entry, the legacy class string resolves to no kind,
  `DIRECTOR_NODE_KINDS` is the four split kinds), `web/js/tests/minimax_continuity_state.test.mjs` (new: the
  known-count rule and the unknown-count rule).
- Boot keys bumped in the same change: `director_classes_v4`, `director_ui_recovery_v20`,
  `minimax_continuity_ui.mjs` `director_ui_v6`.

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

- `tests/test_low_ram_widget_contract.py` — reads `nodes/director_common.py` (`low_ram=low_ram,`),
  `PERF_WIDGET_ORDER`, `FIXED_LABEL_WIDGETS`, the `const groups = [` block, `low_ram: "low_ram"` in the runtime
  fix, and the exact `DIRECTOR_GROUP_WIDGET_LAYOUT_BY_KIND` indices. Retargeted to the Renderer: the combined
  node's indices are gone with the node.
- `tests/test_executor_facade_contract.py` — asserts `dirname_prefix=dirname_prefix,` inside the Renderer's
  executor call; the combined-node read is gone.
- `tests/test_postprocess_boot_token_v12.py` + `web/js/tests/minimax_postprocess_bootstrap_v12.test.mjs` — assert
  `?boot=postprocess_output_v12` in `minimax_timeline.js` (bumped with the inline-panel change).
- Tokens bumped in the 5c change: `director_classes_v3`, `director_sections_v7`, `postprocess_output_v12`,
  `live_results_v5` (then `live_results_v6` for the `[hidden]` rule, then `live_results_v7` for the live
   decode feedback, then `live_results_v8` for the poster fallback and the re-mount replay, then `live_results_v9`
   for the JPEG-frame live card), `director_modal_v3`, `i18n_en_v6` (new `toolbar.openDirectorEditor` key),
  `director_ui_recovery_v17`, `continuity_runtime_fix_v6`. `web/js/tests/minimax_director_classes.test.mjs`
  asserts the per-kind hidden
  widgets (Editor three, Renderer none, Postprocess the config plus the two model-name combos) and the
  Renderer group layout.
- Tokens bumped in the audio-mode re-scope: `director_classes_v5` (Renderer Output group gains `audio_mode`,
  Editor layout `[1,"Rendering"] [6,"Output"] [12,"Performance"] [15,"Motion Context"]`), `i18n_en_v7`
  (`widget.audioMode`, `widget.tooltip.audioMode`, `output.preview.durationOnly`), `mixed_native_v11` (Mixed
  reads FPS and the canvas through the linked Renderer).
- `tests/test_h3_latent_model_scan_ui_contract.py` — reads `minimax_postprocess_ui.mjs`.
- `tests/test_h3_latent_report_contract.py` — reads `executor_core_legacy.py` report lines.
- `web/js/tests/minimax_director_module_load.test.mjs`, `minimax_mixed_mode_inputs.test.mjs`,
  `minimax_mixed_browser.test.mjs` need `jsdom` (currently 3 fail — baseline, not regressions). The other 12
  standalone JS tests pass. With `jsdom` available, the module-load smoke passes; the two mixed DOM tests still
  fail because their bare editor stub cannot provide the prompt editor, and they fail identically on `HEAD`.
- `tests/test_live_preview_delivery.py` (new, untracked) — source-contract tests for the live path: the sampler hook
  entry point, the one-time warnings, the JPEG frame payload, the animation timer, the blob URLs, the boot token,
  and the re-mounted panel replay. It asserts exact strings in `director/preview_manager.py`, `director/progress.py`,
  `web/js/minimax_output_ui.mjs` and `web/js/minimax_timeline.js`, so a change to any of them must update this file.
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
      (the linked Preview node). The Editor keeps the run *state* and reaches the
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
      input it takes is a visible widget or a connection.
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
- [x] The Editor's Output bar keeps only the duration read-out: every Output control belongs to the linked
      Renderer, so the audio select and the segment-continuity block are no longer part of the shared
      output-bar template, and every `bindEvents` handler for a control that can be absent on an Editor is
      guarded (`outMode`, `outLong`, `outW`, `outH`, `fpsInput`, `outMaxFrames`, `outExportMode`).
- [x] Run events are routed to the panel that owns them, not to an editor instance: `displayUiForEntry(entry)`
      resolves the entry's own inline panel (the Preview node has no editor), and `runStatusOwnerForEntry(entry)`
      resolves the wording through the linked Editor (`editorNodeForNode`), because the run-status text needs a
      timeline. Without an editor the card is written from the event detail. `clearAllDirectorRunStatus` and
      `zz_minimax_director_runtime_fix.js` (`syncOutputUi`) use the same resolution.
- [x] Resolved: the Editor no longer writes `timeline.output.*`. The audio policy is the Renderer's
      `audio_mode` widget (`director/audio_export.py` treats the widget as the authority and `plan.raw` only as
      the legacy fallback), the continuity values are read from the Renderer's widgets, and
      `stripStorylineOutputFields()` keeps the storyline JSON free of output settings.
- [x] Tests updated in the same change: `tests/test_split_node_contracts.py`,
      `tests/test_low_ram_widget_contract.py`, `tests/test_storyline_seed_contract.py` (boot key),
      `web/js/tests/minimax_director_classes.test.mjs`, `web/js/tests/minimax_postprocess_bootstrap_v13.test.mjs`.

### 5d — Removals
- [x] `bd_grp_experimental` group header. `pin_renorm_enabled` ("Latent Scale Lock") is **re-added** as a plain
      Motion Context widget on the Renderer, and the `mmx_pin_renorm_proxy` facade is deleted (§6.1).
- [x] `save` block of `DEFAULT_POSTPROCESS_CONFIG` (§6.2).
- [x] `bd_grp_sample` group header and the whole sampling-status UI (§6.3).
- [x] `seedControlModeFromWidgets` / `SEED_CONTROL_MODES` — verified gone (deleted with the per-segment seed work,
      no consumer left in `web/js` or `tests`).
- [x] Tests updated in the same change: `tests/test_split_node_contracts.py` (now asserts `pin_renorm_enabled` is
      part of the Renderer contract while the dead group headers stay absent),
      `tests/test_storyline_seed_contract.py` (boot keys), `web/js/tests/minimax_director_classes.test.mjs`
      (boot key).
- [ ] Needs a manual ComfyUI run: the Latent Scale Lock widget must appear inside the Motion Context frame,
      greyed out for a single-segment chain.

### 5e — Frontend + docs + tests
- [x] Class constants: no hardcoded `DIRECTOR_CLASS` left in `web/js` — every consumer asks
      `directorNodeKind(node)` / `isDirectorNode(node)` from `minimax_director_classes.mjs`.
- [x] Boot tokens bumped for every changed module (see §8).
- [x] Tests updated in the same change.
- [ ] Example workflow regenerated (`workflows/MiniMax H3 BB Motion Editor - T2VA.json`) — still the old
      single-node shape.
- [ ] `README.md` + `docs/USER_GUIDE.md` wording (node split, no Results part, per-segment seeds).
- [ ] Preview display verified in ComfyUI.

### 5f — Legacy combined node

- [x] `nodes/director.py` deleted, and `__init__.py` no longer imports or registers it (full scope in §6.4).
- [x] Every `combined` entry and every combined-kind resolver fallback removed from
      `web/js/minimax_director_classes.mjs`; the resolvers fall back to the editor entries.
- [x] `installDirectorContinuityUi` tolerates a node without `pin_renorm_enabled` / `bd_grp_experimental`.
- [x] The legacy storyline widget name is no longer hardcoded: the runtime fix and the timeline use
      `storylineWidgetNameForNode(node)`.
- [x] The continuity controls are not gated by a segment count the Renderer cannot know:
      `resolveContinuityUiState(..., segmentCountKnown)` and the new `showSourceBridge` flag.
- [x] Tests updated in the same change; boot keys `director_classes_v4`, `director_ui_recovery_v20`,
      `director_ui_v6` (`minimax_continuity_ui.mjs`).
- [ ] Needs a manual ComfyUI run: old saved workflows referencing the combined node no longer resolve.

---

## 10. Open questions

1. **Run status + report panel owner**: resolved — the output UI (live preview + results + report + run
   status + run select bar) is one indivisible unit owned by the node that mounts it, the linked Preview node.
   With the combined node gone there is no second possible owner; the Editor keeps the run *state* and reaches
   the elements through the registry, and the report still reaches the console.
2. **Editor stage aspect** once Resolution moves to the Renderer: read the linked Renderer's widgets, or show
   a fixed placeholder?
3. **`color_reanchor_enabled`** stays in the Continuity group on the Renderer — confirm.
4. **`ref_max_size`** on the Renderer (Resolution group) — confirm.
5. **`artifacts/live_ui_report.json`**: resolved — the whole `artifacts/` folder is deleted. It was a one-time
   live-UI check of the upstream combined node (Chinese labels, seed and `control_after_generate` widgets, the
   sampling/advanced/experimental groups, the settings button); nothing reads it and its screenshot paths point to
   the original repo on another machine. The per-kind frontend tables and the source-contract tests are the
   documentation.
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
| 2026-11-29 | 5f Legacy combined node removed (`nodes/director.py`, its registration, every `combined` entry and fallback, the hardcoded `timeline_data` widget name); the continuity facade tolerates a node without `pin_renorm_enabled`; the Renderer's continuity controls no longer depend on a segment count the UI cannot know; 7 tests updated; boot keys `director_classes_v4` / `director_ui_recovery_v20` / `director_ui_v6` | Done, uncommitted — needs a manual ComfyUI run |
| 2026-11-30 | 5d Removals: `bd_grp_sample` and the whole sampling-status UI (flat `DIRECTOR_SECTION_IDS`, `samplingHeaderText`, `getSamplingConnectionState`, `refreshSamplingModeUi`, `_mmxSamplingStatusText`, dead `hideWidget` calls, dead i18n keys), the `mmx_pin_renorm_proxy` facade and `toggleBooleanWidgetValue`, the postprocess `save` block; `pin_renorm_enabled` re-added as a Renderer Motion Context widget; `DIRECTOR_GROUP_LABEL_KEYS` now lists only real group names and gained `bd_grp_render`; boot keys `director_classes_v6` / `director_sections_v8` / `i18n_en_v8` / `director_ui_v7` / `postprocess_output_v13` | Done, uncommitted — needs a manual ComfyUI run |
| — | 5e Frontend/docs/tests | Not started |
| 2026-11-30 | Audio-mode re-scope: `audio_mode` is a Renderer Output-group widget (the widget is the authority, `plan.raw` is only the legacy fallback), the Editor owns no output settings and its output bar shows the duration only, the Editor keeps no continuity controls, and Mixed / FL2V / image batch read FPS and the canvas through the linked Renderer; boot keys `director_classes_v5` / `i18n_en_v7` / `mixed_native_v11`; tests updated in the same change | Done, uncommitted — needs a manual ComfyUI run |
