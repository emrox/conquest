import type { MapDefinition, TerritoryDefinition } from '../types';

function territory(
  id: string,
  name: string,
  continent: string,
  x: number,
  y: number,
  neighbors: string[],
): TerritoryDefinition {
  return { id, name, continent, x, y, neighbors };
}

export const europeMap: MapDefinition = {
  id: 'europe',
  name: 'Europe',
  description: 'A tighter 27-territory theatre built around seven contested regions.',
  width: 920,
  height: 570,
  continents: [
    { id: 'british-isles', name: 'British Isles', bonus: 2, color: '#60a5fa' },
    { id: 'iberia', name: 'Iberia', bonus: 2, color: '#fbbf24' },
    { id: 'western-europe', name: 'Western Europe', bonus: 4, color: '#a78bfa' },
    { id: 'northern-europe', name: 'Northern Europe', bonus: 3, color: '#22d3ee' },
    { id: 'central-europe', name: 'Central Europe', bonus: 4, color: '#34d399' },
    { id: 'southern-europe', name: 'Southern Europe', bonus: 4, color: '#f87171' },
    { id: 'eastern-europe', name: 'Eastern Europe', bonus: 6, color: '#f472b6' },
  ],
  territories: [
    territory('ireland', 'Ireland', 'british-isles', 180, 210, ['scotland', 'england']),
    territory('scotland', 'Scotland', 'british-isles', 238, 145, ['ireland', 'england', 'norway']),
    territory('england', 'England', 'british-isles', 248, 248, [
      'ireland',
      'scotland',
      'france',
      'low-countries',
    ]),

    territory('portugal', 'Portugal', 'iberia', 128, 408, ['spain']),
    territory('spain', 'Spain', 'iberia', 198, 392, ['portugal', 'france']),

    territory('france', 'France', 'western-europe', 265, 335, [
      'spain',
      'england',
      'low-countries',
      'germany',
      'switzerland',
      'italy',
    ]),
    territory('low-countries', 'Low Countries', 'western-europe', 328, 258, [
      'england',
      'france',
      'germany',
    ]),
    territory('germany', 'Germany', 'western-europe', 388, 278, [
      'low-countries',
      'france',
      'switzerland',
      'austria',
      'czechoslovakia',
      'poland',
      'denmark',
    ]),
    territory('switzerland', 'Switzerland', 'western-europe', 338, 350, [
      'france',
      'germany',
      'austria',
      'italy',
    ]),

    territory('denmark', 'Denmark', 'northern-europe', 378, 192, [
      'germany',
      'norway',
      'sweden',
    ]),
    territory('norway', 'Norway', 'northern-europe', 418, 92, [
      'scotland',
      'denmark',
      'sweden',
      'finland',
    ]),
    territory('sweden', 'Sweden', 'northern-europe', 492, 112, [
      'norway',
      'denmark',
      'finland',
      'baltic-states',
    ]),
    territory('finland', 'Finland', 'northern-europe', 590, 102, [
      'norway',
      'sweden',
      'western-russia',
      'baltic-states',
    ]),

    territory('poland', 'Poland', 'central-europe', 490, 248, [
      'germany',
      'czechoslovakia',
      'baltic-states',
      'belarus',
      'ukraine',
    ]),
    territory('czechoslovakia', 'Czechoslovakia', 'central-europe', 462, 304, [
      'germany',
      'poland',
      'austria',
      'hungary',
      'ukraine',
    ]),
    territory('austria', 'Austria', 'central-europe', 395, 372, [
      'switzerland',
      'germany',
      'czechoslovakia',
      'hungary',
      'yugoslavia',
      'italy',
    ]),
    territory('hungary', 'Hungary', 'central-europe', 478, 364, [
      'austria',
      'czechoslovakia',
      'ukraine',
      'romania',
      'yugoslavia',
    ]),
    territory('romania', 'Romania', 'central-europe', 578, 332, [
      'hungary',
      'ukraine',
      'bulgaria',
      'yugoslavia',
    ]),

    territory('italy', 'Italy', 'southern-europe', 378, 458, [
      'france',
      'switzerland',
      'austria',
      'yugoslavia',
      'greece',
    ]),
    territory('yugoslavia', 'Yugoslavia', 'southern-europe', 482, 438, [
      'austria',
      'hungary',
      'romania',
      'bulgaria',
      'greece',
      'italy',
    ]),
    territory('greece', 'Greece', 'southern-europe', 572, 482, [
      'italy',
      'yugoslavia',
      'bulgaria',
    ]),
    territory('bulgaria', 'Bulgaria', 'southern-europe', 578, 404, [
      'yugoslavia',
      'romania',
      'greece',
    ]),

    territory('baltic-states', 'Baltic States', 'eastern-europe', 594, 206, [
      'sweden',
      'finland',
      'western-russia',
      'belarus',
      'poland',
    ]),
    territory('belarus', 'Belarus', 'eastern-europe', 648, 282, [
      'baltic-states',
      'poland',
      'ukraine',
      'western-russia',
      'moscow',
    ]),
    territory('ukraine', 'Ukraine', 'eastern-europe', 710, 322, [
      'poland',
      'belarus',
      'czechoslovakia',
      'hungary',
      'romania',
      'western-russia',
      'moscow',
    ]),
    territory('western-russia', 'Western Russia', 'eastern-europe', 782, 218, [
      'finland',
      'baltic-states',
      'belarus',
      'ukraine',
      'moscow',
    ]),
    territory('moscow', 'Moscow', 'eastern-europe', 836, 304, [
      'belarus',
      'ukraine',
      'western-russia',
    ]),
  ],
};
