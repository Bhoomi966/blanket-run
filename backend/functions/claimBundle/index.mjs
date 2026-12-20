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
const SHELTERS_TABLE = process.env.SHELTERS_TABLE || "Shelters";
const CLAIMS_TABLE = process.env.CLAIMS_TABLE || "Claims";
const EVENTS_TABLE = process.env.EVENTS_TABLE || "OpsEvents";
const TTL_MINUTES = Number(process.env.CLAIM_TTL_MINUTES || 30);

const CATEGORY_META = [
  { key: "jackets", needKey: "jacketsNeeded", label: "Thermal Jacket" },
  { key: "blankets", needKey: "blanketsNeeded", label: "Heavy Blanket" },
  { key: "kidsWinterwear", needKey: "kidsWinterwearNeeded", label: "Kids Winterwear" },
  { key: "woolens", needKey: "woolensNeeded", label: "Woolens" },
];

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
  out.jackets = Number(bundle?.totalItems ?? bundle?.quantity ?? 0);
  return out;
};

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

const VEHICLE_MAX_CAPACITY = {
  bike: 6,
  car: 15,
};

const normalizeVehicleType = (val) => {
  const v = String(val || "").trim().toLowerCase();
  if (!v) return null;
  if (v === "car" || v === "car_trunk" || v === "car trunk") return "car";
  if (v === "bike" || v === "bike_bundle" || v === "bike bundle") return "bike";
  return null;
};

