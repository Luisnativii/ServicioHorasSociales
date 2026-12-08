export const hourCategories = {
  HABILIDADES_BLANDAS: 'Habilidades blandas',
  TERRITORIO: 'Territorio',
  PROFESIONALIZANTES: 'Profesionalizantes',
} satisfies Record<string, string>;

export function hourCategoryLabel(code: string | null) {
  return Object.entries(hourCategories).find(([key]) => key === code)?.[1] ?? 'Sin clasificar';
}
