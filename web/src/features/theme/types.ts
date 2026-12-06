export type ThemeMode = 'light' | 'dark' | 'system'

export const colorPaletteValues = ['obsidian', 'paper', 'pulse', 'blush'] as const
export type ColorPalette = (typeof colorPaletteValues)[number]

export function isColorPalette(value: string | null): value is ColorPalette {
  return colorPaletteValues.some((palette) => palette === value)
}
