"use strict";
// Port of Vencord's shikiCodeblocks (GPL-3.0-or-later).
//
// Vencord loads Shiki (a Visual Studio Code highlighter) and a theme file from
// the network, then replaces Discord's code block component.
//
// RiftCord does not download a highlighter and does not fetch a theme. It
// colours the code block that Discord already draws, with a small tokenizer and
// a built-in dark and light palette. A custom Visual Studio Code theme file
// would need that download, so `customTheme` is read and reported, not used.
//
// Option keys kept: theme, customTheme, tryDiscordHighlighter, useDevIcon,
// bgOpacity.
//
// Extras beyond Vencord: maxChars (size limit for one block), scanDelayMs,
// italicComments, doubleClickCopies (double-click a coloured block to copy its
// code), and RiftCord.shikiCodeblocks.rescan().

const MAX_CHARS = 20000;
const MAX_TOKENS = 4000;

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

const KEYWORDS = new Set([
    "abstract", "as", "async", "await", "bool", "break", "case", "catch", "char", "class", "const", "constructor",
    "continue", "def", "default", "delete", "do", "double", "elif", "else", "enum", "export", "extends", "false",
    "final", "finally", "float", "fn", "for", "from", "func", "function", "get", "goto", "if", "impl", "import",
    "in", "instanceof", "int", "interface", "is", "lambda", "let", "long", "match", "namespace", "new", "nil",
    "None", "null", "of", "package", "private", "protected", "pub", "public", "raise", "readonly", "return",
    "self", "set", "short", "static", "struct", "super", "switch", "this", "throw", "throws", "trait", "true",
    "try", "type", "typeof", "undefined", "union", "unsafe", "use", "using", "var", "void", "where", "while",
    "with", "yield"
]);

const HASH_LANGS = new Set([
    "py", "python", "sh", "bash", "zsh", "shell", "console", "yaml", "yml", "toml", "rb", "ruby",
    "ps1", "powershell", "dockerfile", "r", "perl", "makefile", "ini", "conf"
]);

function escape(text) {
    return text.replace(/[&<>]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[character]));
}

