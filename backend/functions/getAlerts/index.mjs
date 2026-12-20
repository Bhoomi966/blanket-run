import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});
const EVENTS_TABLE = process.env.EVENTS_TABLE || "OpsEvents";
const CORS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,OPTIONS",
};
const res = (statusCode, data) => ({
  statusCode,
  headers: CORS,
  body: JSON.stringify(data),
});

const redactPin = (text) => {
  if (!text) return text;
  return String(text)
    .replace(/\s*\(\s*(?:(?:pin|otp)\s*[:#-]?\s*)?\d{4}\s*\)/gi, "")
    .replace(/\b(pin|otp)\s*[:#-]?\s*\d{4}\b/gi, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
};

export const handler = async (event) => {
  try {
    const qs = event?.queryStringParameters || {};
    const typeF = qs.type ? String(qs.type).trim().toUpperCase() : null;
    const shelterF = qs.shelterId ? String(qs.shelterId).trim() : null;
    const sinceF = qs.since ? String(qs.since).trim() : null;
    const n = Number(qs.limit);
    const limit = Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 200) : 50;

    const { Items = [] } = await ddb.send(new ScanCommand({ TableName: EVENTS_TABLE }));
    let items = Items;
    if (typeF) items = items.filter((e) => String(e.type || "").toUpperCase() === typeF);
    if (shelterF) items = items.filter((e) => e.shelterId === shelterF);
    if (sinceF) items = items.filter((e) => String(e.timestamp || "") > sinceF);
    items.sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")));

    const events = items.slice(0, limit).map((e) => {
      const sanitized = { ...e };
      delete sanitized.pin;
      delete sanitized.otp;
      if (sanitized.label) sanitized.label = redactPin(sanitized.label);
      if (sanitized.detail) sanitized.detail = redactPin(sanitized.detail);
      return sanitized;
    });
    const alerts = events.filter((e) => String(e.type || "").toUpperCase() === "SPLIT-DROP");
    return res(200, { events, alerts, count: events.length });
  } catch (err) {
    console.error("getAlerts error:", err);
    return res(500, { error: "Internal server error" });
  }
};
