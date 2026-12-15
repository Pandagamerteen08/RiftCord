"use strict";
/*
 * RiftCord port of Vencord's PauseInvitesForever.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Discord removed the "pause invites forever" switch from the invite settings.
 * The action itself still works: the server can carry the INVITES_DISABLED
 * feature, and Discord's own REST call sets it. Vencord puts a link inside
 * Discord's action sheet by rewriting the component source. RiftCord adds the
 * same link to the open dialog with the DOM, so no component patch is needed.
 *
 * A guild helper is also put on window.RiftCord for a non-English window,
 * where the dialog text does not match.
 *
 * RiftCord extras (not in Vencord): `confirmFirst` asks before the change,
 * `allowResume` adds a "Resume invites" link to a server whose invites are
 * paused already (the same PATCH, with the feature taken out), and
 * `logActions` controls the log line. RiftCord.pauseInvitesForever.resume()
 * resumes from the console.
 */

const LINK_CLASS = "riftcord-pause-invites";
const DIALOG_TEXT = /pause invites|invites are paused|invites permanently|invite pause/i;

function findStore(ctx, name) {
    return ctx.webpack.find(store => {
        try {
            return !!store && !!store.constructor && store.constructor.displayName === name;
        } catch {
            return false;
        }
    });
}

module.exports = {
    name: "pauseInvitesForever",
    displayName: "PauseInvitesForever",
    description: "Brings back the option to pause invites indefinitely, in the invite settings of a server.",
    authors: ["Dolfies", "amia"],

    start(ctx) {
        const links = [];
        let timer = null;

        const confirmFirst = () => !!ctx.option("confirmFirst", false);
        const allowResume = () => !!ctx.option("allowResume", false);
        const logActions = () => !!ctx.option("logActions", true);

        const rest = () =>
            ctx.webpack.find(
                module =>
                    module &&
                    typeof module === "object" &&
                    typeof module.del === "function" &&
                    typeof module.put === "function"
            );
        const guildStore = () =>
            findStore(ctx, "GuildStore") || ctx.webpack.findByProps("getGuild", "getGuilds");
        const permissionStore = () =>
            findStore(ctx, "PermissionStore") || ctx.webpack.findByProps("getGuildPermissionProps");

        function currentGuildId() {
            const match = /\/channels\/(\d+)/.exec(window.location.pathname || "");
            if (match) return match[1];
            const selected = findStore(ctx, "SelectedGuildStore");
            try {
                return selected ? selected.getLastSelectedGuildId() : null;
            } catch {
                return null;
            }
        }

        function currentGuild() {
            const id = currentGuildId();
            if (!id) return null;
            const store = guildStore();
            try {
                return store ? store.getGuild(id) : null;
            } catch {
                return null;
            }
        }

        function canManage(guild) {
            if (guild.ownerId && guild.ownerId === guild.currentUserIsOwnerId) return true;
            const store = permissionStore();
            if (!store) return true; // Let the server answer; it knows better.
            try {
                return !!store.getGuildPermissionProps(guild).canManageRoles;
            } catch {
                return true;
            }
        }

        function setInvitesPaused(guild, paused) {
            if (confirmFirst() && typeof window.confirm === "function") {
                const question = paused
                    ? "Pause invites in " + (guild.name || guild.id) + "?"
                    : "Resume invites in " + (guild.name || guild.id) + "?";
                if (!window.confirm(question)) return;
            }
            const api = rest();
            if (!api || typeof api.patch !== "function") {
                ctx.log("pause invites: Discord's REST module was not found, nothing sent");
                return;
            }
            const features = (guild.features || []).filter(feature => feature !== "INVITES_DISABLED");
            if (paused) features.push("INVITES_DISABLED");
            const done = api.patch({ url: "/guilds/" + guild.id, body: { features: Array.from(new Set(features)) } });
            if (done && typeof done.then === "function") {
                done.then(
                    () => {
                        if (logActions()) {
                            ctx.log(
                                paused ? "pause invites: invites are paused in" : "pause invites: invites are resumed in",
                                guild.name || guild.id
                            );
                        }
                    },
                    error => ctx.log("pause invites: Discord refused the change:", String(error))
                );
            }
        }

        function pause(guild) {
            setInvitesPaused(guild, true);
        }

        function resume(guild) {
            setInvitesPaused(guild, false);
        }

        function addLink(dialog) {
            if (dialog.querySelector("." + LINK_CLASS)) return;
            const guild = currentGuild();
            if (!guild) return;
            const paused = (guild.features || []).includes("INVITES_DISABLED");
            if (paused && !allowResume()) return;
            if (!canManage(guild)) return;

            const link = document.createElement("a");
            link.className = LINK_CLASS;
            link.href = "#";
            link.setAttribute("role", "button");
            link.textContent = paused ? " Resume invites." : " Pause invites forever.";
            link.style.cssText = "margin-left:4px;color:var(--text-link);cursor:pointer;text-decoration:none";
            link.addEventListener("click", event => {
                event.preventDefault();
                if (paused) resume(guild);
                else pause(guild);
            });

            // Put the link after the description text, not after the buttons.
            const blocks = dialog.querySelectorAll("div, p");
            let host = dialog;
            for (const block of blocks) {
                if (DIALOG_TEXT.test(block.textContent || "")) host = block;
            }
            host.appendChild(link);
            links.push(link);
        }

        function scan() {
            for (const dialog of document.querySelectorAll('[role="dialog"]')) {
                const text = dialog.textContent || "";
                if (!DIALOG_TEXT.test(text)) continue;
                try {
                    addLink(dialog);
                } catch (error) {
                    ctx.log("pause invites: cannot add the link:", String(error));
                }
            }
        }

        const observer = new MutationObserver(() => {
            if (timer) return;
            timer = setTimeout(() => {
                timer = null;
                scan();
            }, 200);
        });

        observer.observe(document.body || document.documentElement, { childList: true, subtree: true });

        // A helper for a window in another language, and for the console.
        window.RiftCord = window.RiftCord || {};
        const helper = () => {
            const guild = currentGuild();
            if (!guild) {
                ctx.log("pause invites: open a server first");
                return false;
            }
            pause(guild);
            return true;
        };
        helper.resume = () => {
            const guild = currentGuild();
            if (!guild) {
                ctx.log("pause invites: open a server first");
                return false;
            }
            resume(guild);
            return true;
        };
        window.RiftCord.pauseInvitesForever = helper;
        ctx.log("pause invites: link added to the dialog, and RiftCord.pauseInvitesForever() is ready");

        return () => {
            observer.disconnect();
            if (timer) clearTimeout(timer);
            for (const link of links) link.remove();
            links.length = 0;
            if (window.RiftCord && window.RiftCord.pauseInvitesForever === helper) {
                delete window.RiftCord.pauseInvitesForever;
            }
        };
    }
};
