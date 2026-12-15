"use strict";
// Keeps the docs in step with the plugin folders.
//
//   node tools/sync-docs.js
//
// It reads every plugins/<Folder>/index.js, then rewrites:
//   * docs/NAMES.md      the folder name and settings id of every plugin
//   * docs/PARITY.md     the stage of every Vencord plugin we have
//   * docs/CATALOGUE.md  one table row per plugin, with its description
//
// The plugin files are the only source of truth. Run this after adding a port.

const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const pluginsDir = path.join(root, "plugins");
const parityFile = path.join(root, "docs", "PARITY.md");
const namesFile = path.join(root, "docs", "NAMES.md");
const catalogueFile = path.join(root, "docs", "CATALOGUE.md");
const readmeFile = path.join(root, "README.md");

// --- 1. Read the plugins ---------------------------------------------------

const plugins = [];
for (const folder of fs.readdirSync(pluginsDir).sort()) {
    const file = path.join(pluginsDir, folder, "index.js");
    if (!fs.existsSync(file)) continue;
    const plugin = require(file);
    plugins.push({
        folder,
        id: plugin.name,
        aliases: Array.isArray(plugin.aliases) ? plugin.aliases : [],
        description: plugin.description || ""
    });
}

const byId = new Map();
for (const plugin of plugins) byId.set(plugin.id, plugin);

// --- 2. Vencord names from PARITY.md ---------------------------------------

const parity = fs.readFileSync(parityFile, "utf8").split("\n");
const vencordName = new Map(); // id -> Vencord folder name, suffix included
for (const line of parity) {
    const match = /^\|\s*([A-Za-z][A-Za-z0-9]*)(\.[a-zA-Z.]+)?\s*\|\s*([^|]+?)\s*\|$/.exec(line);
    if (!match) continue;
    if (match[1] === "Plugin") continue;
    vencordName.set(match[1], match[1] + (match[2] || ""));
}

// --- 3. Rewrite the stages in PARITY.md ------------------------------------

let changedRows = 0;
const shipped = [];
const nextParity = parity.map(line => {
    const match = /^\|\s*([A-Za-z][A-Za-z0-9]*)(?:\.[a-zA-Z.]+)?\s*\|\s*([^|]+?)\s*\|$/.exec(line);
    if (!match) return line;
    const name = match[1];
    const stage = match[2].trim();
    if (name === "Plugin") return line;
    if (stage.startsWith("Skip")) return line;

    const plugin = byId.get(name);
    if (!plugin) return line;

    const wanted = `| ${vencordName.get(name) || name} | Shipped (\`${plugin.folder}\`) |`;
    if (wanted !== line) changedRows++;
    shipped.push(plugin.folder);
    return wanted;
});

fs.writeFileSync(parityFile, nextParity.join("\n"));

// --- 4. Write NAMES.md ----------------------------------------------------

const pascal = id => id.charAt(0).toUpperCase() + id.slice(1);
const exceptions = plugins.filter(plugin => plugin.folder !== pascal(plugin.id));
const withSuffix = plugins.filter(plugin => {
    const name = vencordName.get(plugin.id);
    return name && name.includes(".");
});

