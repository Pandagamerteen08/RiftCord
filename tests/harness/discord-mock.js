"use strict";
// A small fake Discord, only big enough to start and stop a RiftCord plugin.
//
// It gives a plugin the same things the real runtime gives it:
//   * window, document and the other browser globals a plugin may touch
//   * a webpack module graph with plausible stores, so lookups find something
//   * tracked timers, listeners and observers, so a test can see what a
//     plugin forgets to stop
//
// It is NOT Discord. A plugin that "works" here has started and stopped
// cleanly; nothing more. Real behaviour still needs a real client.

const real = {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
    setImmediate: globalThis.setImmediate.bind(globalThis),
    clearImmediate: globalThis.clearImmediate.bind(globalThis)
};

// --- Fake DOM --------------------------------------------------------------

function makeStyle() {
    const store = {};
    return new Proxy(store, {
        get(target, prop) {
            if (prop === "setProperty") return (key, value) => { target[key] = String(value); };
            if (prop === "removeProperty") return key => { delete target[key]; };
            if (prop === "getPropertyValue") return key => (target[key] === undefined ? "" : String(target[key]));
            if (prop === "cssText") return target.cssText || "";
            return target[prop];
        },
        set(target, prop, value) {
            target[prop] = value;
            return true;
        }
    });
}

class FakeClassList {
    constructor() {
        this._set = new Set();
    }
    add(...names) {
        for (const name of names) if (typeof name === "string" && name) this._set.add(name);
    }
    remove(...names) {
        for (const name of names) this._set.delete(name);
    }
    toggle(name, force) {
        if (force === true) { this._set.add(name); return true; }
        if (force === false) { this._set.delete(name); return false; }
        if (this._set.has(name)) { this._set.delete(name); return false; }
        this._set.add(name);
        return true;
    }
    contains(name) {
        return this._set.has(name);
    }
    replace(oldName, newName) {
        if (!this._set.has(oldName)) return false;
        this._set.delete(oldName);
        this._set.add(newName);
        return true;
    }
    get length() {
        return this._set.size;
    }
    get value() {
        return [...this._set].join(" ");
    }
    toString() {
        return this.value;
    }
    [Symbol.iterator]() {
        return this._set[Symbol.iterator]();
    }
}

function makeTextNode(text) {
    return {
        nodeType: 3,
        nodeName: "#text",
        textContent: String(text === undefined || text === null ? "" : text),
        parentNode: null,
        remove() {
            if (this.parentNode) this.parentNode.removeChild(this);
        }
    };
}

class FakeElement {
    constructor(tag, doc) {
        this.ownerDocument = doc;
        this.tagName = String(tag || "div").toUpperCase();
        this.nodeName = this.tagName;
        this.nodeType = 1;
        this.children = [];
        this.childNodes = this.children;
        this.parentNode = null;
        this.parentElement = null;
        this.style = makeStyle();
        this.dataset = {};
        this.classList = new FakeClassList();
        this._attrs = new Map();
        this._listeners = new Map();
        this._textContent = "";
        this._innerHTML = "";
        this.id = "";
        this.title = "";
        this.value = "";
        this.checked = false;
        this.disabled = false;
        this.hidden = false;
        this.src = "";
        this.href = "";
        this.alt = "";
        this.role = "";
        this.tabIndex = -1;
        this.scrollTop = 0;
        this.scrollHeight = 0;
    }

    get className() {
        return this.classList.value;
    }
    set className(value) {
        this.classList._set = new Set(String(value || "").split(/\s+/).filter(Boolean));
    }
    get firstChild() {
        return this.children[0] || null;
    }
    get lastChild() {
        return this.children[this.children.length - 1] || null;
    }
    get firstElementChild() {
        return this.children.find(child => child && child.nodeType === 1) || null;
    }
    get lastElementChild() {
        return [...this.children].reverse().find(child => child && child.nodeType === 1) || null;
    }
    get nextSibling() {
        if (!this.parentNode) return null;
        const list = this.parentNode.children;
        return list[list.indexOf(this) + 1] || null;
    }
    get nextElementSibling() {
        if (!this.parentNode) return null;
        const list = this.parentNode.children.filter(child => child && child.nodeType === 1);
        return list[list.indexOf(this) + 1] || null;
    }
    get isConnected() {
        const doc = this.ownerDocument;
        let node = this;
        while (node) {
            if (node === doc.body || node === doc.head || node === doc.documentElement) return true;
            node = node.parentNode;
        }
        return false;
    }
    get textContent() {
        return this._textContent;
    }
    set textContent(value) {
        this._textContent = String(value === undefined || value === null ? "" : value);
        this.children.length = 0;
    }
    get innerHTML() {
        return this._innerHTML;
    }
    set innerHTML(value) {
        this._innerHTML = String(value === undefined || value === null ? "" : value);
    }
    get innerText() {
        return this._textContent;
    }
    set innerText(value) {
        this.textContent = value;
    }

