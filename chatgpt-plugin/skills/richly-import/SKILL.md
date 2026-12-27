---
name: richly-import
description: Use when the user asks to append approved expense or income transactions to their Richly account.
---

# Richly transaction import

- Use only the Richly import_transactions tool.
- The tool is append-only and uses Richly's existing authenticated import Edge Function and atomic, duplicate-detecting database RPC.
- Never use SQL or any alternate route to write Richly transaction data.
- Never delete, edit, replace, rebuild, or overwrite existing transactions.
- Before importing, show the proposed transactions with date, type, amount, description, account, and category.
- Import only transactions the user has explicitly approved. Use the exact categories and decisions the user supplied; hold unclear records for confirmation.
- Keep batches at or below 100 transactions.
- Preserve source message IDs when available.
- Report the exact added, duplicates, and received counts returned by the tool. Never claim success if the tool did not confirm it.
- If authorization fails or the tool reports an uncertain result, stop. Do not fall back to direct SQL or a whole-array update.
