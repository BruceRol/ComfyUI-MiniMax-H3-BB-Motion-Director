"""Storyline v1: compact Editor JSON.

The Editor writes seconds, plain file strings and only the values the user set.
This module expands that payload back to the legacy shape the plan builders
already consume, so old v5 workflows and the new v1 one share one code path.
"""

from __future__ import annotations

import copy
from typing import Any

STORYLINE_V1_VERSION = 1
H3_FRAME_STEP = 17
H3_FRAME_BASE = 5
DEFAULT_FPS = 24.0
CONTEXT_LINK_SCHEMA = "previous_context_link_v1"

# Continuity is the one storyline block with a default: an absent block means both
# channels are on. The root segment has no previous context, so it stays off.
DEFAULT_CONTINUITY = {"visual": True, "audio": True}


def resolve_storyline_task(value: Any) -> str:
    text = str(value or "").strip().lower()
    for key in ("mixed", "rv2v", "fl2v", "r2v", "i2v", "v2v", "t2v"):
        if key in text:
            return key
    return "t2v"


def is_storyline_v1(value: Any) -> bool:
    return (
        isinstance(value, dict)
        and int(value.get("version") or 0) == STORYLINE_V1_VERSION
        and isinstance(value.get("task"), str)
        and isinstance(value.get("segments", value.get("groups")), list)
    )


def duration_to_frames(seconds: Any, frame_rate: float = DEFAULT_FPS) -> int:
    rate = max(1.0, float(frame_rate or DEFAULT_FPS))
    raw = max(5, round(max(0.1, float(seconds or 0.1)) * rate))
    remainder = ((H3_FRAME_BASE - (raw % H3_FRAME_STEP)) % H3_FRAME_STEP + H3_FRAME_STEP) % H3_FRAME_STEP
    return raw + remainder


def _split_media_path(path: Any) -> tuple[str, str, bool]:
    text = str(path or "").strip()
    if not text:
        return "", "", False
    is_output = text.endswith(" [output]")
    file = (text[: -len(" [output]")] if is_output else text).replace("\\", "/").strip()
    return file, file.rsplit("/", 1)[-1] if file else "", is_output


def _media_ref(path: Any, index: int, kind: str = "image") -> dict[str, Any] | None:
    file, name, is_output = _split_media_path(path)
    if not file:
        return None
    key = {"image": "imageFile", "audio": "audioFile", "video": "videoFile"}[kind]
    return {
        "index": index,
        "assetId": str(path).strip(),
        key: file,
        "fileName": name,
        "subfolder": "",
        "type": "output" if is_output else "input",
    }


def _media_refs(values: Any, kind: str) -> list[dict[str, Any]]:
    refs = []
    for index, value in enumerate(values if isinstance(values, list) else []):
        ref = _media_ref(value, index, kind)
        if ref is not None:
            refs.append(ref)
    return refs


def _context_link(raw: Any, index: int) -> dict[str, Any] | None:
    if int(index) <= 0:
        return None
    if not isinstance(raw, dict):
        return {
            "schema": CONTEXT_LINK_SCHEMA,
            "enabled": True,
            "visual": DEFAULT_CONTINUITY["visual"],
            "audio": DEFAULT_CONTINUITY["audio"],
        }
    visual = bool(raw.get("visual"))
    audio = bool(raw.get("audio"))
    return {
        "schema": CONTEXT_LINK_SCHEMA,
        "enabled": visual or audio,
        "visual": visual,
        "audio": audio,
    }


def _mixed_continuity(raw: Any, index: int) -> dict[str, bool]:
    """Mixed segments keep their own plain continuity shape, without schema/enabled."""
    if int(index) <= 0:
        return {"visual": False, "audio": False}
    if not isinstance(raw, dict):
        return dict(DEFAULT_CONTINUITY)
    return {"visual": bool(raw.get("visual")), "audio": bool(raw.get("audio"))}


