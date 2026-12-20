// Tests run in the real Workers runtime with a local database and made-up secrets. Nothing is sent anywhere:
// test/setup.ts replaces fetch, and an address a test didn't expect fails it.
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [cloudflareTest(async () => ({
    main: './src/index.ts',
    miniflare: {
      compatibilityDate: '2026-09-01',
      compatibilityFlags: ['nodejs_compat'],
      d1Databases: ['DB'],
      kvNamespaces: ['CLICKS', 'PHOTOS'],
      images: { binding: 'IMAGES' },
      bindings: {
        TEST_MIGRATIONS: await readD1Migrations('./migrations'),
        TO_EMAIL: 'mike@example.com', FROM_EMAIL: 'site@example.com', SITE_ORIGINS: 'https://site.example', SITE_URL: 'https://site.example',
        GITHUB_REPO: 'test/test', REVIEWS_PATH: 'src/data/reviews.json', TIME_ZONE: 'America/New_York', ETSY_SHOP_NAME: 'MikesModelsShop',
        RESEND_API_KEY: 'test-resend', APPROVE_SECRET: 'test-approve', GITHUB_TOKEN: 'test-github', HQ_API_KEY: 'test-hq-key',
        ETSY_KEYSTRING: 'test-keystring', ETSY_SHARED_SECRET: 'test-shared',
      },
    },
  }))],
  test: { setupFiles: ['./test/setup.ts'] },
});
