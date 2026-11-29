const Quote = (function () {
    const BASE = 'https://qt.gtimg.cn/q=';
    const TIMEOUT = 8000;
    const BATCH_SIZE = 60;

    let lastFetchAt = 0;
    let failCount = 0;

    function toNumber(v) {
        const n = parseFloat(v);
        return isFinite(n) ? n : 0;
    }

    function chunk(list, size) {
        const out = [];
        for (let i = 0; i < list.length; i += size) {
            out.push(list.slice(i, i + size));
        }
        return out;
    }

    function buildUrl(codes) {
        return BASE + codes.join(',');
    }

    function parseLine(line) {
        const m = line.match(/v_([a-zA-Z0-9_]+)="([^"]*)"/);
        if (!m) return null;
        const code = m[1];
        const parts = m[2].split('~');
        if (parts.length < 45) return null;

        const price = toNumber(parts[3]);
        const prevClose = toNumber(parts[4]);
        const open = toNumber(parts[5]);
        const volume = toNumber(parts[6]);
        const high = toNumber(parts[33]);
        const low = toNumber(parts[34]);
        const change = toNumber(parts[31]);
        const changePct = toNumber(parts[32]);
        const amount = toNumber(parts[37]);
        const turnoverRate = toNumber(parts[38]);
        const amplitude = toNumber(parts[43]);
        const pe = toNumber(parts[39]);
        const time = parts[30] || '';
        const name = parts[1] || code;

        if (price <= 0 && prevClose > 0) {
            return null;
        }

        return {
            code: code,
            name: name,
            price: price,
            prevClose: prevClose,
            open: open,
            high: high,
            low: low,
            volume: volume,
            amount: amount,
            change: change,
            changePct: changePct,
            amplitude: amplitude,
            turnoverRate: turnoverRate,
            pe: pe,
            time: time,
            isIndex: /^(hkHSI|hkHSTECH|hkHSCEI|hkHSCICH)$/.test(code),
            openPct: prevClose > 0 && open > 0 ? ((open - prevClose) / prevClose) * 100 : 0,
            rangePos: high > low ? (price - low) / (high - low) : 0.5
        };
    }

    function decodeBuffer(buffer) {
        try {
            const bytes = new Uint8Array(buffer);
            let hasUtf8Bom = bytes.length > 2 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF;
            if (hasUtf8Bom) {
                return new TextDecoder('utf-8').decode(buffer);
            }
            return new TextDecoder('gbk').decode(buffer);
        } catch (e) {
            try {
                return new TextDecoder('utf-8').decode(buffer);
            } catch (e2) {
                return '';
            }
        }
    }

    function fetchBatch(codes) {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = setTimeout(function () {
            if (controller) controller.abort();
        }, TIMEOUT);

        const opts = { method: 'GET', cache: 'no-store', credentials: 'omit' };
        if (controller) opts.signal = controller.signal;

        return fetch(buildUrl(codes), opts)
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.arrayBuffer();
            })
            .then(function (buf) {
                clearTimeout(timer);
                const text = decodeBuffer(buf);
                const result = {};
                text.split(';').forEach(function (line) {
                    const item = parseLine(line);
                    if (item) result[item.code] = item;
                });
                return result;
            })
            .catch(function (err) {
                clearTimeout(timer);
                throw err;
            });
    }

    function fetchAll(codes) {
        const groups = chunk(codes, BATCH_SIZE);
        return Promise.all(groups.map(function (g) {
            return fetchBatch(g).catch(function () { return {}; });
        })).then(function (list) {
            const merged = {};
            list.forEach(function (obj) {
                Object.keys(obj).forEach(function (k) { merged[k] = obj[k]; });
            });
            const keys = Object.keys(merged);
            if (keys.length === 0) {
                failCount++;
                return Promise.reject(new Error('no data'));
            }
            failCount = 0;
            lastFetchAt = Date.now();
            return merged;
        });
    }

    function fetchMinute(code) {
        const url = 'https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=' + code;
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = setTimeout(function () {
            if (controller) controller.abort();
        }, TIMEOUT);
        const opts = { method: 'GET', cache: 'no-store', credentials: 'omit' };
        if (controller) opts.signal = controller.signal;

        return fetch(url, opts)
            .then(function (res) { return res.json(); })
            .then(function (json) {
                clearTimeout(timer);
                const root = json && json.data && json.data[code];
                if (!root || !root.data || !root.data.data) return null;
                const rows = root.data.data;
                const last = rows[rows.length - 1];
                if (!last) return null;
                const fields = last.split(' ');
                const cumVolume = toNumber(fields[2]);
                const cumAmount = toNumber(fields[3]);
                if (cumVolume <= 0) return null;
                return {
                    code: code,
                    vwap: cumAmount / cumVolume,
                    cumVolume: cumVolume,
                    cumAmount: cumAmount,
                    date: root.data.date || ''
                };
            })
            .catch(function () {
                clearTimeout(timer);
                return null;
            });
    }

    function getMeta() {
        return {
            lastFetchAt: lastFetchAt,
            failCount: failCount
        };
    }

    return {
        fetchAll: fetchAll,
        fetchMinute: fetchMinute,
        getMeta: getMeta
    };
})();