def _drive_config(raw: Any) -> dict[str, Any] | None:
    if not isinstance(raw, dict):
        return None
    role = "audio_drive" if str(raw.get("role") or "").strip().lower() == "audio_drive" else "reference"
    return {
        "role": role,
        "sourceDuration": raw.get("sourceDuration", raw.get("source_duration")),
        "trimStart": raw.get("trimStart", raw.get("trim_start", 0.0)),
        "trimEnd": raw.get("trimEnd", raw.get("trim_end")),
        "timelineStart": raw.get("timelineStart", raw.get("timeline_start", 0.0)),
    }


def _segment(
    raw: dict[str, Any],
    *,
    index: int,
    start: int,
    frame_count: int,
    task: str,
    frame_rate: float,
) -> dict[str, Any]:
    segment = {
        "id": str(raw.get("id") or f"seg-{index}"),
        "start": start,
        "length": frame_count,
        "frameCount": frame_count,
        "durationSec": (
            float(raw["duration"])
            if float(raw.get("duration") or 0) > 0
            else round(frame_count / max(1.0, frame_rate), 1)
        ),
        "prompt": str(raw.get("prompt") or ""),
        "negativePrompt": str(raw.get("negativePrompt") or ""),
        "taskType": str(raw.get("taskType") or ""),
        "seed": raw.get("seed", 0),
        "refs": _media_refs(raw.get("pictures"), "image"),
        "refAudios": _media_refs(raw.get("audios"), "audio"),
        "refVideos": _media_refs(raw.get("videos"), "video"),
        "genImage": _media_ref(raw.get("image"), 0, "image") or {"imageFile": ""},
    }
    if task == "r2v" or "common" in raw or "exclude" in raw:
        segment["useCommonAssets"] = raw.get("common") is not False
        segment["excludedCommonAssetIds"] = [str(value) for value in raw.get("exclude") or []]
    link = _context_link(raw.get("continuity"), index)
    if link is not None:
        segment["contextLink"] = link
    return segment


def _audio_roles(obj: dict[str, Any], segments: list[dict[str, Any]]) -> dict[str, Any]:
    roles: dict[str, Any] = {}
    global_drive = {
        str(path): config
        for path, raw in (obj.get("audioDrive") or {}).items()
        if (config := _drive_config(raw)) is not None
    }
    if global_drive:
        roles["global"] = global_drive
    by_id = {segment["id"]: segment for segment in segments}
    for raw_segment in obj.get("segments") or []:
        drive = {
            str(path): config
            for path, raw in (raw_segment.get("audioDrive") or {}).items()
            if (config := _drive_config(raw)) is not None
        }
        segment = by_id.get(str(raw_segment.get("id") or ""))
        if drive and segment is not None:
            roles.setdefault("segments", {})[segment["id"]] = drive
    return roles


def _run_selection(segments: list[dict[str, Any]]) -> tuple[bool, list[int]]:
    selected = [index for index, segment in enumerate(segments) if segment.get("selected") is not False]
    if len(selected) == len(segments):
        return False, []
    return True, selected


