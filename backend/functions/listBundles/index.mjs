import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

const TABLE_NAME = "Bundles";

const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
};

export const handler = async (event) => {
  try {
    const rawStatus =
      event?.queryStringParameters?.status ?? event?.status ?? null;
    const statusFilter =
      typeof rawStatus === "string" && rawStatus.trim()
        ? rawStatus.trim().toUpperCase()
        : null;

    const params = statusFilter
      ? {
          TableName: TABLE_NAME,
          FilterExpression: "#status = :status",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: { ":status": statusFilter },
        }
      : { TableName: TABLE_NAME };

    const result = await docClient.send(new ScanCommand(params));

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        bundles: result.Items ?? [],
        count: result.Count ?? 0,
      }),
    };
  } catch (err) {
    console.error("listBundles error:", err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: "Internal server error" }),
    };
  }
};