/* Execute the real discovery script against small synthetic webpack runtimes. */
"use strict";

const fs = require("node:fs");
const vm = require("node:vm");
const [scriptPath, scenario] = process.argv.slice(2);
const script = fs.readFileSync(scriptPath, "utf8");
const metrics = { unknownFactories: 0, requests: 0, writes: 0 };
const state = () => ({
  playing: { playingMode: "playCycle", playingState: 0, playingVolume: 0.37 },
  playingList: { curPlayingList: [] },
  setting: { showLyric: false },
});
const makeStore = () => ({
  getStore() { return state(); },
  getDispatch() { return () => { metrics.writes++; }; },
});
const originalStore = makeStore();
const expectedSearch = (params) => {
  metrics.requests++;
  return { code: 200, result: { songs: [{ id: 123, name: params.s }] } };
};
const unrelatedSearch = () => {
  metrics.requests++;
  throw new Error("An unrelated request must never be invoked");
};

// These factory bodies deliberately use real-world webpack export syntax.
// Their exports are already in the cache: discovery must not execute them.
function oldSearchFactory(e, t, n) {
  n.d(t, "V", (function () { return Cn; }));
  n.d(t, "other", (function () { return Dn; }));
  var r = n(50);
  const Cn = (Object(r.a)("/api/search/bestmatch/get"), Object(r.a)("/api/cloudsearch/pc"));
  const Dn = Object(r.a)("/api/playlist/delete");
}
function movedSearchFactory(e, t, n) {
  n.d(t, "renamed", (function () { return Aa; }));
  n.d(t, "V", (function () { return Bb; }));
  var r = n(50);
  const Aa = Object(r.a)("/api/cloudsearch/pc");
  const Bb = Object(r.a)("/api/playlist/delete");
}
function webpackFiveSearchFactory(e, t, n) {
  n.d(t, { renamed: () => Aa, V: () => Bb });
  var r = n(50);
  const Aa = Object(r.a)("/api/cloudsearch/pc");
  const Bb = Object(r.a)("/api/playlist/delete");
}
function unrelatedFactory(e, t, n) {
  n.d(t, "V", (function () { return Cn; }));
  var r = n(50);
  const Cn = Object(r.a)("/api/playlist/delete");
}
function misleadingObjectFactory(e, t, n) {
  n.d(t, "V", () => wrong);
  var r = n(50);
  const wanted = Object(r.a)("/api/cloudsearch/pc");
  const wrong = Object(r.a)("/api/playlist/delete");
  const debug = { V: () => wanted };
}
function misleadingInitializerFactory(e, t, n) {
  n.d(t, "V", () => wrong);
  var r = n(50);
  // Mentioning the search endpoint does not make the initializer a search.
  // The comma expression returns the final, destructive request function.
  const wrong = (Object(r.a)("/api/cloudsearch/pc"), Object(r.a)("/api/playlist/delete"));
}
function storeFactory(e, t, n) { t.a = { getStore() {}, getDispatch() {} }; }

function makeRuntime(version, storeId, searchId, exportName) {
  const factories = Object.create(null);
  const cache = Object.create(null);
  function webpackRequire(id) {
    if (cache[id]) return cache[id].exports;
    if (!factories[id]) throw new Error("Missing module " + id);
    const module = { exports: {} };
    cache[id] = module;
    factories[id](module, module.exports, webpackRequire);
    return module.exports;
  }
  webpackRequire.m = factories;
  webpackRequire.c = cache;
  webpackRequire.d = (exports, key, getter) => {
    if (typeof key === "object") {
      for (const name of Object.keys(key)) Object.defineProperty(exports, name, { enumerable: true, get: key[name] });
    } else Object.defineProperty(exports, key, { enumerable: true, get: getter });
  };
  webpackRequire.o = (object, name) => Object.prototype.hasOwnProperty.call(object, name);
  factories[storeId] = storeFactory;
  cache[storeId] = { exports: { [exportName]: originalStore } };
  const moved = scenario !== "webpack4_original";
  factories[searchId] = version === 5 ? webpackFiveSearchFactory : moved ? movedSearchFactory : oldSearchFactory;
  cache[searchId] = { exports: moved ? { renamed: expectedSearch, V: unrelatedSearch } : { V: expectedSearch, other: unrelatedSearch } };
  factories[900] = () => { metrics.unknownFactories++; throw new Error("Do not execute unknown modules"); };
  factories[901] = function () { throw new Error("getStore getDispatch are just strings in an unloaded module"); };
  factories[902] = unrelatedFactory;
  cache[902] = { exports: { V: unrelatedSearch } };
  const chunks = [];
  chunks.push = function (payload) {
    Object.assign(factories, payload[1] || {});
    const entry = payload[2];
    if (version === 5 && typeof entry === "function") entry(webpackRequire);
    if (version === 4 && Array.isArray(entry)) {
      for (const item of entry) webpackRequire(Array.isArray(item) ? item[0] : item);
    }
    return Array.prototype.push.call(this, payload);
  };
  return { webpackRequire, chunks, cache, factories };
}

