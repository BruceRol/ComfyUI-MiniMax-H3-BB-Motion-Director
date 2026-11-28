# Portions derived from ComfyUI_MiniMaxH3_Director
# Copyright AIMixer and contributors
# Originally licensed under Apache License 2.0
# Modified for MiniMax H3 Motion Director, 2026-08-09
# This derivative project is distributed under GPL-3.0.
# See NOTICE and LICENSES/Apache-2.0-AIMixer.txt.

"""Shared helpers for the MiniMax H3 Motion Director timeline node."""

from __future__ import annotations

import json
import logging
import random

from ..director.execution_report import append_report_section_lines
from ..director.plan import build_director_plan, count_all_timeline_segments, count_timeline_segments, plan_summary
from ..director.progress import report_director_planning
from ..lib.task_prompts import resolve_task_key, task_type_combo_options

log = logging.getLogger("ComfyUI-MiniMax-H3-Motion-Director")

# Storyline seeds are storyline content owned by the Editor UI: one fixed value per
# segment, no base seed. Values stay below 2**53 so the JSON round-trips exactly
# through a JS Number, matching web/js/minimax_gen_timeline.js.
SEED_MAX = 2**53 - 1


def random_seed_value() -> int:
    return random.SystemRandom().randrange(2**48)


def timeline_required_inputs() -> dict:
    """Timeline + prompt widgets shared by Director nodes."""
    combo_options, combo_meta = task_type_combo_options()
    return {
        "task_type": (combo_options, combo_meta),
        "global_prompt": (
            "STRING",
            {
                "default": "",
                "multiline": True,
                "tooltip": "Synced from in-node UI (global mode).",
            },
        ),
        "bd_grp_sample": ("BDGROUP", {"default": "Sampling settings"}),
        "cfg": (
            "FLOAT",
            {"default": 1.0, "min": 0.0, "max": 30.0, "step": 0.01, "tooltip": "CFG for KSampler."},
        ),
        "frame_rate": (
            "FLOAT",
            {"default": 24.0, "min": 1.0, "max": 240.0, "step": 0.01, "tooltip": "Timeline / output FPS (H3 trained at 24)."},
        ),
        "width": ("INT", {"default": 864, "min": 32, "max": 8192, "step": 32}),
        "height": ("INT", {"default": 480, "min": 32, "max": 8192, "step": 32}),
        "ref_max_size": ("INT", {"default": 864, "min": 32, "max": 8192, "step": 32}),
        "total_frames": (
            "INT",
            {
                "default": 124,
                "min": 5,
                "max": 100000,
                "tooltip": "Timeline total frames (fl2v = sum of shots). Per-shot generation still capped near 512.",
            },
        ),
        "timeline_data": (
            "STRING",
            {"default": "", "multiline": True, "tooltip": "Internal — video, segments, refs (populated by UI)."},
        ),
    }


def director_perf_inputs() -> dict:
    """Performance widgets shared by Director nodes."""
    return {
        "bd_grp_perf": ("BDGROUP", {"default": "Performance"}),
        "clear_vram_between_segments": (
            "BOOLEAN",
            {
                "default": True,
                "tooltip": "Clear VRAM between segments: unload the model and empty the CUDA cache after each segment.",
            },
        ),
        "low_ram": (
            "BOOLEAN",
            {
                "default": True,
                "tooltip": (
                    "Low RAM retention. ON writes each clip as soon as it is final and "
                    "keeps only the head/tail continuity windows in RAM. OFF keeps every "
                    "exported chunk in RAM until the merge. Motion Context behaviour is "
                    "identical in both modes and no cache files are written."
                ),
            },
        ),
    }


def director_output_inputs() -> dict:
    """Per-clip h264 MP4 output widgets shared by Director nodes."""
    return {
        "bd_grp_output": ("BDGROUP", {"default": "Output"}),
        "dirname_prefix": (
            "STRING",
            {
                "default": "MiniMaxH3_BB",
                "multiline": False,
                "tooltip": "Output subdirectory (under the ComfyUI output folder). Each clip is written as clip-XXX.mp4, numbered from 1 to match the editor.",
            },
        ),
        "pix_fmt": (
            ["yuv420p", "yuv422p", "yuv444p"],
            {
                "default": "yuv420p",
                "tooltip": "h264 pixel format. yuv420p has the best compatibility.",
            },
        ),
        "crf": (
            "INT",
            {
                "default": 23,
                "min": 0,
                "max": 51,
                "tooltip": "h264 quality (CRF). Lower is higher quality and larger files.",
            },
        ),
    }


