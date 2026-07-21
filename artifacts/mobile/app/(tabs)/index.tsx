// Sugar Blitz — Match-3 with Level System
// Rocket · Bomb · Lightning · Rainbow · Ice · Boxes · 50 Levels

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  Dimensions, Animated, StatusBar, Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Polygon, Path, Rect, Ellipse } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';

// ═══════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════

const GRID       = 8;
const TYPES      = 6;
const EXPLODE_MS = 440;
const DROP_MS    = 180;
const SAVE_KEY   = 'sugar_blitz_progress_v2';

const ROCKET_H  = 10;
const ROCKET_V  = 20;
const BOMB      = 30;
const LIGHTNING = 40;
const RAINBOW   = 50;
const BOX_CELL  = -2;   // sentinel value for box obstacles

const { width: SW } = Dimensions.get('window');
const CELL     = Math.floor((SW - 32) / GRID);
const BOARD_PX = CELL * GRID;

const CANDY: [string, string, string][] = [
  ['#FF4B6E', '#FF8FAB', '#B31540'],
  ['#FF8C00', '#FFB347', '#B35F00'],
  ['#FFD700', '#FFE880', '#B09200'],
  ['#2ECC71', '#82E0AA', '#1A8A46'],
  ['#3498DB', '#85C1E9', '#1A5F96'],
  ['#9B59B6', '#C39BD3', '#6C3483'],
];

