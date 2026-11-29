const Session = (function () {
    const CONFIG = {
        hk: { name: '港股', open: 570, closeAm: 720, openPm: 780, closePm: 960, preOpen: 540 },
        cn: { name: 'A股', open: 570, closeAm: 690, openPm: 780, closePm: 900, preOpen: 555 },
        us: { name: '美股', open: 570, closeAm: null, openPm: null, closePm: 960, preOpen: 570 }
    };

    function pad(n) { return n < 10 ? '0' + n : '' + n; }

    function nthSundayUTC(year, month, n, hourUTC) {
        const first = new Date(Date.UTC(year, month - 1, 1));
        const day = 1 + ((7 - first.getUTCDay()) % 7) + (n - 1) * 7;
        return Date.UTC(year, month - 1, day, hourUTC);
    }

    function usOffsetHours(now) {
        const y = new Date(now).getUTCFullYear();
        const start = nthSundayUTC(y, 3, 2, 7);
        const end = nthSundayUTC(y, 11, 1, 6);
        return (now >= start && now < end) ? -4 : -5;
    }

    function beijingNow() {
        const d = new Date(Date.now() + 8 * 3600000);
        return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes(), sec: d.getUTCSeconds() };
    }

    function fetchText(ts) {
        const base = ts ? new Date(ts + 8 * 3600000) : new Date(Date.now() + 8 * 3600000);
        const p = {
            y: base.getUTCFullYear(), m: base.getUTCMonth() + 1, d: base.getUTCDate(),
            h: base.getUTCHours(), min: base.getUTCMinutes(), sec: base.getUTCSeconds()
        };
        return pad(p.m) + '-' + pad(p.d) + ' ' + pad(p.h) + ':' + pad(p.min) + ':' + pad(p.sec);
    }

    function beijingParts(marketId, t) {
        if (!t) return null;
        if ((marketId || 'hk') !== 'us') {
            return { y: t.y, m: t.m, d: t.d, h: t.h, min: t.min, sec: t.sec || 0 };
        }
        const naiveUtc = Date.UTC(t.y, t.m - 1, t.d, t.h, t.min, t.sec || 0);
        const off = usOffsetHours(naiveUtc);
        const d = new Date(naiveUtc - off * 3600000 + 8 * 3600000);
        return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes(), sec: d.getUTCSeconds() };
    }

    function partsOf(marketId) {
        const now = Date.now();
        const offset = marketId === 'us' ? usOffsetHours(now) : 8;
        const d = new Date(now + offset * 3600000);
        return {
            y: d.getUTCFullYear(),
            m: d.getUTCMonth() + 1,
            day: d.getUTCDate(),
            dow: d.getUTCDay(),
            h: d.getUTCHours(),
            min: d.getUTCMinutes(),
            sec: d.getUTCSeconds(),
            minuteOfDay: d.getUTCHours() * 60 + d.getUTCMinutes()
        };
    }

    function todayKey(marketId) {
        const p = partsOf(marketId || 'hk');
        return p.y + '-' + pad(p.m) + '-' + pad(p.day);
    }

    function clockText(marketId) {
        if (!marketId) {
            const d = new Date();
            return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
        }
        const p = partsOf(marketId);
        return pad(p.h) + ':' + pad(p.min) + ':' + pad(p.sec);
    }

    function minuteKey(marketId) {
        const p = partsOf(marketId || 'hk');
        return pad(p.h) + pad(p.min);
    }

    function parseQuoteTime(raw) {
        if (!raw) return null;
        const s = String(raw).trim();
        let m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
        if (m) {
            return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), h: Number(m[4]), min: Number(m[5]), sec: Number(m[6] || 0) };
        }
        m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
        if (m) {
            return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), h: Number(m[4]), min: Number(m[5]), sec: Number(m[6]) };
        }
        return null;
    }

    function dataCutoff(quotes, marketId, session) {
        const scope = {};
        if (marketId && Baskets.getMarket(marketId)) {
            Baskets.marketCodes(marketId).forEach(function (c) { scope[c] = true; });
        }
        let latest = null;
        Object.keys(quotes || {}).forEach(function (k) {
            if (marketId && !scope[k]) return;
            const q = quotes[k];
            if (!q || !q.time) return;
            const t = parseQuoteTime(q.time);
            if (!t) return;
            const stamp = ((t.y * 13 + t.m) * 32 + t.d) * 1440 + t.h * 60 + t.min;
            if (!latest || stamp > latest.stamp) latest = { stamp: stamp, t: t };
        });
        const id = marketId || 'hk';
        if (!latest) return { text: '数据截止 —', stale: false, date: '', hhmm: '', zone: null, local: '' };
        const t = latest.t;
        const p = partsOf(id);
        const sameDay = t.y === p.y && t.m === p.m && t.d === p.day;
        const b = beijingParts(id, t);
        const bjNow = partsOf('cn');
        const sameDayBj = b.y === bjNow.y && b.m === bjNow.m && b.d === bjNow.day;
        const prefix = sameDayBj ? '' : (pad(b.m) + '-' + pad(b.d) + ' ');
        const hhmm = pad(b.h) + ':' + pad(b.min);
        let stale = !!(session && (session.phase === 'weekend' || session.phase === 'stopped'));
        if (sameDay && session && session.active) {
            const lag = p.minuteOfDay - (t.h * 60 + t.min);
            if (lag > 5) stale = true;
        }
        const zone = id === 'us' ? '美国时间' : null;
        const local = id === 'us' ? pad(t.m) + '-' + pad(t.d) + ' ' + pad(t.h) + ':' + pad(t.min) : '';
        return { text: '数据截止 ' + prefix + hhmm, stale: stale, date: pad(b.y) + '-' + pad(b.m) + '-' + pad(b.d), hhmm: hhmm, zone: zone, local: local };
    }

    function evaluate(marketId, settings) {
        const id = marketId || 'hk';
        const cfg = CONFIG[id] || CONFIG.hk;
        const p = partsOf(id);
        const s = settings || {};

        if (id === 'hk' && s.marketStopped) {
            return { phase: 'stopped', label: '今日休市', active: false, note: '已手动标记休市' };
        }
        if (p.dow === 0 || p.dow === 6) {
            return { phase: 'weekend', label: '周末休市', active: false, note: cfg.name + '周末不开市' };
        }
        if (p.minuteOfDay < cfg.preOpen) {
            return { phase: 'pre', label: '未开盘', active: false, note: '距开盘还有一段时间' };
        }
        if (p.minuteOfDay < cfg.open) {
            return { phase: 'auction', label: '集合竞价', active: true, note: pad(Math.floor(cfg.open / 60)) + ':' + pad(cfg.open % 60) + ' 正式开盘' };
        }

        const halfClose = (id === 'hk' && s.halfDay) ? cfg.closeAm : cfg.closePm;

        if (cfg.closeAm && p.minuteOfDay < cfg.closeAm) {
            const left = cfg.closeAm - p.minuteOfDay;
            return { phase: 'morning', label: '早盘交易中', active: true, note: left <= 30 ? '距午休 ' + left + ' 分钟' : '上午交易时段' };
        }
        if (id === 'hk' && s.halfDay && p.minuteOfDay >= cfg.closeAm) {
            return { phase: 'closed', label: '已收盘', active: false, note: '今日半日市，提前收市' };
        }
        if (cfg.closeAm && p.minuteOfDay < cfg.openPm) {
            const left = cfg.openPm - p.minuteOfDay;
            return { phase: 'lunch', label: '午间休市', active: false, note: left <= 15 ? left + ' 分钟后开盘' : '午间休市' };
        }
        if (p.minuteOfDay < halfClose) {
            const left = halfClose - p.minuteOfDay;
            return { phase: 'afternoon', label: '交易中', active: true, note: left <= 30 ? '距收盘 ' + left + ' 分钟' : '连续交易时段' };
        }
        return { phase: 'closed', label: '已收盘', active: false, note: pad(Math.floor(cfg.closePm / 60)) + ':' + pad(cfg.closePm % 60) + ' 收盘' };
    }

    return {
        evaluate: evaluate,
        dataCutoff: dataCutoff,
        todayKey: todayKey,
        clockText: clockText,
        minuteKey: minuteKey,
        parseQuoteTime: parseQuoteTime,
        partsOf: partsOf,
        beijingParts: beijingParts,
        beijingNow: beijingNow,
        fetchText: fetchText
    };
})();

