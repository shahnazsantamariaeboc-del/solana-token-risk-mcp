#!/usr/bin/env node
'use strict';

const { auditSingleSolanaMint, auditSolanaTokensBatch } = require('./index.js');

async function main() {
    const args = process.argv.slice(2);
    const rpcUrl = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
    const jsonFlag = args.includes('--json');
    const trendingFlag = args.includes('--trending');
    const positional = args.filter((a) => !a.startsWith('--'));

    if (!trendingFlag && positional.length === 0) {
        console.log(`NovaLabs 18-Signal Solana, Pump.fun & Token-2022 Rug Auditor (v2.0.0)
Usage:
  node cli.js <MINT_ADDRESS> [--json]
  node cli.js --trending [--json]

Environment:
  SOLANA_RPC_URL   Optional custom Solana Mainnet RPC URL (defaults to api.mainnet-beta.solana.com)

Cloud & Agent Integrations:
  Web Scanner : https://novalabs.bot.cd/tools/solana-token-risk
  Remote MCP  : https://novalabs.bot.cd/mcp/solana
  Apify Actor : https://apify.com/novalabs_ai/solana-token-risk-rug-auditor
  x402 API    : https://novalabs.bot.cd/api/x402/solana-token-risk?mint=<MINT>`);
        process.exit(0);
    }

    if (trendingFlag) {
        const batch = await auditSolanaTokensBatch({
            mints: [],
            discoverTrendingBoosts: true,
            maxTokens: 3,
            rpcUrl,
            concurrency: 2,
        });
        if (jsonFlag) {
            console.log(JSON.stringify(batch, null, 2));
            return;
        }
        for (const r of batch.results) {
            console.log(`[${r.riskLevel}] ${r.symbol || r.mint} (${r.mint}) — Risk ${r.riskScore}/100 | Liq $${(r.market?.totalLiquidityUsd ?? 0).toLocaleString()} | Verdict: ${r.verdict}`);
        }
        return;
    }

    const report = await auditSingleSolanaMint(positional[0], { rpcUrl });
    if (jsonFlag) {
        console.log(JSON.stringify(report, null, 2));
        return;
    }
    if (!report.ok) {
        console.error(`Audit failed for ${positional[0]}: ${report.error}`);
        process.exit(1);
    }
    console.log(`=== ${report.symbol} (${report.name}) [${report.onChain.tokenStandard}] ===`);
    console.log(`Mint        : ${report.mint}${report.isPumpFunToken ? ' [Pump.fun]' : ''}`);
    console.log(`Risk Score  : ${report.riskScore}/100 (${report.riskLevel}) | Safety: ${report.safetyScore}/100 | Verdict: ${report.verdict}`);
    console.log(`Authorities : Mint=${report.onChain.mintAuthorityActive ? 'ACTIVE (' + report.onChain.mintAuthority + ')' : 'Revoked'} | Freeze=${report.onChain.freezeAuthorityActive ? 'ACTIVE' : 'Revoked'}`);
    if (report.token2022Extensions?.extensionNames?.length) {
        console.log(`Token-2022  : ${report.token2022Extensions.extensionNames.join(', ')}`);
    }
    console.log(`Whales      : Top-1=${report.holders?.top1WhalePct ?? 0}% | Top-5=${report.holders?.top5WhalesPct ?? 0}% | Top-10=${report.holders?.top10WhalesPct ?? 0}% (non-AMM)`);
    console.log(`Market      : Price=$${report.market?.priceUsd ?? 'N/A'} | Liq=$${(report.market?.totalLiquidityUsd ?? 0).toLocaleString()} | 24h Vol=$${(report.market?.volume24hUsd ?? 0).toLocaleString()}`);
    if (report.riskFlags?.length) {
        console.log(`Risk Flags  :\n` + report.riskFlags.map((f) => `  - [${f.severity}] ${f.code} (+${f.points}): ${f.message}`).join('\n'));
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