    appendChild(child) {
        if (!child) return child;
        if (typeof child === "string") child = makeTextNode(child);
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = this;
        child.parentElement = child.nodeType === 1 ? this : null;
        this.children.push(child);
        return child;
    }
    append(...nodes) {
        for (const node of nodes) this.appendChild(node);
    }
    prepend(...nodes) {
        for (const node of nodes.reverse()) {
            if (typeof node === "string") node = makeTextNode(node);
            if (node.parentNode) node.parentNode.removeChild(node);
            node.parentNode = this;
            this.children.unshift(node);
        }
    }
    removeChild(child) {
        const index = this.children.indexOf(child);
        if (index !== -1) this.children.splice(index, 1);
        if (child) {
            child.parentNode = null;
            child.parentElement = null;
        }
        return child;
    }
    replaceChildren(...nodes) {
        for (const child of this.children.slice()) this.removeChild(child);
        this.append(...nodes);
    }
    insertBefore(newNode, refNode) {
        if (typeof newNode === "string") newNode = makeTextNode(newNode);
        if (!refNode) return this.appendChild(newNode);
        const index = this.children.indexOf(refNode);
        if (index === -1) return this.appendChild(newNode);
        if (newNode.parentNode) newNode.parentNode.removeChild(newNode);
        newNode.parentNode = this;
        newNode.parentElement = newNode.nodeType === 1 ? this : null;
        this.children.splice(index, 0, newNode);
        return newNode;
    }
    remove() {
        if (this.parentNode) this.parentNode.removeChild(this);
    }
    contains(node) {
        let current = node;
        while (current) {
            if (current === this) return true;
            current = current.parentNode;
        }
        return false;
    }
    querySelector() {
        return null;
    }
    querySelectorAll() {
        return [];
    }
    getElementsByClassName() {
        return [];
    }
    getElementsByTagName() {
        return [];
    }
    closest() {
        return null;
    }
    matches() {
        return false;
    }
    getBoundingClientRect() {
        return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() { return this; } };
    }
    setAttribute(name, value) {
        const text = String(value);
        this._attrs.set(name, text);
        if (name === "id") this.id = text;
        if (name === "title") this.title = text;
        if (name === "class") this.className = text;
    }
    getAttribute(name) {
        if (name === "id" && this.id) return this.id;
        if (name === "title" && this.title) return this.title;
        if (name === "class") return this.className || null;
        return this._attrs.has(name) ? this._attrs.get(name) : null;
    }
    removeAttribute(name) {
        this._attrs.delete(name);
        if (name === "id") this.id = "";
        if (name === "title") this.title = "";
    }
    hasAttribute(name) {
        return this.getAttribute(name) !== null;
    }
    addEventListener(type, fn) {
        if (typeof fn !== "function") return;
        if (!this._listeners.has(type)) this._listeners.set(type, new Set());
        this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) {
        const set = this._listeners.get(type);
        if (set) set.delete(fn);
    }
    dispatchEvent(event) {
        const set = this._listeners.get(event && event.type);
        if (!set) return true;
        for (const fn of [...set]) {
            try {
                fn.call(this, event);
            } catch (error) {
                if (this.ownerDocument && this.ownerDocument.env) {
                    this.ownerDocument.env.callbackErrors.push("event " + event.type + ": " + String(error));
                }
            }
        }
        return true;
    }
    click() {
        this.dispatchEvent({
            type: "click",
            target: this,
            currentTarget: this,
            preventDefault() {},
            stopPropagation() {},
            stopImmediatePropagation() {}
        });
    }
    focus() {}
    blur() {}
    scrollIntoView() {}
    scrollTo() {}
    insertAdjacentHTML() {}
    insertAdjacentElement() {
        return null;
    }
    cloneNode() {
        return new FakeElement(String(this.tagName).toLowerCase(), this.ownerDocument);
    }
}

function findById(node, id) {
    if (!node) return null;
    if (node.nodeType === 1 && node.id === id) return node;
    for (const child of node.children || []) {
        const found = findById(child, id);
        if (found) return found;
    }
    return null;
}

class FakeDocument {
    constructor(env) {
        this.env = env;
        this.documentElement = new FakeElement("html", this);
        this.head = new FakeElement("head", this);
        this.body = new FakeElement("body", this);
        this.documentElement.appendChild(this.head);
        this.documentElement.appendChild(this.body);
        this.listeners = new Map();
        this.styleSheets = [];
        this.readyState = "complete";
        this.visibilityState = "visible";
        this.hidden = false;
        this.title = "Discord";
        this.cookie = "";
        this.pictureInPictureEnabled = true;
        this.activeElement = this.body;
        this.defaultView = env.window;
        this.fonts = {
            addEventListener() {},
            removeEventListener() {},
            ready: Promise.resolve(),
            check() { return true; }
        };
    }

    createElement(tag) {
        return new FakeElement(tag, this);
    }
    createElementNS(ns, tag) {
        return new FakeElement(tag, this);
    }
    createTextNode(text) {
        return makeTextNode(text);
    }
    createDocumentFragment() {
        return new FakeElement("#document-fragment", this);
    }
    getElementById(id) {
        return findById(this.documentElement, id);
    }
    querySelector() {
        return null;
    }
    querySelectorAll() {
        return [];
    }
    getElementsByClassName() {
        return [];
    }
    getSelection() {
        return { removeAllRanges() {}, addRange() {}, toString() { return ""; }, rangeCount: 0 };
    }
    createRange() {
        return {
            selectNodeContents() {},
            setStart() {},
            setEnd() {},
            cloneContents() { return this.ownerDocument ? this.ownerDocument.createDocumentFragment() : null; },
            getBoundingClientRect() { return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
            detach() {}
        };
    }
    createTreeWalker(root) {
        return {
            root,
            currentNode: root,
            nextNode() { return null; },
            previousNode() { return null; },
            firstChild() { return null; },
            parentNode() { return null; },
            acceptNode() { return 1; }
        };
    }
    execCommand() {
        return true;
    }
    queryCommandSupported() {
        return false;
    }
    elementFromPoint() {
        return null;
    }
    contains(node) {
        return this.documentElement.contains(node);
    }
    addEventListener(type, fn) {
        if (typeof fn !== "function") return;
        if (!this.listeners.has(type)) this.listeners.set(type, new Set());
        this.listeners.get(type).add(fn);
        this.env.listeners.document.set(fn, type);
    }
    removeEventListener(type, fn) {
        const set = this.listeners.get(type);
        if (set) set.delete(fn);
        if (this.env.listeners.document.get(fn) === type) this.env.listeners.document.delete(fn);
    }
    dispatchEvent() {
        return true;
    }
}

// --- Fake browser plugins --------------------------------------------------

class FakeMutationObserver {
    constructor(callback, env) {
        this.callback = callback;
        this.env = env;
        this.connected = false;
        this.target = null;
        env.observers.add(this);
    }
    observe(target) {
        this.connected = true;
        this.target = target || null;
    }
    disconnect() {
        this.connected = false;
        this.env.observers.delete(this);
    }
    takeRecords() {
        return [];
    }
}

class FakeObserver {
    constructor(env) {
        this.env = env;
        env.observers.add(this);
    }
    observe() {}
    unobserve() {}
    disconnect() {
        this.env.observers.delete(this);
    }
}

class FakeWebSocket {
    constructor(url) {
        this.url = String(url);
        this.readyState = 1;
        this.listeners = new Map();
    }
    addEventListener(type, fn) {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set());
        this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) {
        const set = this.listeners.get(type);
        if (set) set.delete(fn);
    }
    send() {}
    close() {
        this.readyState = 3;
    }
}

