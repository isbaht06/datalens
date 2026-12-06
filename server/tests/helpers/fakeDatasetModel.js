// In-memory stand-in for the Mongoose Dataset model (decision D31). It supports only the
// calls datasetService.js makes: new Model(data).save(), countDocuments, find().sort().skip()
// .limit(), findById and deleteOne. Nothing touches MongoDB.
//
// Useful extras for tests:
//   Model.add(record)      put a ready-made record in the store
//   Model.store            Map of id -> record
//   Model.calls            how many times each database call ran
//   Model.failures.<call>  set an Error to make that call fail; set null to stop failing
//                          (calls: save, countDocuments, find, findById, deleteOne)

let sequence = 0;
// Each new record gets a slightly later time, so "newest first" is predictable.
const nextDate = () => new Date(Date.UTC(2026, 10, 26, 9, 0, sequence++));

export function createFakeDatasetModel() {
  const store = new Map();
  const calls = {
    save: 0,
    countDocuments: 0,
    find: 0,
    findById: 0,
    deleteOne: 0,
  };
  const failures = {};
  const failIf = (name) => {
    if (failures[name]) throw failures[name];
  };

  // Sorts like MongoDB: spec is { field: 1 | -1 }, earlier keys win.
  const sortValue = (record, key) =>
    key === "_id"
      ? String(record._id)
      : record[key] instanceof Date
        ? record[key].getTime()
        : record[key];
  const sortItems = (items, spec) =>
    items.sort((a, b) => {
      for (const [key, direction] of Object.entries(spec)) {
        const x = sortValue(a, key);
        const y = sortValue(b, key);
        if (x < y) return -direction;
        if (x > y) return direction;
      }
      return 0;
    });

  class FakeDatasetModel {
    constructor(data) {
      Object.assign(
        this,
        { status: "uploaded", sheetName: null, sheetNames: [], columns: [] },
        data,
      );
    }

    async save() {
      calls.save += 1;
      failIf("save");
      const now = nextDate();
      this.createdAt = this.createdAt ?? now;
      this.updatedAt = now;
      store.set(String(this._id), this);
      return this;
    }

    static async countDocuments() {
      calls.countDocuments += 1;
      failIf("countDocuments");
      return store.size;
    }

    // Like a Mongoose query: chain sort/skip/limit, then await it.
    // `filter` supports only { _id: { $in: [ids] } } (Day 12, activity); no filter = every record.
    static find(filter = {}) {
      calls.find += 1;
      let items = [...store.values()];
      if (filter._id?.$in) {
        const wanted = new Set(filter._id.$in.map(String));
        items = items.filter((record) => wanted.has(String(record._id)));
      }
      const query = {
        select() {
          return query; // the fake always returns whole records
        },
        sort(spec) {
          sortItems(items, spec);
          return query;
        },
        skip(count) {
          items = items.slice(count);
          return query;
        },
        limit(count) {
          items = items.slice(0, count);
          return query;
        },
        async exec() {
          failIf("find");
          return items;
        },
      };
      return query;
    }

    static async findById(id) {
      calls.findById += 1;
      failIf("findById");
      return store.get(String(id)) ?? null;
    }

    static async deleteOne(filter) {
      calls.deleteOne += 1;
      failIf("deleteOne");
      return { deletedCount: store.delete(String(filter._id)) ? 1 : 0 };
    }

    static add(data) {
      const record = new FakeDatasetModel(data);
      record.createdAt = record.createdAt ?? nextDate();
      record.updatedAt = record.updatedAt ?? record.createdAt;
      store.set(String(record._id), record);
      return record;
    }
  }

  Object.assign(FakeDatasetModel, { store, calls, failures });
  return FakeDatasetModel;
}
