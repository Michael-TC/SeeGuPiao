const App = (function () {
    let settings = {};
    let latestQuotes = null;
    let latestResult = null;
    let pollTimer = null;
    let clockTimer = null;
    let isFetching = false;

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

    function collectCodes() {
        const codes = Baskets.allCodes().slice();
        Baskets.INDEXES.forEach(function (i) {
            if (codes.indexOf(i.code) === -1) codes.push(i.code);
        });
        Store.getWatchlist().forEach(function (c) {
            if (codes.indexOf(c) === -1) codes.push(c);
        });
        return codes;
    }

    function refresh() {
        if (isFetching) return;
        isFetching = true;
        const btn = UI.$('btn-refresh');
        if (btn) btn.querySelector('i').className = 'ri-loader-4-line spinning';

        const codes = collectCodes();
        const baseline = Store.getBaseline();

        Quote.fetchAll(codes)
            .then(function (quotes) {
                latestQuotes = quotes;
                const session = Session.evaluate(settings);
                const result = Score.compute(quotes, baseline);
                latestResult = result;

                UI.renderSession(session);
                UI.renderSignal(result);
                UI.renderAlerts(result.alerts);
                UI.renderReasons(result.reasons);
                UI.renderIndexes(quotes);
                UI.renderSectorList(result.sectors);
                UI.renderIndustryList(result.sectors);
                UI.renderMetrics(result.metrics);
                UI.renderWatchlist(Store.getWatchlist(), quotes);

                const updated = Score.updateBaseline(baseline, quotes);
                Store.saveBaseline(updated);

                UI.setSourceStatus(true, '已连接');
                UI.setLastUpdate(Session.clockText() + ' 更新 · ' + result.metrics.stockCount + ' 只样本');
                const info = Score.baselineInfo(updated);
                UI.setBaselineDesc(info.ready
                    ? '参考 ' + info.refDate + ' 曲线（' + info.points + ' 点），今日已记录 ' + info.todayPoints + ' 点'
                    : '今日记录 ' + info.todayPoints + ' 点，明日开始可用于量能对比');

                Store.saveSnapshot({
                    date: Session.todayKey(),
                    score: result.score,
                    level: result.level.key,
                    at: Date.now()
                });
            })
            .catch(function () {
                UI.setSourceStatus(false, '连接失败');
                if (!latestQuotes) {
                    UI.$('signal-verdict').textContent = '行情获取失败，请检查网络后重试';
                    UI.$('signal-action').textContent = '可点击右上角刷新按钮重试';
                }
            })
            .then(function () {
                isFetching = false;
                if (btn) btn.querySelector('i').className = 'ri-refresh-line';
            });
    }


    function schedulePoll() {
        if (pollTimer) clearInterval(pollTimer);
        const session = Session.evaluate(settings);
        const interval = Math.max(5, Number(settings.refreshInterval) || 10);
        pollTimer = setInterval(function () {
            const s = Session.evaluate(settings);
            if (s.active) refresh();
        }, interval * 1000);
    }

    function bindNav() {
        document.querySelectorAll('.nav-item').forEach(function (btn) {
            btn.addEventListener('click', function () {
                UI.switchPage(btn.getAttribute('data-page'));
                if (btn.getAttribute('data-page') === 'watch') {
                    UI.renderWatchlist(Store.getWatchlist(), latestQuotes);
                }
            });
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
                UI.renderSession(Session.evaluate(settings));
                UI.toast(half.checked ? '已标记今日半日市' : '已取消半日市', 'info');
            });
        }
        if (stop) {
            stop.checked = !!settings.marketStopped;
            stop.addEventListener('change', function () {
                saveSetting('marketStopped', stop.checked);
                UI.renderSession(Session.evaluate(settings));
                UI.toast(stop.checked ? '已标记今日休市' : '已取消休市', 'info');
            });
        }
    }

    function bindRefreshButtons() {
        ['btn-refresh', 'btn-refresh-industry'].forEach(function (id) {
            const btn = UI.$(id);
            if (btn) btn.addEventListener('click', function () { refresh(); });
        });
        const pageBtn = UI.$('btn-page-refresh');
        if (pageBtn) pageBtn.addEventListener('click', function () { refresh(); UI.toast('已刷新', 'success'); });
    }

    function bindIndustry() {
        const gotoBtn = UI.$('btn-goto-industry');
        if (gotoBtn) gotoBtn.addEventListener('click', function () { UI.switchPage('industry'); });

        const list = UI.$('industry-list');
        if (list) {
            list.addEventListener('click', function (e) {
                const card = e.target.closest('.industry-card');
                if (!card) return;
                const id = card.getAttribute('data-sector');
                UI.toggleSector(id);
                if (latestResult) UI.renderIndustryList(latestResult.sectors);
            });
        }
    }

    function normalizeCode(input) {
        let v = String(input || '').trim().toLowerCase();
        if (!v) return null;
        v = v.replace(/[^0-9a-z]/g, '');
        if (/^hk\d{4,5}$/.test(v)) {
            const digits = v.replace('hk', '');
            return 'hk' + digits.padStart(5, '0');
        }
        if (/^\d{4,5}$/.test(v)) {
            return 'hk' + v.padStart(5, '0');
        }
        return null;
    }

    function bindWatch() {
        const addBtn = UI.$('btn-watch-add');
        if (addBtn) {
            addBtn.addEventListener('click', function () {
                UI.showInput('添加自选', '支持 4-5 位港股代码，自动补 hk 前缀', '如 00700', function (value) {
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
                UI.showConfirm('重置量能基线', '将清空今日与历史量能记录，需重新积累一天。', function () {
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
                    location.reload(true);
                });
            });
        }
    }

    function startClock() {
        if (clockTimer) clearInterval(clockTimer);
        UI.renderClock();
        clockTimer = setInterval(function () {
            UI.renderClock();
            const session = Session.evaluate(settings);
            UI.renderSession(session);
        }, 1000);
    }

    function init() {
        loadSettings();
        UI.applyTheme(settings.theme || 'light');
        UI.applyInterval(settings.refreshInterval || 10);

        bindNav();
        bindTheme();
        bindInterval();
        bindToggles();
        bindRefreshButtons();
        bindIndustry();
        bindWatch();
        bindModals();
        bindSettingsActions();

        startClock();
        UI.renderSession(Session.evaluate(settings));
        UI.renderWatchlist(Store.getWatchlist(), null);
        UI.setSourceStatus(false, '未连接');

        refresh();
        schedulePoll();

        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) refresh();
        });
    }

    return {
        init: init,
        refresh: refresh,
        getQuotes: function () { return latestQuotes; },
        getResult: function () { return latestResult; }
    };
})();

document.addEventListener('DOMContentLoaded', function () {
    App.init();
});