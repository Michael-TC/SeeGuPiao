const UI = (function () {
    let currentPage = 'today';
    let expandedSector = null;
    let confirmHandler = null;
    let inputHandler = null;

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
        const pages = document.querySelectorAll('.page-tab');
        pages.forEach(function (p) {
            p.classList.toggle('active', p.id === 'page-' + page);
        });
        document.querySelectorAll('.nav-item').forEach(function (n) {
            n.classList.toggle('active', n.getAttribute('data-page') === page);
        });
        currentPage = page;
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

    function renderSession(session) {
        const dot = $('session-dot');
        const label = $('session-label');
        const extra = $('session-extra');
        if (!dot || !label || !extra) return;
        dot.className = 'session-dot ' + (session.active ? 'live' : 'idle');
        label.textContent = session.label;
        extra.textContent = session.note || '';
    }

    function renderSignal(result) {
        if (!result) return;
        const level = result.level;
        const scoreEl = $('signal-score');
        const levelEl = $('signal-level');
        const fill = $('signal-bar-fill');
        const marker = $('signal-bar-marker');
        const verdict = $('signal-verdict');
        const action = $('signal-action');

        scoreEl.textContent = result.score;
        levelEl.textContent = level.label;
        levelEl.className = 'signal-level ' + level.tone;

        fill.style.width = Math.max(4, result.score) + '%';
        fill.className = 'signal-bar-fill ' + level.tone;
        marker.style.left = Math.max(4, result.score) + '%';

        verdict.textContent = result.verdict;
        action.textContent = result.action;
        action.className = 'signal-action ' + level.tone;
    }

    function renderReasons(reasons) {
        const box = $('reason-list');
        if (!box) return;
        if (!reasons || !reasons.length) {
            box.innerHTML = '<div class="empty-hint">暂无数据</div>';
            return;
        }
        box.innerHTML = reasons.map(function (r) {
            return '<div class="reason-item"><span class="reason-dot"></span><span class="reason-text">' + esc(r) + '</span></div>';
        }).join('');
    }

    function renderAlerts(alerts) {
        const card = $('alert-card');
        const title = $('alert-title');
        const desc = $('alert-desc');
        if (!card) return;
        if (!alerts || !alerts.length) {
            card.classList.add('hidden');
            return;
        }
        const first = alerts[0];
        card.className = 'alert-card alert-' + first.level;
        title.textContent = first.title;
        desc.textContent = alerts.map(function (a) { return a.desc; }).join(' ');
    }

    function renderIndexes(quotes) {
        const grid = $('index-grid');
        if (!grid) return;
        const html = Baskets.INDEXES.map(function (idx) {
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
        grid.innerHTML = html;
    }

    function sectorRowHtml(s, clickable) {
        const barColor = s.medianPct > 0 ? 'up' : s.medianPct < 0 ? 'down' : 'flat';
        const width = Math.max(6, Math.min(100, s.strength));
        return '<div class="sector-row' + (clickable ? ' clickable' : '') + '" data-sector="' + s.id + '">' +
            '<div class="sector-main">' +
            '<div class="sector-name"><i class="' + s.icon + '"></i> ' + esc(s.name) + '</div>' +
            '<div class="sector-meta">' + s.upCount + '/' + s.count + ' 上涨 · 中位 ' + pctText(s.medianPct) + '</div>' +
            '</div>' +
            '<div class="sector-bar-wrap"><div class="sector-bar ' + barColor + '" style="width:' + width + '%"></div></div>' +
            '<div class="sector-pct ' + pctClass(s.medianPct) + '">' + pctText(s.medianPct) + '</div>' +
            '</div>';
    }

    function renderSectorList(sectors) {
        const box = $('sector-list');
        if (!box) return;
        if (!sectors || !sectors.length) {
            box.innerHTML = '<div class="empty-hint">暂无数据</div>';
            return;
        }
        box.innerHTML = sectors.slice(0, 6).map(function (s) { return sectorRowHtml(s, false); }).join('');
    }

    function memberRowHtml(q) {
        return '<div class="member-row">' +
            '<div class="member-left"><span class="member-name">' + esc(q.name) + '</span><span class="member-code">' + esc(q.code.replace(/^hk/i, '')) + '</span></div>' +
            '<div class="member-right"><span class="member-price">' + q.price.toFixed(2) + '</span><span class="member-pct ' + pctClass(q.changePct) + '">' + pctText(q.changePct) + '</span></div>' +
            '</div>';
    }

    function renderIndustryList(sectors) {
        const box = $('industry-list');
        if (!box) return;
        if (!sectors || !sectors.length) {
            box.innerHTML = '<div class="empty-hint">暂无数据</div>';
            return;
        }
        box.innerHTML = sectors.map(function (s) {
            const isOpen = expandedSector === s.id;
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

    function toggleSector(id) {
        expandedSector = expandedSector === id ? null : id;
        return expandedSector;
    }

    function renderMetrics(metrics) {
        const grid = $('metric-grid');
        if (!grid || !metrics) return;
        const vr = metrics.volumeRatio === null ? '基线中' : metrics.volumeRatio.toFixed(2) + 'x';
        const items = [
            { label: '上涨占比', value: Math.round(metrics.upRatio * 100) + '%', sub: metrics.upCount + ' 涨 / ' + metrics.downCount + ' 跌' },
            { label: '中位涨幅', value: pctText(metrics.medianPct), sub: metrics.stockCount + ' 只样本', cls: pctClass(metrics.medianPct) },
            { label: '量能比', value: vr, sub: '对比同期基线' },
            { label: '一致性', value: metrics.consistencyScore, sub: '指数与个股同步度' }
        ];
        grid.innerHTML = items.map(function (i) {
            return '<div class="metric-item">' +
                '<div class="metric-label">' + esc(i.label) + '</div>' +
                '<div class="metric-value ' + (i.cls || '') + '">' + esc(i.value) + '</div>' +
                '<div class="metric-sub">' + esc(i.sub) + '</div>' +
                '</div>';
        }).join('');
    }

    function renderWatchlist(codes, quotes) {
        const box = $('watch-list');
        if (!box) return;
        if (!codes || !codes.length) {
            box.innerHTML = '<div class="empty-state"><i class="ri-star-line"></i><div class="empty-title">还没有自选</div><div class="empty-desc">点击右上角 + 添加港股代码</div></div>';
            return;
        }
        box.innerHTML = codes.map(function (code) {
            const q = quotes ? quotes[code] : null;
            const name = q ? q.name : code.replace(/^hk/i, '');
            const price = q ? q.price.toFixed(2) : '--';
            const pct = q ? pctText(q.changePct) : '--';
            const cls = q ? pctClass(q.changePct) : 'flat';
            const openPct = q ? pctText(q.openPct) : '--';
            return '<div class="watch-card" data-code="' + esc(code) + '">' +
                '<div class="watch-info"><div class="watch-name">' + esc(name) + '</div><div class="watch-code">' + esc(code.replace(/^hk/i, '')) + '</div></div>' +
                '<div class="watch-price-block"><div class="watch-price ' + cls + '">' + price + '</div><div class="watch-pct ' + cls + '">' + pct + '</div></div>' +
                '<div class="watch-extra"><span>开盘 ' + openPct + '</span></div>' +
                '<button class="watch-remove" data-remove="' + esc(code) + '" title="移除"><i class="ri-close-line"></i></button>' +
                '</div>';
        }).join('');
    }

    function renderClock() {
        const text = Session.clockText();
        const a = $('header-clock');
        const b = $('header-clock-industry');
        if (a) a.textContent = text;
        if (b) b.textContent = text;
    }

    function setSourceStatus(ok, text) {
        const el = $('source-status');
        if (!el) return;
        el.textContent = text;
        el.className = 'connection-status ' + (ok ? 'success' : 'error');
    }

    function setLastUpdate(text) {
        const el = $('last-update-desc');
        if (el) el.textContent = text;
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
        renderSession: renderSession,
        renderSignal: renderSignal,
        renderReasons: renderReasons,
        renderAlerts: renderAlerts,
        renderIndexes: renderIndexes,
        renderSectorList: renderSectorList,
        renderIndustryList: renderIndustryList,
        toggleSector: toggleSector,
        renderMetrics: renderMetrics,
        renderWatchlist: renderWatchlist,
        renderClock: renderClock,
        setSourceStatus: setSourceStatus,
        setLastUpdate: setLastUpdate,
        setBaselineDesc: setBaselineDesc
    };
})();