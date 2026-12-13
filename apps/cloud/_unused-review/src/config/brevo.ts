
import { BrevoClient } from "@getbrevo/brevo";
import ENV from "./env";

const apiKey = ENV.BREVO_API_KEY as string

if (!apiKey) {
  throw new Error("BREVO_API_KEY is missing");
}

const brevo = new BrevoClient({
  apiKey,
  timeoutInSeconds: 30,
  maxRetries: 2,
});

export default brevo;
