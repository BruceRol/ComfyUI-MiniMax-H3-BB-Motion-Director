# Portions derived from ComfyUI_MiniMaxH3_Director
# Copyright AIMixer and contributors
# Originally licensed under Apache License 2.0
# Modified for MiniMax H3 Motion Director, 2026-08-09
# This derivative project is distributed under GPL-3.0.
# See NOTICE and LICENSES/Apache-2.0-AIMixer.txt.

"""MiniMax H3 Motion Director Renderer — executes the Editor's storyline JSON.

The Renderer owns execution and everything the run decides: the model connections, the
Rendering group (canvas, FPS, CFG), the Output group (subdirectory, export mode, pixel
format, CRF), Performance and Cross-Segment Continuity, plus the optional Postprocess /
Preview links. It has no settings button and no Results part; the report is printed to
the console.

Input order: storyline, models, Rendering group, Output group, Performance, Continuity,
then the optional Postprocess and Preview payloads. Width and height are snapped to the
32-px H3 canvas, and the frame rate comes from the Rendering group, never from the
storyline JSON. The Editor's hidden task_type / total_frames widgets are not part of this
node: the Renderer reads them from the JSON.
"""

from __future__ import annotations

import os
import time

from ..director.execution_report import fmt_seconds
from ..director.executor_core import execute_director_plan_core
from ..director.postprocess_config import normalize_postprocess_config
from ..director.progress import (
    report_director_audio_preview,
    report_director_complete,
    report_director_report,
)
from ..lib.image_prep import H3_SPATIAL_STRIDE, resolve_h3_canvas
from .director_common import (
    POSTPROCESS_TYPE,
    PREVIEW_TYPE,
    renderer_render_inputs,
    director_model_inputs,
    director_perf_inputs,
    finalize_director_report,
    prepare_director_plan,
    renderer_continuity_inputs,
    renderer_output_inputs,
    storyline_input,
    storyline_settings,
)

_CATEGORY = "MiniMaxH3"


def _payload(value) -> dict:
    """A Director custom-type link carries a plain dict; an unconnected input is None."""
    return value if isinstance(value, dict) else {}


