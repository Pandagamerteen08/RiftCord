"use strict";
// Port of Vencord's AlwaysExpandRoles (GPL-3.0-or-later).
//
// Vencord rewrites the profile popout component so the role list starts open.
// RiftCord cannot replace a React component, so this port does the same job in
// the page: when a profile popout shows a collapsed role list, it presses the
// expand control for you. One press per role list, and nothing else is touched.
//
// RiftCord extras: `expandOnHover` (off) opens the role list when the pointer
// enters a profile popout, a new behaviour Vencord does not have, and
// `skipOwnProfile` (off) leaves your own profile popout collapsed.

const PROFILE = '[class*="userProfile"], [class*="userPopout"], [class*="profilePanel"]';
const ROLE_AREA = '[class*="roleList"], [class*="roles"], [class*="role_"]';

/** Is this element the "show more roles" control? */
function isExpander(element) {
    if (!element || element.nodeType !== 1) return false;

    const label = String(element.getAttribute("aria-label") || "");
    const text = String(element.textContent || "").trim();

    // Discord writes either "+3" or a localised "Show more" label.
    if (/^\+\s*\d+$/.test(text)) return true;
    if (/\+?\s*\d+\s*(more|roles)?$/i.test(text) && text.length <= 8) return true;
    if (/show\s*(all|more)?\s*roles|expand\s*roles|more\s*roles/i.test(label)) return true;
    return false;
}

module.exports = {
    name: "alwaysExpandRoles",
    displayName: "AlwaysExpandRoles",
    description: "Always shows the full role list in profile popouts.",
    authors: ["surgedevs", "Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const pressed = new WeakSet();
        let queue = [];
        let timer = null;

        const expandOnHover = () => !!ctx.option("expandOnHover", false);
        const skipOwn = () => !!ctx.option("skipOwnProfile", false);

        function myId() {
            const store = ctx.webpack.findByProps("getCurrentUser", "getUser");
            try {
                const user = store && store.getCurrentUser ? store.getCurrentUser() : null;
                return user && user.id ? user.id : null;
            } catch {
                return null;
            }
        }

        function isOwnProfile(popout) {
            const me = myId();
            if (!me || !popout || !popout.querySelector) return false;
            const img = popout.querySelector('img[src*="/avatars/"]');
            const match = img && /\/avatars\/(\d+)\//.exec(img.getAttribute("src") || "");
            return !!match && match[1] === me;
        }

        function scan(root) {
            if (!root || !root.querySelectorAll) return;

            const scopes = [];
            if (root.matches && root.matches(PROFILE)) scopes.push(root);
            for (const popout of root.querySelectorAll ? root.querySelectorAll(PROFILE) : []) {
                scopes.push(popout);
            }

            for (const scope of scopes) {
                if (skipOwn() && isOwnProfile(scope)) continue;
                for (const area of scope.querySelectorAll(ROLE_AREA)) {
                    const candidates = area.querySelectorAll('button, [role="button"], [tabindex]');
                    for (const candidate of candidates) {
                        if (pressed.has(candidate)) continue;
                        if (!isExpander(candidate)) continue;
                        pressed.add(candidate);
                        // Press on the next frame, so React is done drawing.
                        queue.push(candidate);
                    }
                }
            }

            if (queue.length && !timer) {
                timer = setTimeout(() => {
                    timer = null;
                    const batch = queue;
                    queue = [];
                    for (const element of batch) {
                        try {
                            element.click();
                        } catch (error) {
                            ctx.log("alwaysExpandRoles: press failed:", String(error));
                        }
                    }
                    if (batch.length) ctx.log("expanded", batch.length, "role list(s)");
                }, 50);
            }
        }

        // New in RiftCord: hover is enough to expand a role list.
        function onOver(event) {
            if (!expandOnHover()) return;
            const target = event.target;
            if (!target || !target.closest) return;
            const popout = target.closest(PROFILE);
            if (popout) scan(popout);
        }

        document.addEventListener("mouseover", onOver, true);

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType === 1) scan(node);
                }
            }
        });

        ctx.waitFor(
            () => document.body,
            () => {
                observer.observe(document.body, { childList: true, subtree: true });
                scan(document.body);
                ctx.log("alwaysExpandRoles ready");
            },
            { interval: 100 }
        );

        return () => {
            observer.disconnect();
            document.removeEventListener("mouseover", onOver, true);
            if (timer) clearTimeout(timer);
            queue = [];
            ctx.log("alwaysExpandRoles off");
        };
    }
};
