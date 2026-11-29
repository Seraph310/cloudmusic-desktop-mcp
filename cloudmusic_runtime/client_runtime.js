/* Resolve capabilities from the running client, without invoking API requests or
 * loading arbitrary modules. Module IDs and minified export names are not stable. */
(() => {
    const VERSION = 1;
    const ENDPOINT = '/api/cloudsearch/pc';
    const previous = window.__cm_bridge__;
    let require, chunkName, chunk;
    if (previous && previous.version === VERSION &&
        window[previous.chunkName] === previous.chunk &&
        previous.chunk && previous.chunk.push === previous.chunkPush) {
        require = previous.require;
        chunkName = previous.chunkName;
        chunk = previous.chunk;
    }
    if (!require) {
        const names = Object.getOwnPropertyNames(window).filter(
            name => name === 'webpackJsonp' || name.startsWith('webpackChunk'));
        for (const name of names) {
            const candidate = window[name];
            if (!Array.isArray(candidate) || typeof candidate.push !== 'function') continue;
            let captured;
            const id = '__cloudmusic_mcp_' + Date.now() + '_' + Math.random().toString(36).slice(2);
            try {
                if (name.startsWith('webpackChunk')) {
                    candidate.push([[id], {}, runtime => { captured = runtime; }]);
                } else {
                    candidate.push([[id], {[id]: (module, exports, runtime) => {
                        captured = runtime;
                    }}, [[id]]]);
                }
                if (captured && captured.m && captured.c) {
                    delete captured.m[id];
                    delete captured.c[id];
                    require = captured;
                    chunkName = name;
                    chunk = candidate;
                    break;
                }
            } catch (_) { /* Another renderer/runtime may not be compatible. */ }
        }
    }

    const info = {store_ready: false, search_ready: false,
        store_module: null, search_module: null, search_export: null};
    const bridge = {version: VERSION, require, chunkName, chunk,
        chunkPush: chunk && chunk.push, info, store: null, search: null};
    window.__cm_bridge__ = bridge;
    if (!require || !require.m || !require.c) {
        info.error = 'Unsupported or not-yet-loaded client runtime';
        return info;
    }

    // Read one variable initializer without treating nested commas as separators.
    function isSearchInitializer(value) {
        const factory = '(?:Object\\([\\w$]+(?:\\.[\\w$]+)*\\)|[\\w$]+(?:\\.[\\w$]+)*)';
        const search = factory + '\\(\\s*["\']/api/cloudsearch/pc["\']\\s*\\)';
        const bestMatch = factory + '\\(\\s*["\']/api/search/bestmatch/get["\']\\s*\\)';
        // The returned function must be the search request, not merely an
        // initializer that happens to mention that endpoint before another API.
        return new RegExp('^\\s*(?:' + search + '|\\(\\s*(?:' + bestMatch + '\\s*,\\s*)?' + search + '\\s*\\))\\s*$').test(value);
    }

    function initializer(source, name) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const pattern = new RegExp('(?:^|[;,])\\s*(?:(?:const|let|var)\\s+)?' + escaped + '\\s*=(?!=)', 'g');
        let match;
        while ((match = pattern.exec(source))) {
            const start = pattern.lastIndex;
            let depth = 0, quote = '', escapedChar = false;
            for (let i = start; i < source.length; i++) {
                const c = source[i];
                if (quote) {
                    if (escapedChar) escapedChar = false;
                    else if (c === '\\') escapedChar = true;
                    else if (c === quote) quote = '';
                    continue;
                }
                if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
                if ('([{'.includes(c)) depth++;
                else if (')]}'.includes(c)) {
                    if (depth === 0) break;
                    depth--;
                }
                if (depth === 0 && (c === ',' || c === ';')) {
                    const value = source.slice(start, i);
                    if (isSearchInitializer(value)) return value;
                    break;
                }
            }
        }
        return null;
    }

    function searchExports(source) {
        const found = [];
        const header = source.match(/^function(?:\s+[\w$]+)?\s*\(\s*[\w$]+\s*,\s*([\w$]+)\s*,\s*([\w$]+)\s*\)/);
        if (!header) return found;
        const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const call = '(?:^|[^\\w$])' + escape(header[2]) + '\\.d\\(\\s*' + escape(header[1]) + '\\s*,\\s*';
        // webpack 4: r.d(exports, "V", function(){return searchVariable})
        const v4 = new RegExp(call + '["\']([^"\']+)["\']\\s*,\\s*\\(?\\s*(?:function\\s*\\(\\)\\s*\\{\\s*return\\s+([\\w$]+)\\s*;?\\s*\\}|\\(\\)\\s*=>\\s*([\\w$]+))', 'g');
        let match;
        while ((match = v4.exec(source))) {
            if (initializer(source, match[2] || match[3])) found.push(match[1]);
        }
        // webpack 5: r.d(exports, { search: () => searchVariable })
        // Restrict matching to the actual export definition. An unrelated object
        // with the same key must never authorize calling a different API export.
        const v5Call = new RegExp(call + '\\{([^{}]*)\\}\\s*\\)', 'g');
        while ((match = v5Call.exec(source))) {
            const getter = /(?:^|,)\s*(?:["']([\w$]+)["']|([\w$]+))\s*:\s*\(\)\s*=>\s*([\w$]+)\s*(?=,|$)/g;
            let entry;
            while ((entry = getter.exec(match[1]))) {
                if (initializer(source, entry[3])) found.push(entry[1] || entry[2]);
            }
        }
        return [...new Set(found)];
    }

    const stores = [], searches = [];
    // Only already-executed modules: discovery must not run initialization code.
    for (const id of Object.keys(require.c)) {
        const cached = require.c[id];
        const factory = require.m[id];
        if (!cached || !factory) continue;
        const source = Function.prototype.toString.call(factory);
        const exports = cached.exports;
        if (source.includes('getStore') && source.includes('getDispatch')) {
            const values = [exports];
            if (exports && (typeof exports === 'object' || typeof exports === 'function')) {
                for (const key of Object.keys(exports)) {
                    try { values.push(exports[key]); } catch (_) {}
                }
            }
            for (const value of values) {
                if (!value || typeof value.getStore !== 'function' ||
                    typeof value.getDispatch !== 'function') continue;
                try {
                    const state = value.getStore();
                    if (state && state.playing && state.setting && state.playingList &&
                        Array.isArray(state.playingList.curPlayingList) &&
                        typeof value.getDispatch() === 'function') {
                        if (!stores.some(item => item.value === value)) stores.push({id, value});
                    }
                } catch (_) { /* Store may not be initialized yet. */ }
            }
        }
        if (source.includes(ENDPOINT)) {
            for (const key of searchExports(source)) {
                try {
                    const value = exports[key];
                    if (typeof value === 'function' && !searches.some(item => item.value === value)) {
                        searches.push({id, key, value});
                    }
                } catch (_) {}
            }
        }
    }
    if (stores.length === 1) {
        bridge.store = stores[0].value;
        info.store_ready = true;
        info.store_module = stores[0].id;
    }
    if (searches.length === 1) {
        bridge.search = searches[0].value;
        info.search_ready = true;
        info.search_module = searches[0].id;
        info.search_export = searches[0].key;
    }
    if (!info.store_ready) info.error = stores.length > 1
        ? 'Ambiguous client state modules' : 'Compatible initialized player state module not found';
    if (!info.search_ready) info.search_error = searches.length > 1
        ? 'Ambiguous client search exports' : 'Compatible client search export not found';
    return info;
})()
