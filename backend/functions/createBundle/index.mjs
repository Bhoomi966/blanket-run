import { createHash, randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const BUNDLES_TABLE = process.env.BUNDLES_TABLE || "Bundles";
const HUBS_TABLE = process.env.COLLECTION_POINTS_TABLE || "CollectionPoints";
const EVENTS_TABLE = process.env.EVENTS_TABLE || "OpsEvents";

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

    const hubId = typeof body.hubId === "string" ? body.hubId.trim() : "";
    if (!hubId) {
      return res(400, { error: "hubId is required" });
    }

    let items = [];
    if (Array.isArray(body.items) && body.items.length > 0) {
      items = body.items
        .map((it) => ({
          type: String(it?.type ?? it?.itemType ?? "jackets").trim(),
          qty: Number(it?.qty ?? it?.quantity ?? 0),
        }))
        .filter((it) => Number.isFinite(it.qty) && it.qty > 0);
    } else if (body.itemType && body.quantity !== undefined) {
      const qty = Number(body.quantity);
      if (Number.isFinite(qty) && qty > 0) {
        items = [{ type: String(body.itemType).trim(), qty }];
      }
    }

    const sumItems = items.reduce((s, it) => s + it.qty, 0);
    const totalItems =
      body.totalItems !== undefined && body.totalItems !== null && body.totalItems !== ""
        ? Number(body.totalItems)
        : sumItems;

    if (!Number.isFinite(totalItems) || totalItems <= 0) {
      return res(400, { error: "totalItems (or items[] with positive qty) is required" });
    }
    if (items.length === 0) {
      items = [{ type: String(body.itemType || "jackets").trim(), qty: totalItems }];
    }

    const rawVehicle = typeof body.vehicleSize === "string" ? body.vehicleSize.trim().toUpperCase() : "";
    const vehicleSize = rawVehicle || (totalItems <= 6 ? "BIKE" : "CAR_TRUNK");

    const clientRequestId =
      typeof body.clientRequestId === "string" && body.clientRequestId.trim()
        ? body.clientRequestId.trim()
        : undefined;

    const bundleId = clientRequestId
      ? `b-${createHash("sha256").update(`${hubId}:${clientRequestId}`).digest("hex").slice(0, 8)}`
      : `b-${randomUUID().slice(0, 8)}`;

    let hubName = typeof body.hubName === "string" ? body.hubName.trim() : undefined;
    const hubLocation =
      typeof body.hubLocation === "string" && body.hubLocation.trim()
        ? body.hubLocation.trim()
        : undefined;
    const sourceType =
      typeof body.sourceType === "string" && body.sourceType.trim()
        ? body.sourceType.trim().toUpperCase()
        : hubId.startsWith("donor-")
        ? "DONOR"
        : "HUB";
    let lat = body.lat !== undefined && body.lat !== null && body.lat !== "" ? Number(body.lat) : undefined;
    let lng = body.lng !== undefined && body.lng !== null && body.lng !== "" ? Number(body.lng) : undefined;

    if (!hubName || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      const hubRes = await ddb.send(
        new GetCommand({ TableName: HUBS_TABLE, Key: { hubId } })
      );
      if (hubRes.Item) {
        hubName = hubName || hubRes.Item.name;
        if (!Number.isFinite(lat) && Number.isFinite(Number(hubRes.Item.lat))) {
          lat = Number(hubRes.Item.lat);
        }
        if (!Number.isFinite(lng) && Number.isFinite(Number(hubRes.Item.lng))) {
          lng = Number(hubRes.Item.lng);
        }
      }
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const itemType = items.length === 1 ? items[0].type : "mixed";

    const bundle = {
      bundleId,
      hubId,
      hubName: hubName || hubId,
      hubLocation,
      sourceType,
      items,
      itemType,
      totalItems,
      quantity: totalItems,
      vehicleSize,
      status: "AVAILABLE",
      lat: Number.isFinite(lat) ? lat : undefined,
      lng: Number.isFinite(lng) ? lng : undefined,
      clientRequestId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    try {
      await ddb.send(
        new PutCommand({
          TableName: BUNDLES_TABLE,
          Item: bundle,
          ConditionExpression: "attribute_not_exists(bundleId)",
        })
      );
    } catch (err) {
      if (err?.name === "ConditionalCheckFailedException" && clientRequestId) {
        const existing = await ddb.send(
          new GetCommand({ TableName: BUNDLES_TABLE, Key: { bundleId } })
        );
        if (existing.Item) {
          return res(200, { ...existing.Item, deduplicated: true });
        }
      }
      throw err;
    }

    try {
      const summary = items.map((i) => `${i.qty} ${i.type}`).join(", ");
      await ddb.send(
        new PutCommand({
          TableName: EVENTS_TABLE,
          Item: {
            eventId: `ev-${nowMs}-${randomUUID().slice(0, 6)}`,
            type: "AVAILABLE",
            label: `AVAILABLE - ${summary} logged at ${bundle.hubName} (${vehicleSize})`,
            bundleId,
            hubId,
            timestamp: nowIso,
          },
        })
      );
    } catch (logErr) {
      console.warn("OpsEvents log failed:", logErr);
    }

    return res(201, bundle);
  } catch (err) {
    console.error("createBundle error:", err);
    return res(500, { error: "Internal server error" });
  }
};