const CANDY_NAMES = ['Pink', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple'];

const WORLD_COLORS: string[] = [
  '#2ECC71', // World 1 – Sweet Start
  '#3498DB', // World 2 – Icy Treats
  '#E67E22', // World 3 – Box Breakers
  '#9B59B6', // World 4 – Sugar Rush
  '#E91E63', // World 5 – Candy Kingdom
];

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

type Board     = number[][];
type ModBoard  = number[][];  // 0=none 1=ice1 2=ice2 3=box
type Screen    = 'menu' | 'levelmap' | 'playing' | 'paused' | 'settings' | 'gameover' | 'levelcomplete';
type CandyKind = 'normal' | 'rocket_h' | 'rocket_v' | 'bomb' | 'lightning' | 'rainbow';

type Objective =
  | { type: 'score';   target: number }
  | { type: 'collect'; color: number; target: number }
  | { type: 'ice';     target: number }
  | { type: 'box';     target: number };

type LevelDef = {
  id: number;
  objectives: Objective[];
  moves: number;
  mods: Array<{ r: number; c: number; mod: number }>;
  starMoves: [number, number];  // [movesLeft for 2★, movesLeft for 3★]
  world: number;  // 1-5
};

type SaveData = {
  levelStars: number[];      // index = levelId-1, value = 0-3
  highestUnlocked: number;  // 1-based level id
};

type BeamAnim = { type: 'h' | 'v' | 'bomb' | 'cross' | 'rainbow'; r: number; c: number; color: string };
type ComboMsg = { id: string; text: string; color: string; y: Animated.Value; op: Animated.Value; sc: Animated.Value };
type Particle  = { id: string; x: Animated.Value; y: Animated.Value; op: Animated.Value; sc: Animated.Value; color: string; sz: number };

// ═══════════════════════════════════════════════════════════════
// LEVEL DEFINITIONS – 50 LEVELS
// ═══════════════════════════════════════════════════════════════

const LEVELS: LevelDef[] = [
  // ── World 1: Sweet Start (1-10) ── Score & Collect, no obstacles
  { id:1,  world:1, moves:20, starMoves:[8,14],  mods:[], objectives:[{type:'score',target:500}] },
  { id:2,  world:1, moves:20, starMoves:[7,13],  mods:[], objectives:[{type:'score',target:800}] },
  { id:3,  world:1, moves:22, starMoves:[8,14],  mods:[], objectives:[{type:'collect',color:0,target:10}] },
  { id:4,  world:1, moves:20, starMoves:[7,12],  mods:[], objectives:[{type:'collect',color:2,target:12}] },
  { id:5,  world:1, moves:22, starMoves:[7,13],  mods:[], objectives:[{type:'score',target:1200}] },
  { id:6,  world:1, moves:22, starMoves:[8,14],  mods:[], objectives:[{type:'collect',color:1,target:15}] },
  { id:7,  world:1, moves:24, starMoves:[9,15],  mods:[], objectives:[{type:'collect',color:5,target:12},{type:'collect',color:4,target:10}] },
  { id:8,  world:1, moves:24, starMoves:[9,15],  mods:[], objectives:[{type:'score',target:2000}] },
  { id:9,  world:1, moves:26, starMoves:[10,16], mods:[], objectives:[{type:'score',target:2500},{type:'collect',color:3,target:10}] },
  { id:10, world:1, moves:26, starMoves:[10,16], mods:[], objectives:[{type:'collect',color:0,target:15},{type:'collect',color:3,target:15}] },

  // ── World 2: Icy Treats (11-20) ── Ice obstacles
  { id:11, world:2, moves:20, starMoves:[8,13], objectives:[{type:'ice',target:5}],
    mods:[{r:3,c:2,mod:1},{r:3,c:3,mod:1},{r:3,c:4,mod:1},{r:4,c:2,mod:1},{r:4,c:5,mod:1}] },
  { id:12, world:2, moves:22, starMoves:[8,14], objectives:[{type:'ice',target:8},{type:'score',target:500}],
    mods:[{r:2,c:1,mod:1},{r:2,c:3,mod:1},{r:2,c:5,mod:1},{r:2,c:6,mod:1},{r:5,c:1,mod:1},{r:5,c:4,mod:1},{r:5,c:6,mod:1},{r:6,c:3,mod:1}] },
  { id:13, world:2, moves:22, starMoves:[8,13], objectives:[{type:'collect',color:0,target:10},{type:'ice',target:6}],
    mods:[{r:1,c:2,mod:1},{r:1,c:5,mod:1},{r:4,c:1,mod:1},{r:4,c:4,mod:1},{r:6,c:2,mod:1},{r:6,c:5,mod:1}] },
  { id:14, world:2, moves:24, starMoves:[8,14], objectives:[{type:'ice',target:10}],
    mods:[{r:2,c:0,mod:2},{r:2,c:2,mod:2},{r:2,c:4,mod:2},{r:2,c:6,mod:2},{r:2,c:7,mod:2},{r:5,c:1,mod:1},{r:5,c:3,mod:1},{r:5,c:5,mod:1},{r:5,c:6,mod:1},{r:5,c:7,mod:1}] },
  { id:15, world:2, moves:24, starMoves:[9,14], objectives:[{type:'score',target:1500},{type:'ice',target:8}],
    mods:[{r:1,c:1,mod:2},{r:1,c:6,mod:2},{r:3,c:0,mod:1},{r:3,c:3,mod:1},{r:3,c:7,mod:1},{r:6,c:2,mod:1},{r:6,c:4,mod:1},{r:6,c:6,mod:1}] },
  { id:16, world:2, moves:24, starMoves:[9,15], objectives:[{type:'collect',color:3,target:15},{type:'ice',target:5}],
    mods:[{r:0,c:3,mod:2},{r:0,c:4,mod:2},{r:7,c:3,mod:1},{r:7,c:4,mod:1},{r:7,c:5,mod:1}] },
  { id:17, world:2, moves:26, starMoves:[9,15], objectives:[{type:'ice',target:12}],
    mods:[{r:0,c:0,mod:2},{r:0,c:2,mod:2},{r:0,c:4,mod:2},{r:0,c:6,mod:2},{r:3,c:1,mod:1},{r:3,c:3,mod:1},{r:3,c:5,mod:1},{r:3,c:7,mod:1},{r:6,c:0,mod:2},{r:6,c:2,mod:2},{r:6,c:4,mod:2},{r:6,c:6,mod:2}] },
  { id:18, world:2, moves:26, starMoves:[10,16], objectives:[{type:'score',target:2000},{type:'ice',target:8}],
    mods:[{r:1,c:2,mod:2},{r:1,c:5,mod:2},{r:3,c:0,mod:1},{r:3,c:3,mod:1},{r:3,c:6,mod:1},{r:5,c:2,mod:2},{r:5,c:5,mod:2},{r:7,c:3,mod:1}] },
  { id:19, world:2, moves:26, starMoves:[9,15], objectives:[{type:'collect',color:4,target:15},{type:'collect',color:2,target:10},{type:'ice',target:5}],
    mods:[{r:2,c:2,mod:1},{r:2,c:4,mod:1},{r:2,c:6,mod:1},{r:5,c:1,mod:2},{r:5,c:5,mod:2}] },
  { id:20, world:2, moves:28, starMoves:[10,16], objectives:[{type:'score',target:3000},{type:'ice',target:10}],
    mods:[{r:0,c:1,mod:2},{r:0,c:3,mod:2},{r:0,c:5,mod:2},{r:2,c:0,mod:1},{r:2,c:2,mod:1},{r:2,c:4,mod:1},{r:2,c:6,mod:1},{r:5,c:1,mod:2},{r:5,c:3,mod:2},{r:5,c:5,mod:2}] },

  // ── World 3: Box Breakers (21-30) ── Box obstacles
  { id:21, world:3, moves:20, starMoves:[7,12], objectives:[{type:'box',target:5}],
    mods:[{r:2,c:1,mod:3},{r:2,c:3,mod:3},{r:2,c:5,mod:3},{r:5,c:2,mod:3},{r:5,c:5,mod:3}] },
  { id:22, world:3, moves:22, starMoves:[8,13], objectives:[{type:'box',target:6},{type:'score',target:800}],
    mods:[{r:1,c:2,mod:3},{r:1,c:5,mod:3},{r:4,c:0,mod:3},{r:4,c:3,mod:3},{r:4,c:7,mod:3},{r:6,c:4,mod:3}] },
  { id:23, world:3, moves:22, starMoves:[8,14], objectives:[{type:'collect',color:1,target:12},{type:'box',target:5}],
    mods:[{r:0,c:3,mod:3},{r:3,c:0,mod:3},{r:3,c:7,mod:3},{r:6,c:3,mod:3},{r:7,c:6,mod:3}] },
  { id:24, world:3, moves:24, starMoves:[9,14], objectives:[{type:'box',target:8}],
    mods:[{r:1,c:1,mod:3},{r:1,c:3,mod:3},{r:1,c:5,mod:3},{r:4,c:0,mod:3},{r:4,c:2,mod:3},{r:4,c:6,mod:3},{r:6,c:2,mod:3},{r:6,c:5,mod:3}] },
  { id:25, world:3, moves:24, starMoves:[9,15], objectives:[{type:'score',target:2000},{type:'box',target:6}],
    mods:[{r:2,c:2,mod:3},{r:2,c:5,mod:3},{r:5,c:1,mod:3},{r:5,c:3,mod:3},{r:5,c:6,mod:3},{r:7,c:4,mod:3}] },
  { id:26, world:3, moves:26, starMoves:[9,15], objectives:[{type:'box',target:10}],
    mods:[{r:0,c:2,mod:3},{r:0,c:5,mod:3},{r:2,c:0,mod:3},{r:2,c:3,mod:3},{r:2,c:7,mod:3},{r:4,c:2,mod:3},{r:4,c:4,mod:3},{r:4,c:6,mod:3},{r:6,c:1,mod:3},{r:6,c:5,mod:3}] },
  { id:27, world:3, moves:26, starMoves:[10,16], objectives:[{type:'collect',color:5,target:18},{type:'box',target:5}],
    mods:[{r:1,c:0,mod:3},{r:3,c:4,mod:3},{r:5,c:7,mod:3},{r:6,c:2,mod:3},{r:7,c:5,mod:3}] },
  { id:28, world:3, moves:28, starMoves:[10,16], objectives:[{type:'score',target:2500},{type:'box',target:8}],
    mods:[{r:1,c:2,mod:3},{r:1,c:5,mod:3},{r:3,c:1,mod:3},{r:3,c:4,mod:3},{r:3,c:6,mod:3},{r:5,c:0,mod:3},{r:5,c:3,mod:3},{r:5,c:7,mod:3}] },
  { id:29, world:3, moves:28, starMoves:[10,16], objectives:[{type:'ice',target:8},{type:'box',target:6}],
    mods:[{r:0,c:0,mod:2},{r:0,c:7,mod:2},{r:2,c:2,mod:1},{r:2,c:5,mod:1},{r:4,c:1,mod:3},{r:4,c:3,mod:3},{r:4,c:5,mod:3},{r:6,c:0,mod:2},{r:6,c:7,mod:2},{r:7,c:4,mod:3},{r:7,c:6,mod:3},{r:1,c:2,mod:1},{r:1,c:5,mod:1},{r:3,c:3,mod:3}] },
  { id:30, world:3, moves:30, starMoves:[10,18], objectives:[{type:'score',target:3500},{type:'ice',target:6},{type:'box',target:5}],
    mods:[{r:1,c:1,mod:2},{r:1,c:4,mod:2},{r:3,c:6,mod:1},{r:3,c:3,mod:1},{r:3,c:0,mod:1},{r:5,c:2,mod:3},{r:5,c:5,mod:3},{r:5,c:7,mod:3},{r:7,c:1,mod:3},{r:7,c:4,mod:3}] },

  // ── World 4: Sugar Rush (31-40) ── Mixed, harder
  { id:31, world:4, moves:28, starMoves:[10,16], mods:[], objectives:[{type:'score',target:4000}] },
  { id:32, world:4, moves:28, starMoves:[10,16], mods:[], objectives:[{type:'collect',color:0,target:20},{type:'collect',color:3,target:15}] },
  { id:33, world:4, moves:28, starMoves:[9,15], objectives:[{type:'ice',target:15}],
    mods:[{r:0,c:0,mod:2},{r:0,c:2,mod:2},{r:0,c:4,mod:2},{r:0,c:6,mod:2},{r:2,c:1,mod:2},{r:2,c:3,mod:2},{r:2,c:5,mod:2},{r:2,c:7,mod:2},{r:4,c:0,mod:1},{r:4,c:2,mod:1},{r:4,c:4,mod:1},{r:4,c:6,mod:1},{r:6,c:1,mod:1},{r:6,c:3,mod:1},{r:6,c:5,mod:1}] },
  { id:34, world:4, moves:28, starMoves:[9,15], objectives:[{type:'box',target:12}],
    mods:[{r:0,c:1,mod:3},{r:0,c:4,mod:3},{r:0,c:6,mod:3},{r:2,c:0,mod:3},{r:2,c:3,mod:3},{r:2,c:5,mod:3},{r:2,c:7,mod:3},{r:5,c:1,mod:3},{r:5,c:4,mod:3},{r:5,c:6,mod:3},{r:7,c:2,mod:3},{r:7,c:5,mod:3}] },
  { id:35, world:4, moves:30, starMoves:[10,17], objectives:[{type:'score',target:3500},{type:'ice',target:10},{type:'box',target:5}],
    mods:[{r:1,c:1,mod:2},{r:1,c:3,mod:2},{r:1,c:5,mod:2},{r:3,c:0,mod:1},{r:3,c:2,mod:1},{r:3,c:6,mod:1},{r:5,c:2,mod:3},{r:5,c:4,mod:3},{r:5,c:6,mod:3},{r:7,c:1,mod:3},{r:7,c:5,mod:3}] },
  { id:36, world:4, moves:28, starMoves:[10,16], objectives:[{type:'collect',color:2,target:20},{type:'ice',target:8}],
    mods:[{r:0,c:2,mod:2},{r:0,c:5,mod:2},{r:2,c:1,mod:1},{r:2,c:4,mod:1},{r:2,c:7,mod:1},{r:5,c:0,mod:2},{r:5,c:3,mod:2},{r:5,c:6,mod:1}] },
  { id:37, world:4, moves:30, starMoves:[11,17], objectives:[{type:'score',target:4500},{type:'box',target:8}],
    mods:[{r:1,c:2,mod:3},{r:1,c:5,mod:3},{r:3,c:0,mod:3},{r:3,c:3,mod:3},{r:3,c:7,mod:3},{r:6,c:2,mod:3},{r:6,c:4,mod:3},{r:6,c:6,mod:3}] },
  { id:38, world:4, moves:32, starMoves:[11,18], objectives:[{type:'ice',target:12},{type:'box',target:8},{type:'score',target:2000}],
    mods:[{r:0,c:0,mod:2},{r:0,c:3,mod:2},{r:0,c:6,mod:2},{r:2,c:2,mod:1},{r:2,c:5,mod:1},{r:4,c:1,mod:3},{r:4,c:4,mod:3},{r:4,c:6,mod:3},{r:6,c:0,mod:2},{r:6,c:3,mod:2},{r:6,c:5,mod:2},{r:7,c:2,mod:3},{r:7,c:5,mod:3},{r:3,c:0,mod:1},{r:3,c:7,mod:1},{r:5,c:3,mod:3},{r:1,c:1,mod:1},{r:1,c:7,mod:1},{r:5,c:7,mod:3},{r:7,c:7,mod:3}] },
  { id:39, world:4, moves:30, starMoves:[10,16], mods:[], objectives:[{type:'collect',color:0,target:15},{type:'collect',color:1,target:15},{type:'collect',color:2,target:15}] },
  { id:40, world:4, moves:32, starMoves:[12,18], objectives:[{type:'score',target:5000},{type:'ice',target:8},{type:'box',target:6}],
    mods:[{r:0,c:2,mod:2},{r:0,c:5,mod:2},{r:2,c:0,mod:2},{r:2,c:7,mod:2},{r:4,c:3,mod:3},{r:4,c:4,mod:3},{r:6,c:1,mod:2},{r:6,c:6,mod:2},{r:3,c:2,mod:1},{r:3,c:5,mod:1},{r:5,c:2,mod:3},{r:5,c:5,mod:3},{r:7,c:0,mod:1},{r:7,c:7,mod:1}] },

  // ── World 5: Candy Kingdom (41-50) ── Expert
  { id:41, world:5, moves:32, starMoves:[12,18], mods:[], objectives:[{type:'score',target:6000}] },
  { id:42, world:5, moves:30, starMoves:[10,16], objectives:[{type:'ice',target:20}],
    mods:[{r:0,c:0,mod:2},{r:0,c:1,mod:2},{r:0,c:2,mod:2},{r:0,c:5,mod:2},{r:0,c:6,mod:2},{r:0,c:7,mod:2},{r:2,c:0,mod:2},{r:2,c:2,mod:2},{r:2,c:5,mod:2},{r:2,c:7,mod:2},{r:4,c:1,mod:2},{r:4,c:3,mod:2},{r:4,c:4,mod:2},{r:4,c:6,mod:2},{r:6,c:0,mod:2},{r:6,c:2,mod:2},{r:6,c:5,mod:2},{r:6,c:7,mod:2},{r:7,c:1,mod:2},{r:7,c:6,mod:2}] },
  { id:43, world:5, moves:30, starMoves:[9,15], objectives:[{type:'box',target:15}],
    mods:[{r:0,c:0,mod:3},{r:0,c:3,mod:3},{r:0,c:5,mod:3},{r:2,c:1,mod:3},{r:2,c:4,mod:3},{r:2,c:7,mod:3},{r:4,c:0,mod:3},{r:4,c:2,mod:3},{r:4,c:5,mod:3},{r:4,c:7,mod:3},{r:5,c:3,mod:3},{r:6,c:1,mod:3},{r:6,c:4,mod:3},{r:6,c:6,mod:3},{r:7,c:2,mod:3}] },
  { id:44, world:5, moves:30, starMoves:[10,16], mods:[], objectives:[{type:'collect',color:4,target:20},{type:'collect',color:5,target:20},{type:'score',target:2000}] },
  { id:45, world:5, moves:32, starMoves:[12,18], objectives:[{type:'score',target:4500},{type:'ice',target:12},{type:'box',target:8}],
    mods:[{r:0,c:1,mod:2},{r:0,c:4,mod:2},{r:0,c:7,mod:2},{r:2,c:2,mod:2},{r:2,c:6,mod:2},{r:4,c:0,mod:3},{r:4,c:3,mod:3},{r:4,c:5,mod:3},{r:4,c:7,mod:3},{r:5,c:1,mod:2},{r:5,c:4,mod:2},{r:6,c:2,mod:3},{r:6,c:5,mod:3},{r:6,c:7,mod:3},{r:7,c:0,mod:2},{r:7,c:3,mod:2},{r:7,c:6,mod:2},{r:3,c:1,mod:2},{r:1,c:0,mod:1},{r:1,c:7,mod:1}] },
  { id:46, world:5, moves:34, starMoves:[12,20], objectives:[{type:'score',target:7000},{type:'ice',target:10}],
    mods:[{r:1,c:1,mod:2},{r:1,c:3,mod:2},{r:1,c:5,mod:2},{r:1,c:7,mod:2},{r:4,c:0,mod:2},{r:4,c:2,mod:2},{r:4,c:4,mod:2},{r:4,c:6,mod:2},{r:7,c:1,mod:2},{r:7,c:5,mod:2}] },
  { id:47, world:5, moves:34, starMoves:[12,18], objectives:[{type:'collect',color:0,target:15},{type:'collect',color:1,target:15},{type:'collect',color:2,target:15},{type:'ice',target:6}],
    mods:[{r:1,c:2,mod:2},{r:1,c:5,mod:2},{r:4,c:1,mod:2},{r:4,c:4,mod:2},{r:4,c:7,mod:2},{r:6,c:3,mod:2}] },
  { id:48, world:5, moves:32, starMoves:[10,16], objectives:[{type:'box',target:18}],
    mods:[{r:0,c:0,mod:3},{r:0,c:2,mod:3},{r:0,c:4,mod:3},{r:0,c:6,mod:3},{r:2,c:1,mod:3},{r:2,c:3,mod:3},{r:2,c:5,mod:3},{r:2,c:7,mod:3},{r:4,c:0,mod:3},{r:4,c:2,mod:3},{r:4,c:4,mod:3},{r:4,c:6,mod:3},{r:6,c:1,mod:3},{r:6,c:3,mod:3},{r:6,c:5,mod:3},{r:6,c:7,mod:3},{r:7,c:0,mod:3},{r:7,c:4,mod:3}] },
  { id:49, world:5, moves:36, starMoves:[12,20], objectives:[{type:'score',target:8000},{type:'ice',target:10},{type:'box',target:10},{type:'collect',color:3,target:15}],
    mods:[{r:0,c:0,mod:2},{r:0,c:3,mod:2},{r:0,c:5,mod:2},{r:2,c:2,mod:2},{r:2,c:6,mod:2},{r:4,c:1,mod:3},{r:4,c:4,mod:3},{r:4,c:6,mod:3},{r:5,c:2,mod:2},{r:5,c:5,mod:2},{r:6,c:0,mod:3},{r:6,c:3,mod:3},{r:6,c:7,mod:3},{r:7,c:1,mod:2},{r:7,c:4,mod:2},{r:3,c:0,mod:2},{r:3,c:7,mod:2},{r:1,c:1,mod:3},{r:1,c:6,mod:3},{r:7,c:6,mod:3}] },
  { id:50, world:5, moves:36, starMoves:[12,20], objectives:[{type:'score',target:10000},{type:'ice',target:15},{type:'box',target:10}],
    mods:[{r:0,c:0,mod:2},{r:0,c:2,mod:2},{r:0,c:5,mod:2},{r:0,c:7,mod:2},{r:1,c:1,mod:2},{r:1,c:4,mod:2},{r:1,c:6,mod:2},{r:2,c:0,mod:2},{r:2,c:3,mod:2},{r:2,c:7,mod:2},{r:3,c:5,mod:3},{r:3,c:2,mod:3},{r:4,c:0,mod:3},{r:4,c:4,mod:3},{r:4,c:7,mod:3},{r:5,c:2,mod:3},{r:5,c:5,mod:3},{r:5,c:6,mod:3},{r:6,c:1,mod:3},{r:6,c:3,mod:3},{r:6,c:6,mod:3},{r:7,c:0,mod:3},{r:7,c:4,mod:3},{r:7,c:7,mod:3},{r:3,c:0,mod:2}] },
];

// ═══════════════════════════════════════════════════════════════
// CANDY HELPERS
// ═══════════════════════════════════════════════════════════════

function candyColor(v: number): number {
  if (v >= RAINBOW)   return -1;
  if (v >= LIGHTNING) return v - LIGHTNING;
  if (v >= BOMB)      return v - BOMB;
  if (v >= ROCKET_V)  return v - ROCKET_V;
  if (v >= ROCKET_H)  return v - ROCKET_H;
  return v;
}
function candyKind(v: number): CandyKind {
  if (v >= RAINBOW)   return 'rainbow';
  if (v >= LIGHTNING) return 'lightning';
  if (v >= BOMB)      return 'bomb';
  if (v >= ROCKET_V)  return 'rocket_v';
  if (v >= ROCKET_H)  return 'rocket_h';
  return 'normal';
}
const isSpecial = (v: number) => v >= ROCKET_H;

// ═══════════════════════════════════════════════════════════════
// WEB AUDIO ENGINE
// ═══════════════════════════════════════════════════════════════

let _ctx: any = null;
function aCtx(): any {
  if (Platform.OS !== 'web') return null;
  try {
    if (!_ctx) { const AC = (window as any).AudioContext || (window as any).webkitAudioContext; if (AC) _ctx = new AC(); }
    if (_ctx?.state === 'suspended') _ctx.resume().catch(() => {});
    return _ctx;
  } catch { return null; }
}
function note(freq: number, type: OscillatorType, vol: number, dur: number, delay = 0) {
  const c = aCtx(); if (!c) return;
  try {
    const osc = c.createOscillator(), g = c.createGain();
    osc.connect(g); g.connect(c.destination);
    osc.type = type; osc.frequency.value = freq;
    const t = c.currentTime + delay;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.start(t); osc.stop(t + dur + 0.05);
  } catch {}
}
const Sfx = {
  select()  { note(1000, 'sine', 0.06, 0.05); },
  invalid() { note(200, 'sawtooth', 0.12, 0.08); note(160, 'sawtooth', 0.08, 0.08, 0.09); },
  swap()    { note(480, 'sine', 0.14, 0.1); },
  match(m: number) { const b = 370 + m * 45; note(b, 'sine', 0.2, 0.13); note(b * 1.26, 'sine', 0.1, 0.1, 0.07); },
  rocket()  { note(160, 'sawtooth', 0.1, 0.06); note(440, 'sine', 0.2, 0.2, 0.06); note(700, 'sine', 0.1, 0.14, 0.2); },
  bomb()    { note(48, 'square', 0.28, 0.4); note(96, 'sawtooth', 0.15, 0.28, 0.06); note(72, 'sine', 0.1, 0.45, 0.15); },
  lightning(){ note(70, 'sawtooth', 0.22, 0.12); note(1400, 'sine', 0.12, 0.3, 0.06); note(900, 'sine', 0.08, 0.35, 0.18); },
  rainbow() { [392, 494, 587, 698, 784, 880, 988].forEach((f, i) => note(f, 'sine', 0.15, 0.3, i * 0.065)); },
  combo(m: number) { [523, 659, 784, 1047, 1319, 1568].slice(0, Math.min(m, 6)).forEach((f, i) => note(f, 'sine', 0.18, 0.16, i * 0.09)); },
  star()    { [880, 1047, 1319, 1568].forEach((f, i) => note(f, 'sine', 0.14, 0.2, i * 0.08)); },
  levelComplete() { [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) => note(f, 'sine', 0.16, 0.25, i * 0.07)); },
  iceBreak(){ note(800, 'sine', 0.1, 0.1); note(400, 'sine', 0.06, 0.08, 0.08); },
  boxBreak(){ note(300, 'square', 0.15, 0.12); note(200, 'sawtooth', 0.08, 0.1, 0.1); },
  gameOver(){ [440, 392, 349, 330, 294, 261].forEach((f, i) => note(f, 'sine', 0.2, 0.38, i * 0.2)); },
};

