/** The panels of the inspector beside a note, as a list so a saved one can be checked against it. */
export const SIDE_PANELS = [
  'backlinks',
  'outline',
  'properties',
  'relations',
  'comments',
  'localgraph',
  'history',
  'code',
  'docs',
  'problems'
] as const

export type SidePanel = (typeof SIDE_PANELS)[number]
