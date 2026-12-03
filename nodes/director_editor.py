# Portions derived from ComfyUI_MiniMaxH3_Director
# Copyright AIMixer and contributors
# Originally licensed under Apache License 2.0
# Modified for MiniMax H3 Motion Director, 2026-08-09
# This derivative project is distributed under GPL-3.0.
# See NOTICE and LICENSES/Apache-2.0-AIMixer.txt.

"""MiniMax H3 Motion Director Editor — timeline UI that writes the storyline JSON.

The Editor owns storyline content only: timeline, segments, per-segment seeds, run
selection and media references (filename). It executes nothing; the Renderer consumes
the JSON it writes. Resolution, export mode, performance, post-processing and preview
settings are node inputs on the other Director nodes, never storyline JSON.
"""

from __future__ import annotations

from .director_common import editor_storyline_ui_inputs, storyline_input

_CATEGORY = "MiniMaxH3"


class BB_MiniMaxH3MotionDirectorEditor:
    """In-node timeline Director UI. Passes the storyline JSON through unchanged."""

    @classmethod
    def INPUT_TYPES(cls):
        # The storyline JSON is the node's contract. task_type and total_frames are hidden
        # widgets that only restore a saved workflow: storyline v1 writes the task as
        # ``task`` and derives the total from the segment durations.
        return {"required": {**storyline_input(), **editor_storyline_ui_inputs()}}

    RETURN_TYPES = ("STRING",)
    RETURN_NAMES = ("storyline",)
    OUTPUT_NODE = False
    FUNCTION = "storyline"
    CATEGORY = _CATEGORY
    DESCRIPTION = (
        "MiniMax H3 Motion Director Editor: the timeline UI (Open Director Editor). "
        "Writes the storyline JSON the Renderer executes — timeline, segments, "
        "per-segment seeds, run selection and media references. "
        "Resolution, frame rate, export mode, performance, post-processing and preview "
        "settings are not storyline content: they live on the Renderer, Postprocess and "
        "Preview nodes. The Editor reads the linked Renderer's canvas and FPS widgets for "
        "its stage aspect and timecode. The modal shows the Generation page only."
    )

    def storyline(self, storyline: str = "", task_type: str = "", total_frames: int = 0) -> tuple[str]:
        """No execution here: the widget value is the UI's serialized storyline JSON. ComfyUI passes every declared input as a keyword argument, so the hidden Generation widgets (task_type, total_frames) are accepted and ignored: storyline v1 carries the task and the durations, and the legacy v5 JSON already carries both."""
        return (str(storyline or ""),)
