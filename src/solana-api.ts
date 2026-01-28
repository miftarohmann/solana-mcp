import axios from 'axios';

const HELIUS_API_KEY = process.env.HELIUS_API_KEY || '';
const HELIUS_RPC = `https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`;
const HELIUS_API = `https://api.helius.xyz/v0`;

// Known addresses
const SOL_MINT = 'So11111111111111111111111111111111111111112';
const PUMP_FUN_PROGRAM = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
const PUMP_FUN_AUTHORITY = 'Ce6TQqeHC9p8KetsN6JsjHK7UTZk7nasjjnr7XxXp9F1';

// Known LP locker/burn addresses
const KNOWN_LOCKERS = [
  '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1', // Raydium Authority
  'LockYTj4QJWFQ1CqPPJyfjz4Y1a8WV8xTEAFxgPUE3F', // Common locker
  'Lock7kBijGCQLEFAmXcengzXKA88iDNQ4dqpscR9Xix', // Another locker
  '1111111111111111111111111111111111111111111', // Burn address
];

export interface TokenInfo {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  price?: number;
  priceChange5m?: number;
  priceChange1h?: number;
  priceChange6h?: number;
  priceChange24h?: number;
  marketCap?: number;
  volume24h?: number;
  holders?: number;
  createdAt?: Date;
  ageHours?: number;
  isPumpFun?: boolean;
  socials?: {
    twitter?: string;
    telegram?: string;
    website?: string;
  };
  dexInfo?: {
    dexId: string;
    pairAddress: string;
    liquidity: number;
    url: string;
  }[];
}

export interface WalletBalance {
  sol: number;
  tokens: Array<{
    mint: string;
    symbol: string;
    amount: number;
    usdValue?: number;
  }>;
}

export interface Trade {
  signature: string;
  timestamp: number;
  type: 'buy' | 'sell' | 'transfer';
  tokenAddress: string;
  tokenSymbol: string;
  tokenAmount: number;
  solAmount: number;
  platform: string;
}

export interface TokenAuthorities {
  mintAuthority: string | null;
  freezeAuthority: string | null;
  mintAuthorityRevoked: boolean;
  freezeAuthorityRevoked: boolean;
}

export interface LPStatus {
  hasLP: boolean;
  lpBurned: boolean;
  lpLocked: boolean;
  lpLockerAddress?: string;
  lpBurnPercentage?: number;
}

export interface NewPair {
  tokenAddress: string;
  tokenSymbol: string;
  tokenName: string;
  pairAddress: string;
  dexId: string;
  createdAt: Date;
  ageMinutes: number;
  price: number;
  liquidity: number;
  volume24h: number;
  priceChange5m?: number;
  priceChange1h?: number;
  url: string;
}

// Get SOL balance
export async function getSolBalance(address: string): Promise<number> {
  const response = await axios.post(HELIUS_RPC, {
    jsonrpc: '2.0',
    id: 1,
    method: 'getBalance',
    params: [address],
  });
  return (response.data.result?.value || 0) / 1e9;
}