def default_timeline_json(
    *,
    task_type: str,
    global_prompt: str,
    total_frames: int,
    default_seed: int | None = None,
) -> str:
    """Storyline v5.

    Storyline content only: timeline, segments, media references (filename), run
    selection and the per-segment fixed seeds. There is no base seed: every segment
    carries its own seed, written by the Editor. Resolution, frame rate, export mode,
    performance, preview and post-processing settings are node inputs on the Renderer,
    never JSON.
    """
    seed_value = random_seed_value() if default_seed is None else int(default_seed)
    return json.dumps(
        {
            "version": 5,
            "timelineMode": "video",
            "editMode": "global",
            "totalFrames": total_frames,
            "runSelectEnabled": False,
            "runSelection": [],
            "global": {
                "taskType": task_type,
                "prompt": global_prompt,
                "audioMode": "generate",
                "refs": [],
                "refAudios": [],
                "refVideos": [],
                "referenceVideo": {},
                "continuousReference": False,
            },
            "videoClips": [],
            "video": {
                "fileName": "",
                "videoFile": "",
                "subfolder": "",
                "type": "input",
                "frames": [],
                "frameMap": [],
            },
            "segments": [
                {
                    "id": "s0",
                    "start": 0,
                    "length": total_frames,
                    "prompt": "",
                    "taskType": "",
                    "seed": seed_value,
                    "refs": [],
                    "refAudios": [],
                    "refVideos": [],
                    "referenceVideo": {},
                }
            ],
        },
        ensure_ascii=False,
    )


def _default_mixed_timeline_json(
    *,
    global_prompt: str,
    default_seed: int | None = None,
) -> str:
    """Create a valid root Mixed project when the user switches mode before editing cards."""
    seed_value = random_seed_value() if default_seed is None else int(default_seed)
    return json.dumps(
        {
            "version": 5,
            "timelineMode": "mixed",
            "runSelectEnabled": False,
            "runSelection": [],
            "global": {"prompt": global_prompt or "", "audioMode": "generate"},
            "segments": [
                {
                    "id": "seg_1",
                    "mode": "t2v",
                    "prompt": global_prompt or "",
                    "duration": 5.0,
                    "seed": seed_value,
                    "inputs": {"resultRefs": [], "identityPictures": []},
                    "continuity": {"visual": False, "audio": False},
                }
            ],
        },
        ensure_ascii=False,
    )


def prepare_director_plan(
    *,
    timeline_data: str,
    task_type: str,
    global_prompt: str,
    total_frames: int,
    frame_rate: float,
    width: int,
    height: int,
    ref_max_size: int,
    unique_id: str | None,
    motion_context_enabled: bool = True,
    export_mode: str | None = None,
    resolution_mode: str | None = None,
    continuity_enabled: bool | None = None,
    continuity_overlap_frames: int | None = None,
):
    from ..director.mixed_plan import build_mixed_director_plan, is_mixed_timeline

    task_key_requested = resolve_task_key(task_type)
    if not timeline_data or not timeline_data.strip():
        if task_key_requested == "mixed":
            timeline_data = _default_mixed_timeline_json(
                global_prompt=global_prompt,
            )
        else:
            timeline_data = default_timeline_json(
                task_type=task_type,
                global_prompt=global_prompt,
                total_frames=total_frames,
            )

    try:
        timeline_obj = json.loads(timeline_data)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Invalid timeline_data JSON: {exc}") from exc

    if is_mixed_timeline(timeline_obj, task_key_requested):
        plan = build_mixed_director_plan(
            timeline_obj,
            global_task_type=task_type,
            global_prompt=global_prompt,
            total_frames=total_frames,
            frame_rate=frame_rate,
            width=width,
            height=height,
            ref_max_size=ref_max_size,
            export_mode=export_mode,
            resolution_mode=resolution_mode,
            continuity_enabled=continuity_enabled,
            continuity_overlap_frames=continuity_overlap_frames,
        )
        runnable = len(plan.run_indices) if plan.run_indices is not None else len(plan.segments)
        report_director_planning(
            unique_id,
            runnable,
            timeline_segment_total=len(plan.segments),
        )
        log.info("MiniMax H3 Motion Director: Mixed | %s", plan_summary(plan).replace("\n", " | "))
        return plan

    report_director_planning(
        unique_id,
        count_timeline_segments(timeline_data),
        timeline_segment_total=count_all_timeline_segments(timeline_data),
    )

    plan = build_director_plan(
        timeline_data,
        global_task_type=task_type,
        global_prompt=global_prompt,
        total_frames=total_frames,
        frame_rate=frame_rate,
        width=width,
        height=height,
        ref_max_size=ref_max_size,
        motion_context_enabled=motion_context_enabled,
        export_mode=export_mode,
        resolution_mode=resolution_mode,
        continuity_enabled=continuity_enabled,
        continuity_overlap_frames=continuity_overlap_frames,
    )
    log.info(plan_summary(plan).replace("\n", " | "))
    return plan


