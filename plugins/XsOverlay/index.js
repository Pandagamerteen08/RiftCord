"use strict";
/*
 * RiftCord port of Vencord's XSOverlay plugin (src/plugins/xsOverlay).
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Sends new-message and incoming-call notifications to XSOverlay, so they show
 * up in VR. Everything stays on this computer: the plugin talks to
 * 127.0.0.1 on the port the user picks, and to nothing else.
 *
 * Difference from Vencord: Vencord talks to a native helper in the main
 * process for the UDP mode and uses a WebSocket in the page for the normal
 * mode. RiftCord runs inside Discord's page with Node access, so both modes
 * live here: WebSocket by default, and a dgram socket when preferUDP is on.
 * The notification filter is written out by hand, because Vencord finds
 * Discord's own filter by its source text and that search does not work here.
 *
 * RiftCord extras beyond Vencord: quiet hours (`quietStart` / `quietEnd`, local
 * time as "HH:MM", works across midnight), `logSuppressed` to log dropped
 * notifications, and `RiftCord.xsOverlay.quiet()` to ask whether the quiet
 * window is active right now.
 */

const SUPPRESS_NOTIFICATIONS = 1 << 12;
const DM = 1;
const GROUP_DM = 3;
const UDP_PORT = 42069;

function calculateHeight(content) {
    if (content.length <= 100) return 100;
    if (content.length <= 200) return 150;
    if (content.length <= 300) return 200;
    return 250;
}

function calculateTimeout(content) {
    if (content.length <= 100) return 3;
    if (content.length <= 200) return 4;
    if (content.length <= 300) return 5;
    return 6;
}