const isClaimExpired = (item, nowSec) =>
  item?.status === "CLAIMED" &&
  typeof item.reservedUntilEpoch === "number" &&
  item.reservedUntilEpoch < nowSec;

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
    const destinationType =
      String(body.destinationType || "").toUpperCase() === "HUB"
        ? "HUB"
        : "SHELTER";
    const destinationName =
      typeof body.destinationName === "string" && body.destinationName.trim()
        ? body.destinationName.trim()
        : undefined;
    const requestedVehicle =
      typeof body.vehicleSize === "string" ? body.vehicleSize.toUpperCase() : null;
    const volunteerVehicle = normalizeVehicleType(body.vehicleType || body.vehicleSize);
    const userLat = parseCoord(body.volunteerLat ?? body.lat);
    const userLng = parseCoord(body.volunteerLng ?? body.lng);
    const destinationLat = parseCoord(body.destinationLat);
    const destinationLng = parseCoord(body.destinationLng);

    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);

    if (volunteerVehicle || destinationType === "SHELTER") {
      const [scanRes, sheltersRes] = await Promise.all([
        ddb.send(new ScanCommand({ TableName: BUNDLES_TABLE })),
        destinationType === "SHELTER"
          ? ddb.send(new ScanCommand({ TableName: SHELTERS_TABLE }))
          : Promise.resolve({ Items: [] }),
      ]);
      const allBundles = scanRes.Items || [];
      const target = allBundles.find((b) => b.bundleId === bundleId);

      if (
        volunteerVehicle &&
        target &&
        (target.status === "AVAILABLE" || isClaimExpired(target, nowSec))
      ) {
        const maxCapacity = VEHICLE_MAX_CAPACITY[volunteerVehicle];
        const targetQty = Number(target.totalItems ?? target.quantity ?? 0);
        const usedCapacity = allBundles
          .filter((b) => {
            if (b.bundleId === bundleId) return false;
            const ownerId = b.volunteerId || b.claimedBy;
            if (ownerId !== volunteerId) return false;
            if (b.status === "IN_TRANSIT") return true;
            return b.status === "CLAIMED" && !isClaimExpired(b, nowSec);
          })
          .reduce((sum, b) => sum + Number(b.totalItems ?? b.quantity ?? 0), 0);

        if (usedCapacity + targetQty > maxCapacity) {
          const remainingCapacity = Math.max(0, maxCapacity - usedCapacity);
          return res(409, {
            error:
              remainingCapacity === 0
                ? `Your ${volunteerVehicle} is full (${usedCapacity}/${maxCapacity} items). Deliver an active bundle before claiming another.`
                : `Bundle requires ${targetQty} items, but your ${volunteerVehicle} only has ${remainingCapacity} item${remainingCapacity === 1 ? "" : "s"} of space left (${usedCapacity}/${maxCapacity} used).`,
            code: "CAPACITY_EXCEEDED",
            bundleId,
            maxCapacity,
            usedCapacity,
            remainingCapacity,
            bundleItems: targetQty,
          });
        }
      }

      if (
        destinationType === "SHELTER" &&
        target &&
        (target.status === "AVAILABLE" || isClaimExpired(target, nowSec))
      ) {
        const shelter = (sheltersRes.Items || []).find(
          (s) => s.shelterId === shelterId
        );
        if (shelter) {
          const reserved = { jackets: 0, blankets: 0, kidsWinterwear: 0, woolens: 0 };
          for (const b of allBundles) {
            if (b.bundleId === bundleId || b.shelterId !== shelterId) continue;
            const active =
              b.status === "IN_TRANSIT" ||
              (b.status === "CLAIMED" && !isClaimExpired(b, nowSec));
            if (!active) continue;
            const parts = extractItemsBreakdown(b);
            reserved.jackets += parts.jackets;
            reserved.blankets += parts.blankets;
            reserved.kidsWinterwear += parts.kidsWinterwear;
            reserved.woolens += parts.woolens;
          }

          const bundleParts = extractItemsBreakdown(target);
          const openNeeds = {
            jackets: Math.max(0, Number(shelter.jacketsNeeded ?? 0) - reserved.jackets),
            blankets: Math.max(0, Number(shelter.blanketsNeeded ?? 0) - reserved.blankets),
            kidsWinterwear: Math.max(
              0,
              Number(shelter.kidsWinterwearNeeded ?? 0) - reserved.kidsWinterwear
            ),
            woolens: Math.max(0, Number(shelter.woolensNeeded ?? 0) - reserved.woolens),
          };

          const reasons = [];
          for (const c of CATEGORY_META) {
            const qty = bundleParts[c.key];
            const allowed = openNeeds[c.key];
            if (qty > 0 && allowed <= 0) {
              reasons.push(`${c.label} is not requested by this shelter`);
            } else if (qty > allowed) {
              reasons.push(
                `Bundle has ${qty} ${c.label}, but shelter only needs ${allowed}`
              );
            }
          }

          if (reasons.length > 0) {
            const allowedList = CATEGORY_META.filter((c) => openNeeds[c.key] > 0).map(
              (c) => `${openNeeds[c.key]} ${c.label}`
            );
            return res(409, {
              error:
                allowedList.length > 0
                  ? `${shelter.name || shelterId} only accepts: ${allowedList.join(", ")}. ${reasons.join(" · ")}.`
                  : `${shelter.name || shelterId} has no open clothing requirements right now.`,
              code: "ITEM_MISMATCH",
              bundleId,
              shelterId,
              openNeeds,
            });
          }
        }
      }
    }

    const expiresAt = nowSec + TTL_MINUTES * 60;
    const nowIso = new Date(nowMs).toISOString();
    const reservedUntil = new Date(expiresAt * 1000).toISOString();
    const claimId = `c-${randomUUID().slice(0, 12)}`;
    const pin = String(randomInt(1000, 10000));

    const setParts = [
      "#s = :claimed",
      "claimId = :claimId",
      "claimedBy = :volId",
      "volunteerId = :volId",
      "volunteerName = :volName",
      "shelterId = :shelterId",
      "destinationType = :destType",
      "destinationName = :destName",
      "claimedAt = :nowIso",
      "reservedUntil = :reservedUntil",
      "reservedUntilEpoch = :expiresAt",
    ];
    const exprValues = {
      ":available": "AVAILABLE",
      ":claimed": "CLAIMED",
      ":claimId": claimId,
      ":volId": volunteerId,
      ":volName": volunteerName,
      ":shelterId": shelterId,
      ":destType": destinationType,
      ":destName": destinationName || shelterId,
      ":nowIso": nowIso,
      ":reservedUntil": reservedUntil,
      ":expiresAt": expiresAt,
      ":nowSec": nowSec,
    };
    if (userLat !== null && userLng !== null) {
      setParts.push("volunteerLat = :volLat", "volunteerLng = :volLng");
      exprValues[":volLat"] = userLat;
      exprValues[":volLng"] = userLng;
    }
    if (volunteerVehicle) {
      setParts.push("volunteerVehicleType = :volVehicle");
      exprValues[":volVehicle"] = volunteerVehicle;
    }
    if (destinationLat !== null && destinationLng !== null) {
      setParts.push("destinationLat = :destLat", "destinationLng = :destLng");
      exprValues[":destLat"] = destinationLat;
      exprValues[":destLng"] = destinationLng;
    }

    try {
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: BUNDLES_TABLE,
                Key: { bundleId },
                UpdateExpression: `SET ${setParts.join(", ")}`,
                ConditionExpression:
                  "attribute_exists(bundleId) AND (#s = :available OR (#s = :claimed AND attribute_exists(reservedUntilEpoch) AND reservedUntilEpoch < :nowSec))",
                ExpressionAttributeNames: { "#s": "status" },
                ExpressionAttributeValues: exprValues,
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
      destinationType,
      destinationName: destinationName || shelterId,
      ttlMinutes: TTL_MINUTES,
    });
  } catch (err) {
    console.error("claimBundle error:", err);
    return res(500, { error: "Internal server error" });
  }
};
