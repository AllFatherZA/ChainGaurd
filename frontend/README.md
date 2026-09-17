# ChainGaurd Frontend

React and Vite frontend for submitting ChainGaurd reports from a browser wallet.
## Requirements

- Node.js 20 or newer
- npm
- MetaMask or another EIP-1193 browser wallet
- A deployed `ChainGaurdReports` contract
- A running ChainGaurd API for off-chain storage

## Setup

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

Restart Vite after changing environment variables.

## Run

```bash
npm run dev
```

Open the local URL printed by Vite, normally `http://localhost:5173`.

## Report flow

1. Connect a browser wallet.
2. Enter the contract or wallet address being reported.
3. Enter a reason of at least 10 characters and optional evidence.
4. Confirm `submitReport(address, reason, evidence)` in the wallet.
5. After the transaction confirms, the frontend posts the same report to `POST /reports` with the connected wallet as `reporter`.

The `Your reports` counter reads `getReportIdsByReporter` from the contract.

## Commands

```bash
npm run dev      # Start Vite development server
npm run build    # Create a production build
npm run preview  # Preview the production build
npm run lint     # Run Oxlint
```

If the blockchain transaction succeeds but the API is unavailable, the UI reports that the chain is confirmed but API storage failed. The API can be retried separately without resubmitting the blockchain report.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.
