from pathlib import Path


def _read(path):
    return Path(path).read_text(encoding="utf-8")


def test_the_editor_has_no_seed_widget():
    common = _read("nodes/director_common.py")

    # Seeds are storyline content owned by the Editor UI: the node has no seed widget.
    assert '"seed": (' not in common
    assert "control_after_generate" not in common
    assert "controlAfterGenerate" not in common

    # The Python side mirrors the JS seed helpers (JSON-safe random seeds).
    assert "SEED_MAX = 2**53 - 1" in common
    assert "def random_seed_value" in common


def test_there_is_no_base_seed_anywhere_in_the_contract():
    # Only segments carry a seed; the plan builders no longer resolve a base seed.
    for path in (
        "nodes/director_common.py",
        "nodes/director_renderer.py",
        "director/plan.py",
        "director/mixed_plan.py",
        "director/gen_timeline.py",
        "director/fl2v_timeline.py",
    ):
        source = _read(path)
        assert "base_seed" not in source, f"{path} must not carry a base seed"

    legacy = _read("director/executor_core_legacy.py")
    assert "Base seed:" not in legacy
    assert "def _seg_seed(seg) -> int:" in legacy
    assert "return int(seg.seed if seg.seed is not None else 0)" in legacy


def test_every_plan_builder_resolves_seeds_from_the_storyline():
    # Every segment seed comes from the storyline JSON, with no base seed fallback.
    for path in (
        "director/plan.py",
        "director/mixed_plan.py",
        "director/gen_timeline.py",
        "director/fl2v_timeline.py",
    ):
        source = _read(path)
        assert "_resolve_seed" in source, f"{path} must resolve seeds"
        assert "seed=_resolve_seed(" in source, f"{path} must write the seed on SegmentPlan"

    plan = _read("director/plan.py")
    assert 'def _resolve_seed(value, fallback: int = 0) -> int:' in plan
    assert 'return "Seeds: " + ", ".join(f"S{seg.index + 1}={int(seg.seed)}" for seg in plan.segments)' in plan


def test_progress_report_carries_the_effective_segment_seed():
    # The executor reports the seed it actually sampled with, so the progress payload and
    # the run detail line show the same value as the console report.
    progress = _read("director/progress.py")
    assert "seed: int | None = None" in progress
    assert '"seed": int(seed) if seed is not None else None' in progress

    legacy = _read("director/executor_core_legacy.py")
    assert '"seed": seg_seed' in legacy

    timeline = _read("web/js/minimax_timeline.js")
    assert 't("run.detailSeed", { seed: detail.seed })' in timeline


def test_default_storyline_is_v5_and_carries_per_segment_seeds():
    common = _read("nodes/director_common.py")
    for name, end in (("def default_timeline_json", "def _default_mixed_timeline_json"),
                      ("def _default_mixed_timeline_json", "def prepare_director_plan")):
        body = common.split(name, 1)[1].split(end, 1)[0]
        assert '"version": 5' in body
        assert '"seed": seed_value' in body
        # The global block has no seed: only segments carry one.
        global_block = body.split('"global":', 1)[1].split("}", 1)[0]
        assert '"seed"' not in global_block
        # Resolution, export mode and the audio policy are Renderer inputs, never storyline content.
        assert '"output"' not in body
        assert "audioMode" not in body
        assert "liveTaePreview" not in body

    # The Mixed root keeps the global block without a seed.
    assert '"global": {"prompt": global_prompt or ""}' in common


def test_frontend_serializes_the_seed_contract():
    timeline = _read("web/js/minimax_timeline.js")

    # The Editor default seed is UI state, never storyline content.
    assert "function parseTimeline(raw, totalFrames, fps, defaultSeed = 0)" in timeline
    assert "data.version = data.version || 5" in timeline
    assert "seg.seed = normalizeSeedValue(seg.seed) ?? defaultSeedValue" in timeline
    assert "data.global.seed" not in timeline

    # Every segment materializes its own seed before serializing.
    assert "this._syncSeedState();" in timeline
    assert "for (const seg of this._seedSegments()) {\n            seg.seed = normalizeSeedValue(seg.seed) ?? fallback;" in timeline

    # Seed control is gone from the payload; live preview belongs to the Postprocess node.
    assert "seedMode" not in timeline
    assert "this.timeline.liveTaePreview" not in timeline

    # Toolbar "Change seeds" lives in its own group, so Mixed mode still shows it.
    assert 'data-a="change-seeds"' in timeline
    assert 'class="bd-actions bd-seed-actions"' in timeline
    assert 'data-r="global-seed-row"' not in timeline
    assert 'data-a="change-base-seed"' not in timeline
    assert 'this.globalSeedInput' not in timeline
    assert ".bd-actions:not(.bd-seed-actions), .bd-smart-split-msg" in timeline

    # The seed control is shared by every editing mode and lives in each mode's own
    # head: batch card (t2v/i2v/r2v), fl2v shot row, Mixed card head, panel heads.
    gen = _read("web/js/minimax_gen_timeline.js")
    assert "export function buildSeedControl" in gen
    assert "makeSeedControl(" in timeline
    assert "_refreshSeedControls()" in timeline
    # Every control resolves its segment through the registered entry, not by slicing
    # the key string, so card controls refresh with the right segment.
    assert "entry.panel ? this._seedIndex() : entry.index" in timeline
    # "Change seeds" gives every segment its own seed, not one shared value.
    assert "for (const seg of segments) seg.seed = randomSeedValue()" in timeline
    assert "entry.isDefault ? this.getDefaultSeed() : this.segmentSeed(index)" in timeline
    assert "setDefaultSeed(seed)" in timeline
    assert 'data-r="global-seed-field"' in timeline
    assert 'data-r="seg-seed-field"' in timeline
    assert 'data-r="shot-seed-field"' in _read("web/js/minimax_fl2v.js")
    assert "editor.makeSeedControl(i)" in _read("web/js/minimax_fl2v.js")
    assert "editor.makeSeedControl(index)" in _read("web/js/minimax_image_batch.js")
    assert "appendSeed(head, seg, mutate, tr, ctx)" in _read("web/js/minimax_mixed_native_inputs.mjs")
    assert "seg.seed ?? ctx.defaultSeed ?? 0" in _read("web/js/minimax_mixed_native_inputs.mjs")
    assert "defaultSeed: editor.getDefaultSeed?.() ?? 0" in _read("web/js/minimax_mixed_ui_v2.mjs")


