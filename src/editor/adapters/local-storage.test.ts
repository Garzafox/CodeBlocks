import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  preferenceStoreContract,
  projectStorageContract,
} from '../../testing/contracts/storage.contract';
import { LocalStoragePreferenceStore } from './local-storage-preference-store';
import {
  LocalStorageProjectStorage,
  PROJECT_STORAGE_KEY,
} from './local-storage-project-storage';

// A small stand-in for the browser storage. The adapter calls the real
// `localStorage` interface, so this is the technology boundary of the test.
class MemoryStorage {
  readonly data = new Map<string, string>();
  getItem = (key: string): string | null => this.data.get(key) ?? null;
  setItem = (key: string, value: string): void => {
    this.data.set(key, value);
  };
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal('localStorage', storage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

projectStorageContract(
  'LocalStorageProjectStorage',
  () => new LocalStorageProjectStorage(),
);
preferenceStoreContract(
  'LocalStoragePreferenceStore',
  () => new LocalStoragePreferenceStore(),
);

describe('LocalStorageProjectStorage', () => {
  it('returns invalid-record for text that is not a project', () => {
    storage.data.set(PROJECT_STORAGE_KEY, '{"nope":true}');
    const result = new LocalStorageProjectStorage().load();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('invalid-record');
  });

  it('returns unavailable when the storage throws on read', () => {
    storage.getItem = () => {
      throw new Error('blocked');
    };
    const result = new LocalStorageProjectStorage().load();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('unavailable');
  });

  it('returns quota-exceeded when the storage is full', () => {
    storage.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    const result = new LocalStorageProjectStorage().save({
      name: 'p',
      entryDefId: 'd',
      definitions: {},
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('quota-exceeded');
  });
});

describe('LocalStoragePreferenceStore', () => {
  it('returns invalid-record for a value that is not JSON', () => {
    storage.data.set('k', '{oops');
    const result = new LocalStoragePreferenceStore().get('k');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('invalid-record');
  });

  it('returns unavailable when the storage throws on write', () => {
    storage.setItem = () => {
      throw new Error('blocked');
    };
    const result = new LocalStoragePreferenceStore().set('k', 1);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('unavailable');
  });
});
