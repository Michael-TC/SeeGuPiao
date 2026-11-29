const UI = (function () {
    let currentPage = 'home';
    let expandedSector = {};

    function $(id) { return document.getElementById(id); }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function pctText(v) {
        const n = Number(v);
        if (!isFinite(n)) return '--';
        return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
    }

    function pctClass(v) {
        const n = Number(v);
        if (!isFinite(n) || n === 0) return 'flat';
        return n > 0 ? 'up' : 'down';
    }

    function shortCode(code) {
        return String(code == null ? '' : code).replace(/^(hk|sh|sz|us)/i, '').toUpperCase();
    }

    function toast(message, type) {
        const container = $('toast-container');
        if (!container) return;
        const el = document.createElement('div');
        el.className = 'toast toast-' + (type || 'info');
        el.textContent = message;
        container.appendChild(el);
        setTimeout(function () {
            if (el.parentNode) el.parentNode.removeChild(el);
        }, 2400);
    }

    let confirmHandler = null;
    let inputHandler = null;

    function showConfirm(title, message, onOk) {
        $('confirm-title').textContent = title || '确认';
        $('confirm-message').textContent = message || '';
        confirmHandler = onOk;
        $('confirm-modal').classList.remove('hidden');
    }

    function hideConfirm() {
        $('confirm-modal').classList.add('hidden');
        confirmHandler = null;
    }

    function showInput(title, hint, placeholder, onOk) {
        $('input-modal-title').textContent = title || '输入';
        $('input-modal-hint').textContent = hint || '';
        const field = $('input-modal-field');
        field.placeholder = placeholder || '';
        field.value = '';
        inputHandler = onOk;
        $('input-modal').classList.remove('hidden');
        setTimeout(function () { field.focus(); }, 100);
    }

    function hideInput() {
        $('input-modal').classList.add('hidden');
        inputHandler = null;
    }
    function switchPage(page) {
        if (!page || page === currentPage) return;
        document.querySelectorAll('.page-tab').forEach(function (p) {
            p.classList.toggle('active', p.id === 'page-' + page);
        });
        document.querySelectorAll('.nav-item').forEach(function (n) {
            n.classList.toggle('active', n.getAttribute('data-page') === page);
        });
        currentPage = page;
        hideDatePopover();
    }

    function getPage() { return currentPage; }

    function applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        document.querySelectorAll('.theme-btn').forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-theme') === theme);
        });
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) {
            const styles = getComputedStyle(document.documentElement);
            const accent = styles.getPropertyValue('--accent-color').trim();
            if (accent) meta.setAttribute('content', accent);
        }
    }

    function applyInterval(interval) {
        document.querySelectorAll('#interval-selector .theme-btn').forEach(function (b) {
            b.classList.toggle('active', Number(b.getAttribute('data-interval')) === Number(interval));
        });
    }

    function tabsHtml(kind, activeId) {
        return Baskets.MARKETS.map(function (m) {
            return '<button class="market-tab' + (m.id === activeId ? ' active' : '') + '" data-kind="' + kind + '" data-market="' + m.id + '">' +
                '<i class="' + m.icon + '"></i><span>' + esc(m.name) + '</span>' +
                '</button>';
        }).join('');
    }

    function renderTabs(kind, activeId) {
        const box = $(kind + '-tabs');
        if (box) box.innerHTML = tabsHtml(kind, activeId);
    }

    function cutoffRowHtml(name, cutoff) {
        const cut = cutoff || {};
        const label = (cut.text || '数据截止 —') + (name ? ' · ' + name : '');
        const zone = (cut.zone && cut.local)
            ? '<span class="session-data-zone">' + esc(cut.zone + ' ' + cut.local) + '</span>'
            : '';
        return '<div class="session-data-row' + (cut.stale ? ' stale' : '') + '">' +
            '<i class="ri-time-line"></i><span>' + esc(label) + '</span>' + zone +
            '</div>';
    }

    function fetchRowHtml(fetchAt) {
        return '<div class="session-fetch-row">' +
            '<i class="ri-refresh-line"></i><span>数据更新 ' + esc(fetchAt || '—') + '</span>' +
            '</div>';
    }

    function sessionBarHtml(session, cutoff, fetchAt, marketName) {
        return '<div class="session-bar">' +
            '<div class="session-row">' +
            '<span class="session-dot ' + (session.active ? 'live' : 'idle') + '"></span>' +
            '<span class="session-label">' + esc(session.label) + '</span>' +
            '<span class="session-extra">' + esc(session.note || '') + '</span>' +
            '</div>' +
            cutoffRowHtml(marketName, cutoff) +
            fetchRowHtml(fetchAt) +
            '</div>';
    }

    function signalCardHtml(result) {
        const tone = result.level.tone;
        const pos = Math.max(4, result.score);
        return '<div class="signal-card">' +
            '<div class="signal-level ' + tone + '">' + esc(result.level.label) + '</div>' +
            '<div class="signal-score-row"><span class="signal-score">' + result.score + '</span><span class="signal-score-unit">/ 100</span></div>' +
            '<div class="signal-bar">' +
            '<div class="signal-bar-fill ' + tone + '" style="width:' + pos + '%"></div>' +
            '<div class="signal-bar-marker" style="left:' + pos + '%"></div>' +
            '</div>' +
            '<div class="signal-scale"><span>弱</span><span>中性</span><span>强</span></div>' +
            '<div class="signal-verdict">' + esc(result.verdict) + '</div>' +
            '<div class="signal-action ' + tone + '">' + esc(result.action) + '</div>' +
            '</div>';
    }

    function alertCardHtml(alerts) {
        if (!alerts || !alerts.length) return '';
        const first = alerts[0];
        return '<div class="alert-card alert-' + first.level + '">' +
            '<div class="alert-title">' + esc(first.title) + '</div>' +
            '<div class="alert-desc">' + esc(alerts.map(function (a) { return a.desc; }).join(' ')) + '</div>' +
            '</div>';
    }

    function reasonListHtml(reasons) {
        if (!reasons || !reasons.length) return '<div class="empty-hint">暂无数据</div>';
        return reasons.map(function (r) {
            return '<div class="reason-item"><span class="reason-dot"></span><span class="reason-text">' + esc(r) + '</span></div>';
        }).join('');
    }

    function indexGridHtml(quotes, indexes) {
        return indexes.map(function (idx) {
            const q = quotes[idx.code];
            if (!q) {
                return '<div class="index-item"><div class="index-name">' + esc(idx.name) + '</div><div class="index-price">--</div><div class="index-change flat">--</div></div>';
            }
            return '<div class="index-item">' +
                '<div class="index-name">' + esc(idx.name) + '</div>' +
                '<div class="index-price">' + q.price.toFixed(2) + '</div>' +
                '<div class="index-change ' + pctClass(q.changePct) + '">' + pctText(q.changePct) + '</div>' +
                '</div>';
        }).join('');
    }

    function sectorRowHtml(s) {
        const barColor = s.medianPct > 0 ? 'up' : s.medianPct < 0 ? 'down' : 'flat';
        const width = Math.max(6, Math.min(100, s.strength));
        return '<div class="sector-row" data-sector="' + s.id + '">' +
            '<div class="sector-main">' +
            '<div class="sector-name"><i class="' + s.icon + '"></i> ' + esc(s.name) + '</div>' +
            '<div class="sector-meta">' + s.upCount + '/' + s.count + ' 上涨 · 中位 ' + pctText(s.medianPct) + '</div>' +
            '</div>' +
            '<div class="sector-bar-wrap"><div class="sector-bar ' + barColor + '" style="width:' + width + '%"></div></div>' +
            '<div class="sector-pct ' + pctClass(s.medianPct) + '">' + pctText(s.medianPct) + '</div>' +
            '</div>';
    }

    function sectorListHtml(sectors) {
        if (!sectors || !sectors.length) return '<div class="empty-hint">暂无数据</div>';
        return sectors.map(sectorRowHtml).join('');
    }

    function memberRowHtml(q) {
        return '<div class="member-row">' +
            '<div class="member-left"><span class="member-name">' + esc(q.name) + '</span><span class="member-code">' + esc(shortCode(q.code)) + '</span></div>' +
            '<div class="member-right"><span class="member-price">' + q.price.toFixed(2) + '</span><span class="member-pct ' + pctClass(q.changePct) + '">' + pctText(q.changePct) + '</span></div>' +
            '</div>';
    }

    function industryListHtml(marketId, sectors) {
        if (!sectors || !sectors.length) return '<div class="empty-hint">暂无数据</div>';
        const openId = expandedSector[marketId] || null;
        return sectors.map(function (s) {
            const isOpen = openId === s.id;
            const members = isOpen ? '<div class="member-list">' + s.members.map(memberRowHtml).join('') + '</div>' : '';
            return '<div class="industry-card' + (isOpen ? ' open' : '') + '" data-sector="' + s.id + '">' +
                '<div class="industry-head">' +
                '<div class="industry-title"><i class="' + s.icon + '"></i><span>' + esc(s.name) + '</span></div>' +
                '<div class="industry-right">' +
                '<span class="industry-pct ' + pctClass(s.medianPct) + '">' + pctText(s.medianPct) + '</span>' +
                '<i class="ri-arrow-down-s-line industry-arrow"></i>' +
                '</div>' +
                '</div>' +
                '<div class="industry-sub">' + s.upCount + '/' + s.count + ' 上涨 · 均值 ' + pctText(s.avgPct) + ' · 强度 ' + Math.round(s.strength) + '</div>' +
                '<div class="industry-bar-wrap"><div class="industry-bar ' + (s.medianPct >= 0 ? 'up' : 'down') + '" style="width:' + Math.max(6, Math.min(100, s.strength)) + '%"></div></div>' +
                members +
                '</div>';
        }).join('');
    }

    function toggleSector(marketId, id) {
        expandedSector[marketId] = expandedSector[marketId] === id ? null : id;
        return expandedSector[marketId];
    }

    function metricGridHtml(metrics) {
        const vr = metrics.volumeRatio === null ? '基线中' : metrics.volumeRatio.toFixed(2) + 'x';
        const items = [
            { label: '上涨占比', value: Math.round(metrics.upRatio * 100) + '%', sub: metrics.upCount + ' 涨 / ' + metrics.downCount + ' 跌' },
            { label: '中位涨幅', value: pctText(metrics.medianPct), sub: metrics.stockCount + ' 只样本', cls: pctClass(metrics.medianPct) },
            { label: '量能比', value: vr, sub: '对比同期基线' },
            { label: '一致性', value: metrics.consistencyScore, sub: '指数与个股同步度' }
        ];
        return items.map(function (i) {
            return '<div class="metric-item">' +
                '<div class="metric-label">' + esc(i.label) + '</div>' +
                '<div class="metric-value ' + (i.cls || '') + '">' + esc(i.value) + '</div>' +
                '<div class="metric-sub">' + esc(i.sub) + '</div>' +
                '</div>';
        }).join('');
    }
    function renderToday(marketId, payload) {
        const box = $('today-content');
        const market = Baskets.getMarket(marketId);
        if (!box || !market) return;
        const result = payload.result;
        const quotes = payload.quotes || {};
        if (!result) {
            box.innerHTML = '<div class="empty-hint">' + esc(market.name) + ' 行情获取中…</div>';
            return;
        }
        box.innerHTML =
            sessionBarHtml(payload.session, payload.cutoff, payload.fetchAt, market.name) +
            signalCardHtml(result) +
            alertCardHtml(result.alerts) +
            '<div class="section-block"><div class="section-head">主要理由</div><div class="reason-list">' + reasonListHtml(result.reasons) + '</div></div>' +
            '<div class="index-grid">' + indexGridHtml(quotes, market.indexes) + '</div>' +
            '<div class="section-block"><div class="section-head"><span>行业强弱</span><button class="link-btn" data-goto-perf="' + market.id + '">详情</button></div><div class="sector-list">' + sectorListHtml(result.sectors) + '</div></div>' +
            '<div class="metric-grid">' + metricGridHtml(result.metrics) + '</div>' +
            '<div class="disclaimer">数据来自公开行情接口，可能存在延迟，仅供参考，不构成投资建议。</div>';
    }

    function renderPerf(marketId, payload) {
        const box = $('perf-content');
        const market = Baskets.getMarket(marketId);
        if (!box || !market) return;
        const result = payload.result;
        if (!result) {
            box.innerHTML = '<div class="empty-hint">' + esc(market.name) + ' 行情获取中…</div>';
            return;
        }
        box.innerHTML = sessionBarHtml(payload.session, payload.cutoff, payload.fetchAt, market.name) +
            '<div class="industry-hint">点击行业卡片展开成分股。行业涨幅取成分股中位数，避免单只暴涨拉偏。</div>' +
            '<div class="industry-list">' + industryListHtml(market.id, result.sectors) + '</div>';
    }

    function compareListHtml(markets) {
        return Baskets.MARKETS.map(function (m) {
            const r = markets ? markets[m.id] : null;
            if (!r) {
                return '<div class="compare-card" data-goto-today="' + m.id + '">' +
                    '<div class="compare-top">' +
                    '<span class="compare-name"><i class="' + m.icon + '"></i>' + esc(m.name) + '</span>' +
                    '<span class="compare-score">--</span>' +
                    '</div>' +
                    '<div class="compare-sub">数据获取中…</div>' +
                    '</div>';
            }
            const posSectors = r.sectors.filter(function (s) { return s.medianPct > 0; }).length;
            const primaryPct = r.primaryPct === null ? '--' : pctText(r.primaryPct);
            return '<div class="compare-card" data-goto-today="' + m.id + '">' +
                '<div class="compare-top">' +
                '<span class="compare-name"><i class="' + m.icon + '"></i>' + esc(m.name) + '</span>' +
                '<span class="compare-level ' + r.level.tone + '">' + esc(r.level.label) + '</span>' +
                '<span class="compare-score ' + r.level.tone + '">' + r.score + '</span>' +
                '</div>' +
                '<div class="compare-bar-wrap"><div class="compare-bar ' + (r.score >= 50 ? 'up' : 'down') + '" style="width:' + Math.max(4, Math.min(100, r.score)) + '%"></div></div>' +
                '<div class="compare-sub">' + esc(r.primaryName) + ' <span class="' + pctClass(r.primaryPct) + '">' + primaryPct + '</span> · ' + posSectors + '/' + r.sectors.length + ' 行业上涨</div>' +
                '</div>';
        }).join('');
    }

    function renderScale() {
        const box = $('overall-scale');
        if (!box) return;
        box.innerHTML = Score.LEVELS.map(function (lv) {
            const center = (lv.lo + lv.hi) / 2;
            return '<span class="' + lv.tone + '" style="left:' + center + '%">' + esc(lv.label) + '</span>';
        }).join('');
    }

    function renderHomeStatus(info) {
        const box = $('home-session');
        if (!box) return;
        const st = info || {};
        const rows = (st.cutoffs || []).map(function (c) {
            return cutoffRowHtml(c.name, c.cutoff);
        }).join('');
        box.innerHTML =
            '<div class="session-row">' +
            '<span class="session-dot ' + (st.active ? 'live' : 'idle') + '"></span>' +
            '<span class="session-label">' + esc(st.label || '状态未知') + '</span>' +
            '<span class="session-extra">' + esc(st.note || '') + '</span>' +
            '</div>' +
            rows +
            fetchRowHtml(st.fetchAt);
    }

    function renderHome(overall, markets) {
        const titleEl = $('overall-title');
        if (titleEl) titleEl.textContent = Baskets.marketNames(' · ') + ' 整体';
        renderScale();

        const list = $('compare-list');
        if (list) list.innerHTML = compareListHtml(markets || {});

        const card = $('overall-alert-card');
        const title = $('overall-alert-title');
        const desc = $('overall-alert-desc');
        if (!overall) {
            if (card) card.classList.add('hidden');
            return;
        }

        const levelEl = $('overall-level');
        const scoreEl = $('overall-score');
        const fill = $('overall-bar-fill');
        const verdict = $('overall-verdict');
        const action = $('overall-action');
        const tone = overall.level.tone;

        if (levelEl) { levelEl.textContent = overall.level.label; levelEl.className = 'overall-level ' + tone; }
        if (scoreEl) scoreEl.textContent = overall.score;
        if (fill) { fill.style.width = Math.max(4, overall.score) + '%'; fill.className = 'overall-bar-fill ' + tone; }
        if (verdict) verdict.textContent = overall.verdict;
        if (action) { action.textContent = overall.action; action.className = 'overall-action ' + tone; }

        const reasons = $('overall-reason-list');
        if (reasons) reasons.innerHTML = reasonListHtml(overall.reasons);

        if (card && title && desc) {
            if (!overall.alerts || !overall.alerts.length) {
                card.classList.add('hidden');
            } else {
                const first = overall.alerts[0];
                card.className = 'alert-card alert-' + first.level;
                title.textContent = first.title;
                desc.textContent = overall.alerts.map(function (a) { return a.desc; }).join(' ');
            }
        }
    }

    function renderWatchlist(codes, quotes) {
        const box = $('watch-list');
        if (!box) return;
        if (!codes || !codes.length) {
            box.innerHTML = '<div class="empty-state"><i class="ri-star-line"></i><div class="empty-title">还没有自选</div><div class="empty-desc">点击右上角 + 添加港股 / A股 / 美股代码</div></div>';
            return;
        }
        const lookup = {};
        if (quotes) Object.keys(quotes).forEach(function (k) { lookup[k.toLowerCase()] = quotes[k]; });
        box.innerHTML = codes.map(function (code) {
            const q = quotes ? lookup[String(code).toLowerCase()] : null;
            const marketId = Baskets.detectMarketByCode(code);
            const mk = marketId ? Baskets.getMarket(marketId) : null;
            const name = q ? q.name : shortCode(code);
            const price = q ? q.price.toFixed(2) : '--';
            const pct = q ? pctText(q.changePct) : '--';
            const cls = q ? pctClass(q.changePct) : 'flat';
            const openPct = q ? pctText(q.openPct) : '--';
            const tag = mk ? '<span class="watch-market">' + esc(mk.short) + '</span>' : '';
            return '<div class="watch-card" data-code="' + esc(code) + '">' +
                '<div class="watch-info"><div class="watch-name">' + esc(name) + tag + '</div><div class="watch-code">' + esc(shortCode(code)) + '</div></div>' +
                '<div class="watch-price-block"><div class="watch-price ' + cls + '">' + price + '</div><div class="watch-pct ' + cls + '">' + pct + '</div></div>' +
                '<div class="watch-extra"><span>开盘 ' + openPct + '</span></div>' +
                '<button class="watch-remove" data-remove="' + esc(code) + '" title="移除"><i class="ri-close-line"></i></button>' +
                '</div>';
        }).join('');
    }

    function renderClocks(todayMarketId, perfMarketId) {
        const h = $('home-clock');
        const t = $('today-clock');
        const p = $('perf-clock');
        if (h) h.textContent = Session.clockText(null);
        if (t) t.textContent = Session.clockText(todayMarketId || 'hk');
        if (p) p.textContent = Session.clockText(perfMarketId || 'hk');
    }

    function setClocksVisible(visible) {
        ['home-clock', 'today-clock', 'perf-clock'].forEach(function (id) {
            const el = $(id);
            if (!el) return;
            if (visible) el.classList.remove('hidden');
            else el.classList.add('hidden');
        });
    }

    function setSourceStatus(ok, text) {
        const el = $('source-status');
        if (!el) return;
        el.textContent = text;
        el.className = 'connection-status ' + (ok ? 'success' : 'error');
    }

    function renderDateButtons(label, active) {
        ['home', 'today', 'perf'].forEach(function (k) {
            const btn = $('btn-date-' + k);
            const txt = $('date-text-' + k);
            if (txt) txt.textContent = label || '今天';
            if (btn) {
                if (active) btn.classList.add('active');
                else btn.classList.remove('active');
            }
        });
        setResetVisible(!!active);
    }

    let datePopView = null;
    let datePopSelected = '';
    let datePopHandler = null;

    function pad2(n) {
        return n < 10 ? '0' + n : String(n);
    }

    function parseKey(key) {
        const parts = String(key || '').split('-');
        return { y: Number(parts[0]), m: Number(parts[1]), d: Number(parts[2]) };
    }

    function keyOf(y, m, d) {
        return y + '-' + pad2(m) + '-' + pad2(d);
    }

    function renderDatePop() {
        const monthEl = $('date-pop-month');
        const gridEl = $('date-pop-grid');
        if (!monthEl || !gridEl || !datePopView) return;

        const y = datePopView.y;
        const m = datePopView.m;
        monthEl.textContent = y + '年' + m + '月';

        const today = Session.todayKey('cn');
        const first = new Date(Date.UTC(y, m - 1, 1));
        const lead = (first.getUTCDay() + 6) % 7;
        const start = new Date(Date.UTC(y, m - 1, 1 - lead));

        let html = '';
        for (let i = 0; i < 42; i++) {
            const cur = new Date(start.getTime() + i * 86400000);
            const cy = cur.getUTCFullYear();
            const cm = cur.getUTCMonth() + 1;
            const cd = cur.getUTCDate();
            const key = keyOf(cy, cm, cd);
            const cls = ['date-pop-cell'];
            if (cm !== m) cls.push('other-month');
            if (key === today) cls.push('today');
            if (key === datePopSelected) cls.push('selected');
            const dis = key > today ? ' disabled' : '';
            html += '<button class="' + cls.join(' ') + '" data-date-cell="' + key + '"' + dis + '>' + cd + '</button>';
        }
        gridEl.innerHTML = html;

        const nextBtn = document.querySelector('[data-date-nav="1"]');
        if (nextBtn) {
            const nowParts = parseKey(today);
            nextBtn.disabled = (y > nowParts.y) || (y === nowParts.y && m >= nowParts.m);
        }
    }

    function showDatePopover(key, value, handler) {
        datePopSelected = value || Session.todayKey('cn');
        datePopHandler = handler || null;
        datePopView = parseKey(datePopSelected);
        const pop = $('date-popover');
        if (pop) pop.classList.remove('hidden');
        renderDatePop();
    }

    function hideDatePopover() {
        const pop = $('date-popover');
        if (pop) pop.classList.add('hidden');
    }

    function datePopoverOpen() {
        const pop = $('date-popover');
        return !!pop && !pop.classList.contains('hidden');
    }

    function setResetVisible(visible) {
        ['home', 'today', 'perf'].forEach(function (k) {
            const btn = document.querySelector('[data-date-reset="' + k + '"]');
            if (!btn) return;
            if (visible) btn.classList.remove('hidden');
            else btn.classList.add('hidden');
        });
    }

    function bindDatePopover() {
        const pop = $('date-popover');
        if (!pop) return;

        pop.addEventListener('click', function (e) {
            const nav = e.target.closest('[data-date-nav]');
            if (nav && !nav.disabled) {
                const step = Number(nav.getAttribute('data-date-nav'));
                let y = datePopView.y;
                let m = datePopView.m + step;
                if (m < 1) { m = 12; y -= 1; }
                if (m > 12) { m = 1; y += 1; }
                datePopView = { y: y, m: m, d: 1 };
                renderDatePop();
                return;
            }

            const cell = e.target.closest('[data-date-cell]');
            if (cell && !cell.disabled) {
                const key = cell.getAttribute('data-date-cell');
                datePopSelected = key;
                hideDatePopover();
                if (datePopHandler) datePopHandler(key);
            }
        });

        document.addEventListener('click', function (e) {
            if (!datePopoverOpen()) return;
            if (e.target.closest('#date-popover')) return;
            if (e.target.closest('.date-btn')) return;
            hideDatePopover();
        });

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') hideDatePopover();
        });
    }
    function setLastUpdate(text) {
        const el = $('last-update-desc');
        if (el) el.textContent = '数据更新 ' + (text || '—');
    }

    function setBaselineDesc(text) {
        const el = $('baseline-desc');
        if (el) el.textContent = text;
    }

    return {
        $: $,
        esc: esc,
        pctText: pctText,
        pctClass: pctClass,
        shortCode: shortCode,
        toast: toast,
        showConfirm: showConfirm,
        hideConfirm: hideConfirm,
        getConfirmHandler: function () { return confirmHandler; },
        showInput: showInput,
        hideInput: hideInput,
        getInputHandler: function () { return inputHandler; },
        switchPage: switchPage,
        getPage: getPage,
        applyTheme: applyTheme,
        applyInterval: applyInterval,
        renderTabs: renderTabs,
        renderToday: renderToday,
        renderPerf: renderPerf,
        renderHomeStatus: renderHomeStatus,
        renderHome: renderHome,
        renderWatchlist: renderWatchlist,
        renderClocks: renderClocks,
        setClocksVisible: setClocksVisible,
        toggleSector: toggleSector,
        renderDateButtons: renderDateButtons,
        showDatePopover: showDatePopover,
        hideDatePopover: hideDatePopover,
        datePopoverOpen: datePopoverOpen,
        bindDatePopover: bindDatePopover,
        setSourceStatus: setSourceStatus,
        setLastUpdate: setLastUpdate,
        setBaselineDesc: setBaselineDesc
    };
})();
