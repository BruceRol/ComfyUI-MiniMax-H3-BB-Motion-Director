import assert from "node:assert/strict";
import fs from "node:fs";

const {
    DIRECTOR_CLASSES,
    DIRECTOR_PAGES_BY_KIND,
    DIRECTOR_OUTPUT_PARTS_BY_KIND,
    DIRECTOR_SECTION_IDS_BY_KIND,
    DIRECTOR_PUBLIC_OUTPUTS_BY_KIND,
    DIRECTOR_SECTION_GROUP_MEMBERS,
    directorNodeKind,
    directorPagesForNode,
    directorOutputPartsForNode,
    directorSectionsForNode,
    directorPublicOutputsForNode,
    directorGroupWidgetLayoutForNode,
    editorNodeForNode,
    previewNodeForNode,
    postprocessNodeForNode,
    registerDirectorUi,
    unregisterDirectorUi,
    directorUiEntryForNode,
    directorUiEntryForNodeId,
    previewUiEntryForNode,
    allDirectorUiEntries,
    clearDirectorUiRegistry,
} = await import("../minimax_director_classes.mjs?boot=director_classes_v1");

// --- kind detection ---------------------------------------------------------

assert.equal(directorNodeKind({ type: DIRECTOR_CLASSES.combined }), "combined");
assert.equal(directorNodeKind({ comfyClass: DIRECTOR_CLASSES.editor }), "editor");
assert.equal(directorNodeKind(DIRECTOR_CLASSES.renderer), "renderer");
assert.equal(directorNodeKind({ nodeData: { name: DIRECTOR_CLASSES.preview } }), "preview");
assert.equal(directorNodeKind("SomeOtherNode"), null);

// --- per-kind ownership ---------------------------------------------------

// The combined node is the current single node: every table must match what the
// frontend does today, so behaviour is unchanged while the node files are not split.
assert.deepEqual(DIRECTOR_PAGES_BY_KIND.combined, ["generation", "postprocess", "live", "results"]);
assert.deepEqual(DIRECTOR_OUTPUT_PARTS_BY_KIND.combined, ["live", "results"]);
assert.deepEqual(DIRECTOR_SECTION_IDS_BY_KIND.combined, [
    "bd_grp_sample",
    "bd_grp_motion",
    "mmx_postprocess_group",
    "bd_grp_perf",
]);
assert.deepEqual(DIRECTOR_PUBLIC_OUTPUTS_BY_KIND.combined, ["images", "audio", "fps"]);

// The Editor shows only its Generation page and keeps its storyline output.
const editor = { id: "10", type: DIRECTOR_CLASSES.editor };
assert.deepEqual(directorPagesForNode(editor), ["generation"]);
assert.deepEqual(directorOutputPartsForNode(editor), []);
assert.deepEqual(directorPublicOutputsForNode(editor), ["storyline"]);

// The Preview node owns the live/results unit (run status, report panel) and has no modal.
const preview = { id: "11", type: DIRECTOR_CLASSES.preview };
assert.deepEqual(directorPagesForNode(preview), []);
assert.deepEqual(directorOutputPartsForNode(preview), ["live", "results"]);

// The Renderer has no settings button and no Results part.
const renderer = { id: "12", type: DIRECTOR_CLASSES.renderer };
assert.deepEqual(directorPagesForNode(renderer), []);
assert.deepEqual(directorOutputPartsForNode(renderer), []);
assert.deepEqual(directorSectionsForNode(renderer), ["bd_grp_output", "bd_grp_perf", "bd_grp_motion"]);
assert.deepEqual(directorPublicOutputsForNode(renderer), []);

// Every section id must have a member list, and every member list must start with its header.
for (const [section, members] of Object.entries(DIRECTOR_SECTION_GROUP_MEMBERS)) {
    assert.equal(members[0], section, `${section} member list must start with its header`);
}

// Persisted group-header positions stay valid for the combined node (the widget order
// the tests assert), and the other kinds have no persisted group layout yet.
assert.deepEqual(directorGroupWidgetLayoutForNode({ type: DIRECTOR_CLASSES.combined }), [
    [1, "Sampling settings"],
    [10, "Motion Context"],
    [16, "Advanced sampling"],
    [17, "Performance"],
    [20, "Experimental"],
]);
assert.deepEqual(directorGroupWidgetLayoutForNode(editor), []);

