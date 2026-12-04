
import "dotenv/config";

import cors from "cors";
import express from "express";
import mongoose, { Schema } from "mongoose";
import { timingSafeEqual } from "node:crypto";

const walletAddressPattern = /^0x[a-fA-F0-9]{40}$/;

type WalletReport = {
  address: string;
  reason: string;
  evidence?: string;
  reporter: string;
  status: "pending" | "reviewed" | "rejected";
  confidence?: number;
  explanation?: string;
  reviewedAt?: Date;
};

const reportSchema = new Schema<WalletReport>(
  {
    address: { type: String, required: true, lowercase: true, index: true },
    reason: {
      type: String,
      required: true,
      minlength: 10,
      maxlength: 1000,
      trim: true,
    },
    evidence: { type: String, maxlength: 4000, trim: true },
    reporter: { type: String, required: true, lowercase: true },
    status: {
      type: String,
      enum: ["pending", "reviewed", "rejected"],
      default: "pending",
    },
    confidence: { type: Number, min: 0, max: 1 },
    explanation: { type: String, maxlength: 4000, trim: true },
    reviewedAt: { type: Date },
  },
  { timestamps: true },
);

const Report = mongoose.model<WalletReport>("WalletReport", reportSchema);
const app = express();

// Render supplies PORT automatically.
const port = Number(process.env.PORT) || 10000;
const mongoUri = process.env.MONGODB_URI;
const decisionToken = process.env.API_DECISION_TOKEN;

if (!mongoUri) {
  throw new Error("MONGODB_URI is required");
}

// Configure browser origins through ALLOWED_ORIGINS.
// Separate multiple origins with commas.
const allowedOrigins = (
  process.env.ALLOWED_ORIGINS ||
  "http://localhost:5173,http://localhost:3000"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");

app.use(
  cors({
    origin(origin, callback) {
      // Requests without an Origin header include server-to-server calls.
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Origin not allowed by CORS"));
      }
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

app.use(express.json({ limit: "32kb" }));

// Health check
app.get("/health", (_request, response) => {
  response.json({
    ok: true,
    service: "chainguard-api",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
  });
});

// Submit a wallet report
app.post("/reports", async (request, response) => {
  const { address, reason, evidence, reporter } =
    request.body as Partial<WalletReport>;

  if (typeof address !== "string" || !walletAddressPattern.test(address)) {
    response.status(400).json({ error: "A valid wallet address is required" });
    return;
  }

  if (
    typeof reason !== "string" ||
    reason.trim().length < 10 ||
    reason.length > 1000
  ) {
    response.status(400).json({
      error: "Reason must be between 10 and 1000 characters",
    });
    return;
  }

  if (
    evidence !== undefined &&
    (typeof evidence !== "string" || evidence.length > 4000)
  ) {
    response.status(400).json({
      error: "Evidence must be 4000 characters or less",
    });
    return;
  }

  if (typeof reporter !== "string" || !walletAddressPattern.test(reporter)) {
    response.status(400).json({
      error: "Reporter must be a valid wallet address",
    });
    return;
  }

  try {
    const report = await Report.create({
      address,
      reason,
      evidence,
      reporter,
    });

    response.status(201).json({
      id: report.id,
      address: report.address,
      reporter: report.reporter,
      status: report.status,
    });
  } catch (error) {
    console.error("Report creation failed:", error);
    response.status(500).json({ error: "Unable to save report" });
  }
});

// Save an automated review decision.
// This endpoint requires a private API token.
app.post("/reports/decision", async (request, response) => {
  if (!decisionToken) {
    response.status(503).json({
      error: "Decision endpoint is not configured",
    });
    return;
  }

  const authorization = request.get("authorization") || "";
  const suppliedToken = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  const expected = Buffer.from(decisionToken);
  const supplied = Buffer.from(suppliedToken);

  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    response.status(401).json({ error: "Unauthorized" });
    return;
  }

  const {
    address,
    reason,
    evidence,
    reporter,
    status,
    confidence,
    explanation,
  } = request.body as Partial<WalletReport>;

  if (typeof address !== "string" || !walletAddressPattern.test(address)) {
    response.status(400).json({ error: "A valid wallet address is required" });
    return;
  }

  if (
    typeof reason !== "string" ||
    reason.trim().length < 10 ||
    reason.length > 1000 ||
    typeof reporter !== "string" ||
    !walletAddressPattern.test(reporter) ||
    typeof status !== "string" ||
    !["reviewed", "rejected"].includes(status)
  ) {
    response.status(400).json({ error: "Invalid report decision details" });
    return;
  }

  if (
    typeof confidence !== "number" ||
    !Number.isFinite(confidence) ||
    confidence < 0 ||
    confidence > 1 ||
    typeof explanation !== "string" ||
    explanation.length > 4000
  ) {
    response.status(400).json({
      error: "A valid confidence and explanation are required",
    });
    return;
  }

  try {
    const report = await Report.findOneAndUpdate(
      {
        address: address.toLowerCase(),
        reason: reason.trim(),
        evidence: evidence ?? undefined,
        reporter: reporter.toLowerCase(),
      },
      {
        status,
        confidence,
        explanation,
        reviewedAt: new Date(),
      },
      {
        sort: { createdAt: -1 },
        new: true,
        runValidators: true,
      },
    ).lean();

    if (!report) {
      response.status(404).json({ error: "Matching report not found" });
      return;
    }

    response.json({ id: report._id, status: report.status });
  } catch (error) {
    console.error("Report decision failed:", error);
    response.status(500).json({
      error: "Unable to save report decision",
    });
  }
});

// Retrieve reports for a wallet
app.get("/reports/:address", async (request, response) => {
  const { address } = request.params;

  if (!walletAddressPattern.test(address)) {
    response.status(400).json({ error: "Invalid wallet address" });
    return;
  }

  try {
    const reports = await Report.find({
      address: address.toLowerCase(),
    })
      .sort({ createdAt: -1 })
      .lean();

    response.json({
      address: address.toLowerCase(),
      reports,
    });
  } catch (error) {
    console.error("Report retrieval failed:", error);
    response.status(500).json({
      error: "Unable to retrieve reports",
    });
  }
});

// Connect to MongoDB before accepting requests.
async function startServer() {
  try {
    await mongoose.connect(mongoUri!);

    console.log("MongoDB connected successfully");

    app.listen(port, "0.0.0.0", () => {
      console.log(`ChainGaurd API listening on port ${port}`);
    });
  } catch (error) {
    console.error("Failed to start ChainGaurd API:", error);
    process.exit(1);
  }
}

startServer();
