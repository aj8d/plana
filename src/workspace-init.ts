import {
  Bytes, Timestamp, collection, doc, getDocFromServer, runTransaction, serverTimestamp,
  type WithFieldValue,
} from 'firebase/firestore';
import { decryptWorkspaceSettings, prepareEncryption, recoverWorkspaceKey } from './crypto/prepareEncryption';
import type { KeyEnvelopeDocument, WorkspaceDocument, WorkspaceSettings } from './firestore-types';

async function signedInWorkspace() {
  const { getFirebaseServices } = await import('./firebase');
  const { auth, db, projectId } = getFirebaseServices();
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) throw new Error('先にFirebaseにログインしてください。');

  const workspace = doc(db, 'users', user.uid, 'workspaces', 'personal');
  return { auth, db, projectId, uid: user.uid, workspace };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readWorkspace(value: unknown): WorkspaceDocument {
  if (!isRecord(value) || value.formatVersion !== 1
    || typeof value.activeKeyId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value.activeKeyId)
    || !(value.createdAt instanceof Timestamp) || !isRecord(value.settings)) {
    throw new Error('ワークスペースの保存形式を確認できません。');
  }

  const settings = value.settings;
  if (settings.envelopeVersion !== 1 || settings.keyId !== value.activeKeyId
    || typeof settings.revision !== 'number' || !Number.isSafeInteger(settings.revision) || settings.revision < 1
    || !(settings.updatedAt instanceof Timestamp) || !(settings.nonce instanceof Bytes)
    || !(settings.ciphertext instanceof Bytes)) {
    throw new Error('暗号化された設定の保存形式を確認できません。');
  }

  return {
    formatVersion: 1,
    activeKeyId: value.activeKeyId,
    createdAt: value.createdAt,
    settings: {
      envelopeVersion: 1,
      keyId: settings.keyId,
      revision: settings.revision,
      updatedAt: settings.updatedAt,
      nonce: settings.nonce,
      ciphertext: settings.ciphertext,
    },
  };
}

function readRecoveryEnvelope(value: unknown): KeyEnvelopeDocument {
  if (!isRecord(value) || value.envelopeVersion !== 1 || value.kdfVersion !== 1
    || !(value.createdAt instanceof Timestamp) || !(value.salt instanceof Bytes)
    || !(value.nonce instanceof Bytes) || !(value.wrappedKeys instanceof Bytes)) {
    throw new Error('復旧用の鍵の保存形式を確認できません。');
  }

  return {
    envelopeVersion: 1,
    kdfVersion: 1,
    createdAt: value.createdAt,
    salt: value.salt,
    nonce: value.nonce,
    wrappedKeys: value.wrappedKeys,
  };
}

type UnlockedWorkspace = {
  context: { projectId: string; workspacePath: string; keyId: string };
  workspaceKey: CryptoKey;
  settings: WorkspaceSettings;
};

type SetupResult =
  | { status: 'created'; unlocked: UnlockedWorkspace }
  | { status: 'existing' }
  | { status: 'cancelled' };

export async function initializeWorkspace(
  confirmRecoveryCode: (code: string) => Promise<boolean>,
  settings: WorkspaceSettings = { schemaVersion: 1, timeZone: 'Asia/Tokyo' },
): Promise<SetupResult> {
  const { auth, db, projectId, uid, workspace } = await signedInWorkspace();
  const current = await getDocFromServer(workspace);
  if (current.exists()) {
    readWorkspace(current.data());
    return { status: 'existing' };
  }

  const key = doc(collection(workspace, 'keyEnvelopes'));
  const context = { projectId, workspacePath: workspace.path, keyId: key.id };
  const initialSettings = { ...settings };
  const prepared = await prepareEncryption(context, initialSettings);
  if (!await confirmRecoveryCode(prepared.recoveryCode)) return { status: 'cancelled' };
  if (auth.currentUser?.uid !== uid) {
    throw new Error('ログイン中のアカウントが変わりました。最初からやり直してください。');
  }

  const document = {
    formatVersion: 1,
    activeKeyId: key.id,
    createdAt: serverTimestamp(),
    settings: {
      envelopeVersion: 1,
      keyId: key.id,
      revision: 1,
      updatedAt: serverTimestamp(),
      nonce: Bytes.fromUint8Array(prepared.settings.nonce),
      ciphertext: Bytes.fromUint8Array(prepared.settings.ciphertext),
    },
  } satisfies WithFieldValue<WorkspaceDocument>;

  const recovery = {
    envelopeVersion: 1,
    kdfVersion: 1,
    salt: Bytes.fromUint8Array(prepared.recovery.salt),
    nonce: Bytes.fromUint8Array(prepared.recovery.nonce),
    wrappedKeys: Bytes.fromUint8Array(prepared.recovery.wrappedKeys),
    createdAt: serverTimestamp(),
  } satisfies WithFieldValue<KeyEnvelopeDocument>;

  const created = await runTransaction(db, async transaction => {
    const latest = await transaction.get(workspace);
    if (latest.exists()) {
      const existing = readWorkspace(latest.data());
      return existing.activeKeyId === key.id;
    }
    transaction.set(workspace, document);
    transaction.set(key, recovery);
    return true;
  });

  if (!created) return { status: 'existing' };
  return { status: 'created', unlocked: { context, workspaceKey: prepared.workspaceKey, settings: initialSettings } };
}

export async function openWorkspace(recoveryCode: string): Promise<UnlockedWorkspace> {
  const { auth, projectId, uid, workspace } = await signedInWorkspace();
  const document = readWorkspace((await getDocFromServer(workspace)).data());
  const context = { projectId, workspacePath: workspace.path, keyId: document.activeKeyId };
  const key = doc(workspace, 'keyEnvelopes', document.activeKeyId);
  const envelope = readRecoveryEnvelope((await getDocFromServer(key)).data());
  const workspaceKey = await recoverWorkspaceKey(context, recoveryCode, {
    salt: Uint8Array.from(envelope.salt.toUint8Array()),
    nonce: Uint8Array.from(envelope.nonce.toUint8Array()),
    wrappedKeys: Uint8Array.from(envelope.wrappedKeys.toUint8Array()),
  });
  const settings = await decryptWorkspaceSettings(context, workspaceKey, {
    nonce: Uint8Array.from(document.settings.nonce.toUint8Array()),
    ciphertext: Uint8Array.from(document.settings.ciphertext.toUint8Array()),
  }, document.settings.revision);
  if (auth.currentUser?.uid !== uid) {
    throw new Error('ログイン中のアカウントが変わりました。最初からやり直してください。');
  }
  return { context, workspaceKey, settings };
}
