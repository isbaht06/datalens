import crypto from "node:crypto";

// In-memory stand-in for the Mongoose AnalysisResult model (decision D31). It supports only
// what analysisService.js calls: create() and findOne(filter).sort(spec).exec().
//   Model.store          array of saved results
//   Model.calls          how many times each call ran
//   Model.failures.<call> set an Error to make that call fail (create, findOne)
export function createFakeAnalysisModel() {
  const store = [];
  const calls = { create: 0, findOne: 0 };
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
