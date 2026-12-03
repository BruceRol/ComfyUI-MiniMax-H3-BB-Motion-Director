import assert from "node:assert/strict";
import { fromStorylineV1, isStorylineV1, toStorylineV1 } from "../minimax_storyline_v1.mjs";

function legacyPromptBatch() {
    return {
        version: 5,
        timelineMode: "prompt_batch",
        editMode: "segment",
        totalFrames: 248,
        global: {
            taskType: "t2v — Text to Video",
            prompt: "",
            refs: [],
            refAudios: [],
            refVideos: [],
            referenceVideo: {},
            continuousReference: false,
            genImage: { imageFile: "" },
        },
        segments: [
            {
                id: "a",
                start: 0,
                length: 124,
                frameCount: 124,
                durationSec: 5,
                prompt: "one",
                negativePrompt: "",
                taskType: "",
                seed: 7,
                refs: [],
                refAudios: [],
                refVideos: [],
                genImage: { imageFile: "" },
                contextLink: { schema: "previous_context_link_v1", enabled: false, visual: false, audio: false },
            },
            {
                id: "b",
                start: 124,
                length: 124,
                frameCount: 124,
                durationSec: 5,
                prompt: "two",
                negativePrompt: "",
                taskType: "",
                seed: 8,
                refs: [],
                refAudios: [],
                refVideos: [],
                genImage: { imageFile: "" },
                contextLink: { schema: "previous_context_link_v1", enabled: true, visual: true, audio: true },
            },
        ],
        runSelectEnabled: false,
        runSelection: [],
        gen: { defaultFrameCount: 124 },
        video: {},
        videoClips: [],
        r2vCommon: { refs: [], refAudios: [], refVideos: [] },
        audioRoles: {},
    };
}

const t2v = toStorylineV1(legacyPromptBatch());
assert.equal(isStorylineV1(t2v), true);
assert.equal(t2v.version, 1);
assert.equal(t2v.task, "t2v");
assert.deepEqual(Object.keys(t2v.segments[0]).sort(), ["duration", "id", "prompt", "seed"]);
assert.equal(t2v.segments[0].duration, 5);
// Segment 0 is the root: no previous context, so it never carries a block. Segment 1 is
// at the true/true default, so the block is omitted and the reader must supply it.
assert.equal("continuity" in t2v.segments[0], false);
assert.equal("continuity" in t2v.segments[1], false);
assert.equal("prompt" in t2v, false);
assert.equal("timelineMode" in t2v, false);
assert.equal("totalFrames" in t2v, false);

const expanded = fromStorylineV1(t2v, { fps: 24 });
assert.equal(expanded.version, 5);
assert.equal(expanded.totalFrames, 248);
assert.equal(expanded.segments[1].start, 124);
assert.equal(expanded.segments[1].length, 124);
assert.equal(expanded.editMode, "segment");
assert.equal(expanded.timelineMode, "prompt_batch");
assert.equal(expanded.segments[0].contextLink, undefined);
assert.deepEqual(expanded.segments[1].contextLink, {
    schema: "previous_context_link_v1",
    enabled: true,
    visual: true,
    audio: true,
});

// A block that differs from the default is still written, including both channels off.
const offDefault = legacyPromptBatch();
offDefault.segments[1].contextLink = {
    schema: "previous_context_link_v1",
    enabled: false,
    visual: false,
    audio: false,
};
const offV1 = toStorylineV1(offDefault);
assert.deepEqual(offV1.segments[1].continuity, { visual: false, audio: false });
assert.deepEqual(fromStorylineV1(offV1, { fps: 24 }).segments[1].contextLink, {
    schema: "previous_context_link_v1",
    enabled: false,
    visual: false,
    audio: false,
});
const visualOnly = legacyPromptBatch();
visualOnly.segments[1].contextLink = {
    schema: "previous_context_link_v1",
    enabled: true,
    visual: true,
    audio: false,
};
assert.deepEqual(toStorylineV1(visualOnly).segments[1].continuity, { visual: true, audio: false });
assert.deepEqual(fromStorylineV1(toStorylineV1(visualOnly), { fps: 24 }).segments[1].contextLink, {
    schema: "previous_context_link_v1",
    enabled: true,
    visual: true,
    audio: false,
});

const selected = legacyPromptBatch();
selected.runSelectEnabled = true;
selected.runSelection = [1];
const selective = toStorylineV1(selected);
assert.equal(selective.segments[0].selected, false);
assert.equal("selected" in selective.segments[1], false);
const selectionBack = fromStorylineV1(selective, { fps: 24 });
assert.equal(selectionBack.runSelectEnabled, true);
assert.deepEqual(selectionBack.runSelection, [1]);

