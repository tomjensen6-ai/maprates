// ============= SMART CACHE SYSTEM MODULE =============
// Keeps cache figures for the status panel, in memory only.
// MapRates saves nothing in the visitor's browser.

// What earlier versions saved in the browser. Nothing reads it any more.
const OLD_KEYS = ['premiumAnalytics', 'premiumStatus', 'maprates_layer_usage',
    'apiKeys', 'apiConfig', 'apiUsage', 'selectedTheme'];
const OLD_PREFIXES = ['maprates_cache_', 'team_cache_'];

export function removeOldSavedData() {
    try {
        Object.keys(localStorage)
            .filter(key => OLD_KEYS.includes(key) || OLD_PREFIXES.some(prefix => key.startsWith(prefix)))
            .forEach(key => localStorage.removeItem(key));
    } catch (error) {
        // Storage is blocked in this browser, so there is nothing to remove
    }
}

export class SmartCacheManager {
    constructor() {
        this.hitCount = 0;
        this.missCount = 0;
        this.cache = new Map();
    }

    getCacheStats() {
        const total = this.hitCount + this.missCount;
        const hitRate = total > 0 ? (this.hitCount / total * 100) : 0;
        return {
            entries: this.cache.size,
            hitRate: hitRate.toFixed(1) + '%',
            hits: this.hitCount,
            misses: this.missCount,
            size: this.cache.size
        };
    }

    clearAllCache() {
        this.cache.clear();
        this.hitCount = 0;
        this.missCount = 0;
    }
}

// ============= CACHE MANAGEMENT UTILITY FUNCTIONS =============

export function refreshCacheStats(cacheManager) {
    const stats = cacheManager.getCacheStats();
    
    const hitRateEl = document.getElementById('cacheHitRate');
    const entriesEl = document.getElementById('cacheEntries');
    const savingsEl = document.getElementById('apiSavings');
    
    if (hitRateEl) hitRateEl.textContent = stats.hitRate;
    if (entriesEl) entriesEl.textContent = stats.entries;
    
    // Calculate API requests saved
    if (savingsEl) {
        const requestsSaved = stats.hits * 13; // Average 13 requests per chart view
        savingsEl.textContent = requestsSaved.toString();
    }
    
    console.log('💾 Cache stats refreshed:', stats);
}

export function clearCache(cacheManager) {
    if (confirm('Clear all cached data? This will require fresh API calls for all charts.')) {
        cacheManager.clearAllCache();
        
        // Reset API usage counters for this session
        if (window.apiUsage) {
            window.apiUsage.exchangerate.used = 0;
        }
        
        // Refresh displays
        refreshCacheStats(cacheManager);
        
        // Update algorithm status if available
        if (window.showAlgorithmStatus) {
            window.showAlgorithmStatus();
        }
        
        alert('✅ Cache cleared successfully!');
        return true;
    }
    return false;
}

// Function to get cache stats for status display (compatibility)
export function getCacheStatsForStatus(cacheManager) {
    if (!cacheManager) {
        return { entries: 0, hitRate: '0%' };
    }
    
    const stats = cacheManager.getCacheStats();
    return {
        entries: stats.entries,
        hitRate: stats.hitRate
    };
}

// Initialize cache manager instance
export function createCacheManager() {
    return new SmartCacheManager();
}

// Export default instance creator
export default SmartCacheManager;