'use strict';

/**
 * NovaLabs 18-Signal Solana SPL, Token-2022, Pump.fun & DEX Rug-Pull / Honeypot Risk Engine
 * Zero private API keys required. Combines 3 real-time verification planes:
 *   1. Direct Solana Mainnet JSON-RPC (`getMultipleAccounts` jsonParsed + optional `getTokenLargestAccounts`)
 *   2. DexScreener Solana Market, Liquidity & Buy/Sell Honeypot Plane (`/tokens/v1/solana/...`, boosts & search)
 *   3. AMM-Aware Holder Concentration, LP Lock %, Creator Balance & Insider Plane (`api.rugcheck.xyz` + RPC fallback)
 */

const TOKEN_PROGRAM_CLASSIC = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_PROGRAM_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

const DEFAULT_RPC_ENDPOINTS = [
    'https://api.mainnet-beta.solana.com',
    'https://solana-rpc.publicnode.com',
];

const CANONICAL_KNOWN_ASSETS = {
    EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: {
        symbol: 'USDC',
        name: 'USD Coin (Circle)',
        category: 'regulated_stablecoin',
        issuer: 'Circle',
    },
    Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: {
        symbol: 'USDT',
        name: 'USDT (Tether)',
        category: 'regulated_stablecoin',
        issuer: 'Tether',
    },
    '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo': {
        symbol: 'PYUSD',
        name: 'PayPal USD (Paxos)',
        category: 'regulated_stablecoin',
        issuer: 'Paxos / PayPal',
    },
    So11111111111111111111111111111111111111112: {
        symbol: 'SOL',
        name: 'Wrapped SOL',
        category: 'native_wrapped',
        issuer: 'Solana Native',
    },
    JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: {
        symbol: 'JUP',
        name: 'Jupiter',
        category: 'established_defi',
        issuer: 'Jupiter Exchange',
    },
    DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: {
        symbol: 'BONK',
        name: 'Bonk',
        category: 'established_community',
        issuer: 'Bonk DAO',
    },
    '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R': {
        symbol: 'RAY',
        name: 'Raydium',
        category: 'established_defi',
        issuer: 'Raydium Protocol',
    },
    mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: {
        symbol: 'mSOL',
        name: 'Marinade Staked SOL',
        category: 'liquid_staking',
        issuer: 'Marinade Finance',
    },
    J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: {
        symbol: 'JitoSOL',
        name: 'Jito Staked SOL',
        category: 'liquid_staking',
        issuer: 'Jito Network',
    },
};

