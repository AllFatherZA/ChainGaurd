# ChainGaurd ChatGPT CRE workflow

This workflow listens for `ReportSubmitted` events, sends each report to ChatGPT for evidence-based classification, writes `Reviewed` (`1`) or `Rejected` (`2`) back through the CRE EVM report capability, and stores the decision in MongoDB through the API. The reported contract is stored as `address`; the wallet that submitted the report is stored as `reporter` and must be present in both the event and API request.

## Configure

1. Deploy `ChainGaurdReports` and set its address in both files under `config/`.
2. Register `OPENAI_API_KEY` in the CRE secret manager using `secrets.yaml`.
3. Set `apiUrl` in both config files to the public base URL of the ChainGaurd API.
4. Configure the deployed contract path to accept CRE EVM reports before production use.

The OpenAI key is only loaded from CRE secrets and is not stored in source or config.

## Report flow

1. The contract emits `ReportSubmitted` with the target `wallet`, source `reporter`, reason, and evidence.
2. CRE validates the reporter, sends the report to the configured OpenAI endpoint, and reaches a consensus decision.
3. CRE writes `Reviewed` or `Rejected` to the contract through the EVM report capability.
4. CRE posts the same report identifiers and decision to `POST /reports/decision`.

The `reporter` address is the wallet that submitted the transaction. It is required when updating the API record.

## Validate

```bash
npm install
npm run typecheck
```

## Simulate

```bash
cre workflow simulate cre-workflow-chatgpt --non-interactive --target staging-settings
```