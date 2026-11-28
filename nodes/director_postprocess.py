# Portions derived from ComfyUI_MiniMaxH3_Director
# Copyright AIMixer and contributors
# Originally licensed under Apache License 2.0
# Modified for MiniMax H3 Motion Director, 2026-08-09
# This derivative project is distributed under GPL-3.0.
# See NOTICE and LICENSES/Apache-2.0-AIMixer.txt.

"""MiniMax H3 Motion Director Postprocess node.

Builds the post-processing payload the Renderer consumes: the settings the DOM panel
writes (one append-only STRING widget) plus the model connections. The refine trio is a
real ComfyUI connection here and must be connected as a complete trio.

The payload is a plain dict, so nothing in the executor needs a node object:

    {"node_id": str, "config": dict, "models": dict}
"""

from __future__ import annotations

from ..director.postprocess_config import normalize_postprocess_config
from .director_common import POSTPROCESS_TYPE, model_name_combo, postprocess_model_inputs

_CATEGORY = "MiniMaxH3"


class BB_MiniMaxH3MotionDirectorPostprocess:
    """Post-processing settings + models, as one payload link to the Renderer."""

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "postprocess_config": (
                    "STRING",
                    {
                        "default": "",
                        "multiline": False,
                        "tooltip": "Internal Director post-processing configuration (populated by the in-node panel).",
                    },
                ),
            },
            "optional": {
                **postprocess_model_inputs(),
            },
            "hidden": {
                "unique_id": "UNIQUE_ID",
            },
        }

    RETURN_TYPES = (POSTPROCESS_TYPE,)
    RETURN_NAMES = ("postprocess",)
    OUTPUT_NODE = False
    FUNCTION = "build"
    CATEGORY = _CATEGORY
    DESCRIPTION = (
        "MiniMax H3 Motion Director Postprocess: Global Refine settings and models. "
        "Connect the refine MODEL / SAMPLER / SIGMAS as a complete trio, or leave all "
        "three empty to follow the Renderer's shared connections. "
        "Unconnected on the Renderer means Global Refine is OFF."
    )

    @classmethod
    def VALIDATE_INPUTS(cls, input_types=None, **_kwargs):
        if input_types is not None:
            expected = {
                "refine_model": "MODEL",
                "refine_sampler": "SAMPLER",
                "refine_sigmas": "SIGMAS",
            }
            for name, want in expected.items():
                got = input_types.get(name)
                if got is not None and got != want:
                    return f"{name}: expected {want}, linked node returns {got}."
            refine_connected = [
                name for name in ("refine_model", "refine_sampler", "refine_sigmas")
                if input_types.get(name) is not None
            ]
            if refine_connected and len(refine_connected) != 3:
                return (
                    "Refine sampling must be connected as a complete trio "
                    "(refine_model / refine_sampler / refine_sigmas); connected: "
                    + ", ".join(refine_connected)
                    + "."
                )
        return True

    def build(
        self,
        postprocess_config: str = "",
        refine_model=None,
        refine_sampler=None,
        refine_sigmas=None,
        upscale_model: str = "",
        latent_upscale_model: str = "",
        unique_id=None,
    ) -> tuple[dict]:
        config = normalize_postprocess_config(postprocess_config)
        # The in-node panel is the only visible UI for the model names (both combos are hidden
        # in the node), so the panel's choice wins; the widget value is the fallback for a
        # stored name the panel does not show.
        if not config["global_refine"]["upscale_model"] and upscale_model:
            config["global_refine"]["upscale_model"] = str(upscale_model).strip()
        if not config["global_refine"]["latent_upscale_model"] and latent_upscale_model:
            config["global_refine"]["latent_upscale_model"] = str(latent_upscale_model).strip()
        models = {
            "refine_model": refine_model,
            "refine_sampler": refine_sampler,
            "refine_sigmas": refine_sigmas,
            "upscale_model": config["global_refine"]["upscale_model"],
            "latent_upscale_model": config["global_refine"]["latent_upscale_model"],
        }
        return ({"node_id": str(unique_id or ""), "config": config, "models": models},)
