import {
  cre,
  Runner,
  bytesToHex,
  consensusIdenticalAggregation,
  json,
  logTriggerConfig,
  ok,
  prepareReportRequest,
  type EVMLog,
  type Runtime,
} from "@chainlink/cre-sdk";
import { decodeEventLog, encodeFunctionData } from "viem";

type Config = {
  chainSelector: string;
  contractAddress: `0x${string}`;
  openaiModel: string;
  openaiApiUrl: string;
  apiUrl: string;
};

type ReviewDecision = {
  status: "reviewed" | "rejected";
  confidence: number;
  explanation: string;
};

const REPORT_SUBMITTED_TOPIC = "0x26315825e9e357d52b1bec789137ca05150cdfc954394bce983771293ed08d0c" as const;
const SEPOLIA_CHAIN_SELECTOR = 16015286601757825753n;
const MAINNET_CHAIN_SELECTOR = 5009297550715157269n;

const reportsAbi = [
  {
    type: "event",
    name: "ReportSubmitted",
    inputs: [
      { indexed: true, name: "reportId", type: "uint256" },
      { indexed: true, name: "wallet", type: "address" },
      { indexed: true, name: "reporter", type: "address" },
      { indexed: false, name: "reason", type: "string" },
      { indexed: false, name: "evidence", type: "string" },
    ],
  },
  {
    type: "function",
    name: "updateStatus",
    stateMutability: "nonpayable",
    inputs: [
      { name: "reportId", type: "uint256" },
      { name: "status", type: "uint8" },
    ],
    outputs: [],
  },
] as const;

function chainSelector(config: Config): bigint {
  if (config.chainSelector === "ethereum-testnet-sepolia") return SEPOLIA_CHAIN_SELECTOR;
  if (config.chainSelector === "ethereum-mainnet") return MAINNET_CHAIN_SELECTOR;
  throw new Error(`Unsupported chain selector: ${config.chainSelector}`);
}

function parseDecision(value: unknown): ReviewDecision {
  if (!value || typeof value !== "object") throw new Error("ChatGPT returned an invalid decision");
  const decision = value as Partial<ReviewDecision>;
  if (decision.status !== "reviewed" && decision.status !== "rejected") {
    throw new Error("ChatGPT decision must be reviewed or rejected");
  }
  if (typeof decision.confidence !== "number" || decision.confidence < 0 || decision.confidence > 1) {
    throw new Error("ChatGPT confidence must be between 0 and 1");
  }
  if (typeof decision.explanation !== "string" || decision.explanation.length === 0) {
    throw new Error("ChatGPT explanation is required");
  }
  return decision as ReviewDecision;
}

function reviewWithChatGPT(runtime: Runtime<Config>, report: {
  reportId: bigint;
  wallet: `0x${string}`;
  reporter: `0x${string}`;
  reason: string;
  evidence: string;
}): ReviewDecision {
  const apiKey = runtime.getSecret({ id: "OPENAI_API_KEY", namespace: "" }).result().value;
  const http = new cre.capabilities.HTTPClient();

  return runtime.runInNodeMode(
    (nodeRuntime) => {
      const response = http.sendRequest(nodeRuntime, {
        url: runtime.config.openaiApiUrl,
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${apiKey}`,
        },
        body: new TextEncoder().encode(JSON.stringify({
          model: runtime.config.openaiModel,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content: "Review blockchain wallet abuse reports. Return only JSON with status (reviewed or rejected), confidence (0 to 1), and explanation. Choose reviewed only when the evidence reasonably supports malicious activity; otherwise choose rejected.",
            },
            { role: "user", content: JSON.stringify(report) },
          ],
        })),
      }).result();

      if (!ok(response)) throw new Error(`OpenAI returned HTTP ${response.statusCode}`);
      const completion = json(response) as { choices?: Array<{ message?: { content?: string } }> };
      const content = completion.choices?.[0]?.message?.content;
      if (!content) throw new Error("ChatGPT response did not contain a decision");
      return parseDecision(JSON.parse(content));
    },
    consensusIdenticalAggregation<ReviewDecision>(),
  )().result();
}

function validateReporter(reporter: `0x${string}`): void {
  if (!/^0x[a-fA-F0-9]{40}$/.test(reporter)) {
    throw new Error("ReportSubmitted event is missing a valid originating reporter address");
  }
}

function updateDatabase(runtime: Runtime<Config>, report: {
  reportId: bigint;
  wallet: `0x${string}`;
  reporter: `0x${string}`;
  reason: string;
  evidence: string;
}, decision: ReviewDecision): void {
  const http = new cre.capabilities.HTTPClient();

  runtime.runInNodeMode((nodeRuntime) => {
    const response = http.sendRequest(nodeRuntime, {
      url: `${runtime.config.apiUrl}/reports/decision`,
      method: "POST",
      headers: { "content-type": "application/json" },
      body: new TextEncoder().encode(JSON.stringify({
        ...report,
        reportId: report.reportId.toString(),
        status: decision.status,
        confidence: decision.confidence,
        explanation: decision.explanation,
      })),
    }).result();

    if (!ok(response)) throw new Error(`Report database update failed with HTTP ${response.statusCode}`);
    return response.statusCode;
  }, consensusIdenticalAggregation<number>())().result();
}

const onReportSubmitted = (runtime: Runtime<Config>, eventLog: EVMLog): string => {
  const decoded = decodeEventLog({
    abi: reportsAbi,
    data: bytesToHex(eventLog.data),
    topics: eventLog.topics.map(bytesToHex) as [`0x${string}`, ...`0x${string}`[]],
  });

  if (decoded.eventName !== "ReportSubmitted") throw new Error("Unexpected event");
  const args = decoded.args;
  const submittedReport = {
    reportId: args.reportId,
    wallet: args.wallet,
    reporter: args.reporter,
    reason: args.reason,
    evidence: args.evidence,
  };
  validateReporter(submittedReport.reporter);
  const decision = reviewWithChatGPT(runtime, submittedReport);

  const encodedUpdate = encodeFunctionData({
    abi: reportsAbi,
    functionName: "updateStatus",
    args: [args.reportId, decision.status === "reviewed" ? 1 : 2],
  });
  const encodedReport = runtime.report(prepareReportRequest(encodedUpdate)).result();
  const evm = new cre.capabilities.EVMClient(chainSelector(runtime.config));
  evm.writeReport(runtime, { receiver: runtime.config.contractAddress, report: encodedReport }).result();
  updateDatabase(runtime, submittedReport, decision);

  runtime.log(`Report ${args.reportId} classified as ${decision.status} with confidence ${decision.confidence}`);
  return JSON.stringify({ reportId: args.reportId.toString(), ...decision });
};

const initWorkflow = (config: Config) => {
  const evm = new cre.capabilities.EVMClient(chainSelector(config));
  return [
    cre.handler(
      evm.logTrigger(logTriggerConfig({
        addresses: [config.contractAddress],
        topics: [[REPORT_SUBMITTED_TOPIC]],
        confidence: "FINALIZED",
      })),
      onReportSubmitted,
    ),
  ];
};

export async function main() {
  const runner = await Runner.newRunner<Config>();
  await runner.run(initWorkflow);
}

main();