// --- graph resolvers ------------------------------------------------------

// LiteGraph stores links either as arrays [id, originId, originSlot, targetId, targetSlot, type]
// or as objects. Both shapes must resolve.
const graph = {
    _nodes: [editor, renderer, preview],
    links: {
        1: [1, editor.id, 0, renderer.id, 0, "STRING"],
        2: { id: 2, origin_id: preview.id, origin_slot: 0, target_id: renderer.id, target_slot: 1 },
    },
};

renderer.inputs = [
    { name: "storyline", type: "STRING", link: 1 },
    { name: "preview", type: "BB_MM_H3_PREVIEW", link: 2 },
];
editor.outputs = [{ name: "storyline", links: [1] }];
preview.outputs = [{ name: "preview", links: [2] }];

assert.equal(editorNodeForNode(renderer, graph), editor);
assert.equal(editorNodeForNode(editor, graph), editor);
assert.equal(previewNodeForNode(renderer, graph), preview);
assert.equal(previewNodeForNode(preview, graph), preview);
// Unconnected optional inputs resolve to nothing: postprocess OFF.
assert.equal(postprocessNodeForNode(renderer, graph), null);

// A Postprocess node resolves through the Renderer that consumes its output.
const postprocess = {
    id: "13",
    type: DIRECTOR_CLASSES.postprocess,
    outputs: [{ name: "postprocess", links: [3] }],
};
graph._nodes.push(postprocess);
graph.links[3] = [3, postprocess.id, 0, renderer.id, 2, "BB_MM_H3_POSTPROCESS"];
renderer.inputs.push({ name: "postprocess", type: "BB_MM_H3_POSTPROCESS", link: 3 });
assert.equal(postprocessNodeForNode(postprocess, graph), postprocess);
assert.equal(editorNodeForNode(postprocess, graph), editor);

// --- UI registry ----------------------------------------------------------

clearDirectorUiRegistry();
const editorUi = { name: "editor-ui" };
const previewUi = { name: "preview-ui" };
registerDirectorUi(editor, editorUi, { label: "editor-instance" });
registerDirectorUi(preview, previewUi, null);

assert.equal(directorUiEntryForNode(editor, graph).ui, editorUi);
// The Editor owns no part, so the visible output UI comes from the linked Preview node.
assert.equal(previewUiEntryForNode(editor, graph).ui, previewUi);
assert.equal(previewUiEntryForNode(renderer, graph).ui, previewUi);

// Without a Preview node the Editor owns the unit again.
const standaloneEditor = { id: "20", type: DIRECTOR_CLASSES.editor };
const standaloneGraph = { _nodes: [standaloneEditor], links: {} };
registerDirectorUi(standaloneEditor, editorUi, { label: "standalone" });
assert.equal(previewUiEntryForNode(standaloneEditor, standaloneGraph).ui, editorUi);

assert.equal(allDirectorUiEntries().length, 3);
assert.ok(unregisterDirectorUi(preview));
// Without its own entry the Preview node still resolves to the Editor that owns the run.
assert.equal(directorUiEntryForNodeId(preview.id), null);
assert.equal(directorUiEntryForNode(preview, graph).nodeId, editor.id);
assert.equal(allDirectorUiEntries().length, 2);
clearDirectorUiRegistry();

// --- boot key -------------------------------------------------------------

const importers = [
    "web/js/minimax_timeline.js",
    "web/js/minimax_director_sections.js",
    "web/js/minimax_director_outputs.js",
    "web/js/minimax_sampling_ui.js",
    "web/js/minimax_material_library.js",
    "web/js/zz_minimax_director_runtime_fix.js",
    "web/js/zz_minimax_audio_drive_ui.js",
];
for (const path of importers) {
    const source = fs.readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
    assert.ok(
        source.includes("minimax_director_classes.mjs?boot=director_classes_v1"),
        `${path} must import the classes module with the shared cache key`,
    );
    assert.ok(
        !source.includes('const DIRECTOR_CLASS = "BB_MiniMaxH3MotionDirector"'),
        `${path} must not hardcode the Director class string`,
    );
}

console.log("Director classes / UI ownership contract passed");
