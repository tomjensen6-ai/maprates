// assets/modules/data/historicalDataManager.js
//
// Real daily exchange rates from Frankfurter (https://frankfurter.dev): central
// bank data, free, no API key. If a rate is missing we throw, so the app can say
// so. Never invent a number here.

const RATES_URL = 'https://api.frankfurter.dev/v2/rates';
const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_DAYS = 365;           // longest period the chart offers
const MAX_AGE_MS = 60 * 60 * 1000;  // refetch after an hour
const MAX_STALE_DAYS = 10;          // older than this is not a current series
const TIMEOUT_MS = 8000;

function isoDaysAgo(days) {
    return new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10);
}

const NO_ANSWER = 'The rate service is not answering right now. Please try again later.';

async function fetchRates(params) {
    let response;
    try {
        response = await fetch(`${RATES_URL}?${new URLSearchParams(params)}`, {
            signal: AbortSignal.timeout(TIMEOUT_MS)
        });
    } catch (error) {
        throw new Error(NO_ANSWER); // offline, blocked or too slow
    }
    if (response.status === 404 || response.status === 422) return [];
    if (!response.ok) {
        throw new Error(NO_ANSWER);
    }
    const records = await response.json();
    return records
        .filter(r => Number.isFinite(r.rate) && r.rate > 0)
        .sort((a, b) => a.date.localeCompare(b.date));
}

class HistoricalDataManager {
    constructor() {
        this.requests = new Map(); // key -> { time, promise }
    }

    // Share one request between everyone asking for the same thing.
    remember(key, load) {
        const known = this.requests.get(key);
        if (known && Date.now() - known.time < MAX_AGE_MS) return known.promise;

        const promise = load();
        this.requests.set(key, { time: Date.now(), promise });
        promise.catch(() => this.requests.delete(key)); // let a failed request be retried
        return promise;
    }

    // One request covers every chart period for a pair.
    getYear(from, to) {
        return this.remember(`${from}-${to}`, () => fetchRates({
            from: isoDaysAgo(HISTORY_DAYS), base: from, quotes: to
        }));
    }

    // Returns [{ date, rate }], oldest first. Throws if there is no real data.
    async fetchRealHistoricalData(homeCurrency, destCurrency, days) {
        const from = homeCurrency.code;
        const to = destCurrency.code;

        if (from === to) {
            throw new Error(`Both countries use ${from}, so there is no exchange rate to chart.`);
        }

        const start = isoDaysAgo(days);
        const series = (await this.getYear(from, to))
            .filter(r => r.date >= start)
            .map(r => ({ date: r.date, rate: r.rate }));

        if (series.length < 2 || series[series.length - 1].date < isoDaysAgo(MAX_STALE_DAYS)) {
            throw new Error(`No recent history is available for ${from} to ${to}.`);
        }
        return series;
    }

    // Latest published rate for every currency against `base`, with the change from
    // the rate before it: Map of code -> { rate, date, percent }. percent is null
    // when there is no earlier rate to compare with.
    getLatestRates(base) {
        return this.remember(`latest-${base}`, async () => {
            const latest = new Map();
            for (const { quote, rate, date } of await fetchRates({ from: isoDaysAgo(MAX_STALE_DAYS), base })) {
                const previous = latest.get(quote);
                latest.set(quote, {
                    rate, date,
                    percent: previous ? (rate / previous.rate - 1) * 100 : null
                });
            }
            if (latest.size === 0) throw new Error(`No rates published for ${base}`);
            return latest;
        });
    }

    // Deterministic random functions
    createCurrencyPairHash(baseCurrency, targetCurrency) {
        // Create stable hash from currency pair (order-independent)
        const sortedPair = [baseCurrency, targetCurrency].sort().join('');
        let hash = 0;
        for (let i = 0; i < sortedPair.length; i++) {
            const char = sortedPair.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash; // Convert to 32-bit integer
        }
        return Math.abs(hash);
    }

    seededRandom(seed, iteration = 1) {
        // Linear Congruential Generator (LCG) - same as used by Microsoft Visual C++
        const a = 214013;
        const c = 2531011;
        const m = Math.pow(2, 32);
        
        seed = (seed * iteration) & 0x7FFFFFFF; // Ensure positive 31-bit
        seed = (a * seed + c) % m;
        return (seed / m);
    }

    createDateHash(date, currencyHash) {
        // Create deterministic hash from date + currency pair
        const dateString = date.toISOString().split('T')[0]; // YYYY-MM-DD
        const dateValue = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
        return (currencyHash * 31 + dateValue) & 0x7FFFFFFF; // Ensure positive
    }

    createDeterministicVariation(currencyPair, date, days, volatility) {
        // Professional market simulation with deterministic patterns
        const pairHash = this.createCurrencyPairHash(currencyPair.base, currencyPair.target);
        const dateHash = this.createDateHash(date, pairHash);
        
        // Weekly market cycles (deterministic)
        const dayOfWeek = date.getDay();
        const weekendAdjustment = (dayOfWeek === 0 || dayOfWeek === 6) ? 0.3 : 1.0;
        
        // Monthly cycles (deterministic)
        const dayOfMonth = date.getDate();
        const monthCycle = Math.sin((dayOfMonth / 31) * Math.PI * 2) * 0.002;
        
        // Base random variation (deterministic)
        const baseVariation = (this.seededRandom(dateHash, 1) - 0.5) * volatility * weekendAdjustment;
        
        // Trend component (deterministic)
        const trendSeed = this.seededRandom(pairHash, 777);
        const trendDirection = (trendSeed - 0.5) * 0.05;
        
        return baseVariation + monthCycle + (trendDirection * 0.1);
    }

    getMarketVolatility(baseCurrency, targetCurrency) {
        const majorPairs = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD'];
        const isBaseMajor = majorPairs.includes(baseCurrency);
        const isTargetMajor = majorPairs.includes(targetCurrency);
        
        if (isBaseMajor && isTargetMajor) {
            return 0.015;
        } else if (isBaseMajor || isTargetMajor) {
            return 0.025;
        } else {
            return 0.04;
        }
    }
}

// Create singleton instance
const historicalDataManager = new HistoricalDataManager();

export { historicalDataManager, HistoricalDataManager };
