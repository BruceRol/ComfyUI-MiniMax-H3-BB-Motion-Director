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
    frame_rate: float,
    default_seed: int | None = None,
) -> str:
    """Storyline v5.

    Storyline content only: timeline, segments, media references (filename), run
    selection and the per-segment fixed seeds. There is no base seed: every segment
    carries its own seed, written by the Editor. Resolution, export mode, performance,
    preview and post-processing settings are node inputs on the Renderer, never JSON.
    """
    seed_value = random_seed_value() if default_seed is None else int(default_seed)
    return json.dumps(
        {
            "version": 5,
            "timelineMode": "video",
            "editMode": "global",
            "frameRate": frame_rate,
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
    frame_rate: float,
    default_seed: int | None = None,
) -> str:
    """Create a valid root Mixed project when the user switches mode before editing cards."""
    seed_value = random_seed_value() if default_seed is None else int(default_seed)
    return json.dumps(
        {
            "version": 5,
            "timelineMode": "mixed",
            "frameRate": frame_rate,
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
                frame_rate=frame_rate,
            )
        else:
            timeline_data = default_timeline_json(
                task_type=task_type,
                global_prompt=global_prompt,
                total_frames=total_frames,
                frame_rate=frame_rate,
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

