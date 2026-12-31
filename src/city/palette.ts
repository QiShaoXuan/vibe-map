// 浅色（ARCHIVAL RAG）与深色（DEEP CYANOTYPE）双色板。
import type { ThemeMode } from '../shared/types.ts'

export interface VibePalette {
  name: string
  dark: boolean
  canvas: string
  paper: string
  paperRgb: [number, number, number]
  vellumRgb: [number, number, number]
  brightPaperRgb: [number, number, number]
  parcel: string
  parcelStroke: string
  parcelInner: string
  ground: string
  lotFill: string
  lotActive: string
  roadFillMajor: string
  roadFillMinor: string
  roadCenter: string
  roadCurb: string
  ink: string
  inkRgb: [number, number, number]
  ink2: string
  line: string
  muted: string
  labelBg: string
  badgeBg: string
  badgeStroke: string
  steel: string
  teal: string
  ochre: string
  terra: string
  rose: string
  copper: string
  viaduct: string
  viaductRgb: [number, number, number]
  conduit: string
  cycle: string
  cycleDeep: string
  temporal: string
  selectGood: string
  selectWarn: string
  grades: Record<'S' | 'A' | 'B' | 'C' | 'D', string>
  vfx: Record<'read' | 'edit' | 'write' | 'search' | 'command' | 'agent', string>
  plazaOuter: string
  plazaStroke: string
  plazaWater: string
  plazaWaterStroke: string
  plazaCore: string
  treeFillA: string
  treeFillB: string
  treeStroke: string
  treeTrunk: string
  shadow: string
  slabFill: string
  slabStroke: string
  ambient: {
    pedInk: string
    pedCoats: [string, string, string]
    cargoTop: string
    cargoSide: string
    cargoTape: string
    craftFillTop: string
    craftFillSide: string
    craftFillAccent: string
    craftInk: string
    craftAccent: string
    craftTrailJet: string
    craftTrailLine: string
    craftShadowAlpha: number
    vehBodyTop: string
    vehBodySide: string
    vehGlass: string
    vehAccents: [string, string, string]
    vehInk: string
    vehHeadlight: string
    vehTaillight: string
  }
}

