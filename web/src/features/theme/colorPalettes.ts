import type { ColorPalette } from './types'
export type ColorPaletteOption = { value: ColorPalette; label: string; description: string; swatches: [string, string, string] }
export const colorPaletteOptions: ColorPaletteOption[] = [
  { value: 'navy-gold', label: 'Azul-marinho e dourado', description: 'Marinho · marfim · dourado', swatches: ['#172D4D', '#F4F1EA', '#B58A45'] },
  { value: 'mint-coral', label: 'Menta e coral', description: 'Menta · azul profundo · coral', swatches: ['#CFE8E1', '#002941', '#FD6E6E'] },
  { value: 'cream-olive', label: 'Creme e oliva', description: 'Creme · oliva · terracota', swatches: ['#F5E8D9', '#3F5228', '#D8492E'] },
]
