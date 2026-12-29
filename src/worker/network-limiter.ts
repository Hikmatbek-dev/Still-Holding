export interface NetworkLimits {
  /** Hands a minute from one /24 (IPv4) or /48 (IPv6) network. */
  perSubnet: number;
  /** Hands a minute from one provider. */
  perAsn: number;
  /** The same for providers that host servers rather than people. */
  perDatacenterAsn: number;
  datacenterAsns: Set<number>;
}

/** Big hosting companies. People rarely browse from them; bots often do. */
const DATACENTER_ASNS = "16509,14618,8075,15169,396982,14061,24940,16276,63949,20473,45102,132203,31898,51167,60781";

export const parseLimits = (env: {
  SUBNET_MINUTE_LIMIT?: string;
  ASN_MINUTE_LIMIT?: string;
  DATACENTER_MINUTE_LIMIT?: string;
  DATACENTER_ASNS?: string;
}): NetworkLimits => ({
  perSubnet: Number(env.SUBNET_MINUTE_LIMIT ?? 30),
  perAsn: Number(env.ASN_MINUTE_LIMIT ?? 600),
  perDatacenterAsn: Number(env.DATACENTER_MINUTE_LIMIT ?? 5),
  datacenterAsns: new Set((env.DATACENTER_ASNS ?? DATACENTER_ASNS).split(",").map(Number)),
});

export function subnetOf(ip: string): string {
  if (!ip.includes(":")) return ip.split(".").slice(0, 3).join(".");
  const [head = "", tail] = ip.split("::");
  const left = head.split(":").filter(Boolean);
  const right = tail?.split(":").filter(Boolean) ?? [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
  return groups.slice(0, 3).map((g) => parseInt(g, 16).toString(16)).join(":");
}

/** Counts attempts per network within the current minute. In memory only: nothing about networks is written down. */
export class NetworkLimiter {
  private minute = 0;
  private counts = new Map<string, number>();
  /** Refused attempts since the object started, for the admin page. */
  refused = 0;

  constructor(private readonly limits: NetworkLimits) {}

  allow(ip: string, asn: number | null, now: number): boolean {
    const minute = Math.floor(now / 60_000);
    if (minute !== this.minute) {
      this.minute = minute;
      this.counts.clear();
    }
    const { limits } = this;
    const subnetOk = this.count(`n${subnetOf(ip)}`) <= limits.perSubnet;
    const asnLimit = asn !== null && limits.datacenterAsns.has(asn) ? limits.perDatacenterAsn : limits.perAsn;
    const asnOk = asn === null || this.count(`a${asn}`) <= asnLimit;
    if (subnetOk && asnOk) return true;
    this.refused++;
    return false;
  }

  private count(key: string): number {
    const n = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, n);
    return n;
  }
}
