// Node kinds, per-kind UI ownership and the node_id-keyed resolvers for the split
// Director nodes. The single node (BB_MiniMaxH3MotionDirector) is the "combined"
// kind and owns every part, so behaviour is unchanged while the node files are not
// split yet.
//
// The value -> kind map, the page/part/section/output tables and the graph resolvers
// are the single source of truth for the frontend: every consumer asks a node which
// kind it is instead of comparing a hardcoded class string.
//
// Ownership rule for the run status and the report panel: the Live Preview / Results
// output UI is one unit mounted by exactly one node (the combined node, or the linked
// Preview node once it exists). Run status, run selection bar and the report panel are
// parts of that unit, so they belong to the node that mounts it. The Editor keeps the
// run *state* (run selection, progress formatting) and reaches the elements through
// the registry, which keeps a single shared instance instead of two competing ones.

export const DIRECTOR_CLASSES = Object.freeze({
    combined: "BB_MiniMaxH3MotionDirector",
    editor: "BB_MiniMaxH3MotionDirectorEditor",
    renderer: "BB_MiniMaxH3MotionDirectorRenderer",
    postprocess: "BB_MiniMaxH3MotionDirectorPostprocess",
    preview: "BB_MiniMaxH3MotionDirectorPreview",
});

export const DIRECTOR_NODE_KINDS = Object.freeze(Object.keys(DIRECTOR_CLASSES));

const KIND_BY_CLASS = new Map(
    Object.entries(DIRECTOR_CLASSES).map(([kind, name]) => [name, kind]),
);

export function directorNodeClass(node) {
    return String(node?.comfyClass || node?.type || node?.nodeData?.name || "");
}

export function directorKindByName(name) {
    return KIND_BY_CLASS.get(String(name ?? "")) || null;
}

export function directorNodeKind(node) {
    if (typeof node === "string") return directorKindByName(node);
    return directorKindByName(node?.comfyClass || node?.type || node?.nodeData?.name);
}

export function isDirectorNode(node) {
    return directorNodeKind(node) != null;
}

export function isDirectorNodeDef(nodeType, nodeData) {
    const name = String(nodeData?.name || nodeType?.comfyClass || "");
    return KIND_BY_CLASS.has(name);
}

// Modal pages each kind shows. The Editor shows only the Generation page; the Preview
// node has no modal at all because its preview is a DOM widget inside the node.
export const DIRECTOR_PAGES_BY_KIND = Object.freeze({
    // The output panel is one unit with one tab bar, so the combined node no longer needs a
    // separate Results page: the panel's tab bar selects the live or the segment section.
    combined: Object.freeze(["generation", "postprocess", "live"]),
    editor: Object.freeze(["generation"]),
    renderer: Object.freeze([]),
    postprocess: Object.freeze(["postprocess"]),
    preview: Object.freeze([]),
});

// Output-UI parts each kind mounts. Exactly one node mounts the whole unit, so the
// run status / run selection bar / report panel follow that node.
export const DIRECTOR_OUTPUT_PARTS_BY_KIND = Object.freeze({
    combined: Object.freeze(["live", "results"]),
    editor: Object.freeze([]),
    renderer: Object.freeze([]),
    postprocess: Object.freeze([]),
    preview: Object.freeze(["live", "results"]),
});

// Kinds that show the launcher button. Only the Editor has a modal page, so only it is
// openable; the Postprocess and Preview nodes render their panel inside the node, and the
// Renderer has no page at all because its report goes to the console.
export const DIRECTOR_LAUNCHER_BY_KIND = Object.freeze({
    combined: true,
    editor: true,
    renderer: false,
    postprocess: false,
    preview: false,
});

// Panel mounted inside the node's own DOM widget instead of a modal page.
export const DIRECTOR_INLINE_UI_BY_KIND = Object.freeze({
    combined: null,
    editor: null,
    renderer: null,
    postprocess: "postprocess",
    preview: "output",
});

// Storyline widget name per kind. The Editor's contract is the storyline JSON; the
// combined node still uses the legacy name, so both work while the split is in progress.
export const DIRECTOR_STORYLINE_WIDGET_BY_KIND = Object.freeze({
    combined: "timeline_data",
    editor: "storyline",
});