# ---------------------------------------------------------------------------
# Split-node contracts (step 5c)
#
# The Editor writes the storyline JSON; the Renderer executes it. The Postprocess and
# Preview nodes are optional links whose payload the Renderer consumes. The custom
# types carry plain dicts so nothing in the executor needs a node object.
# ---------------------------------------------------------------------------

POSTPROCESS_TYPE = "BB_MM_H3_POSTPROCESS"
PREVIEW_TYPE = "BB_MM_H3_PREVIEW"

EXPORT_MODES = ["all", "segments"]


def storyline_settings(storyline: str) -> dict:
    """The storyline values the plan builder still needs as fallbacks.

    They are Editor-owned storyline content (``global.taskType``, ``global.prompt``,
    ``totalFrames``). Resolution, frame rate, export mode and the performance flags are
    never read from the JSON: they are Renderer widgets.
    """
    raw = str(storyline or "").strip()
    try:
        obj = json.loads(raw) if raw else {}
    except json.JSONDecodeError as exc:
        raise ValueError(f"Invalid storyline JSON: {exc}") from exc
    if not isinstance(obj, dict):
        raise ValueError("Invalid storyline JSON: expected an object.")

    global_block = obj.get("global")
    if not isinstance(global_block, dict):
        global_block = {}

    try:
        total_frames = int(obj.get("totalFrames") or 0)
    except (TypeError, ValueError):
        total_frames = 0

    return {
        "task_type": str(global_block.get("taskType") or "t2v"),
        "global_prompt": str(global_block.get("prompt") or ""),
        "total_frames": total_frames,
    }


def director_model_inputs() -> dict:
    """Model, sampler and schedule connections shared by Director nodes."""
    return {
        "model": (
            "MODEL",
            {"tooltip": "MiniMax H3 UNET (UNETLoader)."},
        ),
        "video_vae": (
            "VAE",
            {"tooltip": "MiniMax H3 video VAE (minimax_h3_video_vae)."},
        ),
        "audio_vae": (
            "VAE",
            {"tooltip": "MiniMax H3 audio VAE (minimax_h3_audio_vae). Required for r2v / v2v / rv2v."},
        ),
        "clip": (
            "CLIP",
            {"tooltip": "CLIPLoader type=minimax (qwen3vl)."},
        ),
        "sampler": (
            "SAMPLER",
            {
                "tooltip": (
                    "Connect KSamplerSelect or MiniMax-H3 Turbo Sampler. "
                    "Internal sampling was removed: this connection is required."
                )
            },
        ),
        "sigmas": (
            "SIGMAS",
            {
                "tooltip": (
                    "Connect BasicScheduler or another standard ComfyUI "
                    "scheduler built from the same H3 MODEL. Executed steps "
                    "come from the schedule length."
                )
            },
        ),
    }