function hapticFor(beamList: BeamAnim[], soundOn: boolean) {
  if (!soundOn) return;
  const kinds = beamList.map(b => b.type);
  if (kinds.includes('rainbow'))    { Sfx.rainbow();   Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {}); }
  else if (kinds.includes('cross')) { Sfx.lightning();  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {}); }
  else if (kinds.includes('bomb'))  { Sfx.bomb();       Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {}); }
  else if (kinds.includes('h') || kinds.includes('v')) { Sfx.rocket(); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); }
  else { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); }
}

// ═══════════════════════════════════════════════════════════════
// GAME LOGIC
// ═══════════════════════════════════════════════════════════════

function mkBoard(): Board {
  const b: Board = [];
  for (let r = 0; r < GRID; r++) {
    b[r] = [];
    for (let c = 0; c < GRID; c++) {
      let t: number;
      do { t = Math.floor(Math.random() * TYPES); }
      while ((c >= 2 && b[r][c-1] === t && b[r][c-2] === t) || (r >= 2 && b[r-1][c] === t && b[r-2][c] === t));
      b[r][c] = t;
    }
  }
  return b;
}

function mkBoardForLevel(level: LevelDef): { board: Board; modBoard: ModBoard } {
  const b = mkBoard();
  const mods: ModBoard = Array.from({ length: GRID }, () => new Array(GRID).fill(0));
  for (const { r, c, mod } of level.mods) {
    mods[r][c] = mod;
    if (mod === 3) b[r][c] = BOX_CELL;  // boxes are walls
  }
  return { board: b, modBoard: mods };
}

function findMatchesAndSpecials(b: Board): { toRemove: Set<string>; toCreate: Map<string, number> } {
  const toRemove = new Set<string>();
  const toCreate = new Map<string, number>();
  type Run = { r: number; c: number; len: number; dir: 'h'|'v'; color: number };
  const hRuns: Run[] = [], vRuns: Run[] = [];

  for (let r = 0; r < GRID; r++) {
    let c = 0;
    while (c < GRID) {
      const v = b[r][c];
      if (v < 0 || isSpecial(v)) { c++; continue; }
      let len = 1;
      while (c + len < GRID && b[r][c + len] === v) len++;
      if (len >= 3) hRuns.push({ r, c, len, dir: 'h', color: v });
      c += len;
    }
  }
  for (let col = 0; col < GRID; col++) {
    let r = 0;
    while (r < GRID) {
      const v = b[r][col];
      if (v < 0 || isSpecial(v)) { r++; continue; }
      let len = 1;
      while (r + len < GRID && b[r + len][col] === v) len++;
      if (len >= 3) vRuns.push({ r, c: col, len, dir: 'v', color: v });
      r += len;
    }
  }
  if (!hRuns.length && !vRuns.length) return { toRemove, toCreate };

  const hMap = new Map<string, Run>(), vMap = new Map<string, Run>();
  for (const run of hRuns) for (let i = 0; i < run.len; i++) { const k = `${run.r},${run.c+i}`; toRemove.add(k); hMap.set(k, run); }
  for (const run of vRuns) for (let i = 0; i < run.len; i++) { const k = `${run.r+i},${run.c}`; toRemove.add(k); vMap.set(k, run); }

  for (const key of toRemove) {
    if (hMap.has(key) && vMap.has(key)) {
      const [r, c] = key.split(',').map(Number);
      const hr = hMap.get(key)!, vr = vMap.get(key)!;
      toCreate.set(key, (hr.len >= 4 || vr.len >= 4) ? LIGHTNING + b[r][c] : BOMB + b[r][c]);
    }
  }
  for (const run of [...hRuns, ...vRuns]) {
    if (run.len >= 5) {
      const mid = Math.floor(run.len / 2);
      const pk = run.dir === 'h' ? `${run.r},${run.c+mid}` : `${run.r+mid},${run.c}`;
      if (!toCreate.has(pk)) toCreate.set(pk, RAINBOW);
    }
  }
  for (const run of [...hRuns, ...vRuns]) {
    if (run.len === 4) {
      const pk = run.dir === 'h' ? `${run.r},${run.c+1}` : `${run.r+1},${run.c}`;
      if (!toCreate.has(pk)) toCreate.set(pk, (run.dir === 'h' ? ROCKET_H : ROCKET_V) + run.color);
    }
  }
  return { toRemove, toCreate };
}

function expandSpecials(b: Board, initial: Set<string>, skip: Set<string> = new Set()): { toRemove: Set<string>; beamList: BeamAnim[] } {
  const toRemove = new Set<string>(initial);
  const beamList: BeamAnim[] = [];
  const activated = new Set<string>(skip);
  const queue = [...initial];

  while (queue.length) {
    const key = queue.shift()!;
    if (activated.has(key)) continue;
    activated.add(key);
    const [r, c] = key.split(',').map(Number);
    const v = b[r]?.[c] ?? -1;
    if (!isSpecial(v)) continue;

    const kind = candyKind(v), col = candyColor(v);
    const add = (r2: number, c2: number) => {
      if (r2 < 0 || r2 >= GRID || c2 < 0 || c2 >= GRID) return;
      const k = `${r2},${c2}`;
      if (!toRemove.has(k)) { toRemove.add(k); queue.push(k); }
    };

    switch (kind) {
      case 'rocket_h':  for (let cc = 0; cc < GRID; cc++) add(r, cc); beamList.push({ type:'h',    r, c, color: col>=0?CANDY[col][0]:'#FF8C00' }); break;
      case 'rocket_v':  for (let rr = 0; rr < GRID; rr++) add(rr, c); beamList.push({ type:'v',    r, c, color: col>=0?CANDY[col][0]:'#3498DB' }); break;
      case 'bomb':      for (let dr=-1;dr<=1;dr++) for (let dc=-1;dc<=1;dc++) add(r+dr,c+dc); beamList.push({ type:'bomb',  r, c, color: col>=0?CANDY[col][0]:'#FF4B6E' }); break;
      case 'lightning': for (let cc=0;cc<GRID;cc++) add(r,cc); for (let rr=0;rr<GRID;rr++) add(rr,c); beamList.push({ type:'cross', r, c, color:'#00E5FF' }); break;
      case 'rainbow': {
        const counts = new Array(TYPES).fill(0);
        for (let rr=0;rr<GRID;rr++) for (let cc=0;cc<GRID;cc++) { const cv = b[rr][cc]; if (cv>=0&&cv<TYPES) counts[cv]++; }
        const tc = counts.indexOf(Math.max(...counts));
        for (let rr=0;rr<GRID;rr++) for (let cc=0;cc<GRID;cc++) if (b[rr][cc]===tc) add(rr,cc);
        beamList.push({ type:'rainbow', r, c, color: CANDY[tc>=0?tc:0][0] });
        break;
      }
    }
  }
  return { toRemove, beamList };
}

function specialComboInitial(aVal: number, bVal: number, ar: number, ac: number, br: number, bc: number, board: Board): { initial: Set<string>; skip: Set<string> } {
  const aKind = candyKind(aVal), bKind = candyKind(bVal);
  const s = new Set<string>([`${ar},${ac}`,`${br},${bc}`]);
  const skip = new Set<string>();

  if (aKind === 'rainbow' && bKind === 'rainbow') { for (let r=0;r<GRID;r++) for (let c=0;c<GRID;c++) s.add(`${r},${c}`); skip.add(`${ar},${ac}`); skip.add(`${br},${bc}`); return { initial:s, skip }; }
  if (aKind === 'rainbow' || bKind === 'rainbow') {
    const other = aKind === 'rainbow' ? bVal : aVal;
    const tc = candyColor(other);
    const rk = aKind === 'rainbow' ? `${ar},${ac}` : `${br},${bc}`;
    skip.add(rk);
    if (tc >= 0) for (let r=0;r<GRID;r++) for (let c=0;c<GRID;c++) if (candyColor(board[r][c])===tc) s.add(`${r},${c}`);
    return { initial:s, skip };
  }
  if ((aKind==='rocket_h'&&bKind==='rocket_v')||(aKind==='rocket_v'&&bKind==='rocket_h')) {
    const hRow = aKind==='rocket_h'?ar:br, vCol = aKind==='rocket_v'?ac:bc;
    for (let c=0;c<GRID;c++) s.add(`${hRow},${c}`);
    for (let r=0;r<GRID;r++) s.add(`${r},${vCol}`);
    skip.add(`${ar},${ac}`); skip.add(`${br},${bc}`); return { initial:s, skip };
  }
  if (aKind==='bomb'&&bKind==='bomb') {
    const cr=Math.floor((ar+br)/2),cc=Math.floor((ac+bc)/2);
    for (let dr=-2;dr<=2;dr++) for (let dc=-2;dc<=2;dc++) { const r2=cr+dr,c2=cc+dc; if (r2>=0&&r2<GRID&&c2>=0&&c2<GRID) s.add(`${r2},${c2}`); }
    skip.add(`${ar},${ac}`); skip.add(`${br},${bc}`); return { initial:s, skip };
  }
  if (((aKind==='rocket_h'||aKind==='rocket_v')&&bKind==='bomb')||(aKind==='bomb'&&(bKind==='rocket_h'||bKind==='rocket_v'))) {
    const rk = aKind.startsWith('rocket')?aKind:bKind;
    const rr = aKind.startsWith('rocket')?ar:br, rc = aKind.startsWith('rocket')?ac:bc;
    if (rk==='rocket_h') { for (let dr=-1;dr<=1;dr++) { const r2=rr+dr; if (r2>=0&&r2<GRID) for (let c=0;c<GRID;c++) s.add(`${r2},${c}`); } }
    else { for (let dc=-1;dc<=1;dc++) { const c2=rc+dc; if (c2>=0&&c2<GRID) for (let r=0;r<GRID;r++) s.add(`${r},${c2}`); } }
    skip.add(`${ar},${ac}`); skip.add(`${br},${bc}`); return { initial:s, skip };
  }
  if (aKind==='lightning'||bKind==='lightning') {
    const lr=aKind==='lightning'?ar:br, lc=aKind==='lightning'?ac:bc;
    const or2=aKind==='lightning'?br:ar, oc2=aKind==='lightning'?bc:ac;
    for (let c=0;c<GRID;c++) { s.add(`${lr},${c}`); s.add(`${or2},${c}`); }
    for (let r=0;r<GRID;r++) { s.add(`${r},${lc}`); s.add(`${r},${oc2}`); }
    skip.add(`${ar},${ac}`); skip.add(`${br},${bc}`); return { initial:s, skip };
  }
  return { initial:s, skip };
}