module.exports = {
    name: "xsOverlay",
    displayName: "XsOverlay",
    description: "Sends Discord notifications to XSOverlay in VR, over localhost only.",
    authors: ["Nyako", "Vencord contributors", "RiftCord"],
    // Importing a Vencord file lowercases the first letter of "XSOverlay", so
    // the settings entry can arrive as either spelling.
    aliases: ["xSOverlay", "XSOverlay"],

    start(ctx) {
        const port = Math.max(1, Math.min(65535, Number(ctx.option("webSocketPort", 42070)) || 42070));
        const preferUDP = !!ctx.option("preferUDP", false);
        const botNotifications = !!ctx.option("botNotifications", false);
        const serverNotifications = !!ctx.option("serverNotifications", true);
        const dmNotifications = !!ctx.option("dmNotifications", true);
        const groupDmNotifications = !!ctx.option("groupDmNotifications", true);
        const callNotifications = !!ctx.option("callNotifications", true);
        const pingColor = String(ctx.option("pingColor", "#7289da")).replaceAll("#", "").trim();
        const channelPingColor = String(ctx.option("channelPingColor", "#8a2be2")).replaceAll("#", "").trim();
        const soundPath = String(ctx.option("soundPath", "default"));
        const fixedTimeout = Number(ctx.option("timeout", 3)) || 0;
        const lengthBasedTimeout = !!ctx.option("lengthBasedTimeout", true);
        const opacity = Math.max(0, Math.min(1, Number(ctx.option("opacity", 1))));
        const volume = Math.max(0, Math.min(1, Number(ctx.option("volume", 0.2))));
        // RiftCord extras, not in Vencord. Empty strings mean "off".
        const quietStart = String(ctx.option("quietStart", "")).trim();
        const quietEnd = String(ctx.option("quietEnd", "")).trim();
        const logSuppressed = !!ctx.option("logSuppressed", false);

        let socket = null;
        let udp = null;
        let nextTryAt = 0;
        let saidNoOverlay = false;
        const unsubs = [];

        // --- Stores ------------------------------------------------------------

        const store = name => () => ctx.webpack.findByProps(name);

        const channelStore = store("getChannel");
        const userStore = store("getCurrentUser");
        const guildStore = store("getGuild");
        const roleStore = store("getRole");
        const iconUtils = store("getUserAvatarURL");
        const dispatcher = () => ctx.webpack.findByProps("dispatch", "subscribe", "register");

        function currentUserId() {
            try {
                const users = userStore();
                const me = users && users.getCurrentUser();
                return me ? me.id : null;
            } catch {
                return null;
            }
        }

        function channelOf(id) {
            try {
                const channels = channelStore();
                return channels ? channels.getChannel(id) : null;
            } catch {
                return null;
            }
        }

        function isBlocked(userId) {
            try {
                const relationships = ctx.webpack.findByProps("isBlocked", "getRelationship");
                return !!(relationships && relationships.isBlocked(userId));
            } catch {
                return false;
            }
        }

        function isMuted(channel) {
            try {
                const settings = ctx.webpack.findByProps("isChannelMuted", "isMuted");
                if (!settings) return false;
                if (typeof settings.isChannelMuted === "function" && channel.guild_id) {
                    if (settings.isChannelMuted(channel.guild_id, channel.id)) return true;
                }
                if (typeof settings.isMuted === "function" && settings.isMuted(channel.id)) return true;
            } catch {
                // A store that is not ready must not stop a notification.
            }
            return false;
        }

        function shouldNotify(message, channel) {
            if (!message || !message.author || !channel) return false;
            if (message.author.id === currentUserId()) return false;
            if (message.author.bot && !botNotifications) return false;
            if ((message.flags || 0) & SUPPRESS_NOTIFICATIONS) return false;
            if (isBlocked(message.author.id)) return false;
            if (isMuted(channel)) return false;
            return true;
        }

        function allowedChannelType(channel) {
            if (channel.type === DM) return dmNotifications;
            if (channel.type === GROUP_DM) return groupDmNotifications;
            return serverNotifications;
        }

        // --- Sending -----------------------------------------------------------

        function startSocket() {
            if (socket && socket.readyState <= 1) return socket;
            try {
                socket = new WebSocket(`ws://127.0.0.1:${port}/?client=RiftCord`);
                socket.onerror = () => {
                    if (!saidNoOverlay) {
                        saidNoOverlay = true;
                        ctx.log("xsOverlay: no WebSocket on port", port, "- is XSOverlay running?");
                    }
                };
                socket.onopen = () => {
                    saidNoOverlay = false;
                };
            } catch (error) {
                ctx.log("xsOverlay: cannot open the socket:", String(error));
                socket = null;
            }
            return socket;
        }

        function startUdp() {
            if (udp) return udp;
            try {
                const dgram = require("dgram");
                udp = dgram.createSocket("udp4");
                udp.on("error", error => {
                    ctx.log("xsOverlay: UDP socket failed:", String(error));
                    try {
                        udp.close();
                    } catch {
                        /* already closed */
                    }
                    udp = null;
                });
            } catch (error) {
                ctx.log("xsOverlay: UDP is not available here, using the WebSocket:", String(error));
                udp = null;
            }
            return udp;
        }

        // RiftCord extra: a quiet-hours window in local time. Both values are
        // "HH:MM". If either is empty or both are equal, there is no window.
        function parseClock(text) {
            const match = /^(\d{1,2}):(\d{2})$/.exec(text);
            if (!match) return null;
            const hours = Number(match[1]);
            const minutes = Number(match[2]);
            if (hours > 23 || minutes > 59) return null;
            return hours * 60 + minutes;
        }

        function inQuietHours(now = new Date()) {
            const start = parseClock(quietStart);
            const end = parseClock(quietEnd);
            if (start === null || end === null || start === end) return false;
            const minute = now.getHours() * 60 + now.getMinutes();
            return start < end ? minute >= start && minute < end : minute >= start || minute < end;
        }

        function sendToOverlay(notification) {
            if (inQuietHours()) {
                if (logSuppressed) ctx.log("xsOverlay: quiet hours, notification dropped");
                return;
            }
            if (preferUDP) {
                const udpSocket = startUdp();
                if (udpSocket) {
                    const packet = { ...notification, messageType: notification.type };
                    try {
                        udpSocket.send(JSON.stringify(packet), UDP_PORT, "127.0.0.1");
                        return;
                    } catch (error) {
                        ctx.log("xsOverlay: UDP send failed:", String(error));
                    }
                }
            }

            if (Date.now() < nextTryAt) return;
            const ws = startSocket();
            if (!ws) return;

            const apiObject = {
                sender: "RiftCord",
                target: "xsoverlay",
                command: "SendNotification",
                jsonData: JSON.stringify(notification),
                rawData: null
            };

            const send = () => {
                try {
                    ws.send(JSON.stringify(apiObject));
                } catch (error) {
                    ctx.log("xsOverlay: send failed:", String(error));
                    nextTryAt = Date.now() + 30_000;
                }
            };

            if (ws.readyState === 1) send();
            else {
                ws.addEventListener("open", send, { once: true });
            }
        }

        function sendOtherNotif(content, title) {
            const timeout = lengthBasedTimeout ? calculateTimeout(content) : fixedTimeout;
            sendToOverlay({
                type: 1,
                timeout,
                height: calculateHeight(content),
                opacity,
                volume,
                audioPath: soundPath,
                title,
                content,
                useBase64Icon: false,
                icon: "default",
                sourceApp: "RiftCord"
            });
        }

        async function avatarAsBase64(user) {
            try {
                const icons = iconUtils();
                if (!icons || typeof icons.getUserAvatarURL !== "function") return null;
                const url = icons.getUserAvatarURL(user, false, 128);
                const response = await fetch(url);
                const blob = await response.blob();
                return await new Promise(resolve => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(String(reader.result).split(",")[1] || null);
                    reader.onerror = () => resolve(null);
                    reader.readAsDataURL(blob);
                });
            } catch {
                return null;
            }
        }

        async function sendMsgNotif(title, content, message) {
            const icon = await avatarAsBase64(message.author);
            const timeout = lengthBasedTimeout ? calculateTimeout(content) : fixedTimeout;
            sendToOverlay({
                type: 1,
                timeout,
                height: calculateHeight(content),
                opacity,
                volume,
                audioPath: soundPath,
                title,
                content,
                useBase64Icon: !!icon,
                icon: icon || "default",
                sourceApp: "RiftCord"
            });
        }

        // --- Text clean-up, the same shapes Vencord builds ---------------------

        function readable(message, channel) {
            let finalMsg = message.content || "";
            let title = "";

            if (channel.guild_id) {
                const guilds = guildStore();
                const guild = guilds ? guilds.getGuild(channel.guild_id) : null;
                title = `${message.author.username} (${guild ? guild.name : "server"}, #${channel.name})`;
            }
            if (channel.type === DM) title = String(message.author.username || "").trim();
            if (channel.type === GROUP_DM) {
                const name = String(channel.name || "").trim() ||
                    (channel.rawRecipients || []).map(user => user.username).join(", ");
                title = `${message.author.username} (${name})`;
            }
            if (message.referenced_message) title += " (reply)";

            if (message.embeds && message.embeds.length > 0) {
                finalMsg += " [embed] ";
                if (!message.content) finalMsg = "sent message embed(s)";
            }
            if (message.sticker_items) {
                finalMsg += " [sticker] ";
                if (!message.content) finalMsg = "sent a sticker";
            }

            const attachments = message.attachments || [];
            for (const file of attachments) {
                const isImage = typeof file.content_type === "string" && file.content_type.startsWith("image");
                finalMsg += isImage ? ` [image: ${file.filename}] ` : ` [attachment: ${file.filename}] `;
            }

            for (const user of message.mentions || []) {
                const name = user.username || "unknown-user";
                finalMsg = finalMsg.replace(
                    new RegExp(`<@!?${user.id}>`, "g"),
                    `<color=#${pingColor}><b>@${name}</color></b>`
                );
            }

            for (const roleId of message.mention_roles || []) {
                const roles = roleStore();
                const role = roles && channel.guild_id ? roles.getRole(channel.guild_id, roleId) : null;
                if (!role) continue;
                const color = role.colorString || `#${pingColor}`;
                finalMsg = finalMsg.replace(`<@&${roleId}>`, `<b><color=${color}>@${role.name}</color></b>`);
            }

            finalMsg = finalMsg.replace(/<(a?):(\w+):\d+>/g, ":$2:");
            finalMsg = finalMsg.replace(/<#(\d+)>/g, (_, id) => {
                const mentioned = channelOf(id);
                return `<b><color=#${channelPingColor}>#${mentioned ? mentioned.name : "unknown-channel"}</color></b>`;
            });

            return { title, content: finalMsg };
        }

        // --- Discord events ----------------------------------------------------

        function onMessage(event) {
            const message = event && event.message;
            if (!message || event.optimistic) return;
            const channel = channelOf(message.channel_id);
            if (!channel) return;

            try {
                if (!shouldNotify(message, channel)) return;
                if (!allowedChannelType(channel)) return;
                const { title, content } = readable(message, channel);
                sendMsgNotif(title, content, message);
            } catch (error) {
                ctx.log("xsOverlay: message handling failed:", String(error));
            }
        }

        function onCall(event) {
            const call = event && event.call;
            if (!call || !callNotifications) return;
            const me = currentUserId();
            if (!me || !Array.isArray(call.ringing) || !call.ringing.includes(me)) return;
            const channel = channelOf(call.channel_id);
            sendOtherNotif("Incoming call", `${channel ? channel.name : "Someone"} is calling you...`);
        }

        ctx.waitFor(dispatcher, dispatcherModule => {
            try {
                unsubs.push(dispatcherModule.subscribe("MESSAGE_CREATE", onMessage));
                unsubs.push(dispatcherModule.subscribe("CALL_UPDATE", onCall));
                ctx.log("xsOverlay ready on port", preferUDP ? UDP_PORT + " (UDP)" : port);
            } catch (error) {
                ctx.log("xsOverlay: cannot subscribe:", String(error));
            }
        }, { timeout: 60_000 });

        // A test helper, so the port can be checked without waiting for a message.
        const api = (window.RiftCord = window.RiftCord || {});
        const mine = {
            test: () => sendOtherNotif("This is a test notification!", "Hello from RiftCord"),
            quiet: () => inQuietHours()
        };
        api.xsOverlay = mine;

        return () => {
            for (const off of unsubs.splice(0)) {
                try {
                    off();
                } catch {
                    /* already gone */
                }
            }
            if (socket) {
                try {
                    socket.close();
                } catch {
                    /* already closed */
                }
                socket = null;
            }
            if (udp) {
                try {
                    udp.close();
                } catch {
                    /* already closed */
                }
                udp = null;
            }
            if (api.xsOverlay === mine) delete api.xsOverlay;
        };
    }
};
