import { ResultPlaybackController } from "./minimax_output_player.mjs";

const STYLE_ID = "mmx-output-styles";

const OUTPUT_TEXT = {
    live_generation: "Generation",
    live_global: "Global Refine",

    segment: "Segment",
    multi: "Multi Segment",

    live_waiting: "Waiting for live preview…",
    result_waiting: "Waiting for generated result…",
    idle: "Idle",

    generated_segment: "Generated Segment",
    available_range: "Available generated range",
    range_start: "Start Segment",
    range_end: "End Segment",

    play: "▶ Play",
    pause: "⏸ Pause",
    volume: "Volume",

    current_run: "Current Run · Idle",
    task_detail: "Task / Segment / Stage / Step",

    pipeline_status: "Pipeline Status",
    pipeline_path:
        "Generation → Global Refine → Assemble → Clip Write → Merge",

    preview_settings: "Preview Settings",
    director_preview: "Director Preview",
    suppressed: "ComfyUI Default Preview: SUPPRESSED",

    preview_frames: "preview_frames",
    preview_fps: "preview_fps",
    max_resolution: "max_resolution",
    jpeg_quality: "jpeg_quality",
    preview_every: "preview_every",

    report: "Report",
    waiting_report: "Waiting for report…",

    overall_progress: "Overall Progress",
    stage_progress: "Current Stage Progress",

    no_valid: "No valid segments",
    frame: "Frame",
    frames: "frames",
    step: "Step",
    segment_word: "Segment",

    generation: "Generation",
    global_refine: "Global Refine",
    assemble: "Assemble",
    finalize: "Finalize / Clip Write",
    upscale: "Upscale",
};

function ensureStyles() {
    if (document.getElementById(STYLE_ID)) {
        return;
    }

    const style = document.createElement("style");
    style.id = STYLE_ID;

    style.textContent = `
.mmx-output{
    display:grid;
    grid-template-columns:minmax(0,65fr) minmax(320px,35fr);
    gap:10px;
    height:100%;
    min-height:0
}

.mmx-output [hidden]{
    display:none!important
}

.mmx-output-left,
.mmx-output-right{
    min-width:0;
    min-height:0
}

/* The settings card and the tab bar span the panel; the viewer section and the status
   cards keep their own column, and the sections inside the viewer area are stacked. */
.mmx-output > .mmx-settings-card,
.mmx-output > .mmx-output-tabs{
    grid-column:1/-1
}

.mmx-output-section{
    display:flex;
    flex-direction:column;
    gap:7px
}

/* The settings card is the top card of the panel: its inputs flow in responsive columns
   instead of one label per line. */
.mmx-settings-card{
    display:grid;
    grid-template-columns:repeat(auto-fit,minmax(190px,1fr));
    gap:6px 10px
}

.mmx-settings-card h4,
.mmx-settings-card>div{
    grid-column:1/-1
}

.mmx-output-left{
    display:flex;
    flex-direction:column;
    gap:7px
}

.mmx-output-right{
    display:flex;
    flex-direction:column;
    gap:7px;
    overflow:auto
}

.mmx-output-tabs,
.mmx-result-tabs,
.mmx-live-tabs{
    display:flex;
    gap:5px;
    flex-wrap:wrap
}

.mmx-output-tabs button,
.mmx-result-tabs button,
.mmx-live-tabs button{
    height:29px;
    min-width:90px;
    border:1px solid #383838;
    border-radius:5px;
    background:#222;
    color:#aaa
}

.mmx-output-tabs button.active,
.mmx-result-tabs button.active,
.mmx-live-tabs button.active{
    border-color:#4fff8f;
    background:#163723;
    color:#4fff8f
}

.mmx-output-tabs button.running:not(.active),
.mmx-live-tabs button.running:not(.active){
    border-color:#4b765b;
    color:#77ffa4
}

.mmx-result-viewer,
.mmx-live-viewer{
    position:relative;
    flex:1 1 auto;
    min-height:260px;
    display:flex;
    align-items:center;
    justify-content:center;
    overflow:hidden;
    border:1px solid #343434;
    border-radius:8px;
    background:#0d0d0d
}

.mmx-result-viewer img,
.mmx-result-viewer video,
.mmx-live-viewer img{
    display:block;
    max-width:100%;
    max-height:100%;
    object-fit:contain
}

/* The viewer switches between the media element and the placeholder with the hidden
   attribute, so it has to win over the display rule above. */
.mmx-output [hidden]{
    display:none
}

.mmx-result-empty,
.mmx-live-empty{
    color:#777;
    font-size:12px
}

.mmx-result-badge,
.mmx-live-badge{
    position:absolute;
    left:8px;
    top:8px;
    padding:4px 7px;
    border-radius:4px;
    background:rgba(0,0,0,.72);
    font-size:11px;
    color:#ddd
}

.mmx-result-source,
.mmx-live-source{
    display:flex;
    align-items:center;
    gap:7px;
    min-height:28px;
    font-size:11px;
    color:#aaa
}

.mmx-result-source select,
.mmx-result-source input{
    height:26px;
    border:1px solid #383838;
    border-radius:4px;
    background:#222;
    color:#ddd
}

.mmx-result-range{
    display:flex;
    align-items:center;
    gap:6px
}

.mmx-result-range label{
    display:flex;
    align-items:center;
    gap:5px;
    white-space:nowrap
}

.mmx-result-range select{
    min-width:82px
}

.mmx-result-controls{
    display:grid;
    grid-template-columns:auto minmax(150px,1fr) max-content max-content minmax(150px,auto);
    align-items:center;
    gap:7px;
    min-height:32px
}

.mmx-result-controls button{
    height:28px;
    min-width:58px;
    border:1px solid #3a3a3a;
    border-radius:5px;
    background:#242424;
    color:#ddd
}

.mmx-result-controls input[type=range]{
    width:100%
}

.mmx-result-controls>span{
    white-space:nowrap;
    font-variant-numeric:tabular-nums;
    color:#ddd
}

.mmx-result-controls>label{
    display:grid;
    grid-template-columns:max-content minmax(84px,140px);
    align-items:center;
    gap:7px;
    margin:0;
    white-space:nowrap
}

.mmx-result-controls>label input{
    min-width:84px
}

.mmx-result-info,
.mmx-live-info{
    font-size:11px;
    color:#999
}

.mmx-output-card,
.bd-run-status{
    border:1px solid #333;
    border-radius:7px;
    background:#191919;
    padding:8px
}

.mmx-output-card h4{
    margin:0 0 6px;
    font-size:12px
}

.mmx-output-card>div:not(.mmx-output-report){
    font-size:11px;
    line-height:1.45;
    color:#bbb
}

.mmx-output-card label{
    display:grid;
    grid-template-columns:minmax(125px,1fr) minmax(0,1fr);
    align-items:center;
    gap:8px;
    margin:5px 0;
    font-size:11px;
    color:#aaa
}

.mmx-output-card input,
.mmx-output-card select{
    min-width:0;
    width:100%;
    height:25px;
    border:1px solid #393939;
    border-radius:4px;
    background:#242424;
    color:#ddd;
    box-sizing:border-box
}

.mmx-output-card input[type=checkbox]{
    justify-self:start;
    width:16px;
    height:16px;
    accent-color:#4fff8f
}

.mmx-output-report{
    white-space:pre-wrap;
    max-height:240px;
    overflow:auto;
    font:10px/1.4 ui-monospace,monospace;
    color:#aaa
}

.bd-run-title{
    font-size:12px;
    font-weight:650
}

.bd-run-detail{
    margin:4px 0;
    color:#999;
    font-size:10px
}

.bd-run-bars{
    display:grid;
    gap:4px
}

.bd-run-bar{
    height:6px;
    overflow:hidden;
    border-radius:4px;
    background:#292929
}

.bd-run-bar-fill{
    height:100%;
    background:#4fff8f
}

.bd-run-bar-sub .bd-run-bar-fill{
    background:#69b8ff
}

/* Mounted inside a node's DOM widget: one column, and the cards keep a readable height
   instead of collapsing to the single line they show when they are empty. */
.mmx-output-inline-host{
    display:flex;
    flex-direction:column;
    gap:10px;
    box-sizing:border-box
}

.mmx-output--inline{
    grid-template-columns:1fr;
    height:auto
}

.mmx-output--inline .mmx-output-right{
    overflow:visible
}

.mmx-output--inline .bd-run-status{
    min-height:78px
}

.mmx-output--inline .mmx-output-report{
    min-height:120px
}

.mmx-output--inline .mmx-live-viewer,
.mmx-output--inline .mmx-result-viewer{
    min-height:180px
}

@media(max-width:1100px){
    .mmx-result-controls{
        grid-template-columns:auto minmax(120px,1fr) max-content max-content
    }

    .mmx-result-controls>label{
        grid-column:1/-1;
        justify-self:end
    }
}

@media(max-width:980px){
    .mmx-output{
        grid-template-columns:1fr
    }

    .mmx-output-right{
        overflow:visible
    }

    .mmx-result-viewer,
    .mmx-live-viewer{
        min-height:220px
    }
}
`;

    document.head.appendChild(style);
}

