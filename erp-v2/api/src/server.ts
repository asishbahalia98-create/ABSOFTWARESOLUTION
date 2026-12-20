import express from "express";
import helmet from "helmet";
import cors from "cors";
import { Pool } from "pg";

const app = express();
const port = Number(process.env.PORT ?? 4000);
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: process.env.WEB_ORIGIN?.split(",") ?? false }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/v1/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ success: true, data: { service: "ab-erp-v2-api", database: "connected" } });
  } catch {
    res.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Database connection unavailable" } });
  }
});

app.listen(port, "0.0.0.0", () => {
  console.log(`AB ERP API listening on port ${port}`);
});
