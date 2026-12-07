/**
 * Network guard for Guardian rules: is a URL safe for an OSA product to send tenant data to?
 * Pure TypeScript, no DNS, no I/O: it judges the URL as written. Runs in the browser (to lock Approve)
 * and on the server (to enforce), so both see the same answer.
 *
 * Added 2026-10-03 (Agent Office cycle): the upstream office accepted a team webhook to any http(s)
 * host. Switchboard's Integrator had its own copy of the private-host rule; this is the shared one.
 * It refuses numeric IPv4 forms (decimal 2130706433, hex 0x7f000001, short 127.1) and IPv6-mapped
 * addresses, which a naive dotted-quad check lets through.
 *
 * Limits: a public name can still resolve to a private address (DNS rebinding). The server that sends
 * must also refuse private addresses after resolution, or send through an egress proxy that does.
 */

/** True for hosts tenant data must never reach: loopback, private, link-local, metadata, internal names. */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (h === "") return true;
  if (h === "localhost" || /\.(localhost|local|internal|lan|home\.arpa|intranet|corp)$/.test(h))
    return true;
  if (!h.includes(".") && !h.includes(":")) return true; // single-label: resolves on the sender's own network
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  // Other numeric forms resolve to IPv4 too (decimal, hex, octal, shortened). None is a public name.
  if (/^(?:0x[0-9a-f]+|\d+)(?:\.(?:0x[0-9a-f]+|\d+)){0,3}$/.test(h)) return true;
  if (h.includes(":"))
    return (
      h === "::" ||
      h === "::1" ||
      /^f[cd]/.test(h) ||
      /^fe[89ab]/.test(h) ||
      h.startsWith("::ffff:") ||
      h.startsWith("64:ff9b:") ||
      h.startsWith("::")
    );
  return false;
}

export interface UrlFinding {
  rule: string;
  detail: string;
}

export interface OutboundRules {
  /** Allowed schemes. Default https only. */
  schemes?: readonly string[];
  /** Allowed ports ("" = the scheme's default). Default only the default port. */
  ports?: readonly string[];
  /** When set, the host must equal one of these or be a subdomain of one. */
  allowHosts?: readonly string[];
}

/** Findings for a URL tenant data would be sent to. Empty means nothing against it. */
export function outboundUrlFindings(raw: string, rules: OutboundRules = {}): UrlFinding[] {
  const out: UrlFinding[] = [];
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return [{ rule: "url", detail: "not a URL" }];
  }
  const schemes = rules.schemes ?? ["https:"];
  if (!schemes.includes(url.protocol))
    out.push({
      rule: "scheme",
      detail: `must be ${schemes.map((s) => s.replace(":", "")).join(" or ")}`,
    });
  if (url.username || url.password)
    out.push({ rule: "userinfo", detail: "credentials in the URL" });
  if (isPrivateHost(url.hostname))
    out.push({ rule: "private-host", detail: "points at the sender or a private network" });
  if (!(rules.ports ?? [""]).includes(url.port))
    out.push({ rule: "port", detail: "non-standard port" });
  if (rules.allowHosts) {
    const h = url.hostname.toLowerCase();
    if (!rules.allowHosts.some((a) => h === a || h.endsWith(`.${a}`)))
      out.push({ rule: "host-not-allowed", detail: "not an allowed host" });
  }
  return out;
}