class FakeXMLHttpRequest {
    open() {}
    setRequestHeader() {}
    send() {}
    abort() {}
    addEventListener() {}
    removeEventListener() {}
    getAllResponseHeaders() {
        return "";
    }
}

function makeStorage() {
    const map = new Map();
    return {
        get length() { return map.size; },
        getItem(key) { return map.has(String(key)) ? map.get(String(key)) : null; },
        setItem(key, value) { map.set(String(key), String(value)); },
        removeItem(key) { map.delete(String(key)); },
        clear() { map.clear(); },
        key(index) { return [...map.keys()][index] || null; }
    };
}

function makeFetchResult() {
    return {
        ok: false,
        status: 503,
        statusText: "no network in the test harness",
        headers: { get() { return null; } },
        text: async () => "",
        json: async () => ({}),
        arrayBuffer: async () => new ArrayBuffer(0),
        blob: async () => ({}),
        body: null
    };
}

function makeSound() {
    const nodes = [];
    const ctx = {
        destination: {},
        currentTime: 0,
        sampleRate: 48000,
        state: "running",
        createMediaStreamSource() { return { connect() {}, disconnect() {} }; },
        createGain() {
            const node = {
                gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} },
                connect() {},
                disconnect() {}
            };
            nodes.push(node);
            return node;
        },
        createAnalyser() {
            return {
                fftSize: 2048,
                frequencyBinCount: 1024,
                getByteFrequencyData() {},
                getByteTimeDomainData() {},
                getFloatTimeDomainData() {},
                connect() {},
                disconnect() {}
            };
        },
        createBufferSource() {
            return { buffer: null, connect() {}, disconnect() {}, start() {}, stop() {} };
        },
        createBuffer(channels, length) {
            const data = new Float32Array(length || 1);
            return { numberOfChannels: channels || 1, length: length || 1, getChannelData() { return data; } };
        },
        createScriptProcessor() {
            return { connect() {}, disconnect() {}, onaudioprocess: null };
        },
        close: async () => {}
    };
    return function AudioContext() {
        return ctx;
    };
}

// --- Fake Discord data -----------------------------------------------------

const ME = {
    id: "100000000000000001",
    username: "riftcord_tester",
    discriminator: "0",
    globalName: "RiftCord Tester",
    bot: false,
    system: false,
    avatar: "a_0123456789abcdef0123456789abcdef",
    flags: 0,
    publicFlags: 0,
    premiumType: 0,
    email: "tester@example.invalid"
};

const FRIEND = {
    id: "100000000000000002",
    username: "friend",
    discriminator: "0",
    globalName: "Friend",
    bot: false,
    system: false,
    avatar: "b_0123456789abcdef0123456789abcdef",
    flags: 0,
    publicFlags: 0,
    premiumType: 0
};

const GUILD_ID = "300000000000000001";
const CHANNEL_ID = "200000000000000001";
const MESSAGE_ID = "400000000000000001";
const NOW = new Date().toISOString();

function makeChannel(id, extra) {
    return {
        id: id || CHANNEL_ID,
        type: 0,
        name: "general",
        guild_id: GUILD_ID,
        parent_id: null,
        permissionOverwrites: [],
        position: 0,
        nsfw: false,
        topic: "Test channel",
        flags: 0,
        recipients: [],
        isPrivate() { return false; },
        isThread() { return false; },
        isDM() { return false; },
        isGroupDM() { return false; },
        isGuildVoice() { return false; },
        isGuildStageVoice() { return false; },
        isCategory() { return false; },
        isNews() { return false; },
        isForumLike() { return false; },
        isDirectory() { return false; },
        ...(extra || {})
    };
}

function makeMessage(id, extra) {
    return {
        id: id || MESSAGE_ID,
        channel_id: CHANNEL_ID,
        guild_id: GUILD_ID,
        author: ME,
        member: null,
        content: "hello from the mock",
        timestamp: NOW,
        edited_timestamp: null,
        tts: false,
        mention_everyone: false,
        mentions: [],
        mention_roles: [],
        attachments: [],
        embeds: [],
        pinned: false,
        type: 0,
        flags: 0,
        reactions: [],
        stickers: [],
        components: [],
        referenced_message: null,
        message_reference: null,
        interaction: null,
        ...(extra || {})
    };
}

function makeGuild(id, extra) {
    return {
        id: id || GUILD_ID,
        name: "Test Server",
        ownerId: ME.id,
        icon: null,
        iconURL: null,
        banner: null,
        splash: null,
        features: [],
        roles: {
            [GUILD_ID]: { id: GUILD_ID, name: "@everyone", color: 0, position: 0, permissions: 0 }
        },
        channels: [{ id: CHANNEL_ID, name: "general", type: 0 }],
        memberCount: 10,
        premiumTier: 0,
        premiumSubscriptionCount: 0,
        description: null,
        vanityURLCode: null,
        preferredLocale: "en-US",
        verificationLevel: 0,
        nsfwLevel: 0,
        joinedAt: NOW,
        createdAt() { return new Date(NOW); },
        ...(extra || {})
    };
}

function makeMember(userId, extra) {
    return {
        userId: userId || ME.id,
        guildId: GUILD_ID,
        nick: null,
        roles: [],
        joinedAt: NOW,
        premiumSince: null,
        avatar: null,
        user: userId === FRIEND.id ? FRIEND : ME,
        ...(extra || {})
    };
}

function makeCollection(items) {
    const list = items.slice();
    const map = new Map(list.map(item => [item.id, item]));
    return {
        _map: map,
        _array: list,
        get length() { return list.length; },
        get size() { return map.size; },
        get(id) { return map.get(id); },
        has(id) { return map.has(id); },
        set(id, value) { map.set(id, value); if (!list.includes(value)) list.push(value); return this; },
        delete(id) { map.delete(id); },
        clear() { map.clear(); list.length = 0; },
        first() { return list[0]; },
        last() { return list[list.length - 1]; },
        toArray() { return list.slice(); },
        values() { return list[Symbol.iterator](); },
        keys() { return map.keys(); },
        entries() { return map.entries(); },
        filter(fn) { return makeCollection(list.filter(fn)); },
        map(fn) { return list.map(fn); },
        find(fn) { return list.find(fn); },
        some(fn) { return list.some(fn); },
        every(fn) { return list.every(fn); },
        forEach(fn) { list.forEach(fn); },
        reduce(fn, start) { return list.reduce(fn, start); },
        sort(fn) { list.sort(fn); return this; },
        slice(start, end) { return list.slice(start, end); },
        [Symbol.iterator]() { return list[Symbol.iterator](); }
    };
}