// Widgets hidden inside the node body, per kind. The Editor shows only its DOM widget:
// the storyline JSON and the two hidden widgets the Generation page writes are not settings.
export const DIRECTOR_HIDDEN_WIDGETS_BY_KIND = Object.freeze({
    combined: Object.freeze([
        "timeline_data", "total_frames", "width", "height", "ref_max_size",
        "task_type", "global_prompt", "frame_rate", "cfg", "postprocess_config",
    ]),
    editor: Object.freeze(["storyline", "task_type", "total_frames"]),
    // The split Renderer has no hidden widget: every input it takes is a visible widget or a
    // connection. Only the combined node still hides the legacy settings widgets.
    renderer: Object.freeze([]),
    // The model-name combos are hidden too: the in-node panel already shows the same selects,
    // so the panel is the only visible source for them.
    postprocess: Object.freeze(["postprocess_config", "upscale_model", "latent_upscale_model"]),
    // The settings are the panel inputs: the node keeps its widgets for execution, but the
    // DOM panel is the only visible source for them.
    preview: Object.freeze([
        "enabled",
        "preview_frames",
        "preview_fps",
        "max_resolution",
        "jpeg_quality",
        "preview_every",
    ]),
});

// Group headers each kind draws a frame around.
export const DIRECTOR_SECTION_IDS_BY_KIND = Object.freeze({
    combined: Object.freeze([
        "bd_grp_sample",
        "bd_grp_motion",
        "mmx_postprocess_group",
        "bd_grp_perf",
    ]),
    editor: Object.freeze([]),
    renderer: Object.freeze([
        "bd_grp_render",
        "bd_grp_output",
        "bd_grp_perf",
        "bd_grp_motion",
    ]),
    postprocess: Object.freeze(["mmx_postprocess_group"]),
    preview: Object.freeze([]),
});

// Widget names inside each section frame (header first).
export const DIRECTOR_SECTION_GROUP_MEMBERS = Object.freeze({
    bd_grp_sample: Object.freeze(["bd_grp_sample"]),
    bd_grp_motion: Object.freeze([
        "bd_grp_motion",
        "motion_context_enabled",
        "context_length",
        "source_overlap_frames",
        "audio_context_enabled",
        "color_reanchor_enabled",
        "pin_renorm_enabled",
        "mmx_pin_renorm_proxy",
    ]),
    mmx_postprocess_group: Object.freeze([
        "mmx_postprocess_group",
        "mmx_global_refine_proxy",
        "mmx_global_refine_summary",
    ]),
    bd_grp_perf: Object.freeze(["bd_grp_perf", "clear_vram_between_segments", "low_ram"]),
    bd_grp_render: Object.freeze([
        "bd_grp_render",
        "width",
        "height",
        "fps",
        "cfg",
    ]),
    bd_grp_output: Object.freeze([
        "bd_grp_output",
        "dirname_prefix",
        "export_mode",
        "pix_fmt",
        "crf",
    ]),
});

// Public output slots each kind keeps. The Editor's storyline output is its own
// contract, so it must never be stripped.
export const DIRECTOR_PUBLIC_OUTPUTS_BY_KIND = Object.freeze({
    combined: Object.freeze(["images", "audio", "fps"]),
    editor: Object.freeze(["storyline"]),
    renderer: Object.freeze([]),
    postprocess: Object.freeze(["postprocess"]),
    preview: Object.freeze(["preview"]),
});

// Persisted group-header widget positions, per kind, matching each node's widget order.
// Only the combined node exists today; the other kinds stay empty until their node files
// define the widget order.
export const DIRECTOR_GROUP_WIDGET_LAYOUT_BY_KIND = Object.freeze({
    combined: Object.freeze([
        [1, "Sampling settings"],
        [10, "Motion Context"],
        [16, "Advanced sampling"],
        [17, "Performance"],
        [20, "Experimental"],
    ]),
    editor: Object.freeze([]),
    // Renderer widget order: storyline, Rendering group (canvas, FPS, CFG), Output group
    // (subdirectory, export mode, pixel format, CRF), Performance, Continuity. Model
    // connections are slots, so they are not counted here, and the Editor's hidden
    // task_type / total_frames widgets are not part of this node.
    renderer: Object.freeze([
        [1, "Rendering"],
        [6, "Output"],
        [11, "Performance"],
        [14, "Motion Context"],
    ]),
    postprocess: Object.freeze([]),
    preview: Object.freeze([]),
});

