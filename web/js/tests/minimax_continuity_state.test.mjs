import assert from "node:assert/strict";
import { resolveContinuityUiState } from "../minimax_continuity_ui.mjs";

// Editor path: the segment count is known while editing, so a one-segment workflow
// shows the message and keeps the continuity controls hidden.
const single = resolveContinuityUiState({ taskKey: "t2v", segmentCount: 1 });
assert.equal(single.segmentCountKnown, true);
assert.equal(single.mode, "single");
assert.equal(single.showSingleSegmentMessage, true);
assert.equal(single.showSourceBridge, false);
assert.equal(single.showMotionContext, false);
assert.equal(single.showContextFrames, false);
assert.equal(single.showAudioContinuation, false);
assert.equal(single.showColorReanchor, false);

// Renderer path: the node has no segment list at UI time, so every continuity control
// stays available. The backend applies them only when the executed storyline has
// more than one segment.
const renderer = resolveContinuityUiState({ taskKey: "t2v", segmentCountKnown: false });
assert.equal(renderer.segmentCountKnown, false);
assert.equal(renderer.mode, "motion_context_task");
assert.equal(renderer.showSingleSegmentMessage, false);
assert.equal(renderer.showSourceBridge, true);
assert.equal(renderer.showMotionContext, true);
assert.equal(renderer.showContextFrames, true);
assert.equal(renderer.showAudioContinuation, true);
assert.equal(renderer.showColorReanchor, true);
assert.equal(renderer.motionContextControlEnabled, true);

// A control gated by the motion toggle is still gated by its own value, not by the count.
assert.equal(renderer.contextFramesControlEnabled, false);
assert.equal(
    resolveContinuityUiState({
        taskKey: "t2v",
        segmentCountKnown: false,
        motionContextEnabled: true,
    }).contextFramesControlEnabled,
    true,
    "The Renderer must keep the context length usable without a known segment count",
);

console.log("continuity state tests passed");
