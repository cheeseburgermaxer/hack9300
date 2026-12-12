import assert from 'node:assert/strict'
import { readdirSync, statSync } from 'node:fs'
import { test } from 'node:test'

test('the jukebox ships every credited soundtrack recording exactly once', async () => {
  const { TRACKS } = await import('../src/game/musicCatalog.ts')
  const music = new URL('../public/music/', import.meta.url)
  const filenames = TRACKS.map(({ id }) => `${id}.mp3`)
  assert.equal(new Set(filenames).size, 16)
  assert.deepEqual(filenames.sort(), readdirSync(music).sort())
  for (const track of TRACKS) {
    assert.ok(track.en && track.bg, `Missing track title for ${track.id}`)
    assert.ok(statSync(new URL(`${track.id}.mp3`, music)).size > 100_000, `Incomplete file for ${track.id}`)
  }
  assert.deepEqual(TRACKS.filter(({ group }) => group === 'training').map(({ id }) => id), [
    'training-montage', 'dark-tragic-training-cover', 'dojo-montage',
  ])
})

test('the Rock soundtrack swaps each scene for its rock version, and every rock version ships', async () => {
  const { ROCK_VERSIONS, TRACKS } = await import('../src/game/musicCatalog.ts')
  const ids = new Set(TRACKS.map(({ id }) => id))
  assert.deepEqual(Object.keys(ROCK_VERSIONS).sort(), ['city-under-pressure', 'election-victory', 'mayor-mode'])
  for (const [scene, rock] of Object.entries(ROCK_VERSIONS)) {
    assert.ok(ids.has(scene) && ids.has(rock), `${scene} → ${rock}`)
  }
})
