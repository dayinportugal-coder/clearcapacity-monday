export class MondayApiError extends Error {
  constructor(message, { status = 502, details = null } = {}) {
    super(message);
    this.name = "MondayApiError";
    this.status = status;
    this.details = details;
  }
}

export function parseColumnValues(columnValues = [], mapping = {}) {
  const byId = new Map(columnValues.map((cv) => [cv.id, cv]));
  const findByType = (type) => columnValues.find((cv) => cv.type === type) || null;

  const ownerCol = byId.get(mapping.ownerColumnId) || findByType("people");
  const effortCol = byId.get(mapping.effortColumnId) || findByType("numbers");
  const timelineCol = byId.get(mapping.timelineColumnId) || findByType("timeline");
  const dueCol = byId.get(mapping.dueDateColumnId) || findByType("date");
  const statusCol = byId.get(mapping.statusColumnId) || findByType("status");

  let ownerId = null;
  let ownerName = ownerCol?.text || null;
  if (ownerCol?.value) {
    try {
      const parsed = JSON.parse(ownerCol.value);
      const firstPerson = parsed?.personsAndTeams?.find((p) => p.kind === "person") || parsed?.personsAndTeams?.[0];
      if (firstPerson?.id) ownerId = String(firstPerson.id);
    } catch {
      // Ignore malformed JSON
    }
  }

  let effortHours = 0;
  if (effortCol?.text) {
    const n = Number(effortCol.text);
    if (Number.isFinite(n) && n > 0) effortHours = n;
  }

  let timelineFrom = null;
  let timelineTo = null;
  if (timelineCol?.value) {
    try {
      const parsed = JSON.parse(timelineCol.value);
      if (parsed?.from) timelineFrom = String(parsed.from);
      if (parsed?.to) timelineTo = String(parsed.to);
    } catch {
      // Ignore malformed JSON
    }
  }

  let dueDate = null;
  if (dueCol?.value) {
    try {
      const parsed = JSON.parse(dueCol.value);
      if (parsed?.date) dueDate = String(parsed.date);
    } catch {
      if (dueCol.text) dueDate = String(dueCol.text).slice(0, 10);
    }
  } else if (dueCol?.text) {
    dueDate = String(dueCol.text).slice(0, 10);
  }

  const status = statusCol?.text || "Working on it";

  return {
    ownerId,
    ownerName,
    effortHours,
    timelineFrom,
    timelineTo,
    dueDate,
    status,
  };
}

export function createMondayApiClient({
  apiUrl = "https://api.monday.com/v2",
  apiVersion = "2024-10",
  fetchImpl = globalThis.fetch,
  logger,
} = {}) {
  async function graphql(token, query, variables = {}) {
    if (!token) {
      throw new MondayApiError("Missing monday.com shortLivedToken.", { status: 401 });
    }
    const res = await fetchImpl(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: token,
        "API-Version": apiVersion,
      },
      body: JSON.stringify({ query, variables }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new MondayApiError(`monday.com HTTP ${res.status}: ${text.slice(0, 200)}`, {
        status: res.status,
      });
    }

    const payload = await res.json();
    if (Array.isArray(payload.errors) && payload.errors.length > 0) {
      const msg = payload.errors.map((e) => e.message).join("; ");
      logger?.error("monday.com GraphQL errors", { errors: payload.errors });
      throw new MondayApiError(msg, { status: 502, details: payload.errors });
    }
    return payload.data;
  }

  return {
    async getBoardWorkload(token, boardId, columnMapping = {}) {
      const query = `
        query BoardWorkload($boardIds: [ID!]) {
          boards(ids: $boardIds) {
            id
            name
            columns { id title type }
            items_page(limit: 200) {
              items {
                id
                name
                group { id title }
                column_values { id type text value }
              }
            }
          }
        }
      `.trim();

      const data = await graphql(token, query, { boardIds: [String(boardId)] });
      const board = data?.boards?.[0];
      if (!board) {
        throw new MondayApiError(`Board ${boardId} not found.`, { status: 404 });
      }

      const memberMap = new Map();
      const items = (board.items_page?.items || []).map((it) => {
        const parsed = parseColumnValues(it.column_values || [], columnMapping);
        if (parsed.ownerId && !memberMap.has(parsed.ownerId)) {
          memberMap.set(parsed.ownerId, {
            id: parsed.ownerId,
            name: parsed.ownerName || `Member ${parsed.ownerId}`,
            role: "Team Member",
            weeklyHours: 40,
          });
        }
        return {
          id: String(it.id),
          name: it.name,
          groupId: it.group?.id || null,
          groupTitle: it.group?.title || null,
          ...parsed,
        };
      });

      return {
        id: String(board.id),
        name: board.name,
        columns: board.columns || [],
        members: Array.from(memberMap.values()),
        items,
      };
    },

    async reassignItemOwner(token, { boardId, itemId, ownerColumnId, newPersonId }) {
      const query = `
        mutation ReassignOwner($boardId: ID!, $itemId: ID!, $columnId: String!, $value: JSON!) {
          change_column_value(board_id: $boardId, item_id: $itemId, column_id: $columnId, value: $value) {
            id
            name
          }
        }
      `.trim();

      const value = JSON.stringify({
        personsAndTeams: [{ id: Number(newPersonId), kind: "person" }],
      });

      const data = await graphql(token, query, {
        boardId: String(boardId),
        itemId: String(itemId),
        columnId: String(ownerColumnId || "person"),
        value,
      });

      return data.change_column_value;
    },
  };
}
