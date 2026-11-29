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
    directorHasLauncherForNode,
    directorInlineUiForNode,
    hiddenWidgetsForNode,
    storylineWidgetNameForNode,
    continuityUiNodeForNode,
    editorNodeForNode,
    previewNodeForNode,
    postprocessNodeForNode,
    rendererNodeForNode,
    registerDirectorUi,
    unregisterDirectorUi,
    directorUiEntryForNode,
    directorUiEntryForNodeId,
    previewUiEntryForNode,
    allDirectorUiEntries,
    clearDirectorUiRegistry,
} = await import("../minimax_director_classes.mjs?boot=director_classes_v3");

// --- kind detection ---------------------------------------------------------

assert.equal(directorNodeKind({ type: DIRECTOR_CLASSES.combined }), "combined");
assert.equal(directorNodeKind({ comfyClass: DIRECTOR_CLASSES.editor }), "editor");
assert.equal(directorNodeKind(DIRECTOR_CLASSES.renderer), "renderer");
assert.equal(directorNodeKind({ nodeData: { name: DIRECTOR_CLASSES.preview } }), "preview");
assert.equal(directorNodeKind("SomeOtherNode"), null);

// --- per-kind ownership ---------------------------------------------------

// The combined node is the current single node: every table must match what the
// frontend does today, so behaviour is unchanged while the node files are not split.
assert.deepEqual(DIRECTOR_PAGES_BY_KIND.combined, ["generation", "postprocess", "live"]);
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
assert.deepEqual(directorSectionsForNode(renderer), [
    "bd_grp_render",
    "bd_grp_output",
    "bd_grp_perf",
    "bd_grp_motion",
]);
assert.deepEqual(directorPublicOutputsForNode(renderer), []);

// Every section id must have a member list, and every member list must start with its header.
for (const [section, members] of Object.entries(DIRECTOR_SECTION_GROUP_MEMBERS)) {
    assert.equal(members[0], section, `${section} member list must start with its header`);
}

// Persisted group-header positions stay valid for the combined node (the widget order
// the tests assert), and the Renderer's entries match its own widget order.
assert.deepEqual(directorGroupWidgetLayoutForNode({ type: DIRECTOR_CLASSES.combined }), [
    [1, "Sampling settings"],
    [10, "Motion Context"],
    [16, "Advanced sampling"],
    [17, "Performance"],
    [20, "Experimental"],
]);
assert.deepEqual(directorGroupWidgetLayoutForNode(editor), []);
assert.deepEqual(directorGroupWidgetLayoutForNode(renderer), [
    [1, "Rendering"],
    [6, "Output"],
    [11, "Performance"],
    [14, "Motion Context"],
]);
assert.deepEqual(directorGroupWidgetLayoutForNode({ type: DIRECTOR_CLASSES.postprocess }), []);
assert.deepEqual(directorGroupWidgetLayoutForNode(preview), []);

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

// Only the Editor has a modal page, so only it shows a button; the Postprocess and Preview
// nodes render their panel inside the node instead.
assert.equal(storylineWidgetNameForNode(editor), "storyline");
assert.equal(storylineWidgetNameForNode({ type: DIRECTOR_CLASSES.combined }), "timeline_data");
assert.deepEqual(hiddenWidgetsForNode(editor), ["storyline", "task_type", "total_frames"]);
assert.deepEqual(hiddenWidgetsForNode(renderer), []);
// The Postprocess node's model-name combos duplicate the panel selects, so they stay hidden.
assert.deepEqual(hiddenWidgetsForNode(postprocess), [
    "postprocess_config", "upscale_model", "latent_upscale_model",
]);
// The Preview node's settings live in the panel card at the top of the node, so the node body
// hides the widgets that duplicate it.
assert.deepEqual(hiddenWidgetsForNode(preview), [
    "enabled", "preview_frames", "preview_fps", "max_resolution", "jpeg_quality", "preview_every",
]);
assert.equal(directorHasLauncherForNode(editor), true);
assert.equal(directorHasLauncherForNode(renderer), false);
assert.equal(directorHasLauncherForNode(postprocess), false);
assert.equal(directorInlineUiForNode(postprocess), "postprocess");
assert.equal(directorInlineUiForNode(preview), "output");
// The Renderer has neither a modal page nor an inline panel, so it never gets an editor
// instance and never a DOM widget host: its widgets are the whole UI.
assert.equal(directorInlineUiForNode(renderer), null);

// Continuity is execution state: the Editor reaches the Renderer's widgets through the link.
assert.equal(rendererNodeForNode(editor, graph), renderer);
assert.equal(continuityUiNodeForNode(editor, graph), renderer);
assert.equal(continuityUiNodeForNode(renderer, graph), renderer);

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

// --- event routing --------------------------------------------------------

// The Preview node owns the output unit without an editor instance, so the run events resolve
// the panel through the entry (its own inline UI) and the wording through the linked Editor.
const timelineSource = fs.readFileSync(new URL("../minimax_timeline.js", import.meta.url), "utf8");
assert.ok(
    timelineSource.includes("return entry?.editor?.outputUi || entry?.ui || null;"),
    "run events must fall back to the entry's own inline panel",
);
assert.ok(
    timelineSource.includes("ui.consumePreview?.(detail)"),
    "preview events must reach the panel that owns it, not only an editor instance",
);
assert.ok(
    timelineSource.includes("function runStatusOwnerForEntry(entry, graph)"),
    "the run-status wording must be resolved through the linked Editor",
);

const outputUiSource = fs.readFileSync(new URL("../minimax_output_ui.mjs", import.meta.url), "utf8");
assert.ok(
    outputUiSource.includes(".mmx-output [hidden]"),
    "the live viewer switches between media and placeholder with the hidden attribute, which the panel CSS must not override",
);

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
        source.includes("minimax_director_classes.mjs?boot=director_classes_v3"),
        `${path} must import the classes module with the shared cache key`,
    );
    assert.ok(
        !source.includes('const DIRECTOR_CLASS = "BB_MiniMaxH3MotionDirector"'),
        `${path} must not hardcode the Director class string`,
    );
}

console.log("Director classes / UI ownership contract passed");