const context = { console, setTimeout, clearTimeout };
context.window = context;
context.globalThis = context;
vm.createContext(context);
const version = scenario === "webpack5_moved" ? 5 : 4;
const storeId = scenario === "webpack4_original" ? 12 : 8;
const searchId = scenario === "webpack4_original" ? 14 : 15;
const exportName = scenario === "webpack4_original" ? "a" : "default";
const runtime = makeRuntime(version, storeId, searchId, exportName);
if (scenario !== "unknown_runtime") {
  context[version === 5 ? "webpackChunkcloudmusic" : "webpackJsonp"] = runtime.chunks;
}
if (scenario === "missing_store" || scenario === "wrong_store_shape") {
  delete runtime.cache[storeId];
  if (scenario === "wrong_store_shape") {
    runtime.cache[storeId] = { exports: { default: { getStore: () => ({}), getDispatch: () => () => {} } } };
  }
}
if (scenario === "missing_search") {
  runtime.factories[searchId] = unrelatedFactory;
  runtime.cache[searchId] = { exports: { V: unrelatedSearch } };
}
if (scenario === "misleading_object") {
  runtime.factories[searchId] = misleadingObjectFactory;
  runtime.cache[searchId] = { exports: { V: unrelatedSearch } };
}
if (scenario === "misleading_initializer") {
  runtime.factories[searchId] = misleadingInitializerFactory;
  runtime.cache[searchId] = { exports: { V: unrelatedSearch } };
}
if (scenario === "ambiguous_stores") {
  runtime.factories[108] = storeFactory;
  runtime.cache[108] = { exports: { default: makeStore() } };
}
if (scenario === "ambiguous_searches") {
  runtime.factories[115] = movedSearchFactory;
  runtime.cache[115] = { exports: { renamed: (params) => expectedSearch(params), V: unrelatedSearch } };
}

function inspect() {
  const info = vm.runInContext(script, context, { timeout: 2000 });
  const bridge = context.__cm_bridge__;
  return {
    info,
    storeIsOriginal: !!bridge && bridge.store === originalStore,
    searchIsExpected: !!bridge && bridge.search === expectedSearch,
    storePresent: !!bridge && !!bridge.store,
    searchPresent: !!bridge && typeof bridge.search === "function",
    metrics: { ...metrics },
  };
}

try {
  const first = inspect();
  let second = null;
  if (scenario === "cache_removed") {
    delete runtime.cache[storeId];
    second = inspect();
  }
  if (scenario === "cache_replaced") {
    const replacement = makeStore();
    runtime.cache[storeId] = { exports: { [exportName]: replacement } };
    second = inspect();
    second.storeIsReplacement = context.__cm_bridge__?.store === replacement;
  }
  if (scenario === "runtime_replaced") {
    const replacement = makeStore();
    const nextRuntime = makeRuntime(version, 108, 115, exportName);
    nextRuntime.cache[108] = { exports: { [exportName]: replacement } };
    // Hot reload can keep the global chunk array but replace its bootstrap push.
    // Reusing the previous require would incorrectly retain modules 8 and 15.
    runtime.chunks.push = nextRuntime.chunks.push;
    second = inspect();
    second.storeIsReplacement = context.__cm_bridge__?.store === replacement;
  }
  if (scenario === "search_call") {
    const result = context.__cm_bridge__?.search({ s: "Synthetic query" });
    second = { result, metrics: { ...metrics } };
  }
  process.stdout.write(JSON.stringify({ first, second }));
} catch (error) {
  process.stdout.write(JSON.stringify({ error: error.message, metrics }));
  process.exitCode = 1;
}
