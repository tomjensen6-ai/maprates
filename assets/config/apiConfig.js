// MapRates Pro - API Configuration Management
import { API_PROVIDERS } from './constants.js';

export class APIConfig {
    constructor() {
        this.providers = { ...API_PROVIDERS };
        this.usage = {
            exchangerate: { used: 0, limit: 1500, resetDate: null },
            exchangeratehost: { used: 0, limit: 10000, resetDate: null }
        };
        this.activeProvider = 'exchangeratehost';
        
        // Load API configuration based on environment
        this.isDevelopment = window.location.hostname === 'localhost' || 
                           window.location.hostname === '127.0.0.1';
        
        this.apiKeys = this.loadAPIKeys();
    }
    
    loadAPIKeys() {
        if (this.isDevelopment) {
            // Development - set your own key in the browser, never in this file
            return {
                exchangeratehost: localStorage.getItem('exchangeRateApiKey')
            };
        } else {
            // Production - no API key needed (proxy handles it)
            return {
                exchangeratehost: null // Proxy handles the key
            };
        }
    }
    
    // Main method to fetch exchange rates
    async fetchRates(base = 'USD', symbols = null) {
        let url;
        
        if (this.isDevelopment) {
            // Development - use direct API with key
            const apiKey = this.apiKeys.exchangeratehost;
            url = `https://api.exchangerate.host/live?access_key=${apiKey}&source=${base}`;
            if (symbols) {
                url += `&currencies=${symbols}`;
            }
        } else {
            // Production - use Vercel proxy
            url = `https://maprates-proxy.vercel.app/api/rates?base=${base}`;
            if (symbols) {
                url += `&symbols=${symbols}`;
            }
        }
        
        console.log(`Fetching rates from: ${url.replace(/access_key=[^&]+/, 'access_key=HIDDEN')}`);
        
        try {
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            
            const data = await response.json();
            
            // Track usage
            this.usage.exchangeratehost.used++;
            
            // Handle different response formats
            if (this.isDevelopment && data.quotes) {
                // Direct API returns quotes format
                return this.convertQuotesToRates(data);
            } else if (data.rates) {
                // Proxy returns rates format
                return data;
            } else {
                throw new Error('Invalid response format');
            }
            
        } catch (error) {
            console.error('Error fetching rates:', error);
            throw error;
        }
    }
    
    // Convert exchangerate.host quotes format to standard rates format
    convertQuotesToRates(data) {
        const rates = {};
        const source = data.source || 'USD';
        
        if (data.quotes) {
            Object.keys(data.quotes).forEach(key => {
                // Remove source currency from key (e.g., "USDEUR" -> "EUR")
                const currency = key.replace(source, '');
                rates[currency] = data.quotes[key];
            });
        }
        
        return {
            success: data.success,
            base: source,
            date: data.date || new Date().toISOString().split('T')[0],
            rates: rates,
            timestamp: data.timestamp || Date.now()
        };
    }
    
    // Get a single rate
    async getRate(from, to) {
        const data = await this.fetchRates(from, to);
        return data.rates[to] || null;
    }
    
    // Get multiple rates
    async getRates(from, currencies = []) {
        const symbols = currencies.join(',');
        return await this.fetchRates(from, symbols);
    }
    
    // Check if we should use proxy or direct API
    isUsingProxy() {
        return !this.isDevelopment;
    }
    
    // Get current API status
    getAPIStatus() {
        return {
            provider: this.activeProvider,
            mode: this.isUsingProxy() ? 'Proxy (Secure)' : 'Direct (Development)',
            usage: this.usage.exchangeratehost.used,
            limit: this.usage.exchangeratehost.limit,
            remaining: this.usage.exchangeratehost.limit - this.usage.exchangeratehost.used
        };
    }
}
// Football Data API Configuration
export class FootballAPIConfig {
    constructor() {
        this.baseURL = 'https://api.football-data.org/v4';
        this.rateLimitPerMinute = 10;
        this.cacheDuration = 3600000; // 1 hour
        this.requestCount = 0;
        this.lastReset = Date.now();
        
        // Never put a key here: everything in this file is public. football-data.org
        // also refuses browsers on any site but localhost, so live data would have
        // to come through a server. Without a key, Sports Mode uses its built-in data.
        this.apiKey = null;
        this.usage = { used: 0, limit: 10, resetTime: 60000 }; // 10 per minute
    }

    async makeRequest(endpoint) {
        // Rate limiting check
        if (this.requestCount >= this.rateLimitPerMinute) {
            const timeSinceReset = Date.now() - this.lastReset;
            if (timeSinceReset < 60000) {
                throw new Error('Rate limit exceeded - please wait');
            } else {
                this.requestCount = 0;
                this.lastReset = Date.now();
            }
        }

        if (!this.apiKey || this.apiKey.length !== 32) {
    throw new Error('Football API key not configured');
}

        this.requestCount++;
        const url = `${this.baseURL}${endpoint}`;
        
        console.log(`🚀 Football API request: ${endpoint}`);
        
        const response = await fetch(url, {
            headers: {
                'X-Auth-Token': this.apiKey,
                'Accept': 'application/json'
            }
        });
        
        if (!response.ok) {
            throw new Error(`Football API error: ${response.status}`);
        }
        
        const data = await response.json();
        console.log(`✅ Football API success: ${endpoint}`);
        return data;
    }

    getAPIStatus() {
        return {
            provider: 'football-data.org',
            hasKey: Boolean(this.apiKey),
            requestCount: this.requestCount,
            limit: this.rateLimitPerMinute,
            remaining: this.rateLimitPerMinute - this.requestCount
        };
    }
}

// Global football API instance
export const footballAPIConfig = new FootballAPIConfig();

// Global instance
export const apiConfig = new APIConfig();

// Make available globally for other modules
window.apiConfig = apiConfig;
