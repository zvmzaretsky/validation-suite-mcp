#!/usr/bin/env node
// FabTally Valid MCP server (stdio transport).
//
// A developer VALIDATION SUITE — the per-call utilities incumbents charge for or
// lock behind subscriptions, unified:
//   validate_vat    EU VAT format/checksum + live VIES lookup (name/address)
//   validate_iban   IBAN mod-97 checksum + country + bank-code extraction
//   validate_email  syntax + live MX (DNS) + disposable-domain + role flag
//   geo_lookup      country/subdivision/city reference lookup (bundled dataset)
//   decode_vin      VIN format/check-digit + NHTSA vPIC make/model/year decode
//
// All five are PAID (x402, USDC on Base). With no payment a tool returns the
// decoded x402 402 challenge (price/network/asset/payTo) so an agent can pay and
// retry with `x_payment`. This server holds NO private key. It fronts the Valid
// HTTP API (https://valid.fabtally.com).
//
// Run: node index.js   (speaks MCP over stdio)
// Config: FABTALLY_VALID_BASE (default https://valid.fabtally.com)

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { postCheck, ok, fail } from "./lib.js";

const xPayment = z.string().optional().describe(
  "x402 payment payload (base64) for this PAID validation. If supplied it is forwarded as the X-PAYMENT header to settle the call and return the real result instead of a 402 challenge. Omit to get the price challenge first."
);

export function buildServer() {
  const server = new McpServer({ name: "fabtally-valid", version: "1.0.0" });
  const reg = (name, cfg, run) => server.registerTool(name, cfg, run);
  const paid = (name, run) => async (args) => { try { return ok(await run(args)); } catch (e) { return fail(e.message); } };

  reg("validate_vat", {
    title: "Validate an EU VAT number via VIES (paid $0.003)",
    description:
      "PAID $0.003 (x402, USDC on Base). FLAGSHIP. Validate an EU/EEA VAT number: give {country_code, vat_number} and get " +
      "a per-country format + checksum pre-check AND a LIVE lookup against the official VIES service — returning valid/" +
      "registered plus the registered company name & address when VIES provides them (cached ~1h to shield the flaky " +
      "VIES). Without payment returns the x402 challenge; pass x_payment to settle.",
    inputSchema: {
      country_code: z.string().describe("2-letter EU VAT country code (e.g. IE, DE, FR; GB/XI for Northern Ireland; GR accepted as EL)."),
      vat_number: z.string().describe("The VAT number without the country prefix (prefix is tolerated and stripped)."),
      x_payment: xPayment,
    },
  }, paid("vat", (a) => postCheck("vat", a)));

  reg("validate_iban", {
    title: "Validate an IBAN (mod-97) + extract bank code (paid $0.001)",
    description:
      "PAID $0.001 (x402, USDC on Base). Validate an IBAN: give {iban} and get ISO 13616 length + mod-97 checksum " +
      "validation, the country, the human-formatted grouping, and the bank identifier (e.g. German Bankleitzahl, UK " +
      "bank code + sort code) extracted from the BBAN where derivable. Pure-offline. Without payment returns the x402 challenge.",
    inputSchema: {
      iban: z.string().describe("The IBAN (spaces/dashes tolerated), e.g. DE89 3704 0044 0532 0130 00."),
      x_payment: xPayment,
    },
  }, paid("iban", (a) => postCheck("iban", a)));

  reg("validate_email", {
    title: "Validate an email: syntax + MX + disposable + role (paid $0.002)",
    description:
      "PAID $0.002 (x402, USDC on Base). Validate an email address: give {email} and get RFC-ish syntax validation, a " +
      "LIVE MX-record (DNS) existence check, disposable/throwaway-domain detection (bundled blocklist), and a role-address " +
      "flag (info@, admin@…). STATELESS and non-PII — the address is never stored and no SMTP mailbox is probed. Without " +
      "payment returns the x402 challenge; pass x_payment to settle.",
    inputSchema: {
      email: z.string().describe("The email address to validate."),
      x_payment: xPayment,
    },
  }, paid("email", (a) => postCheck("email", a)));

  reg("geo_lookup", {
    title: "Resolve a country / state / city to ISO codes (paid $0.002)",
    description:
      "PAID $0.002 (x402, USDC on Base). Resolve a place against a bundled open dataset (no per-day API limits). Give " +
      "{query:\"Munich, Bavaria, Germany\"} OR {country, state, city} and get normalized names, ISO 3166-1/-2 codes, the " +
      "country→subdivision→city hierarchy, population and coordinates, and confirmation the place exists. Without payment " +
      "returns the x402 challenge; pass x_payment to settle.",
    inputSchema: {
      query: z.string().optional().describe("Free-text place, e.g. \"Munich, Bavaria, Germany\" or \"France\"."),
      country: z.string().optional().describe("Country name or ISO 3166-1 alpha-2/alpha-3 code."),
      state: z.string().optional().describe("State/province/subdivision name or code (within the country)."),
      city: z.string().optional().describe("City name."),
      x_payment: xPayment,
    },
  }, paid("geo", (a) => postCheck("geo", a)));

  reg("decode_vin", {
    title: "Decode a VIN via NHTSA vPIC (paid $0.002)",
    description:
      "PAID $0.002 (x402, USDC on Base). Decode a Vehicle Identification Number: give {vin} and get a 17-char format + " +
      "North-American check-digit validation and a full decode via NHTSA's public vPIC API — make, model, year, body " +
      "class, engine, plant country and more. VIN-only (never plate→owner). Without payment returns the x402 challenge; " +
      "pass x_payment to settle.",
    inputSchema: {
      vin: z.string().describe("A 17-character Vehicle Identification Number (excludes I, O, Q)."),
      x_payment: xPayment,
    },
  }, paid("vin", (a) => postCheck("vin", a)));

  return server;
}

async function main() {
  const server = buildServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("fabtally-valid-mcp: stdio server ready. Tools: validate_vat, validate_iban, validate_email, geo_lookup, decode_vin (all paid, x402 USDC on Base).");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error("fatal:", e); process.exit(1); });
}