function isValidSolanaMint(str) {
    return typeof str === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(str.trim());
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 10000) {
    const res = await fetch(url, {
        ...options,
        headers: {
            Accept: 'application/json',
            'User-Agent': 'NovaLabs-Solana-Token-Risk-Auditor/2.0 (+https://novalabs.bot.cd)',
            ...(options.headers || {}),
        },
        signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return res.json();
}

async function solanaRpcCall(method, params, customRpcUrl = null, timeoutMs = 10000) {
    const candidates = customRpcUrl
        ? [customRpcUrl, ...DEFAULT_RPC_ENDPOINTS]
        : DEFAULT_RPC_ENDPOINTS;
    let lastErr = null;
    for (const endpoint of candidates) {
        try {
            const data = await fetchJsonWithTimeout(
                endpoint,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
                },
                timeoutMs
            );
            if (data && data.error) {
                lastErr = new Error(data.error.message || JSON.stringify(data.error));
                continue;
            }
            return data.result;
        } catch (err) {
            lastErr = err;
        }
    }
    throw lastErr || new Error(`Solana RPC ${method} failed across endpoints`);
}

/**
 * Discover Solana mints from DexScreener trending token boosts and/or keyword search.
 */
async function discoverSolanaMints({
    mints = [],
    discoverTrendingBoosts = false,
    searchQuery = '',
    maxTokens = 25,
} = {}) {
    const seen = new Set();
    const ordered = [];
    const discoverySourceByMint = {};

    const addMint = (raw, source) => {
        const clean = String(raw || '').trim();
        if (!isValidSolanaMint(clean)) return;
        if (seen.has(clean)) return;
        seen.add(clean);
        ordered.push(clean);
        discoverySourceByMint[clean] = source;
    };

    for (const m of Array.isArray(mints) ? mints : []) {
        addMint(m, 'explicit_input');
    }

    const cap = Math.max(1, Math.min(200, Number(maxTokens) || 25));

    if (searchQuery && String(searchQuery).trim() && ordered.length < cap) {
        try {
            const q = encodeURIComponent(String(searchQuery).trim());
            const data = await fetchJsonWithTimeout(
                `https://api.dexscreener.com/latest/dex/search?q=${q}`,
                {},
                9000
            );
            const pairs = Array.isArray(data?.pairs) ? data.pairs : [];
            for (const p of pairs) {
                if (p?.chainId === 'solana' && p?.baseToken?.address) {
                    addMint(p.baseToken.address, `dexscreener_search:${String(searchQuery).trim()}`);
                    if (ordered.length >= cap) break;
                }
            }
        } catch {
            // non-fatal discovery fallback
        }
    }

    if (discoverTrendingBoosts && ordered.length < cap) {
        try {
            const boosts = await fetchJsonWithTimeout(
                'https://api.dexscreener.com/token-boosts/latest/v1',
                {},
                9000
            );
            if (Array.isArray(boosts)) {
                for (const b of boosts) {
                    if (b?.chainId === 'solana' && b?.tokenAddress) {
                        addMint(b.tokenAddress, 'dexscreener_trending_boosts');
                        if (ordered.length >= cap) break;
                    }
                }
            }
        } catch {
            // non-fatal discovery fallback
        }
    }

    return {
        mints: ordered.slice(0, cap),
        discoverySourceByMint,
    };
}

/**
 * Batch fetch on-chain mint accounts in chunks of 100 via `getMultipleAccounts` (`jsonParsed`).
 */
async function fetchOnChainMintsBatch(mints, customRpcUrl = null) {
    const out = {};
    const chunkSize = 100;
    for (let i = 0; i < mints.length; i += chunkSize) {
        const slice = mints.slice(i, i + chunkSize);
        const result = await solanaRpcCall(
            'getMultipleAccounts',
            [slice, { encoding: 'jsonParsed', commitment: 'confirmed' }],
            customRpcUrl,
            12000
        );
        const values = Array.isArray(result?.value) ? result.value : [];
        for (let idx = 0; idx < slice.length; idx++) {
            out[slice[idx]] = values[idx] || null;
        }
    }
    return out;
}

/**
 * Parse Token-2022 extensions into structured security flags.
 */
function parseToken2022Extensions(extensionsRaw) {
    const list = Array.isArray(extensionsRaw) ? extensionsRaw : [];
    const summary = {
        extensionNames: [],
        hasPermanentDelegate: false,
        permanentDelegate: null,
        hasTransferFee: false,
        transferFeeBasisPoints: 0,
        transferFeePct: 0,
        transferFeeConfigAuthority: null,
        withdrawWithheldAuthority: null,
        hasTransferHook: false,
        transferHookProgramId: null,
        transferHookAuthority: null,
        isNonTransferable: false,
        defaultAccountState: null,
        mintCloseAuthority: null,
        onChainMetadata: null,
    };

    for (const item of list) {
        const ext = item?.extension;
        const st = item?.state || {};
        if (!ext) continue;
        summary.extensionNames.push(ext);

        if (ext === 'permanentDelegate' && st.delegate) {
            summary.hasPermanentDelegate = true;
            summary.permanentDelegate = st.delegate;
        } else if (ext === 'transferFeeConfig') {
            summary.hasTransferFee = true;
            const bps = Number(
                st?.newerTransferFee?.transferFeeBasisPoints ??
                    st?.olderTransferFee?.transferFeeBasisPoints ??
                    0
            );
            summary.transferFeeBasisPoints = bps;
            summary.transferFeePct = Number((bps / 100).toFixed(2));
            summary.transferFeeConfigAuthority = st.transferFeeConfigAuthority || null;
            summary.withdrawWithheldAuthority = st.withdrawWithheldAuthority || null;
        } else if (ext === 'transferHook') {
            summary.transferHookProgramId = st.programId || null;
            summary.transferHookAuthority = st.authority || null;
            if (st.programId) summary.hasTransferHook = true;
        } else if (ext === 'nonTransferable') {
            summary.isNonTransferable = true;
        } else if (ext === 'defaultAccountState') {
            summary.defaultAccountState = st.state || null;
        } else if (ext === 'mintCloseAuthority') {
            summary.mintCloseAuthority = st.closeAuthority || null;
        } else if (ext === 'tokenMetadata') {
            summary.onChainMetadata = {
                name: st.name || null,
                symbol: st.symbol || null,
                uri: st.uri || null,
                updateAuthority: st.updateAuthority || null,
            };
        }
    }

    return summary;
}

/**
 * Batch fetch DexScreener market, liquidity, volume & buy/sell transaction telemetry (30 mints/request).
 */
async function fetchDexScreenerBatch(mints) {
    const out = {};
    const chunkSize = 30;
    for (let i = 0; i < mints.length; i += chunkSize) {
        const slice = mints.slice(i, i + chunkSize);
        try {
            const pairs = await fetchJsonWithTimeout(
                `https://api.dexscreener.com/tokens/v1/solana/${slice.join(',')}`,
                {},
                10000
            );
            const byMint = {};
            if (Array.isArray(pairs)) {
                for (const p of pairs) {
                    const baseAddr = p?.baseToken?.address;
                    if (baseAddr && slice.includes(baseAddr)) {
                        if (!byMint[baseAddr]) byMint[baseAddr] = [];
                        byMint[baseAddr].push(p);
                    }
                }
            }
            for (const m of slice) {
                const mp = byMint[m] || [];
                if (!mp.length) {
                    out[m] = null;
                    continue;
                }
                mp.sort((a, b) => Number(b?.liquidity?.usd || 0) - Number(a?.liquidity?.usd || 0));
                const primary = mp[0];
                let totalLiquidityUsd = 0;
                let totalVolume24hUsd = 0;
                let buys24h = 0;
                let sells24h = 0;
                let earliestCreated = null;

                for (const p of mp) {
                    totalLiquidityUsd += Number(p?.liquidity?.usd || 0);
                    totalVolume24hUsd += Number(p?.volume?.h24 || 0);
                    buys24h += Number(p?.txns?.h24?.buys || 0);
                    sells24h += Number(p?.txns?.h24?.sells || 0);
                    if (p?.pairCreatedAt) {
                        const ts = Number(p.pairCreatedAt);
                        if (ts > 0 && (earliestCreated === null || ts < earliestCreated)) {
                            earliestCreated = ts;
                        }
                    }
                }

                const fdvUsd = Number(primary?.fdv || primary?.marketCap || 0);
                const marketCapUsd = Number(primary?.marketCap || primary?.fdv || 0);
                const priceUsd = primary?.priceUsd ? Number(primary.priceUsd) : null;
                const pairAgeHours = earliestCreated
                    ? Number(((Date.now() - earliestCreated) / 3600000).toFixed(2))
                    : null;
                const websites = Array.isArray(primary?.info?.websites)
                    ? primary.info.websites.map((w) => w?.url).filter(Boolean)
                    : [];
                const socials = Array.isArray(primary?.info?.socials)
                    ? primary.info.socials
                          .map((s) => ({ type: s?.type || 'link', url: s?.url }))
                          .filter((s) => s.url)
                    : [];

                out[m] = {
                    listedOnDex: true,
                    symbol: primary?.baseToken?.symbol || null,
                    name: primary?.baseToken?.name || null,
                    primaryDex: primary?.dexId || null,
                    isPreGraduationBondingCurve:
                        primary?.dexId === "pumpfun" &&
                        totalLiquidityUsd === 0 &&
                        marketCapUsd > 0,
                    primaryPairAddress: primary?.pairAddress || null,
                    dexUrl: primary?.url || `https://dexscreener.com/solana/${m}`,
                    dexPairCount: mp.length,
                    priceUsd,
                    totalLiquidityUsd: Number(totalLiquidityUsd.toFixed(2)),
                    fdvUsd: Number(fdvUsd.toFixed(2)),
                    marketCapUsd: Number(marketCapUsd.toFixed(2)),
                    liquidityToFdvPct:
                        fdvUsd > 0 ? Number(((totalLiquidityUsd / fdvUsd) * 100).toFixed(2)) : null,
                    volume24hUsd: Number(totalVolume24hUsd.toFixed(2)),
                    buys24h,
                    sells24h,
                    sellToBuyRatio:
                        buys24h > 0 ? Number((sells24h / buys24h).toFixed(3)) : null,
                    priceChange24hPct:
                        primary?.priceChange?.h24 !== undefined ? Number(primary.priceChange.h24) : null,
                    pairAgeHours,
                    websites,
                    socials,
                };
            }
        } catch {
            for (const m of slice) out[m] = null;
        }
    }
    return out;
}

/**
 * Fetch AMM-aware holder concentration, LP lock %, creator holdings & insider telemetry.
 * Uses RugCheck v1 report with graceful fallback to direct RPC `getTokenLargestAccounts`.
 */
async function fetchHolderAndLpPlane(mint, supplyUi, decimals, customRpcUrl = null) {
    try {
        const rep = await fetchJsonWithTimeout(
            `https://api.rugcheck.xyz/v1/tokens/${mint}/report`,
            {},
            6500
        );
        if (rep && Array.isArray(rep.topHolders)) {
            const known = rep.knownAccounts || {};
            let ammAndLockerPct = 0;
            let insiderPct = 0;
            let insiderWalletsCount = 0;
            const nonAmmWhales = [];

            for (const h of rep.topHolders) {
                const pct = Number(h?.pct || 0);
                const ownerKey = h?.owner || '';
                const addrKey = h?.address || '';
                const knownEntry = known[ownerKey] || known[addrKey] || null;
                const acctType = String(knownEntry?.type || '').toUpperCase();

                if (acctType === 'AMM' || acctType === 'LOCKER' || acctType === 'BURN') {
                    ammAndLockerPct += pct;
                    continue;
                }
                if (h?.insider) {
                    insiderWalletsCount += 1;
                    insiderPct += pct;
                }
                nonAmmWhales.push({
                    tokenAccount: addrKey || null,
                    owner: ownerKey || null,
                    label: knownEntry?.name || null,
                    pct: Number(pct.toFixed(2)),
                    insider: Boolean(h?.insider),
                });
            }

            nonAmmWhales.sort((a, b) => b.pct - a.pct);
            const top1WhalePct = nonAmmWhales[0]?.pct || 0;
            const top5WhalesPct = Number(
                nonAmmWhales.slice(0, 5).reduce((acc, x) => acc + x.pct, 0).toFixed(2)
            );
            const top10WhalesPct = Number(
                nonAmmWhales.slice(0, 10).reduce((acc, x) => acc + x.pct, 0).toFixed(2)
            );

            let maxLpLockedPct = null;
            if (Array.isArray(rep.markets) && rep.markets.length > 0) {
                for (const mk of rep.markets) {
                    const locked = mk?.lp?.lpLockedPct;
                    if (typeof locked === 'number' && (maxLpLockedPct === null || locked > maxLpLockedPct)) {
                        maxLpLockedPct = Number(locked.toFixed(2));
                    }
                }
            }

            let creatorHoldingPct = null;
            if (typeof rep.creatorBalance === 'number' && supplyUi > 0) {
                const creatorUi = rep.creatorBalance / 10 ** decimals;
                creatorHoldingPct = Number(((creatorUi / supplyUi) * 100).toFixed(2));
            }

            return {
                source: 'amm_aware_indexer',
                isConfirmedRugged: Boolean(rep.rugged),
                creatorAddress: rep.creator || null,
                creatorHoldingPct,
                lpLockedPct: maxLpLockedPct,
                ammAndLockerSupplyPct: Number(ammAndLockerPct.toFixed(2)),
                top1WhalePct: Number(top1WhalePct.toFixed(2)),
                top5WhalesPct,
                top10WhalesPct,
                insiderWalletsCount,
                insiderHoldingPct: Number(insiderPct.toFixed(2)),
                topNonAmmHolders: nonAmmWhales.slice(0, 5),
                metaName: rep?.tokenMeta?.name || null,
                metaSymbol: rep?.tokenMeta?.symbol || null,
            };
        }
    } catch {
        // fallback to direct RPC getTokenLargestAccounts below
    }

    if (supplyUi > 0) {
        try {
            const largest = await solanaRpcCall(
                'getTokenLargestAccounts',
                [mint, { commitment: 'confirmed' }],
                customRpcUrl,
                7000
            );
            const list = Array.isArray(largest?.value) ? largest.value : [];
            if (list.length > 0) {
                const pcts = list.map((item) => {
                    const ui = Number(item?.amount || 0) / 10 ** decimals;
                    return Number(((ui / supplyUi) * 100).toFixed(2));
                });
                return {
                    source: 'solana_rpc_largest_accounts',
                    isConfirmedRugged: false,
                    creatorAddress: null,
                    creatorHoldingPct: null,
                    lpLockedPct: null,
                    ammAndLockerSupplyPct: null,
                    top1WhalePct: pcts[0] || 0,
                    top5WhalesPct: Number(pcts.slice(0, 5).reduce((a, b) => a + b, 0).toFixed(2)),
                    top10WhalesPct: Number(pcts.slice(0, 10).reduce((a, b) => a + b, 0).toFixed(2)),
                    insiderWalletsCount: 0,
                    insiderHoldingPct: 0,
                    topNonAmmHolders: list.slice(0, 5).map((item, idx) => ({
                        tokenAccount: item?.address || null,
                        owner: null,
                        label: null,
                        pct: pcts[idx],
                        insider: false,
                    })),
                    metaName: null,
                    metaSymbol: null,
                };
            }
        } catch {
            // public RPC may rate-limit getTokenLargestAccounts without custom RPC key
        }
    }

    return {
        source: 'unavailable',
        isConfirmedRugged: false,
        creatorAddress: null,
        creatorHoldingPct: null,
        lpLockedPct: null,
        ammAndLockerSupplyPct: null,
        top1WhalePct: null,
        top5WhalesPct: null,
        top10WhalesPct: null,
        insiderWalletsCount: 0,
        insiderHoldingPct: 0,
        topNonAmmHolders: [],
        metaName: null,
        metaSymbol: null,
    };
}

/**
 * Compute deterministic 0-100 Rug-Pull & Honeypot Risk Score across 18 signals.
 */
function scoreSolanaTokenRisk({ mint, onChain, ext, market, holders, canonical }) {
    let score = 0;
    const riskFlags = [];
    const passedChecks = [];

    const isRegulatedStable = canonical?.category === 'regulated_stablecoin';
    const isCanonical = Boolean(canonical);

    // 1. Confirmed historical rug
    if (holders.isConfirmedRugged) {
        score += 85;
        riskFlags.push('CRITICAL: Token is flagged as historically rugged (liquidity pulled or supply dumped).');
    }

    // 2. Token-2022 Permanent Delegate
    if (ext.hasPermanentDelegate) {
        if (isRegulatedStable) {
            passedChecks.push(
                `Regulated issuer (${canonical.issuer}) retains Token-2022 permanentDelegate by compliance design.`
            );
        } else {
            score += 55;
            riskFlags.push(
                `CRITICAL: Token-2022 permanentDelegate is ACTIVE (${ext.permanentDelegate}) — delegate can seize or burn tokens from ANY holder wallet.`
            );
        }
    } else if (onChain.isToken2022) {
        passedChecks.push('Token-2022 permanentDelegate is disabled.');
    }

    // 3. Token-2022 Non-Transferable or Default Frozen Account State
    if (ext.isNonTransferable || ext.defaultAccountState === 'frozen') {
        score += 65;
        riskFlags.push(
            `CRITICAL HONEYPOT: Token-2022 is non-transferable or initializes holder accounts as frozen (${ext.defaultAccountState || 'nonTransferable'}).`
        );
    }

    // 4. Token-2022 Transfer Fee / Sell Tax Honeypot
    if (ext.hasTransferFee) {
        if (ext.transferFeeBasisPoints >= 5000) {
            score += 60;
            riskFlags.push(
                `CRITICAL HONEYPOT: Token-2022 transfer fee is ${ext.transferFeePct}% (${ext.transferFeeBasisPoints} bps).`
            );
        } else if (ext.transferFeeBasisPoints >= 1000) {
            score += 30;
            riskFlags.push(
                `HIGH: Token-2022 enforces a ${ext.transferFeePct}% transfer tax (${ext.transferFeeBasisPoints} bps).`
            );
        } else if (ext.transferFeeConfigAuthority && !isRegulatedStable) {
            score += 18;
            riskFlags.push(
                `MODERATE: Token-2022 transferFeeConfigAuthority is active (${ext.transferFeeConfigAuthority}) — creator could raise transfer tax later.`
            );
        }
    }

    // 5. Token-2022 Arbitrary Transfer Hook Program
    if (ext.hasTransferHook && !isRegulatedStable) {
        score += 25;
        riskFlags.push(
            `HIGH: Token-2022 executes custom transferHook program (${ext.transferHookProgramId}) on every transfer — verify hook cannot block sells.`
        );
    }

    // 6. Mint Authority (Supply Inflation Vector)
    if (onChain.mintAuthorityActive) {
        if (isRegulatedStable || canonical?.category === 'liquid_staking') {
            passedChecks.push(
                `Known protocol/issuer (${canonical.issuer}) manages mintAuthority (${onChain.mintAuthority}).`
            );
        } else {
            score += 35;
            riskFlags.push(
                `HIGH: mintAuthority is ACTIVE (${onChain.mintAuthority}) — authority can mint unlimited new tokens and dump liquidity.`
            );
        }
    } else {
        passedChecks.push('mintAuthority is renounced (fixed max supply).');
    }

    // 7. Freeze Authority (Wallet Freeze Honeypot Vector)
    if (onChain.freezeAuthorityActive) {
        if (isRegulatedStable) {
            passedChecks.push(
                `Regulated stablecoin issuer (${canonical.issuer}) retains freezeAuthority for compliance.`
            );
        } else {
            score += 25;
            riskFlags.push(
                `HIGH: freezeAuthority is ACTIVE (${onChain.freezeAuthority}) — authority can freeze buyer token accounts so they cannot sell.`
            );
        }
    } else {
        passedChecks.push('freezeAuthority is renounced (holders cannot be frozen).');
    }

    // 8. DEX Liquidity & Zero-Sell Honeypot Telemetry
    if (!market || !market.listedOnDex) {
        if (!isCanonical) {
            score += 25;
            riskFlags.push('HIGH: No active Solana DEX liquidity pool found on DexScreener (unlisted, pre-bond, or dead LP).');
        }
    } else {
        if (market.buys24h >= 15 && market.sells24h === 0) {
            score += 55;
            riskFlags.push(
                `CRITICAL HONEYPOT: ${market.buys24h} buys vs 0 sells in 24h on ${market.primaryDex} — strong indicator of a sell-blocking honeypot.`
            );
        } else if (market.buys24h >= 25 && market.sellToBuyRatio !== null && market.sellToBuyRatio < 0.05) {
            score += 35;
            riskFlags.push(
                `HIGH: Extreme buy/sell imbalance (${market.buys24h} buys vs ${market.sells24h} sells in 24h) — potential sell restriction.`
            );
        } else if (market.buys24h + market.sells24h > 10) {
            passedChecks.push(
                `Healthy two-way DEX trading verified (${market.buys24h} buys / ${market.sells24h} sells in 24h).`
            );
        }

        if (market.isPreGraduationBondingCurve && !isCanonical) {
            score += 18;
            riskFlags.push(
                `MODERATE: Pre-graduation Pump.fun bonding curve ($${market.marketCapUsd.toLocaleString()} market cap; not yet graduated to AMM DEX).`
            );
        } else if (market.totalLiquidityUsd < 1000 && !isCanonical) {
            score += 30;
            riskFlags.push(
                `HIGH: Critically low DEX liquidity ($${market.totalLiquidityUsd.toLocaleString()}) — extreme slippage or rugged pool.`
            );
        } else if (market.totalLiquidityUsd < 10000 && !isCanonical) {
            score += 15;
            riskFlags.push(
                `MODERATE: Thin DEX liquidity ($${market.totalLiquidityUsd.toLocaleString()}) — vulnerable to single-wallet exit volatility.`
            );
        } else {
            passedChecks.push(`Solid DEX liquidity ($${market.totalLiquidityUsd.toLocaleString()} USD).`);
        }

        if (
            !isCanonical &&
            market.fdvUsd > 100000 &&
            market.liquidityToFdvPct !== null &&
            market.liquidityToFdvPct < 1.0
        ) {
            score += 12;
            riskFlags.push(
                `MODERATE: Hollow liquidity-to-FDV ratio (${market.liquidityToFdvPct}% liquidity backing $${market.fdvUsd.toLocaleString()} FDV).`
            );
        }

        if (!isCanonical && market.pairAgeHours !== null) {
            if (market.pairAgeHours < 6) {
                score += 12;
                riskFlags.push(`MODERATE: Ultra-new trading pair (${market.pairAgeHours}h old) — elevated early launch volatility.`);
            } else if (market.pairAgeHours < 24) {
                score += 6;
                riskFlags.push(`LOW: Young trading pair (${market.pairAgeHours}h old).`);
            } else {
                passedChecks.push(`Established DEX trading pair (${market.pairAgeHours}h old).`);
            }
        }

        if (!isCanonical && market.websites.length === 0 && market.socials.length === 0) {
            score += 6;
            riskFlags.push('LOW: No verified website or social links attached to DEX profile.');
        }
    }

    // 9. LP Lock, Whale, Creator & Insider Concentration
    if (!isCanonical) {
        if (
            holders.lpLockedPct !== null &&
            market?.listedOnDex &&
            market.totalLiquidityUsd >= 2000
        ) {
            if (holders.lpLockedPct < 50) {
                score += 18;
                riskFlags.push(
                    `HIGH: Only ${holders.lpLockedPct}% of LP liquidity is locked/burned — LP provider could pull unlocked liquidity.`
                );
            } else if (holders.lpLockedPct >= 90) {
                passedChecks.push(`LP liquidity is ${holders.lpLockedPct}% locked/burned.`);
            }
        }

        if (holders.top1WhalePct !== null) {
            if (holders.top1WhalePct >= 25) {
                score += 20;
                riskFlags.push(
                    `HIGH: Single largest non-AMM wallet holds ${holders.top1WhalePct}% of total supply.`
                );
            } else if (holders.top1WhalePct >= 12) {
                score += 10;
                riskFlags.push(
                    `MODERATE: Largest non-AMM wallet holds ${holders.top1WhalePct}% of total supply.`
                );
            }
        }

        if (holders.top5WhalesPct !== null) {
            if (holders.top5WhalesPct >= 50) {
                score += 18;
                riskFlags.push(
                    `HIGH: Top 5 non-AMM wallets control ${holders.top5WhalesPct}% of total supply.`
                );
            } else if (holders.top5WhalesPct >= 30) {
                score += 9;
                riskFlags.push(
                    `MODERATE: Top 5 non-AMM wallets hold ${holders.top5WhalesPct}% of total supply.`
                );
            } else {
                passedChecks.push(
                    `Well-distributed non-AMM supply (Top 5 wallets hold ${holders.top5WhalesPct}%).`
                );
            }
        }

        if (holders.insiderHoldingPct >= 15) {
            score += 20;
            riskFlags.push(
                `HIGH: ${holders.insiderWalletsCount} insider/bundled wallets control ${holders.insiderHoldingPct}% of supply.`
            );
        } else if (holders.insiderHoldingPct >= 5) {
            score += 10;
            riskFlags.push(
                `MODERATE: ${holders.insiderWalletsCount} insider wallets hold ${holders.insiderHoldingPct}% of supply.`
            );
        }

        if (holders.creatorHoldingPct !== null && holders.creatorHoldingPct >= 15) {
            score += 15;
            riskFlags.push(`HIGH: Token creator still holds ${holders.creatorHoldingPct}% of supply.`);
        }
    }

    const riskScore = Math.max(0, Math.min(100, Math.round(score)));
    const safetyScore = 100 - riskScore;

    let riskLevel = 'LOW';
    let verdict = 'PASS';
    if (riskScore >= 65) {
        riskLevel = 'CRITICAL';
        verdict = 'AVOID';
    } else if (riskScore >= 40) {
        riskLevel = 'HIGH';
        verdict = 'AVOID';
    } else if (riskScore >= 20) {
        riskLevel = 'MODERATE';
        verdict = 'CAUTION';
    }

    return {
        riskScore,
        safetyScore,
        riskLevel,
        verdict,
        riskFlags,
        passedChecks,
    };
}

/**
 * Audit a batch of Solana tokens end-to-end across all 3 real-time planes.
 */
async function auditSolanaTokensBatch({
    mints = [],
    discoverTrendingBoosts = false,
    searchQuery = '',
    maxTokens = 25,
    maxRiskScore = 100,
    minLiquidityUsd = 0,
    rpcUrl = null,
    concurrency = 4,
} = {}) {
    const startedAt = Date.now();
    const { mints: targetMints, discoverySourceByMint } = await discoverSolanaMints({
        mints,
        discoverTrendingBoosts,
        searchQuery,
        maxTokens,
    });

    if (targetMints.length === 0) {
        return {
            ok: true,
            auditedCount: 0,
            returnedCount: 0,
            elapsedMs: Date.now() - startedAt,
            results: [],
        };
    }

    const [onChainMap, dexMap] = await Promise.all([
        fetchOnChainMintsBatch(targetMints, rpcUrl),
        fetchDexScreenerBatch(targetMints),
    ]);

    const rawResults = new Array(targetMints.length);
    let cursor = 0;
    const workerCount = Math.max(1, Math.min(8, Number(concurrency) || 4, targetMints.length));

    async function worker() {
        while (true) {
            const idx = cursor++;
            if (idx >= targetMints.length) break;
            const mint = targetMints[idx];
            const acct = onChainMap[mint];

            if (!acct) {
                rawResults[idx] = {
                    ok: false,
                    mint,
                    discoverySource: discoverySourceByMint[mint] || 'explicit_input',
                    error: 'Mint account not found on Solana Mainnet',
                    auditedAt: new Date().toISOString(),
                };
                continue;
            }

            const ownerProgram = acct.owner || null;
            const isToken2022 = ownerProgram === TOKEN_PROGRAM_2022;
            const tokenStandard = isToken2022
                ? 'token-2022'
                : ownerProgram === TOKEN_PROGRAM_CLASSIC
                ? 'spl-token'
                : ownerProgram || 'unknown';

            const info = acct?.data?.parsed?.info || {};
            const decimals = Number(info.decimals ?? 0);
            let supplyUi = 0;
            try {
                supplyUi = Number(BigInt(info.supply || '0')) / 10 ** decimals;
            } catch {
                supplyUi = 0;
            }

            const mintAuthority = info.mintAuthority || null;
            const freezeAuthority = info.freezeAuthority || null;
            const ext = parseToken2022Extensions(info.extensions);
            const market = dexMap[mint] || null;
            const canonical = CANONICAL_KNOWN_ASSETS[mint] || null;

            const holders = await fetchHolderAndLpPlane(mint, supplyUi, decimals, rpcUrl);

            const onChain = {
                tokenStandard,
                ownerProgram,
                isToken2022,
                isInitialized: Boolean(info.isInitialized),
                decimals,
                supplyRaw: String(info.supply || '0'),
                circulatingSupplyUi: Number(supplyUi.toFixed(4)),
                mintAuthority,
                mintAuthorityActive: Boolean(mintAuthority),
                freezeAuthority,
                freezeAuthorityActive: Boolean(freezeAuthority),
            };

            const scoring = scoreSolanaTokenRisk({
                mint,
                onChain,
                ext,
                market,
                holders,
                canonical,
            });

            const symbol =
                canonical?.symbol ||
                market?.symbol ||
                ext.onChainMetadata?.symbol ||
                holders.metaSymbol ||
                null;
            const name =
                canonical?.name ||
                market?.name ||
                ext.onChainMetadata?.name ||
                holders.metaName ||
                null;

            rawResults[idx] = {
                ok: true,
                mint,
                symbol,
                name,
                discoverySource: discoverySourceByMint[mint] || 'explicit_input',
                isPumpFunToken: mint.endsWith('pump'),
                isCanonicalKnownAsset: Boolean(canonical),
                canonicalCategory: canonical?.category || null,
                riskScore: scoring.riskScore,
                safetyScore: scoring.safetyScore,
                riskLevel: scoring.riskLevel,
                verdict: scoring.verdict,
                // Backwards-compatible aliases for existing x402 / MCP consumers:
                risk_score_0_to_100: scoring.riskScore,
                risk_level: scoring.riskLevel,
                riskFlags: scoring.riskFlags,
                passedChecks: scoring.passedChecks,
                onChain,
                token2022Extensions: ext,
                holders: {
                    source: holders.source,
                    isConfirmedRugged: holders.isConfirmedRugged,
                    lpLockedPct: holders.lpLockedPct,
                    ammAndLockerSupplyPct: holders.ammAndLockerSupplyPct,
                    top1WhalePct: holders.top1WhalePct,
                    top5WhalesPct: holders.top5WhalesPct,
                    top10WhalesPct: holders.top10WhalesPct,
                    creatorAddress: holders.creatorAddress,
                    creatorHoldingPct: holders.creatorHoldingPct,
                    insiderWalletsCount: holders.insiderWalletsCount,
                    insiderHoldingPct: holders.insiderHoldingPct,
                    topNonAmmHolders: holders.topNonAmmHolders,
                },
                market: market || {
                    listedOnDex: false,
                    dexUrl: `https://dexscreener.com/solana/${mint}`,
                    totalLiquidityUsd: 0,
                },
                auditedAt: new Date().toISOString(),
            };
        }
    }

    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    const maxRisk = Number.isFinite(Number(maxRiskScore)) ? Number(maxRiskScore) : 100;
    const minLiq = Number.isFinite(Number(minLiquidityUsd)) ? Number(minLiquidityUsd) : 0;

    const filtered = rawResults.filter((item) => {
        if (!item) return false;
        if (!item.ok) return maxRisk >= 100 && minLiq <= 0;
        if (item.riskScore > maxRisk) return false;
        const liq = Number(item.market?.totalLiquidityUsd || 0);
        if (liq < minLiq) return false;
        return true;
    });

    return {
        ok: true,
        auditedCount: rawResults.length,
        returnedCount: filtered.length,
        elapsedMs: Date.now() - startedAt,
        results: filtered,
    };
}

async function auditSingleSolanaMint(mint, options = {}) {
    const clean = String(mint || 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v').trim();
    if (!isValidSolanaMint(clean)) {
        return { ok: false, error: 'Invalid Base58 Solana SPL / Token-2022 mint address' };
    }
    const batch = await auditSolanaTokensBatch({
        mints: [clean],
        maxTokens: 1,
        rpcUrl: options.rpcUrl || null,
    });
    return batch.results[0] || { ok: false, mint: clean, error: 'Audit returned no result' };
}

module.exports = {
    TOKEN_PROGRAM_CLASSIC,
    TOKEN_PROGRAM_2022,
    CANONICAL_KNOWN_ASSETS,
    isValidSolanaMint,
    discoverSolanaMints,
    auditSolanaTokensBatch,
    auditSingleSolanaMint,
};
