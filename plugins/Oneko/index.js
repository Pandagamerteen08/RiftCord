"use strict";
/*
 * RiftCord port of Vencord's Oneko plugin.
 * Original: Vencord (Devs.Ven), which runs adryd325's oneko.js.
 * oneko.js: https://github.com/adryd325/oneko.js (MIT).
 * This file is GPL-3.0-or-later.
 *
 * Vencord downloads oneko.js and runs it with eval. RiftCord does not run
 * code from the network. The movement, the sprite frames and the idle actions
 * are copied from oneko.js, and only the picture is loaded from the same
 * address Vencord uses.
 */

const GIF = "https://raw.githubusercontent.com/adryd325/oneko.js/14bab15a755d0e35cd4ae19c931d96d306f99f42/oneko.gif";

// Frame numbers, as in oneko.js. Each 32 by 32 frame is placed by its offset.
const SPRITES = {
    idle: [[-3, -3]],
    alert: [[-7, -3]],
    scratchSelf: [[-5, 0], [-6, 0], [-7, 0]],
    scratchWallN: [[0, 0], [0, -1]],
    scratchWallS: [[-7, -1], [-6, -2]],
    scratchWallE: [[-2, -2], [-2, -3]],
    scratchWallW: [[-4, 0], [-4, -1]],
    tired: [[-3, -2]],
    sleeping: [[-2, 0], [-2, -1]],
    N: [[-1, -2], [-1, -3]],
    NE: [[0, -2], [0, -3]],
    E: [[-3, 0], [-3, -1]],
    SE: [[-5, -1], [-5, -2]],
    S: [[-6, -3], [-7, -2]],
    SW: [[-5, -3], [-6, -1]],
    W: [[-4, -2], [-4, -3]],
    NW: [[-1, 0], [-1, -1]]
};

const SPEED = 10;

module.exports = {
    name: "oneko",
    displayName: "Oneko",
    description: "A cat follows the mouse pointer across the window.",
    authors: ["adryd325", "Vendicated", "RiftCord"],

    start(ctx) {
        if (document.getElementById("oneko")) return;

        const cat = document.createElement("div");
        cat.id = "oneko";
        cat.setAttribute("aria-hidden", "true");
        cat.style.cssText = [
            "position:fixed",
            "width:32px",
            "height:32px",
            "pointer-events:none",
            "image-rendering:pixelated",
            "background-image:url(" + GIF + ")",
            "background-repeat:no-repeat",
            "z-index:2147483647",
            "left:16px",
            "top:16px"
        ].join(";");

        let posX = 32;
        let posY = 32;
        let mouseX = 0;
        let mouseY = 0;
        let frameCount = 0;
        let idleTime = 0;
        let idleAnimation = null;
        let idleFrame = 0;
        let lastFrame = 0;

        const setSprite = (name, frame) => {
            const set = SPRITES[name];
            if (!set) return;
            const sprite = set[frame % set.length];
            cat.style.backgroundPosition = sprite[0] * 32 + "px " + sprite[1] * 32 + "px";
        };

        const resetIdle = () => {
            idleAnimation = null;
            idleFrame = 0;
        };

        const idle = () => {
            idleTime += 1;

            // About once every 20 seconds, do something other than sit still.
            if (idleTime > 10 && Math.floor(Math.random() * 200) === 0 && idleAnimation === null) {
                const choices = ["sleeping", "scratchSelf"];
                if (posX < 32) choices.push("scratchWallW");
                if (posY < 32) choices.push("scratchWallN");
                if (posX > window.innerWidth - 32) choices.push("scratchWallE");
                if (posY > window.innerHeight - 32) choices.push("scratchWallS");
                idleAnimation = choices[Math.floor(Math.random() * choices.length)];
            }

            switch (idleAnimation) {
                case "sleeping":
                    if (idleFrame < 8) {
                        setSprite("tired", 0);
                        break;
                    }
                    setSprite("sleeping", Math.floor(idleFrame / 4));
                    if (idleFrame > 192) resetIdle();
                    break;
                case "scratchWallN":
                case "scratchWallS":
                case "scratchWallE":
                case "scratchWallW":
                case "scratchSelf":
                    setSprite(idleAnimation, idleFrame);
                    if (idleFrame > 9) resetIdle();
                    break;
                default:
                    setSprite("idle", 0);
                    return;
            }
            idleFrame += 1;
        };

        const step = () => {
            frameCount += 1;

            const diffX = posX - mouseX;
            const diffY = posY - mouseY;
            const distance = Math.sqrt(diffX * diffX + diffY * diffY);

            if (distance < SPEED || distance < 48) {
                idle();
                return;
            }

            idleAnimation = null;
            idleFrame = 0;

            if (idleTime > 1) {
                setSprite("alert", 0);
                idleTime = Math.max(0, Math.min(idleTime, 7) - 1);
                return;
            }

            let direction = diffY / distance > 0.5 ? "N" : "";
            direction += diffY / distance < -0.5 ? "S" : "";
            direction += diffX / distance > 0.5 ? "W" : "";
            direction += diffX / distance < -0.5 ? "E" : "";
            setSprite(direction, frameCount);

            posX -= (diffX / distance) * SPEED;
            posY -= (diffY / distance) * SPEED;
            posX = Math.min(Math.max(16, posX), window.innerWidth - 16);
            posY = Math.min(Math.max(16, posY), window.innerHeight - 16);

            cat.style.left = posX - 16 + "px";
            cat.style.top = posY - 16 + "px";
        };

        let rafId = null;

        const onFrame = timestamp => {
            if (!cat.isConnected) return;
            if (!lastFrame) lastFrame = timestamp;
            if (timestamp - lastFrame > 100) {
                lastFrame = timestamp;
                step();
            }
            rafId = window.requestAnimationFrame(onFrame);
        };

        const onMouse = event => {
            mouseX = event.clientX;
            mouseY = event.clientY;
        };

        // A missing picture must not leave an invisible box behind.
        cat.addEventListener("error", () => {
            ctx.log("oneko: the cat picture did not load, plugin off");
            cat.remove();
        });

        document.body.appendChild(cat);
        document.addEventListener("mousemove", onMouse);
        rafId = window.requestAnimationFrame(onFrame);

        ctx.log("oneko: cat is on the screen");

        return () => {
            if (rafId !== null) window.cancelAnimationFrame(rafId);
            document.removeEventListener("mousemove", onMouse);
            cat.remove();
        };
    }
};
