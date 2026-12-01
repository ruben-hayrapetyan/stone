import fs from 'node:fs'
import path from 'node:path'

/**
 * Whether this copy was built with a release feed to update from. A copy
 * installed by `npm run install:mac` is built without one, and updates when
 * that command runs again; checking a feed it does not have would only fail.
 */
export function hasUpdateFeed(resourcesPath: string): boolean {
  return fs.existsSync(path.join(resourcesPath, 'app-update.yml'))
}
