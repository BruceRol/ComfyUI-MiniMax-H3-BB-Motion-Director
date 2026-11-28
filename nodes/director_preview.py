# Portions derived from ComfyUI_MiniMaxH3_Director
# Copyright AIMixer and contributors
# Originally licensed under Apache License 2.0
# Modified for MiniMax H3 Motion Director, 2026-08-09
# This derivative project is distributed under GPL-3.0.
# See NOTICE and LICENSES/Apache-2.0-AIMixer.txt.

"""MiniMax H3 Motion Director Preview node.

Plain widgets, one payload link to the Renderer:

    {"node_id": str, "config": dict}

``node_id`` is this node's own ComfyUI id, not the executing node's. The preview
encoder and the refine result previews send their WebSocket events by node id, so the
payload has to carry it: without it the frames are sent to the Renderer and nothing
displays them. The live view itself is a DOM widget inside this node.
"""

from __future__ import annotations

from ..director.postprocess_config import normalize_postprocess_config
from .director_common import PREVIEW_TYPE, preview_settings_inputs

_CATEGORY = "MiniMaxH3"


class BB_MiniMaxH3MotionDirectorPreview:
    """Live sampling preview settings, displayed inside this node."""

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {**preview_settings_inputs()},
            "hidden": {
                "unique_id": "UNIQUE_ID",
            },
        }

    RETURN_TYPES = (PREVIEW_TYPE,)
    RETURN_NAMES = ("preview",)
    OUTPUT_NODE = False
    FUNCTION = "build"
    CATEGORY = _CATEGORY
    DESCRIPTION = (
        "MiniMax H3 Motion Director Preview: live per-step sampling preview shown "
        "inside this node (TAEh3 when models/vae_approx/taeh3.safetensors is present, "
        "Latent2RGB otherwise). Optional: unconnected on the Renderer means no live "
        "display and execution is unaffected. The payload carries this node's own id so "
        "the progress events reach the node that displays them."
    )

    def build(
        self,
        enabled: bool = True,
        preview_frames: int = 8,
        preview_fps: int = 12,
        max_resolution: int = 1024,
        jpeg_quality: int = 80,
        preview_every: int = 1,
        unique_id=None,
    ) -> tuple[dict]:
        # Bounded exactly like the postprocess preview block, so both paths agree.
        config = normalize_postprocess_config(
            {
                "preview": {
                    "enabled": bool(enabled),
                    "preview_frames": preview_frames,
                    "preview_fps": preview_fps,
                    "max_resolution": max_resolution,
                    "jpeg_quality": jpeg_quality,
                    "preview_every": preview_every,
                }
            }
        )["preview"]
        return ({"node_id": str(unique_id or ""), "config": config},)
