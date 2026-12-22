export type InspectorStatus = "PASS" | "WARN" | "FAIL" | "PARTIAL";

export type InspectorPage = {
  returned: number;
  offset: number;
  next_offset: number | null;
  total?: number;
  dll?: string;
  sites_returned?: number;
  fragments_returned?: number;
};

type Json = null | boolean | number | string | readonly Json[] | JsonRecord;
type JsonRecord = { [key: string]: Json };

export type InspectorFields = JsonRecord & {
  message?: string;
  text?: string;
  rows?: JsonRecord[];
  blocks?: { dll: string; text: string }[];
  path?: string;
  context?: { path: string; first: number; lines: string[] }[];
  page?: InspectorPage;
  pages?: InspectorPage[];
};

export type InspectorResult = InspectorFields & {
  status: InspectorStatus;
  action: string;
};

const pageSchema = {
  type: "object",
  required: ["returned", "offset", "next_offset"],
  properties: {
    returned: { type: "integer" },
    offset: { type: "integer" },
    next_offset: { anyOf: [{ type: "integer" }, { type: "null" }] },
    total: { type: "integer" },
    dll: { type: "string" },
    sites_returned: { type: "integer" },
    fragments_returned: { type: "integer" },
  },
};

/** Shared envelope. The game-inspector skill describes action-specific data. */
export const inspectorOutputSchema = {
  type: "object",
  required: ["status", "action"],
  properties: {
    status: { type: "string", enum: ["PASS", "WARN", "FAIL", "PARTIAL"] },
    action: { type: "string" },
    message: { type: "string" },
    text: { type: "string" },
    rows: { type: "array", items: { type: "object" } },
    blocks: { type: "array", items: { type: "object" } },
    path: { type: "string" },
    context: { type: "array", items: { type: "object" } },
    page: pageSchema,
    pages: { type: "array", items: pageSchema },
  },
};
