from pathlib import Path

CLASS_NAMES = {
    "editor": "BB_MiniMaxH3MotionDirectorEditor",
    "renderer": "BB_MiniMaxH3MotionDirectorRenderer",
    "postprocess": "BB_MiniMaxH3MotionDirectorPostprocess",
    "preview": "BB_MiniMaxH3MotionDirectorPreview",
}

POSTPROCESS_TYPE = "BB_MM_H3_POSTPROCESS"
PREVIEW_TYPE = "BB_MM_H3_PREVIEW"


def _read(path: str) -> str:
    return Path(path).read_text(encoding="utf-8")


def test_frontend_kind_table_matches_the_python_class_names():
    classes = _read("web/js/minimax_director_classes.mjs")
    block = classes.split("DIRECTOR_CLASSES = Object.freeze({", 1)[1].split("});", 1)[0]
    for kind, name in CLASS_NAMES.items():
        assert f'{kind}: "{name}"' in block

    init = _read("__init__.py")
    for name in CLASS_NAMES.values():
        assert f'"{name}"' in init


def test_split_nodes_are_registered_with_display_names():
    # The plain-file probe branch defines empty mappings, so read the package branch.
    init = _read("__init__.py").split("else:", 1)[1]
    mappings = init.split("NODE_CLASS_MAPPINGS = {", 1)[1].split("}", 1)[0]
    display = init.split("NODE_DISPLAY_NAME_MAPPINGS = {", 1)[1].split("}", 1)[0]

    for name in CLASS_NAMES.values():
        assert f'"{name}": ' in mappings
        assert f'"{name}": "BB MiniMax H3 Motion Director' in display

    # The four split nodes are imported from their own module files.
    for module in ("director_editor", "director_renderer", "director_postprocess", "director_preview"):
        assert f"from .nodes.{module} import " in init


def test_editor_outputs_the_storyline_json_and_executes_nothing():
    editor = _read("nodes/director_editor.py")

    assert 'RETURN_TYPES = ("STRING",)' in editor
    assert 'RETURN_NAMES = ("storyline",)' in editor
    assert "OUTPUT_NODE = False" in editor
    assert "storyline_input()" in editor
    assert "editor_storyline_ui_inputs()" in editor

    # ComfyUI passes every declared input as a keyword argument, so the function must accept
    # the hidden Generation widgets even though only the JSON is returned.
    assert 'def storyline(self, storyline: str = "", task_type: str = "", total_frames: int = 0)' in editor

    # Storyline content only: the Editor has no input for anything the Renderer owns.
    inputs = editor.split("def INPUT_TYPES", 1)[1].split("\n\n", 1)[0]
    for name in ("seed", "export_mode", "resolution_mode", "postprocess_config", "low_ram"):
        assert name not in inputs


def test_renderer_is_an_output_node_with_no_public_outputs():
    renderer = _read("nodes/director_renderer.py")

    assert "OUTPUT_NODE = True" in renderer
    assert "RETURN_TYPES = ()" in renderer
    assert "RETURN_NAMES = ()" in renderer

    required = renderer.split('"required": {', 1)[1].split("},", 1)[0]
    order = [
        "storyline_input()",
        "director_model_inputs()",
        "renderer_render_inputs()",
        "renderer_output_inputs()",
        "director_perf_inputs()",
        "renderer_continuity_inputs()",
    ]
    position = -1
    for part in order:
        found = required.index(part)
        assert found > position, f"{part} must come after the previous input group"
        position = found

    optional = renderer.split('"optional": {', 1)[1]
    assert f'"{POSTPROCESS_TYPE}"' in _read("nodes/director_common.py")
    assert f'"{PREVIEW_TYPE}"' in _read("nodes/director_common.py")
    assert '"postprocess": (' in optional and "POSTPROCESS_TYPE," in optional
    assert '"preview": (' in optional and "PREVIEW_TYPE," in optional

    # The Renderer has no settings button and no Results part, and no sampling, advanced or
    # experimental group: its widgets are the whole UI. Latent Scale Lock is a Motion Context
    # widget, so it is part of the Renderer contract and reaches the executor core.
    for name in ("bd_grp_sample", "bd_grp_experimental", "bd_grp_advanced"):
        assert name not in renderer

    common = _read("nodes/director_common.py")
    motion = common.split("def renderer_continuity_inputs", 1)[1].split(
        "def preview_settings_inputs", 1
    )[0]
    assert '"pin_renorm_enabled": (' in motion
    assert "pin_renorm_enabled=False," in renderer
    assert "pin_renorm_enabled=pin_renorm_enabled," in renderer

    # The Editor's hidden storyline widgets are not Renderer inputs: the Renderer reads
    # task_type and total_frames from the JSON it receives.
    for name in ("task_type", "total_frames"):
        assert f'"{name}"' not in required

    # Rendering group (canvas, FPS, CFG) then Output group (subdirectory, writer settings).
    assert '"bd_grp_render": ("BDGROUP", {"default": "Rendering"})' in _read("nodes/director_common.py")


