"use strict";
// Port of Vencord's secretRingTone (GPL-3.0-or-later).
//
// Vencord flips Discord's internal random check so the secret ringtone plays.
// RiftCord has no source rewrite, so it cannot reach that check. Instead it
// replaces the ringtone sound with a file of your own:
//
//   <data dir>/secretRingTone/ringtone.ogg   (or .mp3, .wav, .m4a)
//
// The file plays whenever Discord asks for its normal ringing sound, which is
// the same moment the secret one appears. Without the file the plugin does
// nothing and says so once.
//
// Option key kept from Vencord: onlySnow. Vencord uses it to skip the special
// event ringtones; here it means "also replace the event beat", because that is
// the only other ringing sound this layer can see.
//
// Extras beyond Vencord: volume, loop, fileName (use your own file in the
// folder), and RiftCord.secretRingTone.test() to hear the file at once.

const CANDIDATES = ["ringtone.ogg", "ringtone.mp3", "ringtone.wav", "ringtone.m4a"];

module.exports = {
    name: "secretRingTone",
    displayName: "SecretRingTone",
    description: "Plays your own ringtone file instead of Discord's normal ringtone, which is how the secret one appears.",
    authors: ["AndrewDLO", "FieryFlames", "RamziAH", "RiftCord port"],
    aliases: ["secretRingToneEnabler"],

    start(ctx) {
        const folder = ctx.path.join(ctx.dataDir, "secretRingTone");
        const onlySnow = !!ctx.option("onlySnow", false);
        const wanted = String(ctx.option("fileName", "") || "").trim();
        const rawVolume = Number(ctx.option("volume", 1));
        const volume = Number.isFinite(rawVolume) ? Math.max(0, Math.min(1, rawVolume)) : 1;
        const loop = !!ctx.option("loop", false);
        const host = typeof window !== "undefined" ? (window.RiftCord = window.RiftCord || {}) : null;

        const names = wanted ? [wanted].concat(CANDIDATES) : CANDIDATES;
        let file = null;
        for (const name of names) {
            const candidate = ctx.path.join(folder, name);
            if (ctx.fs.existsSync(candidate)) {
                file = candidate;
                break;
            }
        }

        if (!file) {
            ctx.log(
                "secretRingTone: no file. Put ringtone.ogg (or .mp3, .wav, .m4a) in",
                folder,
                "and restart Discord"
            );
            if (host) host.secretRingTone = { file: () => null, test: () => false };
            return () => {
                if (host) delete host.secretRingTone;
            };
        }

        // file:// works inside the renderer because RiftCord loads the page
        // with Node access.
        const url = "file:///" + file.replace(/\\/g, "/").replace(/^\//, "");
        ctx.log("secretRingTone: using", file);

        const isRinging = source => {
            if (!source) return false;
            if (!/call_ringing/i.test(source)) return false;
            if (onlySnow) return true;
            // Without onlySnow, leave Discord's special event beats alone.
            return !/call_ringing_beat|_event/i.test(source);
        };

        // Discord plays the ringtone by starting an audio element. Swap its
        // source just before it starts, and apply the volume and loop options.
        if (typeof HTMLMediaElement !== "undefined") {
            ctx.patch(HTMLMediaElement.prototype, "play", {
                before() {
                    try {
                        const current = this.currentSrc || this.src || "";
                        if (!isRinging(current)) return;
                        if (this.src !== url) this.src = url;
                        this.volume = volume;
                        this.loop = loop;
                    } catch {
                        // A detached element is not a problem.
                    }
                }
            });
        }

        const test = () => {
            try {
                if (typeof Audio === "function") {
                    const sample = new Audio(url);
                    sample.volume = volume;
                    const played = sample.play();
                    if (played && typeof played.catch === "function") played.catch(() => {});
                }
                ctx.log("secretRingTone: test played", file);
                return true;
            } catch (error) {
                ctx.log("secretRingTone: test failed:", String(error));
                return false;
            }
        };
        if (host) host.secretRingTone = { file: () => file, test };

        // Some builds go through WebAudio instead. Catch that path too, by
        // rewriting the url handed to fetch.
        if (typeof window !== "undefined" && typeof window.fetch === "function") {
            const originalFetch = window.fetch;
            const patchedFetch = function (input, init) {
                const source = typeof input === "string" ? input : input && input.url;
                if (isRinging(source)) {
                    return originalFetch.call(this, url, init);
                }
                return originalFetch.call(this, input, init);
            };
            window.fetch = patchedFetch;
            return () => {
                if (window.fetch === patchedFetch) window.fetch = originalFetch;
                if (host) delete host.secretRingTone;
            };
        }

        return () => {
            if (host) delete host.secretRingTone;
        };
    }
};
