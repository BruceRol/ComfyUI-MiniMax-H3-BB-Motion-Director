from director.postprocess_config import (
    POSTPROCESS_CONFIG_VERSION,
    normalize_postprocess_config,
    postprocess_config_identity,
    resolve_output_target,
    resolve_upscale_target,
)


def test_postprocess_config_version_is_v10_and_face_refine_is_gone():
    assert POSTPROCESS_CONFIG_VERSION == 10
    normalized = normalize_postprocess_config(
        {
            "version": 9,
            "face_refine": {"enabled": True, "mask_mode": "sam", "sam_model": "sam2_t.pt"},
            "global_refine": {"result_previews_enabled": True},
        }
    )
    assert normalized["version"] == 10
    assert "face_refine" not in normalized
    assert normalized["global_refine"]["result_previews_enabled"] is True


def test_result_preview_does_not_change_config_identity():
    base = {
        "version": 9,
        "global_refine": {"enabled": True, "result_previews_enabled": False},
    }
    preview = {
        **base,
        "global_refine": {"enabled": True, "result_previews_enabled": True},
    }
    changed_refine = {
        **base,
        "global_refine": {"enabled": True, "result_previews_enabled": False, "denoise": 0.55},
    }
    assert postprocess_config_identity(base) == postprocess_config_identity(preview)
    assert postprocess_config_identity(base) != postprocess_config_identity(changed_refine)


def test_output_size_is_exact_and_render_canvas_ceils_to_32():
    custom = normalize_postprocess_config(
        {
            "global_refine": {
                "enabled": True,
                "mode": "upscale",
                "resolution_mode": "custom",
                "width": 1280,
                "height": 720,
            }
        }
    )["global_refine"]
    assert (custom["width"], custom["height"]) == (1280, 720)
    assert resolve_upscale_target(custom, 864, 480) == (1280, 736)
    assert resolve_output_target(custom, 864, 480) == (1280, 720)

    for width, height in ((1280, 720), (1720, 1000), (864, 480)):
        custom = normalize_postprocess_config(
            {
                "global_refine": {
                    "enabled": True,
                    "mode": "upscale",
                    "resolution_mode": "custom",
                    "width": width,
                    "height": height,
                }
            }
        )["global_refine"]
        render = resolve_upscale_target(custom, 864, 480)
        output = resolve_output_target(custom, 864, 480)
        assert output == (width, height)
        assert render[0] >= output[0] and render[1] >= output[1]

    follow = normalize_postprocess_config({"global_refine": {"enabled": True}})["global_refine"]
    assert resolve_upscale_target(follow, 864, 480) == (864, 480)
    assert resolve_output_target(follow, 864, 480) == (864, 480)
