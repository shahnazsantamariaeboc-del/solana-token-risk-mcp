# Solana SPL, Pump.fun & Token-2022 Rug-Pull Risk Auditor (18-Signal CLI + Node.js + MCP)

Zero-dependency Node.js forensic scanner and Remote MCP server for **Solana SPL**, **Token-2022**, and **Pump.fun** tokens. Combines live Solana Mainnet JSON-RPC (`getAccountInfo` `jsonParsed` + `getTokenLargestAccounts`), **Token-2022 extension trap analysis**, **AMM-excluded whale concentration**, and **DexScreener liquidity + LP lock verification** into a deterministic 0–100 Rug Risk Score.

## Live Hosted Integrations

- **Interactive Browser Scanner (Free)**: [https://novalabs.bot.cd/tools/solana-token-risk](https://novalabs.bot.cd/tools/solana-token-risk)
- **Bulk Cloud Actor on Apify Store ($0.015/token)**: [https://apify.com/novalabs_ai/solana-token-risk-rug-auditor](https://apify.com/novalabs_ai/solana-token-risk-rug-auditor)
- **Remote Streamable-HTTP MCP Server**: `https://novalabs.bot.cd/mcp/solana` (Official MCP Registry: `cd.bot.novalabs/solana-token-risk-auditor`)
- **Dual-Chain x402 v2 USDC API ($0.01 Base + Solana)**: `GET https://novalabs.bot.cd/api/x402/solana-token-risk?mint=<MINT>`

## What 18 Signals Does It Audit?

1. **Mint Authority Status** (infinite supply dilution vector vs revoked/canonical issuer)
2. **Freeze Authority Status** (honeypot / wallet freeze trap vs revoked)
3. **Token-2022 `PermanentDelegate`** (arbitrary token seizure / burn from any holder wallet)
4. **Token-2022 `NonTransferable`** (soulbound / unsellable trap)
5. **Token-2022 `DefaultAccountState = Frozen`** (all new buyer token accounts start frozen)
6. **Token-2022 `TransferHook`** (arbitrary custom program execution / blacklist on every swap)
7. **Token-2022 `TransferFeeConfig`** (hidden transfer/sell tax up to 10,000 bps = 100% honeypot)
8. **Token-2022 `TransferFeeConfigAuthority`** (mutable tax rate authority — 0% today, 99% tomorrow)
9. **Token-2022 `MintCloseAuthority` & Metadata Mutability**
10. **AMM-Excluded Top-1 Single Whale Concentration** (excludes Raydium, Pump.fun, Meteora, Orca vault pools)
11. **AMM-Excluded Top-5 & Top-10 Holder Concentration**
12. **Creator & Coordinated Insider Wallet Holdings** (cross-verified with RugCheck telemetry)
13. **LP Lock & Burn Percentage**
14. **Total DEX USD Liquidity Depth** (Raydium, Meteora, Orca, PumpSwap via DexScreener)
15. **FDV-to-Liquidity Ratio** (paper market cap vs actual exit liquidity)
16. **Pair Age (<1h / <24h Sniper Risk)**
17. **24h Buy vs Sell Transaction Asymmetry** (honeypot / sell-block indicator)
18. **Pump.fun Bonding Curve Graduation Status** (pre-DEX vs graduated DEX liquidity)

## Quick Start (CLI & Node.js)

```bash
git clone https://github.com/shahnazsantamariaeboc-del/solana-token-risk-mcp.git
cd solana-token-risk-mcp

# Audit PayPal USD (Token-2022 with PermanentDelegate & TransferHook extensions)
node cli.js 2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo

# Discover & audit 3 live trending Solana / Pump.fun boosted tokens
node cli.js --trending
```

## Connect Claude Desktop, Cursor, Windsurf, or MCP Agents

```json
{
  "mcpServers": {
    "novalabs-solana-risk": {
      "url": "https://novalabs.bot.cd/mcp/solana"
    }
  }
}
```

Tools exposed:
- `solana_spl_token_risk_quickcheck` — 18-signal forensic audit for any Base58 Solana mint.
- `discover_trending_solana_token_risks` — auto-discover and audit live trending Solana / Pump.fun tokens.

## License

MIT © [NovaLabs](https://novalabs.bot.cd)
