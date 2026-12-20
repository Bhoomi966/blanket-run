import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const BUNDLES_TABLE = process.env.BUNDLES_TABLE || "Bundles";
const CLAIMS_TABLE = process.env.CLAIMS_TABLE || "Claims";
const HUB_INDEX = process.env.HUB_INDEX_NAME || "hubId-index";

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
    const hubId =
      event?.pathParameters?.hubId ||
      event?.queryStringParameters?.hubId ||
      event?.hubId;

    if (!hubId || typeof hubId !== "string") {
      return res(400, { error: "hubId is required" });
    }

    const qRes = await ddb.send(
      new QueryCommand({
        TableName: BUNDLES_TABLE,
        IndexName: HUB_INDEX,
        KeyConditionExpression: "hubId = :hubId",
        ExpressionAttributeValues: { ":hubId": hubId },
      })
    );

    const nowSec = Math.floor(Date.now() / 1000);
    const items = qRes.Items || [];

    const hydrated = await Promise.all(
      items.map(async (b) => {
        let status = b.status || "AVAILABLE";
        let claimId = b.claimId;
        let reservedUntil = b.reservedUntil;
        let volunteerName = b.volunteerName || b.claimedBy;

        const expired =
          status === "CLAIMED" &&
          typeof b.reservedUntilEpoch === "number" &&
          b.reservedUntilEpoch < nowSec;

        if (expired) {
          status = "AVAILABLE";
          claimId = undefined;
          reservedUntil = undefined;
          volunteerName = undefined;
        } else if (claimId && (status === "CLAIMED" || status === "IN_TRANSIT")) {
          const cRes = await ddb.send(
            new GetCommand({ TableName: CLAIMS_TABLE, Key: { claimId } })
          );
          const claim = cRes.Item;
          if (claim) {
            if (
              status === "CLAIMED" &&
              typeof claim.expiresAt === "number" &&
              claim.expiresAt < nowSec
            ) {
              status = "AVAILABLE";
              claimId = undefined;
              reservedUntil = undefined;
              volunteerName = undefined;
            } else {
              volunteerName = volunteerName || claim.volunteerName || claim.volunteerId;
              reservedUntil = reservedUntil || claim.reservedUntil;
            }
          }
        }

        const out = {
          bundleId: b.bundleId,
          hubId: b.hubId,
          hubName: b.hubName,
          hubLocation: b.hubLocation,
          sourceType: b.sourceType,
          lat: b.lat,
          lng: b.lng,
          volunteerLat: b.volunteerLat,
          volunteerLng: b.volunteerLng,
          volunteerVehicleType: b.volunteerVehicleType,
          destinationType: b.destinationType,
          destinationName: b.destinationName,
          destinationLat: b.destinationLat,
          destinationLng: b.destinationLng,
          items: Array.isArray(b.items)
            ? b.items
            : b.itemType
            ? [{ type: b.itemType, qty: Number(b.totalItems ?? b.quantity ?? 0) }]
            : [],
          totalItems: Number(b.totalItems ?? b.quantity ?? 0),
          vehicleSize: b.vehicleSize || (Number(b.totalItems ?? b.quantity ?? 0) <= 6 ? "BIKE" : "CAR_TRUNK"),
          status,
          createdAt: b.createdAt,
        };

        if (claimId) out.claimId = claimId;
        if (reservedUntil && status === "CLAIMED") out.reservedUntil = reservedUntil;
        if (volunteerName) out.volunteerName = volunteerName;
        if (b.shelterId && status !== "AVAILABLE") out.shelterId = b.shelterId;
        if (b.deliveredAt) out.deliveredAt = b.deliveredAt;

        return out;
      })
    );

    hydrated.sort((a, b) =>
      String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    );

    return res(200, hydrated);
  } catch (err) {
    console.error("listHubBundles error:", err);
    return res(500, { error: "Internal server error" });
  }
};