export function directorPagesForKind(kind) {
    return DIRECTOR_PAGES_BY_KIND[kind] || [];
}

export function directorHasLauncherForKind(kind) {
    return !!DIRECTOR_LAUNCHER_BY_KIND[kind];
}

export function directorInlineUiForKind(kind) {
    return DIRECTOR_INLINE_UI_BY_KIND[kind] || null;
}

export function directorHasLauncherForNode(node) {
    return directorHasLauncherForKind(directorNodeKind(node));
}

export function directorInlineUiForNode(node) {
    return directorInlineUiForKind(directorNodeKind(node));
}

export function storylineWidgetNameForNode(node) {
    return DIRECTOR_STORYLINE_WIDGET_BY_KIND[directorNodeKind(node)]
        || DIRECTOR_STORYLINE_WIDGET_BY_KIND.combined;
}

export function hiddenWidgetsForNode(node) {
    return DIRECTOR_HIDDEN_WIDGETS_BY_KIND[directorNodeKind(node)]
        || DIRECTOR_HIDDEN_WIDGETS_BY_KIND.combined;
}

export function directorOutputPartsForKind(kind) {
    return DIRECTOR_OUTPUT_PARTS_BY_KIND[kind] || [];
}

export function directorSectionsForKind(kind) {
    return DIRECTOR_SECTION_IDS_BY_KIND[kind] || [];
}

export function directorPublicOutputsForKind(kind) {
    return DIRECTOR_PUBLIC_OUTPUTS_BY_KIND[kind] || [];
}

export function directorGroupWidgetLayoutForKind(kind) {
    return DIRECTOR_GROUP_WIDGET_LAYOUT_BY_KIND[kind] || [];
}

export function directorGroupWidgetLayoutForNode(node) {
    return directorGroupWidgetLayoutForKind(directorNodeKind(node));
}

export function directorPagesForNode(node) {
    return directorPagesForKind(directorNodeKind(node));
}

export function directorOutputPartsForNode(node) {
    return directorOutputPartsForKind(directorNodeKind(node));
}

export function directorSectionsForNode(node) {
    return directorSectionsForKind(directorNodeKind(node));
}

export function directorPublicOutputsForNode(node) {
    return directorPublicOutputsForKind(directorNodeKind(node));
}

// ---------------------------------------------------------------------------
// Graph resolvers (keyed by node id, never by a single global instance)
// ---------------------------------------------------------------------------

function graphNodes(graph) {
    return graph?._nodes ?? graph?.nodes ?? [];
}

export function findDirectorNodeById(nodeId, graph) {
    const id = String(nodeId ?? "");
    if (!id) return null;
    for (const node of graphNodes(graph)) {
        if (String(node?.id) === id) return node;
    }
    return null;
}

function linkIdOf(link) {
    if (Array.isArray(link)) return link[0];
    return link?.id;
}

function linkEnds(link) {
    if (Array.isArray(link)) return { originId: link[1], targetId: link[3] };
    return {
        originId: link?.origin_id ?? link?.originId,
        targetId: link?.target_id ?? link?.targetId,
    };
}

function linkById(graph, id) {
    const links = graph?.links;
    if (!links) return null;
    if (!Array.isArray(links)) return links[id] ?? null;
    return links.find((link) => String(linkIdOf(link)) === String(id)) || null;
}

export function directorInputSourceNode(node, inputName, graph) {
    const input = (node?.inputs || []).find((item) => String(item?.name) === String(inputName));
    if (input?.link == null) return null;
    const ends = linkEnds(linkById(graph, input.link));
    return ends?.originId == null ? null : findDirectorNodeById(ends.originId, graph);
}

export function directorOutputTargetNodes(node, graph) {
    const targets = [];
    for (const output of node?.outputs || []) {
        for (const link of output?.links || []) {
            const ends = linkEnds(linkById(graph, link));
            const target = ends?.targetId == null ? null : findDirectorNodeById(ends.targetId, graph);
            if (target) targets.push(target);
        }
    }
    return targets;
}