const PERMISSIONS = {
    ADMINISTRATOR: 8n,
    VIEW_CHANNEL: 1024n,
    MANAGE_CHANNELS: 16n,
    MANAGE_ROLES: 268435456n,
    MANAGE_MESSAGES: 8192n,
    KICK_MEMBERS: 2n,
    BAN_MEMBERS: 4n,
    MODERATE_MEMBERS: 1099511627776n,
    SEND_MESSAGES: 2048n,
    ATTACH_FILES: 32768n,
    EMBED_LINKS: 16384n,
    ADD_REACTIONS: 64n,
    READ_MESSAGE_HISTORY: 65536n,
    USE_EXTERNAL_EMOJIS: 262144n,
    MENTION_EVERYONE: 131072n,
    SEND_VOICE_MESSAGES: 281474976710656n,
    CONNECT: 1048576n,
    SPEAK: 2097152n,
    STREAM: 512n,
    CREATE_INSTANT_INVITE: 1n,
    CHANGE_NICKNAME: 67108864n,
    MANAGE_NICKNAMES: 134217728n,
    MOVE_MEMBERS: 16777216n,
    MUTE_MEMBERS: 4194304n,
    DEAFEN_MEMBERS: 8388608n,
    PRIORITY_SPEAKER: 256n,
    REQUEST_TO_SPEAK: 4294967296n,
    USE_EMBEDDED_ACTIVITIES: 549755813888n,
    CREATE_PUBLIC_THREADS: 34359738368n,
    CREATE_PRIVATE_THREADS: 68719476736n,
    SEND_MESSAGES_IN_THREADS: 274877906944n,
    VIEW_AUDIT_LOG: 128n,
    VIEW_GUILD_INSIGHTS: 524288n
};

// --- Fake webpack module graph ---------------------------------------------

function stubFunction() {
    return function stub() {
        return undefined;
    };
}

function synthesizeModule(names) {
    const exports = {};
    for (const name of names) exports[name] = stubFunction();
    return exports;
}