// Modified removeAndDrop that handles ice, boxes, and objective tracking
function removeAndDropWithMods(
  b: Board,
  mods: ModBoard,
  matches: Set<string>,
  toCreate: Map<string, number>,
): { board: Board; modBoard: ModBoard; newKeys: Set<string>; iceDestroyed: number; boxBroken: number; candyRemoved: number[] } {
  const nb = b.map(row => [...row]);
  const newMods = mods.map(row => [...row]);
  let iceDestroyed = 0, boxBroken = 0;
  const candyRemoved = new Array(TYPES).fill(0);
  const brokenBoxes = new Set<string>();

  // Phase 1: Process all cells in the match set
  for (const key of matches) {
    const [r, c] = key.split(',').map(Number);
    if (r < 0 || r >= GRID || c < 0 || c >= GRID) continue;
    const m = newMods[r][c];
    const v = nb[r][c];

    if (m === 3) {
      // Box directly hit by special explosion
      newMods[r][c] = 0; nb[r][c] = -1; boxBroken++; brokenBoxes.add(key);
    } else if (v === BOX_CELL) {
      // Box with no mod entry (shouldn't happen, graceful fallback)
      nb[r][c] = -1;
    } else if (v >= 0) {
      const col = candyColor(v);
      if (col >= 0 && col < TYPES) candyRemoved[col]++;
      if (m === 1) { newMods[r][c] = 0; iceDestroyed++; }
      else if (m === 2) { newMods[r][c] = 1; }
      nb[r][c] = -1;
    }
  }

  // Phase 2: Adjacent box destruction from normal matches
  for (const key of matches) {
    const [r, c] = key.split(',').map(Number);
    for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
      const r2 = r+dr, c2 = c+dc;
      if (r2 < 0 || r2 >= GRID || c2 < 0 || c2 >= GRID) continue;
      const k2 = `${r2},${c2}`;
      if (newMods[r2][c2] === 3 && !brokenBoxes.has(k2)) {
        newMods[r2][c2] = 0; nb[r2][c2] = -1; boxBroken++; brokenBoxes.add(k2);
      }
    }
  }

  // Phase 3: Place special candy creations (skip box/blocked positions)
  for (const [key, val] of toCreate) {
    const [r, c] = key.split(',').map(Number);
    if (r >= 0 && r < GRID && c >= 0 && c < GRID && newMods[r][c] !== 3) nb[r][c] = val;
  }

  // Phase 4: Gravity with box-aware column segments
  const newKeys = new Set<string>();
  for (let c = 0; c < GRID; c++) {
    // Find all box rows in this column (after potential destruction)
    const boxRows: number[] = [];
    for (let r = 0; r < GRID; r++) {
      if (nb[r][c] === BOX_CELL || newMods[r][c] === 3) boxRows.push(r);
    }

    // Process each segment between boxes (bottom to top)
    let segBottom = GRID - 1;
    for (let bi = boxRows.length - 1; bi >= -1; bi--) {
      const boxRow = bi >= 0 ? boxRows[bi] : -1;
      const segTop = boxRow + 1;
      if (segTop > segBottom) { segBottom = boxRow - 1; continue; }

      // Pack non-empty cells down within [segTop..segBottom]
      let wr = segBottom;
      for (let r = segBottom; r >= segTop; r--) {
        if (nb[r][c] >= 0) { // candy or special
          if (wr !== r) { nb[wr][c] = nb[r][c]; nb[r][c] = -1; }
          wr--;
        }
      }
      while (wr >= segTop) {
        nb[wr][c] = Math.floor(Math.random() * TYPES);
        newKeys.add(`${wr},${c}`);
        wr--;
      }

      segBottom = boxRow - 1;
    }
  }

  return { board: nb, modBoard: newMods, newKeys, iceDestroyed, boxBroken, candyRemoved };
}

function swapCells(b: Board, r1: number, c1: number, r2: number, c2: number): Board {
  const nb = b.map(row => [...row]);
  [nb[r1][c1], nb[r2][c2]] = [nb[r2][c2], nb[r1][c1]];
  return nb;
}
const isAdj = (r1: number, c1: number, r2: number, c2: number) => Math.abs(r1-r2) + Math.abs(c1-c2) === 1;

function calcStars(level: LevelDef, movesLeft: number): number {
  if (movesLeft >= level.starMoves[1]) return 3;
  if (movesLeft >= level.starMoves[0]) return 2;
  return 1;
}

// ═══════════════════════════════════════════════════════════════
// CANDY SVG ICONS
// ═══════════════════════════════════════════════════════════════

const STAR_PTS = '16,3 19.5,11.2 28.4,12 21.7,17.8 23.6,26.5 16,22 8.4,26.5 10.3,17.8 3.6,12 12.5,11.2';
const HEX_PTS  = '29,16 22.5,4.7 9.5,4.7 3,16 9.5,27.3 22.5,27.3';
const HEART_D  = 'M 16 8 C 16 8 14 2 8 2 C 2 2 2 9 2 12 C 2 20 10 24 16 30 C 22 24 30 20 30 12 C 30 9 30 2 24 2 C 18 2 16 8 16 8 Z';

function NormalCandy({ color, size, flash }: { color: number; size: number; flash?: boolean }) {
  const [main, shine, shadow] = CANDY[color % TYPES];
  const fill = flash ? '#ffffff' : main;
  let body: React.ReactNode;
  switch (color) {
    case 0: body = <Circle cx={16} cy={16} r={13} fill={fill} />; break;
    case 1: body = <Polygon points="16,2 30,16 16,30 2,16" fill={fill} />; break;
    case 2: body = <Polygon points={STAR_PTS} fill={fill} />; break;
    case 3: body = <Rect x={2} y={2} width={28} height={28} rx={7} ry={7} fill={fill} />; break;
    case 4: body = <Polygon points={HEX_PTS} fill={fill} />; break;
    default: body = <Path d={HEART_D} fill={fill} />; break;
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      {!flash && <Ellipse cx={16} cy={21} rx={11} ry={5} fill={shadow} opacity={0.5} />}
      {body}
      {!flash && <Circle cx={10} cy={10} r={4} fill={shine} opacity={0.65} />}
    </Svg>
  );
}

function RocketHCandy({ color, size, flash }: { color: number; size: number; flash?: boolean }) {
  const [main, shine] = CANDY[color % TYPES];
  const fill = flash ? '#ffffff' : main;
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      {!flash && <Ellipse cx={16} cy={21} rx={11} ry={5} fill="#000" opacity={0.3} />}
      <Circle cx={16} cy={16} r={13} fill={fill} />
      <Rect x={3} y={11} width={26} height={3} rx={1.5} fill="white" opacity={0.75} />
      <Rect x={3} y={18} width={26} height={3} rx={1.5} fill="white" opacity={0.75} />
      <Polygon points="27,16 21,11.5 21,20.5" fill="white" opacity={0.95} />
      <Polygon points="5,16 11,11.5 11,20.5" fill="white" opacity={0.55} />
      {!flash && <Circle cx={10} cy={10} r={3} fill={shine} opacity={0.6} />}
    </Svg>
  );
}

function RocketVCandy({ color, size, flash }: { color: number; size: number; flash?: boolean }) {
  const [main, shine] = CANDY[color % TYPES];
  const fill = flash ? '#ffffff' : main;
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      {!flash && <Ellipse cx={16} cy={21} rx={11} ry={5} fill="#000" opacity={0.3} />}
      <Circle cx={16} cy={16} r={13} fill={fill} />
      <Rect x={11} y={3} width={3} height={26} rx={1.5} fill="white" opacity={0.75} />
      <Rect x={18} y={3} width={3} height={26} rx={1.5} fill="white" opacity={0.75} />
      <Polygon points="16,5 11.5,11 20.5,11" fill="white" opacity={0.95} />
      <Polygon points="16,27 11.5,21 20.5,21" fill="white" opacity={0.55} />
      {!flash && <Circle cx={10} cy={10} r={3} fill={shine} opacity={0.6} />}
    </Svg>
  );
}

function BombCandy({ color, size, flash }: { color: number; size: number; flash?: boolean }) {
  const [main] = CANDY[color % TYPES];
  const fill = flash ? '#ffffff' : '#1C1C2E';
  const ring = flash ? '#ffffff' : main;
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      {!flash && <Ellipse cx={16} cy={22} rx={11} ry={5} fill="#000" opacity={0.35} />}
      <Circle cx={16} cy={17} r={13} fill={fill} />
      <Circle cx={16} cy={17} r={12} fill="none" stroke={ring} strokeWidth={2.5} opacity={0.85} />
      {!flash && <><Path d="M 16 4 Q 21 0 25 3" stroke="#A0720A" strokeWidth={2.5} fill="none" strokeLinecap="round" /><Circle cx={25} cy={3} r={3.5} fill="#FFD700" /><Polygon points="25,-1 26.2,2.4 30,2.4 27,4.5 28.2,8 25,6 21.8,8 23,4.5 20,2.4 23.8,2.4" fill="#FFD700" opacity={0.85} /></>}
      <Circle cx={11} cy={13} r={3} fill="white" opacity={flash ? 0 : 0.2} />
    </Svg>
  );
}

function LightningCandy({ color, size, flash }: { color: number; size: number; flash?: boolean }) {
  const [main] = CANDY[color % TYPES];
  const fill = flash ? '#ffffff' : '#0D0D2B';
  const ring = flash ? '#ffffff' : '#00E5FF';
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      {!flash && <Ellipse cx={16} cy={22} rx={11} ry={5} fill="#000" opacity={0.35} />}
      <Circle cx={16} cy={16} r={13} fill={fill} />
      <Circle cx={16} cy={16} r={12} fill="none" stroke={ring} strokeWidth={2} opacity={0.9} />
      <Circle cx={16} cy={16} r={9} fill="none" stroke={main} strokeWidth={1} opacity={0.4} />
      <Polygon points="19,3 12,15.5 17.5,15.5 13,29 22,16.5 16,16.5" fill={flash ? '#ffffff' : '#FFD700'} opacity={0.97} />
      {!flash && <><Circle cx={8} cy={9} r={1.5} fill="#00E5FF" opacity={0.6} /><Circle cx={24} cy={23} r={1.5} fill="#00E5FF" opacity={0.6} /><Circle cx={25} cy={9} r={1} fill="#00E5FF" opacity={0.5} /></>}
    </Svg>
  );
}

function RainbowCandy({ size, flash }: { size: number; flash?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      {!flash && <Ellipse cx={16} cy={21} rx={11} ry={5} fill="#000" opacity={0.2} />}
      <Circle cx={16} cy={16} r={13} fill={flash ? '#ffffff' : '#E8E0F8'} />
      {!flash && <><Path d="M 4 18 A 12 12 0 0 1 9 8" stroke="#FF4B6E" strokeWidth={4} fill="none" strokeLinecap="round" /><Path d="M 9 8 A 12 12 0 0 1 16 5" stroke="#FF8C00" strokeWidth={4} fill="none" strokeLinecap="round" /><Path d="M 16 5 A 12 12 0 0 1 23 8" stroke="#FFD700" strokeWidth={4} fill="none" strokeLinecap="round" /><Path d="M 23 8 A 12 12 0 0 1 28 18" stroke="#2ECC71" strokeWidth={4} fill="none" strokeLinecap="round" /><Circle cx={10} cy={23} r={2.5} fill="#3498DB" opacity={0.9} /><Circle cx={22} cy={23} r={2.5} fill="#9B59B6" opacity={0.9} /><Circle cx={16} cy={25} r={2.5} fill="#FF4B6E" opacity={0.9} /></>}
      <Circle cx={10} cy={10} r={3.5} fill="white" opacity={flash ? 0 : 0.55} />
    </Svg>
  );
}

// Ice overlay component
function IceOverlay({ size, layers }: { size: number; layers: number }) {
  if (layers === 0) return null;
  const opacity = layers === 2 ? 0.78 : 0.55;
  return (
    <View style={{ position: 'absolute', width: size, height: size, borderRadius: 8, overflow: 'hidden', pointerEvents: 'none' } as any}>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: `rgba(180,230,255,${opacity})`, borderRadius: 8, borderWidth: 2, borderColor: `rgba(150,220,255,${opacity + 0.1})` }} />
      {layers === 2 && (
        <>
          <View style={{ position: 'absolute', top: 3, left: 3, width: size * 0.35, height: 2, backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: 1 }} />
          <View style={{ position: 'absolute', top: 8, left: 6, width: size * 0.2, height: 2, backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 1 }} />
        </>
      )}
      {layers === 1 && <View style={{ position: 'absolute', top: 4, left: 4, width: size * 0.28, height: 2, backgroundColor: 'rgba(255,255,255,0.8)', borderRadius: 1 }} />}
    </View>
  );
}

// Box cell component
function BoxCell({ size, flash }: { size: number; flash?: boolean }) {
  const bg = flash ? '#ffffff' : '#5D3A1A';
  const border = flash ? '#ffffff' : '#8B5E3C';
  return (
    <View style={{ width: size, height: size, backgroundColor: bg, borderRadius: 8, borderWidth: 3, borderColor: border, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {!flash && (
        <>
          <View style={{ position: 'absolute', top: 6, left: 0, right: 0, height: 3, backgroundColor: '#8B5E3C', opacity: 0.8 }} />
          <View style={{ position: 'absolute', bottom: 6, left: 0, right: 0, height: 3, backgroundColor: '#8B5E3C', opacity: 0.8 }} />
          <View style={{ position: 'absolute', top: 0, bottom: 0, left: 6, width: 3, backgroundColor: '#8B5E3C', opacity: 0.8 }} />
          <View style={{ position: 'absolute', top: 0, bottom: 0, right: 6, width: 3, backgroundColor: '#8B5E3C', opacity: 0.8 }} />
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#C8924A', opacity: 0.7 }} />
        </>
      )}
    </View>
  );
}

function CandyIcon({ cellVal, size, flash, pulseScale }: {
  cellVal: number; size: number; flash?: boolean;
  pulseScale?: Animated.AnimatedInterpolation<string | number>;
}) {
  if (cellVal === BOX_CELL) return <BoxCell size={size} flash={flash} />;
  if (cellVal < 0) return <View style={{ width: size, height: size }} />;
  const kind = candyKind(cellVal), col = candyColor(cellVal);
  let inner: React.ReactNode;
  switch (kind) {
    case 'rocket_h':  inner = <RocketHCandy  color={col} size={size} flash={flash} />; break;
    case 'rocket_v':  inner = <RocketVCandy  color={col} size={size} flash={flash} />; break;
    case 'bomb':      inner = <BombCandy     color={col} size={size} flash={flash} />; break;
    case 'lightning': inner = <LightningCandy color={col} size={size} flash={flash} />; break;
    case 'rainbow':   inner = <RainbowCandy  size={size} flash={flash} />; break;
    default:          inner = <NormalCandy   color={cellVal} size={size} flash={flash} />; break;
  }
  if (pulseScale && kind !== 'normal') return <Animated.View style={{ transform: [{ scale: pulseScale }] }}>{inner}</Animated.View>;
  return <>{inner}</>;
}

// Star display
function StarRow({ stars, size = 22, gap = 4 }: { stars: number; size?: number; gap?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap }}>
      {[1,2,3].map(i => (
        <Text key={i} style={{ fontSize: size, opacity: i <= stars ? 1 : 0.22 }}>⭐</Text>
      ))}
    </View>
  );
}

