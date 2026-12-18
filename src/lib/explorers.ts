export type ExplorerModel = 'projectile' | 'placeholder'
export type EmblemType = 'trail' | 'arrows' | 'speedlines' | 'equations' | 'arc'

export interface ExplorerEntry {
  lessonId: number
  unitId: number
  title: string
  model: ExplorerModel
  emblem?: EmblemType
}

export const EXPLORERS: Record<number, ExplorerEntry> = {
  101: { lessonId: 101, unitId: 1, title: 'What is Motion?',       model: 'placeholder', emblem: 'trail' },
  102: { lessonId: 102, unitId: 1, title: 'Velocity vs Speed',     model: 'placeholder', emblem: 'arrows' },
  103: { lessonId: 103, unitId: 1, title: 'Acceleration',          model: 'placeholder', emblem: 'speedlines' },
  104: { lessonId: 104, unitId: 1, title: 'Kinematic Equations',   model: 'placeholder', emblem: 'equations' },
  105: { lessonId: 105, unitId: 1, title: 'Projectile Motion',     model: 'projectile',  emblem: 'arc' },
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
