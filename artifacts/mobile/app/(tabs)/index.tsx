// Sugar Blitz — Complete Match-3 Candy Game
// Single-file implementation: logic, UI, animations, screens

import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Animated,
  StatusBar,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Polygon, Path, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';

// ═══════════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════════

const GRID = 8;
const TYPES = 6;
const MAX_MOVES = 30;
const EXPLODE_MS = 380;
const DROP_MS = 160;

const { width: SW } = Dimensions.get('window');
const BOARD_MARGIN = 16;
const CELL = Math.floor((SW - BOARD_MARGIN * 2) / GRID);
const BOARD_PX = CELL * GRID;

// [primary, shine, shadow]
const CANDY: [string, string, string][] = [
  ['#FF4B6E', '#FF8FAB', '#B31540'], // 0 Ruby     – circle
  ['#FF8C00', '#FFB347', '#B35F00'], // 1 Amber    – diamond
  ['#FFD700', '#FFE880', '#B09200'], // 2 Gold      – star
  ['#2ECC71', '#82E0AA', '#1A8A46'], // 3 Jade      – rounded square
  ['#3498DB', '#85C1E9', '#1A5F96'], // 4 Sapphire  – hexagon
  ['#9B59B6', '#C39BD3', '#6C3483'], // 5 Amethyst  – heart
];

// ═══════════════════════════════════════════════════════════════════
// PURE GAME LOGIC
// ═══════════════════════════════════════════════════════════════════

type Board = number[][];
type Screen = 'menu' | 'playing' | 'paused' | 'settings' | 'gameover';

function mkBoard(): Board {
  const b: Board = [];
  for (let r = 0; r < GRID; r++) {
    b[r] = [];
    for (let c = 0; c < GRID; c++) {
      let t: number;
      do {
        t = Math.floor(Math.random() * TYPES);
      } while (
        (c >= 2 && b[r][c - 1] === t && b[r][c - 2] === t) ||
        (r >= 2 && b[r - 1][c] === t && b[r - 2][c] === t)
      );
      b[r][c] = t;
    }
  }
  return b;
}

function findMatches(b: Board): Set<string> {
  const s = new Set<string>();
  // Horizontal
  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID - 2; c++) {
      if (b[r][c] >= 0 && b[r][c] === b[r][c + 1] && b[r][c] === b[r][c + 2]) {
        let n = 3;
        while (c + n < GRID && b[r][c + n] === b[r][c]) n++;
        for (let i = 0; i < n; i++) s.add(`${r},${c + i}`);
      }
    }
  }
  // Vertical
  for (let c = 0; c < GRID; c++) {
    for (let r = 0; r < GRID - 2; r++) {
      if (b[r][c] >= 0 && b[r][c] === b[r + 1][c] && b[r][c] === b[r + 2][c]) {
        let n = 3;
        while (r + n < GRID && b[r + n][c] === b[r][c]) n++;
        for (let i = 0; i < n; i++) s.add(`${r + i},${c}`);
      }
    }
  }
  return s;
}

function removeAndDrop(b: Board, matches: Set<string>): { board: Board; newKeys: Set<string> } {
  const nb = b.map(row => [...row]);
  for (const k of matches) {
    const [r, c] = k.split(',').map(Number);
    nb[r][c] = -1;
  }
  const newKeys = new Set<string>();
  for (let c = 0; c < GRID; c++) {
    let wr = GRID - 1;
    for (let r = GRID - 1; r >= 0; r--) {
      if (nb[r][c] >= 0) {
        if (wr !== r) { nb[wr][c] = nb[r][c]; nb[r][c] = -1; }
        wr--;
      }
    }
    while (wr >= 0) {
      nb[wr][c] = Math.floor(Math.random() * TYPES);
      newKeys.add(`${wr},${c}`);
      wr--;
    }
  }
  return { board: nb, newKeys };
}

