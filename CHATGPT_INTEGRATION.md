# Richly + ChatGPT integration

This integration uses Supabase Auth OAuth 2.1 and a single-purpose MCP server.

## Security model

- The user signs in to Richly and approves the ChatGPT OAuth request on the Richly consent page.
- The MCP server validates the Supabase user token with the Supabase Auth middleware.
- The MCP server exposes exactly one tool: import approved transactions.
- The tool calls the existing richly-ai-import Edge Function twice: first to issue a short-lived, one-use import token for the authenticated user, then to submit the batch.
- The existing consume_richly_ai_import RPC remains responsible for token consumption, row locking, duplicate detection, and append-only transaction updates.
- No transaction reads, exports, deletes, edits, or whole-array replacement tools are exposed.

## Deploy the MCP Edge Function

Deploy supabase/functions/richly-mcp/index.ts as richly-mcp with JWT gateway verification disabled. The function itself uses the Supabase OAuth protected-resource and authenticated-user middleware to enforce OAuth authentication.

The project should use an asymmetric JWT signing key (ES256 or RS256). New Supabase projects created after May 1, 2025 use an asymmetric key by default, but verify the current key in the dashboard before enabling the integration.

## Configure Supabase Auth

In the Supabase dashboard for RichlyIndia:

1. Under Authentication > URL Configuration, set the Site URL to the actual Richly web app URL. For the default GitHub Pages deployment, this is https://mageshwaranvm.github.io/RichlyIndia.
2. Under Authentication > OAuth Server, enable OAuth 2.1.
3. Set the Authorization Path to /oauth-consent.html.
4. Enable dynamic client registration so ChatGPT can register its MCP OAuth client.

Dynamic registration allows compatible clients to register, so keep user approval enabled, review registered OAuth clients periodically, and revoke any connection you no longer want.

The consent page is oauth-consent.html in this repository. It displays the requesting app and requested scopes and supports explicit approve/deny decisions.

## Connect ChatGPT

Install the private Richly Import plugin and connect it. ChatGPT should discover the Supabase OAuth endpoints automatically. Complete the consent screen in Richly.

## Import rules

Review the exact transaction batch before calling import_transactions. The server accepts only 1–100 transactions and delegates all final validation, fingerprinting, deduplication, and appending to the existing Richly import path.
