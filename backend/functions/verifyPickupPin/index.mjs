import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const BUNDLES_TABLE = process.env.BUNDLES_TABLE || "Bundles";
const CLAIMS_TABLE = process.env.CLAIMS_TABLE || "Claims";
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

    const claimId = event?.pathParameters?.claimId || body.claimId;
    if (!claimId || typeof claimId !== "string") {
      return res(400, { error: "claimId is required" });
    }

    const pin = body.pin === undefined || body.pin === null ? "" : String(body.pin).trim();
    if (!/^\d{4}$/.test(pin)) {
      return res(400, { error: "A 4-digit pin is required", code: "INVALID_PIN_FORMAT" });
    }

    const claimRes = await ddb.send(
      new GetCommand({ TableName: CLAIMS_TABLE, Key: { claimId } })
    );
    const claim = claimRes.Item;
    if (!claim) {
      return res(404, { error: "Claim not found" });
    }

    if (claim.status !== "CLAIMED") {
      return res(409, {
        error: `Claim cannot be picked up from status ${claim.status}`,
        code: "INVALID_STATUS",
        status: claim.status,
      });
    }

    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    if (typeof claim.expiresAt === "number" && claim.expiresAt < nowSec) {
      return res(409, { error: "Claim reservation has expired", code: "CLAIM_EXPIRED" });
    }

    if (String(claim.pin) !== pin) {
      return res(400, { error: "Invalid PIN", code: "INVALID_PIN" });
    }

    const nowIso = new Date(nowMs).toISOString();

    try {
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: CLAIMS_TABLE,
                Key: { claimId },
                UpdateExpression:
                  "SET #s = :inTransit, pickupVerifiedAt = :nowIso, updatedAt = :nowIso REMOVE expiresAt",
                ConditionExpression:
                  "attribute_exists(claimId) AND #s = :claimed AND pin = :pin",
                ExpressionAttributeNames: { "#s": "status" },
                ExpressionAttributeValues: {
                  ":inTransit": "IN_TRANSIT",
                  ":claimed": "CLAIMED",
                  ":pin": pin,
                  ":nowIso": nowIso,
                },
              },
            },
            {
              Update: {
                TableName: BUNDLES_TABLE,
                Key: { bundleId: claim.bundleId },
                UpdateExpression:
                  "SET #s = :inTransit, updatedAt = :nowIso REMOVE reservedUntil, reservedUntilEpoch",
                ConditionExpression:
                  "attribute_exists(bundleId) AND claimId = :claimId AND #s = :claimed",
                ExpressionAttributeNames: { "#s": "status" },
                ExpressionAttributeValues: {
                  ":inTransit": "IN_TRANSIT",
                  ":claimed": "CLAIMED",
                  ":claimId": claimId,
                  ":nowIso": nowIso,
                },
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
        return res(409, { error: "Conflict: Claim state changed, please retry" });
      }
      throw err;
    }

    try {
      await ddb.send(
        new PutCommand({
          TableName: EVENTS_TABLE,
          Item: {
            eventId: `ev-${nowMs}-${randomUUID().slice(0, 6)}`,
            type: "IN_TRANSIT",
            label: `IN_TRANSIT (PIN) - Pickup verified (${pin}) for ${claim.bundleId}`,
            bundleId: claim.bundleId,
            claimId,
            shelterId: claim.shelterId,
            volunteerId: claim.volunteerId,
            volunteerName: claim.volunteerName,
            timestamp: nowIso,
          },
        })
      );
    } catch (logErr) {
      console.warn("OpsEvents log failed:", logErr);
    }

    return res(200, {
      claimId,
      bundleId: claim.bundleId,
      status: "IN_TRANSIT",
      updatedAt: nowIso,
    });
  } catch (err) {
    console.error("verifyPickupPin error:", err);
    return res(500, { error: "Internal server error" });
  }
};
