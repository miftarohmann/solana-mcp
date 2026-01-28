# 🌐 Solana MCP Server

MCP (Model Context Protocol) server for Solana blockchain. Let AI agents query wallets, tokens, trades, and analyze risk.

## What is MCP?

MCP is the "USB-C for AI" - a standard protocol that lets AI models (Claude, GPT, etc.) connect to external tools and data sources. This server exposes Solana blockchain data to any MCP-compatible AI.

## Features

| Tool | Description |
|------|-------------|
| `get_wallet_balance` | Get SOL and token balances for any wallet |
| `get_token_info` | Token details: price, market cap, volume |
| `get_recent_trades` | Recent swaps/trades from a wallet |
| `get_trending_tokens` | Currently trending Solana tokens |
| `analyze_token` | Risk analysis: holder distribution, concentration |

## Installation

```bash
# Clone and install
cd solana-mcp
npm install

# Configure
cp .env.example .env
# Add your HELIUS_API_KEY to .env
```

## Usage

### With Claude Desktop

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "solana": {
      "command": "node",
      "args": ["/path/to/solana-mcp/dist/index.js"],
      "env": {
        "HELIUS_API_KEY": "your-helius-api-key"
      }
    }
  }
}
```

### With Clawdbot

Add to your Clawdbot config:

```yaml
mcp:
  servers:
    - name: solana
      command: npx
      args: [tsx, /root/clawd/solana-mcp/src/index.ts]
      env:
        HELIUS_API_KEY: your-key
```

### Standalone Test

```bash
# Run server (stdio mode)
npm start

# Test with MCP inspector
npx @modelcontextprotocol/inspector node dist/index.js
```

## Example Queries

Once connected to an AI, you can ask:

- "What's the balance of wallet ABC123...?"
- "Show me info about token XYZ..."
- "What are the trending Solana tokens right now?"
- "Analyze this token for risk: [mint address]"
- "Show recent trades from this wallet"

## API Requirements

- **Helius API** (free tier works): https://helius.dev
- **DexScreener API** (free, no key needed)

## Tech Stack

- TypeScript
- MCP SDK (@modelcontextprotocol/sdk)
- Helius API (Solana data)
- DexScreener API (prices/trending)

## License

MIT

---

Built by Dynamo 🦴
