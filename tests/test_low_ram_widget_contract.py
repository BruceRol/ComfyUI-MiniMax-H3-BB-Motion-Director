from pathlib import Path


def test_low_ram_is_a_performance_widget_on_both_sides():
    common = Path("nodes/director_common.py").read_text(encoding="utf-8")

    perf = common.split("def director_perf_inputs", 1)[1]
    assert '"low_ram"' in perf
    assert '"default": True' in perf.split('"low_ram"', 1)[1][:200]

    # The Renderer accepts it as a plain widget and hands it to the executor core, which
    # is the only place the retention policy is resolved.
    renderer = Path("nodes/director_renderer.py").read_text(encoding="utf-8")
    assert "low_ram=True," in renderer
    assert "low_ram=low_ram," in renderer


def test_low_ram_is_wired_in_the_frontend_performance_group():
    timeline = Path("web/js/minimax_timeline.js").read_text(encoding="utf-8")
    sections = Path("web/js/minimax_director_sections.js").read_text(encoding="utf-8")
    runtime_fix = Path("web/js/zz_minimax_director_runtime_fix.js").read_text(encoding="utf-8")
    i18n = Path("web/js/minimax_i18n.js").read_text(encoding="utf-8")

    assert 'const PERF_WIDGET_ORDER = ["bd_grp_perf", "clear_vram_between_segments", "low_ram"]' in timeline
    assert 'low_ram: "widget.lowRam"' in timeline
    assert 'low_ram: "widget.tooltip.lowRam"' in timeline

    # Label + section frame, and the runtime-fix label source.
    assert '"low_ram",' in sections.split("FIXED_LABEL_WIDGETS", 1)[1].split("]);", 1)[0]
    classes = Path("web/js/minimax_director_classes.mjs").read_text(encoding="utf-8")
    perf_block = classes.split("bd_grp_perf: Object.freeze([", 1)[1].split("]", 1)[0]
    assert '"low_ram"' in perf_block
    output_block = classes.split("bd_grp_output: Object.freeze([", 1)[1].split("]", 1)[0]
    assert '"audio_mode"' in output_block
    assert 'directorSectionsForNode(node)' in sections
    assert 'low_ram: "low_ram"' in runtime_fix

    for key in ("widget.lowRam", "widget.tooltip.lowRam"):
        assert i18n.count(f'"{key}"') == 1, f"{key} must exist once in the English-only table"


def test_group_header_positions_match_the_renderer_widget_order():
    # Seeds are storyline content, so there is no seed widget at all. The audio policy lives
    # in the Output group, so the Performance and Motion Context headers sit after it.
    # The per-kind layout table lives in the classes module; the sampling UI reads it
    # through the resolver instead of keeping its own copy. Only the Renderer has group
    # headers, so it is the only kind with positions to check.
    classes = Path("web/js/minimax_director_classes.mjs").read_text(encoding="utf-8")
    layout = classes.split("DIRECTOR_GROUP_WIDGET_LAYOUT_BY_KIND", 1)[1].split("});", 1)[0]
    for expected in ('[1, "Rendering"]', '[6, "Output"]', '[12, "Performance"]', '[15, "Motion Context"]'):
        assert expected in layout
    sampling = Path("web/js/minimax_sampling_ui.js").read_text(encoding="utf-8")
    assert "directorGroupWidgetLayoutForNode(node)" in sampling
