// Exchange Rate Manager Module
// Handles all exchange rate fetching, calculations, and conversions

import { historicalDataManager } from '../data/historicalDataManager.js';

export class ExchangeRateManager {
    constructor() {
        this.currentExchangeRates = null;
        this.currentExchangeRate = null;
        this.rateDate = null;
        this.latest = null; // code -> { rate, date, percent }, same source as the charts
        this.baseCode = null; // currency the current rates are measured from
    }

    async fetchExchangeRates(homeCurrency) {
        if (!homeCurrency || !homeCurrency.code) {
            throw new Error('Valid home currency required');
        }

        // Rates for another home currency must never stay on screen as if they were
        // this one's, whether the request is slow or fails.
        if (this.baseCode !== homeCurrency.code) {
            this.baseCode = homeCurrency.code;
            this.currentExchangeRates = null;
            this.rateDate = null;
            this.latest = null;
            window.currentExchangeRates = null;
        }

        try {
            console.log(`Fetching exchange rates for ${homeCurrency.code}...`);
            
            const { rates, date, latest } = await this.loadRates(homeCurrency.code);

            // The home currency was changed while this request was running
            if (this.baseCode !== homeCurrency.code) return rates;

            this.currentExchangeRates = rates;
            this.rateDate = date; // the day the source published them
            this.latest = latest;
            
            // Also update window global for compatibility
            window.currentExchangeRates = rates;
            
            console.log('✅ Exchange rates loaded:', Object.keys(rates).length, 'currencies');
            
            return rates;
            
        } catch (error) {
            console.error('Exchange rate fetch error:', error);
            throw error;
        }
    }

    // Current rates from the same source as the charts. Throws if it does not answer.
    async loadRates(base) {
        const latest = await historicalDataManager.getLatestRates(base);
        const rates = { [base]: 1 };
        let date = '';
        for (const [code, entry] of latest) {
            rates[code] = entry.rate;
            if (entry.date > date) date = entry.date;
        }
        return { rates, date, latest };
    }

    // One-off lookup that leaves the app's current rates alone
    async fetchRate(from, to) {
        return (await this.loadRates(from)).rates[to] ?? null;
    }

    calculateConversions(destinationCountries, homeCurrency, getCurrencyForCountry) {
        const conversions = [];
        
        if (!this.currentExchangeRates) {
            console.warn('No exchange rates available');
            return conversions;
        }

        destinationCountries.forEach(dest => {
            const destCurrency = getCurrencyForCountry(dest.name);
            if (destCurrency) {
                let rate;
                
                if (homeCurrency.code === destCurrency.code) {
                    rate = 1; // Same currency
                } else {
                    rate = this.currentExchangeRates[destCurrency.code];
                    
                    if (!rate) {
                        console.warn(`⚠️ No rate found for ${destCurrency.code}`);
                    }
                }
                
                if (rate && !isNaN(rate)) {
                    conversions.push({
                        country: dest.name,
                        currency: destCurrency,
                        rate: rate
                    });
                } else {
                    console.error(`❌ Invalid rate for ${dest.name} (${destCurrency.code}):`, rate);
                }
            }
        });
        
        return conversions;
    }

    convertAmount(amount, rate) {
        return (amount * rate).toFixed(2);
    }

    setCurrentRate(rate) {
        this.currentExchangeRate = rate;
        window.currentExchangeRate = rate; // Keep window global in sync
    }

    getCurrentRates() {
        return this.currentExchangeRates;
    }

    getCurrentRate() {
        return this.currentExchangeRate;
    }
}

// Create singleton instance
export const exchangeRateManager = new ExchangeRateManager();