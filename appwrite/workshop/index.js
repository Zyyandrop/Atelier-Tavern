import { createHash } from "node:crypto";
import { Client, Query, TablesDB } from "node-appwrite";
import workshop from "./workshop.cjs";

const databaseId = "atelier_workshop";
const tableId = "cards";
const postingIntervalMs = 48 * 60 * 60 * 1000;
const quotaKey = (uid) => ({
  databaseId, tableId: "posting_cooldowns",
  rowId: createHash("sha256").update(uid).digest("hex").slice(0, 32),
});
const rowKey = (id) => ({ databaseId, tableId, rowId: id.slice(0, 32) });

function decodeRow(row, id) {
  const metadata = JSON.parse(row.metadata);
  if (metadata.id !== id) return null;
  return {
    metadata,
    uid: row.authorId,
    visible: row.visible,
    cardJson: row.cardJson,
    reports: row.reports ? JSON.parse(row.reports) : [],
  };
}

export function createAppwriteStore(tables) {
  async function get(id, transactionId) {
    try {
      return decodeRow(await tables.getRow({ ...rowKey(id), transactionId }), id);
    } catch (error) {
      if (error.code === 404) return null;
      throw error;
    }
  }

  return {
    async list() {
      const { rows } = await tables.listRows({
        databaseId, tableId, total: false,
        queries: [Query.equal("visible", [true]), Query.orderDesc("$createdAt"), Query.limit(100), Query.select(["metadata"])],
      });
      return rows.map((row) => JSON.parse(row.metadata));
    },
    get,
    // 一次提交一张或一个系列的全部卡片：同一个事务、同一个 48 小时名额，要么全成要么全不成。
    async submitMany(cards) {
      const { uid, createdAt } = cards[0];
      const key = quotaKey(uid);
      const nextAllowedAt = createdAt + postingIntervalMs;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const existing = await Promise.all(cards.map((card) => get(card.id)));
        if (existing.some(Boolean)) {
          // 全部是自己已发布的同一批卡 = 重试成功；只要有一张已存在但对不上就算冲突。
          return existing.every((row) => row && row.uid === uid && row.visible === true);
        }
        const quota = await tables.getRow(key).catch((error) => {
          if (error.code !== 404) throw error;
          return null;
        });
        if (quota && quota.nextAllowedAt > createdAt) {
          return { retryAt: Number(quota.nextAllowedAt) };
        }

        const { $id: transactionId } = await tables.createTransaction({ ttl: 60 });
        try {
          if (quota) {
            // Stage a write before rechecking so two submissions cannot spend the same slot.
            await tables.incrementRowColumn({ ...key, column: "revision", value: 1, transactionId });
            const lockedQuota = await tables.getRow({ ...key, transactionId });
            if (lockedQuota.nextAllowedAt > createdAt) {
              await tables.updateTransaction({ transactionId, rollback: true });
              return { retryAt: Number(lockedQuota.nextAllowedAt) };
            }
            await tables.updateRow({ ...key, transactionId, data: { nextAllowedAt } });
          } else {
            await tables.createRow({ ...key, transactionId, data: { nextAllowedAt, revision: 0 } });
          }
          for (const card of cards) {
            await tables.createRow({
              ...rowKey(card.id), transactionId,
              data: {
                metadata: JSON.stringify(card.metadata), cardJson: card.cardJson,
                authorId: card.uid, visible: true, reports: "[]", revision: 0,
              },
            });
          }
          await tables.updateTransaction({ transactionId, commit: true });
          return true;
        } catch (error) {
          await tables.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
          if (error.code !== 409 || attempt === 2) throw error;
        }
      }
    },
    submit(card) {
      return this.submitMany([card]);
    },
    submitSeries(cards) {
      return this.submitMany(cards);
    },
    async updateReport(id, edit) {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const transaction = await tables.createTransaction({ ttl: 60 });
        const transactionId = transaction.$id;
        try {
          // Stage a write first so a racing report invalidates this transaction's revision.
          await tables.incrementRowColumn({ ...rowKey(id), column: "revision", value: 1, transactionId });
          const { update, ...reply } = edit(await get(id, transactionId));
          if (!update) {
            await tables.updateTransaction({ transactionId, rollback: true });
            return reply;
          }
          await tables.updateRow({
            ...rowKey(id), transactionId,
            data: { reports: JSON.stringify(update.reports), visible: update.visible },
          });
          await tables.updateTransaction({ transactionId, commit: true });
          return reply;
        } catch (error) {
          await tables.updateTransaction({ transactionId, rollback: true }).catch(() => undefined);
          if (error.code === 404) return { error: "工坊卡片已下架或不存在" };
          if (error.code !== 409 || attempt === 2) throw error;
        }
      }
    },
  };
}

export default async ({ req, res, error: logError }) => {
  const uid = req.headers["x-appwrite-user-id"];
  if (!uid) return res.json({ error: "需要有效的匿名身份" }, 401);
  try {
    const client = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setKey(req.headers["x-appwrite-key"]);
    const handle = workshop.createWorkshopHandler(createAppwriteStore(new TablesDB(client)), {
      openPosting: true,
    });
    return res.json(await handle(req.bodyJson, uid));
  } catch (error) {
    logError(`Workshop request failed: ${error.code ?? error.name}`);
    return res.json({ error: "社区工坊暂时无法处理请求" }, 503);
  }
};
