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
        text += `Decimals: ${token.decimals}\n`;
        
        if (token.price !== undefined) {
          text += `\n💵 Price: $${token.price.toFixed(token.price < 0.01 ? 8 : 4)}`;
          if (token.priceChange24h !== undefined) {
            const emoji = token.priceChange24h >= 0 ? '📈' : '📉';
            text += ` ${emoji} ${token.priceChange24h.toFixed(2)}% (24h)`;
          }
          text += '\n';
        }
        
        if (token.marketCap) {
          text += `Market Cap: $${token.marketCap.toLocaleString()}\n`;
        }
        if (token.volume24h) {
          text += `Volume (24h): $${token.volume24h.toLocaleString()}\n`;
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