const lines = [];
lines.push("# Plugin names");
lines.push("");
lines.push("Every plugin has two names, and both matter.");
lines.push("");
lines.push("* **Folder name** - the folder under `plugins/`, and the name the settings");
lines.push("  window shows. Plain words with capitals, such as `MessageLogger`.");
lines.push("* **Settings id** - Vencord's name with a lower-case first letter, such as");
lines.push("  `messageLogger`. It is the key in `settings/settings.json`, so an");
lines.push("  imported Vencord file keeps working.");
lines.push("");
lines.push(`There are ${plugins.length} plugins. The rule is simple: the folder name is`);
lines.push("the id with a capital first letter. The list below is the whole truth, and");
lines.push("`node tools/sync-docs.js` writes it again from the plugin files.");
lines.push("");
lines.push("## Names that do not follow the rule");
lines.push("");
lines.push("| Folder name | Settings id | Why |");
lines.push("| --- | --- | --- |");
for (const plugin of exceptions) {
    const vencord = vencordName.get(plugin.id) || plugin.id;
    const why = vencord !== plugin.id
        ? `Vencord calls it \`${vencord}\``
        : "Reads better than the plain capital";
    lines.push(`| ${plugin.folder} | ${plugin.id} | ${why} |`);
}
lines.push("");
if (withSuffix.length > 0) {
    lines.push("Vencord adds a platform suffix to a few plugins. RiftCord drops the");
    lines.push("suffix, because the desktop build has no other platform.");
    lines.push("");
    lines.push("| RiftCord id | Vencord name |");
    lines.push("| --- | --- |");
    for (const plugin of withSuffix) {
        lines.push(`| ${plugin.id} | \`${vencordName.get(plugin.id)}\` |`);
    }
    lines.push("");
}
const aliased = plugins.filter(plugin => plugin.aliases.length > 0);
if (aliased.length > 0) {
    lines.push("## Old or other names that still switch a plugin on");
    lines.push("");
    lines.push("Vencord renamed a few plugins. A settings file that holds the old name");
    lines.push("still works, because the plugin declares the old name as an alias.");
    lines.push("");
    lines.push("| Settings id | Also accepted |");
    lines.push("| --- | --- |");
    for (const plugin of aliased) {
        lines.push(`| ${plugin.id} | ${plugin.aliases.map(alias => `\`${alias}\``).join(", ")} |`);
    }
    lines.push("");
}
lines.push("## Every plugin");
lines.push("");
lines.push("| Folder name | Settings id |");
lines.push("| --- | --- |");
for (const plugin of plugins) {
    lines.push(`| ${plugin.folder} | ${plugin.id} |`);
}
lines.push("");
lines.push("## Built-in features");
lines.push("");
lines.push("These have no Vencord plugin folder of their own. They are core features");
lines.push("that Vencord keeps in its main program.");
lines.push("");
lines.push("| Folder name | Settings id | Vencord feature |");
lines.push("| --- | --- | --- |");
lines.push("| QuickCss | quickCss | Custom CSS |");
lines.push("| Themes | themes | Themes folder |");
lines.push("| EnableDevtools | enableDevtools | Devtools on Stable |");
lines.push("| DisableBackgroundOptimization | disableBackgroundOptimization | No background throttling |");
lines.push("| WinCtrlQ | winCtrlQ | Control+Q quits Discord |");
lines.push("");

fs.writeFileSync(namesFile, lines.join("\n"));

// --- 5. Write CATALOGUE.md -------------------------------------------------
// A plain table: every plugin, sorted by folder name, with the one line it
// shows in the settings window. No prose, so it stays easy to scan and diff.

const catalogue = [];
catalogue.push("| Folder name | Settings id | Description |");
catalogue.push("| --- | --- | --- |");
for (const plugin of plugins) {
    const description = String(plugin.description)
        .replace(/\|/g, "\\|")
        .replace(/\s+/g, " ")
        .trim();
    catalogue.push(`| ${plugin.folder} | ${plugin.id} | ${description} |`);
}

fs.writeFileSync(catalogueFile, catalogue.join("\n") + "\n");

// --- 6. Keep the count in README and PARITY in step ------------------------

let readme = fs.readFileSync(readmeFile, "utf8");
readme = readme.replace(
    /\* \d+ ported Vencord plugins in `plugins\/`, one folder each\./,
    `* ${plugins.length} ported Vencord plugins in \`plugins/\`, one folder each.`
);
fs.writeFileSync(readmeFile, readme);

console.log(`plugins: ${plugins.length}`);
console.log(`PARITY rows written: ${shipped.length} (${changedRows} changed)`);
console.log(`CATALOGUE rows written: ${catalogue.length - 2}`);
console.log(`exceptions: ${exceptions.length}, aliases: ${aliased.length}`);
