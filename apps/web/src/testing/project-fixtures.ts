import type { ProjectItem } from '@/lib/api/types'

export const projectItem = (over: Partial<ProjectItem> = {}): ProjectItem => ({
  id: 'p1',
  name: 'web-app',
  path: '~/code/web-app',
  situation: { kind: 'working', count: 3 },
  ...over,
})

/** web-app (atual por padrão), docs-site e mobile-app. */
export const threeProjects = (): ProjectItem[] => [
  projectItem(),
  projectItem({
    id: 'p2',
    name: 'docs-site',
    path: '~/code/docs',
    situation: { kind: 'your_turn', count: 1 },
  }),
  projectItem({
    id: 'p3',
    name: 'mobile-app',
    path: '~/code/mobile',
    situation: { kind: 'stopped', since: '2026-11-24T12:00:00.000Z' },
  }),
]