const r2v = legacyPromptBatch();
r2v.global.taskType = "r2v — Reference to Video";
r2v.r2vCommon = {
    refs: [{ index: 0, assetId: "p1", imageFile: "hero.png", fileName: "hero.png", subfolder: "", type: "input" }],
    refAudios: [{ index: 0, assetId: "a1", audioFile: "voice.wav", fileName: "voice.wav", subfolder: "", type: "input" }],
    refVideos: [],
};
r2v.segments[0].useCommonAssets = false;
r2v.segments[0].excludedCommonAssetIds = ["p1"];
r2v.segments[0].refAudios = [{ index: 0, assetId: "a1", audioFile: "voice.wav", fileName: "voice.wav", subfolder: "", type: "input" }];
r2v.audioRoles = { segments: { a: { a1: { role: "audio_drive", trimStart: 1, trimEnd: 2, timelineStart: 0.5 } } } };
const r2vV1 = toStorylineV1(r2v);
assert.deepEqual(r2vV1.common.pictures, ["hero.png"]);
assert.deepEqual(r2vV1.common.audios, ["voice.wav"]);
assert.equal(r2vV1.segments[0].common, false);
assert.deepEqual(r2vV1.segments[0].exclude, ["hero.png"]);
assert.deepEqual(r2vV1.segments[0].audioDrive["voice.wav"], {
    role: "audio_drive",
    trimStart: 1,
    trimEnd: 2,
    timelineStart: 0.5,
});
const r2vBack = fromStorylineV1(r2vV1, { fps: 24 });
assert.equal(r2vBack.r2vCommon.refs[0].imageFile, "hero.png");
assert.equal(r2vBack.r2vCommon.refs[0].assetId, "hero.png");
assert.equal(r2vBack.segments[0].excludedCommonAssetIds[0], "hero.png");
assert.equal(r2vBack.audioRoles.segments.a["voice.wav"].role, "audio_drive");

const fl2v = {
    version: 5,
    timelineMode: "fl2v",
    global: { taskType: "fl2v", prompt: "" },
    shots: [
        {
            id: "s1",
            durationSec: 5,
            prompt: "first",
            negativePrompt: "bad video",
            seed: 3,
            startImage: { imageFile: "a.png", width: 0, height: 0 },
            endImage: { imageFile: "b.png", width: 0, height: 0 },
            contextLink: { schema: "previous_context_link_v1", enabled: false, visual: false, audio: false },
        },
        {
            id: "s2",
            durationSec: 7,
            prompt: "",
            negativePrompt: "bad video",
            seed: 4,
            startImage: { imageFile: "c.png", width: 0, height: 0 },
            endImage: null,
            contextLink: null,
        },
    ],
};
const fl2vV1 = toStorylineV1(fl2v);
assert.equal(fl2vV1.task, "fl2v");
assert.equal(fl2vV1.groups[0].first, "a.png");
assert.equal(fl2vV1.groups[0].last, "b.png");
assert.equal("prompt" in fl2vV1.groups[1], false);
const fl2vBack = fromStorylineV1(fl2vV1, { fps: 24 });
assert.equal(fl2vBack.shots.length, 2);
assert.equal(fl2vBack.totalFrames, 124 + 175);
assert.equal(fl2vBack.shots[1].startImage.imageFile, "c.png");
assert.equal(fl2vBack.shots[1].endImage, null);

const v2v = {
    version: 5,
    timelineMode: "video",
    global: { taskType: "v2v — Video to Video", prompt: "edit" },
    videoClips: [
        {
            id: "c0",
            fileName: "src.mp4",
            videoFile: "src.mp4",
            subfolder: "",
            type: "input",
            width: 1280,
            height: 720,
            duration: 10,
            nativeFps: 30,
            nativeFrameCount: 300,
            sourceFrameCount: 300,
            storageWidth: 864,
            storageHeight: 480,
        },
    ],
    video: { frameMap: [0, 1, 2, 3], deletedSourceRanges: [], storageWidth: 864, storageHeight: 480 },
    segments: [{ id: "v1", start: 0, length: 124, frameCount: 124, durationSec: 5, prompt: "go", seed: 1 }],
};
const v2vV1 = toStorylineV1(v2v);
assert.equal(v2vV1.task, "v2v");
assert.deepEqual(v2vV1.clips[0], {
    id: "c0",
    file: "src.mp4",
    duration: 10,
    width: 1280,
    height: 720,
    nativeFps: 30,
    nativeFrameCount: 300,
    sourceFrames: 300,
});
assert.deepEqual(v2vV1.video, { frameMap: [0, 1, 2, 3] });
assert.equal(v2vV1.segments[0].start, 0);
assert.equal(v2vV1.segments[0].length, 124);
assert.equal("duration" in v2vV1.segments[0], false);
const v2vBack = fromStorylineV1(v2vV1, { fps: 24 });
assert.equal(v2vBack.timelineMode, "video");
assert.equal(v2vBack.totalFrames, 4);
assert.equal(v2vBack.videoClips[0].videoFile, "src.mp4");
assert.deepEqual(v2vBack.video.frameMap, [0, 1, 2, 3]);
assert.equal(v2vBack.segments[0].length, 124);

