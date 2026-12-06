import crypto from "node:crypto";

// In-memory stand-in for the Mongoose AnalysisResult model (decision D31). It supports only
// what analysisService.js calls: create() and findOne(filter).sort(spec).exec().
//   Model.store          array of saved results
//   Model.calls          how many times each call ran
//   Model.failures.<call> set an Error to make that call fail (create, findOne, find, deleteMany)
export function createFakeAnalysisModel() {
  const store = [];
  const calls = { create: 0, findOne: 0, find: 0, deleteMany: 0 };
  const failures = {};

  const FakeAnalysisModel = {
    store,
    calls,
    failures,

    async create(data) {
      calls.create += 1;
      if (failures.create) throw failures.create;
      const saved = {
        _id: crypto.randomBytes(12).toString("hex"),
        ...data,
        createdAt: new Date(),
      };
      store.push(saved);
      return saved;
    },

    // Day 12: find({}) for the activity feed (chain select/sort/limit, then exec) and deleteMany.
    find(filter = {}) {
      calls.find += 1;
      let items = store.filter((item) => Object.entries(filter).every(([k, v]) => String(item[k]) === String(v)));
      const query = {
        select() {
          return query;
        },
        sort(spec) {
          items = [...items].sort((a, b) => {
            for (const [key, direction] of Object.entries(spec)) {
              const x = a[key] instanceof Date ? a[key].getTime() : a[key];
              const y = b[key] instanceof Date ? b[key].getTime() : b[key];
              if (x < y) return -direction;
              if (x > y) return direction;
            }
            return 0;
          });
          return query;
        },
        limit(count) {
          items = items.slice(0, count);
          return query;
        },
        async exec() {
          if (failures.find) throw failures.find;
          return items;
        },
      };
      return query;
    },

    async deleteMany(filter) {
      calls.deleteMany += 1;
      if (failures.deleteMany) throw failures.deleteMany;
      let deletedCount = 0;
      for (let i = store.length - 1; i >= 0; i -= 1) {
        if (String(store[i].datasetId) === String(filter.datasetId)) {
          store.splice(i, 1);
          deletedCount += 1;
        }
      }
      return { deletedCount };
    },

    // Like a Mongoose query: chain .sort(), then .exec().
    findOne(filter) {
      calls.findOne += 1;
      let items = store.filter(
        (item) => String(item.datasetId) === String(filter.datasetId),
      );
      const query = {
        sort(spec) {
          const [[key, direction]] = Object.entries(spec);
          items = [...items].sort((a, b) => (a[key] - b[key]) * direction);
          return query;
        },
        async exec() {
          if (failures.findOne) throw failures.findOne;
          return items[0] ?? null;
        },
      };
      return query;
    },
  };
  return FakeAnalysisModel;
}
