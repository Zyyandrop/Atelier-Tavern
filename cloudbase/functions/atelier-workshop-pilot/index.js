const cloudbase = require("@cloudbase/node-sdk");
const { createWorkshopHandler } = require("./workshop");

const app = cloudbase.init({ env: cloudbase.SYMBOL_CURRENT_ENV });
const database = app.database();
const collectionName = "atelier_workshop_pilot_cards";
const collection = database.collection(collectionName);
const firstDocument = (result) => Array.isArray(result.data) ? result.data[0] : result.data;

const handler = createWorkshopHandler({
  async list() {
    const result = await collection.where({ visible: true })
      .orderBy("createdAt", "desc").field({ metadata: true }).limit(100).get();
    return result.data.map((card) => card.metadata);
  },
  async get(id) {
    const result = await collection.where({ _id: id }).limit(1).get();
    return firstDocument(result);
  },
  async submit(card) {
    try {
      await collection.add({ _id: card.id, ...card });
      return true;
    } catch (error) {
      const result = await collection.where({ _id: card.id }).limit(1).get();
      const existing = firstDocument(result);
      if (!existing) throw error;
      return existing.uid === card.uid && existing.visible === true;
    }
  },
  async submitSeries(cards) {
    // 试点环境没有发布冷却，按顺序逐张写入；任何一张失败就把已写入的撤回，保持整批要么全成要么全无。
    const written = [];
    try {
      for (const card of cards) {
        const accepted = await this.submit(card);
        if (!accepted) throw Object.assign(new Error("duplicate"), { duplicate: true });
        written.push(card.id);
      }
      return true;
    } catch (error) {
      for (const id of written) await collection.doc(id).remove().catch(() => undefined);
      if (error.duplicate) return false;
      throw error;
    }
  },
  async updateReport(id, update) {
    const transaction = await database.runTransaction(async (tx) => {
      const doc = tx.collection(collectionName).doc(id);
      const result = update(firstDocument(await doc.get()));
      if (result.update) await doc.update(result.update);
      return result.error ? { error: result.error } : { data: result.data };
    });
    return transaction.result;
  },
}, { openPosting: true });

exports.main = async (event) => {
  const { uid } = app.auth().getUserInfo();
  return handler(event, uid);
};
