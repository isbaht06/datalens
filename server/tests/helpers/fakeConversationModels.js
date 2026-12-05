import crypto from "node:crypto";

// In-memory stand-ins for the Mongoose Conversation and ChatMessage models (decision D31).
// They support only what conversationService.js calls, including the atomic
// findOneAndUpdate({ messageCount: { $lte } }, { $inc, $set }) that reserves message positions.
//   Model.store      array of saved documents
//   Model.calls      how many times each call ran
//   Model.failures.<call>  set an Error to make that call fail (null stops failing)

const newId = () => crypto.randomBytes(12).toString("hex");
const sortKey = (value) => (value instanceof Date ? value.getTime() : value);

function sortItems(items, spec) {
  return [...items].sort((a, b) => {
    for (const [key, direction] of Object.entries(spec)) {
      const x = sortKey(a[key]);
      const y = sortKey(b[key]);
      if (x < y) return -direction;
      if (x > y) return direction;
    }
    return 0;
  });
}

// Only plain equality filters are used, compared as text so ObjectIds and strings both match.
const matches = (doc, filter) =>
  Object.entries(filter).every(([key, wanted]) => {
    if (wanted !== null && typeof wanted === "object" && "$lte" in wanted) return doc[key] <= wanted.$lte;
    return String(doc[key]) === String(wanted);
  });

function listQuery(items, failureOf) {
  let current = items;
  const query = {
    sort(spec) {
      current = sortItems(current, spec);
      return query;
    },
    limit(count) {
      current = current.slice(0, count);
      return query;
    },
    async exec() {
      failureOf();
      return current;
    },
  };
  return query;
}

function createBase(names) {
  const store = [];
  const calls = Object.fromEntries(names.map((name) => [name, 0]));
  const failures = {};
  const count = (name) => {
    calls[name] += 1;
    if (failures[name]) throw failures[name];
  };
  return { store, calls, failures, count };
}

export function createFakeConversationModel() {
  const { store, calls, failures, count } = createBase([
    "create", "findOne", "find", "countDocuments", "findOneAndUpdate", "deleteOne", "deleteMany",
  ]);
  return {
    store,
    calls,
    failures,
    async create(data) {
      count("create");
      const now = new Date();
      const doc = { _id: newId(), createdAt: now, updatedAt: now, ...data };
      store.push(doc);
      return doc;
    },
    async findOne(filter) {
      count("findOne");
      return store.find((doc) => matches(doc, filter)) ?? null;
    },
    find(filter) {
      calls.find += 1;
      return listQuery(store.filter((doc) => matches(doc, filter)), () => {
        if (failures.find) throw failures.find;
      });
    },
    async countDocuments(filter) {
      count("countDocuments");
      return store.filter((doc) => matches(doc, filter)).length;
    },
    async findOneAndUpdate(filter, update) {
      count("findOneAndUpdate");
      const doc = store.find((item) => matches(item, filter));
      if (!doc) return null;
      for (const [key, amount] of Object.entries(update.$inc ?? {})) doc[key] += amount;
      Object.assign(doc, update.$set ?? {});
      return { ...doc }; // like { new: true }: a snapshot of the updated document
    },
    async deleteOne(filter) {
      count("deleteOne");
      const index = store.findIndex((doc) => matches(doc, filter));
      if (index >= 0) store.splice(index, 1);
      return { deletedCount: index >= 0 ? 1 : 0 };
    },
    async deleteMany(filter) {
      count("deleteMany");
      const keep = store.filter((doc) => !matches(doc, filter));
      const deletedCount = store.length - keep.length;
      store.splice(0, store.length, ...keep);
      return { deletedCount };
    },
  };
}

export function createFakeMessageModel() {
  const { store, calls, failures, count } = createBase(["insertMany", "find", "deleteMany"]);
  return {
    store,
    calls,
    failures,
    async insertMany(docs) {
      count("insertMany");
      // Like the unique index (conversationId, seq): a repeated position is refused.
      for (const doc of docs) {
        if (store.some((m) => String(m.conversationId) === String(doc.conversationId) && m.seq === doc.seq)) {
          throw new Error("E11000 duplicate key (conversationId, seq)");
        }
      }
      const saved = docs.map((doc) => ({ _id: newId(), createdAt: new Date(), ...doc }));
      store.push(...saved);
      return saved;
    },
    find(filter) {
      calls.find += 1;
      return listQuery(store.filter((doc) => matches(doc, filter)), () => {
        if (failures.find) throw failures.find;
      });
    },
    async deleteMany(filter) {
      count("deleteMany");
      const keep = store.filter((doc) => !matches(doc, filter));
      const deletedCount = store.length - keep.length;
      store.splice(0, store.length, ...keep);
      return { deletedCount };
    },
  };
}
