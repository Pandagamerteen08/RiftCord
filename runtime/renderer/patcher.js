"use strict";
// Small patch helpers. Same idea as Vencord's patcher: replace one function on
// one object, keep the original in a closure, and hand back a function that
// puts it back.
//
// Every ported plugin uses these, so a plugin can always be switched off
// without a restart.

/**
 * Replace target[key] with a wrapper.
 * @param {object} target object that owns the function
 * @param {string} key name of the function
 * @param {{before?: Function, after?: Function, instead?: Function}} handlers
 *   before(args)  run first; return a value to stop the original
 *   after(args, result) run after; return a value to replace the result
 *   instead(args, original) replace the call; call original() to keep it
 * @returns {() => void} unpatch
 */
function patch(target, key, handlers = {}) {
    if (!target) throw new Error("patch: no target object");
    const original = target[key];
    if (typeof original !== "function") {
        throw new Error("patch: " + String(key) + " is not a function");
    }

    const wrapped = function wrapped(...args) {
        if (handlers.instead) {
            return handlers.instead.call(this, args, original.bind(this));
        }
        if (handlers.before) {
            const stop = handlers.before.call(this, args);
            if (stop !== undefined) return stop;
        }
        let result = original.apply(this, args);
        if (handlers.after) {
            const out = handlers.after.call(this, args, result);
            if (out !== undefined) result = out;
        }
        return result;
    };

    Object.defineProperty(wrapped, "name", {
        value: original.name || key,
        configurable: true
    });
    wrapped.__riftcordPatched = true;

    target[key] = wrapped;

    return function unpatch() {
        if (target[key] === wrapped) target[key] = original;
    };
}

/** Patch every function in a list of [target, key] pairs. */
function patchAll(pairs, handlers) {
    const done = [];
    for (const [target, key] of pairs) {
        try {
            done.push(patch(target, key, handlers));
        } catch (error) {
            console.error("[RiftCord] patch failed for", key, String(error));
        }
    }
    return function unpatchAll() {
        for (const unpatch of done.reverse()) unpatch();
    };
}

/**
 * Poll predicate() until it returns something truthy, then call callback.
 * Returns a function that stops the wait.
 */
function waitFor(predicate, callback, options = {}) {
    const interval = options.interval || 100;
    const timeout = options.timeout || 60_000;
    const started = Date.now();
    let stopped = false;
    let timer = null;

    const stop = () => {
        stopped = true;
        if (timer) clearInterval(timer);
        timer = null;
    };

    const tick = () => {
        if (stopped) return;
        let value;
        try {
            value = predicate();
        } catch {
            value = undefined;
        }
        if (value) {
            stop();
            try {
                callback(value);
            } catch (error) {
                console.error("[RiftCord] waitFor callback failed:", String(error));
            }
            return;
        }
        if (Date.now() - started > timeout) {
            stop();
            if (options.onTimeout) options.onTimeout();
        }
    };

    timer = setInterval(tick, interval);
    tick();
    return stop;
}

/** Wait for one value and return a cancel function. */
function waitForValue(predicate, options = {}) {
    return new Promise(resolve => {
        waitFor(predicate, resolve, options);
    });
}

module.exports = { patch, patchAll, waitFor, waitForValue };
