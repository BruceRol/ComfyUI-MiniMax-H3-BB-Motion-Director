import { isStorylineV1 } from "./minimax_storyline_v1.mjs?boot=storyline_v1";

export const RUN_SELECTION_MISMATCH_ERROR = "Motion Director internal run-selection state mismatch.";

function normalizedSelection(value) {
    if (!Array.isArray(value)) return [];
    return [...new Set(value
        .map((index) => Number.parseInt(index, 10))
        .filter((index) => Number.isInteger(index) && index >= 0))]
        .sort((left, right) => left - right);
}

function rowList(source) {
    if (Array.isArray(source?.segments)) return source.segments;
    if (Array.isArray(source?.groups)) return source.groups;
    if (Array.isArray(source?.shots)) return source.shots;
    return null;
}

// Run Selection off means every row runs, and an enabled selection that covers every row
// means the same thing. Storyline v1 cannot tell those two apart because it omits
// "selected" when it is true, so the guard compares what would actually execute.
function effectiveSelection(enabled, selection, count) {
    if (!enabled) return null;
    const normalized = normalizedSelection(selection);
    return count != null && normalized.length === count ? null : normalized;
}

function sameSelection(left, right) {
    if (left == null || right == null) return left === right;
    return left.length === right.length && left.every((value, index) => value === right[index]);
}

function activeRunSelectionTimeline(editor) {
    if (editor?.isMixedMode?.()) {
        return editor?.mixedTimeline ?? editor?.timeline;
    }
    return editor?.timeline;
}

function memoryRunSelectionState(editor) {
    const timeline = activeRunSelectionTimeline(editor);
    // Match execution serialization semantics: a hidden/stale Run Selection
    // state must not participate when the current mode/segment count does not
    // support selective execution.
    const supported = typeof editor?.supportsRunSelect === "function"
        ? !!editor.supportsRunSelect()
        : true;
    const enabled = supported && !!timeline?.runSelectEnabled;
    return {
        enabled,
        // When Run Selection is off or unsupported, runSelection is remembered
        // UI state only. Execution serialization canonicalizes it to [].
        selection: enabled ? normalizedSelection(timeline?.runSelection) : [],
        count: rowList(timeline)?.length ?? null,
    };
}

function serializedRunSelectionState(editor) {
    try {
        const payload = JSON.parse(String(editor?.timelineWidget?.value || "{}"));
        const rows = rowList(payload);
        const count = rows ? rows.length : null;
        if (isStorylineV1(payload)) {
            // v1 writes only the rows that do NOT run.
            const deselected = (rows || [])
                .map((row, index) => (row?.selected === false ? index : null))
                .filter((index) => index != null);
            const effective = deselected.length
                ? normalizedSelection((rows || []).map((_, index) => index).filter((index) => !deselected.includes(index)))
                : null;
            return { effective, count };
        }
        const enabled = !!payload.runSelectEnabled;
        return { effective: effectiveSelection(enabled, payload.runSelection, count), count };
    } catch {
        return null;
    }
}

export function runSelectionStateMatchesSerialized(editor) {
    const memory = memoryRunSelectionState(editor);
    const serialized = serializedRunSelectionState(editor);
    if (!serialized) return false;
    if (memory.count != null && serialized.count != null && memory.count !== serialized.count) return false;
    return sameSelection(
        effectiveSelection(memory.enabled, memory.selection, memory.count),
        serialized.effective,
    );
}

function writeTimelineSynchronously(editor) {
    if (!editor?.timelineWidget || typeof editor?._writeTimelineWidget !== "function") {
        throw new Error(RUN_SELECTION_MISMATCH_ERROR);
    }
    clearTimeout(editor._syncTimer);
    editor._syncTimer = null;
    editor._writeTimelineWidget();
}

export function commitRunSelectionMutation(editor, mutation) {
    try {
        if (typeof mutation === "function") mutation();
        editor?.normalizeRunSelection?.();
        writeTimelineSynchronously(editor);
    } catch {
        throw new Error(RUN_SELECTION_MISMATCH_ERROR);
    }
    if (!runSelectionStateMatchesSerialized(editor)) {
        throw new Error(RUN_SELECTION_MISMATCH_ERROR);
    }
}

export function ensureRunSelectionSerialized(editor) {
    // Flush ordinary debounced timeline edits first. Run Selection itself is
    // normally already current because every execution-semantic mutation uses
    // commitRunSelectionMutation().
    try {
        editor?.flushTimelineSync?.();
    } catch {
        throw new Error(RUN_SELECTION_MISMATCH_ERROR);
    }
    if (runSelectionStateMatchesSerialized(editor)) return;

    try {
        editor?.normalizeRunSelection?.();
        writeTimelineSynchronously(editor);
    } catch {
        throw new Error(RUN_SELECTION_MISMATCH_ERROR);
    }
    if (!runSelectionStateMatchesSerialized(editor)) {
        throw new Error(RUN_SELECTION_MISMATCH_ERROR);
    }
}