def storyline_input() -> dict:
    """The Editor's public contract: the storyline JSON the Renderer consumes."""
    return {
        "storyline": (
            "STRING",
            {
                "default": "",
                "multiline": True,
                "tooltip": (
                    "Storyline JSON written by the Editor: timeline, segments, per-segment "
                    "seeds, run selection and media references (filename only). Resolution, "
                    "frame rate, export mode and performance settings are Renderer widgets, "
                    "never JSON."
                ),
            },
        ),
    }


def editor_storyline_ui_inputs() -> dict:
    """The Editor's hidden widgets: the Generation page writes them into the JSON.

    ``task_type`` and ``total_frames`` are storyline content (``global.taskType`` and
    ``totalFrames``) kept as widgets so a saved workflow restores them. The node body hides
    both, and they are not part of the Renderer's contract: the Renderer reads them from
    the JSON.
    """
    combo_options, combo_meta = task_type_combo_options()
    return {
        "task_type": (combo_options, combo_meta),
        "total_frames": (
            "INT",
            {
                "default": 124,
                "min": 5,
                "max": 100000,
                "tooltip": "Timeline total frames (fl2v = sum of shots). Hidden: the Editor writes it into the storyline JSON.",
            },
        ),
    }


def renderer_render_inputs() -> dict:
    """Renderer Rendering group: the canvas, the frame rate and CFG.

    Width and height are the only resolution widgets: there is no long-edge mode any more,
    so ``ref_max_size`` is derived from them at execution time and is never a widget.
    FPS is a Renderer widget only, never storyline JSON: the Editor reads it from the
    linked Renderer for its stage timecode.
    """
    return {
        "bd_grp_render": ("BDGROUP", {"default": "Rendering"}),
        "width": (
            "INT",
            {"default": 864, "min": 32, "max": 8192, "step": 32, "tooltip": "Canvas width, rounded to the 32-px H3 grid."},
        ),
        "height": (
            "INT",
            {"default": 480, "min": 32, "max": 8192, "step": 32, "tooltip": "Canvas height, rounded to the 32-px H3 grid."},
        ),
        "fps": (
            "FLOAT",
            {
                "default": 24.0,
                "min": 1.0,
                "max": 240.0,
                "step": 0.01,
                "tooltip": (
                    "Frames per second of the written clips. The Editor reads this widget "
                    "for its stage timecode, so the storyline JSON never carries a frame rate."
                ),
            },
        ),
        "cfg": (
            "FLOAT",
            {"default": 1.0, "min": 0.0, "max": 30.0, "step": 0.01, "tooltip": "CFG for KSampler."},
        ),
    }


def renderer_output_inputs() -> dict:
    """Renderer Output group: where and how each clip is written."""
    return {
        "bd_grp_output": ("BDGROUP", {"default": "Output"}),
        "dirname_prefix": (
            "STRING",
            {
                "default": "MiniMaxH3_BB",
                "multiline": False,
                "tooltip": "Output subdirectory (under the ComfyUI output folder). Each clip is written as clip-XXX.mp4, numbered from 1 to match the editor.",
            },
        ),
        "export_mode": (
            EXPORT_MODES,
            {
                "default": "all",
                "tooltip": (
                    "all: the written clips are concatenated into full_video.mp4 at the "
                    "end of the run. segments: keep one h264 MP4 per clip, no merge."
                ),
            },
        ),
        "pix_fmt": (
            ["yuv420p", "yuv422p", "yuv444p"],
            {
                "default": "yuv420p",
                "tooltip": "h264 pixel format. yuv420p has the best compatibility.",
            },
        ),
        "crf": (
            "INT",
            {
                "default": 23,
                "min": 0,
                "max": 51,
                "tooltip": "h264 quality (CRF). Lower is higher quality and larger files.",
            },
        ),
    }


