// Datos del juego: rarezas, objetos y enemigos.
// Cambiar estos valores es la forma más fácil de ajustar el equilibrio del juego.
'use strict';

const RARITIES = [
  { name: 'Común',      color: '#c9c9c9', mult: 1.0,  bonuses: 0, weight: 60 },
  { name: 'Poco común', color: '#5fd35f', mult: 1.2,  bonuses: 1, weight: 25 },
  { name: 'Raro',       color: '#4f9dff', mult: 1.45, bonuses: 2, weight: 10 },
  { name: 'Épico',      color: '#b45cff', mult: 1.75, bonuses: 3, weight: 4 },
  { name: 'Legendario', color: '#ffa630', mult: 2.2,  bonuses: 4, weight: 1 },
];

const SLOTS = { arma: 'Arma', armadura: 'Armadura', casco: 'Casco', anillo: 'Anillo' };
const SLOT_ICONS = { arma: '⚔', armadura: '🛡', casco: '⛑', anillo: '💍' };

// g: género gramatical del nombre ('m' o 'f') para concordar los adjetivos.
const ITEM_BASES = {
  arma: [
    { name: 'Espada', g: 'f', atk: 4 },
    { name: 'Hacha', g: 'f', atk: 5 },
    { name: 'Daga', g: 'f', atk: 3 },
    { name: 'Maza', g: 'f', atk: 5 },
    { name: 'Lanza', g: 'f', atk: 4 },
  ],
  armadura: [
    { name: 'Túnica', g: 'f', def: 2 },
    { name: 'Cota de malla', g: 'f', def: 3 },
    { name: 'Peto', g: 'm', def: 4 },
  ],
  casco: [
    { name: 'Capucha', g: 'f', def: 1 },
    { name: 'Yelmo', g: 'm', def: 2 },
  ],
  anillo: [
    { name: 'Anillo', g: 'm' },
    { name: 'Sortija', g: 'f' },
  ],
};

// Adjetivos por rareza: [masculino, femenino].
const RARITY_ADJ = [
  null,
  [['Pulido', 'Pulida'], ['Firme', 'Firme'], ['Robusto', 'Robusta']],
  [['Rúnico', 'Rúnica'], ['Templado', 'Templada'], ['Brillante', 'Brillante']],
  [['Ancestral', 'Ancestral'], ['Arcano', 'Arcana'], ['Sombrío', 'Sombría']],
  null,
];
const LEGENDARY_SUFFIX = ['del Dragón', 'de los Reyes', 'del Alba', 'del Titán', 'de la Tormenta'];

const STAT_NAMES = { fue: 'Fuerza', def: 'Defensa', vit: 'Vitalidad', agi: 'Agilidad' };
const STAT_DESC = {
  fue: '+2 de ataque por punto',
  def: 'Reduce el daño que recibes',
  vit: '+12 de vida máxima por punto',
  agi: 'Más velocidad de ataque, críticos y movimiento',
};

// tier: nivel de zona a partir del cual aparece el enemigo. mini: título de su versión mini jefe.
const ENEMY_TYPES = [
  { id: 'slime',    name: 'Slime',      shape: 'slime', color: '#6ccf4f', tier: 1,  hp: 22,  atk: 4,  speed: 55,  xp: 6,  size: 12, aggro: 200, mini: 'Rey' },
  { id: 'bat',      name: 'Murciélago', shape: 'bat',   color: '#8a5cc9', tier: 2,  hp: 15,  atk: 4,  speed: 115, xp: 7,  size: 10, aggro: 260, mini: 'Vampiro' },
  { id: 'wolf',     name: 'Lobo',       shape: 'wolf',  color: '#8d8d96', tier: 3,  hp: 38,  atk: 7,  speed: 100, xp: 11, size: 13, aggro: 280, mini: 'Alfa' },
  { id: 'skeleton', name: 'Esqueleto',  shape: 'skel',  color: '#e8e4d4', tier: 4,  hp: 60,  atk: 10, speed: 70,  xp: 16, size: 12, aggro: 260, mini: 'Capitán' },
  { id: 'orc',      name: 'Orco',       shape: 'orc',   color: '#6f8f3a', tier: 6,  hp: 100, atk: 15, speed: 68,  xp: 26, size: 15, aggro: 260, mini: 'Caudillo' },
  { id: 'golem',    name: 'Gólem',      shape: 'golem', color: '#7d7a72', tier: 8,  hp: 200, atk: 22, speed: 45,  xp: 45, size: 18, aggro: 220, mini: 'Antiguo' },
  { id: 'wraith',   name: 'Espectro',   shape: 'wraith', color: '#7fd6ff', tier: 11, hp: 150, atk: 24, speed: 90, xp: 55, size: 13, aggro: 300, mini: 'Errante' },
  { id: 'demon',    name: 'Demonio',    shape: 'demon', color: '#c8382f', tier: 15, hp: 280, atk: 32, speed: 80,  xp: 80, size: 17, aggro: 280, mini: 'Mayor' },
];

// Jefes: cada uno espera al final de uno de los cuatro caminos que salen de la aldea.
// dist: distancia a la aldea en casillas; dir: dirección del camino.
// Habilidades: slam (golpe en área con aviso), ring (anillo de proyectiles),
// charge (embestida), summon (invoca esbirros).
const BOSSES = [
  { id: 'morbida', name: 'Mórbida, la Reina Slime',    shape: 'slime', color: '#d45fc4', dist: 70,  dir: [0, -1], size: 40, hp: 70,  atk: 9,  speed: 60,  xp: 40, abilities: ['slam', 'summon', 'slam'], summon: 'slime' },
  { id: 'ferox',   name: 'Ferox, el Lobo Sombrío',     shape: 'wolf',  color: '#4a4458', dist: 105, dir: [1, 0],  size: 34, hp: 75,  atk: 11, speed: 115, xp: 45, abilities: ['charge', 'slam', 'summon'], summon: 'wolf' },
  { id: 'osric',   name: 'Osric, el Rey Esqueleto',    shape: 'skel',  color: '#f2ecd0', dist: 140, dir: [0, 1],  size: 32, hp: 80,  atk: 12, speed: 75,  xp: 50, abilities: ['ring', 'summon', 'slam'], summon: 'skeleton' },
  { id: 'gragmor', name: 'Gragmor, el Coloso de Piedra', shape: 'golem', color: '#6b665c', dist: 170, dir: [-1, 0], size: 46, hp: 100, atk: 14, speed: 50, xp: 60, abilities: ['slam', 'ring', 'charge'] },
];
