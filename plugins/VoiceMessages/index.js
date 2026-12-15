"use strict";
/*
 * RiftCord port of Vencord's VoiceMessages plugin
 * (src/plugins/voiceMessages), GPL-3.0-or-later.
 *
 * Records the microphone with MediaRecorder, works out a waveform, uploads the
 * file through Discord's own uploader and posts it as a voice message.
 * No network service of our own is used.
 *
 * Difference from Vencord: Chromium cannot record Ogg/Opus, and RiftCord has no
 * WebM to Ogg remuxer yet, so the file goes up as WebM/Opus. Discord plays it;
 * iOS cannot. See docs/NAMES.md and the batch report.
 *
 * RiftCord extras (not in Vencord):
 *   options `maxSeconds`, `oggPreferred`, `playbackRate`, `showWaveform`
 *   behaviour: a live length counter that stops the recording at the limit,
 *   and a Delete button that throws the take away before it is sent
 */

const OGG = "audio/ogg; codecs=opus";
const WEBM = "audio/webm; codecs=opus";
const EMPTY_META = { waveform: "AAAAAAAAAAAA", duration: 1 };
const STYLE = "riftcord-voiceMessages";
const BTN_ID = "riftcord-vmsg-button";

const CSS = [
    "#" + BTN_ID + "{display:flex;align-items:center;justify-content:center;width:32px;height:32px;",
    "border:0;border-radius:4px;background:transparent;color:#b5bac1;cursor:pointer;font-size:16px;",
    "margin-right:4px;padding:0}",
    "#" + BTN_ID + ":hover{background:rgba(255,255,255,.06);color:#dbdee1}",
    ".riftcord-vmsg-backdrop{position:fixed;inset:0;z-index:2147483001;display:flex;align-items:center;",
    "justify-content:center;background:rgba(0,0,0,.6)}",
    ".riftcord-vmsg-modal{width:420px;max-width:92vw;background:#313338;color:#dbdee1;border-radius:8px;",
    "padding:20px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 8px 32px rgba(0,0,0,.5)}",
    ".riftcord-vmsg-modal h2{margin:0 0 12px;font-size:18px;color:#f2f3f5}",
    ".riftcord-vmsg-row{display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap}",
    ".riftcord-vmsg-row button{flex:1 1 auto;min-width:110px;padding:8px 12px;border:0;border-radius:4px;",
    "background:#4e5058;color:#fff;cursor:pointer;font:inherit}",
    ".riftcord-vmsg-row button.primary{background:#5865f2}",
    ".riftcord-vmsg-row button:disabled{opacity:.5;cursor:not-allowed}",
    ".riftcord-vmsg-note{font-size:12px;color:#f0b232;margin:8px 0 0}",
    ".riftcord-vmsg-status{color:#b5bac1;font-size:12px;margin:0 0 10px}",
    ".riftcord-vmsg-modal audio{width:100%;margin-bottom:12px}",
    ".riftcord-vmsg-wave{display:flex;align-items:center;gap:2px;height:32px;margin:0 0 10px}",
    ".riftcord-vmsg-wave span{flex:1 1 auto;min-width:1px;background:#5865f2;border-radius:1px}"
].join("");

