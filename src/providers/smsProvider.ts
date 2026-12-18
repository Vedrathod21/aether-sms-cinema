/**
 * Cloud Dynasty · Aether Director
 * Modular SMS Provider Architecture
 * Supports local simulator, generic JSON outbound webhooks, and Twilio-compatible form webhooks
 * when configured via server-side environment variables.
 */

import { config } from "../config/env.js";

export interface SmsProviderInfo {
  id: string;
  name: string;
  mode: "local" | "external";
  configured: boolean;
  format?: string;
}

export interface SmsSendResult {
  delivered: boolean;
  channel: string;
  statusCode?: number;
  error?: string;
}

export interface SmsProvider {
  readonly info: SmsProviderInfo;
  sendOutbound(to: string, message: string): Promise<SmsSendResult>;
}

export class LocalSimulatorSmsProvider implements SmsProvider {
  public readonly info: SmsProviderInfo = {
    id: "local-simulator",
    name: "Local SMS / Termux Simulator",
    mode: "local",
    configured: true,
    format: "json",
  };

  async sendOutbound(_to: string, _message: string): Promise<SmsSendResult> {
    return { delivered: true, channel: "local-simulator", statusCode: 200 };
  }
}

export class WebhookSmsProvider implements SmsProvider {
  private readonly format: "json" | "twilio";

  constructor() {
    this.format =
      (process.env.AETHER_SMS_FORMAT || "json").toLowerCase() === "twilio"
        ? "twilio"
        : "json";
  }

  public get info(): SmsProviderInfo {
    return {
      id: "external-sms-webhook",
      name: "External SMS Outbound Webhook",
      mode: "external",
      configured: Boolean(config.externalSmsWebhookUrl && config.externalSmsWebhookKey),
      format: this.format,
    };
  }

  async sendOutbound(to: string, message: string): Promise<SmsSendResult> {
    if (!this.info.configured) {
      throw new Error(
        "External SMS webhook is not configured. Set AETHER_SMS_OUTBOUND_URL and AETHER_SMS_OUTBOUND_KEY on the server."
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${config.externalSmsWebhookKey}`,
      };
      let body: string;

      if (this.format === "twilio") {
        headers["Content-Type"] = "application/x-www-form-urlencoded";
        const params = new URLSearchParams({ To: to, Body: message });
        body = params.toString();
      } else {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify({ to, message, source: "aether-director" });
      }

      const res = await fetch(config.externalSmsWebhookUrl, {
        method: "POST",
        headers,
        body,
        signal: controller.signal,
      });

      return {
        delivered: res.ok,
        channel: `external-sms-webhook:${this.format}`,
        statusCode: res.status,
        error: res.ok ? undefined : `Webhook responded HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        delivered: false,
        channel: `external-sms-webhook:${this.format}`,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export function getSmsProviders(): SmsProvider[] {
  return [new LocalSimulatorSmsProvider(), new WebhookSmsProvider()];
}

export function getOutboundSmsProvider(): SmsProvider {
  const webhook = new WebhookSmsProvider();
  return webhook.info.configured ? webhook : new LocalSimulatorSmsProvider();
}