const mixed = {
    version: 1,
    timelineMode: "mixed",
    nodeId: "12",
    global: {},
    segments: [
        {
            id: "m1",
            mode: "t2v",
            prompt: "",
            duration: 5,
            seed: 2,
            inputs: { resultRefs: [], identityPictures: [] },
            continuity: { visual: false, audio: false },
            backendTask: "t2v",
        },
        {
            id: "m2",
            mode: "t2v",
            prompt: "go",
            duration: 5,
            seed: 3,
            inputs: { resultRefs: [], identityPictures: [] },
            continuity: { visual: true, audio: false },
            backendTask: "t2v",
        },
    ],
    runSelectEnabled: true,
    runSelection: [1],
    output: { width: 864 },
};
const mixedV1 = toStorylineV1(mixed);
assert.equal(mixedV1.task, "mixed");
assert.equal("timelineMode" in mixedV1, false);
assert.equal("nodeId" in mixedV1, false);
assert.equal(mixedV1.segments[0].selected, false);
assert.equal("prompt" in mixedV1.segments[0], false);
assert.equal("backendTask" in mixedV1.segments[0], false);
assert.equal("inputs" in mixedV1.segments[0], false);
assert.equal("continuity" in mixedV1.segments[0], false);
const mixedBack = fromStorylineV1(mixedV1, { fps: 24 });
assert.equal(mixedBack.timelineMode, "mixed");
assert.equal(mixedBack.runSelectEnabled, true);
assert.deepEqual(mixedBack.runSelection, [1]);

// A hand-written v1 storyline with no continuity block gets the true/true default on
// every path; the root segment stays off because it has no previous context.
const bareGen = { version: 1, task: "t2v", segments: [{ id: "a", duration: 5 }, { id: "b", duration: 5 }] };
assert.equal("continuity" in bareGen.segments[1], false);
assert.equal(fromStorylineV1(bareGen, { fps: 24 }).segments[0].contextLink, undefined);
assert.deepEqual(fromStorylineV1(bareGen, { fps: 24 }).segments[1].contextLink, {
    schema: "previous_context_link_v1",
    enabled: true,
    visual: true,
    audio: true,
});

const bareFl2v = { version: 1, task: "fl2v", groups: [{ id: "g1", duration: 5 }, { id: "g2", duration: 5 }] };
assert.deepEqual(fromStorylineV1(bareFl2v, { fps: 24 }).shots[1].contextLink, {
    schema: "previous_context_link_v1",
    enabled: true,
    visual: true,
    audio: true,
});

const bareMixed = { version: 1, task: "mixed", prompt: "scene", seed: 4, segments: [{ id: "m1", mode: "t2v", duration: 5 }, { id: "m2", mode: "t2v", duration: 5 }] };
const bareMixedBack = fromStorylineV1(bareMixed, { fps: 24 });
assert.equal(bareMixedBack.version, 1);
assert.equal(bareMixedBack.prompt, "scene");
assert.equal(bareMixedBack.seed, 4);
assert.deepEqual(bareMixedBack.segments[0].continuity, { visual: false, audio: false });
assert.deepEqual(bareMixedBack.segments[1].continuity, { visual: true, audio: true });

// The writer uses the timeline frame rate, not a fixed 24, when a segment stores frames.
const at30 = legacyPromptBatch();
at30.frameRate = 30;
at30.segments[0].durationSec = 0;
at30.segments[0].frameCount = 153;
assert.equal(toStorylineV1(at30).segments[0].duration, 5.1);
assert.equal(toStorylineV1(at30, { fps: 30 }).segments[0].duration, 5.1);

console.log("storyline v1: ok");