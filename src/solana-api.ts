import axios from 'axios';

const HELIUS_API_KEY = process.env.HELIUS_API_KEY || '';
const HELIUS_RPC = `https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`;
const HELIUS_API = `https://api.helius.xyz/v0`;

// Known addresses
const SOL_MINT = 'So11111111111111111111111111111111111111112';

export interface TokenInfo {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  price?: number;
  priceChange24h?: number;
  marketCap?: number;
  volume24h?: number;
  holders?: number;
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

// Get token metadata using DAS API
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
    
    // Get price from DexScreener
    let price, priceChange24h, marketCap, volume24h;
    try {
      const dexResponse = await axios.get(
        `https://api.dexscreener.com/latest/dex/tokens/${mintAddress}`
      );
      const pair = dexResponse.data.pairs?.[0];
      if (pair) {
        price = parseFloat(pair.priceUsd) || 0;
        priceChange24h = pair.priceChange?.h24 || 0;
        marketCap = pair.marketCap || 0;
        volume24h = pair.volume?.h24 || 0;
      }
    } catch (e) {
      // Price fetch failed, continue without
    }

    return {
      address: mintAddress,
      symbol: metadata.symbol || mintAddress.slice(0, 6),
      name: metadata.name || 'Unknown',
      decimals: asset.token_info?.decimals || 9,
      price,
      priceChange24h,
      marketCap,
      volume24h,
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

// Analyze a token - holder distribution, dev wallet, etc.
export async function analyzeToken(mintAddress: string): Promise<{
  token: TokenInfo | null;
  topHolders: Array<{ address: string; percentage: number }>;
  holderCount: number;
  riskScore: number;
  riskReasons: string[];
}> {
  const token = await getTokenInfo(mintAddress);
  const riskReasons: string[] = [];
  let riskScore = 0;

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

    // Risk analysis
    const top1 = topHolders[0]?.percentage || 0;
    const top10Total = topHolders.reduce((sum, h) => sum + h.percentage, 0);

    if (top1 > 50) {
      riskScore += 40;
      riskReasons.push(`Top holder owns ${top1.toFixed(1)}% (very concentrated)`);
    } else if (top1 > 20) {
      riskScore += 20;
      riskReasons.push(`Top holder owns ${top1.toFixed(1)}% (concentrated)`);
    }

    if (top10Total > 80) {
      riskScore += 30;
      riskReasons.push(`Top 10 holders own ${top10Total.toFixed(1)}%`);
    }

    if (holderCount < 50) {
      riskScore += 20;
      riskReasons.push(`Only ${holderCount} holders (low distribution)`);
    }

  } catch (error) {
    riskScore += 10;
    riskReasons.push('Could not fetch holder data');
  }

  // Check if low liquidity
  if (token?.marketCap && token.marketCap < 10000) {
    riskScore += 20;
    riskReasons.push(`Low market cap: $${token.marketCap.toLocaleString()}`);
  }

  return {
    token,
    topHolders,
    holderCount,
    riskScore: Math.min(100, riskScore),
    riskReasons,
  };
}
