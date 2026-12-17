// Short-lived cache for the per-group balance calculation.
// The balances page and the simplified-debts list both need the same numbers at the same moment, and live
// updates make every open browser ask again after each change. Sharing one result avoids repeating the query.
// Every write calls clearNets (through emitGroup), so a cached value never outlives a change by more than
// the few milliseconds between the database commit and the emit.
const TTL_MS = 3000;
const MAX_GROUPS = 500;

const cache = new Map(); // groupId -> { promise, at }
const generation = new Map(); // groupId -> number, bumped on every clear

export function clearNets(groupId) {
    const id = Number(groupId);
    generation.set(id, (generation.get(id) || 0) + 1);
    cache.delete(id);
}

// load is an async function that runs the real query. Concurrent calls share one run.
export function cachedNets(groupId, load) {
    if (process.env.NO_PERF === '1') return load();
    const id = Number(groupId);
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;

    const startedAt = generation.get(id) || 0;
    const promise = load();
    const entry = { promise, at: Date.now() };
    if (cache.size >= MAX_GROUPS) cache.delete(cache.keys().next().value);
    cache.set(id, entry);

    // Never keep failures, and never keep a result that a write has already made out of date.
    promise.catch(() => { if (cache.get(id) === entry) cache.delete(id); });
    promise.then(() => {
        if ((generation.get(id) || 0) !== startedAt && cache.get(id) === entry) cache.delete(id);
    }, () => { });
    return promise;
}