import { expect, test } from 'bun:test';
import { decryptWorkspaceSettings, prepareEncryption, recoverWorkspaceKey } from './prepareEncryption';

const context = {
  projectId: 'plana-test',
  workspacePath: 'users/example/workspaces/personal',
  keyId: 'initial',
};

test('a second device can unlock the same settings with the recovery code', async () => {
  const settings = { schemaVersion: 1 as const, timeZone: 'Asia/Tokyo' };
  const prepared = await prepareEncryption(context, settings);
  expect(prepared.recoveryCode).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{8}){7}$/);
  expect(prepared.workspaceKey.extractable).toBe(false);

  const recovered = await recoverWorkspaceKey(context, prepared.recoveryCode, prepared.recovery);
  expect(recovered.extractable).toBe(false);
  expect(await decryptWorkspaceSettings(context, recovered, prepared.settings, 1)).toEqual(settings);
});

test('a bad recovery code or a different user, project, or key cannot open a key envelope', async () => {
  const prepared = await prepareEncryption(context);
  const wrongCode = prepared.recoveryCode.replace(/^[0-9a-f]/, digit => digit === 'a' ? 'b' : 'a');
  await expect(recoverWorkspaceKey(context, 'bad code', prepared.recovery)).rejects.toThrow();
  await expect(recoverWorkspaceKey(context, wrongCode, prepared.recovery)).rejects.toThrow();
  for (const changed of [
    { ...context, workspacePath: 'users/someone-else/workspaces/personal' },
    { ...context, projectId: 'other-project' },
    { ...context, keyId: 'different-key' },
  ]) {
    await expect(recoverWorkspaceKey(changed, prepared.recoveryCode, prepared.recovery)).rejects.toThrow();
  }
});

test('changes to ciphertext, revision, or workspace identity fail authentication', async () => {
  const { settings, workspaceKey } = await prepareEncryption(context);
  const damaged = settings.ciphertext.slice();
  damaged[0] ^= 1;
  const moved = { ...context, workspacePath: 'users/other/workspaces/personal' };

  await expect(decryptWorkspaceSettings(context, workspaceKey, { ...settings, ciphertext: damaged }, 1)).rejects.toThrow();
  await expect(decryptWorkspaceSettings(context, workspaceKey, settings, 2)).rejects.toThrow();
  await expect(decryptWorkspaceSettings(moved, workspaceKey, settings, 1)).rejects.toThrow();
});

test('initialization creates new recovery material and refuses unsupported settings', async () => {
  const first = await prepareEncryption(context);
  const second = await prepareEncryption(context);
  expect(first.recoveryCode).not.toBe(second.recoveryCode);
  expect(first.recovery.salt).not.toEqual(second.recovery.salt);
  expect(first.settings.nonce.byteLength).toBe(12);
  expect(first.recovery.nonce.byteLength).toBe(12);
  await expect(prepareEncryption(context, { schemaVersion: 1, timeZone: 'Invalid/Zone' })).rejects.toThrow();
});