export const PALETTES: Record<ThemeMode, VibePalette> = {
  light: {
    name: 'ARCHIVAL RAG',
    dark: false,
    canvas: '#fafafa',
    paper: '#f2efe9',
    paperRgb: [242, 239, 233],
    vellumRgb: [242, 239, 233],
    brightPaperRgb: [252, 253, 252],
    parcel: '#eae5dc',
    parcelStroke: 'rgba(138,131,122,0.28)',
    parcelInner: 'rgba(138,131,122,0.42)',
    ground: '#eeeae2',
    lotFill: '#faf9f7',
    lotActive: '#fcf6f0',
    roadFillMajor: 'rgba(156,150,145,0.13)',
    roadFillMinor: 'rgba(169,167,161,0.10)',
    roadCenter: 'rgba(119,114,105,0.36)',
    roadCurb: 'rgba(119,114,105,0.24)',
    ink: '#211f1c',
    inkRgb: [33, 31, 28],
    ink2: '#59554e',
    line: '#5c574d',
    muted: '#757066',
    labelBg: '#fafafa',
    badgeBg: 'rgba(252,252,252,0.96)',
    badgeStroke: 'rgba(57,57,57,0.18)',
    steel: '#5b7ea6',
    teal: '#56a896',
    ochre: '#cfa354',
    terra: '#c48864',
    rose: '#c26d68',
    copper: '#bf7248',
    viaduct: '#cc6b4d',
    viaductRgb: [191, 114, 72],
    conduit: '#368a8e',
    cycle: '#c84336',
    cycleDeep: '#a63a2b',
    temporal: '#9462a2',
    selectGood: '#416b94',
    selectWarn: '#b85f36',
    grades: { S: '#2f7865', A: '#1e8154', B: '#416b94', C: '#b85f36', D: '#a63a2b' },
    vfx: {
      read: '#36a896',
      edit: '#c44d3e',
      write: '#cfa354',
      search: '#5b7ea6',
      command: '#9462a2',
      agent: '#b82e3a',
    },
    plazaOuter: 'rgba(234,229,220,0.68)',
    plazaStroke: 'rgba(110,104,103,0.44)',
    plazaWater: 'rgba(194,222,220,0.52)',
    plazaWaterStroke: 'rgba(84,150,149,0.62)',
    plazaCore: 'rgba(242,248,248,0.88)',
    treeFillA: 'rgba(134,183,169,0.34)',
    treeFillB: 'rgba(208,184,141,0.36)',
    treeStroke: 'rgba(66,105,95,0.62)',
    treeTrunk: 'rgba(80,98,88,0.68)',
    shadow: 'rgba(37,53,74,0.09)',
    slabFill: 'rgba(75,95,112,0.07)',
    slabStroke: 'rgba(58,82,98,0.44)',
    ambient: {
      pedInk: 'rgba(62,58,52,0.82)',
      pedCoats: ['rgba(84,74,64,0.88)', 'rgba(46,118,106,0.86)', 'rgba(148,96,64,0.86)'],
      cargoTop: 'rgba(226,184,122,0.96)',
      cargoSide: 'rgba(191,134,76,0.94)',
      cargoTape: 'rgba(122,74,40,0.82)',
      craftFillTop: 'rgba(255,252,246,0.90)',
      craftFillSide: 'rgba(224,215,200,0.86)',
      craftFillAccent: 'rgba(34,137,119,0.34)',
      craftInk: 'rgba(54,52,48,0.86)',
      craftAccent: '#228977',
      craftTrailJet: 'rgba(255,255,255,',
      craftTrailLine: 'rgba(98,108,118,',
      craftShadowAlpha: 0.42,
      vehBodyTop: 'rgba(252,249,243,0.94)',
      vehBodySide: 'rgba(218,210,196,0.92)',
      vehGlass: 'rgba(96,138,154,0.52)',
      vehAccents: ['rgba(54,138,126,0.72)', 'rgba(191,114,72,0.74)', 'rgba(91,126,166,0.72)'],
      vehInk: 'rgba(54,50,45,0.82)',
      vehHeadlight: 'rgba(246,214,126,0.85)',
      vehTaillight: 'rgba(200,67,54,0.78)',
    },
  },
  dark: {
    name: 'DEEP CYANOTYPE',
    dark: true,
    canvas: '#0b121d',
    paper: '#0e1724',
    paperRgb: [14, 23, 36],
    vellumRgb: [19, 32, 50],
    brightPaperRgb: [22, 36, 56],
    parcel: '#132032',
    parcelStroke: 'rgba(112,158,204,0.22)',
    parcelInner: 'rgba(138,184,230,0.30)',
    ground: '#0b121d',
    lotFill: '#111d2d',
    lotActive: '#1a293e',
    roadFillMajor: 'rgba(112,158,204,0.12)',
    roadFillMinor: 'rgba(112,158,204,0.08)',
    roadCenter: 'rgba(138,184,230,0.34)',
    roadCurb: 'rgba(112,158,204,0.24)',
    ink: '#e4edf7',
    inkRgb: [228, 237, 247],
    ink2: '#8ca4bf',
    line: '#8ab8e6',
    muted: '#709ecc',
    labelBg: '#0b121d',
    badgeBg: 'rgba(14,23,36,0.94)',
    badgeStroke: 'rgba(138,184,230,0.28)',
    steel: '#6e97bf',
    teal: '#66c4c0',
    ochre: '#dec074',
    terra: '#d89e82',
    rose: '#cf8896',
    copper: '#e08e64',
    viaduct: '#e88364',
    viaductRgb: [224, 142, 100],
    conduit: '#4ab4c6',
    cycle: '#f06454',
    cycleDeep: '#d96858',
    temporal: '#c28ae0',
    selectGood: '#7bb0e4',
    selectWarn: '#e29064',
    grades: { S: '#5ec8aa', A: '#5ec8aa', B: '#7bb0e4', C: '#e29064', D: '#ec6e5e' },
    vfx: {
      read: '#4ad4be',
      edit: '#f06858',
      write: '#ebc264',
      search: '#72a6f0',
      command: '#c28ae0',
      agent: '#f04d5e',
    },
    plazaOuter: 'rgba(19,32,50,0.78)',
    plazaStroke: 'rgba(112,158,204,0.42)',
    plazaWater: 'rgba(74,180,198,0.26)',
    plazaWaterStroke: 'rgba(74,180,198,0.58)',
    plazaCore: 'rgba(112,188,210,0.22)',
    treeFillA: 'rgba(94,200,170,0.22)',
    treeFillB: 'rgba(222,192,116,0.22)',
    treeStroke: 'rgba(102,196,192,0.55)',
    treeTrunk: 'rgba(138,184,230,0.52)',
    shadow: 'rgba(4,8,16,0.34)',
    slabFill: 'rgba(110,151,191,0.12)',
    slabStroke: 'rgba(138,184,230,0.40)',
    ambient: {
      pedInk: 'rgba(196,226,252,0.88)',
      pedCoats: ['rgba(138,184,230,0.92)', 'rgba(102,212,202,0.90)', 'rgba(226,184,126,0.88)'],
      cargoTop: 'rgba(232,188,116,0.88)',
      cargoSide: 'rgba(182,124,68,0.82)',
      cargoTape: 'rgba(255,236,188,0.86)',
      craftFillTop: 'rgba(180,218,252,0.22)',
      craftFillSide: 'rgba(92,152,208,0.28)',
      craftFillAccent: 'rgba(90,208,226,0.44)',
      craftInk: 'rgba(214,236,255,0.92)',
      craftAccent: '#5ad0e2',
      craftTrailJet: 'rgba(182,226,255,',
      craftTrailLine: 'rgba(138,184,230,',
      craftShadowAlpha: 0.36,
      vehBodyTop: 'rgba(164,206,246,0.34)',
      vehBodySide: 'rgba(72,124,176,0.44)',
      vehGlass: 'rgba(90,208,226,0.42)',
      vehAccents: ['rgba(94,200,170,0.58)', 'rgba(224,142,100,0.62)', 'rgba(123,176,228,0.58)'],
      vehInk: 'rgba(206,232,255,0.88)',
      vehHeadlight: 'rgba(255,232,156,0.94)',
      vehTaillight: 'rgba(240,100,84,0.90)',
    },
  },
}

export function resolvePalette(theme: ThemeMode | string = 'light'): VibePalette {
  return theme === 'dark' ? PALETTES.dark : PALETTES.light
}
