import { expect, test, type Page } from '@playwright/test';

// Exercise the actual browser UI without relying on hardware or downloading a model in CI.
async function openMode(page: Page, scenario: 'unsupported' | 'ready' | 'failure') {
  await page.addInitScript(state => {
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => state === 'unsupported' ? 'unavailable' : 'available',
      async create() {
        document.body.dataset.nanoStarted = 'yes';
        return {
          destroy() {},
          clone: async () => ({
            destroy() {},
            async prompt(_: string, { responseConstraint }: { responseConstraint: { required: string[] } }) {
              if (state === 'failure') throw new Error('Model unavailable');
              return JSON.stringify(responseConstraint.required.includes('suggestions')
                ? { suggestions: ['実機で動作確認', '操作手順を整理'] }
                : { goal: '卒業制作の発表', steps: ['デモの準備'], current: '' });
            },
          }),
        };
      },
    } });
  }, scenario);
  await page.goto('/prototype/ai-roadmap-setup');
  await page.getByRole('button', { name: 'デモモード' }).click();
  await expect(page.locator('body')).not.toHaveAttribute('data-nano-started', 'yes');
}

test('内蔵AI非対応時はデモのまま続けられる', async ({ page }) => {
  await openMode(page, 'unsupported');
  await expect(page.getByRole('status')).toContainText('内蔵AIを利用できません');
  await page.getByRole('button', { name: 'デモモードで続ける' }).click();
  await expect(page.getByRole('textbox')).toBeEditable();
});

test('明示的に内蔵AIを選択して工程と候補を取得し、デモに戻っても工程が残る', async ({ page }) => {
  await openMode(page, 'ready');
  await page.getByRole('button', { name: '内蔵AIを使う' }).click();
  await page.getByRole('textbox').fill('卒業制作の発表。デモの準備');
  await page.getByRole('button', { name: '送信' }).click();
  await page.getByRole('button', { name: '候補を見る' }).click();
  await page.getByRole('button', { name: '実機で動作確認' }).click();
  await expect(page.getByRole('textbox')).toHaveValue('実機で動作確認');
  await page.getByRole('button', { name: '内蔵AI', exact: true }).click();
  await page.getByRole('button', { name: 'デモモードに戻す' }).click();
  await expect(page.getByRole('list')).toContainText('デモの準備');
});

test('内蔵AIが失敗しても入力を保持し、デモで再送できる', async ({ page }) => {
  await openMode(page, 'failure');
  await page.getByRole('button', { name: '内蔵AIを使う' }).click();
  await page.getByRole('textbox').fill('卒業制作');
  const send = page.getByRole('button', { name: '送信' });
  await send.click();
  await expect(page.getByRole('alert')).toContainText('デモに切り替えました');
  await expect(page.getByRole('textbox')).toHaveValue('卒業制作');
  await send.click();
  await expect(page.getByRole('list')).toContainText('卒業制作');
});
