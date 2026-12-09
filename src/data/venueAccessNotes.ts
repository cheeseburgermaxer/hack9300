import type { Lang } from '../types'

interface VenueAccessNote {
  description: Record<Lang, string>
  source: string
}

/** Published facility details for particular venues, keyed by their OpenStreetMap element IDs. */
export const venueAccessNotes: Partial<Record<string, VenueAccessNote>> = {
  'node/4747152331': {
    description: {
      bg: 'Библиотеката съобщава, че през 2022 г. е преустроила тоалетна за хора с увреждания.',
      en: 'The library reports that it adapted a toilet for visitors with disabilities in 2022.',
    },
    source: 'https://libdobrich.bg/istoria/',
  },
  'way/145276073': {
    description: {
      bg: 'Общината посочва ремонт на достъпната тоалетна и асансьора в Художествената галерия.',
      en: 'The municipality lists repairs to the Art Gallery’s accessible toilet and lift.',
    },
    source: 'https://www.dobrich.bg/bg/priklyuchili-proekti-1',
  },
  'way/154176733': {
    description: {
      bg: 'Общината посочва рампа към централния вход и обособена зона в залата за волейбол и баскетбол.',
      en: 'The municipality reports a ramp to the main entrance and a designated area in the volleyball and basketball hall.',
    },
    source: 'https://www.dobrich.bg/bg/priklyuchili-proekti-1',
  },
}
