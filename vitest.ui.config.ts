import { defineConfig, mergeConfig } from 'vitest/config'
import base from './vitest.config'

// The scenarios drive one real app each, so they run one file at a time and wait longer.
const config = mergeConfig(
  base,
  defineConfig({
    test: {
      fileParallelism: false,
      testTimeout: 60_000,
      hookTimeout: 120_000,
      globalSetup: ['tests/ui/global-setup.ts']
    }
  })
)
// Set rather than merged: mergeConfig concatenates arrays, which would pull the unit tests in too.
config.test!.include = ['tests/ui/**/*.test.ts']

export default config
