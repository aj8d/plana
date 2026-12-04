import type { Bytes, Timestamp } from 'firebase/firestore';

// These types describe the only fields stored in cleartext.
export type EncryptedDocument = {
  envelopeVersion: 1;
  keyId: string;
  revision: number;
  updatedAt: Timestamp;
  nonce: Bytes;
  ciphertext: Bytes;
};

export type WorkspaceDocument = {
  formatVersion: 1;
  activeKeyId: string;
  createdAt: Timestamp;
  settings: EncryptedDocument;
};

export type KeyEnvelopeDocument = {
  envelopeVersion: 1;
  kdfVersion: 1;
  salt: Bytes;
  nonce: Bytes;
  wrappedKeys: Bytes;
  createdAt: Timestamp;
};

// These payloads live inside the ciphertext. Offsets count UTF-16 code units.
export type WorkspaceSettings = {
  schemaVersion: 1;
  timeZone: string;
};

export type PassageSource = {
  noteId: string;
  noteRevision: number;
  start: number;
  end: number;
};

export type NotePayload = {
  schemaVersion: 1;
  title: string;
  body: string;
  createdAt: string | null;
  editedAt: string | null;
};

export type FlowPayload = {
  schemaVersion: 1;
  activeTaskIds: string[];
};

export type ReminderPayload =
  | { enabled: false; notifyAt: string | null }
  | { enabled: true; notifyAt: string };

export type PlanarianState = {
  health: number;
  size: number;
};

export type TaskPayload = {
  schemaVersion: 1;
  title: string;
  description: string;
  scheduledOn: string | null;
  reminder: ReminderPayload;
  completedAt: string | null;
  goalId: string | null;
  planarian: PlanarianState;
  source: (PassageSource & { quote: string }) | null;
  createdAt: string;
  editedAt: string;
};

export type GoalPayload = {
  schemaVersion: 1;
  title: string;
  description: string;
  targetOn: string | null;
  reminder: ReminderPayload;
  completedAt: string | null;
  planarian: PlanarianState;
  createdAt: string;
  editedAt: string;
};

export type TaskDependencyPayload = {
  schemaVersion: 1;
  prerequisiteTaskId: string;
  dependentTaskId: string;
};

export type GoalNoteRefPayload = {
  schemaVersion: 1;
  quote: string;
  source: PassageSource;
  createdAt: string;
};
