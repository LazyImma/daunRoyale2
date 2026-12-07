'use strict';

const db = require('./db.js');

/* Ports DaunUI.applyMatchResult to run server-side on stored progress.
 * outcome: 'win' | 'loss' | 'draw'. Friendly matches never call this. */
function chooseVictoryChest(progress) {
  if (progress.wins % 10 === 0) return 'magic';
  if (progress.wins % 3 === 0) return 'gold';
  return 'silver';
}

function applyMatchResult(userId, outcome, details = {}) {
  const reward = { victory: outcome === 'win', draw: outcome === 'draw', gold: 0, crystals: 0, trophies: 0, chest: null, friendly: false };
  let progressOut = null;

  progressOut = db.updateProgress(userId, (progress) => {
    progress.totalMatches += 1;
    /* Battle Pass: +10 XP win / +3 XP loss; 1 level = 30 XP. */
    const bpXp = outcome === 'win' ? 10 : 3;
    progress.battlePassXp = (progress.battlePassXp || 0) + bpXp;
    reward.battlePassXp = bpXp;
    if (outcome === 'win') {
      progress.wins += 1;
      progress.trophies += 30;
      progress.gold += 120;
      progress.crystals += 30;
      reward.gold = 120; reward.crystals = 30; reward.trophies = 30;
      const chest = chooseVictoryChest(progress);
      progress.chests[chest] = (progress.chests[chest] || 0) + 1;
      reward.chest = chest;
    } else if (outcome === 'draw') {
      progress.trophies += 5;
      progress.gold += 25;
      progress.crystals += 5;
      reward.gold = 25; reward.crystals = 5; reward.trophies = 5;
    } else {
      progress.losses += 1;
      const lost = Math.min(15, progress.trophies);
      progress.trophies = Math.max(0, progress.trophies - 15);
      reward.trophies = -lost;
    }
    reward.trophiesAfter = progress.trophies;
    reward.goldAfter = progress.gold;
    reward.crystalsAfter = progress.crystals;
    reward.details = details;
  });

  return { reward, progress: progressOut };
}

function emptyReward(friendly = true) {
  return { victory: false, draw: false, gold: 0, crystals: 0, trophies: 0, chest: null, friendly, trophiesAfter: null, goldAfter: null, crystalsAfter: null };
}

module.exports = { applyMatchResult, chooseVictoryChest, emptyReward };
