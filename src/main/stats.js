const fs = require('fs');
const path = require('path');
const { CONFIG } = require('./config');

class Stats {
    constructor(profile = 'default') {
        this.profile = profile;
        this.statsFile = path.resolve(`./pokemeow_stats_${profile}.json`);
        this.data = this._load();
    }

    _load() {
        try {
            return JSON.parse(fs.readFileSync(this.statsFile, 'utf8'));
        } catch {
            return {
                totalSpawn: 0,
                totalFish: 0,
                totalCatchAttempts: 0,
                successCatch: 0,
                failedCatch: 0,
                totalBattles: 0,
                wonBattles: 0,
                lostBattles: 0,
                drawBattles: 0,
                byRarity: {},
                legendaryCount: 0,
                sessionCount: 0,
                startTime: Date.now(),
                history: [],
            };
        }
    }

    save() {
        try {
            const toStore = { ...this.data, history: this.data.history.slice(-500) };
            fs.writeFileSync(this.statsFile, JSON.stringify(toStore, null, 2));
        } catch { }
    }

    get spawnCount() { return this.data.totalSpawn; }
    get fishCount() { return this.data.totalFish; }
    get catchCount() { return this.data.successCatch; }
    get battleCount() { return this.data.totalBattles; }
    get battleWinCount() { return this.data.wonBattles; }
    get battleDrawCount() { return this.data.drawBattles; }

    recordSpawn() {
        this.data.totalSpawn++;
    }

    recordFish() {
        this.data.totalFish++;
    }

    recordBattle() {
        this.data.totalBattles++;
    }

    recordBattleResult(won) {
        if (won) this.data.wonBattles++;
        else this.data.lostBattles++;
    }

    recordBattleDraw() {
        this.data.drawBattles++;
    }

    addCatch() {
        this.data.successCatch++;
        this.data.totalCatchAttempts++;
    }

    recordCatch(pokeName, rarity, success) {
        this.data.totalCatchAttempts++;
        if (success) this.data.successCatch++; else this.data.failedCatch++;
        const key = (rarity || 'unknown').toLowerCase();
        this.data.byRarity[key] = (this.data.byRarity[key] || 0) + 1;
        if (key.includes('legendary')) this.data.legendaryCount++;
        this.data.history.push({
            pokeName,
            rarity: key,
            success,
            time: Date.now(),
        });
    }

    getSummary() {
        const { totalCatchAttempts, successCatch, startTime, legendaryCount } = this.data;
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        const rate = totalCatchAttempts > 0 ? (successCatch / totalCatchAttempts * 100).toFixed(1) : 'N/A';
        const parts = [
            `📊 Catch: ${successCatch}/${totalCatchAttempts} (${rate}%)`,
            `Legendary: ${legendaryCount}`,
            `Elapsed: ${elapsed}s`,
        ];
        return parts.join(' | ');
    }
}

module.exports = Stats;
