import assert from "node:assert/strict";
import {
    ensureRunSelectionSerialized,
    runSelectionStateMatchesSerialized,
} from "../minimax_run_selection.mjs";

const mixedSerialized = JSON.stringify({
    timelineMode: "mixed",
    runSelectEnabled: true,
    runSelection: [0, 1],
});

const mixedEditor = {
    isMixedMode: () => true,
    timeline: {
        runSelectEnabled: false,
        runSelection: [],
    },
    mixedTimeline: {
        runSelectEnabled: true,
        runSelection: [0, 1],
    },
    timelineWidget: { value: mixedSerialized },
    flushTimelineSync() {
        this.timelineWidget.value = mixedSerialized;
    },
    normalizeRunSelection() {},
    _writeTimelineWidget() {
        this.timelineWidget.value = mixedSerialized;
    },
};

assert.equal(
    runSelectionStateMatchesSerialized(mixedEditor),
    true,
    "Mixed Mode must compare serialized run selection against editor.mixedTimeline",
);
assert.doesNotThrow(
    () => ensureRunSelectionSerialized(mixedEditor),
    "persisted Mixed workflows must queue without a false run-selection mismatch",
);

const normalEditor = {
    isMixedMode: () => false,
    timeline: {
        runSelectEnabled: true,
        runSelection: [2],
    },
    mixedTimeline: {
        runSelectEnabled: true,
        runSelection: [0, 1],
    },
    timelineWidget: {
        value: JSON.stringify({ runSelectEnabled: true, runSelection: [2] }),
    },
};

assert.equal(
    runSelectionStateMatchesSerialized(normalEditor),
    true,
    "Normal modes must continue using editor.timeline",
);

// Storyline v1 omits "selected" when it is true, so an enabled selection that covers
// every row must still match the serialized storyline.
const v1Editor = {
    isMixedMode: () => false,
    supportsRunSelect: () => true,
    timeline: {
        runSelectEnabled: true,
        runSelection: [0, 1],
        segments: [{ id: "a" }, { id: "b" }],
    },
    timelineWidget: {
        value: JSON.stringify({ version: 1, task: "t2v", segments: [{ id: "a" }, { id: "b" }] }),
    },
};
assert.equal(
    runSelectionStateMatchesSerialized(v1Editor),
    true,
    "a fully selected v1 storyline must not report a run-selection mismatch",
);

const v1PartialEditor = {
    ...v1Editor,
    timeline: { runSelectEnabled: true, runSelection: [1], segments: [{ id: "a" }, { id: "b" }] },
    timelineWidget: {
        value: JSON.stringify({
            version: 1,
            task: "t2v",
            segments: [{ id: "a", selected: false }, { id: "b" }],
        }),
    },
};
assert.equal(
    runSelectionStateMatchesSerialized(v1PartialEditor),
    true,
    "v1 deselected rows must match the in-memory selection",
);
assert.equal(
    runSelectionStateMatchesSerialized({
        ...v1PartialEditor,
        timelineWidget: {
            value: JSON.stringify({ version: 1, task: "t2v", segments: [{ id: "a" }, { id: "b" }] }),
        },
    }),
    false,
    "a stale v1 storyline must still be reported as a mismatch",
);

console.log("run selection tests passed");
