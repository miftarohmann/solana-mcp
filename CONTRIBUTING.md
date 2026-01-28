# Contributing to Solana MCP

Thanks for your interest in contributing! Here's how you can help.

## 🐛 Reporting Bugs

1. Check if the issue already exists
2. Create a new issue with:
   - Clear description
   - Steps to reproduce
   - Expected vs actual behavior
   - Your environment (Node version, OS)

## 💡 Suggesting Features

Open an issue with:
- What problem it solves
- Proposed solution
- Use cases

## 🔧 Pull Requests

1. Fork the repo
2. Create a branch: `git checkout -b feature/my-feature`
3. Make your changes
4. Test thoroughly
5. Commit with clear messages
6. Push and open a PR

### Code Style

- Use TypeScript
- Follow existing patterns
- Add types for new functions
- Comment complex logic

### Testing

```bash
# Run in dev mode to test changes
npm run dev

# Test with MCP Inspector
npx @modelcontextprotocol/inspector node dist/index.js
```

## 📝 Adding New Tools

To add a new MCP tool:

1. Add the API function in `src/solana-api.ts`
2. Register the tool in `src/index.ts`:
   - Add to `ListToolsRequestSchema` handler
   - Add handler in `CallToolRequestSchema`
3. Update README with the new tool
4. Test with MCP Inspector

## Questions?

Open an issue or reach out on Twitter [@callmedinamo](https://twitter.com/callmedinamo)
