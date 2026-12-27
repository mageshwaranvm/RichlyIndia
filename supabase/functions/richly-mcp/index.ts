import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { pipeline } from "npm:@supabase/middleware@1";
import { withOAuthProtectedResource, withSupabase } from "npm:@supabase/server@1";
import { McpServer, StreamableHttpTransport } from "npm:mcp-lite@0.8.2";
import { z } from "npm:zod@4.1.12";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
const IMPORT_URL = SUPABASE_URL + "/functions/v1/richly-ai-import";

const transactionSchema = z.object({
  description: z.string().trim().min(1).max(160),
  amount: z.number().finite().positive().max(100_000_000),
  type: z.enum(["expense", "income"]),
  category: z.string().trim().max(60).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  account: z.string().trim().min(1).max(80),
  note: z.string().max(240).optional(),
  payment: z.string().max(40).optional(),
  sourceMessageId: z.string().max(160).optional(),
});

const handler = pipeline(
  [withOAuthProtectedResource(), withSupabase({ auth: "user" })],
  async (req, { supabase }) => {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      return Response.json({ error: "server_configuration_incomplete" }, { status: 503 });
    }

    const authHeader = req.headers.get("Authorization") || "";
    const accessToken = authHeader.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!accessToken) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }

    // Confirm the authenticated Supabase user again before exposing the import tool.
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData?.user?.id) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }

    const mcp = new McpServer({
      name: "richly-import",
      version: "1.0.0",
      schemaAdapter: (schema) => z.toJSONSchema(schema as z.ZodType),
    });

    // This is intentionally the only exposed tool. It cannot read, edit, delete,
    // replace, rebuild, or export existing Richly data.
    mcp.tool(
      "import_transactions",
      {
        description:
          "Append 1–100 user-approved expense or income transactions to the authenticated Richly account. Uses Richly's existing short-lived import token and atomic, duplicate-detecting append RPC. Never deletes or overwrites existing transactions. Call only after the user has reviewed and approved the exact batch.",
        inputSchema: z.object({
          transactions: z.array(transactionSchema).min(1).max(100),
        }),
      },
      async ({ transactions }) => {
        // Ask the existing import function to issue a one-use token for this
        // authenticated user. The user's OAuth access token never leaves this
        // server and is not returned to the model.
        const issueResponse = await fetch(IMPORT_URL, {
          method: "POST",
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: "Bearer " + accessToken,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ action: "issue" }),
        });

        let issued: Record<string, unknown> = {};
        try {
          issued = await issueResponse.json();
        } catch {
          // Keep the error response generic; never expose tokens or server internals.
        }

        if (!issueResponse.ok || typeof issued.token !== "string") {
          return {
            isError: true,
            content: [{ type: "text", text: "Richly could not authorize this import. Reconnect Richly and try again." }],
          };
        }

        // The existing import function validates every transaction, builds
        // fingerprints, and calls consume_richly_ai_import. That RPC consumes
        // the token under row lock, locks the user's data row, deduplicates,
        // and appends only new transactions.
        const importResponse = await fetch(IMPORT_URL, {
          method: "POST",
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: "Bearer " + issued.token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ action: "import", transactions }),
        });

        let imported: Record<string, unknown> = {};
        try {
          imported = await importResponse.json();
        } catch {
          // Do not expose database or token details.
        }

        if (!importResponse.ok || imported.success !== true) {
          return {
            isError: true,
            content: [{ type: "text", text: "Richly did not confirm the import. No success should be assumed; check Richly before retrying." }],
          };
        }

        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              success: true,
              added: Number(imported.added) || 0,
              duplicates: Number(imported.duplicates) || 0,
              received: Number(imported.received) || transactions.length,
            }),
          }],
        };
      },
    );

    const transport = new StreamableHttpTransport();
    const httpHandler = transport.bind(mcp);
    return await httpHandler(req);
  },
);

Deno.serve(handler);
