"use strict";
// Contract tests for every folder in plugins/.
//
//   node --test tests/
//
// These tests do not start Discord. They check the shape of a plugin file and
// the promises this repository makes about plugins: the file loads, it has the
// five fields the loader needs, the settings id follows the folder name, the
// id is unique, the file is plain CommonJS, and any network use is on the
// documented list.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const PLUGINS = path.join(ROOT, "plugins");
const NAMES_FILE = path.join(ROOT, "docs", "NAMES.md");

/**
 * Plugins that may use fetch or XMLHttpRequest, with the reason.
 *
 * "Allowed" here means "the network use was written on purpose and is explained
 * in tests/README.md". It is not a claim that the plugin is safe: each one is
 * listed with what it talks to.
 */
const NETWORK_ALLOWED = new Map([
    ["addAttachments", "upload slot URL that Discord itself hands out"],
    ["clearURLs", "downloads the ClearURLs rule list once"],
    ["clientTheme", "reads Discord's own stylesheet"],
    ["copyFileContents", "reads an attachment from Discord's CDN"],
    ["dearrow", "asks the DeArrow service for a title"],
    ["decor", "asks the Decor avatar-decoration service"],
    ["gifProviderSwitcher", "Tenor and Giphy search endpoints"],
    ["musicRichPresence", "Last.fm or ListenBrainz, only with the user's key"],
    ["openInApp", "HEAD request to read a short link"],
    ["reactErrorDecoder", "reads React's error page for one code"],
    ["reviewDB", "the ReviewDB service, read-only"],
    ["translate", "the translation endpoint"],
    ["usrbg", "the USRBG banner list"],
    ["xsOverlay", "downloads an avatar image to send to XSOverlay"]
]);

// --- Helpers ---------------------------------------------------------------

function pluginFolders() {
    return fs
        .readdirSync(PLUGINS, { withFileTypes: true })
        .filter(entry => entry.isDirectory())
        .map(entry => entry.name)
        .filter(name => fs.existsSync(path.join(PLUGINS, name, "index.js")))
        .sort();
}