function dataUrl(b64, mediaType = "image/jpeg") {
    if (b64?.startsWith("data:")) {
        return b64;
    }

    return `data:${mediaType};base64,${b64 || ""}`;
}

export function mountOutputUI(
    containers,
    store,
    options = {},
) {
    ensureStyles();

    // The panel is one root mounted by exactly one node: the Preview node's DOM widget, or the
    // Director modal's Live Preview page. Both are DOM elements, so the caller says which case
    // it is; only the node widget is the inline panel.
    const singleHost = options.singleHost ?? containers?.nodeType === 1;
    const host = containers;

    if (!host) {
        throw new Error(
            "The output panel container is required",
        );
    }

    const tx = (key, values = {}) => {
        let text =
            OUTPUT_TEXT[key]
            || key;

        for (const [name, value] of Object.entries(values)) {
            text = text.replace(
                `{${name}}`,
                String(value),
            );
        }

        return text;
    };

    const root = document.createElement("div");
    root.className = "mmx-output";

    // One panel, one tab bar. The settings card is at the top, the tab bar decides which
    // section the viewer area shows (the sampling stage or the generated segments), and the
    // run status, the pipeline status and the report stay at the bottom.
    root.innerHTML = `
      <section
        class="mmx-output-card mmx-settings-card"
        data-preview-settings-card
      >
        <h4 data-output-text="preview_settings">
          Preview Settings
        </h4>

        <label>
          <span data-output-text="director_preview">
            Director Preview
          </span>

          <input
            type="checkbox"
            data-preview="enabled"
          >
        </label>

        <label>
          <span data-output-text="preview_frames">
            preview_frames
          </span>

          <input
            type="number"
            min="1"
            max="32"
            data-preview="preview_frames"
          >
        </label>

        <label>
          <span data-output-text="preview_fps">
            preview_fps
          </span>

          <input
            type="number"
            min="1"
            max="60"
            data-preview="preview_fps"
          >
        </label>

        <label>
          <span data-output-text="max_resolution">
            max_resolution
          </span>

          <input
            type="number"
            min="128"
            max="4096"
            data-preview="max_resolution"
          >
        </label>

        <label>
          <span data-output-text="jpeg_quality">
            jpeg_quality
          </span>

          <input
            type="number"
            min="20"
            max="100"
            data-preview="jpeg_quality"
          >
        </label>

        <label>
          <span data-output-text="preview_every">
            preview_every
          </span>

          <input
            type="number"
            min="1"
            max="100"
            data-preview="preview_every"
          >
        </label>

        <div
          class="mmx-result-info"
          data-output-text="suppressed"
        >
          ComfyUI Default Preview: SUPPRESSED
        </div>
      </section>

      <div
        class="mmx-output-tabs"
        data-output-tabs
      >
        <button
          type="button"
          data-tab="generation"
          class="active"
          data-output-text="live_generation"
        >Generation</button>

        <button
          type="button"
          data-tab="global_refine"
          data-output-text="live_global"
        >Global Refine</button>

        <button
          type="button"
          data-tab="segment"
          data-output-text="segment"
        >Segment</button>

        <button
          type="button"
          data-tab="multi"
          data-output-text="multi"
        >Multi Segment</button>
      </div>

      <div class="mmx-output-left">
        <section
          class="mmx-output-section mmx-live-output"
          data-live-section
        >
          <div class="mmx-live-source">
            <span data-live-source>—</span>
          </div>

          <div class="mmx-live-viewer">
            <img
              data-live-image
              hidden
              alt="Director live preview"
            >

            <div
              class="mmx-live-empty"
              data-output-text="live_waiting"
            >Waiting for live preview…</div>

            <div
              class="mmx-live-badge"
              data-live-badge
              data-output-text="idle"
            >Idle</div>
          </div>

          <div
            class="mmx-live-info"
            data-live-info
          >—</div>
        </section>

        <section
          class="mmx-output-section mmx-results-output"
          data-results-section
          hidden
        >
          <div class="mmx-result-source">
            <span
              data-source-label
              data-output-text="generated_segment"
            >Generated Segment</span>

            <select
              data-segment-select
            ></select>

            <div
              class="mmx-result-range"
              data-multi-range
              hidden
            >
              <label>
                <span data-output-text="range_start">Start Segment</span>
                <select data-range-start></select>
              </label>
              <span>→</span>
              <label>
                <span data-output-text="range_end">End Segment</span>
                <select data-range-end></select>
              </label>
            </div>

            <span
              data-range-label
              hidden
            ></span>
          </div>

          <div class="mmx-result-viewer">
            <img
              data-result-image
              hidden
              alt="Director result preview"
            >

            <video
              data-result-video
              hidden
              playsinline
              muted
            ></video>

            <div
              class="mmx-result-empty"
              data-output-text="result_waiting"
            >Waiting for generated result…</div>

            <div
              class="mmx-result-badge"
              data-result-badge
              data-output-text="idle"
            >Idle</div>
          </div>

          <audio
            data-result-audio
            hidden
          ></audio>

          <div class="mmx-result-controls">
            <button
              type="button"
              data-result-play
              data-output-text="play"
            >▶ Play</button>

            <input
              type="range"
              data-result-seek
              min="0"
              max="0"
              value="0"
              step="1"
            >

            <span data-result-time>
              0.00 / 0.00
            </span>

            <span data-result-frame>
              Frame 0 / 0
            </span>

            <label>
              <span data-output-text="volume">
                Volume
              </span>

              <input
                type="range"
                data-result-volume
                min="0"
                max="1"
                value="1"
                step="0.05"
                disabled
              >
            </label>
          </div>

          <div
            class="mmx-result-info"
            data-result-info
          >—</div>
        </section>
      </div>

      <div class="mmx-output-right">
        <div
          class="bd-run-status idle"
          data-r="run-status"
        >
          <div
            class="bd-run-title"
            data-r="run-title"
            data-output-text="current_run"
          >Current Run · Idle</div>

          <div
            class="bd-run-detail"
            data-r="run-detail"
            data-output-text="task_detail"
          >Task / Segment / Stage / Step</div>

          <div
            class="bd-run-select-bar hidden"
            data-r="run-select-bar"
          >
            <span data-r="run-select-summary"></span>
          </div>

          <div class="bd-run-bars">
            <div
              class="bd-run-bar"
              data-output-title="overall_progress"
            >
              <div
                class="bd-run-bar-fill"
                data-r="run-overall"
                style="width:0%"
              ></div>
            </div>

            <div
              class="bd-run-bar bd-run-bar-sub"
              data-output-title="stage_progress"
            >
              <div
                class="bd-run-bar-fill"
                data-r="run-phase"
                style="width:0%"
              ></div>
            </div>
          </div>
        </div>

        <section class="mmx-output-card">
          <h4 data-output-text="pipeline_status">
            Pipeline Status
          </h4>

          <div
            data-pipeline-status
            data-output-text="pipeline_path"
          >
            Generation → Global Refine → Assemble → Clip Write → Merge
          </div>
        </section>

        <section class="mmx-output-card">
          <h4 data-output-text="report">
            Report
          </h4>

          <div
            class="mmx-output-report"
            data-report
            data-output-text="waiting_report"
          >
            Waiting for report…
          </div>
        </section>
      </div>
    `;

    const liveRoot = root.querySelector("[data-live-section]");
    const resultsRoot = root.querySelector("[data-results-section]");
    const tabBar = root.querySelector("[data-output-tabs]");

    host.replaceChildren(root);

    if (singleHost) {
        containers.classList.add("mmx-output-inline-host");
        root.classList.add("mmx-output--inline");
    }

    const state = {
        page: "generation",

        // One tab bar, four options: the two sampling stages show the live section, the two
        // result sources show the segment section.
        tab: "generation",
        liveStage: "generation",
        activeLiveStage: "generation",

        liveByStage: {
            generation: null,
            global_refine: null,
        },

        liveFrozen: {
            generation: "",
            global_refine: "",
        },

        resultsTab: "segment",
        multiStart: null,
        multiEnd: null,
        multiRangeUserSet: false,

        segments: new Map(),

        frames: [],
        index: 0,
        playing: false,
    };

    const LIVE_TABS = ["generation", "global_refine"];
    const RESULT_TABS = ["segment", "multi"];

    // The settings card, the run status and the report are always part of the panel; only
    // the viewer section follows the selected tab.
    const panelVisible = () => singleHost || state.page === "live";

    const sectionVisible = (section) =>
        panelVisible()
        && (
            section === "live"
                ? LIVE_TABS.includes(state.tab)
                : RESULT_TABS.includes(state.tab)
        );

    const applySectionVisibility = () => {
        liveRoot.hidden =
            !sectionVisible("live");

        resultsRoot.hidden =
            !sectionVisible("results");
    };

    const liveImage =
        liveRoot.querySelector("[data-live-image]");

    const liveEmpty =
        liveRoot.querySelector(".mmx-live-empty");

    const liveBadge =
        liveRoot.querySelector("[data-live-badge]");

    const liveInfo =
        liveRoot.querySelector("[data-live-info]");

    const liveSource =
        liveRoot.querySelector("[data-live-source]");

    const pipelineStatus =
        root.querySelector("[data-pipeline-status]");

    // The live card animates the JPEG frames the encoder sends. An <img> renders whatever the
    // payload contains, so there is no demuxer step that can fail without saying so.
    let liveFrameTimer = null;
    let liveFrameIndex = 0;
    let liveFrameUrls = [];
    const createdMediaUrls = new Set();

    const revokeMediaUrl = (url) => {
        if (createdMediaUrls.has(url)) {
            URL.revokeObjectURL(url);
            createdMediaUrls.delete(url);
        }
    };

    // A data: URL can be refused by the page content policy, while a blob URL is not, and it
    // keeps the payload out of the element src string. The encoder sends plain base64, and a
    // value may already be a data: URL (the frozen snapshot), so the base64 part is taken out
    // of it before the payload becomes a blob.
    const mediaUrl = (b64, mediaType) => {
        if (!b64) return "";

        if (b64.startsWith("blob:")) return b64;

        let raw = b64;
        let type = mediaType;

        if (b64.startsWith("data:")) {
            const comma = b64.indexOf(",");

            if (comma < 0) return b64;

            type = b64.slice(5, comma).split(";")[0] || mediaType;
            raw = b64.slice(comma + 1);
        }

        try {
            const binary = atob(raw);
            const bytes = new Uint8Array(binary.length);

            for (let i = 0; i < binary.length; i += 1) {
                bytes[i] = binary.charCodeAt(i);
            }

            const url = URL.createObjectURL(
                new Blob([bytes], { type }),
            );

            createdMediaUrls.add(url);
            return url;
        } catch {
            return dataUrl(b64, mediaType);
        }
    };

    const clearLiveFrameTimer = () => {
        if (liveFrameTimer) {
            clearTimeout(liveFrameTimer);
            liveFrameTimer = null;
        }
    };

    const clearLiveFrameUrls = () => {
        for (const url of liveFrameUrls) {
            revokeMediaUrl(url);
        }

        liveFrameUrls = [];
        liveFrameIndex = 0;
    };

    // The animation is the timer on the img src, so a payload with several frames always
    // animates, and a payload with one frame simply shows it.
    const armLiveAnimation = () => {
        clearLiveFrameTimer();

        if (liveFrameUrls.length < 2) return;

        const fps =
            Number(
                state.liveByStage[state.liveStage]?.fps
                || 12,
            );

        const delay = Math.max(
            40,
            Math.round(1000 / (fps > 0 ? fps : 12)),
        );

        const tick = () => {
            liveFrameTimer = null;

            if (
                !sectionVisible("live")
                || state.liveStage !== state.activeLiveStage
                || liveFrameUrls.length < 2
            ) {
                return;
            }

            liveFrameIndex =
                (liveFrameIndex + 1) % liveFrameUrls.length;

            liveImage.src =
                liveFrameUrls[liveFrameIndex];

            liveFrameTimer = setTimeout(
                tick,
                delay,
            );
        };

        liveFrameTimer = setTimeout(
            tick,
            delay,
        );
    };

    const image =
        resultsRoot.querySelector("[data-result-image]");

    const video =
        resultsRoot.querySelector("[data-result-video]");

    const empty =
        resultsRoot.querySelector(".mmx-result-empty");

    const badge =
        resultsRoot.querySelector("[data-result-badge]");

    const seek =
        resultsRoot.querySelector("[data-result-seek]");

    const segmentSelect =
        resultsRoot.querySelector("[data-segment-select]");

    const multiRange =
        resultsRoot.querySelector("[data-multi-range]");

    const rangeStart =
        resultsRoot.querySelector("[data-range-start]");

    const rangeEnd =
        resultsRoot.querySelector("[data-range-end]");

    const rangeLabel =
        resultsRoot.querySelector("[data-range-label]");

    const audio =
        resultsRoot.querySelector("[data-result-audio]");

    const volume =
        resultsRoot.querySelector("[data-result-volume]");

    const playButton =
        resultsRoot.querySelector("[data-result-play]");

    const freezeCanvas =
        document.createElement("canvas");

    const freezeContext =
        freezeCanvas.getContext(
            "2d",
            {
                alpha: false,
            },
        );

    const stageKey = (value) => {
        const lower =
            String(value || "")
                .trim()
                .toLowerCase();

        if (
            lower.includes("global")
            && lower.includes("refine")
        ) {
            return "global_refine";
        }

        return "generation";
    };

    const liveStageText = (key) => {
        if (key === "global_refine") {
            return tx("live_global");
        }

        return tx("live_generation");
    };

    const stageText = (value) => {
        const raw =
            String(value || "");

        const lower =
            raw.toLowerCase();

        if (
            lower.includes("global")
            && lower.includes("refine")
        ) {
            return `${tx("global_refine")}${
                lower.includes("upscale")
                    ? ` · ${tx("upscale")}`
                    : ""
            }`;
        }

        if (lower.includes("assemble")) {
            return tx("assemble");
        }

        if (lower.includes("final")) {
            return tx("finalize");
        }

        if (lower.includes("multi")) {
            return tx("multi");
        }

        return lower.includes("generation")
            ? tx("generation")
            : raw || tx("generation");
    };

    const stopLiveMedia = ({
        clear = false,
    } = {}) => {
        clearLiveFrameTimer();

        if (clear) {
            clearLiveFrameUrls();

            liveImage.removeAttribute("src");
        }
    };

    const freezeCurrentLive = () => {
        if (
            state.liveStage
            !== state.activeLiveStage
        ) {
            return;
        }

        let source = null;
        let width = 0;
        let height = 0;

        if (
            !liveImage.hidden
            && liveImage.complete
            && liveImage.naturalWidth
            && liveImage.naturalHeight
        ) {
            source = liveImage;
            width = liveImage.naturalWidth;
            height = liveImage.naturalHeight;
        }

        if (
            !source
            || !width
            || !height
            || !freezeContext
        ) {
            return;
        }

        const maxSide = 1024;

        const scale =
            Math.min(
                1,
                maxSide / Math.max(
                    width,
                    height,
                ),
            );

        freezeCanvas.width =
            Math.max(
                1,
                Math.round(width * scale),
            );

        freezeCanvas.height =
            Math.max(
                1,
                Math.round(height * scale),
            );

        try {
            freezeContext.drawImage(
                source,
                0,
                0,
                freezeCanvas.width,
                freezeCanvas.height,
            );

            state.liveFrozen[
                state.liveStage
            ] = freezeCanvas.toDataURL(
                "image/jpeg",
                0.85,
            );
        } catch {
            // Preview freezing is best-effort only.
        }
    };

    const updateTabs = () => {
        tabBar
            .querySelectorAll("[data-tab]")
            .forEach((button) => {
                const key =
                    button.dataset.tab;

                button.classList.toggle(
                    "active",
                    key === state.tab,
                );

                button.classList.toggle(
                    "running",
                    LIVE_TABS.includes(key)
                    && key === state.activeLiveStage,
                );
            });
    };

    const renderLive = () => {
        updateTabs();

        stopLiveMedia();

        const key =
            state.liveStage;

        const item =
            state.liveByStage[key];

        const isCurrent =
            key === state.activeLiveStage;

        const frozen =
            state.liveFrozen[key];

        liveImage.hidden = true;
        liveEmpty.hidden = false;

        if (
            !isCurrent
            && frozen
        ) {
            liveImage.src = frozen;
            liveImage.hidden = false;
            liveEmpty.hidden = true;
        } else if (item) {
            const mediaType =
                item.media_type
                || "image/jpeg";

            const frames =
                Array.isArray(item.frames)
                && item.frames.length
                    ? item.frames
                    : [
                        item.image_b64,
                    ];

            clearLiveFrameUrls();

            liveFrameUrls = frames
                .map((frame) => mediaUrl(frame, mediaType))
                .filter(Boolean);

            if (liveFrameUrls.length) {
                liveImage.src =
                    liveFrameUrls[0];

                liveImage.hidden = false;
                liveEmpty.hidden = true;

                if (
                    isCurrent
                    && sectionVisible("live")
                ) {
                    armLiveAnimation();
                }
            }
        }

        const label =
            liveStageText(key);

        liveSource.textContent =
            key === state.activeLiveStage
                ? `${label} · LIVE`
                : `${label} · Last Preview`;

        if (item) {
            liveBadge.textContent =
                `${label}${
                    item.step
                        ? ` · ${tx("step")} ${item.step}/${item.total_steps || "?"}`
                        : ""
                }`;

            liveInfo.textContent =
                `${item.width || "—"}×${item.height || "—"}`
                + ` · ${Number(item.fps || 12)} fps`
                + `${
                    liveFrameUrls.length > 1
                        ? ` · ${liveFrameUrls.length} ${tx("frames")}`
                        : ""
                }`
                + `${
                    item.step
                        ? ` · ${tx("step")} ${item.step}/${item.total_steps || "?"}`
                        : ""
                }`;
        } else {
            liveBadge.textContent =
                tx("idle");

            liveInfo.textContent =
                "—";
        }
    };

    const setLiveStage = (key) => {
        if (
            !Object.prototype.hasOwnProperty.call(
                state.liveByStage,
                key,
            )
        ) {
            return;
        }

        if (
            state.liveStage
            === state.activeLiveStage
            && key !== state.liveStage
        ) {
            freezeCurrentLive();
        }

        stopLiveMedia();

        state.liveStage =
            key;

        if (LIVE_TABS.includes(state.tab)) {
            state.tab =
                key;
        }

        renderLive();
    };

    const availableSegmentIndices = () =>
        [...state.segments.keys()].sort((a, b) => a - b);

    const syncMultiRangeControls = () => {
        const keys = availableSegmentIndices();
        if (!keys.length) {
            state.multiStart = null;
            state.multiEnd = null;
            rangeStart.replaceChildren();
            rangeEnd.replaceChildren();
            rangeLabel.textContent = tx("no_valid");
            return;
        }
        const first = keys[0];
        const last = keys.at(-1);
        if (!state.multiRangeUserSet) {
            state.multiStart = first;
            state.multiEnd = last;
        } else {
            if (!keys.includes(state.multiStart)) state.multiStart = first;
            if (!keys.includes(state.multiEnd)) state.multiEnd = last;
            if (state.multiStart > state.multiEnd) state.multiEnd = state.multiStart;
        }
        const options = keys.map(
            (index) => `<option value="${index}">${tx("segment_word")} ${index + 1}</option>`,
        ).join("");
        rangeStart.innerHTML = options;
        rangeEnd.innerHTML = options;
        rangeStart.value = String(state.multiStart);
        rangeEnd.value = String(state.multiEnd);
        rangeLabel.textContent = `S${state.multiStart + 1} → S${state.multiEnd + 1}`;
    };

    const activeResult = () => {
        if (state.resultsTab === "segment") {
            return (
                state.segments.get(
                    Number(
                        segmentSelect.value || 0,
                    ),
                )
                || null
            );
        }

        const entries =
            [...state.segments.entries()]
                .sort((a, b) => a[0] - b[0])
                .filter(([index]) => (
                    state.multiStart == null
                    || state.multiEnd == null
                    || (index >= state.multiStart && index <= state.multiEnd)
                ));
        const ordered = entries.map((entry) => entry[1]);

        const frames =
            ordered.flatMap(
                (item) =>
                    item.frames
                    || (
                        item.image_b64
                            ? [item.image_b64]
                            : []
                    ),
            );

        return frames.length
            ? {
                frames,
                fps:
                    ordered[0]?.fps
                    || 24,
                width:
                    ordered[0]?.width,
                height:
                    ordered[0]?.height,
                stage:
                    `Multi Segment S${(state.multiStart ?? entries[0]?.[0] ?? 0) + 1}-S${(state.multiEnd ?? entries.at(-1)?.[0] ?? 0) + 1}`,
            }
            : null;
    };

    const renderFrame = () => {
        const result =
            activeResult();

        const frames =
            result?.frames?.length
                ? result.frames
                : result?.image_b64
                    ? [result.image_b64]
                    : [];

        state.frames =
            frames;

        state.index =
            Math.max(
                0,
                Math.min(
                    state.index,
                    Math.max(
                        0,
                        frames.length - 1,
                    ),
                ),
            );

        const mediaType =
            result?.media_type
            || "image/jpeg";

        const isVideo =
            mediaType.startsWith("video/")
            && result?.image_b64;

        video.hidden =
            !isVideo;

        image.hidden =
            isVideo
            || !frames.length;

        empty.hidden =
            isVideo
            || !!frames.length;

        if (isVideo) {
            const src =
                dataUrl(
                    result.image_b64,
                    mediaType,
                );

            if (video.src !== src) {
                video.pause();
                video.src = src;
                video.load();
            }
        } else if (frames.length) {
            video.pause();

            image.src =
                dataUrl(
                    frames[state.index],
                    frames[state.index]
                        ?.startsWith?.("data:")
                        ? ""
                        : (
                            result?.frames?.length
                                ? "image/jpeg"
                                : mediaType
                        ),
                );
        }

        seek.max =
            Math.max(
                0,
                frames.length - 1,
            );

        seek.value =
            state.index;

        const fps =
            Number(
                result?.fps
                || 24,
            );

        resultsRoot
            .querySelector(
                "[data-result-time]",
            )
            .textContent =
                `${(state.index / fps).toFixed(2)}`
                + " / "
                + `${(
                    Math.max(
                        0,
                        frames.length - 1,
                    )
                    / fps
                ).toFixed(2)}`;

        resultsRoot
            .querySelector(
                "[data-result-frame]",
            )
            .textContent =
                `${tx("frame")} ${
                    frames.length
                        ? state.index + 1
                        : 0
                } / ${frames.length}`;

        resultsRoot
            .querySelector(
                "[data-result-info]",
            )
            .textContent =
                result
                    ? `${result.width || "—"}×${result.height || "—"}`
                        + ` · ${fps} fps`
                        + ` · ${
                            frames.length
                            || (
                                isVideo
                                    ? "video"
                                    : 0
                            )
                        } ${tx("frames")}`
                    : "—";

        badge.textContent =
            result
                ? `${stageText(result.stage)}${
                    result.step
                        ? ` · ${tx("step")} ${result.step}/${result.total_steps || "?"}`
                        : ""
                }`
                : tx("idle");
    };

    const playback =
        new ResultPlaybackController({
            audio,

            getFps: () =>
                Number(
                    activeResult()?.fps
                    || 24,
                ),

            getFrameCount: () =>
                state.frames.length,

            onFrame(index) {
                state.index =
                    index;

                renderFrame();
            },

            onPlaying(playing) {
                state.playing =
                    playing;

                playButton.textContent =
                    tx(
                        playing
                            ? "pause"
                            : "play",
                    );
            },
        });

    const stop = () => {
        playback.stop();
        video.pause();

        state.playing =
            false;

        playButton.textContent =
            tx("play");
    };

    const setTab = (tab) => {
        if (
            ![
                ...LIVE_TABS,
                ...RESULT_TABS,
            ].includes(tab)
        ) {
            return;
        }

        stop();

        state.tab =
            tab;

        updateTabs();

        if (LIVE_TABS.includes(tab)) {
            if (
                state.liveStage
                === state.activeLiveStage
                && tab !== state.liveStage
            ) {
                freezeCurrentLive();
            }

            state.liveStage =
                tab;

            applySectionVisibility();
            renderLive();

            return;
        }

        state.resultsTab =
            tab;

        state.index =
            0;

        segmentSelect.hidden =
            tab !== "segment";

        multiRange.hidden =
            tab !== "multi";

        rangeLabel.hidden = true;

        if (tab === "multi") syncMultiRangeControls();

        resultsRoot
            .querySelector(
                "[data-source-label]",
            )
            .textContent =
                tx(
                    tab === "segment"
                        ? "generated_segment"
                        : "available_range",
                );

        applySectionVisibility();
        renderFrame();
    };

    tabBar
        .querySelectorAll(
            "[data-tab]",
        )
        .forEach(
            (button) =>
                button.addEventListener(
                    "click",
                    () =>
                        setTab(
                            button.dataset.tab,
                        ),
                ),
        );

    segmentSelect.addEventListener(
        "change",
        () => {
            stop();

            state.index =
                0;

            renderFrame();
        },
    );

    rangeStart.addEventListener("change", () => {
        stop();
        state.multiRangeUserSet = true;
        state.multiStart = Number(rangeStart.value);
        if (state.multiEnd == null || state.multiStart > state.multiEnd) {
            state.multiEnd = state.multiStart;
        }
        state.index = 0;
        syncMultiRangeControls();
        renderFrame();
    });

    rangeEnd.addEventListener("change", () => {
        stop();
        state.multiRangeUserSet = true;
        state.multiEnd = Number(rangeEnd.value);
        if (state.multiStart == null || state.multiEnd < state.multiStart) {
            state.multiStart = state.multiEnd;
        }
        state.index = 0;
        syncMultiRangeControls();
        renderFrame();
    });

    seek.addEventListener(
        "input",
        () =>
            playback.seek(
                Number(seek.value),
            ),
    );

    volume.addEventListener(
        "input",
        () => {
            audio.volume =
                Number(
                    volume.value,
                );
        },
    );

    playButton.addEventListener(
        "click",
        () => {
            if (state.playing) {
                playback.pause();
            } else {
                playback.play(
                    state.index,
                );
            }
        },
    );

    const refreshSettings = (config) => {
        root
            .querySelectorAll(
                "[data-preview]",
            )
            .forEach((input) => {
                const value =
                    config.preview[
                        input.dataset.preview
                    ];

                if (
                    input.type
                    === "checkbox"
                ) {
                    input.checked =
                        !!value;
                } else {
                    input.value =
                        value ?? "";
                }
            });
    };

    root
        .querySelectorAll(
            "[data-preview]",
        )
        .forEach((input) => {
            input.addEventListener(
                "change",
                () => {
                    store.patch(
                        "preview",
                        input.dataset.preview,
                        input.type
                            === "checkbox"
                            ? input.checked
                            : Number(
                                input.value,
                            ),
                    );
                },
            );
        });

    const unsubscribe =
        store.subscribe(
            refreshSettings,
        );

    refreshSettings(
        store.get(),
    );

    const consumePreview = (detail = {}) => {
        const item = {
            ...detail,
            frames:
                detail.frames
                || [],
            image_b64:
                detail.image_b64
                || detail.imageB64
                || "",

        };

        if (detail.live) {
            const key =
                stageKey(
                    detail.stage,
                );

            if (
                state.activeLiveStage
                !== key
                && state.liveStage
                === state.activeLiveStage
            ) {
                freezeCurrentLive();
            }

            stopLiveMedia();

            state.liveByStage[key] =
                item;

            state.liveFrozen[key] =
                "";

            state.activeLiveStage =
                key;

            state.liveStage =
                key;

            if (LIVE_TABS.includes(state.tab)) {
                state.tab =
                    key;
            }

            pipelineStatus.textContent =
                `${tx("segment_word")} ${
                    Number(
                        detail.segment_index
                        || 0,
                    ) + 1
                }`
                + ` · ${stageText(detail.stage)}`
                + `${
                    detail.step
                        ? ` · ${tx("step")} ${detail.step}/${detail.total_steps || "?"}`
                        : ""
                }`;

            renderLive();

            return;
        }

        state.segments.set(
            Number(
                detail.segment_index
                || 0,
            ),
            item,
        );

        segmentSelect.innerHTML =
            [...state.segments.keys()]
                .sort(
                    (a, b) =>
                        a - b,
                )
                .map(
                    (index) =>
                        `<option value="${index}">${tx("segment_word")} ${index + 1}</option>`,
                )
                .join("");

        const keys =
            [...state.segments.keys()]
                .sort(
                    (a, b) =>
                        a - b,
                );

        rangeLabel.textContent =
            keys.length
                ? `S${keys[0] + 1} → S${keys.at(-1) + 1}`
                : tx("no_valid");
        syncMultiRangeControls();

        renderFrame();
    };

    const clear = () => {
        stop();
        stopLiveMedia({
            clear: true,
        });

        state.liveStage =
            "generation";

        state.activeLiveStage =
            "generation";

        state.liveByStage = {
            generation: null,
            global_refine: null,
        };

        state.liveFrozen = {
            generation: "",
            global_refine: "",
        };

        state.segments.clear();
        state.multiStart = null;
        state.multiEnd = null;
        state.multiRangeUserSet = false;
        syncMultiRangeControls();

        state.frames =
            [];

        state.index =
            0;

        segmentSelect.replaceChildren();

        audio.removeAttribute(
            "src",
        );

        audio.load?.();

        volume.disabled =
            true;

        const report =
            root.querySelector(
                "[data-report]",
            );

        delete report.dataset.hasReport;

        report.textContent =
            tx("waiting_report");

        renderLive();
        renderFrame();
    };

    const setReport = (text) => {
        const report =
            root.querySelector(
                "[data-report]",
            );

        report.textContent =
            String(
                text || "",
            );

        report.dataset.hasReport =
            text
                ? "1"
                : "";
    };

    const setAudio = (detail = {}) => {
        if (!detail.audio_b64) {
            return;
        }

        stop();

        audio.src =
            dataUrl(
                detail.audio_b64,
                detail.media_type
                || "audio/wav",
            );

        audio.volume =
            Number(
                volume.value,
            );

        volume.disabled =
            false;
    };

    const setPipelineStatus = (detail = {}) => {
        const phase =
            String(
                detail.phase
                || "plan",
            );

        const stage =
            phase === "global_upscale"
            || phase === "global_refine"
                ? tx("global_refine")
                : phase === "assemble"
                    ? tx("assemble")
                    : phase === "finalize"
                        || phase === "finish"
                        ? tx("finalize")
                        : tx("generation");

        const step =
            detail.phase_max > 1
                ? ` · ${tx("step")} ${detail.phase_value}/${detail.phase_max}`
                : "";

        pipelineStatus.textContent =
            `${tx("segment_word")} ${
                detail.timeline_segment
                || detail.segment
                || 1
            }/${
                detail.timeline_segment_total
                || detail.segment_total
                || 1
            } · ${stage}${step}`;
    };

    const setPageVisibility = (page) => {
        state.page =
            String(
                page || "",
            );

        if (!sectionVisible("live")) {
            if (
                state.liveStage
                === state.activeLiveStage
            ) {
                freezeCurrentLive();
            }

            stopLiveMedia();
        } else {
            renderLive();
        }

        if (!sectionVisible("results")) {
            stop();
        }

        applySectionVisibility();
    };

    const refreshLabels = () => {
        root
            .querySelectorAll(
                "[data-output-text]",
            )
            .forEach((element) => {
                const key =
                    element.dataset.outputText;

                if (
                    key === "not_completed"
                    && element.dataset.hasResult
                ) {
                    return;
                }

                if (
                    key === "waiting_report"
                    && element.dataset.hasReport
                ) {
                    return;
                }

                if (
                    key
                    && OUTPUT_TEXT[key]
                ) {
                    element.textContent =
                        tx(key);
                }
            });

        root
            .querySelectorAll(
                "[data-output-title]",
            )
            .forEach((element) => {
                element.title =
                    tx(
                        element.dataset.outputTitle,
                    );
            });

        resultsRoot
            .querySelector(
                "[data-source-label]",
            )
            .textContent =
                tx(
                    state.resultsTab === "segment"
                        ? "generated_segment"
                        : "available_range",
                );

        for (const select of [segmentSelect, rangeStart, rangeEnd]) {
            for (const option of select.options) {
                option.textContent =
                    `${tx("segment_word")} ${Number(option.value) + 1}`;
            }
        }

        playButton.textContent =
            tx(
                state.playing
                    ? "pause"
                    : "play",
            );

        renderLive();
        renderFrame();
    };

    refreshLabels();
    setTab("generation");

    return {
        root,
        tabBar,
        liveRoot,
        resultsRoot,
        state,

        host: singleHost ? containers : null,
        parts: Array.isArray(options.parts) && options.parts.length
            ? options.parts
            : ["live", "results"],
        singleHost,

        consumePreview,
        clear,
        setReport,
        setAudio,
        setPipelineStatus,
        setTab,
        setLiveStage,
        setPageVisibility,

        runStatusEl:
            root.querySelector(
                '[data-r="run-status"]',
            ),

        runTitleEl:
            root.querySelector(
                '[data-r="run-title"]',
            ),

        runDetailEl:
            root.querySelector(
                '[data-r="run-detail"]',
            ),

        runOverallEl:
            root.querySelector(
                '[data-r="run-overall"]',
            ),

        runPhaseEl:
            root.querySelector(
                '[data-r="run-phase"]',
            ),

        runSelectBar:
            root.querySelector(
                '[data-r="run-select-bar"]',
            ),

        runSelectSummary:
            root.querySelector(
                '[data-r="run-select-summary"]',
            ),

        destroy() {
            stop();
            stopLiveMedia({
                clear: true,
            });

            playback.destroy();
            unsubscribe();

            for (const url of createdMediaUrls) {
                URL.revokeObjectURL(url);
            }

            clearLiveFrameUrls();
            createdMediaUrls.clear();
        },
    };
}