// Objective icon/text
function ObjectiveChip({ obj, progress, done }: { obj: Objective; progress: number; done: boolean }) {
  let icon = '🎯', label = '';
  if (obj.type === 'score')   { icon = '🏆'; label = `${Math.min(progress, obj.target).toLocaleString()}/${obj.target.toLocaleString()}`; }
  if (obj.type === 'collect') { icon = ['🔴','🟠','⭐','🟢','🔵','💜'][obj.color]; label = `${Math.min(progress, obj.target)}/${obj.target}`; }
  if (obj.type === 'ice')     { icon = '🧊'; label = `${Math.min(progress, obj.target)}/${obj.target}`; }
  if (obj.type === 'box')     { icon = '📦'; label = `${Math.min(progress, obj.target)}/${obj.target}`; }
  return (
    <View style={[S.objChip, done && S.objChipDone]}>
      <Text style={S.objIcon}>{done ? '✅' : icon}</Text>
      <Text style={[S.objLabel, done && { color: '#2ECC71' }]}>{label}</Text>
    </View>
  );
}

// ═══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════

export default function SugarBlitz() {
  const insets = useSafeAreaInsets();

  // ── Screen / Level state ─────────────────────────────────────
  const [screen, setScreen]       = useState<Screen>('menu');
  const [currentLevel, setCurrentLevel] = useState(1);
  const [saveData, setSaveData]   = useState<SaveData>({ levelStars: Array(50).fill(0), highestUnlocked: 1 });
  const [completedStars, setCompletedStars] = useState(0);
  const [soundOn, setSoundOn]     = useState(true);

  // ── Board / Game state ───────────────────────────────────────
  const [board, setBoard]         = useState<Board>(mkBoard);
  const [modBoard, setModBoard]   = useState<ModBoard>(() => Array(GRID).fill(null).map(() => Array(GRID).fill(0)));
  const [score, setScore]         = useState(0);
  const [moves, setMoves]         = useState(20);
  const [selected, setSelected]   = useState<[number,number]|null>(null);
  const [exploding, setExploding] = useState<Set<string>>(new Set());
  const [newCells, setNewCells]   = useState<Set<string>>(new Set());
  const [particles, setParticles] = useState<Particle[]>([]);
  const [beams, setBeams]         = useState<BeamAnim[]>([]);
  const [comboMsgs, setComboMsgs] = useState<ComboMsg[]>([]);
  const [processing, setProcessing] = useState(false);

  // ── Objective progress (display state) ──────────────────────
  const [iceDestroyed, setIceDestroyed]   = useState(0);
  const [boxBroken, setBoxBroken]         = useState(0);
  const [candyCollected, setCandyCollected] = useState<number[]>(Array(TYPES).fill(0));

  // ── Refs ─────────────────────────────────────────────────────
  const scoreRef        = useRef(0);
  const boardRef        = useRef<Board>(board);
  boardRef.current      = board;
  const modBoardRef     = useRef<ModBoard>(modBoard);
  modBoardRef.current   = modBoard;
  const soundRef        = useRef(soundOn);
  soundRef.current      = soundOn;
  const movesRef        = useRef(moves);
  movesRef.current      = moves;
  const iceDestroyedRef = useRef(0);
  const boxBrokenRef    = useRef(0);
  const collectRef      = useRef<number[]>(Array(TYPES).fill(0));
  const currentLevelRef = useRef(1);
  currentLevelRef.current = currentLevel;
  const levelCompleteTriggered = useRef(false);

  // ── Pulse animation for specials ────────────────────────────
  const pulseAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulseAnim, { toValue: 1, duration: 750, useNativeDriver: true }),
      Animated.timing(pulseAnim, { toValue: 0, duration: 750, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);
  const pulseScale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.91, 1.09] });

  // ── Load save data ──────────────────────────────────────────
  useEffect(() => {
    AsyncStorage.getItem(SAVE_KEY).then(v => {
      if (v) {
        try {
          const d = JSON.parse(v) as SaveData;
          setSaveData(d);
        } catch {}
      }
    });
    AsyncStorage.getItem('sugar_blitz_sound').then(v => { if (v) setSoundOn(v === '1'); });
  }, []);

  const persistSave = useCallback((d: SaveData) => {
    AsyncStorage.setItem(SAVE_KEY, JSON.stringify(d));
  }, []);

  // ── Check level objectives ───────────────────────────────────
  const checkLevelComplete = useCallback((levelId: number, sc: number, ice: number, box: number, collect: number[], movesLeft: number) => {
    const level = LEVELS[levelId - 1];
    if (!level) return false;
    return level.objectives.every(obj => {
      if (obj.type === 'score')   return sc   >= obj.target;
      if (obj.type === 'ice')     return ice  >= obj.target;
      if (obj.type === 'box')     return box  >= obj.target;
      if (obj.type === 'collect') return collect[obj.color] >= obj.target;
      return false;
    });
  }, []);

  const triggerLevelComplete = useCallback((levelId: number, movesLeft: number) => {
    if (levelCompleteTriggered.current) return;
    levelCompleteTriggered.current = true;

    const level = LEVELS[levelId - 1];
    const stars = calcStars(level, movesLeft);
    setCompletedStars(stars);

    // Update save data
    setSaveData(prev => {
      const next: SaveData = {
        levelStars: [...prev.levelStars],
        highestUnlocked: Math.max(prev.highestUnlocked, Math.min(levelId + 1, 50)),
      };
      if (stars > (next.levelStars[levelId - 1] || 0)) next.levelStars[levelId - 1] = stars;
      persistSave(next);
      return next;
    });

    if (soundRef.current) Sfx.levelComplete();
    setTimeout(() => setScreen('levelcomplete'), 600);
  }, [persistSave]);

  // ── Combo text ───────────────────────────────────────────────
  function showCombo(mult: number) {
    const labels = ['', 'SWEET!', 'COMBO!', 'MEGA!', 'ULTRA!!', 'INSANE!!!', '🌟 GOD MODE'];
    const colors = ['', '#FFD700', '#FF8C00', '#FF4B6E', '#9B59B6', '#3498DB', '#2ECC71'];
    const text = labels[Math.min(mult, labels.length - 1)];
    if (!text) return;
    const y = new Animated.Value(0), op = new Animated.Value(1), sc = new Animated.Value(0.4);
    const id = `cmb_${Date.now()}_${Math.random()}`;
    Animated.parallel([
      Animated.spring(sc, { toValue: 1.25, friction: 4, tension: 300, useNativeDriver: true }),
      Animated.timing(y, { toValue: -72, duration: 950, useNativeDriver: true }),
      Animated.sequence([Animated.delay(550), Animated.timing(op, { toValue: 0, duration: 400, useNativeDriver: true })]),
    ]).start();
    setComboMsgs(prev => [...prev, { id, text, color: colors[Math.min(mult, colors.length-1)], y, op, sc }]);
    setTimeout(() => setComboMsgs(prev => prev.filter(m => m.id !== id)), 1050);
    if (soundRef.current) Sfx.combo(mult);
  }

  // ── Particles ────────────────────────────────────────────────
  function emitParticles(keys: Set<string>, b: Board, beamList: BeamAnim[]) {
    const isSpecialExplosion = beamList.length > 0;
    const sample = [...keys].slice(0, isSpecialExplosion ? 16 : 10);
    const fresh: Particle[] = [];
    sample.forEach(key => {
      const [r, c] = key.split(',').map(Number);
      const bx = c * CELL + CELL / 2, by = r * CELL + CELL / 2;
      const v = b[r]?.[c] ?? 0;
      const col = candyColor(v);
      const baseColor = (col >= 0 && col < TYPES) ? CANDY[col][0] : '#FFD700';
      const count = isSpecialExplosion ? 4 : 2;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 / count) * i + Math.random() * 1.5;
        const dist = isSpecialExplosion ? 35 + Math.random()*60 : 18 + Math.random()*38;
        const dur = isSpecialExplosion ? 650 : 500;
        const sz = isSpecialExplosion ? 7 + Math.random()*10 : 4 + Math.random()*7;
        const x = new Animated.Value(bx), y = new Animated.Value(by);
        const op = new Animated.Value(1), sc = new Animated.Value(1);
        const id = `p_${Date.now()}_${key}_${i}_${Math.random()}`;
        fresh.push({ id, x, y, op, sc, color: baseColor, sz });
        Animated.parallel([
          Animated.timing(x,  { toValue: bx + Math.cos(angle)*dist, duration: dur, useNativeDriver: true }),
          Animated.timing(y,  { toValue: by + Math.sin(angle)*dist - (isSpecialExplosion?25:18), duration: dur, useNativeDriver: true }),
          Animated.timing(op, { toValue: 0, duration: dur, useNativeDriver: true }),
          Animated.timing(sc, { toValue: 0.1, duration: dur, useNativeDriver: true }),
        ]).start();
      }
      if (isSpecialExplosion) {
        const starColors = CANDY.map(c => c[0]);
        for (let i = 0; i < 3; i++) {
          const angle = (Math.PI*2/3)*i + Math.PI/6;
          const dist = 50 + Math.random()*40;
          const x2 = new Animated.Value(bx), y2 = new Animated.Value(by);
          const op2 = new Animated.Value(1), sc2 = new Animated.Value(1.4);
          const id2 = `ps_${Date.now()}_${key}_${i}_${Math.random()}`;
          fresh.push({ id:id2, x:x2, y:y2, op:op2, sc:sc2, color:starColors[Math.floor(Math.random()*starColors.length)], sz:9+Math.random()*6 });
          Animated.parallel([
            Animated.timing(x2, { toValue: bx+Math.cos(angle)*dist, duration:700, useNativeDriver:true }),
            Animated.timing(y2, { toValue: by+Math.sin(angle)*dist-30, duration:700, useNativeDriver:true }),
            Animated.timing(op2,{ toValue:0, duration:700, useNativeDriver:true }),
            Animated.timing(sc2,{ toValue:0, duration:700, useNativeDriver:true }),
          ]).start();
        }
      }
    });
    setParticles(prev => [...prev, ...fresh]);
    const ids = new Set(fresh.map(p => p.id));
    setTimeout(() => setParticles(prev => prev.filter(p => !ids.has(p.id))), isSpecialExplosion ? 800 : 620);
  }

  // ── Core board processor (chain reactions + objectives) ──────
  const processBoard = useRef<(b: Board, mods: ModBoard, toRemove: Set<string>, toCreate: Map<string, number>, beamList: BeamAnim[], s: number, m: number) => void>(undefined as any);

  processBoard.current = (b, mods, toRemove, toCreate, beamList, s, m) => {
    if (toRemove.size === 0) {
      setBoard(b); setModBoard(mods); setProcessing(false); return;
    }

    const earned = toRemove.size * 10 * m;
    const ns = s + earned;
    scoreRef.current = ns;
    setScore(ns);

    if (m > 1) showCombo(m);
    if (soundRef.current) {
      if (beamList.length > 0) hapticFor(beamList, soundRef.current);
      else { Sfx.match(m); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); }
    }

    emitParticles(toRemove, b, beamList);
    setExploding(toRemove);
    setBeams(beamList);

    setTimeout(() => {
      const { board: dropped, modBoard: newMods, newKeys, iceDestroyed: iceD, boxBroken: boxB, candyRemoved } =
        removeAndDropWithMods(b, mods, toRemove, toCreate);

      // Accumulate objective progress
      iceDestroyedRef.current += iceD;
      boxBrokenRef.current    += boxB;
      for (let i = 0; i < TYPES; i++) collectRef.current[i] += candyRemoved[i];

      const totalIce = iceDestroyedRef.current;
      const totalBox = boxBrokenRef.current;
      const totalCollect = [...collectRef.current];

      setIceDestroyed(totalIce);
      setBoxBroken(totalBox);
      setCandyCollected([...totalCollect]);

      if (iceD > 0 && soundRef.current) Sfx.iceBreak();
      if (boxB > 0 && soundRef.current) Sfx.boxBreak();

      setExploding(new Set());
      setBeams([]);
      setNewCells(newKeys);
      setBoard(dropped);
      setModBoard(newMods);
      modBoardRef.current = newMods;

      // Check level complete
      const levelId = currentLevelRef.current;
      const curMoves = movesRef.current;
      if (!levelCompleteTriggered.current && checkLevelComplete(levelId, ns, totalIce, totalBox, totalCollect, curMoves)) {
        triggerLevelComplete(levelId, curMoves);
      }

      setTimeout(() => {
        setNewCells(new Set());
        const { toRemove: chainRm, toCreate: chainCr } = findMatchesAndSpecials(dropped);
        if (chainRm.size > 0) {
          const { toRemove: exp, beamList: bl } = expandSpecials(dropped, chainRm);
          processBoard.current?.(dropped, newMods, exp, chainCr, bl, ns, m + 1);
        } else {
          setProcessing(false);
        }
      }, DROP_MS);
    }, EXPLODE_MS);
  };

  // ── Moves exhausted check ────────────────────────────────────
  useEffect(() => {
    if (moves <= 0 && !processing && screen === 'playing' && !levelCompleteTriggered.current) {
      if (soundRef.current) Sfx.gameOver();
      setTimeout(() => setScreen('gameover'), 600);
    }
  }, [moves, processing, screen]);

  // ── Cell tap handler ─────────────────────────────────────────
  function handleTap(r: number, c: number) {
    if (processing || screen !== 'playing') return;
    const curr = boardRef.current;
    if (curr[r][c] === BOX_CELL) return; // Can't tap boxes

    if (!selected) {
      setSelected([r, c]);
      if (soundRef.current) Sfx.select();
      Haptics.selectionAsync().catch(() => {});
      return;
    }
    const [sr, sc] = selected;
    if (sr === r && sc === c) { setSelected(null); return; }
    if (!isAdj(sr, sc, r, c)) {
      setSelected([r, c]);
      if (soundRef.current) Sfx.select();
      Haptics.selectionAsync().catch(() => {});
      return;
    }

    setSelected(null);
    const aVal = curr[sr][sc], bVal = curr[r][c];
    if (bVal === BOX_CELL) return;

    const mods = modBoardRef.current;

    // Special + Special combo
    if (isSpecial(aVal) && isSpecial(bVal)) {
      setMoves(m => { movesRef.current = m - 1; return m - 1; });
      setProcessing(true);
      if (soundRef.current) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
      const { initial, skip } = specialComboInitial(aVal, bVal, sr, sc, r, c, curr);
      const { toRemove, beamList } = expandSpecials(curr, initial, skip);
      processBoard.current?.(curr, mods, toRemove, new Map(), beamList, scoreRef.current, 1);
      return;
    }

    // Rainbow + normal candy
    const rainbowSr = isSpecial(aVal) && candyKind(aVal) === 'rainbow';
    const rainbowTr = isSpecial(bVal) && candyKind(bVal) === 'rainbow';
    if ((rainbowSr && !isSpecial(bVal)) || (rainbowTr && !isSpecial(aVal))) {
      const targetColor = rainbowSr ? bVal : aVal;
      const rKey = rainbowSr ? `${sr},${sc}` : `${r},${c}`;
      if (targetColor >= 0 && targetColor < TYPES) {
        setMoves(m => { movesRef.current = m - 1; return m - 1; });
        setProcessing(true);
        if (soundRef.current) Sfx.rainbow();
        const initial = new Set<string>([rKey, `${sr},${sc}`, `${r},${c}`]);
        for (let r2 = 0; r2 < GRID; r2++) for (let c2 = 0; c2 < GRID; c2++) if (curr[r2][c2] === targetColor) initial.add(`${r2},${c2}`);
        const beamList: BeamAnim[] = [{ type: 'rainbow', r: rainbowSr?sr:r, c: rainbowSr?sc:c, color: CANDY[targetColor][0] }];
        const { toRemove } = expandSpecials(curr, initial, new Set([rKey]));
        processBoard.current?.(curr, mods, toRemove, new Map(), beamList, scoreRef.current, 1);
        return;
      }
    }

    // Single special activation
    if (isSpecial(aVal) && !isSpecial(bVal)) {
      setMoves(m => { movesRef.current = m - 1; return m - 1; });
      setProcessing(true);
      const swapped = swapCells(curr, sr, sc, r, c);
      const { toRemove, beamList } = expandSpecials(swapped, new Set([`${r},${c}`]));
      processBoard.current?.(swapped, mods, toRemove, new Map(), beamList, scoreRef.current, 1);
      return;
    }
    if (isSpecial(bVal) && !isSpecial(aVal)) {
      setMoves(m => { movesRef.current = m - 1; return m - 1; });
      setProcessing(true);
      const swapped = swapCells(curr, sr, sc, r, c);
      const { toRemove, beamList } = expandSpecials(swapped, new Set([`${sr},${sc}`]));
      processBoard.current?.(swapped, mods, toRemove, new Map(), beamList, scoreRef.current, 1);
      return;
    }

    // Normal swap
    const swapped = swapCells(curr, sr, sc, r, c);
    const { toRemove: matchRm, toCreate } = findMatchesAndSpecials(swapped);
    if (matchRm.size === 0) {
      setBoard(swapped);
      if (soundRef.current) Sfx.invalid();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setTimeout(() => setBoard(curr), 270);
      return;
    }
    setMoves(m => { movesRef.current = m - 1; return m - 1; });
    setProcessing(true);
    if (soundRef.current) Sfx.swap();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const { toRemove: expanded, beamList } = expandSpecials(swapped, matchRm);
    processBoard.current?.(swapped, mods, expanded, toCreate, beamList, scoreRef.current, 1);
  }

  // ── Start a level ────────────────────────────────────────────
  function startLevel(levelId: number) {
    const level = LEVELS[levelId - 1];
    if (!level) return;
    const { board: b, modBoard: mods } = mkBoardForLevel(level);
    scoreRef.current = 0; iceDestroyedRef.current = 0; boxBrokenRef.current = 0;
    collectRef.current = Array(TYPES).fill(0);
    levelCompleteTriggered.current = false;
    movesRef.current = level.moves;
    setCurrentLevel(levelId);
    setBoard(b); setModBoard(mods); modBoardRef.current = mods;
    setScore(0); setMoves(level.moves); setSelected(null);
    setExploding(new Set()); setNewCells(new Set());
    setParticles([]); setBeams([]); setComboMsgs([]);
    setIceDestroyed(0); setBoxBroken(0); setCandyCollected(Array(TYPES).fill(0));
    setProcessing(false);
    setScreen('playing');
  }

  const topPad = insets.top + (Platform.OS === 'web' ? 67 : 0);
  const botPad = insets.bottom + (Platform.OS === 'web' ? 34 : 0);

  // ═══════════════════════════════════════════════════════════════
  // SCREEN: MENU
  // ═══════════════════════════════════════════════════════════════
  if (screen === 'menu') {
    return (
      <LinearGradient colors={['#100028', '#3a006a', '#100028']} style={S.root}>
        <StatusBar hidden />
        <View style={[S.center, { paddingTop: topPad + 28, paddingBottom: botPad + 12 }]}>
          <View style={S.titleRow}>
            {['S','u','g','a','r'].map((ch, i) => (
              <Text key={i} style={[S.titleBig, { color: CANDY[i % TYPES][0] }]}>{ch}</Text>
            ))}
          </View>
          <Text style={S.titleBlitz}>BLITZ</Text>
          <Text style={S.tagline}>Match · Blast · Chain!</Text>

          <View style={S.showcase}>
            {Array.from({ length: TYPES }).map((_, t) => (
              <View key={t} style={S.showcaseItem}><NormalCandy color={t} size={40} /></View>
            ))}
          </View>

          <View style={S.specialsRow}>
            <View style={S.specialTag}><RocketHCandy color={1} size={32} /><Text style={S.specialLbl}>Rocket</Text></View>
            <View style={S.specialTag}><BombCandy color={0} size={32} /><Text style={S.specialLbl}>Bomb</Text></View>
            <View style={S.specialTag}><LightningCandy color={4} size={32} /><Text style={S.specialLbl}>Lightning</Text></View>
            <View style={S.specialTag}><RainbowCandy size={32} /><Text style={S.specialLbl}>Rainbow</Text></View>
          </View>

          {saveData.highestUnlocked > 1 && (
            <View style={S.bestBadge}>
              <Text style={S.bestBadgeLabel}>PROGRESS</Text>
              <Text style={S.bestBadgeValue}>
                Level {saveData.highestUnlocked > 50 ? 50 : saveData.highestUnlocked - 1} / 50
              </Text>
              <Text style={[S.bestBadgeLabel, { marginTop: 2 }]}>
                ⭐ {saveData.levelStars.reduce((a, b) => a + b, 0)} stars
              </Text>
            </View>
          )}

          <TouchableOpacity style={S.btnPrimary} onPress={() => setScreen('levelmap')} activeOpacity={0.85}>
            <LinearGradient colors={['#FF4B6E','#FF8C00']} style={S.btnInner} start={{x:0,y:0}} end={{x:1,y:0}}>
              <Text style={S.btnPrimaryText}>▶  PLAY</Text>
            </LinearGradient>
          </TouchableOpacity>
          <TouchableOpacity style={S.btnSecondary} onPress={() => setScreen('settings')} activeOpacity={0.85}>
            <Text style={S.btnSecondaryText}>⚙  Settings</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // SCREEN: LEVEL MAP
  // ═══════════════════════════════════════════════════════════════
  if (screen === 'levelmap') {
    const PER_ROW = 5;
    const NODE = Math.min(58, Math.floor((SW - 48) / PER_ROW));

    const worldLabels = ['Sweet Start','Icy Treats','Box Breakers','Sugar Rush','Candy Kingdom'];

    return (
      <LinearGradient colors={['#100028', '#2a0055', '#100028']} style={S.root}>
        <StatusBar hidden />
        <View style={[S.mapHeader, { paddingTop: topPad + 8 }]}>
          <TouchableOpacity onPress={() => setScreen('menu')} style={S.backBtn}>
            <Text style={S.backBtnText}>←</Text>
          </TouchableOpacity>
          <Text style={S.mapTitle}>SELECT LEVEL</Text>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView
          contentContainerStyle={[S.mapScroll, { paddingBottom: botPad + 24 }]}
          showsVerticalScrollIndicator={false}
        >
          {[1,2,3,4,5].map(world => {
            const levels = LEVELS.filter(l => l.world === world);
            const firstId = levels[0].id;
            const lastId  = levels[levels.length - 1].id;
            const wColor  = WORLD_COLORS[world - 1];

            return (
              <View key={world} style={S.worldSection}>
                <View style={[S.worldHeader, { borderColor: wColor + '66' }]}>
                  <View style={[S.worldDot, { backgroundColor: wColor }]} />
                  <Text style={[S.worldLabel, { color: wColor }]}>
                    WORLD {world} · {worldLabels[world-1].toUpperCase()}
                  </Text>
                </View>

                <View style={S.levelGrid}>
                  {levels.map((level, idx) => {
                    const isUnlocked = level.id <= saveData.highestUnlocked;
                    const stars = saveData.levelStars[level.id - 1] || 0;
                    const isCurrent = level.id === saveData.highestUnlocked && stars === 0;

                    // Snake layout: odd rows (0,2,4) left-to-right, even rows right-to-left
                    const rowIdx = Math.floor(idx / PER_ROW);
                    const colIdx = idx % PER_ROW;
                    const displayCol = rowIdx % 2 === 0 ? colIdx : (PER_ROW - 1 - colIdx);

                    return (
                      <TouchableOpacity
                        key={level.id}
                        style={[
                          S.levelNode,
                          { width: NODE, height: NODE, borderRadius: NODE / 2, marginLeft: displayCol * (NODE + 6) },
                          !isUnlocked && S.levelNodeLocked,
                          isUnlocked && stars === 0 && S.levelNodeUnlocked,
                          stars > 0 && S.levelNodeDone,
                          isCurrent && { borderColor: wColor, borderWidth: 3 },
                        ]}
                        onPress={() => isUnlocked ? startLevel(level.id) : null}
                        activeOpacity={isUnlocked ? 0.75 : 1}
                        disabled={!isUnlocked}
                      >
                        {isUnlocked ? (
                          <>
                            <Text style={[S.levelNodeNum, stars > 0 && { fontSize: 13 }]}>
                              {level.id}
                            </Text>
                            {stars > 0 && (
                              <View style={{ flexDirection: 'row', gap: 1, marginTop: 1 }}>
                                {[1,2,3].map(i => (
                                  <Text key={i} style={{ fontSize: 8, opacity: i <= stars ? 1 : 0.25 }}>⭐</Text>
                                ))}
                              </View>
                            )}
                          </>
                        ) : (
                          <Text style={S.levelNodeLock}>🔒</Text>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </ScrollView>
      </LinearGradient>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // SCREEN: LEVEL COMPLETE
  // ═══════════════════════════════════════════════════════════════
  if (screen === 'levelcomplete') {
    const level = LEVELS[currentLevel - 1];
    const nextLevel = currentLevel < 50 ? LEVELS[currentLevel] : null;
    const prevBest = saveData.levelStars[currentLevel - 1] || 0;
    const isNewBest = completedStars > prevBest;

    return (
      <LinearGradient colors={['#100028', '#3a006a', '#100028']} style={S.root}>
        <StatusBar hidden />
        <View style={[S.center, { paddingTop: topPad + 24, paddingBottom: botPad + 12 }]}>

          <Text style={S.levelCompleteTitle}>LEVEL {currentLevel}</Text>
          <Text style={S.levelCompleteSubtitle}>COMPLETE!</Text>

          <View style={S.starsRow}>
            {[1,2,3].map(i => {
              const earned = i <= completedStars;
              return (
                <Animated.Text key={i} style={[S.bigStar, !earned && S.bigStarEmpty]}>
                  ⭐
                </Animated.Text>
              );
            })}
          </View>

          {isNewBest && <Text style={S.newBestTag}>🏆 NEW BEST!</Text>}

          <View style={S.lcCard}>
            <View style={S.lcRow}>
              <Text style={S.lcLabel}>SCORE</Text>
              <Text style={S.lcValue}>{score.toLocaleString()}</Text>
            </View>
            <View style={S.lcRow}>
              <Text style={S.lcLabel}>MOVES LEFT</Text>
              <Text style={S.lcValue}>{moves}</Text>
            </View>
            {level.objectives.map((obj, i) => {
              let text = '';
              if (obj.type === 'score')   text = `Score ${obj.target.toLocaleString()}`;
              if (obj.type === 'collect') text = `Collect ${obj.target} ${CANDY_NAMES[obj.color]}`;
              if (obj.type === 'ice')     text = `Break ${obj.target} Ice`;
              if (obj.type === 'box')     text = `Break ${obj.target} Boxes`;
              return (
                <View key={i} style={S.lcRow}>
                  <Text style={S.lcLabel}>{text.toUpperCase()}</Text>
                  <Text style={{ fontSize: 16, color: '#2ECC71' }}>✅</Text>
                </View>
              );
            })}
          </View>

          {nextLevel && (
            <TouchableOpacity style={S.btnPrimary} onPress={() => startLevel(nextLevel.id)} activeOpacity={0.85}>
              <LinearGradient colors={['#2ECC71','#3498DB']} style={S.btnInner} start={{x:0,y:0}} end={{x:1,y:0}}>
                <Text style={S.btnPrimaryText}>NEXT LEVEL ▶</Text>
              </LinearGradient>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={[S.btnSecondary, { marginTop: 10 }]}
            onPress={() => startLevel(currentLevel)} activeOpacity={0.85}>
            <Text style={S.btnSecondaryText}>🔄 Replay</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[S.btnSecondary, { marginTop: 8 }]}
            onPress={() => setScreen('levelmap')} activeOpacity={0.85}>
            <Text style={S.btnSecondaryText}>🗺 Level Map</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // SCREEN: SETTINGS
  // ═══════════════════════════════════════════════════════════════
  if (screen === 'settings') {
    const totalStars = saveData.levelStars.reduce((a, b) => a + b, 0);
    return (
      <LinearGradient colors={['#100028', '#3a006a', '#100028']} style={S.root}>
        <StatusBar hidden />
        <View style={[S.center, { paddingTop: topPad + 48, paddingBottom: botPad + 16, paddingHorizontal: 32 }]}>
          <Text style={S.settingsHeading}>SETTINGS</Text>
          <View style={S.settingRow}>
            <Text style={S.settingLabel}>🔊  Sound & Haptics</Text>
            <TouchableOpacity style={[S.toggle, soundOn && S.toggleOn]}
              onPress={() => { setSoundOn(v => { AsyncStorage.setItem('sugar_blitz_sound', !v?'1':'0'); return !v; }); }}>
              <Text style={S.toggleTxt}>{soundOn ? 'ON' : 'OFF'}</Text>
            </TouchableOpacity>
          </View>
          <View style={S.settingRow}>
            <Text style={S.settingLabel}>🏆  Progress</Text>
            <Text style={S.settingVal}>Lvl {Math.min(saveData.highestUnlocked - 1, 50)} | ⭐ {totalStars}</Text>
          </View>
          <TouchableOpacity style={[S.settingRow, { borderBottomWidth: 0, marginTop: 8 }]}
            onPress={() => {
              const fresh: SaveData = { levelStars: Array(50).fill(0), highestUnlocked: 1 };
              setSaveData(fresh); persistSave(fresh);
            }}>
            <Text style={[S.settingLabel, { color: '#FF4B6E' }]}>Reset All Progress</Text>
          </TouchableOpacity>
          <View style={[S.settingRow, { borderBottomWidth: 0, marginTop: 24 }]}>
            <Text style={[S.settingLabel, { fontSize: 13, color: 'rgba(255,255,255,0.5)' }]}>4 in a row → Rocket</Text>
          </View>
          <View style={[S.settingRow, { borderBottomWidth: 0 }]}>
            <Text style={[S.settingLabel, { fontSize: 13, color: 'rgba(255,255,255,0.5)' }]}>L or T shape → Bomb / Lightning</Text>
          </View>
          <View style={[S.settingRow, { borderBottomWidth: 0 }]}>
            <Text style={[S.settingLabel, { fontSize: 13, color: 'rgba(255,255,255,0.5)' }]}>5 in a row → Rainbow</Text>
          </View>
          <View style={[S.settingRow, { borderBottomWidth: 0 }]}>
            <Text style={[S.settingLabel, { fontSize: 13, color: 'rgba(255,255,255,0.5)' }]}>🧊 Match iced candy to break ice</Text>
          </View>
          <View style={[S.settingRow, { borderBottomWidth: 0 }]}>
            <Text style={[S.settingLabel, { fontSize: 13, color: 'rgba(255,255,255,0.5)' }]}>📦 Match next to boxes to break them</Text>
          </View>
          <TouchableOpacity style={[S.btnPrimary, { marginTop: 36 }]} onPress={() => setScreen('menu')} activeOpacity={0.85}>
            <LinearGradient colors={['#3498DB','#9B59B6']} style={S.btnInner} start={{x:0,y:0}} end={{x:1,y:0}}>
              <Text style={S.btnPrimaryText}>←  Back</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // SCREEN: GAME OVER (level failed)
  // ═══════════════════════════════════════════════════════════════
  if (screen === 'gameover') {
    const level = LEVELS[currentLevel - 1];
    return (
      <LinearGradient colors={['#100028', '#3a006a', '#100028']} style={S.root}>
        <StatusBar hidden />
        <View style={[S.center, { paddingTop: topPad + 32, paddingBottom: botPad + 16 }]}>
          <Text style={S.goTitle}>LEVEL FAILED</Text>
          <Text style={S.goSubtitle}>Level {currentLevel}</Text>

          <View style={S.goCard}>
            <Text style={S.goLabel}>SCORE REACHED</Text>
            <Text style={S.goScore}>{score.toLocaleString()}</Text>
            <View style={S.divider} />
            {level.objectives.map((obj, i) => {
              let done = false, prog = 0, target = 0;
              if (obj.type === 'score')   { done = score >= obj.target; prog = score; target = obj.target; }
              if (obj.type === 'ice')     { done = iceDestroyed >= obj.target; prog = iceDestroyed; target = obj.target; }
              if (obj.type === 'box')     { done = boxBroken >= obj.target; prog = boxBroken; target = obj.target; }
              if (obj.type === 'collect') { done = candyCollected[obj.color] >= obj.target; prog = candyCollected[obj.color]; target = obj.target; }
              return (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <Text style={{ fontSize: 14, color: done ? '#2ECC71' : '#FF4B6E' }}>{done ? '✅' : '❌'}</Text>
                  <Text style={[S.goLabel, { fontSize: 12, marginBottom: 0 }]}>{Math.min(prog, target)}/{target}</Text>
                </View>
              );
            })}
          </View>

          <TouchableOpacity style={S.btnPrimary} onPress={() => startLevel(currentLevel)} activeOpacity={0.85}>
            <LinearGradient colors={['#FF4B6E','#FF8C00']} style={S.btnInner} start={{x:0,y:0}} end={{x:1,y:0}}>
              <Text style={S.btnPrimaryText}>🔄  Try Again</Text>
            </LinearGradient>
          </TouchableOpacity>
          <TouchableOpacity style={[S.btnSecondary, { marginTop: 12 }]} onPress={() => setScreen('levelmap')} activeOpacity={0.85}>
            <Text style={S.btnSecondaryText}>🗺  Level Map</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // SCREEN: PLAYING / PAUSED
  // ═══════════════════════════════════════════════════════════════
  const level = LEVELS[currentLevel - 1];
  const moveFrac = level ? moves / level.moves : 0;
  const barColor = moves <= 3 ? '#FF4B6E' : moves <= 6 ? '#FF8C00' : '#2ECC71';

  // Compute objective progress for HUD
  const objProgress: { done: boolean; prog: number; target: number; obj: Objective }[] = level
    ? level.objectives.map(obj => {
        if (obj.type === 'score')   return { done: score >= obj.target, prog: score, target: obj.target, obj };
        if (obj.type === 'ice')     return { done: iceDestroyed >= obj.target, prog: iceDestroyed, target: obj.target, obj };
        if (obj.type === 'box')     return { done: boxBroken >= obj.target, prog: boxBroken, target: obj.target, obj };
        if (obj.type === 'collect') return { done: candyCollected[obj.color] >= obj.target, prog: candyCollected[obj.color], target: obj.target, obj };
        return { done: false, prog: 0, target: 0, obj };
      })
    : [];

  return (
    <LinearGradient colors={['#100028', '#2a0055', '#100028']} style={S.root}>
      <StatusBar hidden />

      {/* HUD */}
      <View style={[S.hud, { paddingTop: topPad + 8 }]}>
        <View style={S.hudStat}>
          <Text style={S.hudLabel}>LEVEL</Text>
          <Text style={S.hudValue}>{currentLevel}</Text>
        </View>
        <TouchableOpacity style={S.pauseBtn}
          onPress={() => setScreen(screen === 'paused' ? 'playing' : 'paused')}>
          <Text style={S.pauseIcon}>{screen === 'paused' ? '▶' : '⏸'}</Text>
        </TouchableOpacity>
        <View style={S.hudStat}>
          <Text style={S.hudLabel}>MOVES</Text>
          <Text style={[S.hudValue, moves <= 3 && { color: '#FF4B6E' }]}>{moves}</Text>
        </View>
      </View>

      {/* Score bar */}
      <View style={S.hudScoreRow}>
        <Text style={S.hudScoreText}>{score.toLocaleString()}</Text>
      </View>

      {/* Moves bar */}
      <View style={S.movesBarTrack}>
        <View style={[S.movesBarFill, { width: `${moveFrac * 100}%` as any, backgroundColor: barColor }]} />
      </View>

      {/* Objectives HUD */}
      <View style={S.objRow}>
        {objProgress.map((p, i) => (
          <ObjectiveChip key={i} obj={p.obj} progress={p.prog} done={p.done} />
        ))}
      </View>

      {/* Board */}
      <View style={S.boardOuter}>
        <View style={[S.boardInner, { width: BOARD_PX, height: BOARD_PX }]}>

          {/* Checkerboard */}
          {Array.from({ length: GRID }).map((_, r) =>
            Array.from({ length: GRID }).map((_, c) => (
              <View key={`bg_${r}_${c}`} style={[S.cellBg, {
                left: c * CELL, top: r * CELL, width: CELL, height: CELL,
                backgroundColor: (r + c) % 2 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.03)',
              }]} />
            ))
          )}

          {/* Beam overlays */}
          {beams.map((beam, i) => (
            <React.Fragment key={`beam_${i}`}>
              {(beam.type === 'h' || beam.type === 'cross') && (
                <View style={[S.beamH, { top: beam.r * CELL, height: CELL, backgroundColor: beam.color + '55', borderTopWidth: 2, borderBottomWidth: 2, borderColor: beam.color + 'CC' }]} pointerEvents="none" />
              )}
              {(beam.type === 'v' || beam.type === 'cross') && (
                <View style={[S.beamV, { left: beam.c * CELL, width: CELL, backgroundColor: beam.color + '55', borderLeftWidth: 2, borderRightWidth: 2, borderColor: beam.color + 'CC' }]} pointerEvents="none" />
              )}
              {beam.type === 'bomb' && (
                <View style={{ position:'absolute', left:Math.max(0,(beam.c-1)*CELL), top:Math.max(0,(beam.r-1)*CELL), width:CELL*3, height:CELL*3, borderRadius:CELL*1.5, backgroundColor:beam.color+'35', borderWidth:3, borderColor:beam.color+'BB' }} pointerEvents="none" />
              )}
              {beam.type === 'rainbow' && (
                <View style={{ position:'absolute', left:0, top:0, width:BOARD_PX, height:BOARD_PX, backgroundColor:beam.color+'28', borderRadius:14 }} pointerEvents="none" />
              )}
            </React.Fragment>
          ))}

          {/* Candies */}
          {board.map((row, r) =>
            row.map((cellVal, c) => {
              const k = `${r},${c}`;
              const isSel  = selected?.[0] === r && selected?.[1] === c;
              const isExpl = exploding.has(k);
              const isNew  = newCells.has(k);
              const special = isSpecial(cellVal);
              const modVal = modBoard[r]?.[c] ?? 0;
              const isBox  = cellVal === BOX_CELL || modVal === 3;
              return (
                <TouchableOpacity
                  key={k}
                  onPress={() => handleTap(r, c)}
                  activeOpacity={isBox ? 1 : 0.82}
                  style={[
                    S.cell,
                    { left: c * CELL, top: r * CELL, width: CELL, height: CELL },
                    isSel  && !isBox && S.cellSelected,
                    isExpl && S.cellExploding,
                    isNew  && S.cellNew,
                    special && !isExpl && !isSel && S.cellSpecial,
                  ]}
                >
                  <CandyIcon cellVal={cellVal} size={CELL - 4} flash={isExpl} pulseScale={special ? pulseScale : undefined} />
                  {!isBox && !isExpl && modVal > 0 && modVal < 3 && <IceOverlay size={CELL - 4} layers={modVal} />}
                </TouchableOpacity>
              );
            })
          )}

          {/* Particles */}
          {particles.map(p => (
            <Animated.View key={p.id} style={[S.particle, {
              width: p.sz, height: p.sz, borderRadius: p.sz / 2, backgroundColor: p.color,
              transform: [{ translateX: p.x }, { translateY: p.y }, { scale: p.sc }],
              opacity: p.op,
            }]} />
          ))}

          {/* Combo messages */}
          {comboMsgs.map(msg => (
            <Animated.Text key={msg.id} style={[S.comboText, {
              color: msg.color,
              transform: [{ translateY: msg.y }, { scale: msg.sc }],
              opacity: msg.op,
            }]}>
              {msg.text}
            </Animated.Text>
          ))}
        </View>
      </View>

      {/* Pause overlay */}
      {screen === 'paused' && (
        <View style={S.overlay}>
          <View style={S.pauseCard}>
            <Text style={S.pauseTitle}>PAUSED</Text>
            <Text style={S.pauseStat}>Level  {currentLevel}</Text>
            <Text style={S.pauseStat}>Score  {score.toLocaleString()}</Text>
            <Text style={S.pauseStat}>Moves  {moves}</Text>
            <TouchableOpacity style={[S.btnPrimary, { marginTop: 24 }]} onPress={() => setScreen('playing')} activeOpacity={0.85}>
              <LinearGradient colors={['#2ECC71','#3498DB']} style={S.btnInner} start={{x:0,y:0}} end={{x:1,y:0}}>
                <Text style={S.btnPrimaryText}>▶  Resume</Text>
              </LinearGradient>
            </TouchableOpacity>
            <TouchableOpacity style={[S.btnSecondary, { marginTop: 12 }]} onPress={() => startLevel(currentLevel)} activeOpacity={0.85}>
              <Text style={S.btnSecondaryText}>🔄  Restart Level</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[S.btnSecondary, { marginTop: 8 }]} onPress={() => setScreen('levelmap')} activeOpacity={0.85}>
              <Text style={S.btnSecondaryText}>🗺  Level Map</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </LinearGradient>
  );
}

// ═══════════════════════════════════════════════════════════════
// STYLES
// ═══════════════════════════════════════════════════════════════

const S = StyleSheet.create({
  root:   { flex: 1 },
  center: { flex: 1, alignItems: 'center' },

  // Menu
  titleRow:   { flexDirection: 'row', marginBottom: 2 },
  titleBig:   { fontSize: 54, fontWeight: '900', letterSpacing: 1 },
  titleBlitz: { fontSize: 36, fontWeight: '900', color: '#FFD700', letterSpacing: 14, marginBottom: 6 },
  tagline:    { fontSize: 13, color: 'rgba(255,255,255,0.5)', letterSpacing: 2, marginBottom: 16 },
  showcase:   { flexDirection: 'row', marginBottom: 10, gap: 6 },
  showcaseItem: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  specialsRow:  { flexDirection: 'row', marginBottom: 16, gap: 10 },
  specialTag:   { alignItems: 'center', gap: 4 },
  specialLbl:   { fontSize: 9, color: 'rgba(255,255,255,0.55)', fontWeight: '700', letterSpacing: 1 },

  bestBadge: { backgroundColor:'rgba(255,215,0,0.12)', borderWidth:1, borderColor:'rgba(255,215,0,0.4)', borderRadius:14, paddingHorizontal:28, paddingVertical:10, alignItems:'center', marginBottom:20 },
  bestBadgeLabel: { fontSize:10, color:'#FFD700', fontWeight:'800', letterSpacing:2, marginBottom:2 },
  bestBadgeValue: { fontSize:24, color:'#FFD700', fontWeight:'900' },

  btnPrimary:     { width: 220, borderRadius: 32, overflow: 'hidden', marginTop: 8, elevation: 8 },
  btnInner:       { paddingVertical: 16, paddingHorizontal: 32, alignItems: 'center' },
  btnPrimaryText: { fontSize: 18, fontWeight: '900', color: '#fff', letterSpacing: 2 },
  btnSecondary:   { marginTop: 10, paddingVertical: 12, paddingHorizontal: 28, borderRadius: 26, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.25)' },
  btnSecondaryText: { fontSize: 15, fontWeight: '700', color: 'rgba(255,255,255,0.75)', letterSpacing: 1 },

  // Level Map
  mapHeader: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', paddingHorizontal:16, paddingBottom:8 },
  mapTitle:  { fontSize:20, fontWeight:'900', color:'#FFD700', letterSpacing:3 },
  backBtn:   { width:44, height:44, borderRadius:22, backgroundColor:'rgba(255,255,255,0.12)', alignItems:'center', justifyContent:'center' },
  backBtnText: { fontSize:20, color:'#fff', fontWeight:'700' },
  mapScroll: { paddingHorizontal: 20, paddingTop: 8 },

  worldSection: { marginBottom: 24 },
  worldHeader:  { flexDirection:'row', alignItems:'center', marginBottom:12, borderBottomWidth:1, paddingBottom:6, gap:8 },
  worldDot:     { width:10, height:10, borderRadius:5 },
  worldLabel:   { fontSize:11, fontWeight:'900', letterSpacing:2 },
  levelGrid:    { position:'relative', height: 0 },  // height set dynamically

  levelNode: { position:'absolute', alignItems:'center', justifyContent:'center', backgroundColor:'rgba(255,255,255,0.06)', borderWidth:2, borderColor:'rgba(255,255,255,0.15)' },
  levelNodeLocked:   { backgroundColor:'rgba(255,255,255,0.03)', borderColor:'rgba(255,255,255,0.08)' },
  levelNodeUnlocked: { backgroundColor:'rgba(255,255,255,0.12)', borderColor:'rgba(255,255,255,0.35)' },
  levelNodeDone:     { backgroundColor:'rgba(46,204,113,0.2)', borderColor:'rgba(46,204,113,0.6)' },
  levelNodeNum:  { fontSize:16, fontWeight:'900', color:'#fff' },
  levelNodeLock: { fontSize:16 },

  // Settings
  settingsHeading: { fontSize:30, fontWeight:'900', color:'#FFD700', letterSpacing:5, marginBottom:32 },
  settingRow: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', width:'100%', paddingVertical:16, borderBottomWidth:StyleSheet.hairlineWidth, borderBottomColor:'rgba(255,255,255,0.12)' },
  settingLabel: { fontSize:16, color:'#fff', fontWeight:'600' },
  settingVal:   { fontSize:14, color:'#FFD700', fontWeight:'800' },
  toggle:    { paddingHorizontal:18, paddingVertical:8, borderRadius:20, backgroundColor:'rgba(255,255,255,0.1)', borderWidth:1, borderColor:'rgba(255,255,255,0.2)' },
  toggleOn:  { backgroundColor:'rgba(46,204,113,0.3)', borderColor:'#2ECC71' },
  toggleTxt: { fontSize:13, fontWeight:'800', color:'#fff' },

  // Game Over / Level Failed
  goTitle:    { fontSize:36, fontWeight:'900', color:'#FF4B6E', letterSpacing:2, marginBottom:4 },
  goSubtitle: { fontSize:16, color:'rgba(255,255,255,0.55)', fontWeight:'700', marginBottom:24 },
  goCard:     { backgroundColor:'rgba(255,255,255,0.07)', borderWidth:1, borderColor:'rgba(255,255,255,0.12)', borderRadius:24, paddingVertical:28, paddingHorizontal:40, alignItems:'center', width:280, marginBottom:32 },
  goLabel:    { fontSize:10, color:'rgba(255,255,255,0.45)', fontWeight:'800', letterSpacing:2, marginBottom:4 },
  goScore:    { fontSize:48, color:'#fff', fontWeight:'900', lineHeight:52 },
  divider:    { width:'100%', height:StyleSheet.hairlineWidth, backgroundColor:'rgba(255,255,255,0.15)', marginVertical:16 },

  // Level Complete
  levelCompleteTitle:    { fontSize:16, color:'rgba(255,255,255,0.55)', fontWeight:'800', letterSpacing:4, marginBottom:2 },
  levelCompleteSubtitle: { fontSize:40, fontWeight:'900', color:'#FFD700', letterSpacing:3, marginBottom:12 },
  starsRow:  { flexDirection:'row', gap:8, marginBottom:8 },
  bigStar:   { fontSize:48 },
  bigStarEmpty: { opacity:0.2 },
  newBestTag: { fontSize:14, color:'#FFD700', fontWeight:'900', marginBottom:12 },
  lcCard: { backgroundColor:'rgba(255,255,255,0.07)', borderWidth:1, borderColor:'rgba(255,255,255,0.12)', borderRadius:20, paddingVertical:20, paddingHorizontal:32, width:280, marginBottom:24 },
  lcRow:  { flexDirection:'row', justifyContent:'space-between', alignItems:'center', marginBottom:8 },
  lcLabel: { fontSize:10, color:'rgba(255,255,255,0.45)', fontWeight:'800', letterSpacing:1.5 },
  lcValue: { fontSize:18, color:'#fff', fontWeight:'900' },

  // HUD
  hud:      { flexDirection:'row', alignItems:'center', justifyContent:'space-between', paddingHorizontal:20, paddingBottom:4 },
  hudStat:  { alignItems:'center', minWidth:80 },
  hudLabel: { fontSize:9, color:'rgba(255,255,255,0.45)', fontWeight:'800', letterSpacing:2 },
  hudValue: { fontSize:22, color:'#fff', fontWeight:'900' },
  hudScoreRow: { alignItems:'center', marginBottom:2 },
  hudScoreText: { fontSize:20, color:'#FFD700', fontWeight:'900' },
  pauseBtn:  { width:44, height:44, borderRadius:22, backgroundColor:'rgba(255,255,255,0.12)', alignItems:'center', justifyContent:'center', borderWidth:1, borderColor:'rgba(255,255,255,0.2)' },
  pauseIcon: { fontSize:16, color:'#fff' },
  movesBarTrack: { height:4, marginHorizontal:20, marginBottom:4, backgroundColor:'rgba(255,255,255,0.1)', borderRadius:2, overflow:'hidden' },
  movesBarFill:  { height:'100%', borderRadius:2 },

  // Objectives
  objRow:  { flexDirection:'row', flexWrap:'wrap', justifyContent:'center', gap:6, marginBottom:6, paddingHorizontal:10 },
  objChip: { flexDirection:'row', alignItems:'center', gap:4, paddingHorizontal:10, paddingVertical:4, borderRadius:20, backgroundColor:'rgba(255,255,255,0.08)', borderWidth:1, borderColor:'rgba(255,255,255,0.15)' },
  objChipDone: { backgroundColor:'rgba(46,204,113,0.15)', borderColor:'rgba(46,204,113,0.4)' },
  objIcon:  { fontSize:13 },
  objLabel: { fontSize:11, fontWeight:'800', color:'rgba(255,255,255,0.75)' },

  // Board
  boardOuter: { flex:1, alignItems:'center', justifyContent:'center' },
  boardInner: { position:'relative', backgroundColor:'rgba(255,255,255,0.04)', borderRadius:14, overflow:'hidden', borderWidth:1, borderColor:'rgba(255,255,255,0.1)' },
  cellBg:    { position:'absolute' },
  cell:      { position:'absolute', alignItems:'center', justifyContent:'center', padding:2 },
  cellSelected:  { backgroundColor:'rgba(255,255,255,0.22)', borderRadius:10, borderWidth:2, borderColor:'rgba(255,255,255,0.9)' },
  cellExploding: { backgroundColor:'rgba(255,255,255,0.6)', borderRadius:10 },
  cellNew:       { backgroundColor:'rgba(255,255,255,0.08)', borderRadius:10 },
  cellSpecial:   { backgroundColor:'rgba(255,255,255,0.06)', borderRadius:10 },

  // Beams
  beamH: { position:'absolute', left:0, right:0 },
  beamV: { position:'absolute', top:0, bottom:0 },

  // Particles
  particle: { position:'absolute', left:0, top:0 },

  // Combo
  comboText: { position:'absolute', alignSelf:'center', left:BOARD_PX*0.2, right:BOARD_PX*0.2, top:BOARD_PX*0.4, textAlign:'center', fontSize:26, fontWeight:'900', letterSpacing:2 },

  // Pause overlay
  overlay:   { position:'absolute', top:0, left:0, right:0, bottom:0, backgroundColor:'rgba(8,0,24,0.88)', alignItems:'center', justifyContent:'center' },
  pauseCard: { backgroundColor:'rgba(255,255,255,0.07)', borderWidth:1, borderColor:'rgba(255,255,255,0.14)', borderRadius:28, paddingVertical:32, paddingHorizontal:40, alignItems:'center', width:290 },
  pauseTitle: { fontSize:32, fontWeight:'900', color:'#FFD700', letterSpacing:5, marginBottom:14 },
  pauseStat:  { fontSize:15, color:'rgba(255,255,255,0.65)', fontWeight:'600', marginBottom:4 },
});
