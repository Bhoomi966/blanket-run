import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";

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

const URGENCY_MAP = { LOW: 1, MEDIUM: 2, HIGH: 3 };

const toNonNegNumber = (value) => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

const parseCoord = (value) => {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
};

const extractItemsBreakdown = (bundle) => {
  const out = { jackets: 0, blankets: 0, kidsWinterwear: 0, woolens: 0 };
  if (Array.isArray(bundle?.items) && bundle.items.length > 0) {
    for (const it of bundle.items) {
      const qty = Number(it.qty ?? it.quantity ?? 0);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const type = String(it.type || "").trim().toLowerCase();
      if (type.includes("jacket")) out.jackets += qty;
      else if (type.includes("blanket")) out.blankets += qty;
      else if (type.includes("kid")) out.kidsWinterwear += qty;
      else if (type.includes("woolen") || type.includes("wool")) out.woolens += qty;
    }
    return out;
  }
  out.jackets = toNonNegNumber(bundle?.totalItems ?? bundle?.quantity ?? 0);
  return out;
};

const isClaimActive = (b, nowSec) => {
  if (b.status === "IN_TRANSIT") return true;
  if (b.status !== "CLAIMED") return false;
  if (b.reservedUntilEpoch !== undefined && b.reservedUntilEpoch !== null) {
    return Number(b.reservedUntilEpoch) > nowSec;
  }
  if (b.reservedUntil) {
    const ms = new Date(b.reservedUntil).getTime();
    return Number.isFinite(ms) && ms > nowSec * 1000;
  }
  return true;
};

export const handler = async () => {
  try {
    const [sheltersRes, bundlesRes] = await Promise.all([
      ddb.send(new ScanCommand({ TableName: SHELTERS_TABLE })),
      ddb.send(new ScanCommand({ TableName: BUNDLES_TABLE })),
    ]);

    const nowSec = Math.floor(Date.now() / 1000);
    const inboundByShelter = {};
    const inboundCatByShelter = {};
    const reservedCatByShelter = {};

    for (const b of bundlesRes.Items || []) {
      if (!b.shelterId) continue;
      const parts = extractItemsBreakdown(b);
      if (b.status === "IN_TRANSIT") {
        const qty = toNonNegNumber(b.totalItems ?? b.quantity ?? 0);
        inboundByShelter[b.shelterId] = (inboundByShelter[b.shelterId] || 0) + qty;
        const cur = inboundCatByShelter[b.shelterId] || {
          jackets: 0,
          blankets: 0,
          kidsWinterwear: 0,
          woolens: 0,
        };
        cur.jackets += parts.jackets;
        cur.blankets += parts.blankets;
        cur.kidsWinterwear += parts.kidsWinterwear;
        cur.woolens += parts.woolens;
        inboundCatByShelter[b.shelterId] = cur;
      }
      if (isClaimActive(b, nowSec)) {
        const cur = reservedCatByShelter[b.shelterId] || {
          jackets: 0,
          blankets: 0,
          kidsWinterwear: 0,
          woolens: 0,
        };
        cur.jackets += parts.jackets;
        cur.blankets += parts.blankets;
        cur.kidsWinterwear += parts.kidsWinterwear;
        cur.woolens += parts.woolens;
        reservedCatByShelter[b.shelterId] = cur;
      }
    }

    const shelters = (sheltersRes.Items || [])
      .map((s) => {
        const jacketsNeeded = toNonNegNumber(s.jacketsNeeded ?? s.neededQuantity ?? 0);
        const blanketsNeeded = toNonNegNumber(s.blanketsNeeded ?? 0);
        const kidsWinterwearNeeded = toNonNegNumber(s.kidsWinterwearNeeded ?? 0);
        const woolensNeeded = toNonNegNumber(s.woolensNeeded ?? 0);
        const currentStock =
          typeof s.currentStock === "object" && s.currentStock !== null
            ? toNonNegNumber(s.currentStock.jackets ?? 0)
            : toNonNegNumber(s.currentStock ?? 0);
        const urgencyRaw =
          s.urgencyLevel !== undefined && s.urgencyLevel !== null && s.urgencyLevel !== ""
            ? Number(s.urgencyLevel)
            : URGENCY_MAP[String(s.urgency || "").toUpperCase()] ?? 1;
        const urgencyLevel = Number.isFinite(urgencyRaw) ? urgencyRaw : 1;
        const inboundQty = inboundByShelter[s.shelterId] || 0;
        const inboundByCategory = inboundCatByShelter[s.shelterId] || {
          jackets: 0,
          blankets: 0,
          kidsWinterwear: 0,
          woolens: 0,
        };
        const reserved = reservedCatByShelter[s.shelterId] || {
          jackets: 0,
          blankets: 0,
          kidsWinterwear: 0,
          woolens: 0,
        };
        const openNeedsByCategory = {
          jackets: Math.max(0, jacketsNeeded - reserved.jackets),
          blankets: Math.max(0, blanketsNeeded - reserved.blankets),
          kidsWinterwear: Math.max(0, kidsWinterwearNeeded - reserved.kidsWinterwear),
          woolens: Math.max(0, woolensNeeded - reserved.woolens),
        };

        return {
          shelterId: s.shelterId,
          name: s.name || s.shelterId,
          jacketsNeeded,
          blanketsNeeded,
          kidsWinterwearNeeded,
          woolensNeeded,
          currentStock,
          deficit: Math.max(0, jacketsNeeded - currentStock),
          inboundQty,
          inboundByCategory,
          openNeedsByCategory,
          urgencyLevel,
          lat: parseCoord(s.lat),
          lng: parseCoord(s.lng),
          updatedAt: s.updatedAt,
        };
      })
      .sort((a, b) => String(a.shelterId).localeCompare(String(b.shelterId)));

    return res(200, { shelters, count: shelters.length });
  } catch (err) {
    console.error("listShelters error:", err);
    return res(500, { error: "Internal server error" });
  }
};
