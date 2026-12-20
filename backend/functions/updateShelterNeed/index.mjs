import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  ScanCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const SHELTERS_TABLE = process.env.SHELTERS_TABLE || "Shelters";
const BUNDLES_TABLE = process.env.BUNDLES_TABLE || "Bundles";

const CORS_HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,OPTIONS",
};

const res = (statusCode, payload) => ({
  statusCode,
  headers: CORS_HEADERS,
  body: JSON.stringify(payload),
});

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

const URGENCY_MAP = { LOW: 1, MEDIUM: 2, HIGH: 3 };

export const handler = async (event) => {
  try {
    let body = {};
    if (typeof event?.body === "string" && event.body.trim()) {
      const raw = event.isBase64Encoded
        ? Buffer.from(event.body, "base64").toString("utf8")
        : event.body;
      try {
        body = JSON.parse(raw);
      } catch {
        return res(400, { error: "Invalid JSON body" });
      }
    } else if (event?.body && typeof event.body === "object") {
      body = event.body;
    } else if (!event?.requestContext && event && typeof event === "object") {
      body = event;
    }

    const shelterId = event?.pathParameters?.shelterId || body.shelterId;
    if (!shelterId || typeof shelterId !== "string") {
      return res(400, { error: "shelterId is required" });
    }

    const rawNeed = body.jacketsNeeded ?? body.neededQuantity;
    if (rawNeed === undefined || rawNeed === null || rawNeed === "") {
      return res(400, { error: "jacketsNeeded is required" });
    }
    const jacketsNeeded = Number(rawNeed);
    if (!Number.isFinite(jacketsNeeded) || jacketsNeeded < 0) {
      return res(400, { error: "jacketsNeeded must be a non-negative number" });
    }

    let urgencyLevel;
    if (body.urgencyLevel !== undefined && body.urgencyLevel !== null && body.urgencyLevel !== "") {
      urgencyLevel = Number(body.urgencyLevel);
      if (![1, 2, 3].includes(urgencyLevel)) {
        return res(400, { error: "urgencyLevel must be 1, 2, or 3" });
      }
    } else if (typeof body.urgency === "string") {
      urgencyLevel = URGENCY_MAP[body.urgency.toUpperCase()];
    }

    let currentStock;
    if (body.currentStock !== undefined && body.currentStock !== null && body.currentStock !== "") {
      currentStock = Number(body.currentStock);
      if (!Number.isFinite(currentStock) || currentStock < 0) {
        return res(400, { error: "currentStock must be a non-negative number" });
      }
    }

    const parseOptionalNeed = (val, label) => {
      if (val === undefined || val === null || val === "") return undefined;
      const n = Number(val);
      if (!Number.isFinite(n) || n < 0) {
        return { error: `${label} must be a non-negative number` };
      }
      return n;
    };

    const blanketsNeeded = parseOptionalNeed(body.blanketsNeeded, "blanketsNeeded");
    if (blanketsNeeded?.error) return res(400, blanketsNeeded);
    const kidsWinterwearNeeded = parseOptionalNeed(body.kidsWinterwearNeeded, "kidsWinterwearNeeded");
    if (kidsWinterwearNeeded?.error) return res(400, kidsWinterwearNeeded);
    const woolensNeeded = parseOptionalNeed(body.woolensNeeded, "woolensNeeded");
    if (woolensNeeded?.error) return res(400, woolensNeeded);

    const nowIso = new Date().toISOString();
    const setParts = ["jacketsNeeded = :jn", "updatedAt = :now"];
    const values = { ":jn": jacketsNeeded, ":now": nowIso };
    const names = {};

    if (blanketsNeeded !== undefined) {
      setParts.push("blanketsNeeded = :bn");
      values[":bn"] = blanketsNeeded;
    }
    if (kidsWinterwearNeeded !== undefined) {
      setParts.push("kidsWinterwearNeeded = :kn");
      values[":kn"] = kidsWinterwearNeeded;
    }
    if (woolensNeeded !== undefined) {
      setParts.push("woolensNeeded = :wn");
      values[":wn"] = woolensNeeded;
    }

    if (urgencyLevel !== undefined) {
      setParts.push("urgencyLevel = :ul");
      values[":ul"] = urgencyLevel;
    }
    if (typeof body.name === "string" && body.name.trim()) {
      setParts.push("#n = :name");
      names["#n"] = "name";
      values[":name"] = body.name.trim();
    }
    if (currentStock !== undefined) {
      setParts.push("currentStock = :cs");
      values[":cs"] = currentStock;
    }

    const updateParams = {
      TableName: SHELTERS_TABLE,
      Key: { shelterId },
      UpdateExpression: `SET ${setParts.join(", ")}`,
      ExpressionAttributeValues: values,
      ReturnValues: "ALL_NEW",
    };
    if (Object.keys(names).length > 0) {
      updateParams.ExpressionAttributeNames = names;
    }

    const updatedRes = await ddb.send(new UpdateCommand(updateParams));
    const shelter = updatedRes.Attributes || { shelterId, jacketsNeeded, updatedAt: nowIso };

    const bundlesRes = await ddb.send(new ScanCommand({ TableName: BUNDLES_TABLE }));
    const activeDeliveries = (bundlesRes.Items || [])
      .filter((b) => b.shelterId === shelterId && b.status === "IN_TRANSIT")
      .map((b) => ({
        bundleId: b.bundleId,
        claimId: b.claimId,
        volunteerName: b.volunteerName || b.claimedBy,
        qty: Number(b.totalItems ?? b.quantity ?? 0),
      }));

    const inboundQty = activeDeliveries.reduce((sum, d) => sum + d.qty, 0);
    const surplusQty = Math.max(0, inboundQty - jacketsNeeded);
    const splitDropTriggered = surplusQty > 0;

    let rerouteSuggestion = null;
    if (splitDropTriggered) {
      const sheltersRes = await ddb.send(new ScanCommand({ TableName: SHELTERS_TABLE }));
      const originLat = parseCoord(shelter.lat);
      const originLng = parseCoord(shelter.lng);

      const candidates = (sheltersRes.Items || [])
        .filter((s) => s.shelterId !== shelterId)
        .map((s) => {
          const need = Number(s.jacketsNeeded ?? s.neededQuantity ?? 0);
          const stock = Number(s.currentStock ?? 0);
          const deficit = Math.max(0, need - stock);
          const lat = parseCoord(s.lat);
          const lng = parseCoord(s.lng);
          const distanceKm =
            originLat !== null && originLng !== null && lat !== null && lng !== null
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

      if (candidates.length > 0) {
        const best = candidates[0];
        rerouteSuggestion = {
          shelterId: best.shelterId,
          name: best.name,
          currentStock: best.currentStock,
          jacketsNeeded: best.jacketsNeeded,
          urgencyLevel: best.urgencyLevel,
          distanceKm: best.distanceKm,
          dropAtOriginal: jacketsNeeded,
          redirectQty: surplusQty,
        };
      }
    }

    return res(200, {
      shelterId,
      name: shelter.name,
      jacketsNeeded: shelter.jacketsNeeded,
      blanketsNeeded: shelter.blanketsNeeded ?? 0,
      kidsWinterwearNeeded: shelter.kidsWinterwearNeeded ?? 0,
      woolensNeeded: shelter.woolensNeeded ?? 0,
      urgencyLevel: shelter.urgencyLevel,
      inboundQty,
      activeDeliveries,
      splitDropTriggered,
      surplusQty,
      rerouteSuggestion,
      updatedAt: nowIso,
    });
  } catch (err) {
    console.error("updateShelterNeed error:", err);
    return res(500, { error: "Internal server error" });
  }
};