def renderer_continuity_inputs() -> dict:
    """Cross-Segment Continuity group. Latent Scale Lock is not part of the Renderer."""
    return {
        "bd_grp_motion": ("BDGROUP", {"default": "Motion Context"}),
        "motion_context_enabled": (
            "BOOLEAN",
            {
                "default": True,
                "tooltip": (
                    "Use the previous segment's final exported frames as "
                    "real H3 motion history. For segment N>1 this replaces "
                    "the old single-last-frame continuity handoff."
                ),
            },
        ),
        "context_length": (
            "INT",
            {
                "default": 22,
                "min": 1,
                "max": 39,
                "step": 1,
                "tooltip": (
                    "Previous exported frames carried into the next segment. "
                    "Video mode uses H3-valid runs 1, 5, 22 or 39 and snaps "
                    "down when a shorter value is entered."
                ),
            },
        ),
        "source_overlap_frames": (
            "INT",
            {
                "default": 5,
                "min": 0,
                "max": 5,
                "step": 5,
                "tooltip": (
                    "V2V/RV2V only. 5 runs an independent H3-native bridge "
                    "across each eligible boundary. 0 disables Source Bridge. "
                    "Mixed v1 always forces this to 0 because its Source Videos are segment-local."
                ),
            },
        ),
        "audio_context_enabled": (
            "BOOLEAN",
            {
                "default": True,
                "tooltip": (
                    "Continue the previous segment's final exported generated "
                    "audio. Automatically disabled for source or mute audio mode."
                ),
            },
        ),
        "color_reanchor_enabled": (
            "BOOLEAN",
            {
                "default": False,
                "tooltip": (
                    "Re-anchor incoming Motion Context color statistics to a "
                    "stable reference to reduce cumulative color drift."
                ),
            },
        ),
    }


def preview_settings_inputs() -> dict:
    """Preview node widgets. They mirror the postprocess preview block, bounded the same way."""
    return {
        "enabled": ("BOOLEAN", {"default": True, "tooltip": "Live sampling preview inside this node."}),
        "preview_frames": ("INT", {"default": 8, "min": 1, "max": 32, "step": 1}),
        "preview_fps": ("INT", {"default": 12, "min": 1, "max": 60, "step": 1}),
        "max_resolution": ("INT", {"default": 1024, "min": 128, "max": 4096, "step": 1}),
        "jpeg_quality": ("INT", {"default": 80, "min": 20, "max": 100, "step": 1}),
        "preview_every": ("INT", {"default": 1, "min": 1, "max": 100, "step": 1}),
    }


def postprocess_model_inputs() -> dict:
    """Postprocess model connections. Name-string combos stay as they are."""
    return {
        "refine_model": (
            "MODEL",
            {
                "tooltip": (
                    "Optional refine model. When empty the refine pass follows "
                    "the first-pass model. Must be a MiniMax H3 model carrying "
                    "ModelSamplingAV so the refine schedule can be validated."
                )
            },
        ),
        "refine_sampler": (
            "SAMPLER",
            {
                "tooltip": (
                    "Optional refine sampler. Falls back to the shared "
                    "sampler connection when not connected."
                )
            },
        ),
        "refine_sigmas": (
            "SIGMAS",
            {
                "tooltip": (
                    "Optional refine schedule. Falls back to the shared sigmas "
                    "connection when not connected. Executed refine steps = "
                    "schedule length x denoise."
                )
            },
        ),
        "upscale_model": (
            model_name_combo("upscale_models"),
            {"default": "", "tooltip": "Classical upscale model name. Empty means none."},
        ),
        "latent_upscale_model": (
            model_name_combo("latent_upscale_models"),
            {"default": "", "tooltip": "H3 latent upscale checkpoint name. Empty means none."},
        ),
    }


def model_name_combo(*categories) -> list[str]:
    """Model-name combo, tolerant of a model folder that is not registered yet."""
    names: list[str] = []
    for category in categories:
        try:
            import folder_paths

            names.extend(str(value) for value in (folder_paths.get_filename_list(category) or []))
        except Exception:
            continue
    return list(dict.fromkeys(["", *sorted(names)]))
def finalize_director_report(plan, report: str, *, clip_count: int, extra_lines=None) -> str:
    """Report-only finalize: per-clip MP4 files replace the image/audio outputs."""
    if plan.export_mode == "segments":
        report = report + f"\n\nExport mode: segments — {clip_count} clip(s) written."
    else:
        report = report + f"\n\nExport mode: all — {clip_count} clip(s) written."
    if plan.run_indices is not None:
        report = report + f"\n\nPartial run: {clip_count} clip(s) written."
    if extra_lines:
        report = append_report_section_lines(report, "Timing", list(extra_lines))
    return report

