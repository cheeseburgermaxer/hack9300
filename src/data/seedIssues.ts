import type { Issue } from '../types'

// Sample reports so the map is not empty on first launch.
// They are marked `demo: true` and shown with a "Demo" badge.
// Locations are spread around central Dobrich; they are invented examples.

const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()

const locations: Omit<Issue, 'demo'>[] = [
  { id: 'demo-1', category: 'streetlight', lat: 43.5721, lon: 27.8262, status: 'new', votes: 14, createdAt: daysAgo(2), photo: null, note: 'Три поредни лампи не светят от седмица. Вечер е тъмно до спирката.' },
  { id: 'demo-2', category: 'road', lat: 43.5683, lon: 27.8341, status: 'in_progress', votes: 27, createdAt: daysAgo(9), photo: null },
  { id: 'demo-3', category: 'trash', lat: 43.5748, lon: 27.8389, status: 'new', votes: 9, createdAt: daysAgo(1), photo: null },
  { id: 'demo-4', category: 'playground', lat: 43.5659, lon: 27.8218, status: 'new', votes: 21, createdAt: daysAgo(4), photo: null, note: 'Счупена люлка, от рамката стърчат болтове. Децата още я ползват.' },
  { id: 'demo-5', category: 'greenery', lat: 43.5632, lon: 27.8275, status: 'fixed', votes: 6, createdAt: daysAgo(16), photo: null },
  { id: 'demo-6', category: 'water', lat: 43.5712, lon: 27.8411, status: 'in_progress', votes: 33, createdAt: daysAgo(5), photo: null },
  { id: 'demo-7', category: 'traffic', lat: 43.5697, lon: 27.8296, status: 'new', votes: 18, createdAt: daysAgo(3), photo: null, note: 'Светофарът на кръстовището мига жълто от сутринта.' },
  { id: 'demo-8', category: 'road', lat: 43.5768, lon: 27.8305, status: 'new', votes: 7, createdAt: daysAgo(6), photo: null },
  { id: 'demo-9', category: 'streetlight', lat: 43.5615, lon: 27.8367, status: 'fixed', votes: 4, createdAt: daysAgo(21), photo: null },
  { id: 'demo-10', category: 'trash', lat: 43.5794, lon: 27.8231, status: 'new', votes: 11, createdAt: daysAgo(8), photo: null, note: 'Контейнерите не са извозвани от петък, има боклук около тях.' },
  { id: 'demo-11', category: 'greenery', lat: 43.5741, lon: 27.8178, status: 'in_progress', votes: 5, createdAt: daysAgo(12), photo: null },
  { id: 'demo-12', category: 'other', lat: 43.5669, lon: 27.8452, status: 'new', votes: 3, createdAt: daysAgo(0), photo: null },
  { id: 'demo-13', category: 'water', lat: 43.5648, lon: 27.8312, status: 'new', votes: 24, createdAt: daysAgo(7), photo: null, note: 'Шахтата пред входа прелива при всеки дъжд, водата стига до тротоара.' },
  { id: 'demo-14', category: 'playground', lat: 43.5779, lon: 27.8369, status: 'fixed', votes: 15, createdAt: daysAgo(25), photo: null },
]

export const SEED_ISSUES: Issue[] = locations.map((issue) => ({
  ...issue,
  demo: true,
}))