function createWebpack() {
    const list = [];
    const synthesized = new Map();
    const modulesMap = {};

    function add(id, exports, src) {
        list.push({ id, exports, __src: src });
        modulesMap[id] = { exports, __src: src };
        return exports;
    }

    function addAll(id, exports, src) {
        for (const [key, value] of Object.entries(exports)) {
            if (typeof value === "function") value.__riftcordMock = id;
        }
        return add(id, exports, src);
    }

    // Shared data the stores hand out.
    const me = ME;
    const friend = FRIEND;
    const channel = makeChannel();
    const guild = makeGuild();
    const member = makeMember(ME.id);
    const message = makeMessage();

    const dispatcher = addAll("FluxDispatcher", {
        dispatch(event) { return event; },
        subscribe(type, callback) { return { id: type, callback }; },
        unsubscribe(type, callback) { return { id: type, callback }; },
        register(callback) { return callback; },
        wait(callback) { return callback; }
    });

    const react = addAll("React", {
        createElement(type, props, ...children) {
            return { $$typeof: "react.element", type, props: { ...(props || {}), children }, key: null };
        },
        cloneElement(element, props) {
            return { ...(element || {}), props: { ...((element && element.props) || {}), ...(props || {}) } };
        },
        createRef() { return { current: null }; },
        createContext(value) {
            return { _currentValue: value, Provider: (props) => (props ? props.children : null), Consumer: { _currentValue: value } };
        },
        useState(initial) { return [typeof initial === "function" ? initial() : initial, () => {}]; },
        useReducer(reducer, initial, init) {
            const value = init ? init(initial) : initial;
            return [value, () => {}];
        },
        useEffect() {},
        useLayoutEffect() {},
        useInsertionEffect() {},
        useMemo(factory) { return factory(); },
        useCallback(fn) { return fn; },
        useRef(value) { return { current: value }; },
        useContext(context) { return context && context._currentValue; },
        useId() { return "riftcord-test"; },
        memo(component) { return component; },
        forwardRef(render) { return render; },
        lazy(factory) { return factory; },
        Suspense(props) { return props ? props.children : null; },
        Fragment: "Fragment",
        StrictMode: "StrictMode",
        Component: class Component {
            constructor(props) { this.props = props || {}; this.state = {}; this.context = undefined; }
            setState() {}
            forceUpdate() {}
        },
        PureComponent: class PureComponent {
            constructor(props) { this.props = props || {}; this.state = {}; }
            setState() {}
        },
        Children: {
            map(children, fn) { return Array.isArray(children) ? children.map(fn) : children ? [fn(children)] : []; },
            forEach(children, fn) { (Array.isArray(children) ? children : [children]).forEach(fn); },
            toArray(children) { return Array.isArray(children) ? children.slice() : children ? [children] : []; },
            count(children) { return Array.isArray(children) ? children.length : children ? 1 : 0; },
            only(children) { return children; }
        }
    });

    const restAPI = addAll("RestAPI", {
        getAPIBaseUrl() { return "https://discord.com/api"; },
        get() { return Promise.resolve({}); },
        post() { return Promise.resolve({}); },
        put() { return Promise.resolve({}); },
        patch() { return Promise.resolve({}); },
        del() { return Promise.resolve({}); }
    });

    const messageActions = addAll("MessageActions", {
        sendMessage(channelId, message) { return Promise.resolve(message || { id: MESSAGE_ID, channel_id: channelId }); },
        _sendMessage(channelId, message) { return Promise.resolve(message || { id: MESSAGE_ID, channel_id: channelId }); },
        editMessage(channelId, messageId, message) { return Promise.resolve(message || {}); },
        deleteMessage(channelId, messageId) { return Promise.resolve(); },
        sendSticker() { return Promise.resolve({ id: MESSAGE_ID }); },
        jumpToMessage(options) { return Promise.resolve(options || undefined); }
    });

    const messageStore = addAll("MessageStore", {
        getMessage(channelId, messageId) { return messageId === message.id ? message : undefined; },
        getMessages(channelId) { return makeCollection([message]); },
        getMessageAuthor() { return undefined; },
        getOldestMessageId() { return message.id; },
        getLastMessageId() { return message.id; },
        isLoadingMessages() { return false; },
        getMessageIds() { return [message.id]; }
    });

    const userStore = addAll("UserStore", {
        getCurrentUser() { return me; },
        getUser(id) {
            if (id === me.id) return me;
            if (id === friend.id) return friend;
            return { id: String(id), username: "user_" + String(id).slice(-4), discriminator: "0", bot: false, avatar: null };
        },
        getUsers() { return { [me.id]: me, [friend.id]: friend }; }
    });

    const guildStore = addAll("GuildStore", {
        getGuild(id) { return id === undefined || id === guild.id ? guild : undefined; },
        getGuilds() { return { [guild.id]: guild }; },
        getGuildIds() { return [guild.id]; },
        getGuildCount() { return 1; }
    });

    const channelStore = addAll("ChannelStore", {
        getChannel(id) { return id === undefined || id === channel.id ? channel : undefined; },
        getChannels(guildId) { return [channel]; },
        hasChannel(id) { return id === channel.id; },
        getDMFromUserId() { return undefined; },
        getSortedPrivateChannels() { return []; },
        getSortedGuildChannelIds() { return [channel.id]; },
        getChannelIds() { return [channel.id]; },
        getVoiceChannelId() { return undefined; }
    });

    const selectedChannelStore = addAll("SelectedChannelStore", {
        getChannelId() { return channel.id; },
        getLastSelectedChannelId() { return channel.id; },
        getSelectedChannelId() { return channel.id; },
        getVoiceChannelId() { return null; },
        getSelectedGuildId() { return guild.id; },
        getLastSelectedGuildId() { return guild.id; }
    });

    const selectedGuildStore = addAll("SelectedGuildStore", {
        getGuildId() { return guild.id; },
        getLastSelectedGuildId() { return guild.id; },
        getSelectedGuildId() { return guild.id; }
    });

    const permissionStore = addAll("PermissionStore", {
        can() { return true; },
        canBasicChannel() { return true; },
        computePermissions() { return PERMISSIONS.SEND_MESSAGES | PERMISSIONS.VIEW_CHANNEL; },
        getPermissions() { return PERMISSIONS.VIEW_CHANNEL | PERMISSIONS.SEND_MESSAGES; },
        getChannelPermissions() { return PERMISSIONS.VIEW_CHANNEL | PERMISSIONS.SEND_MESSAGES; },
        getGuildPermissions() { return PERMISSIONS.VIEW_CHANNEL | PERMISSIONS.SEND_MESSAGES; }
    });

    const permissionConstants = add("PermissionConstants", PERMISSIONS);

    const relationshipStore = addAll("RelationshipStore", {
        isBlocked() { return false; },
        isBlockedOrIgnored() { return false; },
        isBlockedForMessage() { return false; },
        isBlockedUser() { return false; },
        isIgnored() { return false; },
        getRelationships() { return { [friend.id]: 1 }; },
        getRelationship() { return 1; },
        getBlockedIDs() { return new Set(); },
        getMutableRelationships() { return new Map([[friend.id, 1]]); }
    });

    const memberStore = addAll("GuildMemberStore", {
        getMember(guildId, userId) { return userId === undefined || userId === me.id ? member : makeMember(userId); },
        getMembers() { return { [me.id]: member, [friend.id]: makeMember(friend.id) }; },
        getNickname(guildId, userId) { return null; },
        isMember(guildId, userId) { return true; },
        getMemberIds() { return [me.id, friend.id]; },
        getSelfMember() { return member; }
    });

    const profileStore = addAll("UserProfileStore", {
        getUserProfile(userId) {
            return {
                userId: String(userId || me.id),
                bio: "",
                banner: null,
                accentColor: null,
                themeColors: null,
                premiumType: 0,
                premiumSince: null,
                mutualGuilds: [guild.id],
                mutualFriends: [],
                connectedAccounts: [],
                applicationRoleConnections: [],
                guildMember: member,
                badges: [],
                pronouns: null
            };
        },
        getUserProfiles() { return {}; },
        getGuildMemberProfile() { return null; }
    });

    const typingStore = addAll("TypingStore", {
        getTypingUsers() { return []; },
        isTyping() { return false; }
    });

    const emojiStore = addAll("EmojiStore", {
        getCustomEmojiById() { return undefined; },
        getFrequentlyUsedEmojis() { return []; },
        getFrequentlyUsedReactions() { return []; },
        getQuickReactions() { return []; },
        getStickerById() { return undefined; },
        getPremiumPacks() { return []; },
        searchEmojis() { return []; },
        getEmojiName() { return ""; }
    });

    const voiceStateStore = addAll("VoiceStateStore", {
        getVoiceStateForChannel() { return null; },
        getVoiceStateForUser() { return null; },
        getVoiceStates() { return {}; },
        getVoiceStatesForChannel() { return {}; },
        getVoiceChannelId() { return null; }
    });

    const presenceStore = addAll("PresenceStore", {
        getStatus() { return "online"; },
        getActivities() { return []; },
        shouldShowActivity() { return true; },
        getActivity() { return undefined; }
    });

    const readStateStore = addAll("ReadStateStore", {
        hasUnread() { return false; },
        lastMessageId() { return message.id; },
        getUnreadCount() { return 0; }
    });

    const navigation = addAll("Navigation", {
        selectChannel() {},
        selectGuild() {},
        selectVoiceChannel() {},
        selectPrivateChannel() {},
        openPrivateChannel() { return Promise.resolve(channel); },
        transitionToChannel() {},
        transitionToGuild() {},
        jumpToMessage() { return Promise.resolve(); },
        openImageModal() {},
        openMediaModal() {},
        closeMediaModal() {}
    });

    const channelActions = addAll("ChannelActions", {
        selectChannel() {},
        selectGuild() {},
        selectVoiceChannel() {},
        selectPrivateChannel() {},
        openPrivateChannel() { return Promise.resolve(channel); },
        transitionToChannel() {},
        transitionToGuild() {},
        jumpToMessage() { return Promise.resolve(); }
    });

    const experiments = add("Experiments", { isDeveloper: false, isStaff() { return false; } });

    const accessibility = addAll("Accessibility", {
        useReducedMotion() { return false; },
        useHighContrastMode() { return false; },
        useVoiceActivity() { return false; }
    });

    const moment = add("Moment", {
        relativeTimeRounding(fn) {
            if (typeof fn === "function") this._rounding = fn;
            return this._rounding || Math.round;
        },
        relativeTimeThreshold() { return false; }
    });

    const connections = add(
        "ConnectionStore",
        { isSupported() { return false; }, getByUrl() { return null; }, getByUrlParts() { return null; } },
        "ConnectionTypes.TWITTER_LEGACY:"
    );

    const spotify = add(
        "Spotify",
        {
            isPremium() { return false; },
            shouldShowActivity() { return true; },
            isSpotifyAutoPaused() { return false; },
            getTrack() { return null; },
            play() {},
            pause() {},
            next() {},
            previous() {}
        },
        "SPOTIFY_AUTO_PAUSED"
    );

    const modalAPI = add("ModalAPI", {
        openModal() {},
        closeModal() {},
        closeAllModals() {},
        openModalLazy() { return Promise.resolve({}); }
    });

    const guildSettings = add("GuildSettingsStore", {
        isChannelMuted() { return false; },
        isGuildMuted() { return false; },
        isMuted() { return false; },
        getChannelId() { return channel.id; },
        getGuildId() { return guild.id; }
    });

    const guildAvailability = add("GuildAvailabilityStore", {
        isUnavailable() { return false; },
        unavailableGuilds: {}
    });

    void restAPI;
    void react;
    void dispatcher;
    void messageActions;
    void messageStore;
    void userStore;
    void guildStore;
    void channelStore;
    void selectedChannelStore;
    void selectedGuildStore;
    void permissionStore;
    void permissionConstants;
    void relationshipStore;
    void memberStore;
    void profileStore;
    void typingStore;
    void emojiStore;
    void voiceStateStore;
    void presenceStore;
    void readStateStore;
    void navigation;
    void channelActions;
    void experiments;
    void accessibility;
    void moment;
    void connections;
    void spotify;
    void modalAPI;
    void guildSettings;
    void guildAvailability;

    function findByProps(...names) {
        for (const entry of list) {
            const exports = entry.exports;
            if (!exports || (typeof exports !== "object" && typeof exports !== "function")) continue;
            let ok = true;
            for (const name of names) {
                if (exports[name] === undefined) {
                    ok = false;
                    break;
                }
            }
            if (ok) return exports;
        }
        const key = names.join(",");
        if (synthesized.has(key)) return synthesized.get(key);
        const created = synthesizeModule(names);
        synthesized.set(key, created);
        list.push({ id: "synthetic:" + key, exports: created });
        modulesMap["synthetic:" + key] = { exports: created };
        return created;
    }

    function find(filter) {
        for (const entry of list) {
            const exports = entry.exports;
            if (!exports) continue;
            try {
                if (filter(exports, entry)) return exports;
            } catch {
                // Skip a module that throws when read, same as the real finder.
            }
        }
        return undefined;
    }

    function findAll(filter) {
        const out = [];
        for (const entry of list) {
            const exports = entry.exports;
            if (!exports) continue;
            try {
                if (filter(exports, entry)) out.push(exports);
            } catch {
                // Skip.
            }
        }
        return out;
    }

    function findByCode(code) {
        for (const entry of list) {
            if (typeof entry.__src === "string" && entry.__src.includes(code)) return entry.exports;
        }
        return undefined;
    }

    return {
        find,
        findAll,
        findByCode,
        findByProps,
        modules() { return modulesMap; },
        getRequire() { return null; },
        _dispatcher: dispatcher
    };
}