def _expand_gen(obj: dict[str, Any], task: str, frame_rate: float) -> dict[str, Any]:
    raw_segments = [raw for raw in obj.get("segments") or [] if isinstance(raw, dict)]
    segments: list[dict[str, Any]] = []
    start = 0
    for index, raw in enumerate(raw_segments):
        frame_count = duration_to_frames(raw.get("duration"), frame_rate)
        segments.append(
            _segment(raw, index=index, start=start, frame_count=frame_count, task=task, frame_rate=frame_rate)
        )
        start += frame_count
    selected, selection = _run_selection(raw_segments)
    common = obj.get("common") if isinstance(obj.get("common"), dict) else {}
    return {
        "version": 5,
        "timelineMode": "prompt_batch",
        "editMode": "segment",
        "frameRate": frame_rate,
        "totalFrames": start,
        "global": {
            "taskType": task,
            "prompt": str(obj.get("prompt") or ""),
            "refs": _media_refs(obj.get("pictures"), "image"),
            "refAudios": _media_refs(obj.get("audios"), "audio"),
            "refVideos": _media_refs(obj.get("videos"), "video"),
            "referenceVideo": {},
            "continuousReference": False,
            "genImage": _media_ref(obj.get("image"), 0, "image") or {"imageFile": ""},
        },
        "r2vCommon": {
            "refs": _media_refs(common.get("pictures"), "image"),
            "refAudios": _media_refs(common.get("audios"), "audio"),
            "refVideos": _media_refs(common.get("videos"), "video"),
        },
        "audioRoles": _audio_roles(obj, segments),
        "gen": {"defaultFrameCount": duration_to_frames(5, frame_rate)},
        "segments": segments,
        "runSelectEnabled": selected,
        "runSelection": selection,
    }


def _expand_fl2v(obj: dict[str, Any], frame_rate: float) -> dict[str, Any]:
    groups = []
    total = 0
    for index, raw in enumerate(obj.get("groups") or []):
        if not isinstance(raw, dict):
            continue
        duration = float(raw.get("duration") or 5)
        groups.append(
            {
                "id": str(raw.get("id") or f"group-{index}"),
                "durationSec": duration,
                "seed": raw.get("seed", 0),
                "prompt": str(raw.get("prompt") or ""),
                "negativePrompt": str(raw.get("negativePrompt") or "bad video"),
                "startImage": _media_ref(raw.get("first"), 0, "image"),
                "endImage": _media_ref(raw.get("last"), 0, "image"),
                "contextLink": _context_link(raw.get("continuity"), index),
            }
        )
        total += duration_to_frames(duration, frame_rate)
    selected, selection = _run_selection([raw for raw in obj.get("groups") or [] if isinstance(raw, dict)])
    return {
        "version": 5,
        "timelineMode": "fl2v",
        "editMode": "segment",
        "frameRate": frame_rate,
        "totalFrames": total,
        "global": {
            "taskType": "fl2v",
            "prompt": str(obj.get("prompt") or ""),
            "refs": _media_refs(obj.get("pictures"), "image"),
            "refAudios": [],
            "refVideos": [],
            "referenceVideo": {},
            "continuousReference": False,
            "genImage": {"imageFile": ""},
        },
        "shots": groups,
        "keyframes": [],
        "segments": [],
        "gen": {"defaultFrameCount": duration_to_frames(5, frame_rate)},
        "runSelectEnabled": selected,
        "runSelection": selection,
    }


def _clip(raw: dict[str, Any], index: int) -> dict[str, Any] | None:
    ref = _media_ref(raw.get("file"), index, "video")
    if ref is None:
        return None
    return {
        **ref,
        "id": str(raw.get("id") or f"clip-{index}"),
        "duration": float(raw.get("duration") or 0),
        "width": int(raw.get("width") or 0),
        "height": int(raw.get("height") or 0),
        "nativeFps": float(raw.get("nativeFps") or 0),
        "nativeFrameCount": int(raw.get("nativeFrameCount") or 0),
        "sourceFrameCount": int(raw.get("sourceFrames") or 0),
    }


