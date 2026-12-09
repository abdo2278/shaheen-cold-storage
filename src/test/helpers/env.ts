/**
 * Test environment.
 *
 * This module must be imported before anything that reads src/config/env.ts, so
 * it is the first import in every helper. It points the API at the test
 * database, never at the development one: a test run truncates tables.
 *
 * The two URLs and the credentials below are the local development setup
 * described in the README. They are not secrets; they exist on one PC.
 */
const appUrl =
  process.env.TEST_DATABASE_URL ?? 'postgresql://shaheen_app:app_dev_pw@127.0.0.1:5432/shaheen_test'
// The owner URL follows the app URL's host and port unless it is given outright.
// It used to be hardcoded to 5432, so on a machine whose Postgres listens
// elsewhere (this sandbox is on 5433) setting TEST_DATABASE_URL alone left the
// migrations hook dialling the wrong port and the whole suite failed with
// ECONNREFUSED before a single test ran.
const parsedAppUrl = new URL(appUrl)
const ownerUrl =
  process.env.TEST_DATABASE_OWNER_URL ??
  `postgresql://shaheen_owner:owner_dev_pw@${parsedAppUrl.hostname}:${parsedAppUrl.port || '5432'}/shaheen_test`

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = appUrl
process.env.DATABASE_OWNER_URL = ownerUrl
process.env.JWT_SECRET =
  process.env.JWT_SECRET ?? 'test-only-secret-value-with-more-than-32-characters'
process.env.LOG_LEVEL = 'silent'
// The login rate limit is 5 per 15 minutes in production. The suite logs in
// constantly, so it is raised here and lowered only in the test that checks it.
process.env.LOGIN_RATE_LIMIT_MAX = process.env.LOGIN_RATE_LIMIT_MAX ?? '1000'
// Same reasoning for the two limits off the login route: the suite refreshes and
// changes passwords far more often than a person does. The tests that check a
// limit build their own app with a small one instead of lowering it here.
process.env.REFRESH_RATE_LIMIT_MAX = process.env.REFRESH_RATE_LIMIT_MAX ?? '1000'
process.env.CHANGE_PASSWORD_RATE_LIMIT_MAX = process.env.CHANGE_PASSWORD_RATE_LIMIT_MAX ?? '1000'
process.env.COOKIE_SECURE = 'false'

export const TEST_DATABASE_URL = appUrl
export const TEST_DATABASE_OWNER_URL = ownerUrl
