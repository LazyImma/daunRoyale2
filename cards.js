(function () {
  'use strict';

  /*
   * Daun Royale card database. Classic scripts keep the game usable both from
   * a local server and from file://; game.js reads window.DaunCards.
   */
  const RARITIES = {
    common:    { id: 'common',    name: 'Обычные',    color: '#a8b2bb', glow: '#eef6fb', accent: '#dfe5ea' },
    rare:      { id: 'rare',      name: 'Редкие',     color: '#ff9d3c', glow: '#ffe1b8', accent: '#ffc98a' },
    epic:      { id: 'epic',      name: 'Эпические',  color: '#bd77ff', glow: '#f0d2ff', accent: '#e3c4ff' },
    legendary: { id: 'legendary', name: 'Легендарные',color: '#ffd766', glow: '#fff0b8', accent: '#fff0b8', rainbow: true }
  };

  const CARDS = {
    knight: {
      id: 'knight', name: 'Рыцарь', analog: 'Knight', rarity: 'common', role: 'Ближний бой',
      type: 'unit', unitType: 'knight', cost: 3, hp: 780, damage: 88, hitSpeed: 1.1,
      speed: 62, range: 58, radius: 18, targets: 'ground', count: 1, icon: 'knight'
    },
    archer: {
      id: 'archer', name: 'Лучницы', analog: 'Archers', rarity: 'common', role: 'Дальний бой',
      type: 'unit', unitType: 'archer', cost: 3, hp: 300, damage: 45, hitSpeed: 1.0,
      speed: 58, range: 130, radius: 14, targets: 'any', count: 2, icon: 'archer'
    },
    skeletons: {
      id: 'skeletons', name: 'Скелеты', analog: 'Skeletons', rarity: 'common', role: 'Быстрый спам',
      type: 'unit', unitType: 'skeleton', cost: 1, hp: 92, damage: 42, hitSpeed: 1.0,
      speed: 82, range: 32, radius: 11, targets: 'ground', count: 3, icon: 'skeletons'
    },
    goblins: {
      id: 'goblins', name: 'Гоблины', analog: 'Goblins', rarity: 'common', role: 'Быстрая атака',
      type: 'unit', unitType: 'goblin', cost: 2, hp: 200, damage: 45, hitSpeed: 1.0,
      speed: 95, range: 32, radius: 12, targets: 'ground', count: 4, icon: 'goblins'
    },
    musketeer: {
      id: 'musketeer', name: 'Мушкетер', analog: 'Musketeer', rarity: 'rare', role: 'Дальний бой',
      type: 'unit', unitType: 'musketeer', cost: 4, hp: 350, damage: 90, hitSpeed: 1.1,
      speed: 58, range: 145, radius: 15, targets: 'any', count: 1, icon: 'musketeer'
    },
    bomber: {
      id: 'bomber', name: 'Бомбер', analog: 'Bomber', rarity: 'common', role: 'Сплеш по площади',
      type: 'unit', unitType: 'bomber', cost: 3, hp: 200, damage: 90, hitSpeed: 1.2,
      speed: 52, range: 120, radius: 15, targets: 'ground', count: 1, splashRadius: 55, icon: 'bomber'
    },
    valkyrie: {
      id: 'valkyrie', name: 'Валькирия', analog: 'Valkyrie', rarity: 'common', role: 'Круговой сплеш',
      type: 'unit', unitType: 'valkyrie', cost: 4, hp: 900, damage: 95, hitSpeed: 1.1,
      speed: 62, range: 58, radius: 23, targets: 'ground', count: 1, splashRadius: 75, icon: 'valkyrie'
    },
    wizard: {
      id: 'wizard', name: 'Колдун', analog: 'Wizard', rarity: 'rare', role: 'Магический сплеш',
      type: 'unit', unitType: 'wizard', cost: 5, hp: 350, damage: 110, hitSpeed: 1.7,
      speed: 52, range: 125, radius: 15, targets: 'any', count: 1, splashRadius: 55, icon: 'wizard'
    },
    baby_dragon: {
      id: 'baby_dragon', name: 'Дракончик', analog: 'Baby Dragon', rarity: 'epic', role: 'Летающий сплеш',
      type: 'unit', unitType: 'baby_dragon', cost: 4, hp: 800, damage: 90, hitSpeed: 1.5,
      speed: 52, range: 110, radius: 25, targets: 'any', count: 1, splashRadius: 55,
      flying: true, icon: 'baby_dragon'
    },
    hog_rider: {
      id: 'hog_rider', name: 'Всадник на кабане', analog: 'Hog Rider', rarity: 'rare', role: 'Только здания',
      type: 'unit', unitType: 'hog_rider', cost: 4, hp: 800, damage: 160, hitSpeed: 1.6,
      speed: 98, range: 58, radius: 28, targets: 'buildings', count: 1, jumpsRiver: true, icon: 'hog_rider'
    },
    ball: {
      id: 'ball', name: 'Шар', analog: 'Ball', rarity: 'rare', role: 'Только здания · прыжок',
      type: 'unit', unitType: 'ball', cost: 5, hp: 1100, damage: 100, hitSpeed: 1.1,
      speed: 45, range: 58, radius: 30, targets: 'buildings', count: 1, jumpsRiver: true, icon: 'ball'
    },
    prince: {
      id: 'prince', name: 'Принц', analog: 'Prince', rarity: 'rare', role: 'Рывок · двойной урон',
      type: 'unit', unitType: 'prince', cost: 5, hp: 1100, damage: 200, hitSpeed: 1.4,
      speed: 62, range: 62, radius: 28, targets: 'ground', count: 1,
      dash: true, dashThreshold: 90, dashMultiplier: 2, icon: 'prince'
    },
    dark_prince: {
      id: 'dark_prince', name: 'Тёмный принц', analog: 'Dark Prince', rarity: 'epic', role: 'Рывок · сплеш',
      type: 'unit', unitType: 'dark_prince', cost: 5, hp: 1000, damage: 200, hitSpeed: 1.4,
      speed: 58, range: 62, radius: 30, targets: 'ground', count: 1, splashRadius: 60,
      dash: true, dashThreshold: 90, dashMultiplier: 2, icon: 'dark_prince'
    },
    golem: {
      id: 'golem', name: 'Гигант', analog: 'Giant', rarity: 'epic', role: 'Танк · только здания',
      type: 'unit', unitType: 'golem', cost: 8, hp: 3000, damage: 110, hitSpeed: 1.5,
      speed: 32, range: 58, radius: 42, targets: 'buildings', count: 1, jumpsRiver: true, icon: 'golem'
    },
    pekka: {
      id: 'pekka', name: 'П.Е.К.К.А.', analog: 'P.E.K.K.A.', rarity: 'epic', role: 'Танк · только здания',
      type: 'unit', unitType: 'pekka', cost: 7, hp: 2500, damage: 450, hitSpeed: 1.8,
      speed: 45, range: 62, radius: 32, targets: 'buildings', count: 1, jumpsRiver: true, icon: 'pekka'
    },
    skeleton_army: {
      id: 'skeleton_army', name: 'Армия скелетов', analog: 'Skeleton Army', rarity: 'epic', role: 'Массовый призыв',
      type: 'unit', unitType: 'skeleton', cost: 3, hp: 92, damage: 42, hitSpeed: 1.0,
      speed: 82, range: 32, radius: 11, targets: 'ground', count: 12, icon: 'skeleton_army'
    },
    witch: {
      id: 'witch', name: 'Ведьма', analog: 'Witch', rarity: 'epic', role: 'Призывает скелетов',
      type: 'unit', unitType: 'witch', cost: 5, hp: 500, damage: 75, hitSpeed: 1.1,
      speed: 52, range: 125, radius: 18, targets: 'any', count: 1,
      spawnUnitType: 'skeleton', spawnCount: 1, spawnInterval: 1.4, icon: 'witch'
    },
    minion_horde: {
      id: 'minion_horde', name: 'Миньоны', analog: 'Minions', rarity: 'epic', role: 'Летающая орда',
      type: 'unit', unitType: 'minion', cost: 5, hp: 120, damage: 45, hitSpeed: 1.1,
      speed: 72, range: 95, radius: 13, targets: 'any', count: 6, flying: true, icon: 'minion_horde'
    },
    cannon: {
      id: 'cannon', name: 'Пушка', analog: 'Cannon', rarity: 'common', role: 'Защитное здание',
      type: 'unit', unitType: 'cannon', cost: 3, hp: 550, damage: 75, hitSpeed: 0.9,
      speed: 0, range: 95, radius: 23, targets: 'ground', count: 1, kind: 'building',
      lifetime: 30, icon: 'cannon'
    },
    graveyard: {
      id: 'graveyard', name: 'Надгробие', analog: 'Graveyard', rarity: 'legendary', role: 'Спавнер скелетов',
      type: 'unit', unitType: 'graveyard', cost: 5, hp: 300, damage: 0, hitSpeed: 1,
      speed: 0, range: 0, radius: 23, targets: 'ground', count: 1, kind: 'building',
      lifetime: 25, noAttack: true, spawnUnitType: 'skeleton', spawnCount: 1, spawnInterval: 1.1, icon: 'graveyard'
    },
    goblin_hut: {
      id: 'goblin_hut', name: 'Хижина гоблинов', analog: 'Goblin Hut', rarity: 'rare', role: 'Спавнер гоблинов',
      type: 'unit', unitType: 'goblin_hut', cost: 5, hp: 600, damage: 0, hitSpeed: 1,
      speed: 0, range: 0, radius: 25, targets: 'ground', count: 1, kind: 'building',
      lifetime: 30, noAttack: true, spawnUnitType: 'goblin', spawnCount: 1, spawnInterval: 1.2, icon: 'goblin_hut'
    },
    inferno_tower: {
      id: 'inferno_tower', name: 'Адская башня', analog: 'Inferno Tower', rarity: 'legendary', role: 'Урон растёт на цели',
      type: 'unit', unitType: 'inferno_tower', cost: 5, hp: 800, damage: 50, hitSpeed: 0.4,
      speed: 0, range: 140, radius: 28, targets: 'any', count: 1, kind: 'building',
      lifetime: 30, infernoMaxDamage: 1000, infernoRampTime: 4, icon: 'inferno_tower'
    },
    tesla: {
      id: 'tesla', name: 'Тесла', analog: 'Tesla', rarity: 'epic', role: 'Защитная башня',
      type: 'unit', unitType: 'tesla', cost: 4, hp: 450, damage: 60, hitSpeed: 0.9,
      speed: 0, range: 110, radius: 23, targets: 'any', count: 1, kind: 'building',
      lifetime: 30, icon: 'tesla'
    },

    zap: {
      id: 'zap', name: 'Разряд', analog: 'Zap', alias: 'Зап', rarity: 'common', role: 'Малый сплеш',
      type: 'spell', spell: 'zap', cost: 2, damage: 80, radius: 90, spellRadius: 90,
      stunDuration: 0.5, icon: 'zap'
    },
    poison: {
      id: 'poison', name: 'Яд', analog: 'Poison', rarity: 'epic', role: 'Ядовитая зона',
      type: 'spell', spell: 'poison', cost: 4, damage: 60, radius: 110, spellRadius: 110,
      poisonDuration: 8, poisonDps: 60, icon: 'poison'
    },
    lightning: {
      id: 'lightning', name: 'Молния', analog: 'Lightning', rarity: 'rare', role: 'Удар по 3 целям',
      type: 'spell', spell: 'lightning', cost: 6, damage: 360, radius: 110, spellRadius: 110,
      strikeCount: 3, icon: 'lightning'
    },
    fireball: {
      id: 'fireball', name: 'Огненный шар', analog: 'Fireball', rarity: 'rare', role: 'Большой сплеш',
      type: 'spell', spell: 'fireball', cost: 4, damage: 240, radius: 105, spellRadius: 105, icon: 'fireball'
    },
    arrows: {
      id: 'arrows', name: 'Стрелы', analog: 'Arrows', rarity: 'common', role: 'Стрелы по площади',
      type: 'spell', spell: 'arrows', cost: 3, damage: 105, radius: 135, spellRadius: 135, icon: 'arrows'
    },
    log: {
      id: 'log', name: 'Бревно', analog: 'The Log', rarity: 'rare', role: 'Бревно по площади',
      type: 'spell', spell: 'log', cost: 2, damage: 120, radius: 90, spellRadius: 90, icon: 'log'
    },
    freeze: {
      id: 'freeze', name: 'Заморозка', analog: 'Freeze', rarity: 'epic', role: 'Останавливает врагов',
      type: 'spell', spell: 'freeze', cost: 4, damage: 0, radius: 110, spellRadius: 110,
      freezeDuration: 4, icon: 'freeze'
    }
  };

  /* Eight cards are available on a fresh profile. Every other card is locked
   * until it drops from a chest or is purchased in the shop. `unlocked` on a
   * card is the shared default; live per-player state is kept by DaunUI. */
  const STARTER_CARDS = [
    'knight',       // Рыцарь
    'archer',       // Лучницы
    'golem',        // Гигант
    'skeletons',    // Скелеты
    'minion_horde', // Миньоны
    'fireball',     // Огненный шар
    'arrows',       // Стрелы
    'cannon'        // Пушка
  ];

  /* Six arenas. Locked cards are bound to the arena where they can first drop;
   * shop purchases are an additional unlock route, not a replacement. */
  const UNLOCK_ARENA = {
    goblins: 1, bomber: 1, zap: 1,
    musketeer: 2, valkyrie: 2, goblin_hut: 2, log: 2,
    wizard: 3, hog_rider: 3, prince: 3, skeleton_army: 3, tesla: 3, lightning: 3,
    baby_dragon: 4, ball: 4, dark_prince: 4, witch: 4, inferno_tower: 4, poison: 4,
    pekka: 5, freeze: 5,
    graveyard: 6
  };

  const CARD_IDS = Object.keys(CARDS);
  for (const id of CARD_IDS) {
    const starter = STARTER_CARDS.includes(id);
    CARDS[id].unlocked = starter;
    CARDS[id].unlockArena = starter ? 1 : (UNLOCK_ARENA[id] || 1);
  }
  // Fresh profiles contain 8 starter cards; all other cards begin locked.
  // The shipped database contains 30 cards total: 8 + 22 = 30.

  const SUMMON_TOKENS = {
    skeleton: {
      id: 'summon_skeleton', name: 'Скелет', type: 'unit', unitType: 'skeleton', kind: 'unit',
      hp: 92, damage: 42, hitSpeed: 1.0, speed: 82, range: 32, radius: 11,
      targets: 'ground', count: 1, cost: 0
    },
    goblin: {
      id: 'summon_goblin', name: 'Гоблин', type: 'unit', unitType: 'goblin', kind: 'unit',
      hp: 200, damage: 45, hitSpeed: 1.0, speed: 95, range: 32, radius: 12,
      targets: 'ground', count: 1, cost: 0
    }
  };

  window.DaunCards = { CARDS, CARD_IDS, RARITIES, SUMMON_TOKENS, STARTER_CARDS };
})();
