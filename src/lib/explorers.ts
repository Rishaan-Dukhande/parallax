export type ExplorerModel = 'projectile' | 'placeholder'

export interface ExplorerEntry {
  lessonId: number
  unitId: number
  title: string
  model: ExplorerModel
}

export const EXPLORERS: Record<number, ExplorerEntry> = {
  101: { lessonId: 101, unitId: 1, title: 'What is Motion?', model: 'placeholder' },
  102: { lessonId: 102, unitId: 1, title: 'Velocity vs Speed', model: 'placeholder' },
  103: { lessonId: 103, unitId: 1, title: 'Acceleration', model: 'placeholder' },
  104: { lessonId: 104, unitId: 1, title: 'Kinematic Equations', model: 'placeholder' },
  105: { lessonId: 105, unitId: 1, title: 'Projectile Motion', model: 'projectile' },
}

export const UNIT_NAMES: Record<number, string> = {
  1: 'Kinematics',
  2: "Newton's Laws",
  3: 'Work & Energy',
  4: 'Momentum',
  5: 'Universal Gravity',
  6: 'Oscillations',
  7: 'E&M Fields',
  8: 'Rotation',
}

export function hasExplorer(lessonId: number): boolean {
  return lessonId in EXPLORERS
}