function swapCells(b: Board, r1: number, c1: number, r2: number, c2: number): Board {
  const nb = b.map(row => [...row]);
  [nb[r1][c1], nb[r2][c2]] = [nb[r2][c2], nb[r1][c1]];
  return nb;
}

function isAdj(r1: number, c1: number, r2: number, c2: number): boolean {
  return (Math.abs(r1 - r2) + Math.abs(c1 - c2)) === 1;
}

// ═══════════════════════════════════════════════════════════════════
// CANDY SVG ICONS
// ═══════════════════════════════════════════════════════════════════

// Precomputed SVG paths/points on a 32×32 canvas
const STAR_PTS = '16,3 19.5,11.2 28.4,12 21.7,17.8 23.6,26.5 16,22 8.4,26.5 10.3,17.8 3.6,12 12.5,11.2';
const HEX_PTS  = '29,16 22.5,4.7 9.5,4.7 3,16 9.5,27.3 22.5,27.3';
const HEART_D  = 'M 16 8 C 16 8 14 2 8 2 C 2 2 2 9 2 12 C 2 20 10 24 16 30 C 22 24 30 20 30 12 C 30 9 30 2 24 2 C 18 2 16 8 16 8 Z';

function CandyIcon({ type, size, flash }: { type: number; size: number; flash?: boolean }) {
  if (type < 0) return <View style={{ width: size, height: size }} />;
  const [main, shine, shadow] = CANDY[type % TYPES];
  const fill = flash ? '#ffffff' : main;

  let body: React.ReactNode;
  switch (type) {
    case 0: body = <Circle cx={16} cy={16} r={13} fill={fill} />; break;
    case 1: body = <Polygon points="16,2 30,16 16,30 2,16" fill={fill} />; break;
    case 2: body = <Polygon points={STAR_PTS} fill={fill} />; break;
    case 3: body = <Rect x={2} y={2} width={28} height={28} rx={7} ry={7} fill={fill} />; break;
    case 4: body = <Polygon points={HEX_PTS} fill={fill} />; break;
    default: body = <Path d={HEART_D} fill={fill} />; break;
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      {!flash && <Circle cx={16} cy={20} r={12} fill={shadow} opacity={0.45} />}
      {body}
      {!flash && <Circle cx={11} cy={11} r={4} fill={shine} opacity={0.65} />}
    </Svg>
  );
}

// ═══════════════════════════════════════════════════════════════════
// PARTICLE TYPE
// ═══════════════════════════════════════════════════════════════════

type Particle = {
  id: string;
  x: Animated.Value;
  y: Animated.Value;
  op: Animated.Value;
  color: string;
  sz: number;
};

// ═══════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════

