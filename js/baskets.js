const Baskets = (function () {
    const SECTORS = [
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
    ];

    const INDEXES = [
        { code: 'hkHSI', name: '恒生指数', short: 'HSI' },
        { code: 'hkHSTECH', name: '恒生科技', short: 'HSTECH' },
        { code: 'hkHSCEI', name: '国企指数', short: 'HSCEI' }
    ];

    const SECTOR_MAP = {};
    SECTORS.forEach(function (s) { SECTOR_MAP[s.id] = s; });

    function allCodes() {
        const set = {};
        SECTORS.forEach(function (s) {
            s.members.forEach(function (c) { set[c] = true; });
        });
        return Object.keys(set);
    }

    function findSectorOf(code) {
        for (let i = 0; i < SECTORS.length; i++) {
            if (SECTORS[i].members.indexOf(code) !== -1) return SECTORS[i].id;
        }
        return null;
    }

    return {
        SECTORS: SECTORS,
        INDEXES: INDEXES,
        getSector: function (id) { return SECTOR_MAP[id] || null; },
        allCodes: allCodes,
        findSectorOf: findSectorOf
    };
})();