/** The Editor a node's events belong to. The Editor (and the combined node) is its own owner. */
export function editorNodeForNode(node, graph) {
    const kind = directorNodeKind(node);
    if (kind === "editor" || kind === "combined") return node;

    const linked = directorInputSourceNode(node, "storyline", graph);
    const linkedKind = directorNodeKind(linked);
    if (linkedKind === "editor" || linkedKind === "combined") return linked;

    // Postprocess and Preview have no storyline input: resolve through the Renderer
    // that consumes their output.
    for (const target of directorOutputTargetNodes(node, graph)) {
        if (directorNodeKind(target) !== "renderer") continue;
        const editor = editorNodeForNode(target, graph);
        if (editor) return editor;
    }
    return null;
}

export function linkedNodeOfKind(node, inputName, kind, graph) {
    const linked = directorInputSourceNode(node, inputName, graph);
    return directorNodeKind(linked) === kind ? linked : null;
}

export function previewNodeForNode(node, graph) {
    const kind = directorNodeKind(node);
    if (kind === "preview") return node;
    return linkedNodeOfKind(node, "preview", "preview", graph);
}

export function postprocessNodeForNode(node, graph) {
    const kind = directorNodeKind(node);
    if (kind === "postprocess") return node;
    return linkedNodeOfKind(node, "postprocess", "postprocess", graph);
}

/** The Renderer that executes a node's storyline. The Renderer is its own owner. */
export function rendererNodeForNode(node, graph) {
    const kind = directorNodeKind(node);
    if (kind === "renderer") return node;
    for (const target of directorOutputTargetNodes(node, graph)) {
        if (directorNodeKind(target) === "renderer") return target;
    }
    return null;
}

/**
 * The node whose widgets carry the continuity values the Generation page edits.
 * Continuity is execution state, so it lives on the Renderer and the Editor reaches it
 * through the link. The combined node is its own owner.
 */
export function continuityUiNodeForNode(node, graph) {
    return rendererNodeForNode(node, graph) || node;
}

// ---------------------------------------------------------------------------
// UI registry, keyed by node id
// ---------------------------------------------------------------------------

const directorUiByNode = new Map();

export function registerDirectorUi(node, ui, editor = null) {
    if (node == null) return null;
    const entry = {
        nodeId: String(node.id),
        kind: directorNodeKind(node),
        node,
        ui: ui || null,
        editor: editor || ui?.editor || null,
    };
    directorUiByNode.set(entry.nodeId, entry);
    return entry;
}

export function unregisterDirectorUi(node) {
    if (node == null) return false;
    return directorUiByNode.delete(String(node.id));
}

export function directorUiEntryForNodeId(nodeId) {
    return directorUiByNode.get(String(nodeId ?? "")) || null;
}

/** The entry that owns the visible UI for a node: its own, else its Editor's. */
export function directorUiEntryForNode(node, graph) {
    const own = directorUiEntryForNodeId(node?.id);
    if (own) return own;
    const editor = editorNodeForNode(node, graph);
    return editor ? directorUiEntryForNodeId(editor.id) : null;
}

/** Live preview / results / report owner: the linked Preview node when it has a UI. */
export function previewUiEntryForNode(node, graph) {
    const preview = previewNodeForNode(node, graph);
    const entry = preview ? directorUiEntryForNodeId(preview.id) : null;
    if (entry) return entry;

    // An Editor has no preview input: the Preview node showing its run is the one linked
    // to a Renderer that consumes the Editor's storyline.
    for (const target of directorOutputTargetNodes(node, graph)) {
        if (directorNodeKind(target) !== "renderer") continue;
        const linkedPreview = previewNodeForNode(target, graph);
        const targetEntry = linkedPreview ? directorUiEntryForNodeId(linkedPreview.id) : null;
        if (targetEntry) return targetEntry;
    }

    return directorUiEntryForNode(node, graph);
}

export function allDirectorUiEntries() {
    return [...directorUiByNode.values()];
}

export function clearDirectorUiRegistry() {
    directorUiByNode.clear();
}
