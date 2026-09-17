The ChainGaurd API stores off-chain report metadata and automated review decisions in MongoDB. It is used by the frontend when a blockchain report has been confirmed and by the CRE workflow when a report is reviewed.

## Requirements

- Node.js 20 or newer
- npm
- MongoDB

## Setup

```bash
cd api
npm install
```

Create a `.env` file in this directory:

```env
MONGODB_URI=mongodb://localhost:27017/chainguard
PORT=3000
```

`MONGODB_URI` is required. The API enables CORS for frontend and workflow clients.

## Run

Development mode:

```bash
npm run dev
```

Production mode:

```bash
npm run build
npm start
```

## Data model

Each report stores:

- `address`: the contract or wallet being reported
- `reporter`: the wallet that submitted the report; this is required
- `reason`: a description of the suspected activity
- `evidence`: optional link or supporting text
- `status`: `pending`, `reviewed`, or `rejected`
- `confidence` and `explanation`: automated review output

The on-chain contract is authoritative for the submitted report and reporter. The API stores a searchable off-chain copy and review metadata.

## Endpoints

### `GET /health`

Returns API health information.

### `POST /reports`

Creates a pending report. Both `address` and `reporter` must be valid Ethereum addresses. `reason` must contain 10 to 1000 characters.

```json
{
  "address": "0x0000000000000000000000000000000000000000",
  "reason": "This contract drains token approvals.",
  "evidence": "https://example.com/transaction/0x...",
  "reporter": "0x0000000000000000000000000000000000000001"
}
```

### `POST /reports/decision`

Updates the newest matching report with `status`, `confidence`, and `explanation`. This endpoint is used by the CRE workflow.

### `GET /reports/:address`

Returns reports associated with the reported address, newest first.

## Validate

```bash
npm run build
```
