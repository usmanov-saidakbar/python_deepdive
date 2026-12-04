const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './test/browser',
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  use: {
    extraHTTPHeaders: {'X-LMS-Request':'1'},
    baseURL: process.env.TEST_BASE_URL || 'http://127.0.0.1:8080',
    browserName: 'chromium',
    channel: process.env.PLAYWRIGHT_CHROMIUM ? undefined : 'chrome',
    timezoneId: 'Asia/Samarkand',
    screenshot: 'only-on-failure',
  },
});