class BB_MiniMaxH3MotionDirectorRenderer:
    """Multi-segment execution of the Editor's storyline, one h264 MP4 per clip."""

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                **storyline_input(),
                **director_model_inputs(),
                **renderer_render_inputs(),
                **renderer_output_inputs(),
                **director_perf_inputs(),
                **renderer_continuity_inputs(),
            },
            "optional": {
                "postprocess": (
                    POSTPROCESS_TYPE,
                    {
                        "tooltip": (
                            "Optional BB_MM_H3_POSTPROCESS link. Unconnected means "
                            "Global Refine is OFF and the refine pass follows the "
                            "shared model / sampler / sigmas connections."
                        )
                    },
                ),
                "preview": (
                    PREVIEW_TYPE,
                    {
                        "tooltip": (
                            "Optional BB_MM_H3_PREVIEW link. Unconnected means no live "
                            "display; execution is unaffected. The payload carries the "
                            "Preview node's own id, which is the node the progress events "
                            "must reach because it owns the output UI."
                        )
                    },
                ),
            },
            "hidden": {
                "unique_id": "UNIQUE_ID",
            },
        }

    @classmethod
    def VALIDATE_INPUTS(cls, input_types=None, **_kwargs):
        if input_types is not None:
            expected = {
                "model": "MODEL",
                "video_vae": "VAE",
                "audio_vae": "VAE",
                "clip": "CLIP",
                "sampler": "SAMPLER",
                "sigmas": "SIGMAS",
                "postprocess": POSTPROCESS_TYPE,
                "preview": PREVIEW_TYPE,
            }
            for name, want in expected.items():
                got = input_types.get(name)
                if got is not None and got != want:
                    return f"{name}: expected {want}, linked node returns {got}."
        return True

    OUTPUT_NODE = True
    RETURN_TYPES = ()
    RETURN_NAMES = ()
    OUTPUT_IS_LIST = ()
    FUNCTION = "execute"
    CATEGORY = _CATEGORY
    DESCRIPTION = (
        "MiniMax H3 Motion Director Renderer: executes the Editor's storyline JSON with "
        "the official MiniMax H3 pipeline. Motion Context, MiniMaxH3ImageToVideo / "
        "ReferenceToVideo conditioning, external SAMPLER+SIGMAS (required), and "
        "LTXVSeparateAVLatent decode. The Rendering group is the canvas width and height "
        "(rounded to the 32-px H3 grid), FPS and CFG; the Output group is the "
        "subdirectory, export mode, pixel format, CRF and the audio policy. Latent Scale "
        "Lock matches only the Motion Context video-latent tail std to the chain baseline. "
        "Writes one "
        "h264 MP4 per clip under the output folder and concatenates "
        "them into full_video.mp4 in Export all mode. Postprocess and Preview are "
        "optional links; unconnected means OFF."
    )

    def execute(
        self,
        storyline,
        model,
        video_vae,
        audio_vae,
        clip,
        sampler,
        sigmas,
        width=864,
        height=480,
        fps=24.0,
        cfg=1.0,
        dirname_prefix="",
        export_mode="all",
        pix_fmt="yuv420p",
        crf=23,
        audio_mode="generate",
        clear_vram_between_segments=True,
        low_ram=True,
        motion_context_enabled=True,
        context_length=22,
        source_overlap_frames=5,
        audio_context_enabled=True,
        color_reanchor_enabled=False,
        pin_renorm_enabled=False,
        postprocess=None,
        preview=None,
        unique_id=None,
        prompt=None,
        extra_pnginfo=None,
        **kwargs,
    ):
        del kwargs, prompt, extra_pnginfo
        run_started = time.perf_counter()

        postprocess_payload = _payload(postprocess)
        preview_payload = _payload(preview)

        config = normalize_postprocess_config(postprocess_payload.get("config") or {})
        if preview_payload:
            config["preview"] = normalize_postprocess_config(
                {"preview": preview_payload.get("config") or {}}
            )["preview"]
        else:
            # Unconnected Preview node: nothing displays the frames, so do not encode them.
            config["preview"]["enabled"] = False

        models = postprocess_payload.get("models") or {}

        # The output UI (run status, report, live preview) is owned by exactly one node:
        # the linked Preview node when there is one, otherwise this node. The progress and
        # report events are keyed by that node's id, so they reach the UI that shows them.
        display_node_id = str(preview_payload.get("node_id") or "") or str(unique_id or "")

        canvas_width, canvas_height = resolve_h3_canvas(width, height, stride=H3_SPATIAL_STRIDE)
        try:
            frame_rate = float(fps) or 24.0
        except (TypeError, ValueError):
            frame_rate = 24.0
        settings = storyline_settings(storyline, frame_rate=frame_rate)
        plan = prepare_director_plan(
            timeline_data=str(storyline or ""),
            task_type=settings["task_type"],
            global_prompt=settings["global_prompt"],
            total_frames=settings["total_frames"],
            frame_rate=frame_rate,
            width=canvas_width,
            height=canvas_height,
            ref_max_size=max(canvas_width, canvas_height),
            unique_id=display_node_id,
            motion_context_enabled=motion_context_enabled,
            export_mode=export_mode,
            # Fixed canvas only: the Output group is the single source of resolution, so
            # the long-edge mode is gone and ref_max_size is derived from it.
            resolution_mode="fixed",
            continuity_enabled=motion_context_enabled,
            continuity_overlap_frames=source_overlap_frames,
            audio_mode=audio_mode,
        )

        if bool(getattr(plan, "mixed_mode", False)):
            source_overlap_frames = 0
            # Mixed boundary toggles are per-link requests. The visible node-level
            # Motion/Audio Context switches remain the user-controlled global masters;
            # executor_core combines master AND ContextLink for the actual handoff.

        stream, segment_outputs, segment_audios, report = execute_director_plan_core(
            plan,
            node_id=display_node_id,
            model=model,
            vae=video_vae,
            audio_vae=audio_vae,
            clip=clip,
            cfg=cfg,
            external_sampler=sampler,
            external_sigmas=sigmas,
            refine_model=models.get("refine_model"),
            refine_sampler=models.get("refine_sampler"),
            refine_sigmas=models.get("refine_sigmas"),
            motion_context_enabled=motion_context_enabled,
            context_length=context_length,
            source_overlap_frames=source_overlap_frames,
            audio_context_enabled=audio_context_enabled,
            color_reanchor_enabled=color_reanchor_enabled,
            pin_renorm_enabled=pin_renorm_enabled,
            clear_vram_between_segments=clear_vram_between_segments,
            low_ram=low_ram,
            postprocess_config=config,
            dirname_prefix=dirname_prefix,
            pix_fmt=pix_fmt,
            crf=crf,
        )

        progress_total = max(
            1,
            len(plan.run_indices) if plan.run_indices is not None else len(plan.segments),
        )
        report = finalize_director_report(
            plan,
            report,
            clip_count=int(getattr(stream, "clip_count", len(segment_outputs))),
            extra_lines=[f"End-to-end Total: {fmt_seconds(time.perf_counter() - run_started)}"],
        )
        print(report)

        # In "Export all" the clips are removed after a successful merge, so only the
        # files still on disk are reported here (full_video.mp4 is printed by the merge).
        for path in stream.paths():
            if path and os.path.isfile(path):
                print(f"[BB Clip] {path}")

        report_director_report(display_node_id, report)
        report_director_audio_preview(display_node_id, segment_audios)
        report_director_complete(display_node_id, progress_total)
        return {"ui": {"report": [report]}, "result": ()}
