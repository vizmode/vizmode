/**
 * The Creative Commons licenses a published story may carry, as core
 * keeps them (@vizmode/core's licenses.ts, which says why these and how
 * a copy's license follows its original's): one list, read by the
 * service that records and enforces them and by the pages that offer
 * and show them. How a page words them is the site's license.ts.
 */

export {
  CREDIT_LIMIT,
  DEFAULT_LICENSE,
  LICENSES,
  LICENSE_IDS,
  adaptationLicenses,
  closestLicense,
  creditOf,
  defaultLicense,
  isLicenseId,
  licenseFor,
  licenseOf,
  readStoryLicense,
} from "@vizmode/core/licenses";
export type { License, LicenseId, StoryLicense } from "@vizmode/core/licenses";
