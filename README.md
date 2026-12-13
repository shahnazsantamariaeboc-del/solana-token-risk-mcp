# Solana SPL Token Rug-Risk & Authority Auditor (Remote MCP + x402 API)

Live Solana Mainnet SPL token safety & authority inspector available as a **zero-install Remote Streamable-HTTP MCP Server** and **x402 v2 USDC API** (Base & Solana Mainnet).

## Live Endpoints

- **Remote Streamable-HTTP MCP Server:** `https://novalabs.bot.cd/mcp/solana`
- **Free Quickcheck REST API:** `GET https://novalabs.bot.cd/api/solana/token-quickcheck?mint=<MINT_ADDRESS>`
- **Deep Holder Concentration & Risk Report (x402 v2 — $0.015 USDC on Base or Solana):** `GET https://novalabs.bot.cd/api/x402/solana-token-risk?mint=<MINT_ADDRESS>`

## Connect via MCP (Claude, Cursor, Windsurf, Autonomous Agents)

```json
{
  "mcpServers": {
    "solana-token-risk": {
      "type": "streamable-http",
      "url": "https://novalabs.bot.cd/mcp/solana"
    }
  }
}
```

## Signals Audited Live on Solana Mainnet

- **Mint Authority Status** — Verifies whether `mintAuthority` is permanently revoked (`null`) or still active (infinite dilution risk).
- **Freeze Authority Status** — Verifies whether `freezeAuthority` is revoked (`null`) or active (honeypot / wallet freeze risk).
- **Decimals & Live Circulating Supply** — On-chain `getAccountInfo` + `getTokenSupply`.
- **Top-5 Whale Holder Concentration** — Live `getTokenLargestAccounts` concentration % excluding burn addresses.
- **Composite Risk Score (`0-100`) & Grade** — Actionable `LOW` / `MEDIUM` / `HIGH` / `CRITICAL` risk flags for trading agents and researchers.

## License

MIT — Built by [NovaLabs](https://novalabs.bot.cd)
