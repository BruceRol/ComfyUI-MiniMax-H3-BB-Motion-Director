import importlib.util
from pathlib import Path

PATH = Path(__file__).parents[1] / "director" / "storyline_v1.py"
spec = importlib.util.spec_from_file_location("storyline_v1_under_test", PATH)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


def t2v():
    return {
        "version": 1,
        "task": "t2v",
        "segments": [
            {"id": "a", "duration": 5, "prompt": "one", "seed": 7},
            {"id": "b", "duration": 7, "prompt": "two", "seed": 8,
             "continuity": {"visual": True, "audio": False}},
        ],
    }


def test_t2v_expands_to_frame_ranges_at_the_h3_grid():
    plan = mod.expand_storyline_v1(t2v(), frame_rate=24)

    assert plan["timelineMode"] == "prompt_batch"
    assert plan["totalFrames"] == 124 + 175
    assert [s["start"] for s in plan["segments"]] == [0, 124]
    assert [s["frameCount"] for s in plan["segments"]] == [124, 175]
    assert plan["segments"][1]["contextLink"]["visual"] is True
    assert plan["global"]["taskType"] == "t2v"


def test_continuity_defaults_to_both_channels_on():
    plan = mod.expand_storyline_v1(t2v(), frame_rate=24)

    # The root segment has no previous context, so it never carries a link.
    assert "contextLink" not in plan["segments"][0]
    # Segment 1 is written with an explicit block; segment 2 is absent and defaults on.
    assert plan["segments"][1]["contextLink"] == {
        "schema": mod.CONTEXT_LINK_SCHEMA,
        "enabled": True,
        "visual": True,
        "audio": False,
    }

    bare = {"version": 1, "task": "t2v", "segments": [{"id": "a"}, {"id": "b"}]}
    back = mod.expand_storyline_v1(bare, frame_rate=24)
    assert "contextLink" not in back["segments"][0]
    assert back["segments"][1]["contextLink"] == {
        "schema": mod.CONTEXT_LINK_SCHEMA,
        "enabled": True,
        "visual": True,
        "audio": True,
    }

    off = {"version": 1, "task": "t2v", "segments": [
        {"id": "a"}, {"id": "b", "continuity": {"visual": False, "audio": False}},
    ]}
    assert mod.expand_storyline_v1(off, frame_rate=24)["segments"][1]["contextLink"] == {
        "schema": mod.CONTEXT_LINK_SCHEMA,
        "enabled": False,
        "visual": False,
        "audio": False,
    }

    fl2v = {"version": 1, "task": "fl2v", "groups": [{"id": "g1"}, {"id": "g2"}]}
    assert mod.expand_storyline_v1(fl2v, frame_rate=24)["shots"][1]["contextLink"] == {
        "schema": mod.CONTEXT_LINK_SCHEMA,
        "enabled": True,
        "visual": True,
        "audio": True,
    }


def test_selected_false_becomes_run_selection():
    value = t2v()
    value["segments"][0]["selected"] = False
    plan = mod.expand_storyline_v1(value, frame_rate=24)

    assert plan["runSelectEnabled"] is True
    assert plan["runSelection"] == [1]


def test_media_strings_and_r2v_common_are_rekeyed():
    value = {
        "version": 1,
        "task": "r2v",
        "prompt": "scene",
        "common": {"pictures": ["common/hero.png"], "audios": ["voice.wav"]},
        "segments": [
            {
                "id": "s1",
                "duration": 5,
                "pictures": ["local/cat.png"],
                "exclude": ["common/hero.png"],
                "audioDrive": {"voice.wav": {"role": "audio_drive", "trimStart": 1, "trimEnd": 2}},
            }
        ],
    }
    plan = mod.expand_storyline_v1(value, frame_rate=24)

    assert plan["r2vCommon"]["refs"][0]["imageFile"] == "common/hero.png"
    assert plan["r2vCommon"]["refs"][0]["assetId"] == "common/hero.png"
    assert plan["segments"][0]["refs"][0]["imageFile"] == "local/cat.png"
    assert plan["segments"][0]["excludedCommonAssetIds"] == ["common/hero.png"]
    assert plan["audioRoles"]["segments"]["s1"]["voice.wav"]["role"] == "audio_drive"


def test_fl2v_groups_become_shots():
    value = {
        "version": 1,
        "task": "fl2v",
        "groups": [
            {"id": "g1", "duration": 5, "prompt": "go", "seed": 1,
             "first": "a.png", "last": "b.png"},
            {"id": "g2", "duration": 5, "seed": 2, "first": "c.png"},
        ],
    }
    plan = mod.expand_storyline_v1(value, frame_rate=24)

    assert plan["timelineMode"] == "fl2v"
    assert plan["totalFrames"] == 248
    assert plan["shots"][0]["startImage"]["imageFile"] == "a.png"
    assert plan["shots"][0]["endImage"]["imageFile"] == "b.png"
    assert plan["shots"][1]["endImage"] is None


def test_mixed_keeps_its_compact_state():
    value = {
        "version": 1,
        "task": "mixed",
        "prompt": "scene",
        "seed": 4,
        "segments": [
            {"id": "m1", "mode": "t2v", "duration": 5, "selected": False},
            {"id": "m2", "mode": "i2v", "duration": 5, "inputs": {"pictures": ["a.png"]}},
        ],
    }
    plan = mod.expand_storyline_v1(value)

    assert plan["timelineMode"] == "mixed"
    assert plan["prompt"] == "scene"
    assert plan["seed"] == 4
    assert plan["runSelectEnabled"] is True
    assert plan["runSelection"] == [1]
    assert "selected" not in plan["segments"][0]
    # Mixed keeps its plain continuity shape; an absent block means both channels on,
    # except for the root segment, which has no previous context.
    assert plan["segments"][0]["continuity"] == {"visual": False, "audio": False}
    assert plan["segments"][1]["continuity"] == {"visual": True, "audio": True}
