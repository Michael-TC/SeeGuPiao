const Session = (function () {
    const OPEN_AM = 9 * 60 + 30;
    const CLOSE_AM = 12 * 60;
    const OPEN_PM = 13 * 60;
    const CLOSE_PM = 16 * 60;
    const PRE_OPEN = 9 * 60;

    function hkParts() {
        const offsetMin = new Date().getTimezoneOffset();
        const d = new Date(Date.now() - offsetMin * 60000 + 8 * 3600000);
        return {
            date: d,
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

    function pad(n) { return n < 10 ? '0' + n : '' + n; }

    function todayKey() {
        const p = hkParts();
        return p.y + '-' + pad(p.m) + '-' + pad(p.day);
    }

    function clockText() {
        const p = hkParts();
        return pad(p.h) + ':' + pad(p.min) + ':' + pad(p.sec);
    }

    function minuteKey() {
        const p = hkParts();
        return pad(p.h) + pad(p.min);
    }

    function evaluate(settings) {
        const p = hkParts();
        const s = settings || {};
        if (s.marketStopped) {
            return { phase: 'stopped', label: '今日休市', active: false, note: '已手动标记休市' };
        }
        if (p.dow === 0 || p.dow === 6) {
            return { phase: 'weekend', label: '周末休市', active: false, note: '港股周末不开市' };
        }
        const halfClose = s.halfDay ? CLOSE_AM : CLOSE_PM;
        if (p.minuteOfDay < PRE_OPEN) {
            return { phase: 'pre', label: '未开盘', active: false, note: '09:00 开始竞价' };
        }
        if (p.minuteOfDay < OPEN_AM) {
            return { phase: 'auction', label: '集合竞价', active: true, note: '09:30 正式开盘' };
        }
        if (p.minuteOfDay < CLOSE_AM) {
            const left = CLOSE_AM - p.minuteOfDay;
            return { phase: 'morning', label: '早盘交易中', active: true, note: left <= 30 ? '距午休 ' + left + ' 分钟' : '09:30-12:00' };
        }
        if (s.halfDay) {
            return { phase: 'closed', label: '已收盘', active: false, note: '今日半日市，12:00 收盘' };
        }
        if (p.minuteOfDay < OPEN_PM) {
            const left = OPEN_PM - p.minuteOfDay;
            return { phase: 'lunch', label: '午间休市', active: false, note: left <= 15 ? left + ' 分钟后开盘' : '13:00 恢复交易' };
        }
        if (p.minuteOfDay < halfClose) {
            const left = halfClose - p.minuteOfDay;
            return { phase: 'afternoon', label: '午盘交易中', active: true, note: left <= 30 ? '距收盘 ' + left + ' 分钟' : '13:00-16:00' };
        }
        return { phase: 'closed', label: '已收盘', active: false, note: '16:00 收盘' };
    }

    return {
        evaluate: evaluate,
        todayKey: todayKey,
        clockText: clockText,
        minuteKey: minuteKey,
        hkParts: hkParts
    };
})();

const Score = (function () {
    function clamp(v, lo, hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    function median(list) {
        if (!list.length) return 0;
        const arr = list.slice().sort(function (a, b) { return a - b; });
        const mid = Math.floor(arr.length / 2);
        return arr.length % 2 ? arr[mid] : (arr[mid - 1] + arr[mid]) / 2;
    }

    function pctScore(pct, span) {
        return clamp(50 + (pct / span) * 50, 0, 100);
    }

    function sectorStats(quotes) {
        return Baskets.SECTORS.map(function (sector) {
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
                avgPct: rows.length ? pcts.reduce(function (a, b) { return a + b; }, 0) / rows.length : 0,
                strength: rows.length ? strength : 0,
                members: rows.slice().sort(function (a, b) { return b.changePct - a.changePct; })
            };
        }).filter(function (s) { return s.count > 0; });
    }

    function volumeRatio(quotes, baseline) {
        if (!baseline || !baseline.refPoints) return null;
        const key = Session.minuteKey();
        const ref = baseline.refPoints[key];
        if (!ref || ref <= 0) return null;
        let total = 0;
        Object.keys(quotes).forEach(function (code) {
            if (quotes[code].isIndex) return;
            total += quotes[code].amount;
        });
        if (total <= 0) return null;
        return total / ref;
    }

    function levelOf(score) {
        if (score >= 72) return { key: 'strong', label: '强', tone: 'tone-strong' };
        if (score >= 58) return { key: 'mildStrong', label: '偏强', tone: 'tone-mild-strong' };
        if (score >= 44) return { key: 'neutral', label: '中性', tone: 'tone-neutral' };
        if (score >= 30) return { key: 'mildWeak', label: '偏弱', tone: 'tone-mild-weak' };
        return { key: 'weak', label: '弱', tone: 'tone-weak' };
    }

    const VERDICT = {
        strong: {
            verdict: '行情强势，做 T 环境友好',
            action: '可正常做 T，回踩不破可加大仓位；优先强势行业龙头，冲高不过前高再减。'
        },
        mildStrong: {
            verdict: '行情偏强，结构性机会为主',
            action: '以做 T 为主，仓位可维持偏高；只做强势行业，避免追已大幅拉升的票。'
        },
        neutral: {
            verdict: '行情中性，方向不明',
            action: '轻仓试探，快进快出；不满足条件就放弃，不要硬做。'
        },
        mildWeak: {
            verdict: '行情偏弱，容错率下降',
            action: '降低仓位，只做确定性高的回踩；跌破均价立刻止损，不逆势加仓。'
        },
        weak: {
            verdict: '行情弱势，不建议做 T',
            action: '建议空仓观望，等指数企稳或量能回升再考虑；已有仓位逢反弹减。'
        }
    };

    function buildReasons(quotes, sectors, ctx) {
        const reasons = [];
        const hsi = quotes['hkHSI'];
        const tech = quotes['hkHSTECH'];
        if (hsi) {
            const dir = hsi.changePct > 0 ? '上涨' : '下跌';
            reasons.push('恒指 ' + (hsi.changePct >= 0 ? '+' : '') + hsi.changePct.toFixed(2) + '%，' + dir + '至 ' + hsi.price.toFixed(0) + ' 点');
        }
        if (tech) {
            reasons.push('恒生科技 ' + (tech.changePct >= 0 ? '+' : '') + tech.changePct.toFixed(2) + '%，科技股' + (tech.changePct > 0 ? '领涨' : '承压'));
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

    function buildAlerts(quotes, ctx) {
        const alerts = [];
        const hsi = quotes['hkHSI'];
        const tech = quotes['hkHSTECH'];
        if (hsi && ctx.stockCount >= 5) {
            if (hsi.changePct > 0.3 && ctx.upRatio < 0.40) {
                alerts.push({ level: 'danger', title: '指数与个股背离', desc: '指数上涨但个股仅 ' + Math.round(ctx.upRatio * 100) + '% 上涨，上涨不扎实，做 T 需谨慎。' });
            }
            if (hsi.changePct < -0.3 && ctx.upRatio > 0.60) {
                alerts.push({ level: 'warn', title: '指数与个股背离', desc: '指数下跌但 ' + Math.round(ctx.upRatio * 100) + '% 个股上涨，或有资金逆势吸筹，留意持续性。' });
            }
        }
        if (hsi && tech) {
            const spread = tech.changePct - hsi.changePct;
            if (Math.abs(spread) >= 1.5) {
                alerts.push({
                    level: 'warn',
                    title: '结构分化明显',
                    desc: '科技与大盘相差 ' + Math.abs(spread).toFixed(2) + ' 个百分点，' + (spread > 0 ? '资金集中在科技，做 T 优先科技方向' : '科技弱于大盘，避免逆势做科技') + '。'
                });
            }
        }
        if (ctx.volumeRatio !== null && ctx.volumeRatio < 0.7) {
            alerts.push({ level: 'warn', title: '量能萎缩', desc: '当前成交额仅为同期 ' + ctx.volumeRatio.toFixed(2) + ' 倍，流动性偏弱，滑点风险上升。' });
        }
        return alerts;
    }

    function compute(quotes, baseline) {
        const sectors = sectorStats(quotes);
        const stockCodes = Object.keys(quotes).filter(function (c) { return !quotes[c].isIndex; });
        const pcts = stockCodes.map(function (c) { return quotes[c].changePct; });
        const upCount = pcts.filter(function (p) { return p > 0; }).length;
        const upRatio = pcts.length ? upCount / pcts.length : 0.5;
        const medianPct = median(pcts);

        const hsi = quotes['hkHSI'];
        const tech = quotes['hkHSTECH'];
        const hcei = quotes['hkHSCEI'];
        let indexScore = 50;
        if (hsi || tech || hcei) {
            let sum = 0;
            let weight = 0;
            if (hsi) { sum += pctScore(hsi.changePct, 2.5) * 0.40; weight += 0.40; }
            if (tech) { sum += pctScore(tech.changePct, 3.0) * 0.35; weight += 0.35; }
            if (hcei) { sum += pctScore(hcei.changePct, 2.5) * 0.25; weight += 0.25; }
            indexScore = weight > 0 ? sum / weight : 50;
        }

        const breadthScore = pcts.length ? (upRatio * 100) * 0.5 + pctScore(medianPct, 2.0) * 0.5 : 50;

        let sectorScore = 50;
        if (sectors.length) {
            const posRatio = sectors.filter(function (s) { return s.medianPct > 0; }).length / sectors.length;
            const medSectorPct = median(sectors.map(function (s) { return s.medianPct; }));
            sectorScore = posRatio * 100 * 0.5 + pctScore(medSectorPct, 2.0) * 0.5;
        }

        const volRatio = volumeRatio(quotes, baseline);
        const volumeScore = volRatio === null ? 50 : clamp(50 + (clamp(volRatio, 0, 2) - 1) * 50, 0, 100);

        let consistency = 50;
        if (hsi && pcts.length >= 5) {
            const sameDir = (hsi.changePct > 0 && upRatio > 0.55) || (hsi.changePct < 0 && upRatio < 0.45);
            if (sameDir) consistency += 12;
            if (hsi.changePct > 0.3 && upRatio < 0.40) consistency -= 18;
            if (hsi.changePct < -0.3 && upRatio > 0.60) consistency -= 12;
        }
        if (hsi && tech && Math.abs(tech.changePct - hsi.changePct) >= 1.5) consistency -= 6;
        consistency = clamp(consistency, 0, 100);

        const total = clamp(
            indexScore * 0.32 + breadthScore * 0.26 + sectorScore * 0.20 + volumeScore * 0.12 + consistency * 0.10,
            0,
            100
        );

        const level = levelOf(total);
        const text = VERDICT[level.key];
        const ctx = { stockCount: pcts.length, upCount: upCount, upRatio: upRatio, medianPct: medianPct, volumeRatio: volRatio };

        const rankedSectors = sectors.slice().sort(function (a, b) { return b.strength - a.strength; });

        return {
            score: Math.round(total),
            level: level,
            verdict: text.verdict,
            action: text.action,
            reasons: buildReasons(quotes, rankedSectors, ctx),
            alerts: buildAlerts(quotes, ctx),
            sectors: rankedSectors,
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

    function updateBaseline(baseline, quotes) {
        const today = Session.todayKey();
        const key = Session.minuteKey();
        let base = baseline;
        if (!base || typeof base !== 'object') {
            base = { refDate: '', refPoints: {}, todayDate: today, todayPoints: {} };
        }
        if (!base.refPoints) base.refPoints = {};
        if (!base.todayPoints) base.todayPoints = {};

        if (base.todayDate !== today) {
            const todayKeys = Object.keys(base.todayPoints);
            if (todayKeys.length >= 20) {
                base.refDate = base.todayDate;
                base.refPoints = base.todayPoints;
            }
            base.todayDate = today;
            base.todayPoints = {};
        }

        let total = 0;
        Object.keys(quotes).forEach(function (code) {
            if (quotes[code].isIndex) return;
            total += quotes[code].amount;
        });
        if (total <= 0) return base;

        const prev = base.todayPoints[key];
        base.todayPoints[key] = prev && prev > 0 ? prev * 0.9 + total * 0.1 : total;
        return base;
    }

    function baselineInfo(baseline) {
        if (!baseline || !baseline.refPoints) {
            return { ready: false, refDate: '', points: 0, todayPoints: 0 };
        }
        return {
            ready: Object.keys(baseline.refPoints).length > 0,
            refDate: baseline.refDate || '',
            points: Object.keys(baseline.refPoints).length,
            todayPoints: Object.keys(baseline.todayPoints || {}).length
        };
    }

    return {
        compute: compute,
        sectorStats: sectorStats,
        updateBaseline: updateBaseline,
        baselineInfo: baselineInfo,
        levelOf: levelOf
    };
})();