const Score = (function () {
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

    function median(list) {
        if (!list.length) return 0;
        const arr = list.slice().sort(function (a, b) { return a - b; });
        const mid = Math.floor(arr.length / 2);
        return arr.length % 2 ? arr[mid] : (arr[mid - 1] + arr[mid]) / 2;
    }

    function mean(list) {
        if (!list.length) return 0;
        return list.reduce(function (a, b) { return a + b; }, 0) / list.length;
    }

    function pctScore(pct, span) { return clamp(50 + (pct / span) * 50, 0, 100); }

    function sectorStats(market, quotes) {
        return market.sectors.map(function (sector) {
            const rows = [];
            let up = 0;
            sector.members.forEach(function (code) {
                const q = quotes[code];
                if (!q) return;
                rows.push(q);
                if (q.changePct > 0) up++;
            });
            const pcts = rows.map(function (r) { return r.changePct; });
            const medPct = median(pcts);
            const strength = pctScore(medPct, 2.0) * 0.6 + (rows.length ? (up / rows.length) * 100 : 50) * 0.4;
            return {
                id: sector.id,
                name: sector.name,
                icon: sector.icon,
                count: rows.length,
                upCount: up,
                medianPct: medPct,
                avgPct: rows.length ? mean(pcts) : 0,
                strength: rows.length ? strength : 0,
                members: rows.slice().sort(function (a, b) { return b.changePct - a.changePct; })
            };
        }).filter(function (s) { return s.count > 0; });
    }

    function marketStockCodes(market) {
        const list = [];
        market.sectors.forEach(function (s) {
            s.members.forEach(function (c) { list.push(c); });
        });
        return list;
    }

    function volumeRatio(quotes, market, baseline) {
        if (!baseline || !baseline.refPoints) return null;
        const key = Session.minuteKey(market.id);
        const ref = baseline.refPoints[key];
        if (!ref || ref <= 0) return null;
        let total = 0;
        marketStockCodes(market).forEach(function (code) {
            const q = quotes[code];
            if (q) total += q.amount;
        });
        if (total <= 0) return null;
        return total / ref;
    }

    const LEVELS = [
        { key: 'weak', label: '弱', tone: 'tone-weak', lo: 0, hi: 30 },
        { key: 'mildWeak', label: '偏弱', tone: 'tone-mild-weak', lo: 30, hi: 44 },
        { key: 'neutral', label: '中性', tone: 'tone-neutral', lo: 44, hi: 58 },
        { key: 'mildStrong', label: '偏强', tone: 'tone-mild-strong', lo: 58, hi: 72 },
        { key: 'strong', label: '强', tone: 'tone-strong', lo: 72, hi: 100 }
    ];

    function levelOf(score) {
        for (let i = LEVELS.length - 1; i >= 0; i--) {
            if (score >= LEVELS[i].lo) return LEVELS[i];
        }
        return LEVELS[0];
    }

    const VERDICT = {
        strong: { verdict: '行情强势，做 T 环境友好', action: '可正常做 T，回踩不破可加大仓位；优先强势行业龙头，冲高不过前高再减。' },
        mildStrong: { verdict: '行情偏强，结构性机会为主', action: '以做 T 为主，仓位可维持偏高；只做强势行业，避免追已大幅拉升的票。' },
        neutral: { verdict: '行情中性，方向不明', action: '轻仓试探，快进快出；不满足条件就放弃，不要硬做。' },
        mildWeak: { verdict: '行情偏弱，容错率下降', action: '降低仓位，只做确定性高的回踩；跌破均价立刻止损，不逆势加仓。' },
        weak: { verdict: '行情弱势，不建议做 T', action: '建议空仓观望，等指数企稳或量能回升再考虑；已有仓位逢反弹减。' }
    };

    const OVERALL_VERDICT = {
        strong: { verdict: '整体强势', action: '可适度加大仓位，优先最强市场做 T。' },
        mildStrong: { verdict: '整体偏强', action: '以强势市场为主战场，仓位可偏高；弱势市场只做回踩不追高。' },
        neutral: { verdict: '整体中性', action: '方向不明，轻仓试探为主；优先选走势最强的市场，避免全线铺开。' },
        mildWeak: { verdict: '整体偏弱', action: '降低仓位，控制回撤；只在明显强势的市场做确定性机会。' },
        weak: { verdict: '整体弱势', action: '建议空仓观望，等主要市场企稳后再考虑进场。' }
    };

    function allScopeWord() {
        return Baskets.MARKETS.length === 3 ? '三地' : '全部市场';
    }

    function indexQuote(quotes, idx) { return quotes[idx.code] || null; }

    function buildReasons(market, quotes, sectors, ctx) {
        const reasons = [];
        const primary = indexQuote(quotes, market.indexes[0]);
        if (primary) {
            const dir = primary.changePct > 0 ? '上涨' : '下跌';
            reasons.push(market.indexes[0].name + ' ' + (primary.changePct >= 0 ? '+' : '') + primary.changePct.toFixed(2) + '%，' + dir + '至 ' + primary.price.toFixed(2) + ' 点');
        }
        if (market.indexes[1]) {
            const second = indexQuote(quotes, market.indexes[1]);
            if (second) reasons.push(market.indexes[1].name + ' ' + (second.changePct >= 0 ? '+' : '') + second.changePct.toFixed(2) + '%，' + (second.changePct > 0 ? '表现强势' : '相对承压'));
        }
        if (ctx.stockCount > 0) {
            reasons.push('篮子个股 ' + Math.round(ctx.upRatio * 100) + '% 上涨（' + ctx.upCount + '/' + ctx.stockCount + '），中位涨幅 ' + (ctx.medianPct >= 0 ? '+' : '') + ctx.medianPct.toFixed(2) + '%');
        }
        if (sectors.length) {
            const best = sectors.slice().sort(function (a, b) { return b.strength - a.strength; })[0];
            const posCount = sectors.filter(function (s) { return s.medianPct > 0; }).length;
            reasons.push(posCount + '/' + sectors.length + ' 个行业上涨，最强 ' + best.name + ' ' + (best.medianPct >= 0 ? '+' : '') + best.medianPct.toFixed(2) + '%');
        }
        if (ctx.volumeRatio !== null) {
            reasons.push('量能为同期 ' + ctx.volumeRatio.toFixed(2) + ' 倍，资金' + (ctx.volumeRatio >= 1.15 ? '活跃' : ctx.volumeRatio <= 0.85 ? '偏淡' : '正常'));
        } else {
            reasons.push('量能基线统计中，今日仅记录不比较');
        }
        return reasons;
    }

    function buildAlerts(market, quotes, sectors, ctx) {
        const alerts = [];
        const primary = indexQuote(quotes, market.indexes[0]);
        if (primary && ctx.stockCount >= 5) {
            if (primary.changePct > 0.3 && ctx.upRatio < 0.40) {
                alerts.push({ level: 'danger', title: '指数与个股背离', desc: '指数上涨但个股仅 ' + Math.round(ctx.upRatio * 100) + '% 上涨，上涨不扎实，做 T 需谨慎。' });
            }
            if (primary.changePct < -0.3 && ctx.upRatio > 0.60) {
                alerts.push({ level: 'warn', title: '指数与个股背离', desc: '指数下跌但 ' + Math.round(ctx.upRatio * 100) + '% 个股上涨，或有资金逆势吸筹，留意持续性。' });
            }
        }
        const tech = sectors.filter(function (s) { return s.id === 'tech'; })[0];
        if (primary && tech) {
            const spread = tech.medianPct - primary.changePct;
            if (Math.abs(spread) >= 1.5) {
                alerts.push({ level: 'warn', title: '结构分化明显', desc: '科技与大盘相差 ' + Math.abs(spread).toFixed(2) + ' 个百分点，' + (spread > 0 ? '资金集中在科技，做 T 优先科技方向' : '科技弱于大盘，避免逆势做科技') + '。' });
            }
        }
        if (ctx.volumeRatio !== null && ctx.volumeRatio < 0.7) {
            alerts.push({ level: 'warn', title: '量能萎缩', desc: '当前成交额仅为同期 ' + ctx.volumeRatio.toFixed(2) + ' 倍，流动性偏弱，滑点风险上升。' });
        }
        return alerts;
    }

    function computeMarket(marketId, quotes, baseline, volOverride) {
        const market = Baskets.getMarket(marketId);
        if (!market) return null;
        const sectors = sectorStats(market, quotes);
        const codes = marketStockCodes(market).filter(function (c) { return !!quotes[c]; });
        const pcts = codes.map(function (c) { return quotes[c].changePct; });
        if (!pcts.length) return null;

        const upCount = pcts.filter(function (p) { return p > 0; }).length;
        const upRatio = upCount / pcts.length;
        const medianPct = median(pcts);

        let idxSum = 0;
        let idxWeight = 0;
        market.indexes.forEach(function (idx) {
            const q = indexQuote(quotes, idx);
            if (!q) return;
            idxSum += pctScore(q.changePct, idx.span) * idx.weight;
            idxWeight += idx.weight;
        });
        const indexScore = idxWeight > 0 ? idxSum / idxWeight : 50;

        const breadthScore = upRatio * 100 * 0.5 + pctScore(medianPct, 2.0) * 0.5;

        let sectorScore = 50;
        if (sectors.length) {
            const posRatio = sectors.filter(function (s) { return s.medianPct > 0; }).length / sectors.length;
            const medSectorPct = median(sectors.map(function (s) { return s.medianPct; }));
            sectorScore = posRatio * 100 * 0.5 + pctScore(medSectorPct, 2.0) * 0.5;
        }

        const volRatio = (volOverride !== null && volOverride !== undefined) ? volOverride : volumeRatio(quotes, market, baseline);
        const volumeScore = volRatio === null ? 50 : clamp(50 + (clamp(volRatio, 0, 2) - 1) * 50, 0, 100);

        const primary = indexQuote(quotes, market.indexes[0]);
        let consistency = 50;
        if (primary && pcts.length >= 5) {
            if ((primary.changePct > 0 && upRatio > 0.55) || (primary.changePct < 0 && upRatio < 0.45)) consistency += 12;
            if (primary.changePct > 0.3 && upRatio < 0.40) consistency -= 18;
            if (primary.changePct < -0.3 && upRatio > 0.60) consistency -= 12;
        }
        const tech = sectors.filter(function (s) { return s.id === 'tech'; })[0];
        if (primary && tech && Math.abs(tech.medianPct - primary.changePct) >= 1.5) consistency -= 6;
        consistency = clamp(consistency, 0, 100);

        const total = clamp(indexScore * 0.32 + breadthScore * 0.26 + sectorScore * 0.20 + volumeScore * 0.12 + consistency * 0.10, 0, 100);
        const level = levelOf(total);
        const text = VERDICT[level.key];
        const ctx = { stockCount: pcts.length, upCount: upCount, upRatio: upRatio, medianPct: medianPct, volumeRatio: volRatio };
        const ranked = sectors.slice().sort(function (a, b) { return b.strength - a.strength; });

        return {
            marketId: market.id,
            marketName: market.name,
            marketShort: market.short,
            score: Math.round(total),
            level: level,
            verdict: text.verdict,
            action: text.action,
            reasons: buildReasons(market, quotes, ranked, ctx),
            alerts: buildAlerts(market, quotes, ranked, ctx),
            sectors: ranked,
            primaryPct: primary ? primary.changePct : null,
            primaryName: market.indexes[0].name,
            metrics: {
                upRatio: upRatio,
                upCount: upCount,
                downCount: pcts.length - upCount,
                stockCount: pcts.length,
                medianPct: medianPct,
                volumeRatio: volRatio,
                indexScore: Math.round(indexScore),
                breadthScore: Math.round(breadthScore),
                sectorScore: Math.round(sectorScore),
                volumeScore: Math.round(volumeScore),
                consistencyScore: Math.round(consistency)
            }
        };
    }

    function joinNames(list) {
        return list.map(function (r) { return r.marketName; }).join('、');
    }

    function overallAction(level, list) {
        const text = OVERALL_VERDICT[level.key];
        if (level.key !== 'strong') return text.action;
        const sorted = list.slice().sort(function (a, b) { return b.score - a.score; });
        const best = sorted[0];
        const rest = Baskets.MARKETS.map(function (m) { return list.filter(function (r) { return r.marketId === m.id; })[0]; })
            .filter(function (r) { return r && r.marketId !== best.marketId; });
        const head = best.marketName + '（' + best.score + ' 分）最强，可适度加大仓位';
        if (!rest.length) return head + '。';
        const restUp = rest.filter(function (r) { return r.primaryPct !== null && r.primaryPct > 0; });
        const restWeak = rest.filter(function (r) { return !(r.primaryPct !== null && r.primaryPct > 0); });
        const parts = [];
        if (restUp.length) parts.push(joinNames(restUp) + '同步走强可增强持股信心');
        if (restWeak.length) parts.push(joinNames(restWeak) + '相对偏弱，控制仓位不追高');
        return head + '；' + parts.join('；') + '。';
    }

    function computeOverall(markets) {
        const list = Baskets.MARKETS.map(function (m) { return markets[m.id]; }).filter(Boolean);
        if (!list.length) return null;
        const missing = Baskets.MARKETS.filter(function (m) { return !markets[m.id]; });
        const avg = mean(list.map(function (r) { return r.score; }));
        const upMarkets = list.filter(function (r) { return r.primaryPct !== null && r.primaryPct > 0; }).length;
        const total = clamp(avg * 0.85 + (upMarkets / list.length) * 100 * 0.15, 0, 100);
        const level = levelOf(total);
        const text = OVERALL_VERDICT[level.key];
        const verdictText = (missing.length ? '已获取市场' : allScopeWord() + '市场') + text.verdict;

        const reasons = list.map(function (r) {
            const pctText = r.primaryPct === null ? '--' : (r.primaryPct >= 0 ? '+' : '') + r.primaryPct.toFixed(2) + '%';
            return r.marketName + ' ' + r.score + ' 分 · ' + r.level.label + ' · ' + r.primaryName + ' ' + pctText;
        });
        reasons.push(upMarkets + '/' + list.length + ' 个市场主要指数上涨');
        if (missing.length) {
            reasons.push(missing.map(function (m) { return m.name; }).join('、') + ' 行情暂未获取，结论仅覆盖已获取市场');
        }

        const alerts = [];
        const scopeWord = missing.length ? '已获取市场' : allScopeWord();
        const scores = list.map(function (r) { return r.score; });
        if (Math.max.apply(null, scores) - Math.min.apply(null, scores) >= 25) {
            const best = list.slice().sort(function (a, b) { return b.score - a.score; })[0];
            const worst = list.slice().sort(function (a, b) { return a.score - b.score; })[0];
            alerts.push({ level: 'warn', title: scopeWord + '强弱分化', desc: best.marketName + '（' + best.score + ' 分）明显强于 ' + worst.marketName + '（' + worst.score + ' 分），资金集中在强势市场，弱势市场避免重仓。' });
        }
        if (upMarkets === 0) {
            alerts.push({ level: 'danger', title: scopeWord + '全线走弱', desc: '主要指数全部下跌，做 T 容错率低，建议降低仓位或空仓观望。' });
        }
        if (upMarkets === list.length) {
            alerts.push({ level: 'info', title: scopeWord + '同步走强', desc: '主要指数全部上涨，市场风险偏好回升，可适度提升仓位。' });
        }
        if (missing.length) {
            alerts.unshift({ level: 'warn', title: '部分市场数据缺失', desc: missing.map(function (m) { return m.name; }).join('、') + ' 行情暂未获取，整体结论仅基于其余 ' + list.length + ' 个市场，请谨慎参考。' });
        }

        return {
            score: Math.round(total),
            level: level,
            verdict: verdictText,
            action: overallAction(level, list),
            reasons: reasons,
            alerts: alerts,
            markets: list,
            upMarkets: upMarkets,
            totalMarkets: list.length
        };
    }

    function computeAll(quotes, baselineMap, volMap) {
        const markets = {};
        Baskets.MARKETS.forEach(function (m) {
            const base = baselineMap ? baselineMap[m.id] : null;
            const vol = volMap ? volMap[m.id] : null;
            const r = computeMarket(m.id, quotes, base, vol);
            if (r) markets[m.id] = r;
        });
        return { markets: markets, overall: computeOverall(markets) };
    }

    function updateBaseline(baselineMap, marketId, quotes) {
        const market = Baskets.getMarket(marketId);
        if (!market) return baselineMap;
        let map = baselineMap;
        if (!map || typeof map !== 'object' || Array.isArray(map)) map = {};
        if (map.refPoints || map.todayPoints) map = { hk: map };
        let base = map[marketId];
        const today = Session.todayKey(marketId);
        const key = Session.minuteKey(marketId);
        if (!base || typeof base !== 'object') base = { refDate: '', refPoints: {}, todayDate: today, todayPoints: {} };
        if (!base.refPoints) base.refPoints = {};
        if (!base.todayPoints) base.todayPoints = {};

        if (base.todayDate !== today) {
            if (Object.keys(base.todayPoints).length >= 20) {
                base.refDate = base.todayDate;
                base.refPoints = base.todayPoints;
            }
            base.todayDate = today;
            base.todayPoints = {};
        }

        let total = 0;
        marketStockCodes(market).forEach(function (code) {
            const q = quotes[code];
            if (q) total += q.amount;
        });
        if (total <= 0) { map[marketId] = base; return map; }

        const prev = base.todayPoints[key];
        base.todayPoints[key] = prev && prev > 0 ? prev * 0.9 + total * 0.1 : total;
        map[marketId] = base;
        return map;
    }

    function baselineInfo(baselineMap, marketId) {
        let map = baselineMap;
        if (map && (map.refPoints || map.todayPoints)) map = { hk: map };
        const base = map ? map[marketId] : null;
        if (!base || !base.refPoints) return { ready: false, refDate: '', points: 0, todayPoints: 0 };
        return {
            ready: Object.keys(base.refPoints).length > 0,
            refDate: base.refDate || '',
            points: Object.keys(base.refPoints).length,
            todayPoints: Object.keys(base.todayPoints || {}).length
        };
    }

    return {
        computeMarket: computeMarket,
        computeAll: computeAll,
        computeOverall: computeOverall,
        sectorStats: sectorStats,
        LEVELS: LEVELS,
        updateBaseline: updateBaseline,
        baselineInfo: baselineInfo,
        levelOf: levelOf
    };
})();