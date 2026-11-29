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
        let amount = toNumber(parts[37]);
        if (/^(sh|sz)/.test(code)) amount = amount * 10000;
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
            isIndex: Baskets.isIndexCode(code),
            market: Baskets.detectMarketByCode(code),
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

    function retryFetch(make, attempts, delays) {
        let tries = 0;
        function attempt() {
            return make().catch(function (err) {
                tries++;
                if (tries >= attempts) throw err;
                const wait = delays[Math.min(tries - 1, delays.length - 1)];
                return new Promise(function (resolve) {
                    setTimeout(resolve, wait);
                }).then(attempt);
            });
        }
        return attempt();
    }

    function fetchBatchOnce(codes) {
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

    function fetchBatch(codes) {
        return retryFetch(function () {
            return fetchBatchOnce(codes);
        }, 3, [300, 900]);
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

    const HIST_SUFFIX = {};

    function histRows(json, sym) {
        if (!json || !json.data) return null;
        const root = json.data[sym];
        if (!root) return null;
        const rows = root.day || root.qfqday || root.hfqday;
        return rows && rows.length ? rows : null;
    }

    function trySuffix(code, count) {
        const list = ['.N', '.OQ'];
        const idx = HIST_SUFFIX[code] ? list.indexOf(HIST_SUFFIX[code]) : -1;
        if (idx > 0) list.splice(idx, 1).unshift(HIST_SUFFIX[code]);
        const minRows = 20;
        let i = 0;
        function next() {
            if (i >= list.length) return Promise.resolve(null);
            const sym = code + list[i++];
            return fetchHistRaw(sym, count).then(function (rows) {
                if (rows && rows.length >= minRows) {
                    HIST_SUFFIX[code] = sym.slice(code.length);
                    return rows;
                }
                return next();
            });
        }
        return next();
    }

    function fetchHistRawOnce(sym, count) {
        const isUs = /^us/.test(sym);
        const api = isUs ? 'usfqkline' : 'kline';
        const tail = isUs ? '/get?param=' + sym + ',day,,,' + (count || 120) + ',qfq' : '/kline?param=' + sym + ',day,,,' + (count || 120);
        const url = 'https://web.ifzq.gtimg.cn/appstock/app/' + api + tail;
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
                return histRows(json, sym);
            })
            .catch(function (err) {
                clearTimeout(timer);
                throw err;
            });
    }

    function fetchHistRaw(sym, count) {
        return retryFetch(function () {
            return fetchHistRawOnce(sym, count);
        }, 3, [400, 1000]).catch(function () {
            return null;
        });
    }

    function fetchHistory(code, count) {
        if (!/^us/.test(code)) {
            return fetchHistRaw(code, count);
        }
        if (/^us(DJI|IXIC|INX|SPX|NDX)$/.test(code)) {
            return fetchHistRaw(code, count);
        }
        return trySuffix(code, count);
    }

    function historyToQuote(code, rows, index) {
        const r = rows[index];
        if (!r) return null;
        const open = toNumber(r[1]);
        const close = toNumber(r[2]);
        const high = toNumber(r[3]);
        const low = toNumber(r[4]);
        const volume = toNumber(r[5]);
        const prev = index > 0 ? toNumber(rows[index - 1][2]) : open;
        if (!isFinite(close) || close <= 0) return null;
        if (!isFinite(prev) || prev <= 0) return null;
        return {
            code: code,
            name: code,
            price: close,
            prevClose: prev,
            open: open,
            high: high,
            low: low,
            volume: volume,
            amount: close * volume,
            change: close - prev,
            changePct: ((close - prev) / prev) * 100,
            amplitude: ((high - low) / prev) * 100,
            turnoverRate: 0,
            pe: 0,
            time: r[0],
            isIndex: Baskets.isIndexCode(code),
            market: Baskets.detectMarketByCode(code),
            openPct: ((open - prev) / prev) * 100,
            rangePos: high > low ? (close - low) / (high - low) : 0.5
        };
    }

    function fetchHistories(codes, count) {
        const out = {};
        const concurrency = 8;
        let cursor = 0;
        function worker() {
            if (cursor >= codes.length) return Promise.resolve();
            const code = codes[cursor++];
            return fetchHistory(code, count).then(function (rows) {
                if (rows && rows.length) out[code] = rows;
                return worker();
            });
        }
        const workers = [];
        for (let i = 0; i < concurrency; i++) workers.push(worker());
        return Promise.all(workers).then(function () { return out; });
    }

    function findIndexByDate(rows, date) {
        if (!rows || !rows.length || !date) return -1;
        let idx = -1;
        for (let i = 0; i < rows.length; i++) {
            const d = String(rows[i][0] || '').slice(0, 10);
            if (!d) continue;
            if (d <= date) idx = i;
            else break;
        }
        return idx;
    }

    return {
        fetchAll: fetchAll,
        fetchMinute: fetchMinute,
        fetchHistory: fetchHistory,
        fetchHistories: fetchHistories,
        findIndexByDate: findIndexByDate,
        historyToQuote: historyToQuote,
        getMeta: getMeta
    };
})();