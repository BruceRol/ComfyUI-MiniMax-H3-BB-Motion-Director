// Storyline v1: the compact, AI-authorable JSON the Editor writes.
//
// The Editor keeps its internal v5 state. Only the storyline widget value uses this
// format: seconds instead of frame counts, plain file strings instead of media
// objects, and no derived/empty blocks. `fromStorylineV1` expands it back to the v5
// shape the timeline UI and the Python plan builders already understand, so old
// workflows keep running.

export const STORYLINE_V1_VERSION = 1;

const H3_FRAME_STEP = 17;
const H3_FRAME_BASE = 5;
const CONTEXT_LINK_SCHEMA = "previous_context_link_v1";

// Continuity is the one storyline block that has a default: an absent block means both
// channels are on. The writer therefore omits it when it equals the default, and emits
// it whenever it differs (including both channels off). The root segment has no previous
// context, so it stays off and never carries a block.
export const DEFAULT_CONTINUITY = Object.freeze({ visual: true, audio: true });

function resolveTaskKey(value) {
    const text = String(value || "").trim().toLowerCase();
    const match = text.match(/(?:^|\b)(mixed|rv2v|fl2v|r2v|i2v|v2v|t2v)(?:\b|$)/);
    return match ? match[1] : "t2v";
}

function durationToFrames(seconds, fps = 24) {
    const rate = Math.max(1, Number(fps) || 24);
    const raw = Math.max(5, Math.round(Math.max(0.1, Number(seconds) || 0.1) * rate));
    const remainder = ((H3_FRAME_BASE - (raw % H3_FRAME_STEP)) % H3_FRAME_STEP + H3_FRAME_STEP) % H3_FRAME_STEP;
    return raw + remainder;
}

function secondsForSegment(segment, fps = 24) {
    const explicit = Number(segment?.durationSec);
    if (Number.isFinite(explicit) && explicit > 0) return explicit;
    const frames = Number(segment?.frameCount ?? segment?.length);
    if (!Number.isFinite(frames) || frames <= 0) return 0;
    return Math.round((frames / Math.max(1, Number(fps) || 24)) * 10) / 10;
}

