from pathlib import Path


def _read(path: str) -> str:
    return Path(path).read_text(encoding="utf-8")


def test_live_preview_can_be_delivered_by_either_sampler_path():
    # OUTER_SAMPLE is the path that exposes latent_shapes, but a ComfyUI build that installs
    # the wrapper and never calls it must still deliver the step through the plain callback.
    sampling = _read("director/core_sampling.py")
    assert "class _StepPreviewHook" in sampling
    assert "self.wrapper_used = False" in sampling
    assert "self.hook.from_wrapper(step, total_steps, x0, latent_shapes)" in sampling
    assert "hook.from_callback(step, total_steps, x0, None)" in sampling
    assert "if self.wrapper_used:" in sampling
    # The wrapper installer returns one value now, so both branches must agree.
    assert "return model, False" not in sampling


def test_preview_side_channel_reports_its_first_failure():
    # A silent side-channel failure looks like "nothing shows" in the Preview node, so the
    # first one is reported and the rest stay quiet.
    manager = _read("director/preview_manager.py")
    assert "def _warn_once(self, reason: str) -> None:" in manager
    assert 'self._warn_once("decoder produced no frames")' in manager
    assert 'self._warn_once(f"encode or send failed: {exc}")' in manager
    assert 'log.warning("Director preview send skipped: %s", exc)' in _read("director/progress.py")


def test_live_preview_reports_where_it_stopped():
    # Start and first send are logged once, so a run that shows nothing says whether the
    # encoder ran at all; the frontend logs the matching event once in the browser console.
    manager = _read("director/preview_manager.py")
    assert "def _log_once(self, flag: str, level: int, reason: str) -> None:" in manager
    assert '"started for node' in manager
    assert '"first payload sent to node' in manager

    timeline = _read("web/js/minimax_timeline.js")
    assert 'console.info("[BB Director] live preview event"' in timeline


def test_live_payload_is_a_list_of_jpeg_frames():
    # A media element can refuse a stream it cannot demux, while an <img> renders whatever the
    # payload contains, so the live path sends JPEG frames and the UI animates them itself.
    manager = _read("director/preview_manager.py")
    assert "encoded = [_encode_jpeg(frame, quality)[0] for frame in frames]" in manager
    assert '"frames": encoded' in manager
    assert '"media_type": "image/jpeg"' in manager
    assert 'frames=payload.get("frames") or []' in manager
    # No video container is produced for the live path any more.
    assert "_encode_nvenc" not in manager
    assert "_encode_animated_webp" not in manager
    assert "video/mp4" not in manager

    progress = _read("director/progress.py")
    assert 'payload["frames"] = frames' in progress
    assert "poster_b64" not in progress


def test_live_card_animates_the_frames_it_receives():
    # The animation is a timer on the img src, so a payload with several frames always animates
    # and a payload with one frame simply shows it; there is no demuxer step that can fail quietly.
    output = _read("web/js/minimax_output_ui.mjs")
    assert "const armLiveAnimation = () => {" in output
    assert "liveFrameTimer = setTimeout(" in output
    assert "clearLiveFrameTimer();" in output
    assert "clearLiveFrameUrls();" in output
    assert "Array.isArray(item.frames)" in output
    assert "liveFrameUrls.length > 1" in output
    # No media element in the live card.
    assert "data-live-video" not in output
    assert "liveVideo" not in output
    # The frames are put on the element as blob URLs, which a media-src content policy does not
    # block, and the encoder sends a full data: URL that has to be unpacked first.
    assert "URL.createObjectURL(" in output
    assert "URL.revokeObjectURL(url)" in output
    assert 'if (b64.startsWith("data:")) {' in output

    timeline = _read("web/js/minimax_timeline.js")
    assert "minimax_output_ui.mjs?boot=live_results_v10" in timeline


def test_remounted_panel_replays_the_last_payload():
    # The DOM widget can be rebuilt and a fresh panel instance starts empty, so the last
    # payload is kept on the node and replayed onto the new panel.
    timeline = _read("web/js/minimax_timeline.js")
    assert "entry.node._minimaxLastPreview = detail;" in timeline
    assert "if (node._minimaxLastPreview) ui?.consumePreview?.(node._minimaxLastPreview);" in timeline


def test_preview_panel_is_one_root_with_one_tab_bar():
    # The Preview node shows one panel: the settings card at the top, one tab bar with the four
    # options, the section the selected tab belongs to, then the run status, the pipeline status
    # and the report at the bottom.
    output = _read("web/js/minimax_output_ui.mjs")
    assert 'data-preview-settings-card' in output
    assert 'data-output-tabs' in output
    for tab in ("generation", "global_refine", "segment", "multi"):
        assert f'data-tab="{tab}"' in output
    assert 'data-live-section' in output
    assert 'data-results-section' in output
    assert 'const LIVE_TABS = ["generation", "global_refine"];' in output
    assert 'const RESULT_TABS = ["segment", "multi"];' in output
    # The two former tab groups are gone: one bar selects the section.
    assert "data-live-tab" not in output
    assert "data-result-tab" not in output
    # The run status, the pipeline status and the report belong to the panel root, not to a part.
    assert "root.querySelector(\n                '[data-r=\"run-status\"]'," in output
    assert 'root.querySelector("[data-pipeline-status]")' in output
    # The results section keeps the class the refine-result select attaches to.
    assert 'class="mmx-output-section mmx-results-output"' in output

    # The settings widgets are hidden in the node body because the panel card shows them.
    classes = _read("web/js/minimax_director_classes.mjs")
    assert '"enabled",\n        "preview_frames",\n        "preview_fps",\n        "max_resolution",\n        "jpeg_quality",\n        "preview_every",' in classes
    assert 'combined: Object.freeze(["generation", "postprocess", "live"]),' in classes

    outputs = _read("web/js/minimax_director_outputs.js")
    assert "root.closest(\".mmx-output\") || root" in outputs
    assert '[data-tab].active' in outputs
    assert "data-result-tab" not in outputs
