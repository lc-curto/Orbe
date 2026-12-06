import type { ColorPalette } from './types'

export type ColorPaletteOption = {
  value: ColorPalette
  label: string
  description: string
  swatches: [string, string, string]
}

export const colorPaletteOptions: ColorPaletteOption[] = [
  { value: 'obsidian', label: 'Obsidian', description: 'Executivo · Grafite e azul', swatches: ['#0B1118', '#2457D6', '#82AAFF'] },
  { value: 'paper', label: 'Paper', description: 'Editorial · Marfim e verde', swatches: ['#F5EFE4', '#52633C', '#A64E36'] },
  { value: 'pulse', label: 'Pulse', description: 'Digital · Violeta e lima', swatches: ['#100D24', '#5B3DF5', '#A3C900'] },
  { value: 'blush', label: 'Blush', description: 'Pastel · Rosa e lavanda', swatches: ['#FFF5F7', '#A83F70', '#C5A5D5'] },
]
