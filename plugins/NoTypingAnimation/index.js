"use strict";
// Port of Vencord's NoTypingAnimation (GPL-3.0-or-later). RiftCord is under the
// same licence.
//
// Vencord sets Discord's typing-dots component back to a still frame, so the
// three dots do not animate and the CPU stays quiet. RiftCord does not rewrite
// the component, so this port stops the same animation with CSS: the dots stay
// visible, they only stop moving.
//
// RiftCord extras over Vencord:
//   - animateOnHover (off): dots move again while the pointer is over the row.
//   - includeReducedMotion (on): keep the reduced-motion rule for the whole row.

module.exports = {
    name: "noTypingAnimation",
    displayName: "NoTypingAnimation",
    description: "Stops the typing dots animation, which costs CPU for no gain.",
    authors: ["AutumnVN", "RiftCord"],

    start(ctx) {
        // The typing row is the element whose class name starts with "typing"
        // (typing, typingDots, typingIndicator). The dots inside it animate.
        // Nothing outside that row is touched.
        const animateOnHover = !!ctx.option("animateOnHover", false);
        const reducedMotion = ctx.option("includeReducedMotion", true) !== false;
        const dots = '[class^="typing"] [class*="dot"],[class*="typing"] [class*="dot"]';

        const parts = [];
        if (animateOnHover) {
            parts.push(dots + "{animation-play-state:paused!important;transition:none!important}");
            parts.push(dots + ":hover{animation-play-state:running!important}");
            parts.push('[class*="typing"]:hover [class*="dot"]{animation-play-state:running!important}');
        } else {
            parts.push(dots + "{animation:none!important;transition:none!important}");
        }
        parts.push('[class*="typingDots"], [class*="typingIndicator"]{animation:none!important}');
        if (reducedMotion) {
            parts.push('@media (prefers-reduced-motion: reduce){[class*="typing"] *{animation:none!important}}');
        }

        ctx.css("noTypingAnimation", parts.join(""));
        ctx.log("noTypingAnimation: typing dots are still");

        return () => ctx.removeCss("noTypingAnimation");
    }
};
