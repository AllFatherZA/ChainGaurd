# ChainGaurd

ChainGaurd is a blockchain report and review system for flagging suspicious contracts or wallets. Reports are submitted on-chain, mirrored in MongoDB for querying, and reviewed automatically by a Chainlink CRE workflow.

## Project structure

```text
ChainGaurd/
├── api/
│   ├── src/server.ts       Express and MongoDB API
│   └── README.md            API setup and endpoint documentation
├── contracts/
│   ├── src/                ChainGaurdReports.sol
│   ├── test/               Foundry contract tests
│   ├── script/              Deployment scripts
│   └── README.md            Contract commands and behavior
├── cre-workflow/
│   ├── main.ts             CRE event listener and automated review
│   ├── config/              Staging and production config
│   ├── workflow.yaml        CRE workflow targets
│   └── README.md            Workflow configuration and simulation
├── frontend/
│   ├── src/                React report interface
│   ├── .env.example         Browser configuration template
│   └── README.md            Frontend setup and commands
└── README.md                Project overview and local development
```
## System Architecture

The following diagram illustrates the ChainGaurd architecture,
including the smart contracts, Chainlink CRE workflow, and Gemini AI integration.

![ChainGaurd System Architecture](docs/mermaid-diagram.png)

## System flow

1. A user connects a browser wallet in the frontend.
2. The frontend calls `ChainGaurdReports.submitReport`.
3. The contract stores the reported `wallet`, submitting `reporter`, reason, evidence, status, and timestamp.
4. After confirmation, the frontend mirrors the report to `POST /reports`.
5. CRE listens for `ReportSubmitted`, sends the report to the configured OpenAI endpoint, and reaches a consensus decision.
6. CRE updates the contract to `Reviewed` or `Rejected` and calls `POST /reports/decision` to update MongoDB.

`address`/`wallet` identifies the reported target. `reporter` identifies the wallet that submitted the report.

## Local development order

### 1. Start the API

The API requires a MongoDB connection:

```bash
cd api
npm install
printf 'MONGODB_URI=mongodb://localhost:27017/chainguard\nPORT=3000\n' > .env
npm run dev
```

See [api/README.md](api/README.md) for production commands and endpoint details.

### 2. Build and deploy the contract

From a Foundry-enabled environment:

```bash
cd contracts
forge build
forge test -vv
forge script script/DeployChainGaurdReports.s.sol:DeployChainGaurdReports \
  --rpc-url "$RPC_URL" \
  --broadcast
```

Copy the deployed address into the frontend and CRE configuration. The deployed contract must be authorized for the CRE workflow's status updates.

See [contracts/README.md](contracts/README.md).

### 3. Configure and start the frontend

```bash
cd frontend
npm install
cp .env.example .env
```

Set `.env`:

```env
VITE_CHAINGAURD_REPORTS_ADDRESS=0xYourDeployedContractAddress
VITE_API_URL=http://localhost:3000
```

Start it with:

```bash
npm run dev
```

See [frontend/README.md](frontend/README.md).

### 4. Configure the CRE workflow

Update both `cre-workflow/config/config.staging.json` and `config.production.json` with the deployed contract and public API URL. Register `OPENAI_API_KEY` through the CRE secret manager, then validate:

```bash
cd cre-workflow
npm install
npm run typecheck
```

To simulate staging:

```bash
cre workflow simulate cre-workflow-chatgpt --non-interactive --target staging-settings
```

See [cre-workflow/README.md](cre-workflow/README.md).

## Component commands

| Component | Install | Validate | Run |
| --- | --- | --- | --- |
| API | `npm install` | `npm run build` | `npm run dev` |
| Contracts | Foundry dependencies | `forge build` / `forge test -vv` | Deploy script |
| CRE workflow | `npm install` | `npm run typecheck` | CRE simulation |
| Frontend | `npm install` | `npm run lint && npm run build` | `npm run dev` |

## Configuration and security

- Do not commit `.env` files, private keys, MongoDB credentials, or API keys.
- Use `frontend/.env` only for public browser configuration such as contract and API URLs.
- Store `GEMINI_API_KEY` in CRE secrets, not in workflow source or JSON config.
- Use a public API URL when running CRE outside the local machine.
- Treat the deployed contract address and chain selector as environment-specific values.
