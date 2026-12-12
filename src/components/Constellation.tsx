import type { CSSProperties } from 'react'

// Small line-art constellations for the main menu, one per option. Each is a handful of
// stars joined by thin lines on a 48 × 48 grid. The menu's CSS draws the lines on hover
// (stroke-dashoffset), makes the stars pop, and on click blows them outward.

export type GlyphName = 'resume' | 'explore' | 'mayor' | 'newTerm' | 'how' | 'settings' | 'about' | 'back' | 'collection' | 'jukebox' | 'multiplayer' | 'admin'

type Pt = [number, number]

const GLYPHS: Record<GlyphName, { stars: Pt[]; lines: [number, number][] }> = {
  // A play triangle
  resume: { stars: [[14, 10], [14, 38], [38, 24], [24, 24]], lines: [[0, 1], [1, 2], [2, 0]] },
  // A compass rose: four points around a centre
  explore: { stars: [[24, 6], [42, 24], [24, 42], [6, 24], [24, 24]], lines: [[0, 4], [1, 4], [2, 4], [3, 4], [0, 1], [2, 3]] },
  // A crown
  mayor: { stars: [[6, 36], [10, 14], [18, 26], [24, 8], [30, 26], [38, 14], [42, 36]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0]] },
  // An arc that comes back round
  newTerm: { stars: [[24, 7], [38, 14], [41, 29], [31, 40], [16, 40], [8, 27], [13, 13]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]] },
  // An open book
  how: { stars: [[6, 12], [24, 16], [42, 12], [42, 36], [24, 40], [6, 36]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [1, 4]] },
  // A ring of six with a centre: a gear
  settings: { stars: [[24, 6], [40, 15], [40, 33], [24, 42], [8, 33], [8, 15], [24, 24]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [6, 0], [6, 3]] },
  // An "i": a dot and a line
  about: { stars: [[24, 8], [24, 20], [24, 40], [18, 40], [30, 40]], lines: [[1, 2], [3, 4]] },
  // The Big Dipper: the Collection is a sky of stars
  collection: { stars: [[6, 16], [14, 12], [22, 16], [28, 22], [30, 34], [42, 34], [42, 22]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]] },
  jukebox: { stars: [[11, 40], [20, 36], [20, 12], [38, 7], [38, 29], [29, 33]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]] },
  // Three people joined in a circle: the shared city
  multiplayer: { stars: [[24, 8], [40, 34], [8, 34], [24, 24]], lines: [[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]] },
  // A shield: the staff dashboard
  admin: { stars: [[24, 6], [40, 12], [38, 30], [24, 42], [10, 30], [8, 12]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]] },
  // An arrow pointing left
  back: { stars: [[8, 24], [22, 12], [22, 36], [40, 24]], lines: [[0, 1], [0, 2], [0, 3]] },
}

export function Constellation({ name }: { name: GlyphName }) {
  const { stars, lines } = GLYPHS[name]
  return (
    <svg className="nx-glyph" viewBox="0 0 48 48" aria-hidden>
      <g className="nx-glyph-lines">
        {lines.map(([a, b], i) => (
          <line
            key={i}
            x1={stars[a][0]}
            y1={stars[a][1]}
            x2={stars[b][0]}
            y2={stars[b][1]}
            pathLength={1}
            style={{ '--i': i } as CSSProperties}
          />
        ))}
      </g>
      <g className="nx-glyph-stars">
        {stars.map(([x, y], i) => {
          // Direction to fly when the option is chosen: straight out from the centre.
          const dx = x - 24
          const dy = y - 24
          const d = Math.hypot(dx, dy) || 1
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={i % 3 === 0 ? 2.4 : 1.7}
              style={{ '--i': i, '--fx': `${(dx / d) * 34}px`, '--fy': `${(dy / d) * 34}px`, transformOrigin: `${x}px ${y}px` } as CSSProperties}
            />
          )
        })}
      </g>
    </svg>
  )
}
