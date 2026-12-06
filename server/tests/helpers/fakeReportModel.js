// In-memory stand-in for the Mongoose Report model (decision D31). It supports only what
// reportService.js calls: new Model(data).save(), findById, countDocuments(filter),
// find(filter).sort().skip().limit().exec(), deleteOne and deleteMany (Day 12).
//   Model.store      Map of id -> record
//   Model.calls      how many times each call ran
//   Model.failures.<call>  set an Error to make that call fail (null stops failing)
//                          (calls: save, findById, countDocuments, find, deleteOne, deleteMany)
let sequence = 0;
// Each saved record gets a slightly later time, so "newest first" is predictable.
const nextDate = () => new Date(Date.UTC(2026, 11, 5, 9, 0, sequence++));

export function createFakeReportModel() {
  const store = new Map();
  const calls = { save: 0, findById: 0, countDocuments: 0, find: 0, deleteOne: 0, deleteMany: 0 };
  const failures = {};
  const failIf = (name) => {
    if (failures[name]) throw failures[name];
  };
  const matches = (record, filter) => Object.entries(filter).every(([key, wanted]) => String(record[key]) === String(wanted));

  class FakeReportModel {
    constructor(data) {
      Object.assign(this, { status: "generating", sheetName: null, charts: [], storedFileName: null, errorCode: null, errorMessage: null }, data);
    }

    async save() {
      calls.save += 1;
      failIf("save");
      this.createdAt = this.createdAt ?? nextDate();
      this.updatedAt = nextDate();
      store.set(String(this._id), this);
      return this;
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

    static async deleteMany(filter) {
      calls.deleteMany += 1;
      failIf("deleteMany");
      let deletedCount = 0;
      for (const [id, record] of [...store]) {
        if (matches(record, filter) && store.delete(id)) deletedCount += 1;
      }
      return { deletedCount };
    }

    static async countDocuments(filter = {}) {
      calls.countDocuments += 1;
      failIf("countDocuments");
      return [...store.values()].filter((record) => matches(record, filter)).length;
    }

    static find(filter = {}) {
      calls.find += 1;
      let items = [...store.values()].filter((record) => matches(record, filter));
      const query = {
        sort(spec) {
          items = [...items].sort((a, b) => {
            for (const [key, direction] of Object.entries(spec)) {
              const x = key === "_id" ? String(a._id) : a[key] instanceof Date ? a[key].getTime() : a[key];
              const y = key === "_id" ? String(b._id) : b[key] instanceof Date ? b[key].getTime() : b[key];
              if (x < y) return -direction;
              if (x > y) return direction;
            }
            return 0;
          });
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
  }

  return Object.assign(FakeReportModel, { store, calls, failures });
}