export default function SugarBlitz() {
  const insets = useSafeAreaInsets();

  // Screen routing
  const [screen, setScreen]   = useState<Screen>('menu');

  // Game state
  const [board, setBoard]       = useState<Board>(mkBoard);
  const [score, setScore]       = useState(0);
  const [moves, setMoves]       = useState(MAX_MOVES);
  const [bestScore, setBestScore] = useState(0);
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [exploding, setExploding] = useState<Set<string>>(new Set());
  const [newCells, setNewCells]   = useState<Set<string>>(new Set());
  const [particles, setParticles] = useState<Particle[]>([]);
  const [processing, setProcessing] = useState(false);
  const [soundOn, setSoundOn]   = useState(true);
  const [isNewBest, setIsNewBest] = useState(false);

  // Refs so callbacks always see latest values
  const scoreRef = useRef(0);
  const boardRef = useRef<Board>(board);
  boardRef.current = board;

  // Load best score
  useEffect(() => {
    AsyncStorage.getItem('sugar_blitz_best').then(v => {
      if (v) setBestScore(parseInt(v, 10));
    });
  }, []);

  // Game over trigger: fires when moves hit 0 and chains finish
  useEffect(() => {
    if (moves <= 0 && !processing && screen === 'playing') {
      const final = scoreRef.current;
      setBestScore(prev => {
        const nb = Math.max(prev, final);
        if (nb > prev) setIsNewBest(true);
        AsyncStorage.setItem('sugar_blitz_best', String(nb));
        return nb;
      });
      setTimeout(() => setScreen('gameover'), 700);
    }
  }, [moves, processing, screen]);

  // ─── Particle emitter ───────────────────────────────────────────
  function emitParticles(matches: Set<string>, b: Board) {
    const keys = [...matches].slice(0, 10);
    const fresh: Particle[] = [];

    keys.forEach(key => {
      const [r, c] = key.split(',').map(Number);
      const bx = c * CELL + CELL / 2;
      const by = r * CELL + CELL / 2;
      const t  = b[r]?.[c] ?? 0;
      const color = CANDY[Math.max(0, t) % TYPES][0];

      for (let i = 0; i < 3; i++) {
        const angle = (Math.PI * 2 / 3) * i + Math.random() * 1.2;
        const dist  = 20 + Math.random() * 40;
        const dx = Math.cos(angle) * dist;
        const dy = Math.sin(angle) * dist - 20;

        const x  = new Animated.Value(bx);
        const y  = new Animated.Value(by);
        const op = new Animated.Value(1);
        const id = `${Date.now()}_${key}_${i}_${Math.random()}`;
        const sz = 5 + Math.random() * 7;

        fresh.push({ id, x, y, op, color, sz });

        Animated.parallel([
          Animated.timing(x,  { toValue: bx + dx, duration: 520, useNativeDriver: true }),
          Animated.timing(y,  { toValue: by + dy, duration: 520, useNativeDriver: true }),
          Animated.timing(op, { toValue: 0,        duration: 520, useNativeDriver: true }),
        ]).start();
      }
    });

    setParticles(prev => [...prev, ...fresh]);
    const ids = new Set(fresh.map(p => p.id));
    setTimeout(() => setParticles(prev => prev.filter(p => !ids.has(p.id))), 620);
  }

  // ─── Chain-reaction processor (via ref so it can self-recurse) ──
  const processFn = useRef<(b: Board, s: number, m: number) => void>();
  processFn.current = (b: Board, currentScore: number, multiplier: number) => {
    const matches = findMatches(b);
    if (matches.size === 0) {
      setBoard(b);
      setProcessing(false);
      return;
    }

    const earned = matches.size * 10 * multiplier;
    const ns = currentScore + earned;
    scoreRef.current = ns;
    setScore(ns);

    emitParticles(matches, b);
    setExploding(matches);
    if (soundOn) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    setTimeout(() => {
      const { board: dropped, newKeys } = removeAndDrop(b, matches);
      setExploding(new Set());
      setNewCells(newKeys);
      setBoard(dropped);

      setTimeout(() => {
        setNewCells(new Set());
        processFn.current?.(dropped, ns, multiplier + 1);
      }, DROP_MS);
    }, EXPLODE_MS);
  };

  // ─── Cell tap handler ───────────────────────────────────────────
  function handleTap(r: number, c: number) {
    if (processing || screen !== 'playing') return;

    if (!selected) {
      setSelected([r, c]);
      Haptics.selectionAsync().catch(() => {});
      return;
    }

    const [sr, sc] = selected;
    if (sr === r && sc === c) { setSelected(null); return; }

    if (!isAdj(sr, sc, r, c)) {
      setSelected([r, c]);
      Haptics.selectionAsync().catch(() => {});
      return;
    }

    setSelected(null);
    const curr    = boardRef.current;
    const swapped = swapCells(curr, sr, sc, r, c);
    const matches = findMatches(swapped);

    if (matches.size === 0) {
      // Invalid swap — show briefly then revert
      setBoard(swapped);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setTimeout(() => setBoard(curr), 260);
      return;
    }

    // Valid swap
    const nm = moves - 1;
    setMoves(nm);
    setProcessing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    processFn.current?.(swapped, scoreRef.current, 1);
  }

  // ─── Start / Restart game ───────────────────────────────────────
  function startGame() {
    const b = mkBoard();
    setBoard(b);
    scoreRef.current = 0;
    setScore(0);
    setMoves(MAX_MOVES);
    setSelected(null);
    setExploding(new Set());
    setNewCells(new Set());
    setParticles([]);
    setProcessing(false);
    setIsNewBest(false);
    setScreen('playing');
  }

  // ─── Inset helpers ──────────────────────────────────────────────
  const topPad = insets.top + (Platform.OS === 'web' ? 67 : 0);
  const botPad = insets.bottom + (Platform.OS === 'web' ? 34 : 0);

  // ═════════════════════════════════════════════════════════════════
  // SCREEN: MENU
  // ═════════════════════════════════════════════════════════════════
  if (screen === 'menu') {
    return (
      <LinearGradient colors={['#100028', '#3a006a', '#100028']} style={S.root}>
        <StatusBar hidden />
        <View style={[S.center, { paddingTop: topPad + 32, paddingBottom: botPad + 16 }]}>

          {/* Logo */}
          <View style={S.titleRow}>
            {['S','u','g','a','r'].map((ch, i) => (
              <Text key={i} style={[S.titleBig, { color: CANDY[i % TYPES][0] }]}>{ch}</Text>
            ))}
          </View>
          <Text style={S.titleBlitz}>BLITZ</Text>
          <Text style={S.tagline}>Match · Blast · Chain!</Text>

          {/* Candy showcase */}
          <View style={S.showcase}>
            {Array.from({ length: TYPES }).map((_, t) => (
              <View key={t} style={S.showcaseItem}>
                <CandyIcon type={t} size={42} />
              </View>
            ))}
          </View>

          {/* Best score badge */}
          {bestScore > 0 && (
            <View style={S.bestBadge}>
              <Text style={S.bestBadgeLabel}>BEST SCORE</Text>
              <Text style={S.bestBadgeValue}>{bestScore.toLocaleString()}</Text>
            </View>
          )}

          {/* Play button */}
          <TouchableOpacity style={S.btnPrimary} onPress={startGame} activeOpacity={0.85}>
            <LinearGradient colors={['#FF4B6E', '#FF8C00']} style={S.btnInner} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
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

  // ═════════════════════════════════════════════════════════════════
  // SCREEN: SETTINGS
  // ═════════════════════════════════════════════════════════════════
  if (screen === 'settings') {
    return (
      <LinearGradient colors={['#100028', '#3a006a', '#100028']} style={S.root}>
        <StatusBar hidden />
        <View style={[S.center, { paddingTop: topPad + 48, paddingBottom: botPad + 16, paddingHorizontal: 32 }]}>
          <Text style={S.settingsHeading}>SETTINGS</Text>

          <View style={S.settingRow}>
            <Text style={S.settingLabel}>🔊  Sound & Haptics</Text>
            <TouchableOpacity
              style={[S.toggle, soundOn && S.toggleOn]}
              onPress={() => setSoundOn(v => !v)}
            >
              <Text style={S.toggleTxt}>{soundOn ? 'ON' : 'OFF'}</Text>
            </TouchableOpacity>
          </View>

          <View style={S.settingRow}>
            <Text style={S.settingLabel}>🏆  Best Score</Text>
            <Text style={S.settingVal}>{bestScore.toLocaleString()}</Text>
          </View>

          <TouchableOpacity
            style={[S.settingRow, { borderBottomWidth: 0, marginTop: 8 }]}
            onPress={() => {
              setBestScore(0);
              AsyncStorage.removeItem('sugar_blitz_best');
            }}
          >
            <Text style={[S.settingLabel, { color: '#FF4B6E' }]}>Reset Best Score</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[S.btnPrimary, { marginTop: 40 }]} onPress={() => setScreen('menu')} activeOpacity={0.85}>
            <LinearGradient colors={['#3498DB', '#9B59B6']} style={S.btnInner} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
              <Text style={S.btnPrimaryText}>←  Back</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    );
  }

  // ═════════════════════════════════════════════════════════════════
  // SCREEN: GAME OVER
  // ═════════════════════════════════════════════════════════════════
  if (screen === 'gameover') {
    return (
      <LinearGradient colors={['#100028', '#3a006a', '#100028']} style={S.root}>
        <StatusBar hidden />
        <View style={[S.center, { paddingTop: topPad + 32, paddingBottom: botPad + 16 }]}>
          <Text style={S.goTitle}>GAME OVER</Text>

          <View style={S.goCard}>
            <Text style={S.goLabel}>YOUR SCORE</Text>
            <Text style={S.goScore}>{score.toLocaleString()}</Text>
            {isNewBest && <Text style={S.newBestTag}>🏆  NEW BEST!</Text>}
            <View style={S.divider} />
            <Text style={S.goLabel}>BEST SCORE</Text>
            <Text style={S.goBest}>{bestScore.toLocaleString()}</Text>
          </View>

          <TouchableOpacity style={S.btnPrimary} onPress={startGame} activeOpacity={0.85}>
            <LinearGradient colors={['#FF4B6E', '#FF8C00']} style={S.btnInner} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
              <Text style={S.btnPrimaryText}>🔄  Play Again</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity style={[S.btnSecondary, { marginTop: 12 }]} onPress={() => setScreen('menu')} activeOpacity={0.85}>
            <Text style={S.btnSecondaryText}>⬅  Main Menu</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    );
  }

  // ═════════════════════════════════════════════════════════════════
  // SCREEN: PLAYING / PAUSED
  // ═════════════════════════════════════════════════════════════════
  const moveFrac = moves / MAX_MOVES;
  const barColor = moves <= 5 ? '#FF4B6E' : moves <= 10 ? '#FF8C00' : '#2ECC71';

  return (
    <LinearGradient colors={['#100028', '#2a0055', '#100028']} style={S.root}>
      <StatusBar hidden />

      {/* ── HUD ── */}
      <View style={[S.hud, { paddingTop: topPad + 8 }]}>
        <View style={S.hudStat}>
          <Text style={S.hudLabel}>SCORE</Text>
          <Text style={S.hudValue}>{score.toLocaleString()}</Text>
        </View>

        <TouchableOpacity
          style={S.pauseBtn}
          onPress={() => setScreen(screen === 'paused' ? 'playing' : 'paused')}
        >
          <Text style={S.pauseIcon}>{screen === 'paused' ? '▶' : '⏸'}</Text>
        </TouchableOpacity>

        <View style={S.hudStat}>
          <Text style={S.hudLabel}>MOVES</Text>
          <Text style={[S.hudValue, moves <= 5 && { color: '#FF4B6E' }]}>{moves}</Text>
        </View>
      </View>

      {/* Moves progress bar */}
      <View style={S.movesBarTrack}>
        <View style={[S.movesBarFill, { width: `${moveFrac * 100}%` as any, backgroundColor: barColor }]} />
      </View>

      {/* ── Board ── */}
      <View style={S.boardOuter}>
        <View style={[S.boardInner, { width: BOARD_PX, height: BOARD_PX }]}>

          {/* Checkerboard background tiles */}
          {Array.from({ length: GRID }).map((_, r) =>
            Array.from({ length: GRID }).map((_, c) => (
              <View
                key={`bg_${r}_${c}`}
                style={[
                  S.cellBg,
                  {
                    left: c * CELL, top: r * CELL,
                    width: CELL, height: CELL,
                    backgroundColor: (r + c) % 2 === 0
                      ? 'rgba(255,255,255,0.07)'
                      : 'rgba(255,255,255,0.03)',
                  },
                ]}
              />
            ))
          )}

          {/* Candy cells */}
          {board.map((row, r) =>
            row.map((type, c) => {
              const k = `${r},${c}`;
              const isSel   = selected?.[0] === r && selected?.[1] === c;
              const isExpl  = exploding.has(k);
              const isNew   = newCells.has(k);
              return (
                <TouchableOpacity
                  key={k}
                  onPress={() => handleTap(r, c)}
                  activeOpacity={0.82}
                  style={[
                    S.cell,
                    { left: c * CELL, top: r * CELL, width: CELL, height: CELL },
                    isSel  && S.cellSelected,
                    isExpl && S.cellExploding,
                    isNew  && S.cellNew,
                  ]}
                >
                  <CandyIcon type={type} size={CELL - 4} flash={isExpl} />
                </TouchableOpacity>
              );
            })
          )}

          {/* Particles */}
          {particles.map(p => (
            <Animated.View
              key={p.id}
              style={[
                S.particle,
                {
                  width: p.sz, height: p.sz,
                  borderRadius: p.sz / 2,
                  backgroundColor: p.color,
                  transform: [{ translateX: p.x }, { translateY: p.y }],
                  opacity: p.op,
                },
              ]}
            />
          ))}
        </View>
      </View>

      {/* Best score hint */}
      <Text style={[S.bestHint, { paddingBottom: botPad + 4 }]}>
        Best: {bestScore.toLocaleString()}
      </Text>

      {/* ── Pause Overlay ── */}
      {screen === 'paused' && (
        <View style={S.overlay}>
          <View style={S.pauseCard}>
            <Text style={S.pauseTitle}>PAUSED</Text>
            <Text style={S.pauseStat}>Score  {score.toLocaleString()}</Text>
            <Text style={S.pauseStat}>Moves  {moves}</Text>

            <TouchableOpacity
              style={[S.btnPrimary, { marginTop: 24 }]}
              onPress={() => setScreen('playing')}
              activeOpacity={0.85}
            >
              <LinearGradient colors={['#2ECC71', '#3498DB']} style={S.btnInner} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                <Text style={S.btnPrimaryText}>▶  Resume</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity style={[S.btnSecondary, { marginTop: 12 }]} onPress={() => setScreen('menu')} activeOpacity={0.85}>
              <Text style={S.btnSecondaryText}>⬅  Main Menu</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </LinearGradient>
  );
}

// ═══════════════════════════════════════════════════════════════════
// STYLES
// ═══════════════════════════════════════════════════════════════════

const S = StyleSheet.create({
  root: { flex: 1 },

  // ── Shared layout ──
  center: {
    flex: 1,
    alignItems: 'center',
  },

  // ── Menu / Settings / GameOver screens ──
  titleRow: { flexDirection: 'row', marginBottom: 2 },
  titleBig: {
    fontSize: 54,
    fontWeight: '900',
    letterSpacing: 1,
  },
  titleBlitz: {
    fontSize: 36,
    fontWeight: '900',
    color: '#FFD700',
    letterSpacing: 14,
    marginBottom: 6,
  },
  tagline: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.5)',
    letterSpacing: 2,
    marginBottom: 20,
  },
  showcase: {
    flexDirection: 'row',
    marginBottom: 20,
    gap: 6,
  },
  showcaseItem: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  bestBadge: {
    backgroundColor: 'rgba(255,215,0,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.4)',
    borderRadius: 14,
    paddingHorizontal: 28,
    paddingVertical: 10,
    alignItems: 'center',
    marginBottom: 24,
  },
  bestBadgeLabel: { fontSize: 10, color: '#FFD700', fontWeight: '800', letterSpacing: 2, marginBottom: 2 },
  bestBadgeValue: { fontSize: 28, color: '#FFD700', fontWeight: '900' },

  btnPrimary: {
    width: 220,
    borderRadius: 32,
    overflow: 'hidden',
    marginTop: 8,
    elevation: 8,
  },
  btnInner: { paddingVertical: 16, paddingHorizontal: 32, alignItems: 'center' },
  btnPrimaryText: { fontSize: 18, fontWeight: '900', color: '#fff', letterSpacing: 2 },
  btnSecondary: {
    marginTop: 10,
    paddingVertical: 12,
    paddingHorizontal: 28,
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  btnSecondaryText: { fontSize: 15, fontWeight: '700', color: 'rgba(255,255,255,0.75)', letterSpacing: 1 },

  // Settings
  settingsHeading: {
    fontSize: 30,
    fontWeight: '900',
    color: '#FFD700',
    letterSpacing: 5,
    marginBottom: 36,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.12)',
  },
  settingLabel: { fontSize: 16, color: '#fff', fontWeight: '600' },
  settingVal:   { fontSize: 16, color: '#FFD700', fontWeight: '800' },
  toggle: {
    paddingHorizontal: 18, paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)',
  },
  toggleOn: { backgroundColor: 'rgba(46,204,113,0.3)', borderColor: '#2ECC71' },
  toggleTxt: { fontSize: 13, fontWeight: '800', color: '#fff' },

  // Game Over
  goTitle: {
    fontSize: 42,
    fontWeight: '900',
    color: '#FF4B6E',
    letterSpacing: 3,
    marginBottom: 28,
  },
  goCard: {
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 24,
    paddingVertical: 32,
    paddingHorizontal: 40,
    alignItems: 'center',
    width: 280,
    marginBottom: 32,
  },
  goLabel:    { fontSize: 10, color: 'rgba(255,255,255,0.45)', fontWeight: '800', letterSpacing: 2, marginBottom: 4 },
  goScore:    { fontSize: 56, color: '#fff', fontWeight: '900', lineHeight: 60 },
  newBestTag: { fontSize: 14, color: '#FFD700', fontWeight: '900', marginTop: 4 },
  divider:    { width: '100%', height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.15)', marginVertical: 20 },
  goBest:     { fontSize: 30, color: '#FFD700', fontWeight: '900' },

  // ── HUD ──
  hud: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 6,
  },
  hudStat:  { alignItems: 'center', minWidth: 90 },
  hudLabel: { fontSize: 10, color: 'rgba(255,255,255,0.45)', fontWeight: '800', letterSpacing: 2 },
  hudValue: { fontSize: 26, color: '#fff', fontWeight: '900' },
  pauseBtn: {
    width: 46, height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)',
  },
  pauseIcon: { fontSize: 18, color: '#fff' },

  movesBarTrack: {
    height: 4,
    marginHorizontal: 20,
    marginBottom: 10,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  movesBarFill: { height: '100%', borderRadius: 2 },

  // ── Board ──
  boardOuter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  boardInner: {
    position: 'relative',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  cellBg: { position: 'absolute' },
  cell: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  cellSelected: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  cellExploding: {
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderRadius: 10,
  },
  cellNew: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 10,
  },

  // Particles
  particle: { position: 'absolute', left: 0, top: 0 },

  // Best hint
  bestHint: {
    textAlign: 'center',
    color: 'rgba(255,255,255,0.25)',
    fontSize: 12,
    fontWeight: '600',
    paddingTop: 6,
  },

  // ── Pause overlay ──
  overlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(8,0,24,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseCard: {
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 28,
    paddingVertical: 36,
    paddingHorizontal: 40,
    alignItems: 'center',
    width: 290,
  },
  pauseTitle: { fontSize: 34, fontWeight: '900', color: '#FFD700', letterSpacing: 5, marginBottom: 16 },
  pauseStat:  { fontSize: 16, color: 'rgba(255,255,255,0.65)', fontWeight: '600', marginBottom: 4 },
});
