import regular from '@/assets/fonts/GoogleSans_400Regular.ttf'
import medium from '@/assets/fonts/GoogleSans_500Medium.ttf'
import bold from '@/assets/fonts/GoogleSans_600SemiBold.ttf'
import black from '@/assets/fonts/GoogleSans_700Bold.ttf'

export const fonts = { regular, medium, bold, black }

export type AppColors = {
  canvas: string
  surface: string
  elevated: string
  hover: string
  surfaceLow: string
  tonal: string
  onTonal: string
  ink: string
  muted: string
  quiet: string
  line: string
  brand: string
  onBrand: string
  danger: string
  success: string
  amber: string
  backdrop: string
}

// Neutral dark grey tonal ladder matching the reference screenshots and Android colors.xml.
const dark: AppColors = {
  canvas: '#060606',
  surface: '#18181A',
  elevated: '#232325',
  hover: '#3A3A3D',
  surfaceLow: '#141414',
  tonal: '#2C2C2E',
  onTonal: '#FCFCFC',
  ink: '#FCFCFC',
  muted: '#A6A6A8',
  quiet: '#A6A6A8',
  line: '#3C3C3F',
  brand: '#FCFCFC',
  onBrand: '#181818',
  danger: '#DB3B3E',
  success: '#17C964',
  amber: '#F7B750',
  backdrop: '#000000',
}

/** Flux is dark-only; every screen and native window shares this palette. */
export function useColors(): AppColors {
  return dark
}

export const shadows = {
  dockShadow: [
    { offsetX: 0, offsetY: 10, blurRadius: 28, spreadDistance: -4, color: 'rgba(0, 0, 0, 0.56)' },
  ] as const,
  menuShadow: [
    { offsetX: 0, offsetY: 8, blurRadius: 24, spreadDistance: -2, color: 'rgba(0, 0, 0, 0.52)' },
  ] as const,
  sheetShadow: [
    { offsetX: 0, offsetY: -8, blurRadius: 28, spreadDistance: 0, color: 'rgba(0, 0, 0, 0.58)' },
  ] as const,
  pillShadow: [
    { offsetX: 0, offsetY: 4, blurRadius: 14, spreadDistance: -2, color: 'rgba(0, 0, 0, 0.36)' },
  ] as const,
} as const

export const brandBlue = '#0485F7'

export function rgba(hex: string, alpha: number): number {
  const value = parseInt(hex.replace('#', ''), 16)
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  return ((r << 24) | (g << 16) | (b << 8) | Math.round(alpha * 255)) >>> 0
}

export function mixHex(a: string, b: string, amountOfB: number): string {
  const parse = (hex: string) => {
    const value = parseInt(hex.replace('#', ''), 16)
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
  }
  const [ar, ag, ab] = parse(a)
  const [br, bg, bb] = parse(b)
  const clamped = Math.max(0, Math.min(1, amountOfB))
  const mix = (x: number, y: number) => Math.round(x * (1 - clamped) + y * clamped)
  return `#${[mix(ar, br), mix(ag, bg), mix(ab, bb)].map((value) => value.toString(16).padStart(2, '0')).join('')}`
}

export function alphaColor(hex: string, alpha: number): string {
  const value = parseInt(hex.replace('#', ''), 16)
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function gradient(
  colors: number[],
  start: { x: number; y: number } = { x: 0, y: 0 },
  end: { x: number; y: number } = { x: 0, y: 1 },
  locations?: number[],
) {
  return locations
    ? { type: 'linear-gradient' as const, colors, start, end, locations }
    : { type: 'linear-gradient' as const, colors, start, end }
}

/**
 * Material-style artwork scrim: keeps the upper artwork crisp until `imageEnd`,
 * then continuously dissolves the poster through its ambient tint and down into
 * pure `canvas` black by `blackEnd` without a mid-gradient kink or seam.
 */
export function artworkFadeToCanvas(
  tint: string,
  canvas: string,
  imageEnd = 0.36,
  blackEnd = 0.82,
  stops = 32,
) {
  const hold = Math.max(0.05, Math.min(0.85, imageEnd))
  const end = Math.max(hold + 0.1, Math.min(1, blackEnd))
  const colors: number[] = []
  const locations: number[] = []
  const push = (color: string, alpha: number, at: number) => {
    colors.push(rgba(color, alpha))
    locations.push(Math.max(0, Math.min(1, at)))
  }
  push(tint, 0, 0)
  push(tint, 0, hold)
  for (let index = 1; index <= stops; index += 1) {
    const u = index / stops
    const alpha = 1 - Math.pow(1 - u, 2.2)
    const t = Math.max(0, Math.min(1, (u - 0.12) / 0.88))
    const colorMix = t * t * (3 - 2 * t)
    push(mixHex(tint, canvas, colorMix), alpha, hold + (end - hold) * u)
  }
  if (end < 1) push(canvas, 1, 1)
  return gradient(colors, { x: 0, y: 0 }, { x: 0, y: 1 }, locations)
}

export const motion = {
  fast: 140,
  base: 220,
  slow: 360,
}

export function timeLabel(value: number) {
  const n = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0))
  return n >= 3600
    ? `${Math.floor(n / 3600)}:${String(Math.floor(n / 60) % 60).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
    : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`
}

export function minutesLabel(minutes: number) {
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours}h ${rest}m` : `${hours}h`
}
