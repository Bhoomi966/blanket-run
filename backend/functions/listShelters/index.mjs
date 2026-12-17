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

export const handler = async () => {
  try {
    const [sheltersRes, bundlesRes] = await Promise.all([
      ddb.send(new ScanCommand({ TableName: SHELTERS_TABLE })),
      ddb.send(new ScanCommand({ TableName: BUNDLES_TABLE })),
    ]);

    const inboundByShelter = {};
    for (const b of bundlesRes.Items || []) {
      if (b.status === "IN_TRANSIT" && b.shelterId) {
        const qty = Number(b.totalItems ?? b.quantity ?? 0);
        inboundByShelter[b.shelterId] = (inboundByShelter[b.shelterId] || 0) + qty;
      }
    }

    const shelters = (sheltersRes.Items || [])
      .map((s) => {
        const jacketsNeeded = Number(s.jacketsNeeded ?? s.neededQuantity ?? 0);
        const currentStock = Number(s.currentStock ?? 0);
        const urgencyLevel =
          s.urgencyLevel !== undefined && s.urgencyLevel !== null
            ? Number(s.urgencyLevel)
            : URGENCY_MAP[String(s.urgency || "").toUpperCase()] ?? 1;
        const inboundQty = inboundByShelter[s.shelterId] || 0;

        return {
          shelterId: s.shelterId,
          name: s.name || s.shelterId,
          jacketsNeeded,
          currentStock,
          deficit: Math.max(0, jacketsNeeded - currentStock),
          inboundQty,
          urgencyLevel,
          lat: s.lat !== undefined ? Number(s.lat) : undefined,
          lng: s.lng !== undefined ? Number(s.lng) : undefined,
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
