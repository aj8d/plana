import type { WorkspaceSettings } from '../firestore-types';

export type EncryptionContext = {
  projectId: string;
  workspacePath: string;
  keyId: string;
};

type SettingsEnvelope = {
  nonce: Uint8Array<ArrayBuffer>;
  ciphertext: Uint8Array<ArrayBuffer>;
};

type RecoveryEnvelope = {
  salt: Uint8Array<ArrayBuffer>;
  nonce: Uint8Array<ArrayBuffer>;
  wrappedKeys: Uint8Array<ArrayBuffer>;
};

type PreparedEncryption = {
  recoveryCode: string;
  workspaceKey: CryptoKey;
  settings: SettingsEnvelope;
  recovery: RecoveryEnvelope;
};

const keyLength = 32;
const nonceLength = 12;
const tagLength = 128;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function associatedData(context: EncryptionContext, purpose: 'settings' | 'recovery', revision: number) {
  return encoder.encode(JSON.stringify([
    'Plana', 1, purpose, context.projectId, context.workspacePath, context.keyId, revision,
  ]));
}

function parameters(nonce: Uint8Array<ArrayBuffer>, additionalData: Uint8Array<ArrayBuffer>): AesGcmParams {
  if (nonce.byteLength !== nonceLength) throw new Error('暗号データの形式が不正です。');
  return { name: 'AES-GCM', iv: nonce, additionalData, tagLength };
}

function recoveryText(secret: Uint8Array) {
  const hex = Array.from(secret, byte => byte.toString(16).padStart(2, '0')).join('');
  return hex.match(/.{8}/g)!.join('-');
}

function decodeRecoveryCode(text: string) {
  const hex = text.trim().replaceAll('-', '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('復旧コードの形式が正しくありません。');
  return Uint8Array.from(hex.match(/../g)!, byte => Number.parseInt(byte, 16));
}

async function deriveRecoveryKey(
  secret: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  context: EncryptionContext,
) {
  if (salt.byteLength !== keyLength) throw new Error('復旧用データの形式が不正です。');
  const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({
    name: 'HKDF',
    hash: 'SHA-256',
    salt,
    info: associatedData(context, 'recovery', 1),
  }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function importWorkspaceKey(rawKey: Uint8Array<ArrayBuffer>) {
  if (rawKey.byteLength !== keyLength) throw new Error('ワークスペース鍵の形式が不正です。');
  return crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

function isWorkspaceSettings(value: unknown): value is WorkspaceSettings {
  if (typeof value !== 'object' || value === null || !('timeZone' in value)
    || typeof value.timeZone !== 'string' || !('schemaVersion' in value) || value.schemaVersion !== 1) {
    return false;
  }

  try {
    new Intl.DateTimeFormat('ja-JP', { timeZone: value.timeZone });
    return true;
  } catch {
    return false;
  }
}

export async function prepareEncryption(
  context: EncryptionContext,
  settings: WorkspaceSettings = { schemaVersion: 1, timeZone: 'Asia/Tokyo' },
): Promise<PreparedEncryption> {
  if (!isWorkspaceSettings(settings)) throw new Error('ワークスペースの設定が正しくありません。');

  const rawWorkspaceKey = crypto.getRandomValues(new Uint8Array(keyLength));
  const recoverySecret = crypto.getRandomValues(new Uint8Array(keyLength));

  try {
    const recoveryCode = recoveryText(recoverySecret);
    const salt = crypto.getRandomValues(new Uint8Array(keyLength));
    const settingsNonce = crypto.getRandomValues(new Uint8Array(nonceLength));
    const recoveryNonce = crypto.getRandomValues(new Uint8Array(nonceLength));
    const workspaceKey = await importWorkspaceKey(rawWorkspaceKey);
    const recoveryKey = await deriveRecoveryKey(recoverySecret, salt, context);
    const ciphertext = await crypto.subtle.encrypt(
      parameters(settingsNonce, associatedData(context, 'settings', 1)),
      workspaceKey,
      encoder.encode(JSON.stringify(settings)),
    );
    const wrappedKeys = await crypto.subtle.encrypt(
      parameters(recoveryNonce, associatedData(context, 'recovery', 1)),
      recoveryKey,
      rawWorkspaceKey,
    );
    return {
      recoveryCode,
      workspaceKey,
      settings: { nonce: settingsNonce, ciphertext: new Uint8Array(ciphertext) },
      recovery: { salt, nonce: recoveryNonce, wrappedKeys: new Uint8Array(wrappedKeys) },
    };
  } finally {
    rawWorkspaceKey.fill(0);
    recoverySecret.fill(0);
  }
}

export async function recoverWorkspaceKey(
  context: EncryptionContext,
  recoveryCode: string,
  envelope: RecoveryEnvelope,
) {
  const secret = decodeRecoveryCode(recoveryCode);
  try {
    const recoveryKey = await deriveRecoveryKey(secret, envelope.salt, context);
    const rawKey = new Uint8Array(await crypto.subtle.decrypt(
      parameters(envelope.nonce, associatedData(context, 'recovery', 1)),
      recoveryKey,
      envelope.wrappedKeys,
    ));
    try {
      return await importWorkspaceKey(rawKey);
    } finally {
      rawKey.fill(0);
    }
  } finally {
    secret.fill(0);
  }
}

export async function decryptWorkspaceSettings(
  context: EncryptionContext,
  key: CryptoKey,
  envelope: SettingsEnvelope,
  revision: number,
): Promise<WorkspaceSettings> {
  const plaintext = await crypto.subtle.decrypt(
    parameters(envelope.nonce, associatedData(context, 'settings', revision)),
    key,
    envelope.ciphertext,
  );
  const parsed: unknown = JSON.parse(decoder.decode(plaintext));
  if (!isWorkspaceSettings(parsed)) throw new Error('復号したワークスペースの設定が正しくありません。');
  return parsed;
}
