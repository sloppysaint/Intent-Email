// Smoke test for live services. Run: npm run check:live
import { config } from "dotenv";
config({ path: ".env.local" });
import mongoose from "mongoose";

async function checkLLM() {
  const { refineJob } = await import("../lib/jobs/refine");
  const { detectJob } = await import("../lib/jobs/detect");
  const { demoEmails } = await import("../lib/demo/emails");
  const e = demoEmails().find((x) => x.subject.startsWith("Interview for DevOps"))!;
  const ai = await refineJob(e, detectJob(e));
  console.log(`LLM:     source=${ai.source} stage=${ai.stage} company=${ai.company} role=${ai.role}`);
  console.log(`         "${ai.summary}" → next: ${ai.nextStep}`);
}

async function checkMongo() {
  const t = Date.now();
  await mongoose.connect(process.env.MONGODB_URI!, { serverSelectionTimeoutMS: 10000, family: 4 });
  console.log(`MongoDB: connected in ${Date.now() - t}ms (db "${mongoose.connection.db?.databaseName}")`);
  await mongoose.disconnect();
}

(async () => {
  for (const [name, fn] of [["LLM", checkLLM], ["MongoDB", checkMongo]] as const) {
    try { await fn(); } catch (e) { console.log(`${name}: FAILED — ${(e as Error).message}`); }
  }
})();
