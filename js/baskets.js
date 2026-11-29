const Baskets = (function () {
    const MARKETS = [
        {
            id: 'hk',
            name: '港股',
            short: 'HK',
            icon: 'ri-building-4-line',
            currency: 'HKD',
            sectors: [
                {
                    id: 'tech',
                    name: '科技',
                    icon: 'ri-cpu-line',
                    members: ['hk00700', 'hk09988', 'hk01810', 'hk03690', 'hk09618', 'hk00992', 'hk00268', 'hk01347']
                },
                {
                    id: 'biotech',
                    name: '医药',
                    icon: 'ri-medicine-bottle-line',
                    members: ['hk06160', 'hk01801', 'hk02269', 'hk01093', 'hk01177', 'hk06618', 'hk03692', 'hk02359']
                },
                {
                    id: 'consumer',
                    name: '消费',
                    icon: 'ri-shopping-bag-3-line',
                    members: ['hk00291', 'hk06862', 'hk02331', 'hk01929', 'hk02319', 'hk01044', 'hk00322', 'hk00669']
                },
                {
                    id: 'property',
                    name: '地产',
                    icon: 'ri-building-2-line',
                    members: ['hk01109', 'hk00817', 'hk01908', 'hk00016', 'hk00101', 'hk00017', 'hk01209', 'hk02202']
                },
                {
                    id: 'finance',
                    name: '金融',
                    icon: 'ri-bank-line',
                    members: ['hk03988', 'hk01398', 'hk02388', 'hk01299', 'hk00388', 'hk02628', 'hk03968', 'hk06030']
                },
                {
                    id: 'utility',
                    name: '公用',
                    icon: 'ri-flashlight-line',
                    members: ['hk00002', 'hk00003', 'hk00006', 'hk00836', 'hk00902', 'hk01038', 'hk00270', 'hk00384']
                }
            ],
            indexes: [
                { code: 'hkHSI', name: '恒生指数', short: 'HSI', weight: 0.40, span: 2.5 },
                { code: 'hkHSTECH', name: '恒生科技', short: 'HSTECH', weight: 0.35, span: 3.0 },
                { code: 'hkHSCEI', name: '国企指数', short: 'HSCEI', weight: 0.25, span: 2.5 }
            ]
        },
        {
            id: 'cn',
            name: 'A股',
            short: 'CN',
            icon: 'ri-building-line',
            currency: 'CNY',
            sectors: [
                {
                    id: 'tech',
                    name: '科技',
                    icon: 'ri-cpu-line',
                    members: ['sh688981', 'sz002371', 'sh603501', 'sz300308', 'sz002475', 'sz300502', 'sh600584', 'sz000725']
                },
                {
                    id: 'biotech',
                    name: '医药',
                    icon: 'ri-medicine-bottle-line',
                    members: ['sh600276', 'sz300760', 'sh603259', 'sz002007', 'sh600196', 'sz000538', 'sh600436', 'sz300122']
                },
                {
                    id: 'consumer',
                    name: '消费',
                    icon: 'ri-shopping-bag-3-line',
                    members: ['sh600519', 'sz000858', 'sh600887', 'sz000568', 'sh603288', 'sz002714', 'sh600809', 'sz000895']
                },
                {
                    id: 'property',
                    name: '地产',
                    icon: 'ri-building-2-line',
                    members: ['sh600048', 'sz000002', 'sh600606', 'sz001979', 'sh600383', 'sz000069', 'sh601155', 'sz000961']
                },
                {
                    id: 'finance',
                    name: '金融',
                    icon: 'ri-bank-line',
                    members: ['sh601398', 'sh600036', 'sh601318', 'sh600030', 'sh601288', 'sh601166', 'sh601688', 'sh601601']
                },
                {
                    id: 'utility',
                    name: '公用',
                    icon: 'ri-flashlight-line',
                    members: ['sh600900', 'sh601088', 'sh601857', 'sh600028', 'sh601985', 'sh600011', 'sh601899', 'sh600188']
                }
            ],
            indexes: [
                { code: 'sh000001', name: '上证指数', short: 'SHCOMP', weight: 0.45, span: 2.0 },
                { code: 'sz399001', name: '深证成指', short: 'SZCOMP', weight: 0.30, span: 2.5 },
                { code: 'sz399006', name: '创业板指', short: 'CHINEXT', weight: 0.25, span: 3.0 }
            ]
        },
        {
            id: 'us',
            name: '美股',
            short: 'US',
            icon: 'ri-global-line',
            currency: 'USD',
            sectors: [
                {
                    id: 'tech',
                    name: '科技',
                    icon: 'ri-cpu-line',
                    members: ['usAAPL', 'usNVDA', 'usMSFT', 'usGOOGL', 'usAMZN', 'usMETA', 'usTSLA', 'usAVGO']
                },
                {
                    id: 'biotech',
                    name: '医药',
                    icon: 'ri-medicine-bottle-line',
                    members: ['usLLY', 'usUNH', 'usJNJ', 'usABBV', 'usMRK', 'usPFE', 'usTMO', 'usAMGN']
                },
                {
                    id: 'consumer',
                    name: '消费',
                    icon: 'ri-shopping-bag-3-line',
                    members: ['usWMT', 'usCOST', 'usPG', 'usKO', 'usPEP', 'usMCD', 'usHD', 'usNKE']
                },
                {
                    id: 'finance',
                    name: '金融',
                    icon: 'ri-bank-line',
                    members: ['usJPM', 'usGS', 'usMS', 'usBAC', 'usWFC', 'usC', 'usBLK', 'usAXP']
                },
                {
                    id: 'industry',
                    name: '工业',
                    icon: 'ri-truck-line',
                    members: ['usBA', 'usCAT', 'usGE', 'usHON', 'usUPS', 'usLMT', 'usRTX', 'usDE']
                },
                {
                    id: 'energy',
                    name: '能源',
                    icon: 'ri-oil-line',
                    members: ['usXOM', 'usCVX', 'usCOP', 'usNEE', 'usDUK', 'usSO', 'usAEP', 'usEXC']
                }
            ],
            indexes: [
                { code: 'usDJI', name: '道琼斯', short: 'DJI', weight: 0.30, span: 1.5 },
                { code: 'usINX', name: '标普500', short: 'SPX', weight: 0.40, span: 1.5 },
                { code: 'usIXIC', name: '纳斯达克', short: 'IXIC', weight: 0.30, span: 2.0 }
            ]
        }
    ];

    const MARKET_MAP = {};
    MARKETS.forEach(function (m) { MARKET_MAP[m.id] = m; });

    function getMarket(id) { return MARKET_MAP[id] || null; }

    function allCodes() {
        const set = {};
        MARKETS.forEach(function (m) {
            m.sectors.forEach(function (s) {
                s.members.forEach(function (c) { set[c] = true; });
            });
            m.indexes.forEach(function (i) { set[i.code] = true; });
        });
        return Object.keys(set);
    }

    function marketCodes(marketId) {
        const m = getMarket(marketId);
        if (!m) return [];
        const set = {};
        m.sectors.forEach(function (s) {
            s.members.forEach(function (c) { set[c] = true; });
        });
        m.indexes.forEach(function (i) { set[i.code] = true; });
        return Object.keys(set);
    }

    function detectMarketByCode(code) {
        const c = String(code || '').toLowerCase();
        if (/^hk/.test(c)) return 'hk';
        if (/^(sh|sz)/.test(c)) return 'cn';
        if (/^us/.test(c)) return 'us';
        return null;
    }

    function indexCodes() {
        const set = {};
        MARKETS.forEach(function (m) {
            m.indexes.forEach(function (i) { set[i.code] = true; });
        });
        return Object.keys(set);
    }

    function isIndexCode(code) {
        const list = indexCodes();
        for (let i = 0; i < list.length; i++) {
            if (list[i] === code) return true;
        }
        return false;
    }

    function marketNames(sep) {
        return MARKETS.map(function (m) { return m.name; }).join(sep || '、');
    }

    function marketOfCode(code) {
        for (let i = 0; i < MARKETS.length; i++) {
            const m = MARKETS[i];
            for (let j = 0; j < m.sectors.length; j++) {
                if (m.sectors[j].members.indexOf(code) !== -1) return m.id;
            }
            for (let k = 0; k < m.indexes.length; k++) {
                if (m.indexes[k].code === code) return m.id;
            }
        }
        return detectMarketByCode(code);
    }

    return {
        MARKETS: MARKETS,
        getMarket: getMarket,
        allCodes: allCodes,
        marketCodes: marketCodes,
        indexCodes: indexCodes,
        isIndexCode: isIndexCode,
        marketNames: marketNames,
        marketOfCode: marketOfCode,
        detectMarketByCode: detectMarketByCode
    };
})();