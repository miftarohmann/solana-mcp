#!/usr/bin/env node
import 'dotenv/config';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import {
  getWalletBalances,
  getTokenInfo,
  getRecentTrades,
  getTrendingTokens,
  analyzeToken,
  getNewPairs,
  checkBundledLaunch,
  getCreatorTokens,
  getWhaleTransactions,
  getSwapQuote,
} from './solana-api.js';

// Create MCP server
const server = new Server(
  {
    name: 'solana-mcp',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Define available tools
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'get_wallet_balance',
      description: 'Get SOL and token balances for a Solana wallet address',
      inputSchema: {
        type: 'object',
        properties: {
          address: {
            type: 'string',
            description: 'Solana wallet address (base58)',
          },
        },
        required: ['address'],
      },
    },
    {
      name: 'get_token_info',
      description: 'Get detailed information about a Solana token including price, market cap, and volume',
      inputSchema: {
        type: 'object',
        properties: {
          mint_address: {
            type: 'string',
            description: 'Token mint address (base58)',
          },
        },
        required: ['mint_address'],
      },
    },
    {
      name: 'get_recent_trades',
      description: 'Get recent swap/trade transactions for a Solana wallet',
      inputSchema: {
        type: 'object',
        properties: {
          address: {
            type: 'string',
            description: 'Solana wallet address (base58)',
          },
          limit: {
            type: 'number',
            description: 'Maximum number of trades to return (default: 20)',
          },
        },
        required: ['address'],
      },
    },
    {
      name: 'get_trending_tokens',
      description: 'Get currently trending Solana tokens from DexScreener',
      inputSchema: {
        type: 'object',
        properties: {
          limit: {
            type: 'number',
            description: 'Number of tokens to return (default: 10)',
          },
        },
      },
    },
    {
      name: 'analyze_token',
      description: 'Comprehensive token risk analysis: mint/freeze authority status, LP lock/burn check, holder distribution, and concentration analysis',
      inputSchema: {
        type: 'object',
        properties: {
          mint_address: {
            type: 'string',
            description: 'Token mint address (base58)',
          },
        },
        required: ['mint_address'],
      },
    },
    {
      name: 'get_new_pairs',
      description: 'Get recently created token pairs on Solana DEXes - find new tokens that just launched',
      inputSchema: {
        type: 'object',
        properties: {
          limit: {
            type: 'number',
            description: 'Number of pairs to return (default: 10)',
          },
        },
      },
    },
    {
      name: 'check_bundled_launch',
      description: 'Detect if a token had bundled/sniper buys at launch (insider trading detection)',
      inputSchema: {
        type: 'object',
        properties: {
          mint_address: {
            type: 'string',
            description: 'Token mint address to check',
          },
        },
        required: ['mint_address'],
      },
    },
    {
      name: 'get_creator_tokens',
      description: 'Find other tokens created by the same creator/dev wallet (check rug history)',
      inputSchema: {
        type: 'object',
        properties: {
          mint_address: {
            type: 'string',
            description: 'Token mint address to find creator',
          },
        },
        required: ['mint_address'],
      },
    },
    {
      name: 'get_whale_transactions',
      description: 'Get large buy/sell transactions for a token (whale tracking)',
      inputSchema: {
        type: 'object',
        properties: {
          mint_address: {
            type: 'string',
            description: 'Token mint address',
          },
          min_sol: {
            type: 'number',
            description: 'Minimum SOL amount to count as whale (default: 10)',
          },
          limit: {
            type: 'number',
            description: 'Number of transactions to return (default: 10)',
          },
        },
        required: ['mint_address'],
      },
    },
    {
      name: 'get_swap_quote',
      description: 'Get Jupiter swap quote - check how much you would get for a swap',
      inputSchema: {
        type: 'object',
        properties: {
          input_mint: {
            type: 'string',
            description: 'Input token mint (use So11111111111111111111111111111111111111112 for SOL)',
          },
          output_mint: {
            type: 'string',
            description: 'Output token mint address',
          },
          amount: {
            type: 'number',
            description: 'Amount to swap (in smallest unit, e.g., lamports for SOL)',
          },
          slippage: {
            type: 'number',
            description: 'Slippage tolerance in percent (default: 1)',
          },
        },
        required: ['input_mint', 'output_mint', 'amount'],
      },
    },
  ],
}));

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'get_wallet_balance': {
        const address = args?.address as string;
        if (!address) {
          return { content: [{ type: 'text', text: 'Error: address is required' }] };
        }
        
        const balances = await getWalletBalances(address);
        
        let text = `💰 Wallet Balance for ${address.slice(0, 4)}...${address.slice(-4)}\n\n`;
        text += `SOL: ${balances.sol.toFixed(4)}\n\n`;
        
        if (balances.tokens.length > 0) {
          text += `Tokens:\n`;
          for (const token of balances.tokens.slice(0, 20)) {
            text += `• ${token.symbol}: ${token.amount.toLocaleString()}\n`;
          }
          if (balances.tokens.length > 20) {
            text += `... and ${balances.tokens.length - 20} more tokens`;
          }
        } else {
          text += `No token holdings found.`;
        }
        
        return { content: [{ type: 'text', text }] };
      }

      case 'get_token_info': {
        const mintAddress = args?.mint_address as string;
        if (!mintAddress) {
          return { content: [{ type: 'text', text: 'Error: mint_address is required' }] };
        }
        
        const token = await getTokenInfo(mintAddress);
        
        if (!token) {
          return { content: [{ type: 'text', text: `Token not found: ${mintAddress}` }] };
        }
        
        let text = `🪙 Token Info: ${token.symbol}\n\n`;
        text += `Name: ${token.name}\n`;
        text += `Address: ${token.address}\n`;
        
        if (token.isPumpFun) {
          text += `🎰 Origin: Pump.fun\n`;
        }
        
        if (token.ageHours !== undefined) {
          if (token.ageHours < 24) {
            text += `📅 Age: ${token.ageHours.toFixed(1)} hours\n`;
          } else {
            text += `📅 Age: ${(token.ageHours / 24).toFixed(1)} days\n`;
          }
        }
        
        if (token.price !== undefined) {
          const priceStr = token.price < 0.01 ? token.price.toFixed(8) : token.price.toFixed(4);
          text += `\n💵 Price: $${priceStr}\n`;
          
          // Price changes
          text += `📊 Changes:\n`;
          if (token.priceChange5m !== undefined) {
            const emoji5m = token.priceChange5m >= 0 ? '🟢' : '🔴';
            text += `  5m: ${emoji5m} ${token.priceChange5m >= 0 ? '+' : ''}${token.priceChange5m.toFixed(1)}%\n`;
          }
          if (token.priceChange1h !== undefined) {
            const emoji1h = token.priceChange1h >= 0 ? '🟢' : '🔴';
            text += `  1h: ${emoji1h} ${token.priceChange1h >= 0 ? '+' : ''}${token.priceChange1h.toFixed(1)}%\n`;
          }
          if (token.priceChange6h !== undefined) {
            const emoji6h = token.priceChange6h >= 0 ? '🟢' : '🔴';
            text += `  6h: ${emoji6h} ${token.priceChange6h >= 0 ? '+' : ''}${token.priceChange6h.toFixed(1)}%\n`;
          }
          if (token.priceChange24h !== undefined) {
            const emoji24h = token.priceChange24h >= 0 ? '🟢' : '🔴';
            text += `  24h: ${emoji24h} ${token.priceChange24h >= 0 ? '+' : ''}${token.priceChange24h.toFixed(1)}%\n`;
          }
        }
        
        if (token.marketCap) {
          text += `\n📈 Market Cap: $${token.marketCap.toLocaleString()}\n`;
        }
        if (token.volume24h) {
          text += `📊 Volume (24h): $${token.volume24h.toLocaleString()}\n`;
        }
        
        // Socials
        if (token.socials) {
          text += `\n🔗 Links:\n`;
          if (token.socials.twitter) text += `  Twitter: ${token.socials.twitter}\n`;
          if (token.socials.telegram) text += `  Telegram: ${token.socials.telegram}\n`;
          if (token.socials.website) text += `  Website: ${token.socials.website}\n`;
        }
        
        // DEX Info
        if (token.dexInfo && token.dexInfo.length > 0) {
          text += `\n💧 Liquidity:\n`;
          for (const dex of token.dexInfo) {
            text += `  ${dex.dexId}: $${dex.liquidity.toLocaleString()}\n`;
          }
        }
        
        return { content: [{ type: 'text', text }] };
      }

      case 'get_recent_trades': {
        const address = args?.address as string;
        const limit = (args?.limit as number) || 20;
        
        if (!address) {
          return { content: [{ type: 'text', text: 'Error: address is required' }] };
        }
        
        const trades = await getRecentTrades(address, limit);
        
        if (trades.length === 0) {
          return { content: [{ type: 'text', text: `No recent trades found for ${address}` }] };
        }
        
        let text = `📊 Recent Trades for ${address.slice(0, 4)}...${address.slice(-4)}\n\n`;
        
        for (const trade of trades) {
          const emoji = trade.type === 'buy' ? '🟢' : '🔴';
          const date = new Date(trade.timestamp * 1000).toLocaleString();
          text += `${emoji} ${trade.type.toUpperCase()} ${trade.tokenSymbol}\n`;
          text += `   Amount: ${trade.tokenAmount.toLocaleString()} | ${trade.solAmount.toFixed(4)} SOL\n`;
          text += `   Platform: ${trade.platform} | ${date}\n\n`;
        }
        
        return { content: [{ type: 'text', text }] };
      }

      case 'get_trending_tokens': {
        const limit = (args?.limit as number) || 10;
        
        const tokens = await getTrendingTokens(limit);
        
        if (tokens.length === 0) {
          return { content: [{ type: 'text', text: 'Could not fetch trending tokens' }] };
        }
        
        let text = `🔥 Trending Solana Tokens\n\n`;
        
        for (let i = 0; i < tokens.length; i++) {
          const token = tokens[i];
          text += `${i + 1}. ${token.symbol} (${token.name})\n`;
          if (token.price) {
            text += `   Price: $${token.price.toFixed(token.price < 0.01 ? 8 : 4)}`;
            if (token.priceChange24h) {
              text += ` (${token.priceChange24h >= 0 ? '+' : ''}${token.priceChange24h.toFixed(1)}%)`;
            }
            text += '\n';
          }
          if (token.marketCap) {
            text += `   MCap: $${(token.marketCap / 1000000).toFixed(2)}M\n`;
          }
          text += `   ${token.address}\n\n`;
        }
        
        return { content: [{ type: 'text', text }] };
      }

      case 'analyze_token': {
        const mintAddress = args?.mint_address as string;
        if (!mintAddress) {
          return { content: [{ type: 'text', text: 'Error: mint_address is required' }] };
        }
        
        const analysis = await analyzeToken(mintAddress);
        
        let text = `🔍 Token Analysis\n\n`;
        
        if (analysis.token) {
          text += `Token: ${analysis.token.symbol} (${analysis.token.name})\n`;
          if (analysis.token.price) {
            const priceStr = analysis.token.price < 0.01 
              ? analysis.token.price.toFixed(8) 
              : analysis.token.price.toFixed(4);
            text += `Price: $${priceStr}`;
            if (analysis.token.priceChange24h) {
              const emoji = analysis.token.priceChange24h >= 0 ? '📈' : '📉';
              text += ` ${emoji} ${analysis.token.priceChange24h.toFixed(1)}%`;
            }
            text += '\n';
          }
          if (analysis.token.marketCap) {
            text += `Market Cap: $${analysis.token.marketCap.toLocaleString()}\n`;
          }
        }
        
        // Safety Checks Section
        text += `\n🛡️ Safety Checks:\n`;
        for (const check of analysis.safetyChecks) {
          const icon = check.passed ? '✅' : '❌';
          text += `${icon} ${check.check}: ${check.detail}\n`;
        }
        
        // LP Status
        text += `\n💧 Liquidity:\n`;
        if (analysis.lpStatus.hasLP) {
          if (analysis.lpStatus.lpBurned) {
            text += `✅ LP Burned (${analysis.lpStatus.lpBurnPercentage?.toFixed(1)}%)\n`;
          } else if (analysis.lpStatus.lpLocked) {
            text += `✅ LP Locked\n`;
          } else {
            text += `⚠️ LP Not Burned/Locked\n`;
          }
        } else {
          text += `❓ No LP detected\n`;
        }
        
        // Holder Distribution
        text += `\n📊 Holder Distribution:\n`;
        text += `Total Holders: ${analysis.holderCount}\n\n`;
        
        if (analysis.topHolders.length > 0) {
          text += `Top 5 Holders:\n`;
          for (let i = 0; i < Math.min(5, analysis.topHolders.length); i++) {
            const holder = analysis.topHolders[i];
            text += `${i + 1}. ${holder.address.slice(0, 4)}...${holder.address.slice(-4)}: ${holder.percentage.toFixed(2)}%\n`;
          }
        }
        
        // Risk Score
        text += `\n⚠️ Risk Score: ${analysis.riskScore}/100`;
        if (analysis.riskScore < 30) {
          text += ' ✅ Low Risk';
        } else if (analysis.riskScore < 60) {
          text += ' ⚠️ Medium Risk';
        } else {
          text += ' 🚨 High Risk';
        }
        text += '\n';
        
        if (analysis.riskReasons.length > 0) {
          text += `\nRisk Factors:\n`;
          for (const reason of analysis.riskReasons) {
            text += `• ${reason}\n`;
          }
        }
        
        return { content: [{ type: 'text', text }] };
      }

      case 'get_new_pairs': {
        const limit = (args?.limit as number) || 10;
        
        const pairs = await getNewPairs(limit);
        
        if (pairs.length === 0) {
          return { content: [{ type: 'text', text: 'Could not fetch new pairs' }] };
        }
        
        let text = `🆕 New Token Pairs on Solana\n\n`;
        
        for (let i = 0; i < pairs.length; i++) {
          const pair = pairs[i];
          const priceStr = pair.price < 0.01 ? pair.price.toFixed(8) : pair.price.toFixed(4);
          
          text += `${i + 1}. ${pair.tokenSymbol} (${pair.tokenName})\n`;
          text += `   ⏰ Age: ${pair.ageMinutes.toFixed(0)} minutes\n`;
          text += `   💵 Price: $${priceStr}`;
          if (pair.priceChange5m !== undefined) {
            const emoji = pair.priceChange5m >= 0 ? '🟢' : '🔴';
            text += ` ${emoji} ${pair.priceChange5m >= 0 ? '+' : ''}${pair.priceChange5m.toFixed(1)}% (5m)`;
          }
          text += '\n';
          text += `   💧 Liquidity: $${pair.liquidity.toLocaleString()}\n`;
          text += `   📊 Volume: $${pair.volume24h.toLocaleString()}\n`;
          text += `   🔗 ${pair.dexId}: ${pair.url}\n`;
          text += `   📋 ${pair.tokenAddress}\n\n`;
        }
        
        return { content: [{ type: 'text', text }] };
      }

      case 'check_bundled_launch': {
        const mintAddress = args?.mint_address as string;
        if (!mintAddress) {
          return { content: [{ type: 'text', text: 'Error: mint_address is required' }] };
        }

        const bundle = await checkBundledLaunch(mintAddress);
        
        let text = `🎯 Bundle/Sniper Detection\n\n`;
        
        if (bundle.isBundled) {
          text += `⚠️ BUNDLED LAUNCH DETECTED\n\n`;
        } else {
          text += `✅ No obvious bundling detected\n\n`;
        }
        
        text += `📊 Stats:\n`;
        text += `• Potential bundles: ${bundle.bundleCount}\n`;
        text += `• Same-block transactions: ${bundle.sameBlockBuys}\n`;
        text += `• Early buyers: ${bundle.firstBuyersCount}\n\n`;
        
        if (bundle.suspiciousWallets.length > 0) {
          text += `🚨 Suspicious wallets:\n`;
          for (const wallet of bundle.suspiciousWallets) {
            text += `• ${wallet.slice(0, 8)}...${wallet.slice(-4)}\n`;
          }
          text += '\n';
        }
        
        text += `📝 ${bundle.details}`;
        
        return { content: [{ type: 'text', text }] };
      }

      case 'get_creator_tokens': {
        const mintAddress = args?.mint_address as string;
        if (!mintAddress) {
          return { content: [{ type: 'text', text: 'Error: mint_address is required' }] };
        }

        const result = await getCreatorTokens(mintAddress);
        
        let text = `🕵️ Creator Token History\n\n`;
        
        if (!result.creator) {
          text += `Could not identify creator wallet.`;
          return { content: [{ type: 'text', text }] };
        }
        
        text += `👤 Creator: ${result.creator.slice(0, 8)}...${result.creator.slice(-4)}\n\n`;
        
        if (result.tokens.length === 0) {
          text += `No other tokens found from this creator.`;
        } else {
          text += `📜 Other tokens by this creator:\n\n`;
          for (const token of result.tokens) {
            text += `• ${token.symbol} (${token.name})\n`;
            text += `  Mint: ${token.mint.slice(0, 8)}...\n`;
            if (token.currentPrice !== undefined) {
              text += `  Price: $${token.currentPrice.toFixed(8)}\n`;
            }
            if (token.isRugged) {
              text += `  ⚠️ Appears rugged (very low mcap)\n`;
            }
            text += '\n';
          }
        }
        
        return { content: [{ type: 'text', text }] };
      }

      case 'get_whale_transactions': {
        const mintAddress = args?.mint_address as string;
        const minSol = (args?.min_sol as number) || 10;
        const limit = (args?.limit as number) || 10;
        
        if (!mintAddress) {
          return { content: [{ type: 'text', text: 'Error: mint_address is required' }] };
        }

        const whales = await getWhaleTransactions(mintAddress, minSol, limit);
        
        let text = `🐋 Whale Transactions (>${minSol} SOL)\n\n`;
        
        if (whales.length === 0) {
          text += `No whale transactions found.`;
          return { content: [{ type: 'text', text }] };
        }
        
        for (const tx of whales) {
          const emoji = tx.type === 'buy' ? '🟢 BUY' : '🔴 SELL';
          const date = new Date(tx.timestamp * 1000).toLocaleString();
          
          text += `${emoji}\n`;
          text += `  Wallet: ${tx.wallet.slice(0, 8)}...${tx.wallet.slice(-4)}\n`;
          text += `  Amount: ${tx.tokenAmount.toLocaleString()} tokens\n`;
          text += `  Value: ${tx.solAmount.toFixed(2)} SOL`;
          if (tx.usdValue) {
            text += ` (~$${tx.usdValue.toLocaleString()})`;
          }
          text += `\n  Time: ${date}\n\n`;
        }
        
        return { content: [{ type: 'text', text }] };
      }

      case 'get_swap_quote': {
        const inputMint = args?.input_mint as string;
        const outputMint = args?.output_mint as string;
        const amount = args?.amount as number;
        const slippage = (args?.slippage as number) || 1;
        
        if (!inputMint || !outputMint || !amount) {
          return { content: [{ type: 'text', text: 'Error: input_mint, output_mint, and amount are required' }] };
        }

        const quote = await getSwapQuote(inputMint, outputMint, amount, slippage);
        
        if (!quote) {
          return { content: [{ type: 'text', text: 'Could not get swap quote. Check token addresses.' }] };
        }
        
        let text = `💱 Jupiter Swap Quote\n\n`;
        text += `📥 Input: ${quote.inputAmount.toFixed(6)}\n`;
        text += `📤 Output: ${quote.outputAmount.toFixed(6)}\n`;
        text += `📊 Price Impact: ${quote.priceImpact.toFixed(2)}%\n`;
        text += `🛤️ Route: ${quote.route}\n`;
        text += `⚙️ Slippage: ${slippage}%\n`;
        
        return { content: [{ type: 'text', text }] };
      }

      default:
        return { content: [{ type: 'text', text: `Unknown tool: ${name}` }] };
    }
  } catch (error: any) {
    return { content: [{ type: 'text', text: `Error: ${error.message}` }] };
  }
});

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Solana MCP Server running on stdio');
}

main().catch(console.error);
