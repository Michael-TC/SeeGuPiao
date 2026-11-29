const App = (function () {
    let settings = {};
    let latestQuotes = null;
    let latestMarkets = {};
    let latestOverall = null;
    let pollTimer = null;
    let clockTimer = null;
    let isFetching = false;
    let lastFetchAt = '';
    let todayMarket = 'hk';
    let perfMarket = 'hk';
    let selectedDate = '';
    let histRows = {};
    let histDates = {};
    let histLoading = false;
    let nameCache = {};
    let trendCache = {};
    let trendPending = {};
    let trendStale = {};
    let retryTimer = null;
    let retryDelay = 0;

    function loadSettings() {
        settings = {
            theme: Store.get('theme'),
            refreshInterval: Store.get('refreshInterval'),
            halfDay: Store.get('halfDay'),
            marketStopped: Store.get('marketStopped')
        };
    }

    function saveSetting(key, value) {
        settings[key] = value;
        Store.set(key, value);
    }

    function histCutoff(marketId, date) {
        const actual = histDates[marketId] || date;
        return { text: '数据截止 ' + actual + ' 收盘', stale: false, date: actual, hhmm: '', zone: null, local: '' };
    }

    function histSession(marketId, date) {
        const actual = histDates[marketId] || date;
        return { phase: 'closed', label: '已收盘', active: false, note: actual + '（所选日期）' };
    }

    function isHistMode() {
        return !!selectedDate;
    }

    function marketCutoffs(quotes) {
        return Baskets.MARKETS.map(function (m) {
            return { name: m.name, cutoff: Session.dataCutoff(quotes, m.id, Session.evaluate(m.id, settings)) };
        });
    }

    function homeStatus() {
        if (isHistMode()) {
            return {
                active: false,
                label: '历史数据',
                note: selectedDate + ' 收盘',
                cutoffs: Baskets.MARKETS.map(function (m) {
                    return { name: m.name, cutoff: histCutoff(m.id, selectedDate) };
                }),
                fetchAt: lastFetchAt
            };
        }
        const states = Baskets.MARKETS.map(function (m) {
            return { name: m.name, s: Session.evaluate(m.id, settings) };
        });
        const active = states.filter(function (x) { return x.s.active; });
        let label, note;
        if (active.length === states.length) {
            label = '全部交易中';
            note = states.map(function (x) { return x.name; }).join('、');
        } else if (!active.length) {
            label = '全部休市';
            note = '当前无交易时段';
        } else {
            label = active.length + ' 个市场交易中';
            note = active.map(function (x) { return x.name; }).join('、');
        }
        const cutoffs = marketCutoffs(latestQuotes || {});
        return {
            active: active.length > 0,
            label: label,
            note: note,
            cutoffs: cutoffs,
            fetchAt: lastFetchAt
        };
    }

    function collectCodes() {
        const codes = Baskets.allCodes().slice();
        Store.getWatchlist().forEach(function (c) {
            const norm = normalizeCode(c) || c;
            if (codes.indexOf(norm) === -1) codes.push(norm);
        });
        return codes;
    }

    function payloadOf(marketId) {
        if (isHistMode()) {
            return {
                result: latestMarkets[marketId] || null,
                quotes: latestQuotes || {},
                session: histSession(marketId, selectedDate),
                cutoff: histCutoff(marketId, selectedDate),
                fetchAt: lastFetchAt,
                trends: trendsOf(marketId)
            };
        }
        return {
            result: latestMarkets[marketId] || null,
            quotes: latestQuotes || {},
            session: Session.evaluate(marketId, settings),
            cutoff: Session.dataCutoff(latestQuotes, marketId, Session.evaluate(marketId, settings)),
            fetchAt: lastFetchAt,
            trends: trendsOf(marketId)
        };
    }

    function renderAll() {
        UI.renderHomeStatus(homeStatus());
        UI.renderHome(latestOverall, latestMarkets);
        UI.renderToday(todayMarket, payloadOf(todayMarket));
        renderPerfView();
        UI.renderWatchlist(Store.getWatchlist(), latestQuotes);
    }

    function cacheNames(quotes) {
        Object.keys(quotes || {}).forEach(function (code) {
            const q = quotes[code];
            if (q && q.name && q.name !== code) nameCache[code] = q.name;
        });
    }

    function applyNames(quotes) {
        Object.keys(quotes || {}).forEach(function (code) {
            if (nameCache[code]) quotes[code].name = nameCache[code];
        });
    }

    function toNum(v) {
        const n = parseFloat(v);
        return isFinite(n) ? n : 0;
    }

    function todayStr() {
        return Session.todayKey('cn');
    }

    function dateLabel(date) {
        if (!date || date === todayStr()) return '今天';
        return String(date).slice(5);
    }

    function cacheCovers(code, date) {
        const rows = histRows[code];
        if (!rows || !rows.length) return false;
        const last = String(rows[rows.length - 1][0] || '').slice(0, 10);
        if (!last || last < date) return false;
        return Quote.findIndexByDate(rows, date) >= 0;
    }

    function buildHistMap(codes, date) {
        const map = {};
        codes.forEach(function (code) {
            const rows = histRows[code];
            if (!rows) return;
            const idx = Quote.findIndexByDate(rows, date);
            if (idx >= 0) map[code] = { rows: rows, index: idx };
        });
        return map;
    }

    function fetchHistForDate(codes, date) {
        const days = Math.floor((Date.parse(todayStr()) - Date.parse(date)) / 86400000);
        const count = days > 150 ? 640 : 140;
        const need = codes.filter(function (code) { return !cacheCovers(code, date); });
        const first = need.length ? Quote.fetchHistories(need, count).then(function (got) {
            need.forEach(function (code) {
                const rows = got[code];
                if (rows && rows.length) histRows[code] = rows;
            });
        }) : Promise.resolve();

        return first.then(function () {
            const still = codes.filter(function (code) { return !cacheCovers(code, date); });
            if (!still.length || count >= 640) return buildHistMap(codes, date);
            return Quote.fetchHistories(still, 640).then(function (got) {
                still.forEach(function (code) {
                    const rows = got[code];
                    if (rows && rows.length) histRows[code] = rows;
                });
                return buildHistMap(codes, date);
            });
        });
    }

    function buildHistVolumes(map) {
        const out = {};
        Baskets.MARKETS.forEach(function (m) {
            let total = 0;
            let base = 0;
            let counted = 0;
            m.sectors.forEach(function (s) {
                s.members.forEach(function (code) {
                    const e = map[code];
                    if (!e) return;
                    const row = e.rows[e.index];
                    if (!row) return;
                    const cur = toNum(row[2]) * toNum(row[5]);
                    if (cur <= 0) return;
                    let sum = 0;
                    let n = 0;
                    for (let k = Math.max(0, e.index - 5); k < e.index; k++) {
                        const pr = e.rows[k];
                        if (!pr) continue;
                        sum += toNum(pr[2]) * toNum(pr[5]);
                        n++;
                    }
                    if (n < 3 || sum <= 0) return;
                    total += cur;
                    base += sum / n;
                    counted++;
                });
            });
            out[m.id] = (counted >= 5 && total > 0 && base > 0) ? (total / base) : null;
        });
        return out;
    }

    function resolvedDates(quotes, fallback) {
        const out = {};
        Baskets.MARKETS.forEach(function (m) {
            let d = '';
            Baskets.marketCodes(m.id).forEach(function (c) {
                const q = quotes[c];
                if (q && q.time) {
                    const ds = String(q.time).slice(0, 10);
                    if (ds > d) d = ds;
                }
            });
            out[m.id] = d || fallback;
        });
        return out;
    }

    const TREND_BARS = 10;
    const TREND_MIN_MEMBERS = 3;

    function medianOf(list) {
        if (!list || !list.length) return 0;
        const sorted = list.slice().sort(function (a, b) { return a - b; });
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    }

    function trendDateKey(marketId) {
        return marketId + '|' + (selectedDate || todayStr());
    }

    function trendsOf(marketId) {
        return trendCache[trendDateKey(marketId)] || null;
    }

    function trendCount(date) {
        const days = Math.floor((Date.parse(todayStr()) - Date.parse(date)) / 86400000);
        const base = TREND_BARS + 6;
        if (!isFinite(days) || days <= 0) return base;
        return Math.min(640, base + days);
    }

    function trendCovered(code, date) {
        const rows = histRows[code];
        if (!rows || rows.length < TREND_BARS + 2) return false;
        return Quote.findIndexByDate(rows, date) >= TREND_BARS;
    }

    function sectorTrends(marketId, rowsByCode, date) {
        const market = Baskets.getMarket(marketId);
        const out = {};
        if (!market) return out;
        market.sectors.forEach(function (sector) {
            const counts = {};
            sector.members.forEach(function (code) {
                const rows = rowsByCode[code];
                if (!rows || rows.length < 2) return;
                for (let i = 1; i < rows.length; i++) {
                    const d = String(rows[i][0] || '').slice(0, 10);
                    if (!d || d > date) continue;
                    const cur = toNum(rows[i][2]);
                    const prev = toNum(rows[i - 1][2]);
                    if (!(cur > 0) || !(prev > 0)) continue;
                    counts[d] = (counts[d] || 0) + 1;
                }
            });
            const minCount = Math.max(TREND_MIN_MEMBERS, Math.ceil(sector.members.length / 3));
            const days = Object.keys(counts).filter(function (d) {
                return counts[d] >= minCount;
            }).sort();
            const window = days.slice(-TREND_BARS);
            if (window.length < 2) return;
            const points = [];
            let cum = 0;
            window.forEach(function (d) {
                const pcts = [];
                sector.members.forEach(function (code) {
                    const rows = rowsByCode[code];
                    if (!rows) return;
                    const idx = Quote.findIndexByDate(rows, d);
                    if (idx <= 0) return;
                    if (String(rows[idx][0] || '').slice(0, 10) !== d) return;
                    const cur = toNum(rows[idx][2]);
                    const prev = toNum(rows[idx - 1][2]);
                    if (!(cur > 0) || !(prev > 0)) return;
                    pcts.push(((cur - prev) / prev) * 100);
                });
                if (!pcts.length) return;
                const dayPct = medianOf(pcts);
                cum += dayPct;
                points.push({ date: d, value: 1 + cum / 100, pct: dayPct });
            });
            if (points.length < 2) return;
            out[sector.id] = {
                label: '近 ' + points.length + ' 个交易日',
                changePct: cum,
                points: points
            };
        });
        return out;
    }

    const TREND_RETRY_MS = 60000;
    let trendFailAt = {};

    function ensureTrends(marketId) {
        const date = selectedDate || todayStr();
        const key = marketId + '|' + date;
        if (trendPending[key]) return;
        if (trendCache[key] && !trendStale[key]) return;
        if (trendFailAt[key] && Date.now() - trendFailAt[key] < TREND_RETRY_MS) return;
        const market = Baskets.getMarket(marketId);
        if (!market) return;
        const codes = [];
        market.sectors.forEach(function (s) {
            s.members.forEach(function (c) {
                if (codes.indexOf(c) === -1) codes.push(c);
            });
        });
        const need = codes.filter(function (c) { return !trendCovered(c, date); });
        trendPending[key] = true;
        const count = trendCount(date);
        const job = need.length ? Quote.fetchHistories(need, count) : Promise.resolve({});
        job.then(function (got) {
            let gotCount = 0;
            Object.keys(got || {}).forEach(function (code) {
                const rows = got[code];
                if (rows && rows.length) {
                    histRows[code] = rows;
                    gotCount++;
                }
            });
            delete trendPending[key];
            if (need.length && gotCount === 0) {
                trendFailAt[key] = Date.now();
                return;
            }
            const rowsByCode = {};
            codes.forEach(function (c) { if (histRows[c]) rowsByCode[c] = histRows[c]; });
            trendCache[key] = sectorTrends(marketId, rowsByCode, date);
            if (need.length && gotCount < need.length) {
                trendStale[key] = true;
                trendFailAt[key] = Date.now();
            } else {
                delete trendStale[key];
                delete trendFailAt[key];
            }
            if (perfMarket === marketId && UI.getPage() === 'perf') renderPerfView();
        }).catch(function () {
            delete trendPending[key];
            trendFailAt[key] = Date.now();
        });
    }

    function renderPerfView() {
        UI.renderPerf(perfMarket, payloadOf(perfMarket));
        ensureTrends(perfMarket);
    }

    function loadHistory(date, silent) {
        if (histLoading) return;
        const prevDate = selectedDate;
        histLoading = true;
        selectedDate = date;
        UI.renderDateButtons(dateLabel(date), true);
        ['btn-refresh-home', 'btn-refresh-today', 'btn-refresh-perf'].forEach(function (id) {
            const b = UI.$(id);
            if (b) b.querySelector('i').className = 'ri-loader-4-line spinning';
        });
        if (!silent) UI.toast('正在加载 ' + date + ' 数据…', 'info');

        let retried = false;
        const codes = collectCodes();
        fetchHistForDate(codes, date)
            .then(function (map) {
                const quotes = {};
                Object.keys(map).forEach(function (code) {
                    const e = map[code];
                    const q = Quote.historyToQuote(code, e.rows, e.index);
                    if (q) quotes[code] = q;
                });
                if (!Object.keys(quotes).length) throw new Error('no history');

                applyNames(quotes);
                const vols = buildHistVolumes(map);
                histDates = resolvedDates(quotes, date);
                latestQuotes = quotes;
                const computed = Score.computeAll(quotes, null, vols);
                latestMarkets = computed.markets;
                latestOverall = computed.overall;
                lastFetchAt = Session.fetchText(Date.now());
                renderAll();
                UI.setClocksVisible(false);
                UI.setSourceStatus(true, '历史数据');
                UI.setLastUpdate(lastFetchAt);
                UI.toast('已切换到 ' + date + ' 数据', 'success');
            })
            .catch(function () {
                if (prevDate) {
                    retried = true;
                    histLoading = false;
                    selectedDate = '';
                    loadHistory(prevDate, true);
                    return;
                }
                selectedDate = '';
                histDates = {};
                UI.renderDateButtons('今天', false);
                UI.setClocksVisible(true);
                UI.setSourceStatus(false, '获取失败');
                UI.toast('该日期数据获取失败，请换个日期重试', 'error');
            })
            .then(function () {
                if (retried) return;
                histLoading = false;
                ['btn-refresh-home', 'btn-refresh-today', 'btn-refresh-perf'].forEach(function (id) {
                    const b = UI.$(id);
                    if (b) b.querySelector('i').className = 'ri-refresh-line';
                });
            });
    }

    function exitHistory() {
        if (!isHistMode()) return;
        selectedDate = '';
        histDates = {};
        UI.renderDateButtons('今天', false);
        UI.setClocksVisible(true);
        UI.toast('已切回实时数据', 'info');
        refresh();
    }

    function refresh() {
        if (isFetching || isHistMode()) return;
        isFetching = true;
        ['btn-refresh-home', 'btn-refresh-today', 'btn-refresh-perf'].forEach(function (id) {
            const b = UI.$(id);
            if (b) b.querySelector('i').className = 'ri-loader-4-line spinning';
        });

        const codes = collectCodes();
        const baseline = Store.getBaseline();

        Quote.fetchAll(codes)
            .then(function (quotes) {
                if (isHistMode()) return;
                latestQuotes = quotes;
                cacheNames(quotes);
                const computed = Score.computeAll(quotes, baseline);
                latestMarkets = computed.markets;
                latestOverall = computed.overall;

                const meta = Quote.getMeta();
                lastFetchAt = Session.fetchText(meta.lastFetchAt || Date.now());
                renderAll();

                let updated = baseline;
                Baskets.MARKETS.forEach(function (m) {
                    updated = Score.updateBaseline(updated, m.id, quotes);
                });
                Store.saveBaseline(updated);

                UI.setSourceStatus(true, '已连接');
                UI.setLastUpdate(lastFetchAt);
                clearRetry();

                const infos = Baskets.MARKETS.map(function (m) {
                    const info = Score.baselineInfo(updated, m.id);
                    return m.short + ' ' + (info.ready ? info.points + ' 点' : '记录中');
                });
                UI.setBaselineDesc(infos.join(' · '));

                Store.saveSnapshot({
                    dates: Baskets.MARKETS.reduce(function (acc, m) {
                        acc[m.id] = Session.todayKey(m.id);
                        return acc;
                    }, {}),
                    at: Date.now(),
                    markets: Baskets.MARKETS.reduce(function (acc, m) {
                        const r = latestMarkets[m.id];
                        if (r) acc[m.id] = { score: r.score, level: r.level.key };
                        return acc;
                    }, {}),
                    overall: latestOverall ? { score: latestOverall.score, level: latestOverall.level.key } : null
                });
            })
            .catch(function () {
                UI.setSourceStatus(false, '连接失败');
                if (!latestQuotes) {
                    UI.toast('行情获取失败，正在自动重试…', 'error');
                }
                scheduleRetry();
            })
            .then(function () {
                isFetching = false;
                ['btn-refresh-home', 'btn-refresh-today', 'btn-refresh-perf'].forEach(function (id) {
                    const b = UI.$(id);
                    if (b) b.querySelector('i').className = 'ri-refresh-line';
                });
            });
    }

    function applyDate(key, value) {
        if (value > todayStr()) {
            UI.toast('不能选择未来日期', 'error');
            return;
        }
        if (value === todayStr()) {
            if (isHistMode()) exitHistory();
            else UI.toast('当前已是今天', 'info');
            return;
        }
        loadHistory(value, false);
    }

    function bindDatePicker() {
        ['home', 'today', 'perf'].forEach(function (key) {
            const btn = UI.$('btn-date-' + key);
            const reset = document.querySelector('[data-date-reset="' + key + '"]');

            if (btn) btn.addEventListener('click', function () {
                if (histLoading) return;
                if (UI.datePopoverOpen && UI.datePopoverOpen()) {
                    UI.hideDatePopover();
                    return;
                }
                UI.showDatePopover(key, isHistMode() ? selectedDate : todayStr(), function (value) {
                    applyDate(key, value);
                });
            });

            if (reset) reset.addEventListener('click', function () {
                if (isHistMode()) exitHistory();
                else UI.toast('当前已是今天', 'info');
            });
        });

        UI.bindDatePopover();
    }
    function schedulePoll() {
        if (pollTimer) clearInterval(pollTimer);
        const interval = Math.max(5, Number(settings.refreshInterval) || 10);
        pollTimer = setInterval(function () {
            if (isHistMode()) return;
            const anyActive = Baskets.MARKETS.some(function (m) {
                return Session.evaluate(m.id, settings).active;
            });
            if (anyActive) refresh();
        }, interval * 1000);
    }

    function scheduleRetry() {
        if (retryTimer || isHistMode()) return;
        retryDelay = retryDelay ? Math.min(retryDelay * 2, 60) : 5;
        retryTimer = setTimeout(function () {
            retryTimer = null;
            if (!isHistMode() && !isFetching) refresh();
        }, retryDelay * 1000);
    }

    function clearRetry() {
        if (retryTimer) {
            clearTimeout(retryTimer);
            retryTimer = null;
        }
        retryDelay = 0;
    }

    function bindNav() {
        document.querySelectorAll('.nav-item').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const page = btn.getAttribute('data-page');
                UI.switchPage(page);
                if (page === 'watch') UI.renderWatchlist(Store.getWatchlist(), latestQuotes);
                if (page === 'today') UI.renderToday(todayMarket, payloadOf(todayMarket));
                if (page === 'perf') renderPerfView();
                if (page === 'home') { UI.renderHomeStatus(homeStatus()); UI.renderHome(latestOverall, latestMarkets); }
            });
        });
    }

    function bindMarketTabs() {
        document.addEventListener('click', function (e) {
            const tab = e.target.closest('.market-tab');
            if (tab) {
                const kind = tab.getAttribute('data-kind');
                const marketId = tab.getAttribute('data-market');
                if (kind === 'today') {
                    todayMarket = marketId;
                    UI.renderTabs('today', todayMarket);
                    UI.renderToday(todayMarket, payloadOf(todayMarket));
                    UI.$('today-title').textContent = '今日 · ' + Baskets.getMarket(marketId).name;
                } else if (kind === 'perf') {
                    perfMarket = marketId;
                    UI.renderTabs('perf', perfMarket);
                    renderPerfView();
                    UI.$('perf-title').textContent = '业绩 · ' + Baskets.getMarket(marketId).name;
                }
                UI.renderClocks(todayMarket, perfMarket);
                return;
            }

            const gotoPerf = e.target.closest('[data-goto-perf]');
            if (gotoPerf) {
                perfMarket = gotoPerf.getAttribute('data-goto-perf');
                UI.switchPage('perf');
                UI.renderTabs('perf', perfMarket);
                renderPerfView();
                UI.$('perf-title').textContent = '业绩 · ' + Baskets.getMarket(perfMarket).name;
                return;
            }

            const gotoToday = e.target.closest('[data-goto-today]');
            if (gotoToday) {
                todayMarket = gotoToday.getAttribute('data-goto-today');
                UI.switchPage('today');
                UI.renderTabs('today', todayMarket);
                UI.renderToday(todayMarket, payloadOf(todayMarket));
                UI.$('today-title').textContent = '今日 · ' + Baskets.getMarket(todayMarket).name;
                return;
            }

            if (e.target.closest('.industry-spark-wrap')) return;

            const sectorCard = e.target.closest('.industry-card');
            if (sectorCard && sectorCard.closest('#perf-content')) {
                const id = sectorCard.getAttribute('data-sector');
                UI.toggleSector(perfMarket, id);
                renderPerfView();
            }
        });
    }
    function bindTheme() {
        document.querySelectorAll('.theme-btn[data-theme]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const theme = btn.getAttribute('data-theme');
                saveSetting('theme', theme);
                UI.applyTheme(theme);
            });
        });
    }

    function bindInterval() {
        document.querySelectorAll('#interval-selector .theme-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const val = Number(btn.getAttribute('data-interval'));
                saveSetting('refreshInterval', val);
                UI.applyInterval(val);
                schedulePoll();
                UI.toast('刷新间隔已设为 ' + val + ' 秒', 'success');
            });
        });
    }

    function bindToggles() {
        const half = UI.$('toggle-halfday');
        const stop = UI.$('toggle-stopped');
        if (half) {
            half.checked = !!settings.halfDay;
            half.addEventListener('change', function () {
                saveSetting('halfDay', half.checked);
                UI.toast(half.checked ? '已标记今日半日市' : '已取消半日市', 'info');
                refresh();
            });
        }
        if (stop) {
            stop.checked = !!settings.marketStopped;
            stop.addEventListener('change', function () {
                saveSetting('marketStopped', stop.checked);
                UI.toast(stop.checked ? '已标记今日休市' : '已取消休市', 'info');
                refresh();
            });
        }
    }

    function bindRefreshButtons() {
        ['btn-refresh-home', 'btn-refresh-today', 'btn-refresh-perf', 'btn-page-refresh'].forEach(function (id) {
            const btn = UI.$(id);
            if (btn) btn.addEventListener('click', function () {
                if (isHistMode()) {
                    loadHistory(selectedDate, true);
                    return;
                }
                refresh();
                UI.toast('已刷新', 'success');
            });
        });
    }

    function normalizeCode(input) {
        let v = String(input || '').trim().toLowerCase();
        if (!v) return null;
        v = v.replace(/[^0-9a-z.]/g, '');
        if (/^hk\d{1,5}$/.test(v)) {
            return 'hk' + v.replace('hk', '').padStart(5, '0');
        }
        if (/^\d{1,5}$/.test(v)) {
            return 'hk' + v.padStart(5, '0');
        }
        if (/^(sh|sz)\d{6}$/.test(v)) {
            return v;
        }
        if (/^\d{6}$/.test(v)) {
            return (/^(6|9)/.test(v) ? 'sh' : 'sz') + v;
        }
        if (/^us[a-z]{1,5}$/.test(v)) {
            return 'us' + v.replace('us', '').toUpperCase();
        }
        if (/^[a-z]{1,5}$/.test(v)) {
            return 'us' + v.toUpperCase();
        }
        return null;
    }

    function bindWatch() {
        const addBtn = UI.$('btn-watch-add');
        if (addBtn) {
            addBtn.addEventListener('click', function () {
                UI.showInput('添加自选', '港股 5 位数字；A 股 6 位数字；美股字母代码', '如 00700 / 600519 / AAPL', function (value) {
                    const code = normalizeCode(value);
                    if (!code) {
                        UI.toast('代码格式不正确', 'error');
                        return false;
                    }
                    if (!Store.addWatch(code)) {
                        UI.toast('已在自选中', 'warning');
                        return false;
                    }
                    UI.toast('已添加 ' + code.toUpperCase(), 'success');
                    UI.hideInput();
                    refresh();
                    return true;
                });
            });
        }

        const list = UI.$('watch-list');
        if (list) {
            list.addEventListener('click', function (e) {
                const btn = e.target.closest('.watch-remove');
                if (!btn) return;
                const code = btn.getAttribute('data-remove');
                UI.showConfirm('移除自选', '确定移除 ' + code.toUpperCase() + ' 吗？', function () {
                    Store.removeWatch(code);
                    UI.renderWatchlist(Store.getWatchlist(), latestQuotes);
                    UI.toast('已移除', 'info');
                });
            });
        }
    }

    function bindModals() {
        const cancel = UI.$('confirm-cancel');
        const ok = UI.$('confirm-ok');
        if (cancel) cancel.addEventListener('click', function () { UI.hideConfirm(); });
        if (ok) ok.addEventListener('click', function () {
            const handler = UI.getConfirmHandler();
            if (handler) handler();
            UI.hideConfirm();
        });
        const overlay = UI.$('confirm-modal');
        if (overlay) overlay.addEventListener('click', function (e) {
            if (e.target === overlay) UI.hideConfirm();
        });

        const inputCancel = UI.$('input-modal-cancel');
        const inputOk = UI.$('input-modal-ok');
        const field = UI.$('input-modal-field');
        if (inputCancel) inputCancel.addEventListener('click', function () { UI.hideInput(); });
        if (inputOk) inputOk.addEventListener('click', function () {
            const handler = UI.getInputHandler();
            if (handler) handler(field.value);
        });
        if (field) field.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                const handler = UI.getInputHandler();
                if (handler) handler(field.value);
            }
        });
        const inputOverlay = UI.$('input-modal');
        if (inputOverlay) inputOverlay.addEventListener('click', function (e) {
            if (e.target === inputOverlay) UI.hideInput();
        });
    }

    function bindSettingsActions() {
        const clearBase = UI.$('btn-baseline-clear');
        if (clearBase) {
            clearBase.addEventListener('click', function () {
                UI.showConfirm('重置量能基线', '将清空三地市场今日与历史量能记录，需重新积累一天。', function () {
                    Store.clearBaseline();
                    UI.setBaselineDesc('已清空，今日开始重新记录');
                    UI.toast('量能基线已重置', 'success');
                });
            });
        }
        const reload = UI.$('btn-cache-clear');
        if (reload) {
            reload.addEventListener('click', function () {
                UI.showConfirm('重新加载', '将强制刷新页面资源，设置与自选不受影响。', function () {
                    location.reload();
                });
            });
        }
    }

    function startClock() {
        if (clockTimer) clearInterval(clockTimer);
        UI.renderClocks(todayMarket, perfMarket);
        clockTimer = setInterval(function () {
            UI.renderClocks(todayMarket, perfMarket);
        }, 1000);
    }

    function init() {
        loadSettings();
        UI.applyTheme(settings.theme || 'light');
        UI.applyInterval(settings.refreshInterval || 10);

        UI.renderTabs('today', todayMarket);
        UI.renderTabs('perf', perfMarket);
        UI.$('today-title').textContent = '今日 · ' + Baskets.getMarket(todayMarket).name;
        UI.$('perf-title').textContent = '业绩 · ' + Baskets.getMarket(perfMarket).name;

        bindNav();
        bindMarketTabs();
        bindTheme();
        bindInterval();
        bindToggles();
        bindRefreshButtons();
        bindDatePicker();
        bindWatch();
        bindModals();
        bindSettingsActions();
        UI.bindTrendInteractions();

        UI.renderDateButtons('今天', false);

        startClock();
        UI.renderToday(todayMarket, { result: null, quotes: {}, session: Session.evaluate(todayMarket, settings), cutoff: { text: '数据截止 —', stale: false } });
        UI.renderPerf(perfMarket, { result: null, quotes: {}, session: Session.evaluate(perfMarket, settings), cutoff: { text: '数据截止 —', stale: false } });
        UI.renderWatchlist(Store.getWatchlist(), null);
        UI.renderHomeStatus(homeStatus());
        UI.setSourceStatus(false, '未连接');

        refresh();
        schedulePoll();

        document.addEventListener('visibilitychange', function () {
            if (!document.hidden && !isHistMode()) refresh();
        });
    }

    return {
        init: init,
        refresh: refresh,
        getQuotes: function () { return latestQuotes; },
        getMarkets: function () { return latestMarkets; },
        getOverall: function () { return latestOverall; }
    };
})();

document.addEventListener('DOMContentLoaded', function () {
    App.init();
});