def _expand_video(obj: dict[str, Any], task: str, frame_rate: float) -> dict[str, Any]:
    clips = []
    for index, raw in enumerate(obj.get("clips") or []):
        if not isinstance(raw, dict):
            continue
        clip = _clip(raw, index)
        if clip is not None:
            clips.append(clip)
    source = obj.get("video") if isinstance(obj.get("video"), dict) else {}
    frame_map = source.get("frameMap") if isinstance(source.get("frameMap"), list) else []
    cuts = source.get("cuts") if isinstance(source.get("cuts"), list) else []
    total = len(frame_map)
    if not total and clips:
        total = sum(int(clip.get("sourceFrameCount") or 0) for clip in clips) - sum(
            int(end) - int(start) for start, end in cuts
        )
    if not total and isinstance(source.get("frames"), list):
        total = len(source["frames"])
    raw_segments = [raw for raw in obj.get("segments") or [] if isinstance(raw, dict)]
    segments = []
    for index, raw in enumerate(raw_segments):
        start = int(raw.get("start") or 0)
        frame_count = int(raw.get("length") or max(1, total - start))
        segments.append(
            _segment(raw, index=index, start=start, frame_count=frame_count, task=task, frame_rate=frame_rate)
        )
    selected, selection = _run_selection(raw_segments)
    first = clips[0] if clips else {}
    has_local_segment_content = any(
        raw.get("prompt") or raw.get("image") or raw.get("pictures")
        or raw.get("audios") or raw.get("videos")
        for raw in raw_segments
    )
    return {
        "version": 5,
        "timelineMode": "video",
        "editMode": "segment" if has_local_segment_content else "global",
        "frameRate": frame_rate,
        "totalFrames": total,
        "video": {
            "fileName": first.get("fileName", ""),
            "videoFile": first.get("videoFile", ""),
            "subfolder": first.get("subfolder", ""),
            "type": first.get("type", "input"),
            "width": first.get("width", 0),
            "height": first.get("height", 0),
            "duration": first.get("duration", 0),
            "nativeFps": first.get("nativeFps", 0),
            "nativeFrameCount": first.get("nativeFrameCount", 0),
            "sourceFrameCount": first.get("sourceFrameCount", 0),
            "frameMap": frame_map,
            "deletedSourceRanges": cuts,
            "frames": [] if clips else (source.get("frames") or []),
        },
        "videoClips": clips,
        "global": {
            "taskType": task,
            "prompt": str(obj.get("prompt") or ""),
            "refs": _media_refs(obj.get("pictures"), "image"),
            "refAudios": _media_refs(obj.get("audios"), "audio"),
            "refVideos": _media_refs(obj.get("videos"), "video"),
            "referenceVideo": {},
            "continuousReference": False,
            "genImage": {"imageFile": ""},
        },
        "segments": segments,
        "gen": {"defaultFrameCount": duration_to_frames(5, frame_rate)},
        "runSelectEnabled": selected,
        "runSelection": selection,
    }


def _expand_mixed(obj: dict[str, Any]) -> dict[str, Any]:
    raw_segments = [dict(segment) for segment in obj.get("segments") or [] if isinstance(segment, dict)]
    for index, segment in enumerate(raw_segments):
        segment.pop("selected", None)
        segment["continuity"] = _mixed_continuity(segment.get("continuity"), index)
    selected = [index for index, segment in enumerate(obj.get("segments") or []) if segment.get("selected") is not False]
    any_unselected = len(selected) != len(raw_segments)
    rest = {key: value for key, value in obj.items() if key not in ("version", "task", "segments")}
    return {
        **rest,
        "version": 1,
        "timelineMode": "mixed",
        "global": rest.get("global") or {},
        "segments": raw_segments,
        "runSelectEnabled": any_unselected,
        "runSelection": selected if any_unselected else [],
    }


def expand_storyline_v1(value: Any, *, frame_rate: float = DEFAULT_FPS) -> dict[str, Any]:
    """Expand a v1 storyline into the legacy dict the plan builders read."""
    if not is_storyline_v1(value):
        return copy.deepcopy(value)
    obj = copy.deepcopy(value)
    task = resolve_storyline_task(obj.get("task"))
    if task == "mixed":
        return _expand_mixed(obj)
    if task == "fl2v":
        return _expand_fl2v(obj, frame_rate)
    if task in ("v2v", "rv2v"):
        return _expand_video(obj, task, frame_rate)
    return _expand_gen(obj, task, frame_rate)
