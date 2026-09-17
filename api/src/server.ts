import cors from "cors";
import express from "express";
import mongoose, { Schema } from "mongoose";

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
    reason: { type: String, required: true, minlength: 10, maxlength: 1000, trim: true },
    evidence: { type: String, maxlength: 4000, trim: true },
    reporter: { type: String, required: true, lowercase: true },
    status: { type: String, enum: ["pending", "reviewed", "rejected"], default: "pending" },
    confidence: { type: Number, min: 0, max: 1 },
    explanation: { type: String, maxlength: 4000, trim: true },
    reviewedAt: { type: Date },
  },
  { timestamps: true },
);

const Report = mongoose.model<WalletReport>("WalletReport", reportSchema);
const app = express();

app.use(cors());
app.use(express.json({ limit: "32kb" }));

app.get("/health", (_request, response) => {
  response.json({ ok: true, service: "chainguard-api" });
});

app.post("/reports", async (request, response) => {
  const { address, reason, evidence, reporter } = request.body as Partial<WalletReport>;

  if (typeof address !== "string" || !walletAddressPattern.test(address)) {
    response.status(400).json({ error: "A valid wallet address is required" });
    return;
  }
  if (typeof reason !== "string" || reason.trim().length < 10 || reason.length > 1000) {
    response.status(400).json({ error: "Reason must be between 10 and 1000 characters" });
    return;
  }
  if (evidence !== undefined && (typeof evidence !== "string" || evidence.length > 4000)) {
    response.status(400).json({ error: "Evidence must be 4000 characters or less" });
    return;
  }
  if (typeof reporter !== "string" || !walletAddressPattern.test(reporter)) {
    response.status(400).json({ error: "Reporter must be a valid wallet address" });
    return;
  }

  try {
    const report = await Report.create({ address, reason, evidence, reporter });
    response.status(201).json({
      id: report.id,
      address: report.address,
      reporter: report.reporter,
      status: report.status,
    });
  } catch (error) {
    console.error(error);
    response.status(500).json({ error: "Unable to save report" });
  }
});

app.post("/reports/decision", async (request, response) => {
  const { address, reason, evidence, reporter, status, confidence, explanation } = request.body as Partial<WalletReport>;

  if (typeof address !== "string" || !walletAddressPattern.test(address)) {
    response.status(400).json({ error: "A valid wallet address is required" });
    return;
  }
  if (typeof reason !== "string" || typeof status !== "string" || !["reviewed", "rejected"].includes(status)) {
    response.status(400).json({ error: "Reason and a valid decision status are required" });
    return;
  }
  if (typeof confidence !== "number" || confidence < 0 || confidence > 1 || typeof explanation !== "string") {
    response.status(400).json({ error: "A valid confidence and explanation are required" });
    return;
  }

  try {
    const report = await Report.findOneAndUpdate(
      {
        address: address.toLowerCase(),
        reason,
        evidence: evidence ?? undefined,
        reporter: reporter?.toLowerCase(),
      },
      { status, confidence, explanation, reviewedAt: new Date() },
      { sort: { createdAt: -1 }, new: true, runValidators: true },
    ).lean();

    if (!report) {
      response.status(404).json({ error: "Matching report not found" });
      return;
    }
    response.json({ id: report._id, status: report.status });
  } catch (error) {
    console.error(error);
    response.status(500).json({ error: "Unable to save report decision" });
  }
});

app.get("/reports/:address", async (request, response) => {
  const { address } = request.params;
  if (!walletAddressPattern.test(address)) {
    response.status(400).json({ error: "Invalid wallet address" });
    return;
  }

  try {
    const reports = await Report.find({ address: address.toLowerCase() })
      .sort({ createdAt: -1 })
      .lean();
    response.json({ address: address.toLowerCase(), reports });
  } catch (error) {
    console.error(error);
    response.status(500).json({ error: "Unable to retrieve reports" });
  }
});

const port = Number(process.env.PORT ?? 3000);
const mongoUri = process.env.MONGODB_URI;

if (!mongoUri) {
  throw new Error("MONGODB_URI is required");
}

await mongoose.connect(mongoUri);
app.listen(port, () => {
  console.log(`ChainGaurd API listening on port ${port}`);
});
