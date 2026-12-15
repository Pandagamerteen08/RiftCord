"use strict";
// Port of Vencord's NoTypingAnimation (GPL-3.0-or-later). RiftCord is under the
// same licence.
//
// Vencord sets Discord's typing-dots component back to a still frame, so the
// three dots do not animate and the CPU stays quiet. RiftCord does not rewrite
// the component, so this port stops the same animation with CSS: the dots stay
// visible, they only stop moving.

module.exports = {
    name: "noTypingAnimation",
    displayName: "NoTypingAnimation",
    description: "Stops the typing dots animation, which costs CPU for no gain.",
    authors: ["AutumnVN", "RiftCord"],

    start(ctx) {
        // The typing row is the element whose class name starts with "typing"
        // (typing, typingDots, typingIndicator). The dots inside it animate.
        // Nothing outside that row is touched.
        ctx.css(
            "noTypingAnimation",
            [
                '[class^="typing"] [class*="dot"],[class*="typing"] [class*="dot"]',
                "{animation:none!important;transition:none!important}",
                '[class*="typingDots"], [class*="typingIndicator"]',
                "{animation:none!important}",
                '@media (prefers-reduced-motion: reduce){',
                '[class*="typing"] *{animation:none!important}',
                "}"
            ].join("")
        );

        ctx.log("noTypingAnimation: typing dots are still");

        return () => ctx.removeCss("noTypingAnimation");
    }
};