function tokenize(code, lang) {
    const hash = HASH_LANGS.has(lang);
    const pattern = hash
        ? /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b0x[0-9a-fA-F]+\b|\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/g
        : /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b0x[0-9a-fA-F]+\b|\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/g;

    let out = "";
    let last = 0;
    let tokens = 0;
    let match;

    while ((match = pattern.exec(code)) !== null && tokens < MAX_TOKENS) {
        const [full, comment, string, number, word] = match;
        out += escape(code.slice(last, match.index));

        let kind = null;
        if (comment) kind = "cm";
        else if (string) kind = "st";
        else if (number) kind = "nu";
        else if (word) {
            if (KEYWORDS.has(word)) kind = "kw";
            else if (/^\s*\(/.test(code.slice(match.index + full.length, match.index + full.length + 40))) kind = "fn";
        }

        out += kind ? '<span class="rc-sh-' + kind + '">' + escape(full) + "</span>" : escape(full);
        last = match.index + full.length;
        tokens++;
    }

    return out + escape(code.slice(last));
}

function languageOf(pre) {
    const holder = pre.parentElement;
    const header = holder && holder.querySelector('[class*="codeHeader"], [class*="header"]');
    const label = header && header.textContent ? header.textContent.trim().toLowerCase() : "";
    const first = label.split(/\s+/)[0] || "";
    if (first && first !== "copy" && /^[a-z0-9+#.-]{1,16}$/.test(first)) {
        return first === "plain" || first === "plaintext" ? "txt" : first;
    }
    const code = pre.querySelector("code");
    const fromClass = /language-([\w+#.-]+)/.exec((code && code.className) || "");
    return fromClass ? fromClass[1].toLowerCase() : "txt";
}

module.exports = {
    name: "shikiCodeblocks",
    displayName: "ShikiCodeblocks",
    description: "Colours code blocks with a built-in highlighter and a dark or light palette. Nothing is downloaded.",
    authors: ["Vap", "RiftCord port"],

    start(ctx) {
        const theme = String(ctx.option("theme", "") || "");
        const customTheme = String(ctx.option("customTheme", "") || "");
        const preference = Number(ctx.option("tryDiscordHighlighter", 1));
        const useDevIcon = Number(ctx.option("useDevIcon", 1));
        const opacity = Math.max(0, Math.min(100, Number(ctx.option("bgOpacity", 100))));
        const maxChars = clamp(Number(ctx.option("maxChars", MAX_CHARS)) || MAX_CHARS, 500, 200000);
        const scanDelay = clamp(Number(ctx.option("scanDelayMs", 250)) || 250, 50, 5000);
        const italicComments = ctx.option("italicComments", true) !== false;
        const doubleClickCopies = !!ctx.option("doubleClickCopies", false);
        const host = typeof window !== "undefined" ? (window.RiftCord = window.RiftCord || {}) : null;

        const light = /light|solarized-light|github-light|quiet/i.test(theme || customTheme);
        const palette = light ? "light" : "dark";

        if (customTheme) {
            ctx.log("shikiCodeblocks: customTheme needs the theme file from the network, which this port does not fetch;", customTheme);
        }
        if (useDevIcon !== 0) {
            ctx.log("shikiCodeblocks: language icons need the devicon font file; this port leaves the language label as it is");
        }

        const done = new WeakMap(); // pre -> text it was coloured for

        function colour(pre) {
            const code = pre.querySelector("code");
            if (!code) return;
            const text = code.textContent || "";
            if (!text || text.length > maxChars) return;
            if (done.get(pre) === text) return;

            // 2 = prefer Discord's highlighter, 3 = always Discord's.
            if (preference >= 2 && code.querySelector("span")) {
                pre.setAttribute("data-rc-theme", palette);
                done.set(pre, text);
                return;
            }

            const lang = languageOf(pre);
            code.innerHTML = tokenize(text, lang);
            pre.setAttribute("data-rc-theme", palette);
            pre.setAttribute("data-rc-lang", lang);
            done.set(pre, text);
        }

        function scan() {
            const blocks = document.querySelectorAll("pre");
            for (const pre of blocks) {
                if (!pre.querySelector("code")) continue;
                try {
                    colour(pre);
                } catch (error) {
                    ctx.log("shikiCodeblocks: cannot colour a block:", String(error));
                }
            }
        }

        let queued = false;
        let pendingTimer = null;
        const schedule = () => {
            if (queued) return;
            queued = true;
            pendingTimer = setTimeout(() => {
                queued = false;
                pendingTimer = null;
                scan();
            }, scanDelay);
        };

        const onDoubleClick = event => {
            if (!doubleClickCopies) return;
            const target = event.target;
            const pre = target && typeof target.closest === "function" ? target.closest("pre[data-rc-theme]") : null;
            if (!pre) return;
            const code = pre.querySelector("code");
            const value = code ? code.textContent || "" : "";
            if (!value) return;
            try {
                if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                    const written = navigator.clipboard.writeText(value);
                    if (written && typeof written.catch === "function") written.catch(() => {});
                    ctx.log("shikiCodeblocks: copied a code block");
                }
            } catch (error) {
                ctx.log("shikiCodeblocks: copy failed:", String(error));
            }
        };
        document.addEventListener("dblclick", onDoubleClick, true);

        ctx.css(
            "shikiCodeblocks",
            [
                "pre[data-rc-theme]{border-radius:6px;padding:6px 0;",
                "background:rgba(30,31,34," + (opacity / 100) + ")!important}",
                "pre[data-rc-theme=light]{background:rgba(246,248,250," + (opacity / 100) + ")!important}",
                "pre[data-rc-theme] code{--rc-fg:#d4d4d4;--rc-kw:#c586c0;--rc-st:#ce9178;--rc-nu:#b5cea8;",
                "--rc-cm:#6a9955;--rc-fn:#dcdcaa;color:var(--rc-fg)!important}",
                "pre[data-rc-theme=light] code{--rc-fg:#1f2328;--rc-kw:#af00db;--rc-st:#a31515;--rc-nu:#098658;",
                "--rc-cm:#008000;--rc-fn:#795e26}",
                "pre[data-rc-theme] .rc-sh-kw{color:var(--rc-kw)}",
                "pre[data-rc-theme] .rc-sh-st{color:var(--rc-st)}",
                "pre[data-rc-theme] .rc-sh-nu{color:var(--rc-nu)}",
                "pre[data-rc-theme] .rc-sh-cm{color:var(--rc-cm)" + (italicComments ? ";font-style:italic" : "") + "}",
                "pre[data-rc-theme] .rc-sh-fn{color:var(--rc-fn)}"
            ].join("")
        );

        const observer = new MutationObserver(schedule);
        observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
        if (host) host.shikiCodeblocks = { rescan: scan };
        scan();

        return () => {
            observer.disconnect();
            if (pendingTimer) clearTimeout(pendingTimer);
            document.removeEventListener("dblclick", onDoubleClick, true);
            if (host) delete host.shikiCodeblocks;
            for (const pre of document.querySelectorAll("pre[data-rc-theme]")) {
                const code = pre.querySelector("code");
                if (code) code.textContent = code.textContent;
                pre.removeAttribute("data-rc-theme");
                pre.removeAttribute("data-rc-lang");
            }
            ctx.removeCss("shikiCodeblocks");
        };
    }
};
