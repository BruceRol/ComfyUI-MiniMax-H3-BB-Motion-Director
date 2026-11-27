import assert from "node:assert/strict";
import fs from "node:fs";
import {
    normalizeSeedValue,
    randomSeedValue,
    newBatchSegment,
} from "../minimax_gen_timeline.js";
import { newMixedSegment, normalizeMixedTimeline } from "../minimax_mixed_state.mjs";

assert.equal(normalizeSeedValue("12345"), 12345);
assert.equal(normalizeSeedValue(7.9), 7);
assert.equal(normalizeSeedValue(-1), null);
assert.equal(normalizeSeedValue("abc"), null);
assert.equal(normalizeSeedValue(null), null);
assert.equal(normalizeSeedValue(Number.MAX_SAFE_INTEGER + 1), Number.MAX_SAFE_INTEGER);

// Random seeds must round-trip exactly through JSON.
for (let i = 0; i < 200; i += 1) {
    const seed = randomSeedValue();
    assert.ok(Number.isSafeInteger(seed), "random seed must be a safe integer");
    assert.equal(JSON.parse(JSON.stringify(seed)), seed);
}

const batch = newBatchSegment({ seed: "42" });
assert.equal(batch.seed, 42);
assert.equal(newBatchSegment().seed, null);

// There is no base seed in the storyline: the normalized Mixed root drops it, and
// every segment keeps its own seed (null = the Editor default seed).
const mixed = normalizeMixedTimeline({
    timelineMode: "mixed",
    global: { seed: 991, prompt: "hello" },
    segments: [
        { id: "a", mode: "t2v", duration: 5, seed: 1000 },
        { id: "b", mode: "i2v", duration: 5 },
    ],
}, { idFactory: () => "generated" });
assert.equal(mixed.global.seed, undefined);
assert.equal(mixed.global.prompt, "hello");
assert.equal(mixed.segments[0].seed, 1000);
assert.equal(mixed.segments[1].seed, null);
assert.equal(newMixedSegment({ idFactory: () => "generated" }).seed, null);
assert.equal(newMixedSegment({ idFactory: () => "generated", seed: "77" }).seed, 77);

// The Editor owns the storyline: the payload writes one explicit seed per segment,
// falling back to the Editor default seed (UI state, never storyline content).
const timeline = fs.readFileSync(new URL("../minimax_timeline.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
assert.ok(
    timeline.includes("function parseTimeline(raw, totalFrames, fps, defaultSeed = 0)"),
    "parseTimeline must take the Editor default seed",
);
assert.ok(
    !timeline.includes("data.global.seed"),
    "the parsed storyline has no base seed",
);
assert.ok(
    timeline.includes("seg.seed = normalizeSeedValue(seg.seed) ?? defaultSeedValue"),
    "every parsed segment falls back to the Editor default when it has no explicit seed",
);
assert.ok(
    timeline.includes("this._syncSeedState();"),
    "buildTimelinePayload must materialize seeds before serializing",
);
assert.ok(
    timeline.includes("for (const seg of this._seedSegments()) {\n            seg.seed = normalizeSeedValue(seg.seed) ?? fallback;"),
    "every segment carries its own seed in the payload",
);
assert.ok(
    timeline.includes("entry.isDefault ? this.getDefaultSeed() : this.segmentSeed(index)"),
    "the Global panel head edits the Editor default seed, the Segment head a segment",
);
assert.ok(
    timeline.includes("setDefaultSeed(seed)"),
    "applying the default seed sets every segment",
);
assert.ok(
    timeline.includes("for (const seg of segments) seg.seed = randomSeedValue()"),
    "\"Change seeds\" gives every segment a different seed",
);
assert.ok(
    !timeline.includes("seedMode"),
    "the storyline no longer carries a seed-control mode",
);
assert.ok(
    !timeline.includes('data-r="global-seed-row"'),
    "there is no shared base seed row",
);
assert.ok(
    timeline.includes('class="bd-actions bd-seed-actions"'),
    "\"Change seeds\" lives in its own toolbar group",
);
assert.ok(
    timeline.includes('.bd-actions:not(.bd-seed-actions), .bd-smart-split-msg'),
    "the seed group stays visible in Mixed mode",
);
assert.ok(
    timeline.includes('t("run.detailSeed", { seed: detail.seed })'),
    "the run detail line shows the seed the segment is sampling with",
);
assert.ok(timeline.includes('data-r="global-seed-field"'), "default seed next to the Global panel title");
assert.ok(timeline.includes('data-r="seg-seed-field"'), "seed next to the Segment panel title (v2v/rv2v)");
assert.ok(fl2vIncludes(), "seed next to the fl2v Duration field");
assert.ok(batchIncludes(), "seed next to the batch Seconds field");
assert.ok(mixedIncludes(), "seed next to the Mixed Duration field");

function fl2vIncludes() {
    const fl2v = fs.readFileSync(new URL("../minimax_fl2v.js", import.meta.url), "utf8");
    return fl2v.includes('data-r="shot-seed-field"') && fl2v.includes("editor.makeSeedControl(i)");
}

function batchIncludes() {
    const batchSource = fs.readFileSync(new URL("../minimax_image_batch.js", import.meta.url), "utf8");
    return batchSource.includes("editor.makeSeedControl(index)");
}

function mixedIncludes() {
    const mixedInputs = fs.readFileSync(new URL("../minimax_mixed_native_inputs.mjs", import.meta.url), "utf8");
    return mixedInputs.includes("appendSeed(head, seg, mutate, tr, ctx)")
        && mixedInputs.includes("seg.seed ?? ctx.defaultSeed ?? 0");
}

console.log("minimax_storyline_seeds.test.mjs: ok");