def test_custom_types_are_shared_and_consumed_as_plain_payloads():
    common = _read("nodes/director_common.py")
    assert f'POSTPROCESS_TYPE = "{POSTPROCESS_TYPE}"' in common
    assert f'PREVIEW_TYPE = "{PREVIEW_TYPE}"' in common

    postprocess = _read("nodes/director_postprocess.py")
    assert "RETURN_TYPES = (POSTPROCESS_TYPE,)" in postprocess
    assert '"config": config' in postprocess and '"models": models' in postprocess

    preview = _read("nodes/director_preview.py")
    assert "RETURN_TYPES = (PREVIEW_TYPE,)" in preview
    # The payload carries its own node id: the executor keys the preview events by it.
    assert '"node_id": str(unique_id or "")' in preview
    assert '"UNIQUE_ID"' in preview

    renderer = _read("nodes/director_renderer.py")
    assert "def _payload(value) -> dict:" in renderer
    assert 'display_node_id = str(preview_payload.get("node_id") or "") or str(unique_id or "")' in renderer


def test_refine_trio_rule_lives_on_the_postprocess_node():
    postprocess = _read("nodes/director_postprocess.py")
    common = _read("nodes/director_common.py")

    assert "def VALIDATE_INPUTS(cls, input_types=None, **_kwargs):" in postprocess
    assert "Refine sampling must be connected as a complete trio" in postprocess
    assert "postprocess_model_inputs()" in postprocess
    assert 'model_name_combo("upscale_models")' in common
    assert 'model_name_combo("latent_upscale_models")' in common
    # The name combos are authoritative over the panel's stored names.
    assert 'config["global_refine"]["upscale_model"]' in postprocess
    assert 'config["global_refine"]["latent_upscale_model"]' in postprocess


def test_output_settings_are_renderer_widgets_not_storyline_json():
    common = _read("nodes/director_common.py")
    assert 'EXPORT_MODES = ["all", "segments"]' in common
    assert 'AUDIO_MODES = ["generate", "source", "mute"]' in common
    assert '"export_mode"' in common
    assert '"audio_mode"' in common

    # The long-edge mode is gone: the Renderer always uses the fixed canvas, so
    # resolution_mode is neither a widget nor storyline JSON, and ref_max_size is derived
    # from the snapped width and height at execution time.
    assert "RESOLUTION_MODES" not in common
    for func in ("renderer_render_inputs", "renderer_output_inputs"):
        block = common.split(f"def {func}", 1)[1].split("\n\n\n", 1)[0]
        for name in ("resolution_mode", "ref_max_size", "frame_rate"):
            assert f'"{name}"' not in block, f"{func}: {name}"

    renderer = _read("nodes/director_renderer.py")
    assert "export_mode=export_mode," in renderer
    assert 'resolution_mode="fixed"' in renderer
    assert "ref_max_size=max(canvas_width, canvas_height)" in renderer

    # Storyline v5 carries no output block; the plan builder reads the JSON only as a
    # legacy-workflow fallback.
    storyline = common.split("def default_timeline_json", 1)[1].split("\n\n\n", 1)[0]
    assert '"output"' not in storyline
    assert "storyline_settings(" in renderer


def test_renderer_widget_order_matches_the_frontend_group_layout():
    # The frontend repair path stores the persisted position of each group header, so the
    # Renderer's widget order and the classes-module table must agree. Connections are
    # slots, not widgets, so they are not counted.
    import ast

    tree = ast.parse(_read("nodes/director_common.py"))
    keys = {}
    for func in [n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef)]:
        for node in ast.walk(func):
            if isinstance(node, ast.Dict):
                names = [k.value for k in node.keys if isinstance(k, ast.Constant) and isinstance(k.value, str)]
                if names:
                    keys[func.name] = names
                    break

    order = (
        keys["storyline_input"]
        + keys["renderer_render_inputs"]
        + keys["renderer_output_inputs"]
        + keys["director_perf_inputs"]
        + keys["renderer_continuity_inputs"]
    )
    # The Rendering group is the canvas, FPS and CFG; the Output group is the subdirectory
    # and the writer settings.
    assert keys["renderer_render_inputs"] == ["bd_grp_render", "width", "height", "fps", "cfg"]
    assert keys["renderer_output_inputs"] == [
        "bd_grp_output", "dirname_prefix", "export_mode", "pix_fmt", "crf", "audio_mode",
    ]

    classes = _read("web/js/minimax_director_classes.mjs")
    block = classes.split("DIRECTOR_GROUP_WIDGET_LAYOUT_BY_KIND = Object.freeze({", 1)[1]
    renderer_block = block.split("renderer: Object.freeze([", 1)[1].split("]),", 1)[0]
    entries = [
        (int(line.split(",")[0].strip().lstrip("[")), line.split(",")[1].strip().rstrip("],").strip('"'))
        for line in renderer_block.splitlines()
        if line.strip().startswith("[")
    ]
    assert entries, "the Renderer must have a persisted group layout"

    label_to_header = {
        "Rendering": "bd_grp_render",
        "Output": "bd_grp_output",
        "Performance": "bd_grp_perf",
        "Motion Context": "bd_grp_motion",
    }
    for index, label in entries:
        header = label_to_header[label]
        assert order[index] == header, f"position {index} is {order[index]}, expected {header}"


def test_preview_settings_are_bounded_like_the_postprocess_preview_block():
    common = _read("nodes/director_common.py")
    preview = _read("nodes/director_preview.py")

    assert "normalize_postprocess_config(" in preview
    widget_block = common.split("def preview_settings_inputs", 1)[1].split("\n\n\n", 1)[0]
    build_block = preview.split("def build", 1)[1].split("\n\n\n", 1)[0]
    for name in ("enabled", "preview_frames", "preview_fps", "max_resolution", "jpeg_quality", "preview_every"):
        assert f'"{name}"' in widget_block
        assert f'"{name}"' in build_block