function section(markdown, heading) {
    const start = markdown.indexOf(heading);
    if (start === -1) return "";
    const rest = markdown.slice(start + heading.length);
    const end = rest.search(/\n## /);
    return end === -1 ? rest : rest.slice(0, end);
}

/** Rows of a markdown table in one section: [first, second]. */
function tableRows(markdown, heading) {
    const rows = [];
    for (const line of section(markdown, heading).split("\n")) {
        const match = /^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/.exec(line);
        if (!match) continue;
        if (match[1] === "Folder name" || match[1].startsWith("---")) continue;
        rows.push([match[1], match[2]]);
    }
    return rows;
}

/**
 * Remove comments, string bodies and template bodies, so a tag-like piece of
 * text inside a string is not mistaken for JSX. Line numbers are not kept.
 */
function stripNonCode(source) {
    let out = "";
    let i = 0;
    while (i < source.length) {
        const ch = source[i];
        const next = source[i + 1];

        if (ch === "/" && next === "/") {
            while (i < source.length && source[i] !== "\n") i++;
            continue;
        }
        if (ch === "/" && next === "*") {
            i += 2;
            while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i++;
            i += 2;
            out += " ";
            continue;
        }
        if (ch === "\"" || ch === "'" || ch === "`") {
            const quote = ch;
            i++;
            while (i < source.length) {
                if (source[i] === "\\") {
                    i += 2;
                    continue;
                }
                if (source[i] === quote) {
                    i++;
                    break;
                }
                i++;
            }
            out += "\"\"";
            continue;
        }
        out += ch;
        i++;
    }
    return out;
}

function readPlugin(folder) {
    const file = path.join(PLUGINS, folder, "index.js");
    const source = fs.readFileSync(file, "utf8");
    const plugin = require(file);
    return { file, source, plugin };
}

const names = fs.readFileSync(NAMES_FILE, "utf8");
const folders = pluginFolders();
const exceptions = new Map(tableRows(names, "## Names that do not follow the rule"));
const listedRows = tableRows(names, "## Every plugin");

// --- 1. Load ---------------------------------------------------------------

test("every plugin folder has an index.js that loads", () => {
    assert.ok(folders.length > 0, "no plugin folders found");

    const broken = [];
    for (const folder of folders) {
        try {
            const plugin = require(path.join(PLUGINS, folder, "index.js"));
            if (!plugin) broken.push(`${folder}: module exports nothing`);
        } catch (error) {
            broken.push(`${folder}: ${String(error)}`);
        }
    }
    assert.deepStrictEqual(broken, [], "plugins that do not load");
});

// --- 2. Shape --------------------------------------------------------------

test("every plugin has name, displayName, description, authors and start", () => {
    const broken = [];

    for (const folder of folders) {
        const { plugin } = readPlugin(folder);
        if (typeof plugin.name !== "string" || plugin.name.length === 0) broken.push(`${folder}: name`);
        if (plugin.displayName !== folder) broken.push(`${folder}: displayName is ${plugin.displayName}`);
        if (typeof plugin.description !== "string" || plugin.description.length < 5) broken.push(`${folder}: description`);
        if (!Array.isArray(plugin.authors) || plugin.authors.length === 0) broken.push(`${folder}: authors`);
        if (typeof plugin.start !== "function") broken.push(`${folder}: start`);

        if (Array.isArray(plugin.aliases)) {
            for (const alias of plugin.aliases) {
                if (typeof alias !== "string" || alias.length === 0) broken.push(`${folder}: alias ${alias}`);
            }
        }
    }
    assert.deepStrictEqual(broken, [], "plugins with a missing or wrong field");
});

// --- 3. Name follows the folder -------------------------------------------

test("the settings id follows the folder name, except the documented names", () => {
    const broken = [];

    for (const folder of folders) {
        const { plugin } = readPlugin(folder);
        const expected = exceptions.get(folder) || folder.charAt(0).toLowerCase() + folder.slice(1);
        if (plugin.name !== expected) {
            broken.push(`${folder}: id is ${plugin.name}, expected ${expected}`);
        }
    }
    assert.deepStrictEqual(broken, [], "ids that do not match the folder name");
});

// --- 4. Unique ids ---------------------------------------------------------

test("no two plugins share a settings id", () => {
    const seen = new Map();
    const clashes = [];

    for (const folder of folders) {
        const { plugin } = readPlugin(folder);
        if (seen.has(plugin.name)) {
            clashes.push(`${plugin.name}: ${seen.get(plugin.name)} and ${folder}`);
        } else {
            seen.set(plugin.name, folder);
        }
    }
    assert.deepStrictEqual(clashes, [], "duplicate settings ids");
});

// --- 5. Plain CommonJS ----------------------------------------------------

test("every plugin is plain CommonJS with no JSX", () => {
    const broken = [];

    for (const folder of folders) {
        const { source } = readPlugin(folder);

        if (!/^\s*("use strict"|'use strict');/.test(source)) {
            broken.push(`${folder}: no "use strict" on the first line`);
        }

        const code = stripNonCode(source);

        if (/\bimport\s+[\w{*"']/.test(code) || /\bexport\s+(default|const|function|\{)/.test(code)) {
            broken.push(`${folder}: uses import or export`);
        }

        // A tag-like piece of code, after comments and strings are removed.
        if (/(?:return|=>)\s*\(?\s*<[A-Za-z][\w.]*[\s/>]|<[A-Z][\w.]*\s+[a-zA-Z-]+\s*=/.test(code)) {
            broken.push(`${folder}: looks like JSX`);
        }
    }
    assert.deepStrictEqual(broken, [], "plugins that are not plain CommonJS");
});

// --- 6. Network use is on the list ---------------------------------------

test("network use is only in plugins that are on the documented list", () => {
    const broken = [];

    for (const folder of folders) {
        const { source, plugin } = readPlugin(folder);
        const usesNetwork = /\bfetch\s*\(|XMLHttpRequest/.test(source);
        if (usesNetwork && !NETWORK_ALLOWED.has(plugin.name)) {
            broken.push(`${folder} (${plugin.name}) uses fetch or XMLHttpRequest`);
        }
    }
    assert.deepStrictEqual(broken, [], "undocumented network use");
});

test("the network list has no stale entries", () => {
    const existing = new Set(folders.map(folder => readPlugin(folder).plugin.name));
    const stale = [...NETWORK_ALLOWED.keys()].filter(name => !existing.has(name));
    assert.deepStrictEqual(stale, [], "names on the network list that are not plugins");
});

// --- 7. The docs agree with the folders ----------------------------------

test("the folder count matches docs/NAMES.md", () => {
    const declared = /There are (\d+) plugins/.exec(names);
    assert.ok(declared, "docs/NAMES.md does not say how many plugins there are");
    assert.strictEqual(Number(declared[1]), folders.length, "count in docs/NAMES.md");

    assert.strictEqual(listedRows.length, folders.length, "rows in the Every plugin table");

    const listed = new Set(listedRows.map(([folder]) => folder));
    const missing = folders.filter(folder => !listed.has(folder));
    const extra = [...listed].filter(folder => !folders.includes(folder));

    assert.deepStrictEqual(missing, [], "folders missing from docs/NAMES.md");
    assert.deepStrictEqual(extra, [], "names in docs/NAMES.md with no folder");
});
