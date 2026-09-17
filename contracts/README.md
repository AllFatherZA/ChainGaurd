# ChainGaurd Reports Contract

Foundry project for recording transparent reports of contracts or wallets suspected of malicious activity.

## Commands

```bash
forge build
forge test -vv
```

## Contract behavior

- Anyone can submit a report with a target address, reason, and optional evidence.
- Each report records the submitting wallet as `reporter`, its creation timestamp, and starts as `Pending`.
- Reports are indexed by target address with `getReportIdsByWallet` and by source reporter with `getReportIdsByReporter`.
- The `ReportSubmitted` event includes both the reported `wallet` and originating `reporter` address.
- The contract owner can mark a report as `Reviewed` or `Rejected`.
- The owner can transfer ownership to another address.

## Deploy

```bash
forge script script/DeployChainGaurdReports.s.sol:DeployChainGaurdReports \
  --rpc-url "$RPC_URL" \
  --broadcast
```

After deployment, set the deployed address in the frontend environment and both CRE config files. The CRE workflow must also be authorized to call `updateStatus` through its EVM report path.