module.exports = {
    name: "voiceMessages",
    displayName: "VoiceMessages",
    description: "Records a voice message from your microphone and sends it to the open channel.",
    authors: ["Vendicated", "Vap", "Nickyux", "RiftCord"],

    start(ctx) {
        let modal = null;
        let recorder = null;
        let stream = null;
        let chunks = [];
        let blob = null;
        let blobUrl = null;
        let closed = false;
        let tickTimer = null;
        let startedAt = 0;

        // RiftCord extras. Every default keeps the behaviour Vencord has.
        const limits = {
            maxSeconds: Math.max(5, Number(ctx.option("maxSeconds", 60)) || 60),
            preferOgg: ctx.option("oggPreferred", true) !== false,
            playbackRate: Math.min(3, Math.max(0.5, Number(ctx.option("playbackRate", 1)) || 1)),
            showWaveform: ctx.option("showWaveform", false) === true
        };

        ctx.css(STYLE, CSS);

        function stopStream() {
            if (recorder && recorder.state !== "inactive") {
                try {
                    recorder.stop();
                } catch {
                    /* already stopped */
                }
            }
            recorder = null;
            if (stream) {
                for (const track of stream.getTracks()) track.stop();
                stream = null;
            }
        }

        function closeModal() {
            closed = true;
            stopStream();
            if (tickTimer) clearInterval(tickTimer);
            tickTimer = null;
            if (blobUrl) URL.revokeObjectURL(blobUrl);
            blobUrl = null;
            if (modal) {
                modal.remove();
                modal = null;
            }
        }

        function setStatus(text) {
            const line = modal && modal.querySelector(".riftcord-vmsg-status");
            if (line) line.textContent = text;
        }

        async function metaFor(input) {
            try {
                const audioContext = new AudioContext();
                const buffer = await audioContext.decodeAudioData(input.slice(0));
                const samples = buffer.getChannelData(0);
                const width = Math.max(
                    32,
                    Math.min(256, Math.floor(buffer.duration * 10) || 32)
                );
                const bins = new Uint8Array(Math.min(width, samples.length));
                const perBin = Math.floor(samples.length / bins.length) || 1;

                for (let bin = 0; bin < bins.length; bin++) {
                    let squares = 0;
                    for (let offset = 0; offset < perBin; offset++) {
                        const sample = samples[bin * perBin + offset] || 0;
                        squares += sample * sample;
                    }
                    bins[bin] = Math.min(0xff, Math.floor(Math.sqrt(squares / perBin) * 0xff));
                }

                const peak = Math.max(...bins) || 1;
                const ratio = 1 + (0xff / peak - 1) * Math.min(1, 100 * (peak / 0xff) ** 3);
                for (let i = 0; i < bins.length; i++) bins[i] = Math.min(0xff, Math.floor(bins[i] * ratio));

                audioContext.close();
                return {
                    waveform: window.btoa(String.fromCharCode(...bins)),
                    duration: buffer.duration
                };
            } catch (error) {
                ctx.log("voiceMessages: cannot read audio", String(error));
                return EMPTY_META;
            }
        }

        async function sendVoiceMessage() {
            if (!blob) return;
            const SelectedChannelStore = ctx.webpack.findByProps(
                "getChannelId",
                "getLastSelectedChannelId"
            );
            const channelId = SelectedChannelStore && SelectedChannelStore.getChannelId();
            if (!channelId) {
                ctx.log("voiceMessages: no channel selected");
                return;
            }

            const CloudUpload = ctx.webpack.find(
                module => module && module.prototype && typeof module.prototype.trackUploadFinished === "function"
            );
            if (typeof CloudUpload !== "function") {
                ctx.log("voiceMessages: Discord uploader not found, cannot send");
                return;
            }

            const platforms = ctx.webpack.findByProps("WEB", "NATIVE");
            const file = new File([blob], "voice-message.ogg", { type: "audio/ogg; codecs=opus" });
            const upload = new CloudUpload(
                {
                    file,
                    isThumbnail: false,
                    platform: platforms ? platforms.WEB : 1
                },
                channelId
            );

            upload.on("error", () => ctx.log("voiceMessages: upload failed"));
            upload.on("complete", () => {
                const RestAPI = ctx.webpack.findByProps("get", "post", "put", "patch", "del");
                if (!RestAPI) {
                    ctx.log("voiceMessages: REST module not found");
                    return;
                }
                const meta = blob.__riftcordMeta || EMPTY_META;
                RestAPI.post({
                    url: "/channels/" + channelId + "/messages",
                    body: {
                        flags: 1 << 13,
                        channel_id: channelId,
                        content: "",
                        nonce: String(Date.now()) + String(Math.floor(Math.random() * 1000)),
                        sticker_ids: [],
                        type: 0,
                        attachments: [
                            {
                                id: "0",
                                filename: upload.filename,
                                uploaded_filename: upload.uploadedFilename,
                                waveform: meta.waveform,
                                duration_secs: meta.duration
                            }
                        ],
                        message_reference: null
                    }
                }).catch(error => ctx.log("voiceMessages: message failed", String(error)));
            });
            upload.upload();
        }

        async function startRecording() {
            const options = {
                echoCancellation: ctx.option("echoCancellation", true) !== false,
                noiseSuppression: ctx.option("noiseSuppression", true) !== false
            };

            try {
                const MediaEngineStore = ctx.webpack.findByProps("getInputDeviceId");
                if (MediaEngineStore) {
                    const deviceId = MediaEngineStore.getInputDeviceId();
                    if (deviceId) options.deviceId = deviceId;
                }
            } catch {
                /* device choice is optional */
            }

            try {
                stream = await navigator.mediaDevices.getUserMedia({ audio: options });
            } catch (error) {
                setStatus("Microphone not available: " + String(error.message || error));
                return;
            }

            if (closed) {
                stopStream();
                return;
            }

            const wanted = limits.preferOgg ? OGG : WEBM;
            const mimeType = MediaRecorder.isTypeSupported(wanted)
                ? wanted
                : MediaRecorder.isTypeSupported(WEBM)
                  ? WEBM
                  : "";
            chunks = [];
            recorder = mimeType
                ? new MediaRecorder(stream, { mimeType })
                : new MediaRecorder(stream);
            recorder.addEventListener("dataavailable", event => {
                if (event.data && event.data.size) chunks.push(event.data);
            });
            const current = recorder;
            current.addEventListener("stop", async () => {
                const type = current.mimeType || mimeType;
                if (stream) {
                    for (const track of stream.getTracks()) track.stop();
                    stream = null;
                }
                blob = new Blob(chunks, { type });
                blob.__riftcordMeta = EMPTY_META;
                if (blobUrl) URL.revokeObjectURL(blobUrl);
                blobUrl = URL.createObjectURL(blob);
                const meta = await metaFor(await blob.arrayBuffer());
                if (blob) blob.__riftcordMeta = meta;
                renderPreview();
            });
            recorder.start();
            startedAt = Date.now();
            setStatus("Recording...");
            renderPreview();
        }

        function renderPreview() {
            if (!modal) return;
            const host = modal.querySelector(".riftcord-vmsg-preview");
            if (!host) return;
            host.textContent = "";
            if (blobUrl) {
                const audio = document.createElement("audio");
                audio.controls = true;
                audio.src = blobUrl;
                host.appendChild(audio);
            }
            // RiftCord extra: draw the waveform of the take, when asked.
            if (limits.showWaveform && blob && blob.__riftcordMeta && blob.__riftcordMeta.waveform) {
                const bars = document.createElement("div");
                bars.className = "riftcord-vmsg-wave";
                let bytes = [];
                try {
                    bytes = Array.from(window.atob(blob.__riftcordMeta.waveform), ch => ch.charCodeAt(0));
                } catch {
                    bytes = [];
                }
                for (const value of bytes) {
                    const bar = document.createElement("span");
                    bar.style.height = Math.max(2, Math.round((value / 255) * 30)) + "px";
                    bars.appendChild(bar);
                }
                host.appendChild(bars);
            }

            const audio = host.querySelector("audio");
            if (audio) audio.playbackRate = limits.playbackRate;

            const isOgg = blob && blob.type.startsWith("audio/ogg");
            if (blob && !isOgg) {
                const note = document.createElement("p");
                note.className = "riftcord-vmsg-note";
                note.textContent =
                    "Recorded as WebM/Opus. Discord plays it, iOS does not. RiftCord has no Ogg remuxer yet.";
                host.appendChild(note);
            }
            const send = modal.querySelector('[data-action="send"]');
            if (send) send.disabled = !blob;
            const del = modal.querySelector('[data-action="delete"]');
            if (del) del.disabled = !blob;
            const stop = modal.querySelector('[data-action="record"]');
            if (stop) stop.textContent = recorder && recorder.state === "recording" ? "Stop recording" : "Start recording";
        }

        function openModal() {
            closed = false;
            blob = null;
            if (blobUrl) URL.revokeObjectURL(blobUrl);
            blobUrl = null;

            modal = document.createElement("div");
            modal.className = "riftcord-vmsg-backdrop";

            const box = document.createElement("div");
            box.className = "riftcord-vmsg-modal";
            box.innerHTML = [
                "<h2>Record Voice Message</h2>",
                '<p class="riftcord-vmsg-status">Ready. Press start and speak.</p>',
                '<div class="riftcord-vmsg-preview"></div>',
                '<div class="riftcord-vmsg-row">',
                '<button type="button" data-action="record">Start recording</button>',
                '<button type="button" data-action="send" class="primary" disabled>Send</button>',
                '<button type="button" data-action="delete" disabled>Delete take</button>',
                '<button type="button" data-action="cancel">Cancel</button>',
                "</div>"
            ].join("");

            box.querySelector('[data-action="record"]').addEventListener("click", () => {
                if (recorder && recorder.state === "recording") {
                    setStatus("Encoding...");
                    recorder.stop();
                    if (tickTimer) clearInterval(tickTimer);
                    tickTimer = null;
                    return;
                }
                startRecording();
                if (tickTimer) clearInterval(tickTimer);
                tickTimer = setInterval(() => {
                    if (!recorder || recorder.state !== "recording") return;
                    const elapsed = Date.now() - startedAt;
                    const seconds = Math.floor(elapsed / 1000);
                    const left = limits.maxSeconds - seconds;
                    const clock =
                        String(Math.floor(seconds / 60)).padStart(2, "0") +
                        ":" +
                        String(seconds % 60).padStart(2, "0");
                    setStatus("Recording... " + clock + " (" + Math.max(0, left) + "s left)");

                    // RiftCord extra: the hard stop at the limit.
                    if (elapsed >= limits.maxSeconds * 1000) {
                        setStatus("Reached the " + limits.maxSeconds + "s limit. Encoding...");
                        try {
                            recorder.stop();
                        } catch {
                            /* already stopped */
                        }
                        if (tickTimer) clearInterval(tickTimer);
                        tickTimer = null;
                    }
                }, 500);
            });

            box.querySelector('[data-action="send"]').addEventListener("click", () => {
                const audio = blob;
                if (!audio) return;
                audio.__riftcordMeta = blob.__riftcordMeta || EMPTY_META;
                sendVoiceMessage()
                    .then(() => closeModal())
                    .catch(error => ctx.log("voiceMessages: send failed", String(error)));
            });

            // RiftCord extra: throw the take away and start again.
            box.querySelector('[data-action="delete"]').addEventListener("click", () => {
                blob = null;
                if (blobUrl) URL.revokeObjectURL(blobUrl);
                blobUrl = null;
                setStatus("Take deleted. Press Start recording to record again.");
                renderPreview();
            });

            box.querySelector('[data-action="cancel"]').addEventListener("click", closeModal);
            modal.addEventListener("click", event => {
                if (event.target === modal) closeModal();
            });

            modal.appendChild(box);
            document.body.appendChild(modal);
        }

        /** Put our button next to Discord's upload button in the chat bar. */
        function ensureButton() {
            if (closed) return;
            const bar = document.querySelector('[class*="buttons_"]') || document.querySelector("form");
            if (!bar) return;
            if (document.getElementById(BTN_ID)) return;

            const button = document.createElement("button");
            button.id = BTN_ID;
            button.type = "button";
            button.title = "Send a voice message";
            button.setAttribute("aria-label", "Send a voice message");
            button.textContent = "\uD83C\uDFA4";
            button.addEventListener("click", openModal);
            bar.insertBefore(button, bar.firstChild);
        }

        ensureButton();
        const scan = setInterval(ensureButton, 2000);

        return () => {
            clearInterval(scan);
            closeModal();
            const button = document.getElementById(BTN_ID);
            if (button) button.remove();
            ctx.removeCss(STYLE);
        };
    }
};
