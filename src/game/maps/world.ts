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

export const worldMap: MapDefinition = {
  id: 'world',
  name: 'World',
  description: 'A classic 42-territory campaign across six continents.',
  width: 1080,
  height: 700,
  continents: [
    { id: 'north-america', name: 'North America', bonus: 5, color: '#60a5fa' },
    { id: 'south-america', name: 'South America', bonus: 2, color: '#34d399' },
    { id: 'europe', name: 'Europe', bonus: 5, color: '#a78bfa' },
    { id: 'africa', name: 'Africa', bonus: 3, color: '#fbbf24' },
    { id: 'asia', name: 'Asia', bonus: 7, color: '#f87171' },
    { id: 'oceania', name: 'Oceania', bonus: 2, color: '#22d3ee' },
  ],
  territories: [
    territory('alaska', 'Alaska', 'north-america', 66, 116, [
      'northwest-territory',
      'alberta',
      'kamchatka',
    ]),
    territory('northwest-territory', 'Northwest Territory', 'north-america', 122, 134, [
      'alaska',
      'alberta',
      'ontario',
      'greenland',
    ]),
    territory('greenland', 'Greenland', 'north-america', 388, 38, [
      'northwest-territory',
      'ontario',
      'quebec',
      'iceland',
    ]),
    territory('alberta', 'Alberta', 'north-america', 171, 174, [
      'alaska',
      'northwest-territory',
      'ontario',
      'western-us',
    ]),
    territory('ontario', 'Ontario', 'north-america', 246, 194, [
      'northwest-territory',
      'alberta',
      'quebec',
      'western-us',
      'eastern-us',
      'greenland',
    ]),
    territory('quebec', 'Quebec', 'north-america', 301, 187, [
      'greenland',
      'ontario',
      'eastern-us',
    ]),
    territory('western-us', 'Western United States', 'north-america', 186, 242, [
      'alberta',
      'ontario',
      'eastern-us',
      'central-america',
    ]),
    territory('eastern-us', 'Eastern United States', 'north-america', 264, 250, [
      'ontario',
      'quebec',
      'western-us',
      'central-america',
    ]),
    territory('central-america', 'Central America', 'north-america', 204, 314, [
      'western-us',
      'eastern-us',
      'venezuela',
    ]),

    territory('venezuela', 'Venezuela', 'south-america', 306, 396, [
      'central-america',
      'peru',
      'brazil',
    ]),
    territory('peru', 'Peru', 'south-america', 319, 493, ['venezuela', 'brazil', 'argentina']),
    territory('brazil', 'Brazil', 'south-america', 361, 459, [
      'venezuela',
      'peru',
      'argentina',
      'north-africa',
    ]),
    territory('argentina', 'Argentina', 'south-america', 324, 533, ['peru', 'brazil']),

    territory('iceland', 'Iceland', 'europe', 433, 103, [
      'greenland',
      'great-britain',
      'scandinavia',
    ]),
    territory('scandinavia', 'Scandinavia', 'europe', 539, 106, [
      'iceland',
      'great-britain',
      'northern-europe',
      'ukraine',
    ]),
    territory('great-britain', 'Great Britain', 'europe', 469, 174, [
      'iceland',
      'scandinavia',
      'northern-europe',
      'western-europe',
    ]),
    territory('northern-europe', 'Northern Europe', 'europe', 553, 190, [
      'scandinavia',
      'great-britain',
      'western-europe',
      'southern-europe',
      'ukraine',
    ]),
    territory('western-europe', 'Western Europe', 'europe', 485, 217, [
      'great-britain',
      'northern-europe',
      'southern-europe',
      'north-africa',
    ]),
    territory('southern-europe', 'Southern Europe', 'europe', 595, 246, [
      'northern-europe',
      'western-europe',
      'ukraine',
      'egypt',
      'north-africa',
    ]),
    territory('ukraine', 'Ukraine', 'europe', 652, 164, [
      'scandinavia',
      'northern-europe',
      'southern-europe',
      'ural',
      'afghanistan',
      'middle-east',
    ]),

    territory('north-africa', 'North Africa', 'africa', 505, 375, [
      'western-europe',
      'southern-europe',
      'egypt',
      'east-africa',
      'congo',
      'brazil',
    ]),
    territory('egypt', 'Egypt', 'africa', 594, 345, [
      'southern-europe',
      'north-africa',
      'east-africa',
      'middle-east',
    ]),
    territory('east-africa', 'East Africa', 'africa', 612, 390, [
      'egypt',
      'north-africa',
      'congo',
      'south-africa',
      'madagascar',
      'middle-east',
    ]),
    territory('congo', 'Congo', 'africa', 565, 423, [
      'north-africa',
      'east-africa',
      'south-africa',
    ]),
    territory('south-africa', 'South Africa', 'africa', 574, 524, [
      'congo',
      'east-africa',
      'madagascar',
    ]),
    territory('madagascar', 'Madagascar', 'africa', 647, 498, ['east-africa', 'south-africa']),

    territory('ural', 'Ural', 'asia', 739, 141, ['ukraine', 'siberia', 'afghanistan', 'china']),
    territory('siberia', 'Siberia', 'asia', 792, 87, [
      'ural',
      'yakutsk',
      'irkutsk',
      'mongolia',
      'china',
    ]),
    territory('yakutsk', 'Yakutsk', 'asia', 880, 114, ['siberia', 'kamchatka', 'irkutsk']),
    territory('kamchatka', 'Kamchatka', 'asia', 1006, 118, [
      'yakutsk',
      'irkutsk',
      'mongolia',
      'japan',
      'alaska',
    ]),
    territory('irkutsk', 'Irkutsk', 'asia', 832, 166, [
      'siberia',
      'yakutsk',
      'kamchatka',
      'mongolia',
    ]),
    territory('mongolia', 'Mongolia', 'asia', 837, 225, [
      'siberia',
      'irkutsk',
      'kamchatka',
      'japan',
      'china',
    ]),
    territory('japan', 'Japan', 'asia', 916, 271, ['kamchatka', 'mongolia']),
    territory('afghanistan', 'Afghanistan', 'asia', 732, 207, [
      'ukraine',
      'ural',
      'china',
      'india',
      'middle-east',
    ]),
    territory('china', 'China', 'asia', 833, 290, [
      'ural',
      'siberia',
      'mongolia',
      'afghanistan',
      'india',
      'siam',
    ]),
    territory('middle-east', 'Middle East', 'asia', 661, 282, [
      'ukraine',
      'afghanistan',
      'india',
      'egypt',
      'east-africa',
    ]),
    territory('india', 'India', 'asia', 747, 325, [
      'middle-east',
      'afghanistan',
      'china',
      'siam',
    ]),
    territory('siam', 'Siam', 'asia', 811, 348, ['india', 'china', 'indonesia']),

    territory('indonesia', 'Indonesia', 'oceania', 842, 424, [
      'siam',
      'new-guinea',
      'western-australia',
    ]),
    territory('new-guinea', 'New Guinea', 'oceania', 928, 448, [
      'indonesia',
      'western-australia',
      'eastern-australia',
    ]),
    territory('western-australia', 'Western Australia', 'oceania', 882, 534, [
      'indonesia',
      'new-guinea',
      'eastern-australia',
    ]),
    territory('eastern-australia', 'Eastern Australia', 'oceania', 942, 544, [
      'new-guinea',
      'western-australia',
    ]),
  ],
};
