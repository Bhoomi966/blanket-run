import { randomInt, randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  PutCommand,
  ScanCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const BUNDLES_TABLE = process.env.BUNDLES_TABLE || "Bundles";
const CLAIMS_TABLE = process.env.CLAIMS_TABLE || "Claims";
const EVENTS_TABLE = process.env.EVENTS_TABLE || "OpsEvents";
const TTL_MINUTES = Number(process.env.CLAIM_TTL_MINUTES || 30);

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

const findNextNearestBundle = async (
  excludedBundleId,
  requestedVehicle,
  userLat,
  userLng,
  nowSec
) => {
  const scanRes = await ddb.send(new ScanCommand({ TableName: BUNDLES_TABLE }));
  const items = scanRes.Items || [];
  const excluded = items.find((i) => i.bundleId === excludedBundleId);

  const refLat = userLat !== null ? userLat : parseCoord(excluded?.lat);
  const refLng = userLng !== null ? userLng : parseCoord(excluded?.lng);

  const candidates = items
    .filter((i) => {
      if (i.bundleId === excludedBundleId) return false;
      if (i.status === "AVAILABLE") return true;
      return (
        i.status === "CLAIMED" &&
        typeof i.reservedUntilEpoch === "number" &&
        i.reservedUntilEpoch < nowSec
      );
    })
    .map((i) => {
      const lat = parseCoord(i.lat);
      const lng = parseCoord(i.lng);
      const distanceKm =
        refLat !== null && refLng !== null && lat !== null && lng !== null
          ? haversineKm(refLat, refLng, lat, lng)
          : null;
      const vehicleMatch = requestedVehicle
        ? String(i.vehicleSize || "").toUpperCase() === requestedVehicle
        : false;
      return {
        bundleId: i.bundleId,
        hubId: i.hubId,
        hubName: i.hubName,
        items: i.items,
        itemType: i.itemType,
        totalItems: i.totalItems ?? i.quantity,
        quantity: i.quantity ?? i.totalItems,
        vehicleSize: i.vehicleSize,
        status: "AVAILABLE",
        lat,
        lng,
        distanceKm,
        _vehicleMatch: vehicleMatch,
      };
    });

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (requestedVehicle && a._vehicleMatch !== b._vehicleMatch) {
      return a._vehicleMatch ? -1 : 1;
    }
    const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
    const db = b.distanceKm ?? Number.POSITIVE_INFINITY;
    return da - db;
  });

  const { _vehicleMatch, ...best } = candidates[0];
  return best;
};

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

    const bundleId = event?.pathParameters?.bundleId || body.bundleId;
    if (!bundleId || typeof bundleId !== "string") {
      return res(400, { error: "bundleId is required" });
    }

    const volunteerId = body.volunteerId || "vol-1";
    const volunteerName = body.volunteerName || volunteerId;
    const shelterId = body.shelterId || "shelter-a";
    const requestedVehicle =
      typeof body.vehicleSize === "string" ? body.vehicleSize.toUpperCase() : null;
    const userLat = parseCoord(body.lat);
    const userLng = parseCoord(body.lng);

    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    const expiresAt = nowSec + TTL_MINUTES * 60;
    const nowIso = new Date(nowMs).toISOString();
    const reservedUntil = new Date(expiresAt * 1000).toISOString();
    const claimId = `c-${randomUUID().slice(0, 12)}`;
    const pin = String(randomInt(1000, 10000));

    try {
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: BUNDLES_TABLE,
                Key: { bundleId },
                UpdateExpression:
                  "SET #s = :claimed, claimId = :claimId, claimedBy = :volId, volunteerName = :volName, shelterId = :shelterId, claimedAt = :nowIso, reservedUntil = :reservedUntil, reservedUntilEpoch = :expiresAt",
                ConditionExpression:
                  "attribute_exists(bundleId) AND (#s = :available OR (#s = :claimed AND attribute_exists(reservedUntilEpoch) AND reservedUntilEpoch < :nowSec))",
                ExpressionAttributeNames: { "#s": "status" },
                ExpressionAttributeValues: {
                  ":available": "AVAILABLE",
                  ":claimed": "CLAIMED",
                  ":claimId": claimId,
                  ":volId": volunteerId,
                  ":volName": volunteerName,
                  ":shelterId": shelterId,
                  ":nowIso": nowIso,
                  ":reservedUntil": reservedUntil,
                  ":expiresAt": expiresAt,
                  ":nowSec": nowSec,
                },
              },
            },
            {
              Put: {
                TableName: CLAIMS_TABLE,
                Item: {
                  claimId,
                  bundleId,
                  volunteerId,
                  volunteerName,
                  shelterId,
                  pin,
                  status: "CLAIMED",
                  createdAt: nowIso,
                  reservedUntil,
                  expiresAt,
                },
                ConditionExpression: "attribute_not_exists(claimId)",
              },
            },
          ],
        })
      );
    } catch (err) {
      const isConflict =
        err?.name === "ConditionalCheckFailedException" ||
        (err?.name === "TransactionCanceledException" &&
          err?.CancellationReasons?.some((r) => r.Code === "ConditionalCheckFailed"));

      if (isConflict) {
        const nextNearestBundle = await findNextNearestBundle(
          bundleId,
          requestedVehicle,
          userLat,
          userLng,
          nowSec
        );
        return res(409, {
          error: "Conflict: Bundle is already claimed or does not exist",
          code: "ALREADY_CLAIMED",
          bundleId,
          nextNearestBundle,
        });
      }
      throw err;
    }

    try {
      await ddb.send(
        new PutCommand({
          TableName: EVENTS_TABLE,
          Item: {
            eventId: `ev-${nowMs}-${randomUUID().slice(0, 6)}`,
            type: "CLAIMED",
            label: `CLAIMED (TTL) - ${volunteerName} claimed ${bundleId} (${TTL_MINUTES}m timer)`,
            bundleId,
            claimId,
            shelterId,
            volunteerId,
            volunteerName,
            timestamp: nowIso,
          },
        })
      );
    } catch (logErr) {
      console.warn("OpsEvents log failed:", logErr);
    }

    return res(200, {
      claimId,
      bundleId,
      pin,
      reservedUntil,
      expiresAt,
      status: "CLAIMED",
      volunteerId,
      volunteerName,
      shelterId,
      ttlMinutes: TTL_MINUTES,
    });
  } catch (err) {
    console.error("claimBundle error:", err);
    return res(500, { error: "Internal server error" });
  }
};
