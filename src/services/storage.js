import { Storage } from "@mondaycom/apps-sdk";

export class InMemoryStorage {
  constructor() {
    this.namespaces = new Map();
  }

  _ns(accountId) {
    const key = String(accountId || "default");
    if (!this.namespaces.has(key)) {
      this.namespaces.set(key, new Map());
    }
    return this.namespaces.get(key);
  }

  forAccount(accountId) {
    const store = this._ns(accountId);
    return {
      async getJson(key) {
        const raw = store.get(key);
        if (raw === undefined) return null;
        return JSON.parse(raw);
      },
      async setJson(key, value) {
        const serialized = JSON.stringify(value);
        if (!serialized) throw new Error("Storage value cannot be empty.");
        store.set(key, serialized);
        return { success: true };
      },
      async deleteKey(key) {
        store.delete(key);
        return { success: true };
      },
    };
  }
}

export class MondayStorageAdapter {
  constructor(shortLivedToken) {
    this.sdkStorage = new Storage(shortLivedToken);
  }

  async getJson(key) {
    const res = await this.sdkStorage.get(key, { shared: false });
    if (!res || res.value === null || res.value === undefined || res.value === "") {
      return null;
    }
    return JSON.parse(res.value);
  }

  async setJson(key, value) {
    const serialized = JSON.stringify(value);
    if (!serialized) throw new Error("Storage value cannot be empty.");
    return this.sdkStorage.set(key, serialized, { shared: false });
  }

  async deleteKey(key) {
    return this.sdkStorage.delete(key, { shared: false });
  }
}

export function createStorageResolver({ config, memoryStore = new InMemoryStorage() }) {
  return function resolveStorage(auth) {
    if (!config.useInMemoryStorage && auth?.shortLivedToken) {
      return new MondayStorageAdapter(auth.shortLivedToken);
    }
    return memoryStore.forAccount(auth?.accountId || "default");
  };
}

export function settingsKey(boardId) {
  return `cc:board:${String(boardId)}:settings`;
}

export function trackedBoardsKey() {
  return "cc:account:boards";
}

export function defaultBoardSettings() {
  return {
    members: {},
    ptoEntries: [],
    columnMapping: {
      ownerColumnId: "person",
      effortColumnId: "numbers",
      timelineColumnId: "timeline",
      dueDateColumnId: "date4",
      statusColumnId: "status",
      doneStatuses: ["Done", "Completed", "Cancelled"],
    },
  };
}
