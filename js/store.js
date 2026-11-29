const Store = (function () {
    const PREFIX = 'sgp_';

    const DEFAULTS = {
        theme: 'light',
        refreshInterval: 10,
        halfDay: false,
        marketStopped: false,
        watchlist: [],
        baseline: null,
        lastSnapshot: null
    };

    function read(key, fallback) {
        try {
            const raw = localStorage.getItem(PREFIX + key);
            if (raw === null) return fallback;
            return JSON.parse(raw);
        } catch (e) {
            return fallback;
        }
    }

    function write(key, value) {
        try {
            localStorage.setItem(PREFIX + key, JSON.stringify(value));
            return true;
        } catch (e) {
            return false;
        }
    }

    function remove(key) {
        try {
            localStorage.removeItem(PREFIX + key);
        } catch (e) {}
    }

    function get(key) {
        return read(key, DEFAULTS[key]);
    }

    function set(key, value) {
        return write(key, value);
    }

    function reset(key) {
        remove(key);
    }

    function clearAll() {
        Object.keys(DEFAULTS).forEach(function (k) { remove(k); });
    }

    function getWatchlist() {
        const list = get('watchlist');
        return Array.isArray(list) ? list : [];
    }

    function addWatch(code) {
        const list = getWatchlist().slice();
        const normalized = String(code || '').trim();
        if (!normalized) return false;
        const lower = normalized.toLowerCase();
        if (list.some(function (c) { return String(c).toLowerCase() === lower; })) return false;
        list.push(normalized);
        set('watchlist', list);
        return true;
    }

    function removeWatch(code) {
        const lower = String(code || '').toLowerCase();
        const list = getWatchlist().filter(function (c) { return String(c).toLowerCase() !== lower; });
        set('watchlist', list);
        return list;
    }

    return {
        DEFAULTS: DEFAULTS,
        get: get,
        set: set,
        reset: reset,
        clearAll: clearAll,
        getWatchlist: getWatchlist,
        addWatch: addWatch,
        removeWatch: removeWatch,
        getBaseline: function () { return get('baseline'); },
        saveBaseline: function (data) { return set('baseline', data); },
        clearBaseline: function () { remove('baseline'); },
        saveSnapshot: function (s) { return set('lastSnapshot', s); },
        getSnapshot: function () { return get('lastSnapshot'); }
    };
})();