// Get all token balances for a wallet
export async function getWalletBalances(address: string): Promise<WalletBalance> {
  const solBalance = await getSolBalance(address);
  
  // Get token accounts
  const response = await axios.post(HELIUS_RPC, {
    jsonrpc: '2.0',
    id: 1,
    method: 'getTokenAccountsByOwner',
    params: [
      address,
      { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' },
      { encoding: 'jsonParsed' },
    ],
  });

  const tokens: WalletBalance['tokens'] = [];
  
  for (const account of response.data.result?.value || []) {
    const info = account.account.data.parsed.info;
    const amount = info.tokenAmount.uiAmount;
    if (amount > 0) {
      tokens.push({
        mint: info.mint,
        symbol: info.mint.slice(0, 6) + '...',
        amount,
      });
    }
  }

  return { sol: solBalance, tokens };
}

// Get token authorities (mint & freeze)
export async function getTokenAuthorities(mintAddress: string): Promise<TokenAuthorities> {
  try {
    const response = await axios.post(HELIUS_RPC, {
      jsonrpc: '2.0',
      id: 1,
      method: 'getAccountInfo',
      params: [mintAddress, { encoding: 'jsonParsed' }],
    });

    const data = response.data.result?.value?.data?.parsed?.info;
    
    if (!data) {
      return {
        mintAuthority: null,
        freezeAuthority: null,
        mintAuthorityRevoked: true,
        freezeAuthorityRevoked: true,
      };
    }

    return {
      mintAuthority: data.mintAuthority || null,
      freezeAuthority: data.freezeAuthority || null,
      mintAuthorityRevoked: !data.mintAuthority,
      freezeAuthorityRevoked: !data.freezeAuthority,
    };
  } catch (error) {
    return {
      mintAuthority: null,
      freezeAuthority: null,
      mintAuthorityRevoked: false,
      freezeAuthorityRevoked: false,
    };
  }
}

// Check if token is from Pump.fun
export async function checkPumpFun(mintAddress: string): Promise<boolean> {
  try {
    // Get token creation transaction
    const response = await axios.get(
      `${HELIUS_API}/addresses/${mintAddress}/transactions`,
      {
        params: {
          'api-key': HELIUS_API_KEY,
          limit: 1,
          type: 'UNKNOWN', // Get earliest transactions
        },
      }
    );

    // Check if any transaction involves pump.fun program
    for (const tx of response.data || []) {
      const instructions = tx.instructions || [];
      for (const ix of instructions) {
        if (ix.programId === PUMP_FUN_PROGRAM) {
          return true;
        }
      }
      // Also check account keys
      const accounts = tx.accountData || [];
      for (const acc of accounts) {
        if (acc.account === PUMP_FUN_AUTHORITY || acc.account === PUMP_FUN_PROGRAM) {
          return true;
        }
      }
    }

    // Also check via DexScreener labels
    const dexResponse = await axios.get(
      `https://api.dexscreener.com/latest/dex/tokens/${mintAddress}`
    );
    const pair = dexResponse.data.pairs?.[0];
    if (pair?.labels?.includes('pump.fun') || pair?.dexId === 'pumpfun') {
      return true;
    }

    return false;
  } catch (error) {
    return false;
  }
}

// Get token creation date
export async function getTokenCreationDate(mintAddress: string): Promise<Date | null> {
  try {
    const response = await axios.post(HELIUS_RPC, {
      jsonrpc: '2.0',
      id: 1,
      method: 'getSignaturesForAddress',
      params: [mintAddress, { limit: 1 }],
    });

    const signatures = response.data.result || [];
    if (signatures.length > 0) {
      const oldestSig = signatures[signatures.length - 1];
      if (oldestSig.blockTime) {
        return new Date(oldestSig.blockTime * 1000);
      }
    }
    return null;
  } catch (error) {
    return null;
  }
}

// Check LP status (burned/locked)
export async function checkLPStatus(mintAddress: string): Promise<LPStatus> {
  try {
    // Get LP token info from DexScreener
    const dexResponse = await axios.get(
      `https://api.dexscreener.com/latest/dex/tokens/${mintAddress}`
    );
    
    const pair = dexResponse.data.pairs?.[0];
    if (!pair || !pair.pairAddress) {
      return { hasLP: false, lpBurned: false, lpLocked: false };
    }

    // Get the LP token mint (pair address is usually the LP mint for Raydium)
    const lpMint = pair.pairAddress;
    
    // Check LP token largest holders
    const response = await axios.post(HELIUS_RPC, {
      jsonrpc: '2.0',
      id: 1,
      method: 'getTokenLargestAccounts',
      params: [lpMint],
    });

    const accounts = response.data.result?.value || [];
    
    if (accounts.length === 0) {
      return { hasLP: true, lpBurned: false, lpLocked: false };
    }

    const totalSupply = accounts.reduce((sum: number, a: any) => 
      sum + parseInt(a.amount), 0);

    // Check if LP is held by known lockers or burn address
    let lpBurned = false;
    let lpLocked = false;
    let lpLockerAddress: string | undefined;
    let burnedAmount = 0;

    for (const account of accounts) {
      const holder = account.address;
      const amount = parseInt(account.amount);

      // Check if burn address
      if (holder === '1111111111111111111111111111111111111111111' || 
          holder.toLowerCase().includes('burn') ||
          holder === '1nc1nerator11111111111111111111111111111111') {
        burnedAmount += amount;
        lpBurned = true;
      }

      // Check if locked
      if (KNOWN_LOCKERS.includes(holder)) {
        lpLocked = true;
        lpLockerAddress = holder;
      }
    }

    const lpBurnPercentage = (burnedAmount / totalSupply) * 100;

    return {
      hasLP: true,
      lpBurned: lpBurnPercentage > 90,
      lpLocked,
      lpLockerAddress,
      lpBurnPercentage,
    };
  } catch (error) {
    return { hasLP: false, lpBurned: false, lpLocked: false };
  }
}

// Get token metadata using DAS API with enhanced info
export async function getTokenInfo(mintAddress: string): Promise<TokenInfo | null> {
  try {
    // Get metadata from Helius DAS
    const response = await axios.post(HELIUS_RPC, {
      jsonrpc: '2.0',
      id: 1,
      method: 'getAsset',
      params: { id: mintAddress },
    });

    const asset = response.data.result;
    if (!asset) return null;

    const metadata = asset.content?.metadata || {};
    
    // Get price and socials from DexScreener
    let price, priceChange5m, priceChange1h, priceChange6h, priceChange24h, marketCap, volume24h;
    let socials: TokenInfo['socials'] = {};
    let dexInfo: TokenInfo['dexInfo'] = [];
    let isPumpFun = false;

    try {
      const dexResponse = await axios.get(
        `https://api.dexscreener.com/latest/dex/tokens/${mintAddress}`
      );
      
      const pairs = dexResponse.data.pairs || [];
      const pair = pairs[0];
      
      if (pair) {
        price = parseFloat(pair.priceUsd) || 0;
        priceChange5m = pair.priceChange?.m5 || 0;
        priceChange1h = pair.priceChange?.h1 || 0;
        priceChange6h = pair.priceChange?.h6 || 0;
        priceChange24h = pair.priceChange?.h24 || 0;
        marketCap = pair.marketCap || pair.fdv || 0;
        volume24h = pair.volume?.h24 || 0;
        
        // Check if pump.fun
        if (pair.labels?.includes('pump.fun') || pair.dexId === 'pumpfun') {
          isPumpFun = true;
        }

        // Get socials from info
        if (pair.info?.socials) {
          for (const social of pair.info.socials) {
            if (social.type === 'twitter') socials.twitter = social.url;
            if (social.type === 'telegram') socials.telegram = social.url;
          }
        }
        if (pair.info?.websites?.[0]) {
          socials.website = pair.info.websites[0].url;
        }

        // Get DEX breakdown
        for (const p of pairs.slice(0, 5)) {
          dexInfo.push({
            dexId: p.dexId,
            pairAddress: p.pairAddress,
            liquidity: p.liquidity?.usd || 0,
            url: p.url,
          });
        }
      }
    } catch (e) {
      // Price fetch failed, continue without
    }

    // Get creation date
    const createdAt = await getTokenCreationDate(mintAddress);
    let ageHours: number | undefined;
    if (createdAt) {
      ageHours = (Date.now() - createdAt.getTime()) / (1000 * 60 * 60);
    }

    return {
      address: mintAddress,
      symbol: metadata.symbol || mintAddress.slice(0, 6),
      name: metadata.name || 'Unknown',
      decimals: asset.token_info?.decimals || 9,
      price,
      priceChange5m,
      priceChange1h,
      priceChange6h,
      priceChange24h,
      marketCap,
      volume24h,
      createdAt: createdAt || undefined,
      ageHours,
      isPumpFun,
      socials: Object.keys(socials).length > 0 ? socials : undefined,
      dexInfo: dexInfo.length > 0 ? dexInfo : undefined,
    };
  } catch (error) {
    return null;
  }
}

// Get recent transactions for a wallet
export async function getRecentTrades(
  address: string,
  limit: number = 20
): Promise<Trade[]> {
  try {
    const response = await axios.get(
      `${HELIUS_API}/addresses/${address}/transactions`,
      {
        params: {
          'api-key': HELIUS_API_KEY,
          limit,
        },
      }
    );

    const trades: Trade[] = [];
    
    for (const tx of response.data || []) {
      // Look for swap events
      const swap = tx.events?.swap;
      if (swap) {
        const hasNativeInput = swap.nativeInput && parseInt(swap.nativeInput.amount) > 0;
        const hasNativeOutput = swap.nativeOutput && parseInt(swap.nativeOutput.amount) > 0;
        
        let type: 'buy' | 'sell' = 'buy';
        let tokenMint = '';
        let tokenAmount = 0;
        let solAmount = 0;

        if (hasNativeInput && swap.tokenOutputs?.length > 0) {
          type = 'buy';
          solAmount = parseInt(swap.nativeInput.amount) / 1e9;
          const tokenOut = swap.tokenOutputs.find((t: any) => t.mint !== SOL_MINT);
          if (tokenOut) {
            tokenMint = tokenOut.mint;
            tokenAmount = parseInt(tokenOut.rawTokenAmount.tokenAmount) / 
              Math.pow(10, tokenOut.rawTokenAmount.decimals);
          }
        } else if (hasNativeOutput && swap.tokenInputs?.length > 0) {
          type = 'sell';
          solAmount = parseInt(swap.nativeOutput.amount) / 1e9;
          const tokenIn = swap.tokenInputs.find((t: any) => t.mint !== SOL_MINT);
          if (tokenIn) {
            tokenMint = tokenIn.mint;
            tokenAmount = parseInt(tokenIn.rawTokenAmount.tokenAmount) / 
              Math.pow(10, tokenIn.rawTokenAmount.decimals);
          }
        }

        if (tokenMint) {
          trades.push({
            signature: tx.signature,
            timestamp: tx.timestamp,
            type,
            tokenAddress: tokenMint,
            tokenSymbol: tokenMint.slice(0, 6) + '...',
            tokenAmount,
            solAmount,
            platform: tx.source || 'Unknown',
          });
        }
      }
    }

    return trades;
  } catch (error) {
    return [];
  }
}

// Get trending tokens from DexScreener
export async function getTrendingTokens(limit: number = 10): Promise<TokenInfo[]> {
  try {
    const response = await axios.get(
      'https://api.dexscreener.com/token-boosts/top/v1',
      { params: { chainId: 'solana' } }
    );

    const tokens: TokenInfo[] = [];
    
    for (const item of (response.data || []).slice(0, limit)) {
      tokens.push({
        address: item.tokenAddress,
        symbol: item.symbol || item.tokenAddress.slice(0, 6),
        name: item.name || 'Unknown',
        decimals: 9,
        price: item.priceUsd,
        marketCap: item.marketCap,
        volume24h: item.volume24h,
      });
    }

    return tokens;
  } catch (error) {
    // Fallback to gainers
    try {
      const response = await axios.get(
        'https://api.dexscreener.com/latest/dex/tokens/solana'
      );
      return (response.data.pairs || []).slice(0, limit).map((p: any) => ({
        address: p.baseToken.address,
        symbol: p.baseToken.symbol,
        name: p.baseToken.name,
        decimals: 9,
        price: parseFloat(p.priceUsd) || 0,
        priceChange24h: p.priceChange?.h24 || 0,
        marketCap: p.marketCap,
        volume24h: p.volume?.h24,
      }));
    } catch (e) {
      return [];
    }
  }
}

// Get new token pairs (recently created)
export async function getNewPairs(limit: number = 10): Promise<NewPair[]> {
  try {
    const response = await axios.get(
      'https://api.dexscreener.com/token-profiles/latest/v1',
      { params: { chainId: 'solana' } }
    );

    const pairs: NewPair[] = [];
    const now = Date.now();

    for (const item of (response.data || []).slice(0, limit * 2)) {
      try {
        // Get more details
        const detailResponse = await axios.get(
          `https://api.dexscreener.com/latest/dex/tokens/${item.tokenAddress}`
        );
        const pair = detailResponse.data.pairs?.[0];
        
        if (pair) {
          const createdAt = new Date(pair.pairCreatedAt || now);
          const ageMinutes = (now - createdAt.getTime()) / (1000 * 60);
          
          pairs.push({
            tokenAddress: item.tokenAddress,
            tokenSymbol: pair.baseToken?.symbol || 'Unknown',
            tokenName: pair.baseToken?.name || 'Unknown',
            pairAddress: pair.pairAddress,
            dexId: pair.dexId,
            createdAt,
            ageMinutes,
            price: parseFloat(pair.priceUsd) || 0,
            liquidity: pair.liquidity?.usd || 0,
            volume24h: pair.volume?.h24 || 0,
            priceChange5m: pair.priceChange?.m5,
            priceChange1h: pair.priceChange?.h1,
            url: pair.url,
          });
        }
      } catch (e) {
        continue;
      }

      if (pairs.length >= limit) break;
    }

    // Sort by age (newest first)
    return pairs.sort((a, b) => a.ageMinutes - b.ageMinutes);
  } catch (error) {
    return [];
  }
}

// Enhanced token analysis with authority and LP checks
export async function analyzeToken(mintAddress: string): Promise<{
  token: TokenInfo | null;
  authorities: TokenAuthorities;
  lpStatus: LPStatus;
  topHolders: Array<{ address: string; percentage: number }>;
  holderCount: number;
  riskScore: number;
  riskReasons: string[];
  safetyChecks: Array<{ check: string; passed: boolean; detail: string }>;
}> {
  // Fetch all data in parallel
  const [token, authorities, lpStatus] = await Promise.all([
    getTokenInfo(mintAddress),
    getTokenAuthorities(mintAddress),
    checkLPStatus(mintAddress),
  ]);

  const riskReasons: string[] = [];
  const safetyChecks: Array<{ check: string; passed: boolean; detail: string }> = [];
  let riskScore = 0;

  // Check if pump.fun token
  if (token?.isPumpFun) {
    safetyChecks.push({
      check: 'Origin',
      passed: true,
      detail: 'Pump.fun token',
    });
  }

  // Check token age
  if (token?.ageHours !== undefined) {
    if (token.ageHours < 1) {
      riskScore += 15;
      riskReasons.push(`🆕 Very new token (${token.ageHours.toFixed(1)}h old)`);
      safetyChecks.push({
        check: 'Token Age',
        passed: false,
        detail: `${token.ageHours.toFixed(1)} hours (very new)`,
      });
    } else if (token.ageHours < 24) {
      riskScore += 5;
      safetyChecks.push({
        check: 'Token Age',
        passed: true,
        detail: `${token.ageHours.toFixed(1)} hours`,
      });
    } else {
      safetyChecks.push({
        check: 'Token Age',
        passed: true,
        detail: `${(token.ageHours / 24).toFixed(1)} days`,
      });
    }
  }

  // Check mint authority
  if (authorities.mintAuthorityRevoked) {
    safetyChecks.push({
      check: 'Mint Authority',
      passed: true,
      detail: 'Revoked ✓',
    });
  } else {
    riskScore += 25;
    riskReasons.push('⚠️ Mint authority NOT revoked');
    safetyChecks.push({
      check: 'Mint Authority',
      passed: false,
      detail: `Active: ${authorities.mintAuthority?.slice(0, 8)}...`,
    });
  }

  // Check freeze authority
  if (authorities.freezeAuthorityRevoked) {
    safetyChecks.push({
      check: 'Freeze Authority',
      passed: true,
      detail: 'Revoked ✓',
    });
  } else {
    riskScore += 20;
    riskReasons.push('⚠️ Freeze authority NOT revoked');
    safetyChecks.push({
      check: 'Freeze Authority',
      passed: false,
      detail: `Active: ${authorities.freezeAuthority?.slice(0, 8)}...`,
    });
  }

  // Check LP status
  if (lpStatus.hasLP) {
    if (lpStatus.lpBurned) {
      safetyChecks.push({
        check: 'LP Status',
        passed: true,
        detail: `Burned (${lpStatus.lpBurnPercentage?.toFixed(1)}%)`,
      });
    } else if (lpStatus.lpLocked) {
      safetyChecks.push({
        check: 'LP Status',
        passed: true,
        detail: 'Locked ✓',
      });
    } else {
      riskScore += 20;
      riskReasons.push('⚠️ LP not burned or locked');
      safetyChecks.push({
        check: 'LP Status',
        passed: false,
        detail: 'Not burned/locked',
      });
    }
  } else {
    safetyChecks.push({
      check: 'LP Status',
      passed: false,
      detail: 'No LP found',
    });
  }

  // Check socials
  if (token?.socials) {
    const socialCount = Object.keys(token.socials).length;
    safetyChecks.push({
      check: 'Socials',
      passed: socialCount >= 2,
      detail: socialCount >= 2 ? `${socialCount} links found` : `Only ${socialCount} link`,
    });
  } else {
    riskScore += 5;
    safetyChecks.push({
      check: 'Socials',
      passed: false,
      detail: 'No socials found',
    });
  }

  // Get top holders
  let topHolders: Array<{ address: string; percentage: number }> = [];
  let holderCount = 0;

  try {
    const response = await axios.post(HELIUS_RPC, {
      jsonrpc: '2.0',
      id: 1,
      method: 'getTokenLargestAccounts',
      params: [mintAddress],
    });

    const accounts = response.data.result?.value || [];
    const totalSupply = accounts.reduce((sum: number, a: any) => 
      sum + parseInt(a.amount), 0);

    topHolders = accounts.slice(0, 10).map((a: any) => ({
      address: a.address,
      percentage: (parseInt(a.amount) / totalSupply) * 100,
    }));

    holderCount = accounts.length;

    // Risk analysis for holders
    const top1 = topHolders[0]?.percentage || 0;
    const top10Total = topHolders.reduce((sum, h) => sum + h.percentage, 0);

    if (top1 > 50) {
      riskScore += 25;
      riskReasons.push(`🚨 Top holder owns ${top1.toFixed(1)}%`);
      safetyChecks.push({
        check: 'Top Holder',
        passed: false,
        detail: `${top1.toFixed(1)}% (risky)`,
      });
    } else if (top1 > 20) {
      riskScore += 10;
      riskReasons.push(`⚠️ Top holder owns ${top1.toFixed(1)}%`);
      safetyChecks.push({
        check: 'Top Holder',
        passed: true,
        detail: `${top1.toFixed(1)}% (moderate)`,
      });
    } else {
      safetyChecks.push({
        check: 'Top Holder',
        passed: true,
        detail: `${top1.toFixed(1)}% (good)`,
      });
    }

    if (top10Total > 80) {
      riskScore += 15;
      riskReasons.push(`Top 10 hold ${top10Total.toFixed(1)}%`);
    }

    if (holderCount < 100) {
      riskScore += 10;
      safetyChecks.push({
        check: 'Holder Count',
        passed: false,
        detail: `${holderCount} holders (low)`,
      });
    } else {
      safetyChecks.push({
        check: 'Holder Count',
        passed: true,
        detail: `${holderCount} holders`,
      });
    }

  } catch (error) {
    riskScore += 10;
    riskReasons.push('Could not fetch holder data');
  }

  // Check market cap
  if (token?.marketCap) {
    if (token.marketCap < 10000) {
      riskScore += 15;
      riskReasons.push(`Very low market cap: $${token.marketCap.toLocaleString()}`);
    }
  }

  return {
    token,
    authorities,
    lpStatus,
    topHolders,
    holderCount,
    riskScore: Math.min(100, riskScore),
    riskReasons,
    safetyChecks,
  };
}