// --- The environment -------------------------------------------------------

const GLOBAL_KEYS = [
    "window",
    "document",
    "navigator",
    "localStorage",
    "MutationObserver",
    "IntersectionObserver",
    "ResizeObserver",
    "setTimeout",
    "clearTimeout",
    "setInterval",
    "clearInterval",
    "setImmediate",
    "clearImmediate",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "requestIdleCallback",
    "cancelIdleCallback",
    "fetch",
    "WebSocket",
    "XMLHttpRequest",
    "Notification",
    "Audio",
    "AudioContext",
    "webkitAudioContext",
    "MediaRecorder",
    "Image",
    "FileReader",
    "SpeechSynthesisUtterance",
    "speechSynthesis",
    "ClipboardItem",
    "getComputedStyle",
    "matchMedia",
    "KeyboardEvent",
    "MouseEvent",
    "DOMParser",
    "NodeFilter",
    "Node"
];

function install(options = {}) {
    const env = {
        dataDir: options.dataDir || "",
        listeners: { window: new Map(), document: new Map() },
        observers: new Set(),
        styles: new Map(),
        callbackErrors: [],
        timers: {
            timeouts: new Map(),
            intervals: new Map(),
            rafs: new Map(),
            idles: new Map()
        },
        saved: new Map()
    };

    const fakeWindow = {
        innerWidth: 1280,
        innerHeight: 800,
        devicePixelRatio: 1,
        location: {
            href: "https://discord.com/channels/@me",
            origin: "https://discord.com",
            hostname: "discord.com",
            protocol: "https:",
            pathname: "/channels/@me",
            search: "",
            hash: "",
            assign() {},
            replace() {},
            reload() {}
        },
        console: globalThis.console,
        performance: globalThis.performance,
        RiftCord: {},
        listeners: new Map(),
        addEventListener(type, fn) {
            if (typeof fn !== "function") return;
            if (!this.listeners.has(type)) this.listeners.set(type, new Set());
            this.listeners.get(type).add(fn);
            env.listeners.window.set(fn, type);
        },
        removeEventListener(type, fn) {
            const set = this.listeners.get(type);
            if (set) set.delete(fn);
            if (env.listeners.window.get(fn) === type) env.listeners.window.delete(fn);
        },
        dispatchEvent() {
            return true;
        },
        matchMedia() {
            return {
                matches: false,
                media: "",
                addEventListener() {},
                removeEventListener() {},
                addListener() {},
                removeListener() {}
            };
        },
        getComputedStyle() {
            return makeStyle();
        },
        getSelection() {
            return { removeAllRanges() {}, addRange() {}, toString() { return ""; }, rangeCount: 0 };
        },
        open() {
            return null;
        },
        close() {},
        focus() {},
        scrollTo() {},
        btoa: globalThis.btoa ? globalThis.btoa.bind(globalThis) : value => Buffer.from(String(value), "binary").toString("base64"),
        atob: globalThis.atob ? globalThis.atob.bind(globalThis) : value => Buffer.from(String(value), "base64").toString("binary"),
        structuredClone: globalThis.structuredClone
    };

    const document = new FakeDocument(env);
    const navigator = {
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) RiftCordTest/1.0",
        platform: "Win32",
        language: "en-US",
        languages: ["en-US", "en"],
        onLine: true,
        hardwareConcurrency: 4,
        maxTouchPoints: 0,
        clipboard: {
            writeText: async () => {},
            write: async () => {},
            readText: async () => ""
        },
        mediaDevices: {
            getUserMedia: async () => {
                throw new Error("no media devices in the test harness");
            },
            enumerateDevices: async () => []
        },
        sendBeacon: () => true
    };

    const storage = makeStorage();

    function makeFakeNotification() {
        return {
            close() {},
            onclick: null,
            onshow: null,
            onclose: null,
            addEventListener() {},
            removeEventListener() {}
        };
    }
    function Notification(title) {
        void title;
        return makeFakeNotification();
    }
    Notification.requestPermission = async () => "granted";
    Notification.permission = "granted";

    function FakeImage() {
        const image = document.createElement("img");
        return image;
    }

    function FakeFileReader() {
        return {
            result: null,
            onload: null,
            onerror: null,
            readAsDataURL() {
                this.result = "data:,";
                if (typeof this.onload === "function") this.onload();
            },
            readAsText() {
                this.result = "";
                if (typeof this.onload === "function") this.onload();
            },
            abort() {}
        };
    }

    function FakeMediaRecorder() {
        return {
            state: "inactive",
            mimeType: "audio/webm;codecs=opus",
            ondataavailable: null,
            onstop: null,
            onerror: null,
            start() { this.state = "recording"; },
            stop() {
                this.state = "inactive";
                if (typeof this.onstop === "function") this.onstop();
            },
            pause() {},
            resume() {},
            requestData() {}
        };
    }
    FakeMediaRecorder.isTypeSupported = () => true;

    function FakeSpeechSynthesisUtterance(text) {
        return { text: String(text || ""), rate: 1, volume: 1, pitch: 1, lang: "en-US", voice: null, onend: null, onerror: null };
    }

    const speechSynthesis = {
        speaking: false,
        pending: false,
        paused: false,
        speak() {},
        cancel() {},
        pause() {},
        resume() {},
        getVoices() { return []; },
        addEventListener() {},
        removeEventListener() {}
    };

    function FakeClipboardItem(data) {
        return { types: Object.keys(data || {}), getType: async () => ({}), presentationStyle: "unspecified" };
    }

    function FakeAudio(src) {
        return {
            src: src || "",
            currentTime: 0,
            duration: 0,
            volume: 1,
            paused: true,
            loop: false,
            play: async () => {},
            pause() {},
            addEventListener() {},
            removeEventListener() {},
            remove() {}
        };
    }

    const envConsole = globalThis.console;

    // --- Timers with tracking ------------------------------------------------

    const tracked = {
        setTimeout(fn, ms, ...args) {
            if (typeof fn !== "function") return 0;
            const handle = real.setTimeout(() => {
                env.timers.timeouts.delete(handle);
                try {
                    fn(...args);
                } catch (error) {
                    env.callbackErrors.push("setTimeout: " + String(error));
                }
            }, Number(ms) || 0);
            env.timers.timeouts.set(handle, Number(ms) || 0);
            return handle;
        },
        clearTimeout(handle) {
            env.timers.timeouts.delete(handle);
            real.clearTimeout(handle);
        },
        setInterval(fn, ms, ...args) {
            if (typeof fn !== "function") return 0;
            const delay = Math.max(1, Number(ms) || 0);
            const handle = real.setInterval(() => {
                try {
                    fn(...args);
                } catch (error) {
                    env.callbackErrors.push("setInterval: " + String(error));
                }
            }, delay);
            env.timers.intervals.set(handle, delay);
            return handle;
        },
        clearInterval(handle) {
            env.timers.intervals.delete(handle);
            real.clearInterval(handle);
        },
        setImmediate(fn, ...args) {
            if (typeof fn !== "function") return 0;
            const handle = real.setImmediate(() => {
                try {
                    fn(...args);
                } catch (error) {
                    env.callbackErrors.push("setImmediate: " + String(error));
                }
            });
            env.timers.timeouts.set(handle, 0);
            return handle;
        },
        clearImmediate(handle) {
            env.timers.timeouts.delete(handle);
            real.clearImmediate(handle);
        },
        requestAnimationFrame(fn) {
            if (typeof fn !== "function") return 0;
            const handle = real.setTimeout(() => {
                env.timers.rafs.delete(handle);
                try {
                    fn(globalThis.performance ? globalThis.performance.now() : Date.now());
                } catch (error) {
                    env.callbackErrors.push("animation frame: " + String(error));
                }
            }, 16);
            env.timers.rafs.set(handle, 16);
            return handle;
        },
        cancelAnimationFrame(handle) {
            env.timers.rafs.delete(handle);
            real.clearTimeout(handle);
        },
        requestIdleCallback(fn) {
            if (typeof fn !== "function") return 0;
            const handle = real.setTimeout(() => {
                env.timers.idles.delete(handle);
                try {
                    fn({ didTimeout: false, timeRemaining: () => 10 });
                } catch (error) {
                    env.callbackErrors.push("idle callback: " + String(error));
                }
            }, 1);
            env.timers.idles.set(handle, 1);
            return handle;
        },
        cancelIdleCallback(handle) {
            env.timers.idles.delete(handle);
            real.clearTimeout(handle);
        }
    };

    const webpack = createWebpack();
    env.webpack = webpack;

    const envObject = {
        window: fakeWindow,
        document,
        navigator,
        localStorage: storage,
        console: envConsole,
        webpack,
        dataDir: env.dataDir
    };

    fakeWindow.document = document;
    fakeWindow.navigator = navigator;
    fakeWindow.localStorage = storage;

    const factories = {
        window: fakeWindow,
        document,
        navigator,
        localStorage: storage,
        MutationObserver: function MutationObserver(callback) {
            return new FakeMutationObserver(callback, env);
        },
        IntersectionObserver: function IntersectionObserver() {
            return new FakeObserver(env);
        },
        ResizeObserver: function ResizeObserver() {
            return new FakeObserver(env);
        },
        setTimeout: tracked.setTimeout,
        clearTimeout: tracked.clearTimeout,
        setInterval: tracked.setInterval,
        clearInterval: tracked.clearInterval,
        setImmediate: tracked.setImmediate,
        clearImmediate: tracked.clearImmediate,
        requestAnimationFrame: tracked.requestAnimationFrame,
        cancelAnimationFrame: tracked.cancelAnimationFrame,
        requestIdleCallback: tracked.requestIdleCallback,
        cancelIdleCallback: tracked.cancelIdleCallback,
        fetch: async () => makeFetchResult(),
        WebSocket: FakeWebSocket,
        XMLHttpRequest: FakeXMLHttpRequest,
        Notification,
        Audio: FakeAudio,
        AudioContext: makeSound(),
        webkitAudioContext: makeSound(),
        MediaRecorder: FakeMediaRecorder,
        Image: FakeImage,
        FileReader: FakeFileReader,
        SpeechSynthesisUtterance: FakeSpeechSynthesisUtterance,
        speechSynthesis,
        ClipboardItem: FakeClipboardItem,
        getComputedStyle: () => makeStyle(),
        matchMedia: () => ({
            matches: false,
            media: "",
            addEventListener() {},
            removeEventListener() {},
            addListener() {},
            removeListener() {}
        }),
        KeyboardEvent: globalThis.KeyboardEvent || class KeyboardEvent {
            constructor(type, init) { this.type = type; Object.assign(this, init || {}); }
            preventDefault() {}
            stopPropagation() {}
        },
        MouseEvent: globalThis.MouseEvent || class MouseEvent {
            constructor(type, init) { this.type = type; Object.assign(this, init || {}); }
            preventDefault() {}
            stopPropagation() {}
        },
        DOMParser: class DOMParser {
            parseFromString() {
                return document;
            }
        },
        NodeFilter: {
            SHOW_ALL: 0xffffffff,
            SHOW_ELEMENT: 1,
            SHOW_ATTRIBUTE: 2,
            SHOW_TEXT: 4,
            SHOW_CDATA_SECTION: 8,
            SHOW_PROCESSING_INSTRUCTION: 64,
            SHOW_COMMENT: 128,
            SHOW_DOCUMENT: 256,
            SHOW_DOCUMENT_TYPE: 512,
            SHOW_DOCUMENT_FRAGMENT: 1024,
            FILTER_ACCEPT: 1,
            FILTER_REJECT: 2,
            FILTER_SKIP: 3
        },
        Node: {
            ELEMENT_NODE: 1,
            TEXT_NODE: 3,
            COMMENT_NODE: 8,
            DOCUMENT_NODE: 9,
            DOCUMENT_FRAGMENT_NODE: 11
        }
    };

    for (const key of GLOBAL_KEYS) {
        env.saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
        Object.defineProperty(globalThis, key, {
            value: factories[key],
            configurable: true,
            writable: true,
            enumerable: false
        });
    }

    // The window also carries the same tracked functions, so `window.setTimeout`
    // is tracked as well.
    Object.assign(fakeWindow, {
        setTimeout: tracked.setTimeout,
        clearTimeout: tracked.clearTimeout,
        setInterval: tracked.setInterval,
        clearInterval: tracked.clearInterval,
        requestAnimationFrame: tracked.requestAnimationFrame,
        cancelAnimationFrame: tracked.cancelAnimationFrame,
        requestIdleCallback: tracked.requestIdleCallback,
        cancelIdleCallback: tracked.cancelIdleCallback,
        fetch: factories.fetch,
        WebSocket: FakeWebSocket,
        MutationObserver: factories.MutationObserver,
        IntersectionObserver: factories.IntersectionObserver,
        ResizeObserver: factories.ResizeObserver,
        getComputedStyle: factories.getComputedStyle,
        btoa: fakeWindow.btoa,
        atob: fakeWindow.atob
    });

    env.window = fakeWindow;
    env.document = document;
    env.navigator = navigator;
    env.env = envObject;

    env.listenersLeft = () => {
        const out = [];
        for (const [fn, type] of env.listeners.window) out.push("window:" + type);
        for (const [fn, type] of env.listeners.document) out.push("document:" + type);
        return out;
    };

    env.observersLeft = () => {
        const out = [];
        for (const observer of env.observers) {
            if (observer.connected !== false) out.push("observer");
        }
        return out;
    };

    env.clearTimers = () => {
        for (const handle of [...env.timers.timeouts.keys()]) {
            env.timers.timeouts.delete(handle);
            real.clearTimeout(handle);
            real.clearImmediate(handle);
        }
        for (const handle of [...env.timers.intervals.keys()]) {
            env.timers.intervals.delete(handle);
            real.clearInterval(handle);
        }
        for (const handle of [...env.timers.rafs.keys()]) {
            env.timers.rafs.delete(handle);
            real.clearTimeout(handle);
        }
        for (const handle of [...env.timers.idles.keys()]) {
            env.timers.idles.delete(handle);
            real.clearTimeout(handle);
        }
    };

    env.restore = () => {
        env.clearTimers();
        for (const key of GLOBAL_KEYS) {
            const saved = env.saved.get(key);
            if (!saved) {
                delete globalThis[key];
                continue;
            }
            if (saved.get) {
                Object.defineProperty(globalThis, key, saved);
            } else {
                Object.defineProperty(globalThis, key, saved);
            }
        }
    };

    return env;
}

module.exports = { install, real };
