import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  PutCommand,
  ScanCommand,
} from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const SHELTERS_TABLE = process.env.SHELTERS_TABLE || "Shelters";
const BUNDLES_TABLE = process.env.BUNDLES_TABLE || "Bundles";
const EVENTS_TABLE = process.env.EVENTS_TABLE || "OpsEvents";

const getNum = (img, key) => {
  const val = img?.[key]?.N;
  if (val === undefined || val === null || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
};

const getStr = (img, key) => img?.[key]?.S ?? null;

const parseCoord = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const haversineKm = (lat1, lng1, lat2, lng2) => {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Number((2 * R * Math.asin(Math.sqrt(a))).toFixed(2));
};

export const handler = async (event) => {
  const records = event?.Records || [];
  let createdCount = 0;

  for (const record of records) {
    if (record.eventName !== "MODIFY") continue;

    const oldImg = record.dynamodb?.OldImage;
    const newImg = record.dynamodb?.NewImage;
    if (!oldImg || !newImg) continue;

    const oldNeed =
      getNum(oldImg, "jacketsNeeded") ?? getNum(oldImg, "neededQuantity");
    const newNeed =
      getNum(newImg, "jacketsNeeded") ?? getNum(newImg, "neededQuantity");
    if (oldNeed === null || newNeed === null || newNeed >= oldNeed) continue;

    const shelterId =
      getStr(newImg, "shelterId") || getStr(oldImg, "shelterId");
    if (!shelterId) continue;

    const shelterName = getStr(newImg, "name") || shelterId;
    const originLat = getNum(newImg, "lat");
    const originLng = getNum(newImg, "lng");

    const bundlesRes = await ddb.send(
      new ScanCommand({ TableName: BUNDLES_TABLE })
    );
    const activeDeliveries = (bundlesRes.Items || [])
      .filter((b) => b.shelterId === shelterId && b.status === "IN_TRANSIT")
      .map((b) => ({
        bundleId: b.bundleId,
        claimId: b.claimId,
        volunteerId: b.claimedBy,
        volunteerName: b.volunteerName || b.claimedBy,
        qty: Number(b.totalItems ?? b.quantity ?? 0),
      }));

    if (activeDeliveries.length === 0) continue;

    const inboundQty = activeDeliveries.reduce((sum, d) => sum + d.qty, 0);
    const surplusQty = Math.max(0, inboundQty - newNeed);
    if (surplusQty <= 0) continue;

    const sheltersRes = await ddb.send(
      new ScanCommand({ TableName: SHELTERS_TABLE })
    );
    const candidates = (sheltersRes.Items || [])
      .filter((s) => s.shelterId !== shelterId)
      .map((s) => {
        const need = Number(s.jacketsNeeded ?? s.neededQuantity ?? 0);
        const stock = Number(s.currentStock ?? 0);
        const deficit = Math.max(0, need - stock);
        const lat = parseCoord(s.lat);
        const lng = parseCoord(s.lng);
        const distanceKm =
          originLat !== null &&
          originLng !== null &&
          lat !== null &&
          lng !== null
            ? haversineKm(originLat, originLng, lat, lng)
            : null;
        return {
          shelterId: s.shelterId,
          name: s.name || s.shelterId,
          currentStock: stock,
          jacketsNeeded: need,
          deficit,
          urgencyLevel: Number(s.urgencyLevel ?? 1),
          distanceKm,
        };
      })
      .filter((s) => s.deficit > 0);

    candidates.sort((a, b) => {
      const aHasDist = a.distanceKm !== null;
      const bHasDist = b.distanceKm !== null;
      if (aHasDist !== bHasDist) return aHasDist ? -1 : 1;
      if (aHasDist && bHasDist && a.distanceKm !== b.distanceKm) {
        return a.distanceKm - b.distanceKm;
      }
      return b.urgencyLevel - a.urgencyLevel;
    });

    const best = candidates[0] || null;
    const rerouteSuggestion = best
      ? {
          shelterId: best.shelterId,
          name: best.name,
          currentStock: best.currentStock,
          jacketsNeeded: best.jacketsNeeded,
          urgencyLevel: best.urgencyLevel,
          distanceKm: best.distanceKm,
          dropAtOriginal: newNeed,
          redirectQty: surplusQty,
        }
      : null;

    const seq = record.dynamodb?.SequenceNumber || `${Date.now()}`;
    const eventId = `split-${seq}`;
    const nowIso = new Date().toISOString();
    const label = best
      ? `SPLIT-DROP - ${shelterName} dropped ${oldNeed}->${newNeed}; ${surplusQty} rerouted to ${best.name} (${best.currentStock} stock)`
      : `SPLIT-DROP - ${shelterName} dropped ${oldNeed}->${newNeed}; ${surplusQty} surplus detected`;

    try {
      await ddb.send(
        new PutCommand({
          TableName: EVENTS_TABLE,
          Item: {
            eventId,
            type: "SPLIT-DROP",
            label,
            shelterId,
            shelterName,
            oldNeed,
            newNeed,
            inboundQty,
            surplusQty,
            activeDeliveries,
            rerouteSuggestion,
            timestamp: nowIso,
          },
          ConditionExpression: "attribute_not_exists(eventId)",
        })
      );
      createdCount += 1;
    } catch (err) {
      if (err?.name !== "ConditionalCheckFailedException") throw err;
    }
  }

  return { ok: true, processed: records.length, createdCount };
};