def test_seed_helpers_are_shared_and_stay_json_safe():
    gen = _read("web/js/minimax_gen_timeline.js")
    assert "export function normalizeSeedValue" in gen
    assert "export function randomSeedValue" in gen
    assert "Number.MAX_SAFE_INTEGER" in gen
    assert "2 ** 48" in gen

    # The shared helpers are the single source of truth for the video/batch modes.
    timeline = _read("web/js/minimax_timeline.js")
    assert "normalizeSeedValue,\n    randomSeedValue," in timeline

    # Mixed keeps its module dependency-free, so it mirrors the same contract locally.
    mixed = _read("web/js/minimax_mixed_state.mjs")
    assert "function normalizeSeedValue" in mixed
    assert "seed: normalizeSeedValue(seed)" in mixed
    assert "seg.seed = normalizeSeedValue(seg.seed)" in mixed
    # The normalized Mixed root drops the legacy base seed.
    assert "delete globalBlock.seed;" in mixed


def test_seed_labels_exist_once_in_the_english_table():
    i18n = _read("web/js/minimax_i18n.js")
    for key in (
        "toolbar.changeSeeds",
        "tooltip.changeSeeds",
        "toolbar.changeSeed",
        "tooltip.changeSeed",
        "panel.segmentSeed",
        "panel.seedTooltip",
        "panel.defaultSeed",
        "panel.defaultSeedTooltip",
        "run.detailSeed",
    ):
        assert i18n.count(f'"{key}"') == 1, f"{key} must exist once in the English-only table"

    # There is no seed widget, so there is no widget label for it.
    assert '"widget.seed"' not in i18n

    mixed_i18n = _read("web/js/minimax_mixed_i18n.mjs")
    assert mixed_i18n.count('"mixed.seedTitle"') == 1
    assert "node seed" not in mixed_i18n


def test_no_frontend_file_still_labels_a_seed_widget():
    for path in (
        "web/js/minimax_director_sections.js",
        "web/js/minimax_director_sections_core.mjs",
        "web/js/zz_minimax_director_runtime_fix.js",
    ):
        source = _read(path)
        assert '"seed"' not in source, f"{path} must not label a seed widget"
        assert "seed: \"Seed\"" not in source
        assert "seed: \"seed\"" not in source


def test_boot_keys_match_the_modules_changed_by_the_seed_contract():
    timeline = _read("web/js/minimax_timeline.js")
    assert 'minimax_i18n.js?boot=i18n_en_v7' in timeline
    assert 'minimax_timeline.js?boot=director_ui_recovery_v20' in _read("web/js/minimax_prompt_enhancer.js")

    for path in (
        "web/js/minimax_prompt_mentions.js",
        "web/js/minimax_image_batch.js",
        "web/js/minimax_gen_timeline.js",
        "web/js/minimax_fl2v.js",
        "web/js/tests/minimax_mixed_mode_inputs.test.mjs",
    ):
        assert 'minimax_i18n.js?boot=i18n_en_v7' in _read(path), path

    # Every importer of the shared Mixed state must use the same cache key.
    for path in (
        "web/js/minimax_mixed_native_inputs.mjs",
        "web/js/minimax_mixed_ui_v2.mjs",
        "web/js/minimax_timeline.js",
    ):
        assert 'minimax_mixed_state.mjs?boot=mixed_native_v8' in _read(path), path
    assert 'minimax_mixed_ui_v2.mjs?boot=mixed_native_v11' in _read("web/js/minimax_mixed_ui.mjs")
    assert 'minimax_mixed_native_inputs.mjs?boot=mixed_native_v10' in _read("web/js/minimax_mixed_ui_v2.mjs")
    assert 'minimax_mixed_i18n.mjs?boot=mixed_i18n_en_v4' in _read("web/js/minimax_mixed_ui_v2.mjs")

    for path in ("web/js/minimax_director_sections.js", "web/js/zz_minimax_director_runtime_fix.js"):
        assert 'minimax_director_sections_core.mjs?boot=director_sections_v7' in _read(path), path
