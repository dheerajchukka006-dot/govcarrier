export interface AuthenticityReport {
  verdict: 'official_pattern' | 'caution' | 'suspicious';
  domain: string;
  signals: { label: string; severity: 'ok' | 'warn' | 'risk'; detail: string }[];
  caveat: string;
}

const TRUSTED_GOV_SUFFIXES = ['.gov.in', '.nic.in', '.res.in', '.ac.in', '.edu.in', '.org.in'];
const KNOWN_OFFICIAL_HOSTS = [
  'sbi.co.in',
  'ibps.in',
  'ongcindia.com',
  'ntpc.co.in',
  'iocl.com',
  'bhel.com',
  'powergrid.in',
  'hal-india.co.in',
  'rbi.org.in',
  'nabard.org',
  'sebi.gov.in',
  'afcat.cdac.in',
  'joinindiancoastguard.cdac.in',
];

const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'cutt.ly', 'rb.gy', 'is.gd'];

export function checkRecruitmentAuthenticity(input: {
  url: string;
  advtNo?: string;
  contactEmail?: string;
  asksForDirectUpiFee?: boolean;
}): AuthenticityReport {
  const signals: AuthenticityReport['signals'] = [];
  let domain = '';
  let riskCount = 0;
  let warnCount = 0;

  try {
    const parsed = new URL(input.url.trim());
    domain = parsed.hostname.toLowerCase();

    if (parsed.protocol === 'https:') {
      signals.push({ label: 'HTTPS transport', severity: 'ok', detail: 'Uses encrypted HTTPS connection.' });
    } else {
      warnCount += 1;
      signals.push({ label: 'Insecure HTTP link', severity: 'warn', detail: 'Most official Indian portals use HTTPS.' });
    }

    if (SHORTENERS.some((s) => domain === s || domain.endsWith(`.${s}`))) {
      riskCount += 1;
      signals.push({ label: 'URL shortener detected', severity: 'risk', detail: 'Shortened links mask the real destination host.' });
    } else if (
      TRUSTED_GOV_SUFFIXES.some((suf) => domain.endsWith(suf)) ||
      KNOWN_OFFICIAL_HOSTS.some((h) => domain === h || domain.endsWith(`.${h}`))
    ) {
      signals.push({
        label: 'Recognised institutional domain pattern',
        severity: 'ok',
        detail: `${domain} matches Indian government or public institution domain conventions.`,
      });
    } else {
      warnCount += 1;
      signals.push({
        label: 'Non-government domain',
        severity: 'warn',
        detail: `${domain} is not a .gov.in / .nic.in or known PSU/bank portal. Cross-check from the authority homepage.`,
      });
    }
  } catch {
    riskCount += 1;
    signals.push({ label: 'Invalid URL', severity: 'risk', detail: 'Enter a complete URL starting with https://.' });
  }

  if (input.advtNo && input.advtNo.trim().length >= 4) {
    signals.push({ label: 'Advertisement number supplied', severity: 'ok', detail: 'Cross-reference this number on the official notice board.' });
  } else {
    warnCount += 1;
    signals.push({ label: 'Missing advertisement number', severity: 'warn', detail: 'Legitimate notices always carry an official Advt./CEN reference.' });
  }

  if (input.contactEmail) {
    const emailLower = input.contactEmail.toLowerCase();
    if (/(gmail\.com|yahoo\.com|hotmail\.com|outlook\.com)$/.test(emailLower)) {
      riskCount += 1;
      signals.push({ label: 'Free webmail contact', severity: 'risk', detail: 'Recruitment authorities do not collect applications via personal webmail accounts.' });
    }
  }

  if (input.asksForDirectUpiFee) {
    riskCount += 2;
    signals.push({ label: 'Direct personal payment request', severity: 'risk', detail: 'Never send recruitment fees to personal UPI IDs or private bank accounts.' });
  }

  const verdict = riskCount > 0 ? 'suspicious' : warnCount > 0 ? 'caution' : 'official_pattern';
  return {
    verdict,
    domain: domain || 'unknown',
    signals,
    caveat: 'Domain checks are heuristic indicators only and cannot guarantee authenticity. Always verify via the official employment news / authority portal directly.',
  };
}
