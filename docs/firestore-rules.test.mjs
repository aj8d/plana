import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Bytes, doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';

const projectId = 'demo-plana';
const base = 'users/alice/workspaces/personal';
const recoveryPath = base + '/keyEnvelopes/initial';
const goalPath = base + '/goals/example';
const notePath = goalPath + '/notes/example';
const taskPath = goalPath + '/tasks/example';
const refPath = goalPath + '/noteRefs/example';
const nonce = Bytes.fromUint8Array(new Uint8Array(12));
const salt = Bytes.fromUint8Array(new Uint8Array(16));
const mockCiphertext = Bytes.fromUint8Array(new Uint8Array(32));
let environment;

function encrypted(revision = 1) {
  return {
    envelopeVersion: 1,
    keyId: 'initial',
    revision,
    updatedAt: serverTimestamp(),
    nonce,
    ciphertext: mockCiphertext,
  };
}

function workspace() {
  return { formatVersion: 1, activeKeyId: 'initial', settings: encrypted(), createdAt: serverTimestamp() };
}

function recovery() {
  return { envelopeVersion: 1, kdfVersion: 1, salt, nonce, wrappedKeys: mockCiphertext, createdAt: serverTimestamp() };
}

before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Run tests through firebase emulators:exec.');
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { rules: await readFile(new URL('./firestore.rules', import.meta.url), 'utf8') },
  });
});

after(async () => { await environment?.cleanup(); });

test('workspace and recovery document can be created together only by the owner', async () => {
  await environment.clearFirestore();
  const alice = environment.authenticatedContext('alice').firestore();
  const bob = environment.authenticatedContext('bob').firestore();
  await assertFails(setDoc(doc(alice, base), workspace()));
  await assertFails(setDoc(doc(alice, recoveryPath), recovery()));
  const forbidden = writeBatch(bob);
  forbidden.set(doc(bob, base), workspace()).set(doc(bob, recoveryPath), recovery());
  await assertFails(forbidden.commit());

  const initialize = writeBatch(alice);
  initialize.set(doc(alice, base), workspace()).set(doc(alice, recoveryPath), recovery());
  await assertSucceeds(initialize.commit());
  await assertSucceeds(getDoc(doc(alice, recoveryPath)));
  await assertFails(getDoc(doc(bob, recoveryPath)));
  await assertFails(setDoc(doc(alice, recoveryPath), recovery()));
});

test('encrypted notes require the owner, allowed fields, and continuous revisions', async () => {
  const alice = environment.authenticatedContext('alice').firestore();
  const bob = environment.authenticatedContext('bob').firestore();
  const guest = environment.unauthenticatedContext().firestore();
  await assertSucceeds(setDoc(doc(alice, goalPath), encrypted()));
  await assertFails(setDoc(doc(alice, notePath), { ...encrypted(), title: 'Plaintext' }));
  await assertFails(setDoc(doc(alice, notePath), { ...encrypted(), ciphertext: 'not bytes' }));
  await assertFails(setDoc(doc(alice, notePath), { ...encrypted(), keyId: 'unregistered' }));
  await assertFails(setDoc(doc(alice, notePath), { ...encrypted(), ciphertext: Bytes.fromUint8Array(new Uint8Array(270337)) }));
  await assertFails(setDoc(doc(bob, notePath), encrypted()));
  await assertSucceeds(setDoc(doc(alice, notePath), encrypted()));
  await assertFails(getDoc(doc(guest, notePath)));
  await assertFails(getDoc(doc(bob, notePath)));
  await assertSucceeds(getDoc(doc(alice, notePath)));
  await assertFails(setDoc(doc(alice, notePath), encrypted()));
  await assertSucceeds(setDoc(doc(alice, notePath), encrypted(2)));
  await assertFails(setDoc(doc(alice, base + '/unknown/example'), encrypted()));
});

test('goal content requires the associated goal and task fields stay encrypted', async () => {
  const alice = environment.authenticatedContext('alice').firestore();
  const bob = environment.authenticatedContext('bob').firestore();
  const newGoal = base + '/goals/new-goal';
  const newTask = newGoal + '/tasks/new-task';
  await assertFails(setDoc(doc(alice, base + '/tasks/example'), encrypted()));
  await assertFails(setDoc(doc(alice, newTask), encrypted()));
  await assertFails(setDoc(doc(alice, newGoal + '/notes/example'), encrypted()));
  await assertFails(setDoc(doc(alice, newGoal + '/noteRefs/example'), encrypted()));

  const createGoalAndTask = writeBatch(alice);
  createGoalAndTask.set(doc(alice, newGoal), encrypted()).set(doc(alice, newTask), encrypted());
  await assertSucceeds(createGoalAndTask.commit());
  await assertFails(setDoc(doc(alice, taskPath), { ...encrypted(), prerequisiteTaskIds: ['task-a'] }));
  await assertSucceeds(setDoc(doc(alice, taskPath), encrypted()));
  await assertSucceeds(setDoc(doc(alice, refPath), encrypted()));
  await assertFails(getDoc(doc(bob, taskPath)));
});
