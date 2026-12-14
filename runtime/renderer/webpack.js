"use strict";
// Helpers around Discord's webpack module cache.
// RiftCord talks to Discord's own React code through these modules.

let cachedRequire = null;

function getRequire() {
    if (cachedRequire) return cachedRequire;

    let chunk = window.webpackChunkdiscord_app;
    if (!chunk) return null;

    if (!Array.isArray(chunk)) {
        // Very old layout. Nothing to do.
        return null;
    }

    chunk.push([
        [`riftcord_${Math.random().toString(36).slice(2)}`],
        {},
        function (runtime) {
            cachedRequire = runtime;
        }
    ]);

    if (cachedRequire) {
        cachedRequire = cachedRequire.c || cachedRequire;
    }
    return cachedRequire;
}

function modules() {
    const req = getRequire();
    return (req && req.c) || {};
}

/**
 * Find one module by a test function.
 * @param {(exports: any, module: any) => boolean} filter
 */
function find(filter) {
    for (const id of Object.keys(modules())) {
        const module = modules()[id];
        if (!module || !module.exports) continue;
        try {
            if (filter(module.exports, module)) return module.exports;
        } catch {
            // Some modules throw when read. Skip them.
        }
    }
    return undefined;
}

/** Find all modules that pass the test. */
function findAll(filter) {
    const out = [];
    for (const id of Object.keys(modules())) {
        const module = modules()[id];
        if (!module || !module.exports) continue;
        try {
            if (filter(module.exports, module)) out.push(module.exports);
        } catch {
            // Skip.
        }
    }
    return out;
}

/** Find one module by names on its default or named exports. */
function findByProps(...names) {
    return find(exports => exports && names.every(name => exports[name] !== undefined));
}

function findByCode(code) {
    return find((exports, module) => {
        const source = module && module.__src;
        if (typeof source === "string") return source.includes(code);
        return false;
    });
}

module.exports = { find, findAll, findByCode, findByProps, getRequire, modules };
