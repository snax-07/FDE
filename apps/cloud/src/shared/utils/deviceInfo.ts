
import { FastifyRequest } from "fastify";
import { UAParser } from "ua-parser-js";

interface DeviceInfo {
  ip: string;
  browser: string;
  os: string;
  device: string;
}

const getDeviceInfo = (req: FastifyRequest): DeviceInfo => {
  const userAgent = req.headers["user-agent"] || "";

  const parser = new UAParser(userAgent);

  const browser = parser.getBrowser();
  const os = parser.getOS();
  const device = parser.getDevice();

  return {
    ip: req.ip || "Unknown",

    browser: [
      browser.name,
      browser.version,
    ].filter(Boolean).join(" ") || "Unknown",

    os: [
      os.name,
      os.version,
    ].filter(Boolean).join(" ") || "Unknown",

    device: [
      device.vendor,
      device.model,
      device.type,
    ].filter(Boolean).join(" ") || "Desktop",
  };
};

export default getDeviceInfo;