function mediaPath(ref) {
    if (typeof ref === "string") return ref.trim();
    if (!ref || typeof ref !== "object") return "";
    const file = String(ref.imageFile || ref.audioFile || ref.videoFile || ref.fileName || "")
        .replace(/\\/g, "/")
        .trim();
    if (!file) return "";
    const subfolder = String(ref.subfolder || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    const path = subfolder && !file.startsWith(`${subfolder}/`) ? `${subfolder}/${file}` : file;
    return String(ref.type || "input").toLowerCase() === "output" ? `${path} [output]` : path;
}

function mediaRef(path, index, kind = "image") {
    const text = String(path || "").trim();
    if (!text) return null;
    const isOutput = text.endsWith(" [output]");
    const file = (isOutput ? text.slice(0, -" [output]".length) : text).replace(/\\/g, "/").trim();
    if (!file) return null;
    const slash = file.lastIndexOf("/");
    const name = slash >= 0 ? file.slice(slash + 1) : file;
    const subfolder = slash >= 0 ? file.slice(0, slash) : "";
    const key = kind === "audio" ? "audioFile" : kind === "video" ? "videoFile" : "imageFile";
    return {
        index,
        assetId: text,
        [key]: file,
        fileName: name,
        subfolder,
        type: isOutput ? "output" : "input",
    };
}

function mediaStrings(refs) {
    return (Array.isArray(refs) ? refs : []).map(mediaPath).filter(Boolean);
}

function addMedia(target, key, refs) {
    const values = mediaStrings(refs);
    if (values.length) target[key] = values;
}

function selectionIndices(timeline) {
    if (!timeline?.runSelectEnabled || !Array.isArray(timeline.runSelection)) return null;
    return new Set(timeline.runSelection
        .map((value) => Number.parseInt(value, 10))
        .filter((value) => Number.isInteger(value) && value >= 0));
}

function applySelection(row, selected, index) {
    if (selected && !selected.has(index)) row.selected = false;
    return row;
}

function contextLinkV1(link, index) {
    if (Number(index) <= 0) return null;
    const visual = !!link?.visual;
    const audio = !!link?.audio;
    if (visual === DEFAULT_CONTINUITY.visual && audio === DEFAULT_CONTINUITY.audio) return null;
    return { visual, audio };
}

/** assetId -> plain file string, for Common/Audio Drive keys. */
function assetPaths(timeline) {
    const map = new Map();
    const add = (refs) => {
        for (const ref of Array.isArray(refs) ? refs : []) {
            const id = String(ref?.assetId || ref?.asset_id || "");
            const path = mediaPath(ref);
            if (id && path) map.set(id, path);
        }
    };
    add(timeline?.global?.refs);
    add(timeline?.global?.refAudios);
    add(timeline?.global?.refVideos);
    add(timeline?.r2vCommon?.refs);
    add(timeline?.r2vCommon?.refAudios);
    add(timeline?.r2vCommon?.refVideos);
    for (const segment of timeline?.segments || []) {
        add(segment?.refs);
        add(segment?.refAudios);
        add(segment?.refVideos);
    }
    return map;
}

function driveConfigV1(raw, paths) {
    if (!raw || typeof raw !== "object") return null;
    const out = {};
    if (String(raw.role || "").toLowerCase() === "audio_drive") out.role = "audio_drive";
    const trimStart = Number(raw.trimStart ?? raw.trim_start ?? 0) || 0;
    const trimEnd = raw.trimEnd ?? raw.trim_end;
    const timelineStart = Number(raw.timelineStart ?? raw.timeline_start ?? 0) || 0;
    if (trimStart > 0) out.trimStart = trimStart;
    if (trimEnd != null && Number(trimEnd) > 0) out.trimEnd = Number(trimEnd);
    if (timelineStart > 0) out.timelineStart = timelineStart;
    return Object.keys(out).length ? out : null;
}

function driveBucketV1(bucket, paths) {
    const out = {};
    for (const [assetId, config] of Object.entries(bucket || {})) {
        const path = paths.get(String(assetId)) || String(assetId);
        const value = driveConfigV1(config, paths);
        if (path && value) out[path] = value;
    }
    return out;
}

function segmentV1(segment, options = {}) {
    const { fps = 24, includeDuration = true, paths = new Map(), index = 0 } = options;
    const row = {};
    if (segment?.id) row.id = String(segment.id);
    if (includeDuration) {
        const seconds = secondsForSegment(segment, fps);
        if (seconds > 0) row.duration = seconds;
    }
    if (segment?.prompt) row.prompt = String(segment.prompt);
    if (segment?.negativePrompt) row.negativePrompt = String(segment.negativePrompt);
    if (segment?.seed != null) row.seed = segment.seed;
    if (segment?.taskType) row.taskType = String(segment.taskType);
    addMedia(row, "pictures", segment?.refs);
    addMedia(row, "audios", segment?.refAudios);
    addMedia(row, "videos", segment?.refVideos);
    const image = mediaPath(segment?.genImage);
    if (image) row.image = image;
    if (segment?.useCommonAssets === false) row.common = false;
    const excluded = (segment?.excludedCommonAssetIds || [])
        .map((id) => paths.get(String(id)) || String(id))
        .filter(Boolean);
    if (excluded.length) row.exclude = excluded;
    const continuity = contextLinkV1(segment?.contextLink, index);
    if (continuity) row.continuity = continuity;
    return row;
}

function rootMedia(target, global = {}) {
    addMedia(target, "pictures", global.refs);
    addMedia(target, "audios", global.refAudios);
    addMedia(target, "videos", global.refVideos);
    const image = mediaPath(global.genImage);
    if (image) target.image = image;
}

function commonV1(r2vCommon = {}) {
    const out = {};
    addMedia(out, "pictures", r2vCommon.refs);
    addMedia(out, "audios", r2vCommon.refAudios);
    addMedia(out, "videos", r2vCommon.refVideos);
    return Object.keys(out).length ? out : null;
}

function audioDriveV1(timeline, storyline) {
    const roles = timeline.audioRoles || {};
    const paths = assetPaths(timeline);
    const globalDrive = driveBucketV1(roles.global, paths);
    if (Object.keys(globalDrive).length) storyline.audioDrive = globalDrive;
    for (const segment of timeline.segments || []) {
        const bucket = driveBucketV1(roles.segments?.[String(segment.id)], paths);
        if (!Object.keys(bucket).length) continue;
        const row = storyline.segments.find((item) => item.id === String(segment.id));
        if (row) row.audioDrive = bucket;
    }
}

function genToV1(timeline, task, fps = 24) {
    const out = { version: STORYLINE_V1_VERSION, task };
    const global = timeline.global || {};
    if (global.prompt) out.prompt = String(global.prompt);
    rootMedia(out, global);
    const common = commonV1(timeline.r2vCommon);
    if (common) out.common = common;
    const selected = selectionIndices(timeline);
    const paths = assetPaths(timeline);
    out.segments = (timeline.segments || []).map((segment, index) => (
        applySelection(segmentV1(segment, { fps, paths, index }), selected, index)
    ));
    audioDriveV1(timeline, out);
    return out;
}

function fl2vToV1(timeline, fps = 24) {
    const out = { version: STORYLINE_V1_VERSION, task: "fl2v" };
    const global = timeline.global || {};
    if (global.prompt) out.prompt = String(global.prompt);
    rootMedia(out, global);
    const selected = selectionIndices(timeline);
    out.groups = (timeline.shots || []).map((shot, index) => {
        const row = {};
        if (shot.id) row.id = String(shot.id);
        const seconds = secondsForSegment(shot, fps);
        if (seconds > 0) row.duration = seconds;
        if (shot.prompt) row.prompt = String(shot.prompt);
        if (shot.negativePrompt) row.negativePrompt = String(shot.negativePrompt);
        if (shot.seed != null) row.seed = shot.seed;
        const first = mediaPath(shot.startImage);
        const last = mediaPath(shot.endImage);
        if (first) row.first = first;
        if (last) row.last = last;
        const continuity = contextLinkV1(shot.contextLink, index);
        if (continuity) row.continuity = continuity;
        return applySelection(row, selected, index);
    });
    return out;
}

function videoClipV1(clip) {
    const row = {};
    if (clip?.id) row.id = String(clip.id);
    const file = mediaPath(clip);
    if (file) row.file = file;
    if (Number(clip?.duration) > 0) row.duration = Number(clip.duration);
    if (Number(clip?.width) > 0) row.width = Number(clip.width);
    if (Number(clip?.height) > 0) row.height = Number(clip.height);
    if (Number(clip?.nativeFps) > 0) row.nativeFps = Number(clip.nativeFps);
    if (Number(clip?.nativeFrameCount) > 0) row.nativeFrameCount = Number(clip.nativeFrameCount);
    if (Number(clip?.sourceFrameCount) > 0) row.sourceFrames = Number(clip.sourceFrameCount);
    return row;
}

function videoToV1(timeline, task) {
    const out = { version: STORYLINE_V1_VERSION, task };
    const global = timeline.global || {};
    if (global.prompt) out.prompt = String(global.prompt);
    rootMedia(out, global);
    const clips = timeline.videoClips?.length ? timeline.videoClips : [];
    if (clips.length) out.clips = clips.map(videoClipV1);
    const video = timeline.video || {};
    const source = {};
    if (video.frameMap?.length) source.frameMap = video.frameMap;
    if (video.deletedSourceRanges?.length) source.cuts = video.deletedSourceRanges;
    if (!clips.length && video.frames?.length) source.frames = video.frames;
    if (Object.keys(source).length) out.video = source;
    const selected = selectionIndices(timeline);
    out.segments = (timeline.segments || []).map((segment, index) => {
        const row = segmentV1(segment, { includeDuration: false, paths: new Map(), index });
        if (Number.isFinite(Number(segment.start))) row.start = Number(segment.start);
        const length = Number(segment.length ?? segment.frameCount);
        if (Number.isFinite(length) && length > 0) row.length = length;
        return applySelection(row, selected, index);
    });
    return out;
}

function emptyValue(value) {
    if (value == null) return true;
    if (typeof value === "string") return !value.trim();
    if (Array.isArray(value)) return value.length === 0;
    if (typeof value === "object") return Object.keys(value).length === 0;
    return false;
}

function mixedInputsV1(inputs) {
    if (!inputs || typeof inputs !== "object") return null;
    const out = {};
    for (const [key, value] of Object.entries(inputs)) {
        if (emptyValue(value)) continue;
        out[key] = value;
    }
    return Object.keys(out).length ? out : null;
}

function mixedSegmentV1(segment, selected, index) {
    const row = {};
    for (const [key, value] of Object.entries(segment || {})) {
        if (key === "backendTask" || key === "selected") continue;
        if (key === "inputs") {
            const inputs = mixedInputsV1(value);
            if (inputs) row.inputs = inputs;
            continue;
        }
        if (key === "continuity") {
            const continuity = contextLinkV1(value, index);
            if (continuity) row.continuity = continuity;
            continue;
        }
        if (emptyValue(value)) continue;
        row[key] = value;
    }
    return applySelection(row, selected, index);
}

function mixedToV1(timeline) {
    const out = { version: STORYLINE_V1_VERSION, task: "mixed" };
    if (timeline.prompt) out.prompt = String(timeline.prompt);
    if (timeline.seed != null) out.seed = timeline.seed;
    const selected = selectionIndices(timeline);
    out.segments = (timeline.segments || []).map((segment, index) => (
        mixedSegmentV1(segment, selected, index)
    ));
    return out;
}

/** Publish the Editor's timeline as storyline v1. */
export function toStorylineV1(timeline, options = {}) {
    if (!timeline || typeof timeline !== "object") return timeline;
    const fps = Number(options.fps) || Number(timeline.frameRate) || 24;
    const task = resolveTaskKey(timeline.global?.taskType || timeline.task);
    if (task === "mixed" || timeline.timelineMode === "mixed") return mixedToV1(timeline);
    if (task === "fl2v" || timeline.timelineMode === "fl2v") return fl2vToV1(timeline, fps);
    if (task === "v2v" || task === "rv2v" || timeline.timelineMode === "video") {
        return videoToV1(timeline, task);
    }
    return genToV1(timeline, task, fps);
}

/** True for the compact v1 payload (never for the legacy v5 one). */
export function isStorylineV1(value) {
    return !!value
        && typeof value === "object"
        && !Array.isArray(value)
        && Number(value.version) === STORYLINE_V1_VERSION
        && typeof value.task === "string"
        && (Array.isArray(value.segments) || Array.isArray(value.groups));
}

function contextLink(raw, index) {
    if (Number(index) <= 0) return null;
    if (!raw || typeof raw !== "object") {
        return {
            schema: CONTEXT_LINK_SCHEMA,
            enabled: true,
            visual: DEFAULT_CONTINUITY.visual,
            audio: DEFAULT_CONTINUITY.audio,
        };
    }
    const visual = !!raw.visual;
    const audio = !!raw.audio;
    return {
        schema: CONTEXT_LINK_SCHEMA,
        enabled: visual || audio,
        visual,
        audio,
    };
}

function driveConfig(raw) {
    if (!raw || typeof raw !== "object") return null;
    return {
        role: String(raw.role || "reference").toLowerCase() === "audio_drive" ? "audio_drive" : "reference",
        sourceDuration: raw.sourceDuration ?? raw.source_duration,
        trimStart: raw.trimStart ?? raw.trim_start ?? 0,
        trimEnd: raw.trimEnd ?? raw.trim_end,
        timelineStart: raw.timelineStart ?? raw.timeline_start ?? 0,
    };
}

// Mixed segments keep their own plain continuity shape (no schema/enabled), so the
// default is applied in that shape too.
function mixedContinuity(raw, index) {
    if (Number(index) <= 0) return { visual: false, audio: false };
    if (!raw || typeof raw !== "object") return { ...DEFAULT_CONTINUITY };
    return { visual: !!raw.visual, audio: !!raw.audio };
}

function segmentFromV1(raw, index, start, frameCount, task, defaultSeed, fps = 24) {
    const refs = (raw.pictures || []).map((path, slot) => mediaRef(path, slot, "image")).filter(Boolean);
    const refAudios = (raw.audios || []).map((path, slot) => mediaRef(path, slot, "audio")).filter(Boolean);
    const refVideos = (raw.videos || []).map((path, slot) => mediaRef(path, slot, "video")).filter(Boolean);
    const genImage = mediaRef(raw.image, 0, "image");
    const segment = {
        id: String(raw.id || `seg-${index}`),
        start,
        length: frameCount,
        frameCount,
        durationSec: Number(raw.duration) > 0
            ? Number(raw.duration)
            : Math.round((frameCount / (Number(fps) || 24)) * 10) / 10,
        prompt: String(raw.prompt || ""),
        negativePrompt: String(raw.negativePrompt || ""),
        taskType: String(raw.taskType || ""),
        seed: raw.seed ?? defaultSeed,
        refs,
        refAudios,
        refVideos,
        genImage: genImage || { imageFile: "" },
    };
    if (task === "r2v" || raw.common !== undefined || raw.exclude !== undefined) {
        segment.useCommonAssets = raw.common !== false;
        segment.excludedCommonAssetIds = Array.isArray(raw.exclude) ? raw.exclude.map(String) : [];
    }
    const link = contextLink(raw.continuity, index);
    if (link) segment.contextLink = link;
    return segment;
}

function driveBucketFromV1(raw) {
    const bucket = {};
    for (const [path, config] of Object.entries(raw || {})) {
        const value = driveConfig(config);
        if (value && path) bucket[String(path)] = value;
    }
    return bucket;
}

function audioRolesFromV1(obj, segments) {
    const roles = {};
    const globalDrive = driveBucketFromV1(obj.audioDrive);
    if (Object.keys(globalDrive).length) roles.global = globalDrive;
    for (const [index, raw] of (obj.segments || []).entries()) {
        const drive = driveBucketFromV1(raw?.audioDrive);
        const segment = segments[index];
        if (!Object.keys(drive).length || !segment) continue;
        roles.segments = roles.segments || {};
        roles.segments[segment.id] = drive;
    }
    return roles;
}

function expandGen(obj, task, options) {
    const { fps, defaultSeed } = options;
    const global = {
        taskType: task,
        prompt: String(obj.prompt || ""),
        refs: (obj.pictures || []).map((path, index) => mediaRef(path, index, "image")).filter(Boolean),
        refAudios: (obj.audios || []).map((path, index) => mediaRef(path, index, "audio")).filter(Boolean),
        refVideos: (obj.videos || []).map((path, index) => mediaRef(path, index, "video")).filter(Boolean),
        referenceVideo: {},
        continuousReference: false,
        genImage: mediaRef(obj.image, 0, "image") || { imageFile: "" },
    };
    const segments = [];
    let start = 0;
    for (const [index, raw] of (obj.segments || []).entries()) {
        const frameCount = durationToFrames(raw.duration, fps);
        segments.push(segmentFromV1(raw, index, start, frameCount, task, defaultSeed, fps));
        start += frameCount;
    }
    const common = obj.common || {};
    const selection = (obj.segments || [])
        .map((raw, index) => (raw?.selected === false ? null : index))
        .filter((index) => index != null);
    const runSelectEnabled = selection.length !== (obj.segments || []).length;
    return {
        version: 5,
        timelineMode: "prompt_batch",
        editMode: "segment",
        frameRate: fps,
        totalFrames: start,
        runSelectEnabled,
        runSelection: runSelectEnabled ? selection : [],
        global,
        r2vCommon: {
            refs: (common.pictures || []).map((path, index) => mediaRef(path, index, "image")).filter(Boolean),
            refAudios: (common.audios || []).map((path, index) => mediaRef(path, index, "audio")).filter(Boolean),
            refVideos: (common.videos || []).map((path, index) => mediaRef(path, index, "video")).filter(Boolean),
        },
        audioRoles: audioRolesFromV1(obj, segments),
        gen: { defaultFrameCount: durationToFrames(5, fps) },
        segments,
    };
}

function expandFl2v(obj, options) {
    const { fps, defaultSeed } = options;
    const groups = (obj.groups || []).map((raw, index) => ({
        id: String(raw.id || `group-${index}`),
        durationSec: Number(raw.duration) > 0 ? Number(raw.duration) : 5,
        seed: raw.seed ?? defaultSeed,
        prompt: String(raw.prompt || ""),
        negativePrompt: String(raw.negativePrompt || "bad video"),
        startImage: mediaRef(raw.first, 0, "image"),
        endImage: mediaRef(raw.last, 0, "image"),
        contextLink: contextLink(raw.continuity, index),
    }));
    const totalFrames = groups.reduce((total, group) => total + durationToFrames(group.durationSec, fps), 0);
    const selection = (obj.groups || [])
        .map((raw, index) => (raw?.selected === false ? null : index))
        .filter((index) => index != null);
    const runSelectEnabled = selection.length !== (obj.groups || []).length;
    return {
        version: 5,
        timelineMode: "fl2v",
        editMode: "segment",
        frameRate: fps,
        totalFrames,
        runSelectEnabled,
        runSelection: runSelectEnabled ? selection : [],
        global: {
            taskType: "fl2v",
            prompt: String(obj.prompt || ""),
            refs: (obj.pictures || []).map((path, index) => mediaRef(path, index, "image")).filter(Boolean),
            refAudios: [],
            refVideos: [],
            referenceVideo: {},
            continuousReference: false,
            genImage: { imageFile: "" },
        },
        shots: groups,
        keyframes: [],
        segments: [],
        gen: { defaultFrameCount: durationToFrames(5, fps) },
    };
}

function clipFromV1(raw, index) {
    const ref = mediaRef(raw.file, index, "video");
    if (!ref) return null;
    return {
        ...ref,
        id: String(raw.id || `clip-${index}`),
        duration: Number(raw.duration) || 0,
        width: Number(raw.width) || 0,
        height: Number(raw.height) || 0,
        nativeFps: Number(raw.nativeFps) || 0,
        nativeFrameCount: Number(raw.nativeFrameCount) || 0,
        sourceFrameCount: Number(raw.sourceFrames) || 0,
    };
}

function expandVideo(obj, task, options) {
    const { fps, defaultSeed } = options;
    const clips = (obj.clips || []).map(clipFromV1).filter(Boolean);
    const source = obj.video || {};
    const frameMap = Array.isArray(source.frameMap) ? source.frameMap : [];
    const deleted = Array.isArray(source.cuts) ? source.cuts : [];
    const total = frameMap.length
        || (clips.length
            ? clips.reduce((sum, clip) => sum + (Number(clip.sourceFrameCount) || 0), 0)
                - deleted.reduce((sum, range) => sum + (Number(range[1]) - Number(range[0]) || 0), 0)
            : 0)
        || (Array.isArray(source.frames) ? source.frames.length : 0);
    const segments = [];
    for (const [index, raw] of (obj.segments || []).entries()) {
        const start = Number(raw.start) || 0;
        const frameCount = Number(raw.length) || Math.max(1, total - start);
        segments.push(segmentFromV1(raw, index, start, frameCount, task, defaultSeed, fps));
    }
    const global = {
        taskType: task,
        prompt: String(obj.prompt || ""),
        refs: (obj.pictures || []).map((path, index) => mediaRef(path, index, "image")).filter(Boolean),
        refAudios: (obj.audios || []).map((path, index) => mediaRef(path, index, "audio")).filter(Boolean),
        refVideos: (obj.videos || []).map((path, index) => mediaRef(path, index, "video")).filter(Boolean),
        referenceVideo: {},
        continuousReference: false,
        genImage: { imageFile: "" },
    };
    const first = clips[0];
    const selection = (obj.segments || [])
        .map((raw, index) => (raw?.selected === false ? null : index))
        .filter((index) => index != null);
    const runSelectEnabled = selection.length !== (obj.segments || []).length;
    const hasLocalSegmentContent = (obj.segments || []).some((raw) => (
        raw?.prompt || raw?.image || raw?.pictures?.length || raw?.audios?.length || raw?.videos?.length
    ));
    return {
        version: 5,
        timelineMode: "video",
        editMode: hasLocalSegmentContent ? "segment" : "global",
        frameRate: fps,
        totalFrames: total,
        runSelectEnabled,
        runSelection: runSelectEnabled ? selection : [],
        video: {
            fileName: first?.fileName || "",
            videoFile: first?.videoFile || "",
            subfolder: first?.subfolder || "",
            type: first?.type || "input",
            width: first?.width || 0,
            height: first?.height || 0,
            duration: first?.duration || 0,
            nativeFps: first?.nativeFps || 0,
            nativeFrameCount: first?.nativeFrameCount || 0,
            sourceFrameCount: first?.sourceFrameCount || 0,
            frameMap,
            deletedSourceRanges: deleted,
            frames: clips.length ? [] : (source.frames || []),
        },
        videoClips: clips,
        global,
        segments,
        gen: { defaultFrameCount: durationToFrames(5, fps) },
    };
}

function expandMixed(obj) {
    const { version, task, segments, ...rest } = obj;
    const rows = (segments || []).map((raw, index) => {
        const { selected, ...segment } = raw;
        segment.continuity = mixedContinuity(raw.continuity, index);
        return segment;
    });
    const anyUnselected = (segments || []).some((segment) => segment.selected === false);
    return {
        ...rest,
        version: 1,
        timelineMode: "mixed",
        global: rest.global || {},
        segments: rows,
        runSelectEnabled: anyUnselected,
        runSelection: anyUnselected
            ? (obj.segments || [])
                .map((segment, index) => (segment.selected === false ? null : index))
                .filter((index) => index != null)
            : [],
    };
}

/** Expand storyline v1 into the legacy shape the Editor and plan builders consume. */
export function fromStorylineV1(value, { fps = 24, defaultSeed = 0 } = {}) {
    if (!isStorylineV1(value)) return value;
    const task = resolveTaskKey(value.task);
    const options = { fps: Number(fps) || 24, defaultSeed };
    if (task === "mixed") return expandMixed(value);
    if (task === "fl2v") return expandFl2v(value, options);
    if (task === "v2v" || task === "rv2v") return expandVideo(value, task, options);
    return expandGen(value, task, options);
}
